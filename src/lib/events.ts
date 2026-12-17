import 'server-only'
import { q } from './db'
import { lookup } from './geo'

export const EVENT_TYPES = [
  'sign_in',
  'sign_in_failed',
  'sign_out',
  'sign_up',
  'password_reset_request',
  'password_reset',
  'session_active',
  'challenge',
  'blocked',
] as const
export type EventType = (typeof EVENT_TYPES)[number]

export const EVENT_LABELS: Record<EventType, string> = {
  sign_in: 'Logowanie',
  sign_in_failed: 'Nieudane logowanie',
  sign_out: 'Wylogowanie',
  sign_up: 'Rejestracja',
  password_reset_request: 'Prośba o reset hasła',
  password_reset: 'Reset hasła',
  session_active: 'Aktywność',
  challenge: 'Wyzwanie',
  blocked: 'Zablokowano',
}

export interface EventInput {
  type: EventType
  ip?: string | null
  email?: string | null
  userId?: string | null
  userName?: string | null
  /** Kiedy konto powstało w aplikacji (z obiektu użytkownika Better Auth). */
  userCreatedAt?: string | null
  userAgent?: string | null
  reason?: string | null
  path?: string | null
}

const validDate = (v: string | null | undefined) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null)
const cut = (v: string | null | undefined, n: number) => (typeof v === 'string' && v ? v.slice(0, n) : null)

/** Zapisuje zdarzenie z miastem z lokalnej bazy GeoIP i aktualizuje użytkownika aplikacji. */
export async function recordEvent(projectId: number, input: EventInput) {
  const ip = cut(input.ip, 64)
  const geo = await lookup(ip)
  const email = cut(input.email, 320)?.toLowerCase() ?? null
  const userId = cut(input.userId, 128)
  const userName = cut(input.userName, 200)
  if (input.type !== 'session_active') {
    await q(
      `insert into event (project_id, type, ip, email, user_id, user_name, user_agent, country, city, lat, lon, reason, path)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [projectId, input.type, ip, email, userId, userName, cut(input.userAgent, 400), geo.country, geo.city, geo.lat, geo.lon, cut(input.reason, 200), cut(input.path, 200)],
    )
  }
  if (!userId || !['sign_in', 'sign_up', 'session_active', 'password_reset'].includes(input.type)) return
  await q(
    `insert into app_user (project_id, user_id, email, name, last_ip, country, city, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, coalesce($8::timestamptz, now()))
     on conflict (project_id, user_id) do update set
       email = coalesce(excluded.email, app_user.email),
       name = coalesce(excluded.name, app_user.name),
       last_seen = now(),
       last_ip = coalesce(excluded.last_ip, app_user.last_ip),
       country = coalesce(excluded.country, app_user.country),
       city = coalesce(excluded.city, app_user.city)`,
    [projectId, userId, email, userName, ip, geo.country, geo.city, validDate(input.userCreatedAt)],
  )
  await q(
    `insert into user_day (project_id, user_id, day) values ($1, $2, (now() at time zone 'Europe/Warsaw')::date) on conflict do nothing`,
    [projectId, userId],
  )
}
