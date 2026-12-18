'use client'

import { useActionState } from 'react'
import { serverBanAction } from '@/lib/actions'

type State = { error?: string; ok?: boolean } | null

/** Przycisk ban/unban przy adresie IP. Polecenie wykonuje agent przez fail2ban w ciągu kilku sekund. */
export function BanButton({ slug, ip, jail = 'kcastle', action = 'ban', label }: { slug: string; ip: string; jail?: string; action?: 'ban' | 'unban'; label?: string }) {
  const [state, run, pending] = useActionState<State, FormData>(serverBanAction, null)
  return (
    <form action={run} className="inline-flex items-center gap-2">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="ip" value={ip} />
      <input type="hidden" name="jail" value={jail} />
      <input type="hidden" name="action" value={action} />
      <button
        className={`rounded border px-2 py-0.5 text-xs disabled:opacity-50 ${action === 'ban' ? 'border-red-500/40 text-red-300 hover:bg-red-500/10' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'}`}
        disabled={pending || state?.ok}
        title={state?.error}
      >
        {state?.ok ? 'wysłano' : (label ?? (action === 'ban' ? 'Banuj' : 'Odbanuj'))}
      </button>
      {state?.error && <span className="max-w-48 text-xs text-red-400">{state.error}</span>}
    </form>
  )
}

export function ManualBanForm({ slug, jails }: { slug: string; jails: string[] }) {
  const [state, run, pending] = useActionState<State, FormData>(serverBanAction, null)
  const options = jails.length ? jails : ['kcastle']
  return (
    <form action={run} className="card flex flex-wrap items-end gap-3 p-4">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="action" value="ban" />
      <label className="flex w-full flex-col gap-1 text-xs text-zinc-500 sm:w-auto">
        Zbanuj IP
        <input name="ip" required placeholder="203.0.113.7" className="input font-mono sm:w-48" />
      </label>
      <label className="flex w-full flex-col gap-1 text-xs text-zinc-500 sm:w-auto">
        Jail
        <select name="jail" defaultValue={options.includes('kcastle') ? 'kcastle' : options[0]} className="input sm:w-40">
          {options.map((j) => (
            <option key={j}>{j}</option>
          ))}
        </select>
      </label>
      <label className="flex w-full flex-1 flex-col gap-1 text-xs text-zinc-500 sm:min-w-48">
        Powód
        <input name="reason" placeholder="opcjonalnie" className="input" />
      </label>
      <button className="btn" disabled={pending}>Zbanuj</button>
      {state?.error && <p className="w-full text-sm text-red-400">{state.error}</p>}
      {state?.ok && <p className="w-full text-sm text-emerald-400">Polecenie wysłane do agenta.</p>}
    </form>
  )
}
