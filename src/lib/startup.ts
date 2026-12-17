import { loadGeo } from './geo'
import { cleanup } from './maintenance'
import { runMigrations } from './migrate'

export async function start() {
  await runMigrations()
  void loadGeo()
  const tidy = () => void cleanup().catch((e) => console.warn('[sprzątanie]', e))
  tidy()
  setInterval(tidy, 6 * 3600_000).unref()
  // Raz na dobę sprawdza, czy nie ma nowszej bazy GeoIP.
  setInterval(() => void loadGeo(true), 24 * 3600_000).unref()
}
