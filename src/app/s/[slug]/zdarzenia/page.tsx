import Link from 'next/link'
import { PORT_NAMES, SERVER_EVENT_STYLE, fmtDateTime } from '@/lib/format'
import { maskIp } from '@/lib/mask'
import { privacyOn } from '@/lib/privacy'
import { serverBySlug, serverEvents, type ServerEventFilter, type ServerEventRow } from '@/lib/servers'
import { Header, Place } from '../ui'

const SOURCES = [
  ['', 'Wszystko'],
  ['port', 'Zamknięte porty'],
  ['ssh', 'SSH'],
  ['http', 'HTTP'],
  ['fail2ban', 'fail2ban'],
] as const

function What({ e }: { e: ServerEventRow }) {
  if (e.source === 'port') return <span className="font-mono text-xs">port {e.port}{PORT_NAMES[String(e.port)] ? ` · ${PORT_NAMES[String(e.port)]}` : ''}</span>
  if (e.source === 'ssh') return <span className="font-mono text-xs">{e.username ?? '—'}{e.detail ? ` · ${e.detail}` : ''}</span>
  if (e.source === 'fail2ban') return <span className="font-mono text-xs">jail {e.detail}</span>
  return (
    <span className="block max-w-[420px] truncate font-mono text-xs" title={`${e.method} ${e.host}${e.path}`}>
      <span className="text-zinc-500">{e.method}</span> {e.host}
      <span className="text-zinc-200">{e.path}</span> <span className={e.status && e.status >= 400 ? 'text-amber-400' : 'text-emerald-400'}>{e.status}</span>
    </span>
  )
}

export default async function ServerEventsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { slug } = await params
  const sp = await searchParams
  const server = (await serverBySlug(slug))!
  const priv = await privacyOn()
  const filter: ServerEventFilter = {
    source: SOURCES.some(([v]) => v && v === sp.source) ? sp.source : undefined,
    ip: sp.ip?.slice(0, 64) || undefined,
    host: sp.host?.slice(0, 255) || undefined,
    path: sp.path?.slice(0, 200) || undefined,
    port: sp.port,
    attacks: sp.attacks === '1',
    before: sp.before,
  }
  const rows = await serverEvents(server.id, filter, 100)
  const next = rows.length === 100 ? new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v) as [string, string][]), before: rows[rows.length - 1].id }) : null
  return (
    <div className="space-y-4">
      <Header server={server} title="Dziennik" />
      <form className="card grid grid-cols-2 gap-3 p-4 md:grid-cols-[repeat(4,minmax(0,1fr))_auto_auto] md:items-end">
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          Źródło
          <select name="source" defaultValue={filter.source ?? ''} className="input">
            {SOURCES.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          IP
          <input name="ip" defaultValue={filter.ip} placeholder="początek adresu" className="input font-mono" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          Domena
          <input name="host" defaultValue={filter.host} placeholder="example.com" className="input" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          Ścieżka
          <input name="path" defaultValue={filter.path} placeholder="np. .env" className="input font-mono" />
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-400 md:pb-1.5">
          <input type="checkbox" name="attacks" value="1" defaultChecked={filter.attacks} className="accent-zinc-200" /> tylko ataki
        </label>
        <div className="flex gap-2">
          <button className="btn-primary">Filtruj</button>
          <Link href="?" className="btn">Wyczyść</Link>
        </div>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-zinc-800/80 text-left text-xs text-zinc-500">
              <th className="px-4 py-3 font-normal">Czas</th>
              <th className="px-2 py-3 font-normal">Zdarzenie</th>
              <th className="px-2 py-3 font-normal">Co</th>
              <th className="px-2 py-3 font-normal">IP i miejsce</th>
              <th className="px-4 py-3 font-normal">Klient</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-zinc-500">Brak zdarzeń dla tych filtrów.</td>
              </tr>
            )}
            {rows.map((e) => {
              const st = SERVER_EVENT_STYLE[`${e.source}:${e.kind}`] ?? { label: e.kind, dot: 'bg-zinc-500', text: 'text-zinc-300' }
              return (
                <tr key={e.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-zinc-500" suppressHydrationWarning>{fmtDateTime(e.created_at)}</td>
                  <td className="whitespace-nowrap px-2 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                      <span className={st.text}>{st.label}</span>
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-zinc-300"><What e={e} /></td>
                  <td className="px-2 py-2.5">
                    {e.ip ? (
                      <Link href={`?ip=${encodeURIComponent(e.ip)}`} className="font-mono text-xs text-zinc-200 hover:underline">{maskIp(e.ip, priv)}</Link>
                    ) : (
                      <span className="text-zinc-600">—</span>
                    )}
                    <div className="text-xs"><Place country={e.country} city={e.city} /></div>
                  </td>
                  <td className="max-w-[220px] truncate px-4 py-2.5 text-xs text-zinc-500" title={e.user_agent ?? ''}>{e.user_agent ?? ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {next && (
        <div className="text-center">
          <Link href={`?${next}`} className="btn">Starsze →</Link>
        </div>
      )}
    </div>
  )
}
