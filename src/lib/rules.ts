import 'server-only'
import { createHash } from 'node:crypto'
import { createChallenge, extractParams, verifySolution } from 'altcha-lib/v1'
import type { Challenge } from 'altcha-lib/v1/types'
import { rulesFor, type RulesConfig } from './config'
import { one, q } from './db'
import { recordEvent } from './events'
import type { ProjectRow } from './projects'

export type AuthAction = 'sign_in' | 'sign_up' | 'password_reset'

export interface DecideInput {
  action: AuthAction
  ip?: string | null
  email?: string | null
  userAgent?: string | null
  path?: string | null
  /** Rozwiązanie ALTCHA (base64 JSON) z nagłówka przeglądarki. */
  solution?: string | null
}

export type Decision =
  | { decision: 'allow'; reason?: string }
  | { decision: 'challenge'; reason: string; challenge: Challenge }
  | { decision: 'block'; reason: string; retryAfter: number }

interface Counts {
  failed: number
  distinctFailedAccounts: number
  signIns: number
  resets: number
}

const ipKey = (ip: string) => createHash('sha256').update(ip).digest('hex').slice(0, 16)

/** Liczy zdarzenia IP w oknie, od ostatniego odblokowania albo końca poprzedniej blokady. */
async function countsFor(projectId: number, ip: string, windowSeconds: number): Promise<Counts> {
  const row = await one<{ failed: string; accounts: string; sign_ins: string; resets: string }>(
    `with od as (
       select greatest(now() - make_interval(secs => $3::int),
                       coalesce((select reset_at from ip_reset where project_id = $1 and ip = $2), '-infinity'::timestamptz)) as t
     )
     select count(*) filter (where type = 'sign_in_failed')                          as failed,
            count(distinct lower(email)) filter (where type = 'sign_in_failed')      as accounts,
            count(*) filter (where type in ('sign_in', 'sign_in_failed', 'sign_up'))  as sign_ins,
            count(*) filter (where type = 'password_reset_request')                  as resets
       from event, od
      where project_id = $1 and ip = $2 and created_at >= od.t`,
    [projectId, ip, windowSeconds],
  )
  return {
    failed: Number(row?.failed ?? 0),
    distinctFailedAccounts: Number(row?.accounts ?? 0),
    signIns: Number(row?.sign_ins ?? 0),
    resets: Number(row?.resets ?? 0),
  }
}

/**
 * Wynik reguł dla jednego IP, bez zapisu w bazie. Velocity: logowania + resety hasła ważone
 * proporcją limitów (30 logowań = 10 resetów), liczone razem z bieżącą próbą.
 */
export function evaluate(rules: RulesConfig, counts: Counts, action: AuthAction) {
  const cs = rules.credentialStuffing
  const v = rules.velocity
  const resetWeight = v.maxSignInsPerIp / Math.max(1, v.maxPasswordResetsPerIp)
  const velocity =
    counts.signIns + counts.resets * resetWeight + (action === 'password_reset' ? resetWeight : 1)
  const stuffing = counts.distinctFailedAccounts >= cs.minDistinctAccounts ? counts.failed : 0

  if (cs.enabled && stuffing >= cs.thresholds.block)
    return { level: 'block' as const, rule: 'credential_stuffing', score: stuffing, over: stuffing - cs.thresholds.challenge, cooldown: cs.cooldownSeconds }
  if (v.enabled && velocity >= v.thresholds.block)
    return { level: 'block' as const, rule: 'velocity', score: velocity, over: velocity - v.thresholds.challenge, cooldown: v.cooldownSeconds }
  if (cs.enabled && stuffing >= cs.thresholds.challenge)
    return { level: 'challenge' as const, rule: 'credential_stuffing', score: stuffing, over: stuffing - cs.thresholds.challenge, cooldown: 0 }
  if (v.enabled && velocity >= v.thresholds.challenge)
    return { level: 'challenge' as const, rule: 'velocity', score: velocity, over: velocity - v.thresholds.challenge, cooldown: 0 }
  return { level: 'allow' as const, rule: null, score: Math.max(stuffing, velocity), over: 0, cooldown: 0 }
}

