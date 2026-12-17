import 'server-only'
import { one, q } from './db'

const TZ = 'Europe/Warsaw'

export interface Summary {
  active24h: number
  totalUsers: number
  newUsers: number
  newUsersPrev: number
  signIns: number
  signInsPrev: number
  failed: number
  challenges: number
  activeBlocks: number
}

export async function summary(projectId: number, days: number): Promise<Summary> {
  const r = await one<Record<keyof Summary, string>>(
    `select
       (select count(*) from app_user where project_id = $1 and last_seen > now() - interval '24 hours') as "active24h",
       (select count(*) from app_user where project_id = $1) as "totalUsers",
       (select count(*) from app_user where project_id = $1 and created_at > now() - make_interval(days => $2)) as "newUsers",
       (select count(*) from app_user where project_id = $1 and created_at between now() - make_interval(days => $2 * 2) and now() - make_interval(days => $2)) as "newUsersPrev",
       (select count(*) from event where project_id = $1 and type = 'sign_in' and created_at > now() - make_interval(days => $2)) as "signIns",
       (select count(*) from event where project_id = $1 and type = 'sign_in' and created_at between now() - make_interval(days => $2 * 2) and now() - make_interval(days => $2)) as "signInsPrev",
       (select count(*) from event where project_id = $1 and type = 'sign_in_failed' and created_at > now() - make_interval(days => $2)) as "failed",
       (select count(*) from event where project_id = $1 and type in ('challenge', 'blocked') and created_at > now() - make_interval(days => $2)) as "challenges",
       (select count(*) from block where project_id = $1 and lifted_at is null and (expires_at is null or expires_at > now())) as "activeBlocks"`,
    [projectId, days],
  )
  return Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [k, Number(v)])) as unknown as Summary
}

export interface DayPoint {
  day: string
  users: number
  newUsers: number
  active: number
  signIns: number
  failed: number
}

/** Dzień po dniu (czas polski): liczba kont, nowe konta, aktywni, logowania i nieudane logowania. */
export async function series(projectId: number, days: number): Promise<DayPoint[]> {
  const rows = await q<{ day: string; users: string; new_users: string; active: string; sign_ins: string; failed: string }>(
    `with d as (
       select generate_series((now() at time zone '${TZ}')::date - ($2::int - 1), (now() at time zone '${TZ}')::date, interval '1 day')::date as day
     ),
     e as (
       select (created_at at time zone '${TZ}')::date as day,
              count(*) filter (where type = 'sign_in') as sign_ins,
              count(*) filter (where type = 'sign_in_failed') as failed
         from event where project_id = $1 and created_at > now() - make_interval(days => $2 + 1)
        group by 1
     ),
     u as (
       select (created_at at time zone '${TZ}')::date as day, count(*) as n from app_user where project_id = $1 group by 1
     ),
     a as (
       select day, count(*) as n from user_day where project_id = $1 and day > current_date - ($2 + 2) group by 1
     )
     select to_char(d.day, 'YYYY-MM-DD') as day,
            (select coalesce(sum(n), 0) from u where u.day <= d.day) as users,
            coalesce((select n from u where u.day = d.day), 0) as new_users,
            coalesce(a.n, 0) as active,
            coalesce(e.sign_ins, 0) as sign_ins,
            coalesce(e.failed, 0) as failed
       from d left join e on e.day = d.day left join a on a.day = d.day
      order by d.day`,
    [projectId, days],
  )
  return rows.map((r) => ({
    day: r.day,
    users: Number(r.users),
    newUsers: Number(r.new_users),
    active: Number(r.active),
    signIns: Number(r.sign_ins),
    failed: Number(r.failed),
  }))
}

export interface Cohort {
  week: string
  size: number
  /** Odsetek kohorty aktywnej w tygodniu 0, 1, 2… od rejestracji. */
  retention: number[]
}

/** Retencja tygodniowa: konta z danego tygodnia i jaka ich część wracała w kolejnych tygodniach. */
export async function retention(projectId: number, weeks = 8): Promise<Cohort[]> {
  const rows = await q<{ week: string; size: string; offset: number; active: string }>(
    `with c as (
       select user_id, date_trunc('week', created_at at time zone '${TZ}')::date as week
         from app_user where project_id = $1 and created_at > now() - make_interval(weeks => $2)
     ),
     s as (select week, count(*) as size from c group by week),
     act as (
       select c.week, ((date_trunc('week', ud.day)::date - c.week) / 7) as "offset", count(distinct ud.user_id) as active
         from c join user_day ud on ud.project_id = $1 and ud.user_id = c.user_id and ud.day >= c.week
        group by 1, 2
     )
     select to_char(s.week, 'YYYY-MM-DD') as week, s.size, act."offset", coalesce(act.active, 0) as active
       from s left join act on act.week = s.week
      order by s.week, act."offset"`,
    [projectId, weeks],
  )
  const map = new Map<string, Cohort>()
  for (const r of rows) {
    const c = map.get(r.week) ?? { week: r.week, size: Number(r.size), retention: [] }
    if (r.offset !== null && r.offset < weeks) c.retention[r.offset] = Math.round((Number(r.active) / Number(r.size)) * 100)
    map.set(r.week, c)
  }
  const now = new Date()
  return [...map.values()].map((c) => {
    const possible = Math.floor((now.getTime() - new Date(c.week).getTime()) / (7 * 86_400_000)) + 1
    return { ...c, retention: Array.from({ length: Math.min(weeks, possible) }, (_, i) => c.retention[i] ?? 0) }
  })
}

