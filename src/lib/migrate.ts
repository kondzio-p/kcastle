import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'

/** Wykonuje pliki migrations/*.sql, których jeszcze nie ma w tabeli schema_migration. */
export async function runMigrations(databaseUrl = process.env.DATABASE_URL) {
  const client = new pg.Client({ connectionString: databaseUrl })
  await client.connect()
  try {
    await client.query('select pg_advisory_lock(7310)')
    await client.query('create table if not exists schema_migration (name text primary key, applied_at timestamptz not null default now())')
    const dir = path.join(process.cwd(), 'migrations')
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
    const done = new Set((await client.query('select name from schema_migration')).rows.map((r) => r.name))
    for (const file of files) {
      if (done.has(file)) continue
      await client.query('begin')
      try {
        await client.query(await readFile(path.join(dir, file), 'utf8'))
        await client.query('insert into schema_migration (name) values ($1)', [file])
        await client.query('commit')
        console.log(`[migracje] ${file}`)
      } catch (error) {
        await client.query('rollback')
        throw error
      }
    }
  } finally {
    await client.query('select pg_advisory_unlock(7310)').catch(() => {})
    await client.end()
  }
}
