'use client'

import { useActionState, useState } from 'react'
import { loginAction } from '@/lib/actions'

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, null)
  // Pola kontrolowane: React czyści formularz po akcji, a przy kodzie 2FA e-mail i hasło muszą zostać.
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const needCode = Boolean(state && 'needCode' in state && state.needCode)
  return (
    <form action={action} className="space-y-3">
      <label className={`block text-xs text-zinc-400 ${needCode ? 'hidden' : ''}`}>
        E-mail
        <input name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className="input mt-1 w-full" />
      </label>
      <label className={`block text-xs text-zinc-400 ${needCode ? 'hidden' : ''}`}>
        Hasło
        <input name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="input mt-1 w-full" />
      </label>
      {needCode && (
        <label className="block text-xs text-zinc-400">
          Kod z aplikacji uwierzytelniającej
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            autoFocus
            required
            className="input mt-1 w-full text-center font-mono text-lg tracking-[0.4em]"
          />
        </label>
      )}
      {state && 'error' in state && state.error && <p className="text-sm text-red-400">{state.error}</p>}
      <button className="btn-primary w-full justify-center" disabled={pending}>
        {pending ? 'Sprawdzam…' : needCode ? 'Potwierdź' : 'Zaloguj'}
      </button>
    </form>
  )
}
