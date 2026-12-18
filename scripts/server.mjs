// Nowy serwer (agent): node scripts/server.mjs <identyfikator> "<Nazwa>". Pokazuje klucz agenta raz.
import { createHash, randomBytes } from 'node:crypto'
import pg from 'pg'

const [slug, name] = process.argv.slice(2)
if (!slug || !name || !/^[a-z0-9-]{2,32}$/.test(slug)) {
  console.error('użycie: node scripts/server.mjs <identyfikator a-z0-9-> "<Nazwa>"')
  process.exit(1)
}
const key = `ks_${slug}_${randomBytes(24).toString('base64url')}`
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
await client.query('insert into server (slug, name, key_hash, key_prefix) values ($1, $2, $3, $4)', [
  slug,
  name,
  createHash('sha256').update(key).digest('hex'),
  key.slice(0, slug.length + 8),
])
await client.end()
console.log(`serwer ${slug}, klucz agenta (KCASTLE_AGENT_KEY w agent/.env):`)
console.log(key)
