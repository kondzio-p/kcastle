'use client'

import { Flag } from '@/components/Flag'
import { useEffect, useRef, useState } from 'react'
import { EVENT_STYLE, ago } from '@/lib/format'
import { maskEmail, maskIp, maskName } from '@/lib/mask'

export interface LiveEvent {
  id: string
  type: string
  ip: string | null
  email: string | null
  user_name: string | null
  city: string | null
  country: string | null
  reason: string | null
  created_at: string
}

/** Pasek zdarzeń na żywo: co 3 sekundy pyta o nowsze zdarzenia niż ostatnie widoczne. */
export function LiveFeed({ slug, initial, masked = false }: { slug: string; initial: LiveEvent[]; masked?: boolean }) {
  const [items, setItems] = useState(initial)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [, tick] = useState(0)
  const last = useRef(initial[0]?.id ?? null)

  useEffect(() => {
    let stop = false
    async function poll() {
      try {
        const res = await fetch(`/api/panel/live?project=${slug}${last.current ? `&after=${last.current}` : ''}`, { cache: 'no-store' })
        if (res.ok) {
          const { events } = (await res.json()) as { events: LiveEvent[] }
          if (events.length && !stop) {
            last.current = events[0].id
            setItems((old) => [...events, ...old].slice(0, 40))
            setFresh(new Set(events.map((e) => e.id)))
          }
        }
      } catch {}
      if (!stop) setTimeout(poll, 3000)
    }
    const t = setTimeout(poll, 3000)
    const clock = setInterval(() => tick((n) => n + 1), 15_000)
    return () => {
      stop = true
      clearTimeout(t)
      clearInterval(clock)
    }
  }, [slug])

  return (
    <div className="card flex h-full flex-col">
      <div className="card-h">
        <span>Na żywo</span>
        <span className="flex items-center gap-1.5 normal-case tracking-normal text-emerald-400">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </span>
          nasłuch
        </span>
      </div>
      <ul className="max-h-[360px] flex-1 xl:max-h-[560px] divide-y divide-zinc-800/60 overflow-y-auto">
        {items.length === 0 && <li className="px-4 py-10 text-center text-sm text-zinc-500">Jeszcze nic się nie wydarzyło.</li>}
        {items.map((e) => {
          const s = EVENT_STYLE[e.type] ?? { label: e.type, dot: 'bg-zinc-500', text: 'text-zinc-300' }
          return (
            <li key={e.id} className={`flex gap-3 px-4 py-2.5 text-sm transition-colors duration-1000 ${fresh.has(e.id) ? 'bg-zinc-800/40' : ''}`}>
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${s.dot}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={s.text}>{s.label}</span>
                  <span className="shrink-0 text-xs text-zinc-600" suppressHydrationWarning>{ago(e.created_at)}</span>
                </div>
                <div className="truncate text-xs text-zinc-400">{maskName(e.user_name, masked) || maskEmail(e.email, masked) || maskIp(e.ip, masked) || '—'}</div>
                <div className="truncate text-xs text-zinc-600">
                  <Flag code={e.country} /> {e.city ?? e.country ?? 'nieznana lokalizacja'}
                  {e.ip && <span className="font-mono"> · {maskIp(e.ip, masked)}</span>}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
