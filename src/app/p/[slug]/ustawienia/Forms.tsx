'use client'

import { useActionState } from 'react'
import { rotateKeyAction, saveRulesAction } from '@/lib/actions'

export function KeyBox({ value }: { value: string }) {
  return (
    <div className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
      <div className="mb-1 text-amber-300">Skopiuj teraz, później nie będzie widoczny:</div>
      <code className="select-all break-all font-mono text-zinc-100">{value}</code>
    </div>
  )
}

export function RotateKeyForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(rotateKeyAction, null)
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm('Nowy klucz od razu unieważnia stary. Aplikacja przestanie wysyłać zdarzenia, dopóki nie dostanie nowego. Kontynuować?')) e.preventDefault()
      }}
    >
      <input type="hidden" name="slug" value={slug} />
      <button className="btn" disabled={pending}>Wygeneruj nowy klucz</button>
      {state && 'key' in state && state.key && <KeyBox value={state.key} />}
    </form>
  )
}

export function RulesForm({ slug, rules, allowlist }: { slug: string; rules: string; allowlist: string }) {
  const [state, action, pending] = useActionState(saveRulesAction, null)
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="slug" value={slug} />
      <textarea name="rules" defaultValue={rules} rows={24} spellCheck={false} className="input w-full font-mono text-xs" />
      <label className="block text-xs text-zinc-500">
        Adresy IP bez wyzwań i blokad (po jednym w linii)
        <textarea name="allowlist" defaultValue={allowlist} rows={3} className="input mt-1 w-full font-mono text-xs" />
      </label>
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>Zapisz</button>
        {state?.error && <span className="text-sm text-red-400">{state.error}</span>}
        {state?.ok && <span className="text-sm text-emerald-400">Zapisano.</span>}
      </div>
    </form>
  )
}
