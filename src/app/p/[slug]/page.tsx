import { Flag } from '@/components/Flag'
import Link from 'next/link'
import { SignInsChart, UsersChart } from '@/components/Charts'
import { LiveFeed, type LiveEvent } from '@/components/LiveFeed'
import { WorldMap } from '@/components/WorldMap'
import { ago, countryName } from '@/lib/format'
import { maskEmail, maskName } from '@/lib/mask'
import { privacyOn } from '@/lib/privacy'
import { projectBySlug } from '@/lib/projects'
import { countries, liveEvents, mapPoints, recentUsers, retention, series, summary } from '@/lib/stats'

const RANGES = [7, 30, 90] as const

function Delta({ now, prev }: { now: number; prev: number }) {
  if (!prev && !now) return null
  const pct = prev ? Math.round(((now - prev) / prev) * 100) : 100
  return <span className={`text-xs ${pct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{pct >= 0 ? '+' : ''}{pct}%</span>
}

function Stat({ label, value, hint, className = '', children }: { label: string; value: number | string; hint?: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className={`card p-4 ${className}`}>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="font-mono text-2xl text-zinc-100">{value}</span>
        {children}
      </div>
      {hint && <div className="mt-1 text-xs text-zinc-600">{hint}</div>}
    </div>
  )
}

function retentionColor(v: number) {
  if (v <= 0) return 'rgba(39,39,42,.5)'
  return `rgba(56,189,248,${0.12 + (v / 100) * 0.75})`
}

export default async function Overview({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ d?: string }> }) {
  const { slug } = await params
  const d = Number((await searchParams).d)
  const days = RANGES.includes(d as never) ? d : 30
  const project = (await projectBySlug(slug))!
  const priv = await privacyOn()
  const [s, points, cohorts, users, live, ctry, map] = await Promise.all([
    summary(project.id, days),
    series(project.id, days),
    retention(project.id, 8),
    recentUsers(project.id, 8),
    liveEvents(project.id, null, 30),
    countries(project.id, days),
    mapPoints(project.id, days),
  ])
  const ctryMax = Math.max(1, ...ctry.map((c) => c.n))
  const failRate = s.signIns + s.failed ? Math.round((s.failed / (s.signIns + s.failed)) * 100) : 0

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-zinc-100 md:text-xl">{project.name}</h1>
          <p className="text-sm text-zinc-500">Logowania, użytkownicy i ochrona przed botami</p>
        </div>
        <div className="flex rounded-md border border-zinc-800 p-0.5 text-sm">
          {RANGES.map((r) => (
            <Link key={r} href={`?d=${r}`} className={`rounded px-3 py-1 ${r === days ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}`}>
              {r} dni
            </Link>
          ))}
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Aktywni (24 h)" value={s.active24h} hint={`z ${s.totalUsers} kont`} />
        <Stat label={`Nowi użytkownicy (${days} dni)`} value={s.newUsers}>
          <Delta now={s.newUsers} prev={s.newUsersPrev} />
        </Stat>
        <Stat label={`Logowania (${days} dni)`} value={s.signIns}>
          <Delta now={s.signIns} prev={s.signInsPrev} />
        </Stat>
        <Stat label="Nieudane logowania" value={s.failed} hint={`${failRate}% prób`} />
        <Stat className="col-span-2 lg:col-span-1" label="Aktywne blokady" value={s.activeBlocks} hint={`${s.challenges} wyzwań i odmów`} />
      </section>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="card">
              <div className="card-h">Użytkownicy</div>
              <div className="p-3">
                <UsersChart data={points} />
              </div>
            </div>
            <div className="card">
              <div className="card-h">Logowania</div>
              <div className="p-3">
                <SignInsChart data={points} />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-h">
              <span>Mapa logowań</span>
              <span className="normal-case tracking-normal text-zinc-600">
                <span className="text-emerald-400">●</span> udane · <span className="text-red-400">●</span> podejrzane
              </span>
            </div>
            <div className="grid gap-4 p-4 lg:grid-cols-[1fr_240px]">
              <WorldMap points={map} />
              <ul className="space-y-2 text-sm">
                {ctry.length === 0 && <li className="text-zinc-500">Brak danych o krajach.</li>}
                {ctry.map((c) => (
                  <li key={c.country}>
                    <div className="flex justify-between">
                      <span>
                        <Flag code={c.country} /> {countryName(c.country)}
                      </span>
                      <span className="font-mono text-zinc-400">{c.n}</span>
                    </div>
                    <div className="mt-1 h-1 rounded bg-zinc-800">
                      <div className="h-1 rounded bg-zinc-400" style={{ width: `${(c.n / ctryMax) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="card">
              <div className="card-h">Retencja tygodniowa</div>
              <div className="overflow-x-auto p-4">
                {cohorts.length === 0 ? (
                  <p className="text-sm text-zinc-500">Retencja pojawi się po pierwszych rejestracjach.</p>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-zinc-500">
                        <th className="pb-2 text-left font-normal">Tydzień</th>
                        <th className="pb-2 text-right font-normal">Konta</th>
                        {Array.from({ length: 8 }, (_, i) => (
                          <th key={i} className="pb-2 text-center font-normal">T{i}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {cohorts.map((c) => (
                        <tr key={c.week}>
                          <td className="py-0.5 pr-2 text-zinc-400">{new Date(c.week).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}</td>
                          <td className="pr-2 text-right font-mono text-zinc-400">{c.size}</td>
                          {Array.from({ length: 8 }, (_, i) => (
                            <td key={i} className="p-0.5">
                              {i < c.retention.length && (
                                <div className="rounded py-1 text-center font-mono text-zinc-100" style={{ background: retentionColor(c.retention[i]) }}>
                                  {c.retention[i]}%
                                </div>
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
            <div className="card">
              <div className="card-h">
                <span>Ostatni użytkownicy</span>
                <Link href={`/p/${slug}/uzytkownicy`} className="normal-case tracking-normal text-zinc-500 hover:text-zinc-300">wszyscy →</Link>
              </div>
              <ul className="divide-y divide-zinc-800/60">
                {users.length === 0 && <li className="px-4 py-6 text-sm text-zinc-500">Nikt się jeszcze nie zalogował.</li>}
                {users.map((u) => (
                  <li key={u.user_id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs uppercase text-zinc-300">
                      {(u.name || u.email || '?').slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-zinc-200">{maskName(u.name, priv) || maskEmail(u.email, priv)}</div>
                      <div className="truncate text-xs text-zinc-500">{maskEmail(u.email, priv)}</div>
                    </div>
                    <div className="text-right text-xs">
                      <div className="text-zinc-400">
                        <Flag code={u.country} /> {u.city ?? countryName(u.country)}
                      </div>
                      <div className="text-zinc-600">{ago(u.last_seen)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
        <div className="order-first min-w-0 xl:order-none">
          <LiveFeed slug={slug} masked={priv} initial={JSON.parse(JSON.stringify(live)) as LiveEvent[]} />
        </div>
      </div>
      <p className="text-center text-xs text-zinc-700">
        Geolokalizacja offline: <a href="https://db-ip.com" className="hover:text-zinc-500">IP Geolocation by DB-IP</a> (CC BY 4.0) lub GeoLite2, adresy IP nie opuszczają serwera.
      </p>
    </div>
  )
}
