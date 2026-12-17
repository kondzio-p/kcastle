// Konto do panelu: node scripts/admin.mjs <email> [hasło]. Bez hasła generuje losowe i pokazuje je raz.
import { randomBytes, scryptSync } from 'node:crypto'
import pg from 'pg'

const [email, given] = process.argv.slice(2)
if (!email) {
  console.error('użycie: node scripts/admin.mjs <email> [hasło]')
  process.exit(1)
}
const password = given ?? randomBytes(12).toString('base64url')
const salt = randomBytes(16)
const key = scryptSync(password, salt, 64, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
const hash = `scrypt$${salt.toString('base64')}$${key.toString('base64')}`
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
await client.query(
  'insert into admin (email, password_hash) values (lower($1), $2) on conflict (email) do update set password_hash = excluded.password_hash',
  [email, hash],
)
// Zmiana hasła wylogowuje wszystkie sesje tego konta.
await client.query('update admin_session set expires_at = now() where admin_id = (select id from admin where email = lower($1))', [email])
await client.end()
console.log(`konto: ${email.toLowerCase()}`)
if (!given) console.log(`hasło: ${password}`)
