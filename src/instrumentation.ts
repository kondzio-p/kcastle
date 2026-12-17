/** Przy starcie serwera: migracje bazy, baza GeoIP i sprzątanie (tylko w środowisku Node.js). */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { start } = await import('./lib/startup')
    await start()
  }
}
