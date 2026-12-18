import Link from 'next/link'
import { TrafficChart } from '@/components/Charts'
import { serverBySlug, serverSeries, sites, topErrorPaths, topScanPaths } from '@/lib/servers'
import { Header, TopList, rangeOf } from '../ui'

export default async function SitesPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ d?: string }> }) {
  const { slug } = await params
  const days = rangeOf((await searchParams).d)
  const server = (await serverBySlug(slug))!
  const [points, rows, scans, errors] = await Promise.all([serverSeries(server.id, days), sites(server.id, days), topScanPaths(server.id, days), topErrorPaths(server.id, days)])
  const total = rows.reduce((n, r) => n + r.requests, 0)
  const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—')
  return (
    <div className="space-y-6">
      <Header server={server} title="Strony" days={days} sub={`${total.toLocaleString('pl-PL')} żądań`} />
      <section className="card">
        <div className="card-h">
          <span>Ruch HTTP {days === 1 ? 'co godzinę' : 'dziennie'}</span>
          <span className="normal-case tracking-normal text-zinc-600">
            <span className="text-emerald-400">●</span> poprawne · <span className="text-amber-400">●</span> błędy
          </span>
        </div>
        <div className="p-3">
          <TrafficChart data={points} hourly={days === 1} />
        </div>
      </section>

      <section className="card overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-zinc-800/80 text-left text-xs text-zinc-500">
              <th className="px-4 py-3 font-normal">Domena</th>
              <th className="px-2 py-3 text-right font-normal">Żądania</th>
              <th className="px-2 py-3 text-right font-normal">Adresy IP</th>
              <th className="px-2 py-3 text-right font-normal">4xx</th>
              <th className="px-2 py-3 text-right font-normal">5xx</th>
              <th className="px-2 py-3 text-right font-normal">Skany</th>
              <th className="px-4 py-3 font-normal">Udział skanów</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-zinc-500">Agent nie przysłał jeszcze logów reverse proxy.</td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.host} className="hover:bg-zinc-900/40">
                <td className="px-4 py-2.5">
                  <Link href={`/s/${slug}/zdarzenia?source=http&host=${encodeURIComponent(r.host)}`} className="text-zinc-100 hover:underline">
                    {r.host}
                  </Link>
                  {r.isIp && <span className="ml-2 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">wejście po samym IP</span>}
                </td>
                <td className="px-2 py-2.5 text-right font-mono text-zinc-300">{r.requests.toLocaleString('pl-PL')}</td>
                <td className="px-2 py-2.5 text-right font-mono text-zinc-500">{r.visitors.toLocaleString('pl-PL')}</td>
                <td className="px-2 py-2.5 text-right font-mono text-zinc-400">{r.clientErrors || ''}</td>
                <td className={`px-2 py-2.5 text-right font-mono ${r.serverErrors ? 'text-orange-400' : 'text-zinc-600'}`}>{r.serverErrors || ''}</td>
                <td className="px-2 py-2.5 text-right font-mono text-amber-300">{r.scans || ''}</td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-28 rounded bg-zinc-800">
                      <div className="h-1.5 rounded bg-amber-400/80" style={{ width: pct(r.scans, r.requests) }} />
                    </div>
                    <span className="font-mono text-xs text-zinc-500">{pct(r.scans, r.requests)}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <TopList title="Najczęściej skanowane ścieżki" rows={scans} empty="Brak skanów." href={(v) => `/s/${slug}/zdarzenia?source=http&path=${encodeURIComponent(v)}`} />
        <TopList title="Najczęstsze błędy (domena + ścieżka)" rows={errors} empty="Brak błędów." />
      </section>
    </div>
  )
}
