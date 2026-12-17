import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api'

/**
 * KCastle dla Better Auth: wysyła zdarzenia logowania do panelu KCastle i przed logowaniem,
 * rejestracją i resetem hasła pyta usługę o decyzję (przepuść, wyzwanie ALTCHA, blokada).
 *
 * Gdy usługa nie odpowiada w `timeoutMs`, logowanie działa dalej (fail-open).
 *
 * @example
 * plugins: [kcastle()] // KCASTLE_URL i KCASTLE_API_KEY z env
 */
export interface KCastleOptions {
  /** Adres usługi, np. http://kcastle:3000. Domyślnie KCASTLE_URL. */
  url?: string
  /** Klucz API projektu. Domyślnie KCASTLE_API_KEY. */
  apiKey?: string
  /** Ile czekać na decyzję, zanim logowanie pójdzie dalej bez niej. Domyślnie 800 ms. */
  timeoutMs?: number
  /** Ile czekać na zapis zdarzenia. Domyślnie 1500 ms. */
  eventTimeoutMs?: number
  /** false: tylko zdarzenia w panelu, bez wyzwań i blokad. Domyślnie true. */
  protect?: boolean
  /** Nagłówki z adresem IP klienta. Domyślnie advanced.ipAddress.ipAddressHeaders albo x-forwarded-for. */
  ipHeaders?: string[]
  /** Co ile najwyżej zgłaszać aktywność zalogowanego użytkownika. Domyślnie 1 h. */
  activityIntervalMs?: number
}

type Action = 'sign_in' | 'sign_up' | 'password_reset'
type Decision =
  | { decision: 'allow' }
  | { decision: 'challenge'; reason: string; challenge: unknown }
  | { decision: 'block'; reason: string; retryAfter: number }

const SIGN_IN = new Set(['/sign-in/email', '/sign-in/username', '/sign-in/phone-number'])
const SIGN_UP = new Set(['/sign-up/email'])
const RESET_REQUEST = new Set(['/forget-password', '/request-password-reset', '/forget-password/email-otp', '/email-otp/request-password-reset'])
const RESET_DONE = new Set(['/reset-password', '/email-otp/reset-password'])
const WATCHED = new Set([...SIGN_IN, ...SIGN_UP, ...RESET_REQUEST, ...RESET_DONE, '/sign-out', '/get-session'])

export const SOLUTION_HEADER = 'x-kcastle-solution'

interface UserLike {
  id?: string
  email?: string
  name?: string
  createdAt?: Date | string
}

function actionFor(path: string): Action | null {
  if (SIGN_IN.has(path)) return 'sign_in'
  if (SIGN_UP.has(path)) return 'sign_up'
  if (RESET_REQUEST.has(path)) return 'password_reset'
  return null
}

function isError(value: unknown): value is { status?: unknown; body?: { code?: string } } {
  return value instanceof APIError || (typeof value === 'object' && value !== null && 'statusCode' in value && 'body' in value)
}

