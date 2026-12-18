import { createHash, randomBytes } from 'node:crypto'
import { BlockList, isIP } from 'node:net'
import { z } from 'zod'
import { one, q } from './db'
import { lookup } from './geo'

export interface ServerRow {
  id: number
  slug: string
  name: string
  key_prefix: string
  last_seen: Date | null
  info: { hostname?: string; agent?: string; jails?: string[]; sources?: string[] } | null
  autoban: Autoban
  created_at: Date
}

export interface Autoban {
  enabled: boolean
  /** Ile różnych ścieżek-skanów z jednego IP w oknie czasu daje ban. */
  threshold: number
  windowMin: number
  /** Adresy i sieci (CIDR), których nigdy nie banujemy automatycznie. */
  allow: string[]
}

export const AUTOBAN_JAIL = 'kcastle'

/** Sieci prywatne, Tailscale i lokalne: nigdy nie banowane automatycznie. */
const ALWAYS_ALLOWED = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '100.64.0.0/10', '169.254.0.0/16', '::1/128', 'fc00::/7', 'fe80::/10']

/** Parsuje wpis listy wyjątków: adres IP albo sieć CIDR. Zwraca null dla błędnego wpisu. */
export function parseAllowEntry(entry: string): { ip: string; prefix: number; type: 'ipv4' | 'ipv6' } | null {
  const [ip, bits, ...rest] = entry.trim().split('/')
  const v = isIP(ip)
  if (!v || rest.length) return null
  const max = v === 4 ? 32 : 128
  const prefix = bits === undefined ? max : Number(bits)
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > max || (bits !== undefined && !/^\d+$/.test(bits))) return null
  return { ip, prefix, type: v === 4 ? 'ipv4' : 'ipv6' }
}

export function allowList(extra: string[]) {
  const list = new BlockList()
  for (const entry of [...ALWAYS_ALLOWED, ...extra]) {
    const p = parseAllowEntry(entry)
    if (p) list.addSubnet(p.ip, p.prefix, p.type)
  }
  return list
}

/**
 * Po zapisaniu zdarzeń: IP, które w oknie czasu trafiło w próg różnych ścieżek-skanów, dostaje ban w jailu kcastle.
 * Pomija sieci z listy wyjątków, adresy z udanym logowaniem SSH (30 dni) i adresy już zbanowane lub w kolejce.
 */
export async function autoBan(server: ServerRow, ips: string[]) {
  const cfg = server.autoban
  if (!cfg?.enabled || !ips.length || !(server.info?.jails ?? []).includes(AUTOBAN_JAIL)) return []
  const candidates = await q<{ ip: string; n: number }>(
    `select ip, count(distinct coalesce(host, '') || coalesce(path, ''))::int as n
       from server_event
      where server_id = $1 and source = 'http' and kind = 'scan' and ip = any($2::text[])
        and created_at > now() - make_interval(mins => $3)
      group by ip having count(distinct coalesce(host, '') || coalesce(path, '')) >= $4`,
    [server.id, [...new Set(ips)], cfg.windowMin, cfg.threshold],
  )
  if (!candidates.length) return []
  const allow = allowList(cfg.allow ?? [])
  const fresh = candidates.filter((c) => !allow.check(c.ip, isIP(c.ip) === 6 ? 'ipv6' : 'ipv4'))
  if (!fresh.length) return []
  const skip = await q<{ ip: string }>(
    `select ip from server_ban where server_id = $1 and jail = $3 and ip = any($2::text[])
     union select ip from server_command where server_id = $1 and action = 'ban' and done_at is null and ip = any($2::text[])
     union select ip from server_event where server_id = $1 and source = 'ssh' and kind = 'accepted' and ip = any($2::text[]) and created_at > now() - interval '30 days'`,
    [server.id, fresh.map((c) => c.ip), AUTOBAN_JAIL],
  )
  const skipped = new Set(skip.map((r) => r.ip))
  const banned = fresh.filter((c) => !skipped.has(c.ip))
  for (const c of banned) {
    await q('insert into server_command (server_id, action, jail, ip, reason, created_by) values ($1, $2, $3, $4, $5, $6)', [
      server.id,
      'ban',
      AUTOBAN_JAIL,
      c.ip,
      `${c.n} skanów w ${cfg.windowMin} min`,
      'auto',
    ])
  }
  return banned.map((c) => c.ip)
}

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex')
const COLS = 'id, slug, name, key_prefix, last_seen, info, autoban, created_at'

