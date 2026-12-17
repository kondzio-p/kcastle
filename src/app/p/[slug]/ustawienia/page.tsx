import { resetRulesAction } from '@/lib/actions'
import { rulesFor } from '@/lib/config'
import { projectBySlug } from '@/lib/projects'
import { RotateKeyForm, RulesForm } from './Forms'

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const project = (await projectBySlug(slug))!
  const rules = rulesFor(project.config)
  const { allowlist, ...rest } = rules
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold text-zinc-100">Ustawienia: {project.name}</h1>
      <section className="card p-4">
        <h2 className="mb-1 text-sm font-medium text-zinc-200">Klucz API</h2>
        <p className="mb-3 text-xs text-zinc-500">
          Zaczyna się od <code className="font-mono text-zinc-300">{project.key_prefix}…</code>. Pełny klucz widać tylko raz, przy tworzeniu albo zmianie.
        </p>
        <RotateKeyForm slug={slug} />
      </section>
      <section className="card p-4">
        <h2 className="mb-1 text-sm font-medium text-zinc-200">Reguły ochrony</h2>
        <p className="mb-3 text-xs text-zinc-500">
          Credential stuffing: nieudane logowania z jednego IP na co najmniej {rules.credentialStuffing.minDistinctAccounts} różne konta w oknie.
          Velocity: logowania i rejestracje z IP plus resety hasła ważone {rules.velocity.maxSignInsPerIp}/{rules.velocity.maxPasswordResetsPerIp}.
          Trudność wyzwania (liczba prób SHA-256) rośnie od <code>baseDifficulty</code> do <code>maxDifficulty</code>.
        </p>
        <RulesForm slug={slug} rules={JSON.stringify(rest, null, 2)} allowlist={allowlist.join('\n')} />
        <form action={resetRulesAction} className="mt-3">
          <input type="hidden" name="slug" value={slug} />
          <button className="text-xs text-zinc-500 hover:text-zinc-300">Przywróć domyślne reguły</button>
        </form>
      </section>
    </div>
  )
}