export interface AppUser {
  user_id: string
  email: string | null
  name: string | null
  created_at: Date
  last_seen: Date
  city: string | null
  country: string | null
}

export async function recentUsers(projectId: number, limit = 8, order: 'last_seen' | 'created_at' = 'last_seen') {
  return q<AppUser>(
    `select user_id, email, name, created_at, last_seen, city, country from app_user where project_id = $1 order by ${order === 'created_at' ? 'created_at' : 'last_seen'} desc limit $2`,
    [projectId, limit],
  )
}

export async function countries(projectId: number, days: number) {
  const rows = await q<{ country: string; n: string }>(
    `select country, count(*) as n from event
      where project_id = $1 and country is not null and type in ('sign_in', 'sign_up', 'sign_in_failed') and created_at > now() - make_interval(days => $2)
      group by country order by n desc limit 12`,
    [projectId, days],
  )
  return rows.map((r) => ({ country: r.country, n: Number(r.n) }))
}

export async function mapPoints(projectId: number, days: number) {
  const rows = await q<{ city: string | null; country: string | null; lat: number; lon: number; ok: string; bad: string }>(
    `select max(city) as city, max(country) as country, round(lat::numeric, 1)::float as lat, round(lon::numeric, 1)::float as lon,
            count(*) filter (where type in ('sign_in', 'sign_up')) as ok,
            count(*) filter (where type in ('sign_in_failed', 'challenge', 'blocked')) as bad
       from event
      where project_id = $1 and lat is not null and created_at > now() - make_interval(days => $2)
      group by 3, 4 order by count(*) desc limit 300`,
    [projectId, days],
  )
  return rows.map((r) => ({ ...r, ok: Number(r.ok), bad: Number(r.bad) }))
}

export interface EventRow {
  id: string
  type: string
  ip: string | null
  email: string | null
  user_id: string | null
  user_name: string | null
  user_agent: string | null
  country: string | null
  city: string | null
  reason: string | null
  path: string | null
  created_at: Date
}

export interface EventFilter {
  type?: string
  ip?: string
  email?: string
  from?: string
  to?: string
  before?: string
}

export async function events(projectId: number, f: EventFilter, limit = 100): Promise<EventRow[]> {
  const where = ['project_id = $1']
  const params: unknown[] = [projectId]
  const add = (sql: string, v: unknown) => {
    params.push(v)
    where.push(sql.replace('?', `$${params.length}`))
  }
  if (f.type === 'security') where.push(`type in ('challenge', 'blocked', 'sign_in_failed')`)
  else if (f.type) add('type = ?', f.type)
  else where.push(`type <> 'session_active'`)
  if (f.ip) add('ip = ?', f.ip.trim())
  if (f.email) add('email ilike ?', `%${f.email.trim()}%`)
  if (f.from) add(`created_at >= (?::date)::timestamp at time zone '${TZ}'`, f.from)
  if (f.to) add(`created_at < ((?::date + 1)::timestamp at time zone '${TZ}')`, f.to)
  if (f.before) add('id < ?', f.before)
  params.push(limit)
  return q<EventRow>(
    `select id::text, type, ip, email, user_id, user_name, user_agent, country, city, reason, path, created_at
       from event where ${where.join(' and ')} order by id desc limit $${params.length}`,
    params,
  )
}

export async function liveEvents(projectId: number, after: string | null, limit = 30) {
  return q<EventRow>(
    `select id::text, type, ip, email, user_id, user_name, user_agent, country, city, reason, path, created_at
       from event where project_id = $1 and type <> 'session_active' ${after ? 'and id > $3' : ''}
      order by id desc limit $2`,
    after ? [projectId, limit, after] : [projectId, limit],
  )
}

export interface BlockRow {
  id: string
  ip: string
  rule: string
  reason: string | null
  manual: boolean
  created_at: Date
  expires_at: Date | null
  lifted_at: Date | null
  lifted_by: string | null
  attempts: number
  city: string | null
  country: string | null
}

export async function blocks(projectId: number, scope: 'active' | 'all') {
  return q<BlockRow>(
    `select b.id::text, b.ip, b.rule, b.reason, b.manual, b.created_at, b.expires_at, b.lifted_at, b.lifted_by,
            (select count(*)::int from event e where e.project_id = b.project_id and e.ip = b.ip and e.type = 'blocked' and e.created_at >= b.created_at) as attempts,
            (select city from event e where e.project_id = b.project_id and e.ip = b.ip and e.city is not null order by id desc limit 1) as city,
            (select country from event e where e.project_id = b.project_id and e.ip = b.ip and e.country is not null order by id desc limit 1) as country
       from block b
      where b.project_id = $1 ${scope === 'active' ? 'and b.lifted_at is null and (b.expires_at is null or b.expires_at > now())' : ''}
      order by b.created_at desc limit 200`,
    [projectId],
  )
}
