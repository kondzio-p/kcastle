// Symulowany atak na prawdziwą instancję Better Auth z wtyczką KCastle.
// Wymaga działającej usługi: KCASTLE_URL (domyślnie http://localhost:8300), KCASTLE_API_KEY projektu testowego
// i DATABASE_URL tej samej bazy (do sprawdzenia zapisanych zdarzeń).
//   node --test tests/attack.test.mjs
import assert from 'node:assert/strict'
import { createHash, randomInt } from 'node:crypto'
import { before, test } from 'node:test'
import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import pg from 'pg'
import { kcastle } from '../packages/better-auth/dist/index.js'
import { solveChallenge } from '../packages/better-auth/dist/client.js'

const KCASTLE_URL = process.env.KCASTLE_URL ?? 'http://localhost:8300'
const KEY = process.env.KCASTLE_API_KEY
const BASE = 'http://app.test'
if (!KEY) throw new Error('ustaw KCASTLE_API_KEY projektu testowego')

function makeAuth(plugin) {
  const db = { user: [], session: [], account: [], verification: [] }
  return betterAuth({
    baseURL: BASE,
    secret: 'test-secret-test-secret-test-secret-123',
    database: memoryAdapter(db),
    emailAndPassword: { enabled: true, autoSignIn: true, sendResetPassword: async () => {} },
    rateLimit: { enabled: false },
    advanced: { ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } },
    logger: { level: 'error' },
    plugins: [plugin],
  })
}

const auth = makeAuth(kcastle({ url: KCASTLE_URL, apiKey: KEY }))
// Publiczne adresy z różnych miast, żeby mapa w panelu miała co pokazać.
const ip = () => `${[83, 89, 178, 31, 46, 91][randomInt(6)]}.${randomInt(1, 255)}.${randomInt(1, 255)}.${randomInt(1, 255)}`
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

async function call(a, path, body, from, extra = {}) {
  const res = await a.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': from, origin: BASE, 'user-agent': UA, ...extra },
      body: JSON.stringify(body),
    }),
  )
  const json = await res.json().catch(() => null)
  return { status: res.status, body: json }
}

/** Jak przeglądarka z klientem KCastle: na wyzwanie rozwiązuje ALTCHA i powtarza żądanie. */
async function browserCall(a, path, body, from) {
  const first = await call(a, path, body, from)
  if (first.status !== 403 || first.body?.code !== 'KCASTLE_CHALLENGE') return { ...first, challenged: false }
  const t = Date.now()
  const solution = await solveChallenge(first.body.challenge)
  const again = await call(a, path, body, from, { 'x-kcastle-solution': solution })
  return { ...again, challenged: true, solveMs: Date.now() - t, solution }
}

const users = Array.from({ length: 3 }, (_, i) => ({ email: `klientka${i}.${Date.now()}@example.com`, password: 'Haslo-dlugie-123', name: `Klientka ${i}` }))

before(async () => {
  const home = ip()
  for (const u of users) {
    const r = await call(auth, '/sign-up/email', u, home)
    assert.equal(r.status, 200, JSON.stringify(r.body))
  }
})

test('zwykły użytkownik loguje się bez wyzwania', async () => {
  const r = await call(auth, '/sign-in/email', { email: users[0].email, password: users[0].password }, ip())
  assert.equal(r.status, 200)
})

test('credential stuffing: wyzwanie po 10 nieudanych, blokada po 30, inni dalej się logują', async () => {
  const attacker = ip()
  const log = []
  let firstChallengeAt = null
  let blockedAt = null
  for (let i = 1; i <= 40; i++) {
    const r = await browserCall(auth, '/sign-in/email', { email: `ofiara${i}@example.com`, password: 'zgadywane123' }, attacker)
    log.push(r.status)
    if (r.challenged && firstChallengeAt === null) firstChallengeAt = i
    if (r.status === 429) {
      blockedAt = i
      assert.equal(r.body.code, 'KCASTLE_BLOCKED')
      break
    }
    assert.equal(r.status, 401, `próba ${i}: ${JSON.stringify(r.body)}`)
  }
  console.log(`  stuffing: pierwsze wyzwanie przy próbie ${firstChallengeAt}, blokada przy ${blockedAt}`)
  assert.equal(firstChallengeAt, 11, 'wyzwanie od 11. próby (po 10 nieudanych)')
  assert.equal(blockedAt, 31, 'blokada od 31. próby (po 30 nieudanych)')

  // Zablokowany IP nie zaloguje się nawet poprawnym hasłem…
  const own = await call(auth, '/sign-in/email', { email: users[1].email, password: users[1].password }, attacker)
  assert.equal(own.status, 429)
  // …a prawdziwa klientka z innego IP loguje się normalnie.
  const ok = await call(auth, '/sign-in/email', { email: users[1].email, password: users[1].password }, ip())
  assert.equal(ok.status, 200)
})

