// Klient Better Auth ze kcastleClient(): wyzwanie ALTCHA rozwiązuje się samo, bez zmian w formularzach.
// Wymaga działającej KCastle i KCASTLE_API_KEY projektu testowego (jak attack.test.mjs).
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomInt } from 'node:crypto'
import { test } from 'node:test'
import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { createAuthClient } from 'better-auth/client'
import { toNodeHandler } from 'better-auth/node'
import { kcastle } from '../packages/better-auth/dist/index.js'
import { kcastleClient } from '../packages/better-auth/dist/client.js'

const KEY = process.env.KCASTLE_API_KEY
const KCASTLE_URL = process.env.KCASTLE_URL ?? 'http://localhost:8300'

test('formularz logowania dostaje zwykły błąd hasła, a wyzwanie rozwiązuje się w tle', async () => {
  const port = 8400 + randomInt(500)
  const base = `http://127.0.0.1:${port}`
  const auth = betterAuth({
    baseURL: base,
    secret: 'test-secret-test-secret-test-secret-123',
    database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    emailAndPassword: { enabled: true },
    rateLimit: { enabled: false },
    advanced: { ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } },
    logger: { level: 'error' },
    plugins: [kcastle({ url: KCASTLE_URL, apiKey: KEY })],
  })
  const server = createServer(toNodeHandler(auth)).listen(port)
  const ip = `83.${randomInt(1, 255)}.${randomInt(1, 255)}.${randomInt(1, 255)}`
  const client = createAuthClient({
    baseURL: base,
    plugins: [kcastleClient()],
    fetchOptions: { headers: { 'x-forwarded-for': ip, origin: base } },
  })
  try {
    const statuses = []
    for (let i = 1; i <= 14; i++) {
      const { error } = await client.signIn.email({ email: `kto${i}@example.com`, password: 'zgadywane123' })
      statuses.push(error?.status)
    }
    console.log('  statusy widziane przez formularz:', statuses.join(','))
    assert.ok(statuses.every((s) => s === 401), 'po wyzwaniu formularz widzi zwykłe 401, nie 403')
  } finally {
    server.close()
  }
})
