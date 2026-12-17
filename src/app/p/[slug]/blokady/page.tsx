import { Flag } from '@/components/Flag'
import Link from 'next/link'
import { unblockAction } from '@/lib/actions'
import { RULE_LABELS, fmtDateTime } from '@/lib/format'
import { maskIp } from '@/lib/mask'
import { privacyOn } from '@/lib/privacy'
import { projectBySlug } from '@/lib/projects'
import { blocks } from '@/lib/stats'
import { ManualBlockForm } from './ManualBlockForm'

export default async function BlocksPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ all?: string }> }) {
  const { slug } = await params
  const all = (await searchParams).all === '1'
  const project = (await projectBySlug(slug))!
  const priv = await privacyOn()
  const rows = await blocks(project.id, all ? 'all' : 'active')
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-xl font-semibold text-zinc-100">Blokady</h1>
        <div className="flex rounded-md border border-zinc-800 p-0.5 text-sm">
          <Link href="?" className={`rounded px-3 py-1 ${!all ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500'}`}>Aktywne</Link>
          <Link href="?all=1" className={`rounded px-3 py-1 ${all ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500'}`}>Historia</Link>
        </div>
      </div>
      <ManualBlockForm slug={slug} />
      <ul className="card divide-y divide-zinc-800/60 md:hidden">
        {rows.length === 0 && <li className="px-4 py-10 text-center text-sm text-zinc-500">{all ? 'Nie było jeszcze blokad.' : 'Brak aktywnych blokad.'}</li>}
        {rows.map((b) => {
          const active = !b.lifted_at && (!b.expires_at || new Date(b.expires_at) > new Date())
          return (
            <li key={b.id} className="space-y-2 px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/p/${slug}/zdarzenia?ip=${encodeURIComponent(b.ip)}`} className="font-mono text-zinc-100">{maskIp(b.ip, priv)}</Link>
                  <div className="text-xs text-zinc-500"><Flag code={b.country} />{b.city ?? ''}</div>
                </div>
                <span className="shrink-0 rounded border border-zinc-700 px-1.5 py-0.5 text-xs">{RULE_LABELS[b.rule] ?? b.rule}</span>
              </div>
              <div className="text-xs text-zinc-500">
                od {fmtDateTime(b.created_at)} · {b.lifted_at ? `odblokowano ${fmtDateTime(b.lifted_at)}` : b.expires_at ? `do ${fmtDateTime(b.expires_at)}` : 'bezterminowo'} · odrzucone {b.attempts}
              </div>
              {active && (
                <form action={unblockAction}>
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="ip" value={b.ip} />
                  <button className="btn w-full justify-center">Odblokuj</button>
                </form>
              )}
            </li>
          )
        })}
      </ul>
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-800 text-left text-xs text-zinc-500">
            <tr>
              <th className="px-4 py-2 font-normal">IP</th>
              <th className="px-4 py-2 font-normal">Reguła</th>
              <th className="px-4 py-2 font-normal">Od</th>
              <th className="px-4 py-2 font-normal">Do</th>
              <th className="px-4 py-2 font-normal">Odrzucone próby</th>
              <th className="px-4 py-2 font-normal"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-zinc-500">{all ? 'Nie było jeszcze blokad.' : 'Brak aktywnych blokad.'}</td>
              </tr>
            )}
            {rows.map((b) => {
              const active = !b.lifted_at && (!b.expires_at || new Date(b.expires_at) > new Date())
              return (
                <tr key={b.id}>
                  <td className="px-4 py-2">
                    <Link href={`/p/${slug}/zdarzenia?ip=${encodeURIComponent(b.ip)}`} className="font-mono hover:underline">{maskIp(b.ip, priv)}</Link>
                    <div className="text-xs text-zinc-500"><Flag code={b.country} /> {b.city ?? b.country ?? ''}</div>
                  </td>
                  <td className="px-4 py-2">
                    <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-xs">{RULE_LABELS[b.rule] ?? b.rule}</span>
                    {b.reason && <div className="mt-1 text-xs text-zinc-500">{b.reason}</div>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-zinc-400">{fmtDateTime(b.created_at)}</td>
                  <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-zinc-400">
                    {b.lifted_at ? <span>odblokowano {fmtDateTime(b.lifted_at)}<br />{b.lifted_by}</span> : b.expires_at ? fmtDateTime(b.expires_at) : 'bezterminowo'}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-zinc-400">{b.attempts}</td>
                  <td className="px-4 py-2 text-right">
                    {active && (
                      <form action={unblockAction}>
                        <input type="hidden" name="slug" value={slug} />
                        <input type="hidden" name="ip" value={b.ip} />
                        <button className="btn">Odblokuj</button>
                      </form>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-zinc-500">Odblokowanie zeruje też liczniki reguł dla tego IP. Blokady automatyczne wygasają same (5 min, każda kolejna w ciągu doby dwa razy dłużej, do 24 h).</p>
    </div>
  )
}
