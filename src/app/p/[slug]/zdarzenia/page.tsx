import { Flag } from '@/components/Flag'
import Link from 'next/link'
import { EVENT_STYLE, RULE_LABELS, device, fmtDateTime } from '@/lib/format'
import { maskEmail, maskIp, maskName } from '@/lib/mask'
import { privacyOn } from '@/lib/privacy'
import { projectBySlug } from '@/lib/projects'
import { events, type EventFilter } from '@/lib/stats'

const TYPES = ['sign_in', 'sign_in_failed', 'sign_out', 'sign_up', 'password_reset_request', 'password_reset', 'challenge', 'blocked']

export default async function EventsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<EventFilter> }) {
  const { slug } = await params
  const f = await searchParams
  const project = (await projectBySlug(slug))!
  const priv = await privacyOn()
  const filter: EventFilter = {
    type: f.type && (TYPES.includes(f.type) || f.type === 'security') ? f.type : undefined,
    ip: f.ip || undefined,
    email: f.email || undefined,
    from: /^\d{4}-\d{2}-\d{2}$/.test(f.from ?? '') ? f.from : undefined,
    to: /^\d{4}-\d{2}-\d{2}$/.test(f.to ?? '') ? f.to : undefined,
    before: /^\d+$/.test(f.before ?? '') ? f.before : undefined,
  }
  const rows = await events(project.id, filter, 100)
  const next = rows.length === 100 ? new URLSearchParams({ ...Object.fromEntries(Object.entries(filter).filter(([, v]) => v)), before: rows[rows.length - 1].id }) : null

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-zinc-100">Zdarzenia</h1>
      <form className="card grid grid-cols-2 items-end gap-3 p-3 text-xs text-zinc-500 md:flex md:flex-wrap">
        <label className="col-span-2 flex flex-col gap-1 md:col-span-1">
          Typ
          <select name="type" defaultValue={filter.type ?? ''} className="input w-full md:w-auto">
            <option value="">Wszystkie</option>
            <option value="security">Bezpieczeństwo</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>{EVENT_STYLE[t]?.label ?? t}</option>
            ))}
          </select>
        </label>
        <label className="col-span-2 flex flex-col gap-1 md:col-span-1">
          E-mail
          <input name="email" defaultValue={filter.email} className="input w-full md:w-56" placeholder="fragment adresu" />
        </label>
        <label className="col-span-2 flex flex-col gap-1 md:col-span-1">
          IP
          <input name="ip" defaultValue={filter.ip} className="input w-full font-mono md:w-40" placeholder="np. 83.1.2.3" />
        </label>
        <label className="flex flex-col gap-1">
          Od
          <input type="date" name="from" defaultValue={filter.from} className="input w-full md:w-auto" />
        </label>
        <label className="flex flex-col gap-1">
          Do
          <input type="date" name="to" defaultValue={filter.to} className="input w-full md:w-auto" />
        </label>
        <button className="btn-primary justify-center">Filtruj</button>
        <Link href={`/p/${slug}/zdarzenia`} className="btn justify-center">Wyczyść</Link>
      </form>

      <ul className="card divide-y divide-zinc-800/60 md:hidden">
        {rows.length === 0 && <li className="px-4 py-10 text-center text-sm text-zinc-500">Brak zdarzeń dla tych filtrów.</li>}
        {rows.map((e) => {
          const s = EVENT_STYLE[e.type] ?? { label: e.type, dot: 'bg-zinc-500', text: 'text-zinc-300' }
          return (
            <li key={e.id} className="space-y-1 px-4 py-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className={s.text}>
                  <span className={`mr-2 inline-block h-2 w-2 rounded-full ${s.dot}`} />
                  {s.label}
                </span>
                <span className="font-mono text-xs text-zinc-500">{fmtDateTime(e.created_at)}</span>
              </div>
              <div className="truncate text-zinc-200">{maskName(e.user_name, priv) || maskEmail(e.email, priv) || '—'}</div>
              <div className="text-xs text-zinc-500">
                {e.ip && <Link href={`?ip=${encodeURIComponent(e.ip)}`} className="mr-2 font-mono text-zinc-400">{maskIp(e.ip, priv)}</Link>}
                <span className="mr-2 whitespace-nowrap"><Flag code={e.country} />{e.city ?? ''}</span>
                <span className="mr-2 whitespace-nowrap">· {device(e.user_agent)}</span>
                {e.reason && <span className="whitespace-nowrap">· {RULE_LABELS[e.reason] ?? e.reason}</span>}
              </div>
            </li>
          )
        })}
      </ul>

      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-800 text-left text-xs text-zinc-500">
            <tr>
              <th className="px-4 py-2 font-normal">Czas</th>
              <th className="px-4 py-2 font-normal">Zdarzenie</th>
              <th className="px-4 py-2 font-normal">Użytkownik</th>
              <th className="px-4 py-2 font-normal">IP i miejsce</th>
              <th className="px-4 py-2 font-normal">Urządzenie</th>
              <th className="px-4 py-2 font-normal">Szczegóły</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">Brak zdarzeń dla tych filtrów.</td>
              </tr>
            )}
            {rows.map((e) => {
              const s = EVENT_STYLE[e.type] ?? { label: e.type, dot: 'bg-zinc-500', text: 'text-zinc-300' }
              return (
                <tr key={e.id} className="hover:bg-zinc-900/50">
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-zinc-500">{fmtDateTime(e.created_at)}</td>
                  <td className="whitespace-nowrap px-4 py-2">
                    <span className={`mr-2 inline-block h-2 w-2 rounded-full ${s.dot}`} />
                    <span className={s.text}>{s.label}</span>
                  </td>
                  <td className="max-w-[240px] px-4 py-2">
                    <div className="truncate">{maskName(e.user_name, priv) || maskEmail(e.email, priv) || '—'}</div>
                    {e.user_name && <div className="truncate text-xs text-zinc-500">{maskEmail(e.email, priv)}</div>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-xs">
                    {e.ip ? (
                      <Link href={`?ip=${encodeURIComponent(e.ip)}`} className="font-mono text-zinc-300 hover:underline">{maskIp(e.ip, priv)}</Link>
                    ) : '—'}
                    <div className="text-zinc-500"><Flag code={e.country} /> {e.city ?? e.country ?? ''}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-xs text-zinc-400" title={e.user_agent ?? ''}>{device(e.user_agent)}</td>
                  <td className="px-4 py-2 text-xs text-zinc-500">{e.reason ? RULE_LABELS[e.reason] ?? e.reason : e.path ?? ''}</td>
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
