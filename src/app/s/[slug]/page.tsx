import Link from 'next/link'
import { AttacksChart } from '@/components/Charts'
import { Flag } from '@/components/Flag'
import { WorldMap } from '@/components/WorldMap'
import { PORT_NAMES, SERVER_EVENT_STYLE, ago, countryName } from '@/lib/format'
import { maskIp } from '@/lib/mask'
import { privacyOn } from '@/lib/privacy'
import { attackMap, serverBySlug, serverEvents, serverSeries, serverSummary, topAttackers, topCountries, topPorts, topScanPaths, topUsernames } from '@/lib/servers'
import { BanButton } from './bany/BanForms'
import { Header, Place, Stat, TopList, rangeOf } from './ui'

export default async function ServerOverview({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ d?: string }> }) {
  const { slug } = await params
  const days = rangeOf((await searchParams).d)
  const server = (await serverBySlug(slug))!
  const priv = await privacyOn()
  const [s, points, ips, ports, users, paths, ctry, map, recent] = await Promise.all([
    serverSummary(server.id, days),
    serverSeries(server.id, days),
    topAttackers(server.id, days),
    topPorts(server.id, days),
    topUsernames(server.id, days),
    topScanPaths(server.id, days),
    topCountries(server.id, days),
    attackMap(server.id, days),
    serverEvents(server.id, { attacks: true }, 14),
  ])
  const canBan = (server.info?.jails ?? []).includes('kcastle')
  const ctryMax = Math.max(1, ...ctry.map((c) => c.n))
  const range = days === 1 ? '24 h' : `${days} dni`

  return (
    <div className="space-y-6">
      <Header server={server} title="Ataki na serwer" days={days} />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Ataki (24 h)" value={s.attacks24h} tone="text-red-300" hint={`${s.attackers.toLocaleString('pl-PL')} adresów IP w ${range}`} />
        <Stat label={`Próby na zamknięte porty (${range})`} value={s.ports} />
        <Stat label={`Próby SSH (${range})`} value={s.ssh} />
        <Stat label={`Skany stron (${range})`} value={s.scans} hint={`z ${s.requests.toLocaleString('pl-PL')} żądań HTTP`} />
        <Stat className="col-span-2 lg:col-span-1" label="Aktywne bany" value={s.active_bans} hint={`${s.bans} nowych w ${range}`} />
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          <section className="card">
            <div className="card-h">
              <span>Ataki {days === 1 ? 'co godzinę' : 'dziennie'}</span>
              <span className="normal-case tracking-normal text-zinc-600">
                <span className="text-violet-400">●</span> porty · <span className="text-red-400">●</span> SSH · <span className="text-amber-400">●</span> skany stron
              </span>
            </div>
            <div className="p-3">
              <AttacksChart data={points} hourly={days === 1} />
            </div>
          </section>

          <section className="card">
            <div className="card-h">Skąd atakują</div>
            <div className="grid gap-4 p-4 lg:grid-cols-[1fr_240px]">
              <WorldMap points={map} />
              <ul className="space-y-2 text-sm">
                {ctry.length === 0 && <li className="text-zinc-500">Brak ataków w tym okresie.</li>}
                {ctry.map((c) => (
                  <li key={c.v}>
                    <div className="flex justify-between">
                      <span>
                        <Flag code={c.v} /> {countryName(c.v)}
                      </span>
                      <span className="font-mono text-zinc-400">{c.n.toLocaleString('pl-PL')}</span>
                    </div>
                    <div className="mt-1 h-1 rounded bg-zinc-800">
                      <div className="h-1 rounded bg-red-400/70" style={{ width: `${(c.n / ctryMax) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="card">
            <div className="card-h">
              <span>Najbardziej aktywne adresy</span>
              <Link href={`/s/${slug}/zdarzenia?attacks=1`} className="normal-case tracking-normal text-zinc-500 hover:text-zinc-300">dziennik →</Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-zinc-800/80 text-left text-xs text-zinc-500">
                    <th className="px-4 py-2 font-normal">IP</th>
                    <th className="px-2 py-2 font-normal">Miejsce</th>
                    <th className="px-2 py-2 text-right font-normal">Porty</th>
                    <th className="px-2 py-2 text-right font-normal">SSH</th>
                    <th className="px-2 py-2 text-right font-normal">Skany</th>
                    <th className="px-2 py-2 font-normal">Ostatnio</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {ips.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">Cisza. Nikt nie atakował w tym okresie.</td>
                    </tr>
                  )}
                  {ips.map((r) => (
                    <tr key={r.ip}>
                      <td className="px-4 py-2">
                        <Link href={`/s/${slug}/zdarzenia?ip=${encodeURIComponent(r.ip)}`} className="font-mono text-[13px] text-zinc-200 hover:underline">{maskIp(r.ip, priv)}</Link>
                      </td>
                      <td className="px-2 py-2"><Place country={r.country} city={r.city} /></td>
                      <td className="px-2 py-2 text-right font-mono text-violet-300">{r.ports || ''}</td>
                      <td className="px-2 py-2 text-right font-mono text-red-300">{r.ssh || ''}</td>
                      <td className="px-2 py-2 text-right font-mono text-amber-300">{r.scans || ''}</td>
                      <td className="px-2 py-2 text-xs text-zinc-500" suppressHydrationWarning>{ago(r.last)}</td>
                      <td className="px-4 py-2 text-right">
                        {r.banned ? <span className="text-xs text-red-400">zbanowany</span> : canBan && <BanButton slug={slug} ip={r.ip} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-3">
            <TopList title="Porty" rows={ports} empty="Brak prób na zamknięte porty." label={(v) => `${v} ${PORT_NAMES[v] ? `· ${PORT_NAMES[v]}` : ''}`} href={(v) => `/s/${slug}/zdarzenia?source=port&port=${v}`} />
            <TopList title="Loginy SSH" rows={users} empty="Brak prób logowania SSH." />
            <TopList title="Czego szukają na stronach" rows={paths} empty="Brak skanów stron." href={(v) => `/s/${slug}/zdarzenia?source=http&path=${encodeURIComponent(v)}`} />
          </section>
        </div>

        <aside className="order-first min-w-0 xl:order-none">
          <div className="card">
            <div className="card-h">
              <span>Ostatnie ataki</span>
              <Link href={`/s/${slug}/zdarzenia?attacks=1`} className="normal-case tracking-normal text-zinc-500 hover:text-zinc-300">wszystkie →</Link>
            </div>
            <ul className="divide-y divide-zinc-800/60">
              {recent.length === 0 && <li className="px-4 py-8 text-center text-sm text-zinc-500">Agent nie zgłosił jeszcze żadnego ataku.</li>}
              {recent.map((e) => {
                const st = SERVER_EVENT_STYLE[`${e.source}:${e.kind}`] ?? { label: e.kind, dot: 'bg-zinc-500', text: 'text-zinc-300' }
                return (
                  <li key={e.id} className="px-4 py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                        <span className={st.text}>{st.label}</span>
                      </span>
                      <span className="text-xs text-zinc-600" suppressHydrationWarning>{ago(e.created_at)}</span>
                    </div>
                    <div className="mt-0.5 truncate pl-4 font-mono text-xs text-zinc-400">
                      {e.source === 'port' && `port ${e.port}${PORT_NAMES[String(e.port)] ? ` (${PORT_NAMES[String(e.port)]})` : ''}`}
                      {e.source === 'ssh' && `login: ${e.username ?? '—'}`}
                      {e.source === 'http' && `${e.host ?? ''}${e.path ?? ''}`}
                    </div>
                    <div className="mt-0.5 pl-4 text-xs text-zinc-500">
                      <Place country={e.country} city={e.city} /> <span className="font-mono">· {maskIp(e.ip, priv)}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  )
}
