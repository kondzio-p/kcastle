'use client'

import { useActionState } from 'react'
import { createProjectAction } from '@/lib/actions'
import { KeyBox } from '../p/[slug]/ustawienia/Forms'

export function CreateProjectForm() {
  const [state, action, pending] = useActionState(createProjectAction, null)
  return (
    <form action={action} className="card space-y-3 p-4">
      <h2 className="text-sm font-medium text-zinc-200">Nowy projekt</h2>
      <div className="flex flex-wrap gap-3">
        <input name="name" required placeholder="Nazwa, np. Sklep" className="input w-full sm:w-56" />
        <input name="slug" required placeholder="identyfikator, np. sklep" className="input w-full font-mono sm:w-56" />
        <button className="btn-primary" disabled={pending}>Utwórz</button>
      </div>
      {state && 'error' in state && state.error && <p className="text-sm text-red-400">{state.error}</p>}
      {state && 'key' in state && state.key && <KeyBox value={state.key} />}
    </form>
  )
}
