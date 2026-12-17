import { redirect } from 'next/navigation'
import { currentAdmin } from '@/lib/admin'
import { Logo } from '@/components/Logo'
import { LoginForm } from './LoginForm'

export const dynamic = 'force-dynamic'

export default async function LoginPage() {
  if (await currentAdmin()) redirect('/')
  return (
    <main className="dot-grid flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-sm p-6">
        <div className="mb-6 space-y-3">
          <Logo size="lg" />
          <p className="text-xs text-zinc-500">Panel logowań i ochrony przed botami</p>
        </div>
        <LoginForm />
      </div>
    </main>
  )
}

