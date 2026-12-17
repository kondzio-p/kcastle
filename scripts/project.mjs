// Nowy projekt: node scripts/project.mjs <identyfikator> "<Nazwa>". Pokazuje klucz API raz.
import { createHash, randomBytes } from 'node:crypto'
import pg from 'pg'

const [slug, name] = process.argv.slice(2)
if (!slug || !name || !/^[a-z0-9-]{2,32}$/.test(slug)) {
  console.error('użycie: node scripts/project.mjs <identyfikator a-z0-9-> "<Nazwa>"')
  process.exit(1)
}
const key = `kc_${slug}_${randomBytes(24).toString('base64url')}`
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
await client.query('insert into project (slug, name, key_hash, key_prefix, altcha_key) values ($1, $2, $3, $4, $5)', [
  slug,
  name,
  createHash('sha256').update(key).digest('hex'),
  key.slice(0, slug.length + 8),
  randomBytes(32).toString('hex'),
])
await client.end()
console.log(`projekt ${slug}, klucz API (zapisz w .env aplikacji jako KCASTLE_API_KEY):`)
console.log(key)