export function newServerKey(slug: string) {
  const key = `ks_${slug}_${randomBytes(24).toString('base64url')}`
  return { key, hash: hashKey(key), prefix: key.slice(0, slug.length + 8) }
}

export const listServers = () => q<ServerRow>(`select ${COLS} from server order by name`)
export const serverBySlug = (slug: string) => one<ServerRow>(`select ${COLS} from server where slug = $1`, [slug])

export async function serverFromRequest(request: Request): Promise<ServerRow | null> {
  const header = request.headers.get('authorization') ?? ''
  const key = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!key || key.length > 200) return null
  return one<ServerRow>(`select ${COLS} from server where key_hash = $1`, [hashKey(key)])
}

export async function createServer(slug: string, name: string) {
  const { key, hash, prefix } = newServerKey(slug)
  await q('insert into server (slug, name, key_hash, key_prefix) values ($1, $2, $3, $4)', [slug, name, hash, prefix])
  return key
}

export async function rotateServerKey(slug: string) {
  const { key, hash, prefix } = newServerKey(slug)
  await q('update server set key_hash = $2, key_prefix = $3 where slug = $1', [slug, hash, prefix])
  return key
}

// ---------------------------------------------------------------- przyjmowanie zdarzeń

const s = (n: number) => z.string().max(n).nullish().transform((v) => v || null)
const ipField = z
  .string()
  .max(64)
  .nullish()
  .transform((v) => v?.trim() || null)
  .refine((v) => !v || isIP(v) !== 0, 'niepoprawny adres IP')

export const serverEventSchema = z.object({
  source: z.enum(['ssh', 'port', 'http', 'fail2ban']),
  kind: z.string().max(20),
  at: z.string().datetime({ offset: true }).optional(),
  ip: ipField,
  host: s(255),
  port: z.number().int().min(0).max(65535).nullish(),
  method: s(16),
  path: z.string().nullish().transform((v) => v?.slice(0, 1000) || null),
  status: z.number().int().min(0).max(999).nullish(),
  username: z.string().nullish().transform((v) => v?.slice(0, 100) || null),
  userAgent: z.string().nullish().transform((v) => v?.slice(0, 400) || null),
  detail: s(300),
})
export type ServerEventInput = z.infer<typeof serverEventSchema>

const KINDS: Record<string, string[]> = {
  ssh: ['failed', 'invalid_user', 'accepted', 'preauth'],
  port: ['probe'],
  http: ['request'],
  fail2ban: ['ban', 'unban'],
}

/** Ścieżki, których zwykły użytkownik nie odwiedza: skanery szukają paneli, sekretów i znanych dziur. */
export const SCAN_PATTERN =
  /(^|\/)(\.env|\.git|\.aws|\.ssh|\.DS_Store|\.vscode|\.svn|\.htaccess|\.htpasswd|wp-(admin|login|content|includes|config)|xmlrpc\.php|phpmyadmin|pma|myadmin|adminer|cgi-bin|boaform|actuator|solr|vendor\/phpunit|server-status|config\.(json|php|yml|yaml)|backup|\.bak|\.sql|shell|eval-stdin|HNAP1|owa|ecp|autodiscover|telescope|_profiler|druid|jenkins|manager\/html|setup\.cgi|login\.action|geoserver|\.well-known\/security\.txt\.php)/i

/** Rodzaj żądania HTTP liczony po stronie KCastle, żeby zmiana reguł nie wymagała nowego agenta. */
export function httpKind(path: string | null, status: number | null, host: string | null): string {
  const st = status ?? 0
  if (path && SCAN_PATTERN.test(path) && st >= 400) return 'scan'
  if (st >= 400 && host && isIP(host.replace(/^\[|\]$/g, ''))) return 'scan'
  if (st >= 500) return 'server_error'
  if (st >= 400) return 'client_error'
  return 'ok'
}

