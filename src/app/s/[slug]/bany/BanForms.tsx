'use client'

import { useActionState } from 'react'
import { serverAutobanAction, serverBanAction } from '@/lib/actions'
import type { Autoban } from '@/lib/servers'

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

export function AutobanForm({ slug, autoban, ready }: { slug: string; autoban: Autoban; ready: boolean }) {
  const [state, run, pending] = useActionState<State, FormData>(serverAutobanAction, null)
  return (
    <form action={run} className="card space-y-4 p-4">
      <input type="hidden" name="slug" value={slug} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-zinc-100">Automatyczne bany skanerów stron</h2>
          <p className="mt-1 max-w-2xl text-xs text-zinc-500">
            Adres, który w krótkim czasie szuka na stronach wielu znanych celów ataku (<code>.env</code>, <code>wp-login.php</code>, <code>.git</code>…)
            albo wchodzi po samym IP serwera, dostaje ban w jailu <code>kcastle</code> na wszystkie porty. Liczą się różne ścieżki, więc odświeżanie jednej
            brakującej strony nie wystarczy. Sieci prywatne, Tailscale i adresy, z których logowano się po SSH, nie są banowane.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" name="enabled" defaultChecked={autoban.enabled} className="h-4 w-4 accent-emerald-500" />
          włączone
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          Próg (różne ścieżki)
          <input name="threshold" type="number" min={2} max={100} defaultValue={autoban.threshold} className="input w-32" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          W ciągu (minut)
          <input name="windowMin" type="number" min={1} max={1440} defaultValue={autoban.windowMin} className="input w-32" />
        </label>
        <label className="flex min-w-64 flex-1 flex-col gap-1 text-xs text-zinc-500">
          Nigdy nie banuj (IP lub sieci CIDR, oddzielone spacją lub w nowych liniach)
          <textarea name="allow" rows={2} defaultValue={autoban.allow.join('\n')} placeholder="np. 203.0.113.10 198.51.100.0/24" className="input font-mono text-[13px]" />
        </label>
        <button className="btn" disabled={pending}>Zapisz</button>
      </div>
      {!ready && <p className="text-xs text-amber-300/90">Działa dopiero po zainstalowaniu jaila kcastle (sh agent/fail2ban/install.sh).</p>}
      {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-400">Zapisano.</p>}
    </form>
  )
}
