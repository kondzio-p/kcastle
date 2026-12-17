import { notFound } from 'next/navigation'
import { Shell } from '@/components/Shell'
import { requireAdmin } from '@/lib/admin'
import { listProjects } from '@/lib/projects'

export const dynamic = 'force-dynamic'

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const admin = await requireAdmin()
  const { slug } = await params
  const projects = await listProjects()
  const current = projects.find((p) => p.slug === slug)
  if (!current) notFound()
  return (
    <Shell projects={projects} current={current} email={admin.email}>
      {children}
    </Shell>
  )
}