export async function recordServerEvents(serverId: number, events: ServerEventInput[]) {
  const rows: unknown[][] = []
  for (const e of events) {
    if (!KINDS[e.source]?.includes(e.kind)) continue
    const geo = await lookup(e.ip)
    const kind = e.source === 'http' ? httpKind(e.path, e.status ?? null, e.host) : e.kind
    const at = e.at ? new Date(e.at) : new Date()
    // Agent może przysłać zaległe linie z logu, ale nie z przyszłości.
    rows.push([serverId, e.source, kind, e.ip, geo.country, geo.city, geo.lat, geo.lon, e.host, e.port ?? null, e.method, e.path, e.status ?? null, e.username, e.userAgent, e.detail, at > new Date() ? new Date() : at])
  }
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200)
    const values = chunk.map((_, j) => `(${Array.from({ length: 17 }, (_, k) => `$${j * 17 + k + 1}`).join(',')})`).join(',')
    await q(
      `insert into server_event (server_id, source, kind, ip, country, city, lat, lon, host, port, method, path, status, username, user_agent, detail, created_at) values ${values}`,
      chunk.flat(),
    )
  }
  return { count: rows.length, scanIps: rows.filter((r) => r[1] === 'http' && r[2] === 'scan').map((r) => r[3] as string) }
}

export const syncSchema = z.object({
  info: z
    .object({
      hostname: s(100),
      agent: s(40),
      jails: z.array(z.string().max(60)).max(50).optional(),
      sources: z.array(z.string().max(40)).max(20).optional(),
    })
    .optional(),
  bans: z.array(z.object({ jail: z.string().max(60), ip: ipField })).max(20000),
  results: z.array(z.object({ id: z.coerce.number().int(), ok: z.boolean(), result: z.string().max(500).nullish() })).max(100).optional(),
})

/** Agent odsyła stan banów i wyniki poleceń, dostaje nowe polecenia. */
export async function sync(server: ServerRow, body: z.infer<typeof syncSchema>) {
  await q('update server set last_seen = now(), info = coalesce($2::jsonb, info) where id = $1', [server.id, body.info ? JSON.stringify(body.info) : null])
  for (const r of body.results ?? []) {
    await q('update server_command set done_at = now(), ok = $3, result = $4 where id = $1 and server_id = $2', [r.id, server.id, r.ok, r.result ?? null])
  }
  const current = body.bans.filter((b): b is { jail: string; ip: string } => !!b.ip)
  const known = await q<{ jail: string; ip: string }>('select jail, ip from server_ban where server_id = $1', [server.id])
  const key = (b: { jail: string; ip: string }) => `${b.jail}|${b.ip}`
  const now = new Set(current.map(key))
  const before = new Set(known.map(key))
  const gone = known.filter((b) => !now.has(key(b)))
  if (gone.length) {
    await q(
      'delete from server_ban where server_id = $1 and (jail, ip) in (select * from unnest($2::text[], $3::text[]))',
      [server.id, gone.map((b) => b.jail), gone.map((b) => b.ip)],
    )
  }
  for (const b of current.filter((b) => !before.has(key(b)))) {
    const geo = await lookup(b.ip)
    await q('insert into server_ban (server_id, jail, ip, country, city) values ($1, $2, $3, $4, $5) on conflict do nothing', [server.id, b.jail, b.ip, geo.country, geo.city])
  }
  return q<{ id: number; action: string; jail: string; ip: string }>(
    `select id::int as id, action, jail, ip from server_command where server_id = $1 and done_at is null and created_at > now() - interval '1 hour' order by id limit 50`,
    [server.id],
  )
}

// ---------------------------------------------------------------- statystyki panelu

const TZ = 'Europe/Warsaw'
const ATTACK = `(source = 'ssh' and kind <> 'accepted') or source = 'port' or (source = 'http' and kind = 'scan')`
const num = <T extends Record<string, unknown>>(r: T | null) => Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [k, Number(v)]))

