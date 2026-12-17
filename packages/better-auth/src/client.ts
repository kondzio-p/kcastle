import type { BetterAuthClientPlugin } from 'better-auth/client'

/**
 * Klient KCastle: gdy serwer odpowie wyzwaniem ALTCHA, przeglądarka sama rozwiązuje zadanie
 * proof-of-work (SHA-256, zwykle ułamek sekundy) i powtarza żądanie. Użytkownik nic nie klika.
 *
 * @example
 * createAuthClient({ plugins: [kcastleClient()] })
 */
interface Challenge {
  algorithm: string
  challenge: string
  maxnumber?: number
  salt: string
  signature: string
}

const HEADER = 'x-kcastle-solution'
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')

/** Szuka liczby n, dla której SHA-256(salt + n) daje wskazany skrót. Paczkami, żeby nie blokować strony. */
export async function solveChallenge(c: Challenge): Promise<string | null> {
  if (c.algorithm !== 'SHA-256' || !globalThis.crypto?.subtle) return null
  const max = c.maxnumber ?? 1_000_000
  const enc = new TextEncoder()
  const batch = 500
  for (let start = 0; start <= max; start += batch) {
    const end = Math.min(max, start + batch - 1)
    const hashes = await Promise.all(
      Array.from({ length: end - start + 1 }, (_, i) => crypto.subtle.digest('SHA-256', enc.encode(c.salt + (start + i)))),
    )
    const found = hashes.findIndex((h) => hex(h) === c.challenge)
    if (found >= 0) {
      const payload = { algorithm: c.algorithm, challenge: c.challenge, number: start + found, salt: c.salt, signature: c.signature }
      return btoa(JSON.stringify(payload))
    }
  }
  return null
}

export const kcastleClient = () =>
  ({
    id: 'kcastle',
    fetchPlugins: [
      {
        id: 'kcastle-altcha',
        name: 'KCastle ALTCHA',
        hooks: {
          async onResponse(context) {
            if (context.response.status !== 403) return
            const body = (await context.response.clone().json().catch(() => null)) as { code?: string; challenge?: Challenge } | null
            if (body?.code !== 'KCASTLE_CHALLENGE' || !body.challenge) return
            const solution = await solveChallenge(body.challenge)
            if (!solution) return
            const request = context.request as unknown as RequestInit & { url: string | URL }
            const headers = new Headers(request.headers)
            headers.set(HEADER, solution)
            return fetch(request.url, { ...request, headers })
          },
        },
      },
    ],
  }) satisfies BetterAuthClientPlugin
