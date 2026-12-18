'use client'

import { useActionState } from 'react'
import { createServerAction, rotateServerKeyAction } from '@/lib/actions'
import { KeyBox } from '../p/[slug]/ustawienia/Forms'

export function CreateServerForm() {
  const [state, action, pending] = useActionState(createServerAction, null)
  return (
    <form action={action} className="card space-y-3 p-4">
      <h2 className="text-sm font-medium text-zinc-200">Dodaj serwer</h2>
      <div className="flex flex-wrap gap-3">
        <input name="name" required placeholder="Nazwa, np. VPS produkcja" className="input w-full sm:w-56" />
        <input name="slug" required placeholder="identyfikator, np. vps" className="input w-full font-mono sm:w-56" />
        <button className="btn-primary" disabled={pending}>Dodaj</button>
      </div>
      {state && 'error' in state && state.error && <p className="text-sm text-red-400">{state.error}</p>}
      {state && 'key' in state && state.key && (
        <>
          <KeyBox value={state.key} />
          <p className="text-xs text-zinc-500">Wpisz go jako KCASTLE_AGENT_KEY w agent/.env na serwerze i uruchom agenta (instrukcja w zakładce Agent).</p>
        </>
      )}
    </form>
  )
}

export function RotateServerKeyForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(rotateServerKeyAction, null)
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm('Nowy klucz od razu unieważnia stary: agent przestanie wysyłać dane, dopóki go nie dostanie. Kontynuować?')) e.preventDefault()
      }}
    >
      <input type="hidden" name="slug" value={slug} />
      <button className="btn" disabled={pending}>Wygeneruj nowy klucz</button>
      {state && 'key' in state && state.key && <KeyBox value={state.key} />}
    </form>
  )
}