export async function serverSummary(id: number, days: number) {
  const r = await one(
    `select
       count(*) filter (where source = 'ssh' and kind <> 'accepted') as ssh,
       count(*) filter (where source = 'port') as ports,
       count(*) filter (where source = 'http' and kind = 'scan') as scans,
       count(*) filter (where source = 'http') as requests,
       count(*) filter (where source = 'http' and kind = 'client_error') as client_errors,
       count(*) filter (where source = 'http' and kind = 'server_error') as server_errors,
       count(*) filter (where source = 'fail2ban' and kind = 'ban') as bans,
       count(distinct ip) filter (where ${ATTACK}) as attackers,
       count(*) filter (where (${ATTACK}) and created_at > now() - interval '24 hours') as attacks24h,
       (select count(*) from server_ban where server_id = $1) as active_bans
     from server_event where server_id = $1 and created_at > now() - make_interval(days => $2)`,
    [id, days],
  )
  return num(r) as Record<'ssh' | 'ports' | 'scans' | 'requests' | 'client_errors' | 'server_errors' | 'bans' | 'attackers' | 'attacks24h' | 'active_bans', number>
}

export interface AttackPoint {
  day: string
  ssh: number
  ports: number
  scans: number
  ok: number
  errors: number
}

export async function serverSeries(id: number, days: number): Promise<AttackPoint[]> {
  const hourly = days <= 2
  const unit = hourly ? 'hour' : 'day'
  const rows = await q<Record<string, string>>(
    `with d as (
       select generate_series(date_trunc('${unit}', now() at time zone '${TZ}') - make_interval(${hourly ? 'hours' : 'days'} => $2::int - 1), date_trunc('${unit}', now() at time zone '${TZ}'), interval '1 ${unit}') as t
     ),
     e as (
       select date_trunc('${unit}', created_at at time zone '${TZ}') as t,
              count(*) filter (where source = 'ssh' and kind <> 'accepted') as ssh,
              count(*) filter (where source = 'port') as ports,
              count(*) filter (where source = 'http' and kind = 'scan') as scans,
              count(*) filter (where source = 'http' and kind = 'ok') as ok,
              count(*) filter (where source = 'http' and kind in ('client_error', 'server_error')) as errors
         from server_event where server_id = $1 and created_at > now() - make_interval(days => $3)
        group by 1
     )
     select to_char(d.t, '${hourly ? 'YYYY-MM-DD"T"HH24:MI' : 'YYYY-MM-DD'}') as day, coalesce(e.ssh, 0) as ssh, coalesce(e.ports, 0) as ports, coalesce(e.scans, 0) as scans,
            coalesce(e.ok, 0) as ok, coalesce(e.errors, 0) as errors
       from d left join e using (t) order by d.t`,
    [id, hourly ? 24 * days : days, days + 1],
  )
  return rows.map((r) => ({ day: r.day, ssh: +r.ssh, ports: +r.ports, scans: +r.scans, ok: +r.ok, errors: +r.errors }))
}

export interface TopIp {
  ip: string
  country: string | null
  city: string | null
  ssh: number
  ports: number
  scans: number
  total: number
  last: Date
  banned: boolean
}

export async function topAttackers(id: number, days: number, limit = 12): Promise<TopIp[]> {
  const rows = await q<Record<string, string> & { last: Date; banned: boolean }>(
    `select ip, max(country) as country, max(city) as city,
            count(*) filter (where source = 'ssh') as ssh,
            count(*) filter (where source = 'port') as ports,
            count(*) filter (where source = 'http') as scans,
            count(*) as total, max(created_at) as last,
            exists (select 1 from server_ban b where b.server_id = $1 and b.ip = e.ip) as banned
       from server_event e
      where server_id = $1 and created_at > now() - make_interval(days => $2) and ip is not null and (${ATTACK})
      group by ip order by total desc limit $3`,
    [id, days, limit],
  )
  return rows.map((r) => ({ ...r, ssh: +r.ssh, ports: +r.ports, scans: +r.scans, total: +r.total }) as TopIp)
}

async function top(id: number, days: number, column: string, where: string, limit = 10) {
  const rows = await q<{ v: string; n: string }>(
    `select ${column} as v, count(*) as n from server_event
      where server_id = $1 and created_at > now() - make_interval(days => $2) and ${where} and ${column} is not null
      group by 1 order by 2 desc limit $3`,
    [id, days, limit],
  )
  return rows.map((r) => ({ v: String(r.v), n: +r.n }))
}

export const topPorts = (id: number, days: number) => top(id, days, 'port', `source = 'port'`)
export const topUsernames = (id: number, days: number) => top(id, days, 'username', `source = 'ssh' and kind <> 'accepted'`)
export const topScanPaths = (id: number, days: number) => top(id, days, 'path', `source = 'http' and kind = 'scan'`)
export const topCountries = (id: number, days: number) => top(id, days, 'country', `(${ATTACK})`, 12)

