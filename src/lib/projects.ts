
import { createHash, randomBytes } from 'node:crypto'
import { one, q } from './db'

export interface ProjectRow {
  id: number
  slug: string
  name: string
  key_prefix: string
  altcha_key: string
  config: unknown
  created_at: Date
}

export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex')

/** Nowy klucz API: pokazywany raz, w bazie zostaje tylko skrót. */
export function newApiKey(slug: string) {
  const key = `kc_${slug}_${randomBytes(24).toString('base64url')}`
  return { key, hash: hashKey(key), prefix: key.slice(0, slug.length + 8) }
}

export async function projectByKey(key: string | null): Promise<ProjectRow | null> {
  if (!key || key.length > 200) return null
  return one<ProjectRow>('select id, slug, name, key_prefix, altcha_key, config, created_at from project where key_hash = $1', [hashKey(key)])
}

/** Projekt z nagłówka Authorization: Bearer <klucz>. */
export async function projectFromRequest(request: Request): Promise<ProjectRow | null> {
  const header = request.headers.get('authorization') ?? ''
  const key = header.startsWith('Bearer ') ? header.slice(7).trim() : null
  return projectByKey(key)
}

export async function listProjects(): Promise<ProjectRow[]> {
  return q<ProjectRow>('select id, slug, name, key_prefix, altcha_key, config, created_at from project order by name')
}

export async function projectBySlug(slug: string): Promise<ProjectRow | null> {
  return one<ProjectRow>('select id, slug, name, key_prefix, altcha_key, config, created_at from project where slug = $1', [slug])
}

export async function createProject(slug: string, name: string) {
  const { key, hash, prefix } = newApiKey(slug)
  await q('insert into project (slug, name, key_hash, key_prefix, altcha_key) values ($1, $2, $3, $4, $5)', [
    slug,
    name,
    hash,
    prefix,
    randomBytes(32).toString('hex'),
  ])
  return key
}

export async function rotateKey(slug: string) {
  const { key, hash, prefix } = newApiKey(slug)
  await q('update project set key_hash = $2, key_prefix = $3 where slug = $1', [slug, hash, prefix])
  return key
}
