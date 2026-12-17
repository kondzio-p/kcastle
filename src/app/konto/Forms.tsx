'use client'

import { useActionState } from 'react'
import { changePasswordAction, confirmTotpAction, disableTotpAction } from '@/lib/actions'

type State = { error?: string; ok?: string } | null

function Message({ state }: { state: State }) {
  if (state?.error) return <p className="text-sm text-red-400">{state.error}</p>
  if (state?.ok) return <p className="text-sm text-emerald-400">{state.ok}</p>
  return null
}

const codeInput = 'input w-36 text-center font-mono tracking-[0.3em]'

export function ConfirmTotpForm() {
  const [state, action, pending] = useActionState(confirmTotpAction, null)
  return (
    <form action={action} className="space-y-2">
      <div className="flex gap-2">
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" required className={codeInput} />
        <button className="btn-primary" disabled={pending}>Potwierdź</button>
      </div>
      <Message state={state} />
    </form>
  )
}

export function DisableTotpForm() {
  const [state, action, pending] = useActionState(disableTotpAction, null)
  return (
    <form action={action} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="kod" required className={codeInput} />
        <button className="btn" disabled={pending}>Wyłącz 2FA</button>
      </div>
      <Message state={state} />
    </form>
  )
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, null)
  return (
    <form action={action} className="grid gap-2 sm:max-w-sm">
      <input name="current" type="password" autoComplete="current-password" placeholder="Obecne hasło" required className="input" />
      <input name="next" type="password" autoComplete="new-password" placeholder="Nowe hasło (min. 12 znaków)" minLength={12} required className="input" />
      <input name="repeat" type="password" autoComplete="new-password" placeholder="Powtórz nowe hasło" minLength={12} required className="input" />
      <button className="btn-primary justify-center" disabled={pending}>Zmień hasło</button>
      <Message state={state} />
    </form>
  )
}
