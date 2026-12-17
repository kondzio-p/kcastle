import Link from 'next/link'
import { Shell } from '@/components/Shell'
import { requireAdmin } from '@/lib/admin'
import { fmtDate } from '@/lib/format'
import { listProjects } from '@/lib/projects'
import { CreateProjectForm } from './CreateProjectForm'

export const dynamic = 'force-dynamic'

export default async function ProjectsPage() {
  const admin = await requireAdmin()
  const projects = await listProjects()
  return (
    <Shell projects={projects} email={admin.email}>
      <div className="max-w-3xl space-y-6">
        <h1 className="text-xl font-semibold text-zinc-100">Projekty</h1>
        <div className="card divide-y divide-zinc-800/60">
          {projects.length === 0 && <p className="p-4 text-sm text-zinc-500">Nie ma jeszcze projektów.</p>}
          {projects.map((p) => (
            <Link key={p.id} href={`/p/${p.slug}`} className="flex items-center justify-between p-4 hover:bg-zinc-900/50">
              <div>
                <div className="text-zinc-100">{p.name}</div>
                <div className="font-mono text-xs text-zinc-500">{p.key_prefix}…</div>
              </div>
              <div className="text-xs text-zinc-500">od {fmtDate(p.created_at)}</div>
            </Link>
          ))}
        </div>
        <CreateProjectForm />
      </div>
    </Shell>
  )
}