export const kcastle = (options: KCastleOptions = {}) => {
  const url = (options.url ?? process.env.KCASTLE_URL ?? '').replace(/\/$/, '')
  const apiKey = options.apiKey ?? process.env.KCASTLE_API_KEY ?? ''
  const enabled = Boolean(url && apiKey)
  const timeoutMs = options.timeoutMs ?? 800
  const eventTimeoutMs = options.eventTimeoutMs ?? 1500
  const protect = options.protect ?? true
  const activityMs = options.activityIntervalMs ?? 3_600_000
  const lastActive = new Map<string, number>()
  let warned = 0

  if (!enabled && process.env.NODE_ENV === 'production') console.warn('[kcastle] brak KCASTLE_URL albo KCASTLE_API_KEY, wtyczka nic nie robi')

  async function call<T>(path: string, body: unknown, timeout: number): Promise<T | null> {
    try {
      const res = await fetch(`${url}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return (await res.json()) as T
    } catch (error) {
      // Najwyżej jeden wpis na minutę, żeby awaria KCastle nie zalała logów aplikacji.
      if (Date.now() - warned > 60_000) {
        warned = Date.now()
        console.warn(`[kcastle] ${path} nie odpowiada, logowanie działa dalej`, error instanceof Error ? error.message : error)
      }
      return null
    }
  }

  function ipOf(headers: Headers | undefined, configured: string[] | undefined) {
    if (!headers) return null
    for (const name of options.ipHeaders ?? configured ?? ['x-forwarded-for']) {
      const value = headers.get(name)?.split(',')[0]?.trim()
      if (value) return value
    }
    return null
  }

  return {
    id: 'kcastle',
    hooks: {
      before: [
        {
          matcher: (ctx) => enabled && Boolean(ctx.path && WATCHED.has(ctx.path)),
          handler: createAuthMiddleware(async (ctx) => {
            const ip = ipOf(ctx.headers, ctx.context.options.advanced?.ipAddress?.ipAddressHeaders)
            const userAgent = ctx.headers?.get('user-agent') ?? null

            if (ctx.path === '/sign-out') {
              const session = await getSessionFromCtx(ctx).catch(() => null)
              const user = session?.user as UserLike | undefined
              if (user?.id) {
                await call('/api/v1/events', { type: 'sign_out', ip, userAgent, userId: user.id, email: user.email, userName: user.name, path: ctx.path }, eventTimeoutMs)
              }
              return
            }

            const action = actionFor(ctx.path)
            if (!action || !protect) return
            const email = typeof ctx.body?.email === 'string' ? ctx.body.email : null
            const decision = await call<Decision>(
              '/api/v1/decide',
              { action, ip, email, userAgent, path: ctx.path, solution: ctx.headers?.get(SOLUTION_HEADER) ?? null },
              timeoutMs,
            )
            if (!decision || decision.decision === 'allow') return
            if (decision.decision === 'block') {
              throw new APIError(
                'TOO_MANY_REQUESTS',
                { code: 'KCASTLE_BLOCKED', message: 'Było zbyt wiele prób w krótkim czasie. Prosimy odczekać chwilę i spróbować ponownie.' },
                { 'Retry-After': String(decision.retryAfter) },
              )
            }
            throw new APIError('FORBIDDEN', {
              code: 'KCASTLE_CHALLENGE',
              message: 'Potrzebne jest krótkie sprawdzenie przeglądarki. Prosimy spróbować ponownie.',
              challenge: decision.challenge,
            })
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => enabled && Boolean(ctx.path && WATCHED.has(ctx.path) && ctx.path !== '/sign-out'),
          handler: createAuthMiddleware(async (ctx) => {
            const returned = ctx.context.returned as unknown
            const failed = isError(returned)
            const code = failed ? (returned as { body?: { code?: string } }).body?.code : undefined
            if (code?.startsWith('KCASTLE_')) return
            const ip = ipOf(ctx.headers, ctx.context.options.advanced?.ipAddress?.ipAddressHeaders)
            const userAgent = ctx.headers?.get('user-agent') ?? null
            const bodyEmail = typeof ctx.body?.email === 'string' ? ctx.body.email : null
            const user = (ctx.context.newSession?.user ?? (returned as { user?: UserLike } | null)?.user) as UserLike | undefined
            const base = {
              ip,
              userAgent,
              path: ctx.path,
              email: user?.email ?? bodyEmail,
              userId: user?.id ?? null,
              userName: user?.name ?? null,
              userCreatedAt: user?.createdAt ? new Date(user.createdAt).toISOString() : null,
            }

            let event: Record<string, unknown> | null = null
            if (SIGN_IN.has(ctx.path)) event = failed ? { ...base, type: 'sign_in_failed', reason: code ?? null } : { ...base, type: 'sign_in' }
            else if (SIGN_UP.has(ctx.path)) event = failed ? null : { ...base, type: 'sign_up' }
            else if (RESET_REQUEST.has(ctx.path)) event = failed ? null : { ...base, type: 'password_reset_request' }
            else if (RESET_DONE.has(ctx.path)) event = failed ? null : { ...base, type: 'password_reset' }
            else if (ctx.path === '/get-session' && !failed && user?.id) {
              const now = Date.now()
              if (now - (lastActive.get(user.id) ?? 0) < activityMs) return
              lastActive.set(user.id, now)
              if (lastActive.size > 50_000) lastActive.clear()
              event = { ...base, type: 'session_active' }
            }
            if (!event) return
            const send = call('/api/v1/events', event, eventTimeoutMs)
            const run = (ctx.context as { runInBackgroundOrAwait?: (p: Promise<unknown>) => Promise<void> }).runInBackgroundOrAwait
            if (run) await run(send)
            else await send
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin
}
