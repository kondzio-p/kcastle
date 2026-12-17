import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/admin'
import { listProjects } from '@/lib/projects'

export const dynamic = 'force-dynamic'

export default async function Home() {
  await requireAdmin()
  const [first] = await listProjects()
  redirect(first ? `/p/${first.slug}` : '/projekty')
}
