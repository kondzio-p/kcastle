import { ago, fmtDateTime } from '@/lib/format'
import { serverBySlug } from '@/lib/servers'
import { Header } from '../ui'
import { RotateServerKeyForm } from '../../../serwery/Forms'

const SOURCE_LABELS: Record<string, string> = { ssh: 'SSH (dziennik systemd)', port: 'Zamknięte porty (iptables LOG)', http: 'Logi reverse proxy', fail2ban: 'fail2ban' }

export default async function AgentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const server = (await serverBySlug(slug))!
  const sources = server.info?.sources ?? []
  return (
    <div className="max-w-3xl space-y-6">
      <Header server={server} title="Agent" />
      <section className="card divide-y divide-zinc-800/60 text-sm">
        <div className="flex justify-between px-4 py-3"><span className="text-zinc-500">Ostatni kontakt</span><span className="text-zinc-200" suppressHydrationWarning>{server.last_seen ? `${ago(server.last_seen)} (${fmtDateTime(server.last_seen)})` : 'nigdy'}</span></div>
        <div className="flex justify-between px-4 py-3"><span className="text-zinc-500">Host</span><span className="font-mono text-zinc-200">{server.info?.hostname ?? '—'}</span></div>
        <div className="flex justify-between px-4 py-3"><span className="text-zinc-500">Wersja agenta</span><span className="font-mono text-zinc-200">{server.info?.agent ?? '—'}</span></div>
        <div className="flex justify-between gap-4 px-4 py-3"><span className="text-zinc-500">Jaile fail2ban</span><span className="text-right font-mono text-zinc-200">{server.info?.jails?.join(', ') || '—'}</span></div>
        <div className="px-4 py-3">
          <div className="mb-2 text-zinc-500">Źródła</div>
          <ul className="grid gap-1 sm:grid-cols-2">
            {Object.entries(SOURCE_LABELS).map(([k, l]) => (
              <li key={k} className={sources.includes(k) ? 'text-emerald-300' : 'text-zinc-600'}>{sources.includes(k) ? '✓' : '○'} {l}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="card space-y-3 p-4 text-sm">
        <h2 className="font-medium text-zinc-200">Instalacja na serwerze</h2>
        <pre className="overflow-x-auto rounded-md bg-zinc-900 p-3 font-mono text-xs leading-relaxed text-zinc-300">{`git clone https://github.com/kondzio-p/kcastle && cd kcastle
cp agent/.env.example agent/.env      # KCASTLE_AGENT_KEY=${server.key_prefix}…
sh agent/fail2ban/install.sh          # jail "kcastle" dla banów z panelu (opcjonalnie)
docker compose -f agent/compose.yml up -d --build`}</pre>
        <p className="text-zinc-500">
          Agent działa w sieci hosta, czyta dziennik systemd, <code>/var/log/fail2ban.log</code> i logi reverse proxy (tylko do odczytu),
          dodaje regułę LOG w iptables dla zamkniętych portów i wykonuje bany przez gniazdo fail2ban.
        </p>
      </section>

      <section className="card space-y-3 p-4">
        <h2 className="text-sm font-medium text-zinc-200">Klucz agenta</h2>
        <p className="font-mono text-xs text-zinc-500">{server.key_prefix}…</p>
        <RotateServerKeyForm slug={slug} />
      </section>
    </div>
  )
}
