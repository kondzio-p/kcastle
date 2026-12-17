import { Flag } from '@/components/Flag'
import { ago, countryName, fmtDate } from '@/lib/format'
import { maskEmail, maskName } from '@/lib/mask'
import { privacyOn } from '@/lib/privacy'
import { projectBySlug } from '@/lib/projects'
import { recentUsers } from '@/lib/stats'
import Link from 'next/link'

export default async function UsersPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sort?: string }> }) {
  const { slug } = await params
  const sort = (await searchParams).sort === 'created_at' ? 'created_at' : 'last_seen'
  const project = (await projectBySlug(slug))!
  const priv = await privacyOn()
  const users = await recentUsers(project.id, 500, sort)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-xl font-semibold text-zinc-100">Użytkownicy</h1>
        <div className="flex rounded-md border border-zinc-800 p-0.5 text-sm">
          <Link href="?sort=last_seen" className={`rounded px-3 py-1 ${sort === 'last_seen' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500'}`}>Ostatnio aktywni</Link>
          <Link href="?sort=created_at" className={`rounded px-3 py-1 ${sort === 'created_at' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500'}`}>Najnowsze konta</Link>
        </div>
      </div>
      <p className="text-xs text-zinc-500">Lista zawiera konta, które zalogowały się lub zarejestrowały po podłączeniu KCastle.</p>
      <ul className="card divide-y divide-zinc-800/60 md:hidden">
        {users.map((u) => (
          <li key={u.user_id}>
            <Link href={u.email ? `/p/${slug}/zdarzenia?email=${encodeURIComponent(u.email)}` : '#'} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs uppercase text-zinc-300">
                {(u.name || u.email || '?').slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-zinc-200">{maskName(u.name, priv) || maskEmail(u.email, priv)}</div>
                <div className="truncate text-xs text-zinc-500">{maskEmail(u.email, priv)}</div>
              </div>
              <div className="shrink-0 text-right text-xs">
                <div className="text-zinc-400"><Flag code={u.country} />{u.city ?? countryName(u.country)}</div>
                <div className="text-zinc-600">{ago(u.last_seen)}</div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <div className="card hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-800 text-left text-xs text-zinc-500">
            <tr>
              <th className="px-4 py-2 font-normal">Użytkownik</th>
              <th className="px-4 py-2 font-normal">Miejsce</th>
              <th className="px-4 py-2 font-normal">Konto od</th>
              <th className="px-4 py-2 font-normal">Ostatnio</th>
              <th className="px-4 py-2 font-normal"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {users.map((u) => (
              <tr key={u.user_id} className="hover:bg-zinc-900/50">
                <td className="px-4 py-2">
                  <div>{maskName(u.name, priv) || '—'}</div>
                  <div className="text-xs text-zinc-500">{maskEmail(u.email, priv)}</div>
                </td>
                <td className="px-4 py-2 text-xs text-zinc-400"><Flag code={u.country} /> {u.city ?? countryName(u.country)}</td>
                <td className="px-4 py-2 text-xs text-zinc-400">{fmtDate(u.created_at)}</td>
                <td className="px-4 py-2 text-xs text-zinc-400">{ago(u.last_seen)}</td>
                <td className="px-4 py-2 text-right text-xs">
                  {u.email && <Link href={`/p/${slug}/zdarzenia?email=${encodeURIComponent(u.email)}`} className="text-zinc-500 hover:text-zinc-200">zdarzenia →</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