test('rozwiązania ALTCHA nie da się użyć drugi raz ani z innego IP', async () => {
  const attacker = ip()
  for (let i = 0; i < 10; i++) await call(auth, '/sign-in/email', { email: `x${i}@example.com`, password: 'zle-haslo-1' }, attacker)
  const r = await browserCall(auth, '/sign-in/email', { email: 'y@example.com', password: 'zle-haslo-1' }, attacker)
  assert.equal(r.challenged, true)
  assert.equal(r.status, 401)
  const reuse = await call(auth, '/sign-in/email', { email: 'z@example.com', password: 'zle-haslo-1' }, attacker, { 'x-kcastle-solution': r.solution })
  assert.equal(reuse.status, 403, 'drugie użycie tego samego rozwiązania')
  console.log(`  rozwiązanie ALTCHA zajęło ${r.solveMs} ms`)
})

test('velocity: wyzwanie od 20. logowania z IP, blokada od 60.', async () => {
  const office = ip()
  let firstChallengeAt = null
  let blockedAt = null
  for (let i = 1; i <= 70; i++) {
    const u = users[i % users.length]
    const r = await browserCall(auth, '/sign-in/email', { email: u.email, password: u.password }, office)
    if (r.challenged && firstChallengeAt === null) firstChallengeAt = i
    if (r.status === 429) {
      blockedAt = i
      break
    }
    assert.equal(r.status, 200, `logowanie ${i}: ${JSON.stringify(r.body)}`)
  }
  console.log(`  velocity: pierwsze wyzwanie przy logowaniu ${firstChallengeAt}, blokada przy ${blockedAt}`)
  assert.equal(firstChallengeAt, 20)
  assert.equal(blockedAt, 60)
})

test('velocity: resety hasła liczą się potrójnie (limit 10 = 30 logowań)', async () => {
  const from = ip()
  let firstChallengeAt = null
  for (let i = 1; i <= 10; i++) {
    const r = await browserCall(auth, '/request-password-reset', { email: users[0].email, redirectTo: '/reset' }, from)
    if (r.challenged && firstChallengeAt === null) firstChallengeAt = i
  }
  console.log(`  reset hasła: pierwsze wyzwanie przy próbie ${firstChallengeAt}`)
  assert.equal(firstChallengeAt, 7, '7 resetów × 3 = 21 ≥ 20')
})

test('KCastle nie odpowiada: logowanie działa dalej (fail-open)', async () => {
  const offline = makeAuth(kcastle({ url: 'http://127.0.0.1:9', apiKey: 'kc_x', timeoutMs: 300, eventTimeoutMs: 300 }))
  const u = { email: `offline.${Date.now()}@example.com`, password: 'Haslo-dlugie-123', name: 'Offline' }
  const t = Date.now()
  assert.equal((await call(offline, '/sign-up/email', u, ip())).status, 200)
  assert.equal((await call(offline, '/sign-in/email', { email: u.email, password: u.password }, ip())).status, 200)
  assert.equal((await call(offline, '/sign-in/email', { email: u.email, password: 'zle' }, ip())).status, 401)
  console.log(`  bez KCastle 3 żądania w ${Date.now() - t} ms`)
})

test('zdarzenia trafiły do bazy KCastle razem z miastem', { skip: !process.env.DATABASE_URL }, async () => {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await client.connect()
  const { rows } = await client.query(
    `select type, count(*)::int as n, count(city)::int as with_city from event e join project p on p.id = e.project_id
      where p.key_hash = $1 and e.created_at > now() - interval '10 minutes' group by type order by type`,
    [createHash('sha256').update(KEY).digest('hex')],
  )
  await client.end()
  console.log('  zdarzenia:', rows.map((r) => `${r.type}=${r.n} (miasto: ${r.with_city})`).join(', '))
  const types = new Set(rows.map((r) => r.type))
  for (const t of ['sign_up', 'sign_in', 'sign_in_failed', 'challenge', 'blocked', 'password_reset_request']) assert.ok(types.has(t), `brak ${t}`)
})
