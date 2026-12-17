import 'server-only'
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { one, q } from './db'
import { verifyTotp } from './totp'

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>
const COOKIE = 'kcastle_session'
const SESSION_DAYS = 7
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
/** Hasło porównywane, gdy konta nie ma — żeby czas odpowiedzi nie zdradzał, które konta istnieją. */
let dummyHash: string | null = null

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await scrypt(password, salt, 64, SCRYPT)
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string) {
  const [, salt, key] = stored.split('$')
  if (!salt || !key) return false
  const expected = Buffer.from(key, 'base64')
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, SCRYPT)
  return timingSafeEqual(actual, expected)
}

const sha = (v: string) => createHash('sha256').update(v).digest('hex')

export async function clientIp() {
  const h = await headers()
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null
}

export async function audit(adminEmail: string, action: string, detail?: string) {
  await q('insert into audit (admin_email, action, detail, ip) values ($1, $2, $3, $4)', [adminEmail, action, detail ?? null, await clientIp()])
}

export type SignInResult = 'ok' | 'invalid' | 'locked' | 'need_code' | 'bad_code'

/**
 * Logowanie do panelu: hasło (scrypt) i, jeśli włączone, kod TOTP.
 * Po 5 nieudanych próbach z IP albo 10 na jedno konto w 15 minut kolejne są wstrzymane.
 */
export async function signIn(emailRaw: string, password: string, code: string): Promise<SignInResult> {
  const ip = await clientIp()
  const email = emailRaw.trim().toLowerCase().slice(0, 320)
  const recent = await one<{ by_ip: string; by_email: string }>(
    `select count(*) filter (where coalesce(ip, '') = coalesce($1, '')) as by_ip,
            count(*) filter (where email = $2) as by_email
       from admin_login_attempt where not ok and created_at > now() - interval '15 minutes'`,
    [ip, email],
  )
  if (Number(recent?.by_ip ?? 0) >= 5 || Number(recent?.by_email ?? 0) >= 10) return 'locked'

  const admin = await one<{ id: number; password_hash: string; totp_secret: string | null; totp_last_step: string | null }>(
    'select id, password_hash, totp_secret, totp_last_step from admin where email = $1',
    [email],
  )
  dummyHash ??= await hashPassword(randomBytes(16).toString('hex'))
  const passwordOk = await verifyPassword(password, admin?.password_hash ?? dummyHash)
  if (!admin || !passwordOk) {
    await q('insert into admin_login_attempt (ip, email, ok) values ($1, $2, false)', [ip, email])
    return 'invalid'
  }
  if (admin.totp_secret) {
    if (!code.trim()) return 'need_code'
    const step = verifyTotp(admin.totp_secret, code, admin.totp_last_step === null ? null : Number(admin.totp_last_step))
    if (step === null) {
      await q('insert into admin_login_attempt (ip, email, ok) values ($1, $2, false)', [ip, email])
      return 'bad_code'
    }
    await q('update admin set totp_last_step = $2 where id = $1', [admin.id, step])
  }
  await q('insert into admin_login_attempt (ip, email, ok) values ($1, $2, true)', [ip, email])
  const token = randomBytes(32).toString('base64url')
  await q(`insert into admin_session (token_hash, admin_id, ip, expires_at) values ($1, $2, $3, now() + make_interval(days => $4))`, [
    sha(token),
    admin.id,
    ip,
    SESSION_DAYS,
  ])
  ;(await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
  })
  await audit(email, 'logowanie')
  return 'ok'
}

export async function signOut() {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (token) await q('delete from admin_session where token_hash = $1', [sha(token)])
  jar.delete(COOKIE)
}

export interface Admin {
  id: number
  email: string
  totp_enabled: boolean
}

export async function currentAdmin(): Promise<Admin | null> {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token || token.length > 100) return null
  return one<Admin>(
    `select a.id, a.email, a.totp_secret is not null as totp_enabled
       from admin_session s join admin a on a.id = s.admin_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [sha(token)],
  )
}

/** Dla stron i akcji panelu: bez sesji przekierowuje na logowanie. */
export async function requireAdmin() {
  const admin = await currentAdmin()
  if (!admin) redirect('/logowanie')
  return admin
}

/** Zmiana hasła wylogowuje wszystkie pozostałe sesje. */
export async function changePassword(admin: Admin, current: string, next: string): Promise<string | null> {
  if (next.length < 12) return 'Nowe hasło musi mieć co najmniej 12 znaków.'
  const row = await one<{ password_hash: string }>('select password_hash from admin where id = $1', [admin.id])
  if (!row || !(await verifyPassword(current, row.password_hash))) return 'Obecne hasło jest nieprawidłowe.'
  await q('update admin set password_hash = $2 where id = $1', [admin.id, await hashPassword(next)])
  const token = (await cookies()).get(COOKIE)?.value ?? ''
  await q('delete from admin_session where admin_id = $1 and token_hash <> $2', [admin.id, sha(token)])
  await audit(admin.email, 'zmiana hasła')
  return null
}

export async function signOutEverywhere(admin: Admin) {
  await q('delete from admin_session where admin_id = $1', [admin.id])
  await audit(admin.email, 'wylogowanie ze wszystkich urządzeń')
  ;(await cookies()).delete(COOKIE)
}
