import { notFound } from 'next/navigation'
import { Shell } from '@/components/Shell'
import { requireAdmin } from '@/lib/admin'
import { listProjects } from '@/lib/projects'
import { serverBySlug } from '@/lib/servers'

export const dynamic = 'force-dynamic'

export default async function ServerLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const admin = await requireAdmin()
  const { slug } = await params
  const [projects, server] = await Promise.all([listProjects(), serverBySlug(slug)])
  if (!server) notFound()
  return (
    <Shell projects={projects} server={server} email={admin.email}>
      {children}
    </Shell>
  )
}
