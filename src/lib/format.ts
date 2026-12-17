const regions = new Intl.DisplayNames(['pl'], { type: 'region' })

export function countryName(code: string | null | undefined) {
  if (!code) return '—'
  try {
    return regions.of(code) ?? code
  } catch {
    return code
  }
}

/** Kod kraju jako krótka etykieta (emoji flag nie wyświetlają się na Windows). */
export function flag(code: string | null | undefined) {
  return code && code.length === 2 ? code.toUpperCase() : ''
}

const dateTime = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateOnly = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', year: 'numeric' })

export const fmtDateTime = (d: Date | string) => dateTime.format(new Date(d))
export const fmtDate = (d: Date | string) => dateOnly.format(new Date(d))

export function ago(d: Date | string) {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000)
  if (s < 60) return `${Math.max(s, 0)} s temu`
  if (s < 3600) return `${Math.floor(s / 60)} min temu`
  if (s < 86400) return `${Math.floor(s / 3600)} h temu`
  return `${Math.floor(s / 86400)} d temu`
}

/** Krótki opis przeglądarki i systemu z nagłówka User-Agent. */
export function device(ua: string | null | undefined) {
  if (!ua) return '—'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /curl|python|node|axios|Go-http/i.test(ua) ? 'skrypt' : 'inna'
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} · ${os}` : browser
}

export const EVENT_STYLE: Record<string, { label: string; dot: string; text: string }> = {
  sign_in: { label: 'Logowanie', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  sign_in_failed: { label: 'Nieudane logowanie', dot: 'bg-amber-400', text: 'text-amber-300' },
  sign_out: { label: 'Wylogowanie', dot: 'bg-zinc-500', text: 'text-zinc-400' },
  sign_up: { label: 'Rejestracja', dot: 'bg-sky-400', text: 'text-sky-300' },
  password_reset_request: { label: 'Prośba o reset hasła', dot: 'bg-violet-400', text: 'text-violet-300' },
  password_reset: { label: 'Reset hasła', dot: 'bg-violet-400', text: 'text-violet-300' },
  challenge: { label: 'Wyzwanie ALTCHA', dot: 'bg-orange-400', text: 'text-orange-300' },
  blocked: { label: 'Zablokowano', dot: 'bg-red-500', text: 'text-red-400' },
}

export const RULE_LABELS: Record<string, string> = {
  credential_stuffing: 'Credential stuffing',
  velocity: 'Velocity',
  manual: 'Ręczna',
  INVALID_EMAIL_OR_PASSWORD: 'Błędny e-mail lub hasło',
  INVALID_PASSWORD: 'Błędne hasło',
  EMAIL_NOT_VERIFIED: 'Niepotwierdzony e-mail',
  USER_NOT_FOUND: 'Brak konta',
}