export async function sites(id: number, days: number) {
  const rows = await q<Record<string, string>>(
    `select coalesce(host, '?') as host, count(*) as requests,
            count(*) filter (where kind = 'ok') as ok,
            count(*) filter (where kind = 'client_error') as client_errors,
            count(*) filter (where kind = 'server_error') as server_errors,
            count(*) filter (where kind = 'scan') as scans,
            count(distinct ip) as visitors
       from server_event where server_id = $1 and source = 'http' and created_at > now() - make_interval(days => $2)
      group by 1 order by 2 desc limit 30`,
    [id, days],
  )
  return rows.map((r) => ({
    host: r.host,
    requests: +r.requests,
    ok: +r.ok,
    clientErrors: +r.client_errors,
    serverErrors: +r.server_errors,
    scans: +r.scans,
    visitors: +r.visitors,
    isIp: isIP(r.host.replace(/^\[|\]$/g, '')) !== 0,
  }))
}

export async function attackMap(id: number, days: number) {
  const rows = await q<{ city: string | null; country: string | null; lat: number; lon: number; n: string }>(
    `select city, country, round(lat::numeric, 1)::float as lat, round(lon::numeric, 1)::float as lon, count(*) as n
       from server_event where server_id = $1 and created_at > now() - make_interval(days => $2) and lat is not null and (${ATTACK})
      group by 1, 2, 3, 4 order by n desc limit 400`,
    [id, days],
  )
  return rows.map((r) => ({ city: r.city, country: r.country, lat: r.lat, lon: r.lon, ok: 0, bad: +r.n }))
}

export interface ServerEventRow {
  id: string
  source: string
  kind: string
  ip: string | null
  country: string | null
  city: string | null
  host: string | null
  port: number | null
  method: string | null
  path: string | null
  status: number | null
  username: string | null
  user_agent: string | null
  detail: string | null
  created_at: Date
}

export interface ServerEventFilter {
  source?: string
  kind?: string
  ip?: string
  host?: string
  path?: string
  port?: string
  attacks?: boolean
  before?: string
}

export async function serverEvents(id: number, f: ServerEventFilter, limit = 100) {
  const where = ['server_id = $1']
  const params: unknown[] = [id]
  const add = (sql: string, v: unknown) => {
    params.push(v)
    where.push(sql.replace('?', `$${params.length}`))
  }
  if (f.source) add('source = ?', f.source)
  if (f.kind) add('kind = ?', f.kind)
  if (f.ip) add('ip like ?', `${f.ip.replace(/[%_\\]/g, '')}%`)
  if (f.host) add('host = ?', f.host)
  if (f.path) add(`path ilike ?`, `%${f.path.replace(/[%_\\]/g, '')}%`)
  if (f.port && /^\d{1,5}$/.test(f.port)) add('port = ?', Number(f.port))
  if (f.before && /^\d+$/.test(f.before)) add('(created_at, id) < (select created_at, id from server_event where id = ?)', f.before)
  if (f.attacks) where.push(`(${ATTACK})`)
  params.push(limit)
  return q<ServerEventRow>(
    `select id::text, source, kind, ip, country, city, host, port, method, path, status, username, user_agent, detail, created_at
       from server_event where ${where.join(' and ')} order by created_at desc, id desc limit $${params.length}`,
    params,
  )
}

export const activeBans = (id: number) =>
  q<{ jail: string; ip: string; country: string | null; city: string | null; since: Date }>(
    'select jail, ip, country, city, since from server_ban where server_id = $1 order by since desc',
    [id],
  )

export const recentCommands = (id: number) =>
  q<{ id: string; action: string; jail: string; ip: string; reason: string | null; created_by: string | null; created_at: Date; done_at: Date | null; ok: boolean | null; result: string | null }>(
    'select id::text, action, jail, ip, reason, created_by, created_at, done_at, ok, result from server_command where server_id = $1 order by id desc limit 30',
    [id],
  )

export const topErrorPaths = (id: number, days: number) => top(id, days, `coalesce(host, '') || path`, `source = 'http' and kind in ('client_error', 'server_error')`)
