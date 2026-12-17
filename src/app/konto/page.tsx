import QRCode from 'qrcode'
import { Shell } from '@/components/Shell'
import { logoutAction, logoutEverywhereAction, startTotpAction } from '@/lib/actions'
import { requireAdmin } from '@/lib/admin'
import { one, q } from '@/lib/db'
import { fmtDateTime } from '@/lib/format'
import { listProjects } from '@/lib/projects'
import { otpauthUri } from '@/lib/totp'
import { ConfirmTotpForm, DisableTotpForm, PasswordForm } from './Forms'

export const dynamic = 'force-dynamic'

export default async function AccountPage() {
  const admin = await requireAdmin()
  const [projects, row, log] = await Promise.all([
    listProjects(),
    one<{ totp_pending: string | null }>('select totp_pending from admin where id = $1', [admin.id]),
    q<{ action: string; detail: string | null; ip: string | null; created_at: Date; admin_email: string }>(
      'select action, detail, ip, created_at, admin_email from audit order by id desc limit 30',
    ),
  ])
  const pending = !admin.totp_enabled ? row?.totp_pending : null
  const qr = pending ? await QRCode.toString(otpauthUri(pending, admin.email), { type: 'svg', margin: 1, color: { dark: '#09090b', light: '#fafafa' } }) : null

  return (
    <Shell projects={projects} email={admin.email}>
      <div className="max-w-3xl space-y-6">
        <h1 className="text-xl font-semibold text-zinc-100">Konto</h1>

        <section className="card space-y-3 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-medium text-zinc-200">Logowanie dwuetapowe (TOTP)</h2>
              <p className="text-xs text-zinc-500">Kod z aplikacji (np. Aegis, 1Password, Google Authenticator) przy każdym logowaniu.</p>
            </div>
            <span className={`shrink-0 rounded px-2 py-0.5 text-xs ${admin.totp_enabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'}`}>
              {admin.totp_enabled ? 'włączone' : 'wyłączone'}
            </span>
          </div>
          {admin.totp_enabled ? (
            <DisableTotpForm />
          ) : pending && qr ? (
            <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
              <div className="w-[180px] overflow-hidden rounded-md" dangerouslySetInnerHTML={{ __html: qr }} />
              <div className="space-y-3 text-xs text-zinc-400">
                <p>Zeskanuj kod w aplikacji albo wpisz klucz ręcznie:</p>
                <code className="block select-all break-all rounded bg-zinc-900 p-2 font-mono text-zinc-200">{pending}</code>
                <ConfirmTotpForm />
              </div>
            </div>
          ) : (
            <form action={startTotpAction}>
              <button className="btn-primary">Włącz 2FA</button>
            </form>
          )}
        </section>

        <section className="card space-y-3 p-4">
          <h2 className="text-sm font-medium text-zinc-200">Zmiana hasła</h2>
          <PasswordForm />
        </section>

        <section className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h2 className="text-sm font-medium text-zinc-200">Sesje</h2>
            <p className="text-xs text-zinc-500">Wylogowuje to konto na wszystkich urządzeniach, także na tym.</p>
          </div>
          <div className="flex gap-2">
            <form action={logoutAction}>
              <button className="btn">Wyloguj</button>
            </form>
            <form action={logoutEverywhereAction}>
              <button className="btn">Wyloguj wszędzie</button>
            </form>
          </div>
        </section>

        <section className="card">
          <div className="card-h">Dziennik zmian w panelu</div>
          <ul className="divide-y divide-zinc-800/60 text-sm">
            {log.length === 0 && <li className="px-4 py-6 text-zinc-500">Brak wpisów.</li>}
            {log.map((l, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-2">
                <span>
                  <span className="text-zinc-200">{l.action}</span>
                  {l.detail && <span className="ml-2 font-mono text-xs text-zinc-500">{l.detail}</span>}
                </span>
                <span className="text-xs text-zinc-500">
                  {l.admin_email} · {fmtDateTime(l.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Shell>
  )
}
