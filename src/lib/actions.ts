'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { isIP } from 'node:net'
import { audit, changePassword, requireAdmin, signIn, signOut, signOutEverywhere } from './admin'
import { DEFAULT_RULES, rulesFor } from './config'
import { one, q } from './db'
import { PRIVACY_COOKIE } from './privacy'
import { createProject, projectBySlug, rotateKey } from './projects'
import { createServer, parseAllowEntry, rotateServerKey, serverBySlug } from './servers'
import { newTotpSecret, verifyTotp } from './totp'

const str = (form: FormData, key: string, max = 500) => String(form.get(key) ?? '').slice(0, max)

export async function loginAction(_: unknown, form: FormData) {
  const result = await signIn(str(form, 'email', 320), str(form, 'password', 200), str(form, 'code', 12))
  if (result === 'locked') return { error: 'Za dużo nieudanych prób. Spróbuj ponownie za 15 minut.' }
  if (result === 'invalid') return { error: 'Nieprawidłowy e-mail albo hasło.' }
  if (result === 'need_code') return { needCode: true }
  if (result === 'bad_code') return { needCode: true, error: 'Nieprawidłowy kod z aplikacji.' }
  redirect('/')
}

export async function logoutAction() {
  await signOut()
  redirect('/logowanie')
}

export async function logoutEverywhereAction() {
  const admin = await requireAdmin()
  await signOutEverywhere(admin)
  redirect('/logowanie')
}

/** Tryb prywatności: e-maile, nazwiska i końcówki adresów IP są w panelu zamaskowane. */
export async function togglePrivacyAction() {
  await requireAdmin()
  const jar = await cookies()
  if (jar.get(PRIVACY_COOKIE)?.value === '1') jar.delete(PRIVACY_COOKIE)
  else jar.set(PRIVACY_COOKIE, '1', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 365 * 86_400 })
  revalidatePath('/', 'layout')
}

export async function unblockAction(form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40)
  const project = await projectBySlug(slug)
  const ip = str(form, 'ip', 64)
  if (!project || !isIP(ip)) return
  await q(`update block set lifted_at = now(), lifted_by = $3 where project_id = $1 and ip = $2 and lifted_at is null`, [project.id, ip, admin.email])
  // Po odblokowaniu liczniki tego IP startują od zera.
  await q(
    `insert into ip_reset (project_id, ip, reset_at) values ($1, $2, now()) on conflict (project_id, ip) do update set reset_at = now()`,
    [project.id, ip],
  )
  await audit(admin.email, 'odblokowanie', `${slug} ${ip}`)
  revalidatePath(`/p/${slug}`, 'layout')
}

export async function blockAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40)
  const project = await projectBySlug(slug)
  const ip = str(form, 'ip', 64).trim()
  if (!project || !isIP(ip)) return { error: 'Podaj poprawny adres IP.' }
  const hours = Math.max(0, Math.min(24 * 365, Math.floor(Number(form.get('hours') ?? 0)) || 0))
  await q(
    `insert into block (project_id, ip, rule, reason, manual, expires_at) values ($1, $2, 'manual', $3, true, case when $4::int > 0 then now() + make_interval(hours => $4::int) end)`,
    [project.id, ip, str(form, 'reason', 200) || null, hours],
  )
  await audit(admin.email, 'ręczna blokada', `${slug} ${ip} ${hours || 'bezterminowo'} h`)
  revalidatePath(`/p/${slug}`, 'layout')
  return { ok: true }
}

export async function createProjectAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40).trim().toLowerCase()
  const name = str(form, 'name', 80).trim()
  if (!/^[a-z0-9-]{2,32}$/.test(slug) || !name) return { error: 'Identyfikator: 2–32 znaki a–z, 0–9, myślnik. Nazwa wymagana.' }
  if (await projectBySlug(slug)) return { error: 'Taki projekt już istnieje.' }
  const key = await createProject(slug, name)
  await audit(admin.email, 'nowy projekt', slug)
  revalidatePath('/', 'layout')
  return { key, slug }
}

export async function rotateKeyAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40)
  if (!(await projectBySlug(slug))) return { error: 'Nie ma takiego projektu.' }
  const key = await rotateKey(slug)
  await audit(admin.email, 'nowy klucz API', slug)
  return { key }
}

export async function saveRulesAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40)
  if (!(await projectBySlug(slug))) return { error: 'Nie ma takiego projektu.' }
  let parsed: unknown
  try {
    parsed = JSON.parse(str(form, 'rules', 20_000) || '{}')
  } catch {
    return { error: 'To nie jest poprawny JSON.' }
  }
  const allowlist = str(form, 'allowlist', 5000)
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const bad = allowlist.find((ip) => !isIP(ip))
  if (bad) return { error: `Niepoprawny adres IP: ${bad}` }
  const rules = { ...rulesFor(parsed), allowlist }
  await q('update project set config = $2 where slug = $1', [slug, JSON.stringify(rules)])
  await audit(admin.email, 'zmiana reguł', slug)
  revalidatePath(`/p/${slug}`, 'layout')
  return { ok: true }
}

export async function resetRulesAction(form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40)
  await q('update project set config = $2 where slug = $1', [slug, JSON.stringify(DEFAULT_RULES)])
  await audit(admin.email, 'domyślne reguły', slug)
  revalidatePath(`/p/${slug}`, 'layout')
}

export async function changePasswordAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  if (str(form, 'next', 200) !== str(form, 'repeat', 200)) return { error: 'Nowe hasła się różnią.' }
  const error = await changePassword(admin, str(form, 'current', 200), str(form, 'next', 200))
  return error ? { error } : { ok: 'Hasło zmienione, inne urządzenia zostały wylogowane.' }
}

