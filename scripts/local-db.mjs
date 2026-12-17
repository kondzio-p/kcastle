// Lokalny PostgreSQL bez Dockera (PGlite) do pracy i testów na Windows: port 54329, dane w ./dane/pglite.
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { mkdirSync } from 'node:fs'

if (!process.argv.includes('--memory')) mkdirSync('./dane', { recursive: true })

const db = await PGlite.create(process.argv.includes('--memory') ? undefined : './dane/pglite')
const server = new PGLiteSocketServer({ db, port: 54329, host: '127.0.0.1', maxConnections: 20 })
await server.start()
console.log('[pglite] postgresql://postgres@127.0.0.1:54329/postgres')
process.on('SIGINT', async () => { await server.stop(); await db.close(); process.exit(0) })
