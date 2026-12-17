
import { createWriteStream } from 'node:fs'
import { mkdir, rename, stat } from 'node:fs/promises'
import { isIP } from 'node:net'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import maxmind, { type CityResponse, type Reader } from 'maxmind'

/**
 * Geolokalizacja offline. Baza .mmdb leży na dysku usługi i adresy IP nie wychodzą na zewnątrz.
 * GEOIP_PATH wskazuje GeoLite2-City.mmdb (MaxMind, wymaga konta) albo dowolny plik w tym formacie;
 * bez niego usługa raz w miesiącu pobiera bezpłatną bazę DB-IP City Lite (CC BY 4.0).
 */
const dir = process.env.GEO_DIR ?? path.join(process.cwd(), 'dane', 'geo')
const auto = path.join(dir, 'dbip-city-lite.mmdb')
let reader: Reader<CityResponse> | null = null
let loading: Promise<void> | null = null

export interface Geo {
  country: string | null
  city: string | null
  lat: number | null
  lon: number | null
}

async function fresh(file: string, days: number) {
  try {
    return Date.now() - (await stat(file)).mtimeMs < days * 86_400_000
  } catch {
    return false
  }
}

async function download() {
  if (process.env.GEO_AUTO_DOWNLOAD === 'false') return
  if (await fresh(auto, 32)) return
  await mkdir(dir, { recursive: true })
  const month = new Date().toISOString().slice(0, 7)
  for (const m of [month, new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 7)]) {
    const res = await fetch(`https://download.db-ip.com/free/dbip-city-lite-${m}.mmdb.gz`)
    if (!res.ok || !res.body) continue
    const tmp = `${auto}.tmp`
    await pipeline(Readable.fromWeb(res.body as never), createGunzip(), createWriteStream(tmp))
    await rename(tmp, auto)
    console.log(`[geo] pobrano DB-IP City Lite ${m}`)
    return
  }
  console.warn('[geo] nie udało się pobrać bazy DB-IP')
}

/** Ładuje bazę (i w razie potrzeby pobiera). Błędy nie zatrzymują usługi: zdarzenia trafiają bez miasta. */
export function loadGeo(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    try {
      const custom = process.env.GEOIP_PATH
      let file = custom && (await fresh(custom, 10_000)) ? custom : null
      if (!file) {
        await download()
        if (await fresh(auto, 10_000)) file = auto
      }
      if (file) {
        reader = await maxmind.open<CityResponse>(file)
        console.log(`[geo] baza: ${path.basename(file)}`)
      }
    } catch (error) {
      console.warn('[geo] baza niedostępna', error)
    }
  })()
  return loading
}

const PRIVATE = [/^10\./, /^127\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^::1$/, /^f[cd]/i, /^fe80/i]

export async function lookup(ip: string | null | undefined): Promise<Geo> {
  const empty = { country: null, city: null, lat: null, lon: null }
  if (!ip || !isIP(ip) || PRIVATE.some((r) => r.test(ip))) return empty
  await loadGeo()
  const hit = reader?.get(ip)
  if (!hit) return empty
  return {
    country: hit.country?.iso_code ?? hit.registered_country?.iso_code ?? null,
    city: (hit.city?.names as Record<string, string> | undefined)?.pl ?? hit.city?.names?.en ?? null,
    lat: hit.location?.latitude ?? null,
    lon: hit.location?.longitude ?? null,
  }
}
