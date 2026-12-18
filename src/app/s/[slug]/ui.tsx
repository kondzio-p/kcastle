import Link from 'next/link'
import { Flag } from '@/components/Flag'
import { ago } from '@/lib/format'
import type { ServerRow } from '@/lib/servers'

export const RANGES = [1, 7, 30] as const
export const rangeOf = (d: string | undefined) => (RANGES.includes(Number(d) as never) ? Number(d) : 7)

export function Header({ server, title, days, sub }: { server: ServerRow; title: string; days?: number; sub?: string }) {
  const online = server.last_seen && Date.now() - new Date(server.last_seen).getTime() < 60_000
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-lg font-semibold text-zinc-100 md:text-xl">{title}</h1>
        <p className="flex items-center gap-2 text-sm text-zinc-500">
          <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
          {server.name}
          {server.info?.hostname && <span className="font-mono text-xs text-zinc-600">{server.info.hostname}</span>}
          <span className="text-zinc-600">· agent {server.last_seen ? ago(server.last_seen) : 'jeszcze się nie zgłosił'}</span>
          {sub && <span className="text-zinc-600">· {sub}</span>}
        </p>
      </div>
      {days !== undefined && (
        <div className="flex rounded-md border border-zinc-800 p-0.5 text-sm">
          {RANGES.map((r) => (
            <Link key={r} href={`?d=${r}`} className={`rounded px-3 py-1 ${r === days ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}`}>
              {r === 1 ? '24 h' : `${r} dni`}
            </Link>
          ))}
        </div>
      )}
    </header>
  )
}

export function Stat({ label, value, hint, tone = 'text-zinc-100', className = '' }: { label: string; value: number | string; hint?: string; tone?: string; className?: string }) {
  return (
    <div className={`card p-4 ${className}`}>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`mt-2 font-mono text-2xl ${tone}`}>{typeof value === 'number' ? value.toLocaleString('pl-PL') : value}</div>
      {hint && <div className="mt-1 text-xs text-zinc-600">{hint}</div>}
    </div>
  )
}

export function TopList({ title, rows, empty, label, mono = true, href }: { title: string; rows: { v: string; n: number }[]; empty: string; label?: (v: string) => React.ReactNode; mono?: boolean; href?: (v: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.n))
  return (
    <div className="card min-w-0">
      <div className="card-h">{title}</div>
      <ul className="space-y-2.5 p-4 text-sm">
        {rows.length === 0 && <li className="text-zinc-500">{empty}</li>}
        {rows.map((r) => {
          const text = <span className={`truncate ${mono ? 'font-mono text-[13px]' : ''} text-zinc-300`}>{label ? label(r.v) : r.v}</span>
          return (
            <li key={r.v}>
              <div className="flex justify-between gap-3">
                {href ? <Link href={href(r.v)} className="min-w-0 truncate hover:text-zinc-100">{text}</Link> : text}
                <span className="shrink-0 font-mono text-zinc-500">{r.n.toLocaleString('pl-PL')}</span>
              </div>
              <div className="mt-1 h-1 rounded bg-zinc-800">
                <div className="h-1 rounded bg-zinc-500" style={{ width: `${(r.n / max) * 100}%` }} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function Place({ country, city }: { country: string | null; city: string | null }) {
  if (!country) return <span className="text-zinc-600">—</span>
  return (
    <span className="text-zinc-400">
      <Flag code={country} /> {city ?? ''}
    </span>
  )
}
