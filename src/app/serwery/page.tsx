import Link from 'next/link'
import { Shell } from '@/components/Shell'
import { requireAdmin } from '@/lib/admin'
import { ago } from '@/lib/format'
import { listProjects } from '@/lib/projects'
import { listServers } from '@/lib/servers'
import { CreateServerForm } from './Forms'

export const dynamic = 'force-dynamic'

export default async function ServersPage() {
  const admin = await requireAdmin()
  const [projects, servers] = await Promise.all([listProjects(), listServers()])
  return (
    <Shell projects={projects} email={admin.email}>
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-zinc-100">Serwery</h1>
          <p className="text-sm text-zinc-500">Agent na serwerze zgłasza próby SSH, pukanie w zamknięte porty, skany stron i bany fail2ban.</p>
        </div>
        <div className="card divide-y divide-zinc-800/60">
          {servers.length === 0 && <p className="p-4 text-sm text-zinc-500">Nie ma jeszcze serwerów.</p>}
          {servers.map((s) => (
            <Link key={s.id} href={`/s/${s.slug}`} className="flex items-center justify-between p-4 hover:bg-zinc-900/50">
              <div>
                <div className="text-zinc-100">{s.name}</div>
                <div className="font-mono text-xs text-zinc-500">{s.info?.hostname ?? s.key_prefix + '…'}</div>
              </div>
              <div className="text-xs text-zinc-500" suppressHydrationWarning>{s.last_seen ? `agent ${ago(s.last_seen)}` : 'agent się nie zgłosił'}</div>
            </Link>
          ))}
        </div>
        <CreateServerForm />
      </div>
    </Shell>
  )
}
