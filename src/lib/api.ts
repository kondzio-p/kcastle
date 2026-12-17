import 'server-only'
import { isIP } from 'node:net'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { EVENT_TYPES } from './events'

const str = (n: number) => z.string().max(n).nullish()
const ip = z
  .string()
  .max(64)
  .nullish()
  .refine((v) => !v || isIP(v.trim()) !== 0, 'niepoprawny adres IP')
  .transform((v) => v?.trim() || null)
const ua = z.string().nullish().transform((v) => v?.slice(0, 400) ?? null)

export const eventSchema = z.object({
  type: z.enum(EVENT_TYPES),
  ip,
  email: str(320),
  userId: str(128),
  userName: str(200),
  userCreatedAt: str(40),
  userAgent: ua,
  reason: str(200),
  path: str(200),
})

export const decideSchema = z.object({
  action: z.enum(['sign_in', 'sign_up', 'password_reset']),
  ip,
  email: str(320),
  userAgent: ua,
  path: str(200),
  solution: str(2000),
})

export const unauthorized = () => NextResponse.json({ error: 'nieprawidłowy klucz' }, { status: 401 })
export const badRequest = (detail?: unknown) => NextResponse.json({ error: 'nieprawidłowe dane', detail }, { status: 400 })
export const tooMany = () => NextResponse.json({ error: 'za dużo żądań' }, { status: 429, headers: { 'Retry-After': '60' } })

/** Czyta JSON z limitem rozmiaru (domyślnie 64 KB); większe albo niepoprawne ciało daje null. */
export async function readJson(request: Request, maxBytes = 64 * 1024): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > maxBytes) return null
  const text = await request.text().catch(() => '')
  if (!text || Buffer.byteLength(text) > maxBytes) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const buckets = new Map<string, { tokens: number; at: number }>()

/**
 * Limit żądań na projekt (token bucket w pamięci procesu): chroni bazę, gdyby klucz API wyciekł.
 * Domyślnie 1200 zdarzeń i 600 decyzji na minutę na projekt.
 */
export function allow(key: string, perMinute: number): boolean {
  const now = Date.now()
  const b = buckets.get(key) ?? { tokens: perMinute, at: now }
  b.tokens = Math.min(perMinute, b.tokens + ((now - b.at) / 60_000) * perMinute)
  b.at = now
  if (b.tokens < 1) {
    buckets.set(key, b)
    return false
  }
  b.tokens -= 1
  buckets.set(key, b)
  return true
}
