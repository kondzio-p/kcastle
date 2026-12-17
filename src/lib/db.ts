
import pg from 'pg'

const globalForDb = globalThis as unknown as { kcastlePool?: pg.Pool }

/** Wspólna pula połączeń z PostgreSQL (jedna na proces, także przy przeładowaniu w trybie dev). */
export const pool =
  globalForDb.kcastlePool ??
  new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.PG_POOL_MAX ?? 10),
  })
if (process.env.NODE_ENV !== 'production') globalForDb.kcastlePool = pool

export async function q<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  const result = await pool.query<T>(text, params)
  return result.rows
}

export async function one<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params)
  return rows[0] ?? null
}