/** Pierwszy krok włączania 2FA: sekret czeka, aż użytkownik potwierdzi go kodem z aplikacji. */
export async function startTotpAction() {
  const admin = await requireAdmin()
  await q('update admin set totp_pending = $2 where id = $1', [admin.id, newTotpSecret()])
  revalidatePath('/konto')
}

export async function confirmTotpAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const row = await one<{ totp_pending: string | null }>('select totp_pending from admin where id = $1', [admin.id])
  if (!row?.totp_pending) return { error: 'Zacznij od nowa.' }
  const step = verifyTotp(row.totp_pending, str(form, 'code', 12), null)
  if (step === null) return { error: 'Kod się nie zgadza. Sprawdź godzinę w telefonie i spróbuj ponownie.' }
  await q('update admin set totp_secret = totp_pending, totp_pending = null, totp_last_step = $2 where id = $1', [admin.id, step])
  await audit(admin.email, 'włączenie 2FA')
  revalidatePath('/konto')
  return { ok: 'Logowanie dwuetapowe jest włączone.' }
}

export async function disableTotpAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const row = await one<{ totp_secret: string | null; totp_last_step: string | null }>('select totp_secret, totp_last_step from admin where id = $1', [admin.id])
  if (!row?.totp_secret) return { error: '2FA nie jest włączone.' }
  if (verifyTotp(row.totp_secret, str(form, 'code', 12), row.totp_last_step === null ? null : Number(row.totp_last_step)) === null) {
    return { error: 'Kod się nie zgadza.' }
  }
  await q('update admin set totp_secret = null, totp_pending = null, totp_last_step = null where id = $1', [admin.id])
  await audit(admin.email, 'wyłączenie 2FA')
  revalidatePath('/konto')
  return { ok: 'Logowanie dwuetapowe wyłączone.' }
}

// ---------------------------------------------------------------- serwery

export async function createServerAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40).trim().toLowerCase()
  const name = str(form, 'name', 80).trim()
  if (!/^[a-z0-9-]{2,32}$/.test(slug) || !name) return { error: 'Identyfikator: 2–32 znaki a–z, 0–9, myślnik. Nazwa wymagana.' }
  if (await serverBySlug(slug)) return { error: 'Taki serwer już istnieje.' }
  const key = await createServer(slug, name)
  await audit(admin.email, 'nowy serwer', slug)
  revalidatePath('/', 'layout')
  return { key, slug }
}

export async function rotateServerKeyAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40)
  if (!(await serverBySlug(slug))) return { error: 'Nie ma takiego serwera.' }
  const key = await rotateServerKey(slug)
  await audit(admin.email, 'nowy klucz agenta', slug)
  return { key }
}

/** Ban albo unban przez fail2ban na serwerze: polecenie czeka w bazie, aż agent je odbierze. */
export async function serverBanAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40)
  const server = await serverBySlug(slug)
  const action = str(form, 'action', 10)
  const ip = str(form, 'ip', 64).trim()
  const jail = str(form, 'jail', 60) || 'kcastle'
  if (!server || !['ban', 'unban'].includes(action)) return { error: 'Nieznane polecenie.' }
  if (!isIP(ip)) return { error: 'Podaj poprawny adres IP.' }
  const jails = server.info?.jails ?? []
  if (!jails.includes(jail)) return { error: `Agent nie zgłasza jaila „${jail}”. Zainstaluj go: sh agent/fail2ban/install.sh` }
  await q('insert into server_command (server_id, action, jail, ip, reason, created_by) values ($1, $2, $3, $4, $5, $6)', [
    server.id,
    action,
    jail,
    ip,
    str(form, 'reason', 200) || null,
    admin.email,
  ])
  await audit(admin.email, action === 'ban' ? 'ban na serwerze' : 'unban na serwerze', `${slug} ${jail} ${ip}`)
  revalidatePath(`/s/${slug}`, 'layout')
  return { ok: true }
}

export async function serverAutobanAction(_: unknown, form: FormData) {
  const admin = await requireAdmin()
  const slug = str(form, 'slug', 40)
  const server = await serverBySlug(slug)
  if (!server) return { error: 'Nie ma takiego serwera.' }
  const threshold = Number(str(form, 'threshold', 4))
  const windowMin = Number(str(form, 'windowMin', 5))
  if (!Number.isInteger(threshold) || threshold < 2 || threshold > 100) return { error: 'Próg: od 2 do 100 ścieżek.' }
  if (!Number.isInteger(windowMin) || windowMin < 1 || windowMin > 1440) return { error: 'Okno: od 1 do 1440 minut.' }
  const allow = str(form, 'allow', 4000)
    .split(/[\s,]+/)
    .filter(Boolean)
  const wrong = allow.filter((a) => !parseAllowEntry(a))
  if (wrong.length) return { error: `Niepoprawne wpisy: ${wrong.slice(0, 3).join(', ')}` }
  if (allow.length > 200) return { error: 'Najwyżej 200 wyjątków.' }
  const autoban = { enabled: form.get('enabled') === 'on', threshold, windowMin, allow }
  await q('update server set autoban = $2 where id = $1', [server.id, JSON.stringify(autoban)])
  await audit(admin.email, 'autoban serwera', `${slug} ${autoban.enabled ? `wł. ${threshold}/${windowMin} min` : 'wył.'}, wyjątki: ${allow.length}`)
  revalidatePath(`/s/${slug}`, 'layout')
  return { ok: true }
}