/** Trudność wyzwania rośnie z każdymi 10 punktami ponad próg. */
export function difficulty(rules: RulesConfig, over: number): number {
  const steps = Math.max(0, Math.floor(over / 10))
  return Math.min(rules.challenge.maxDifficulty, rules.challenge.baseDifficulty * 2 ** steps)
}

async function activeBlock(projectId: number, ip: string) {
  return one<{ id: string; rule: string; expires_at: Date | null }>(
    `select id, rule, expires_at from block
      where project_id = $1 and ip = $2 and lifted_at is null and (expires_at is null or expires_at > now())
      order by expires_at desc nulls first limit 1`,
    [projectId, ip],
  )
}

/** Sprawdza rozwiązanie ALTCHA: podpis, ważność, przypisanie do IP i jednorazowość. */
async function solutionValid(project: ProjectRow, ip: string, solution: string | null | undefined): Promise<boolean> {
  if (!solution || solution.length > 2000) return false
  let payload: { signature?: string; salt?: string }
  try {
    payload = JSON.parse(Buffer.from(solution, 'base64').toString('utf8'))
  } catch {
    return false
  }
  if (!payload?.signature || !(await verifySolution(payload as never, project.altcha_key, true))) return false
  if (extractParams(payload as never).ip !== ipKey(ip)) return false
  const inserted = await q(
    `insert into used_solution (signature, expires_at) values ($1, now() + interval '1 hour')
     on conflict do nothing returning signature`,
    [payload.signature],
  )
  return inserted.length === 1
}

/** Decyzja dla próby logowania, rejestracji albo resetu hasła. */
export async function decide(project: ProjectRow, input: DecideInput): Promise<Decision> {
  const ip = input.ip?.trim()
  if (!ip) return { decision: 'allow', reason: 'brak IP' }
  const rules = rulesFor(project.config)
  if (rules.allowlist.includes(ip)) return { decision: 'allow', reason: 'lista dozwolonych' }

  const base = { ip, email: input.email, userAgent: input.userAgent, path: input.path }
  const existing = await activeBlock(project.id, ip)
  if (existing) {
    const retryAfter = existing.expires_at ? Math.max(1, Math.ceil((existing.expires_at.getTime() - Date.now()) / 1000)) : 3600
    await recordEvent(project.id, { ...base, type: 'blocked', reason: existing.rule })
    return { decision: 'block', reason: existing.rule, retryAfter }
  }

  const windowSeconds = Math.max(rules.credentialStuffing.windowSeconds, rules.velocity.windowSeconds)
  const counts = await countsFor(project.id, ip, windowSeconds)
  const result = evaluate(rules, counts, input.action)

  if (result.level === 'block') {
    // Każda kolejna blokada tego IP w ciągu doby trwa dwa razy dłużej (5 min, 10, 20… do 24 h).
    const recent = await one<{ n: string }>(
      `select count(*) as n from block where project_id = $1 and ip = $2 and not manual and created_at > now() - interval '24 hours'`,
      [project.id, ip],
    )
    const cooldown = Math.min(86_400, result.cooldown * 2 ** Number(recent?.n ?? 0))
    await q(
      `insert into block (project_id, ip, rule, reason, expires_at) values ($1, $2, $3, $4, now() + make_interval(secs => $5::int))`,
      [project.id, ip, result.rule, `wynik ${Math.round(result.score)}`, cooldown],
    )
    await q(
      `insert into ip_reset (project_id, ip, reset_at) values ($1, $2, now() + make_interval(secs => $3::int))
       on conflict (project_id, ip) do update set reset_at = excluded.reset_at`,
      [project.id, ip, cooldown],
    )
    await recordEvent(project.id, { ...base, type: 'blocked', reason: result.rule })
    return { decision: 'block', reason: result.rule!, retryAfter: cooldown }
  }

  if (result.level === 'challenge') {
    if (await solutionValid(project, ip, input.solution)) return { decision: 'allow', reason: 'wyzwanie rozwiązane' }
    const challenge = await createChallenge({
      hmacKey: project.altcha_key,
      maxNumber: difficulty(rules, result.over),
      expires: new Date(Date.now() + rules.challenge.expiresSeconds * 1000),
      params: { ip: ipKey(ip) },
    })
    await recordEvent(project.id, { ...base, type: 'challenge', reason: result.rule })
    return { decision: 'challenge', reason: result.rule!, challenge }
  }

  return { decision: 'allow' }
}
