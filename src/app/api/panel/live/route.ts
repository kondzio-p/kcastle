import { NextResponse } from 'next/server'
import { currentAdmin } from '@/lib/admin'
import { projectBySlug } from '@/lib/projects'
import { liveEvents } from '@/lib/stats'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (!(await currentAdmin())) return NextResponse.json({ error: 'zaloguj się' }, { status: 401 })
  const url = new URL(request.url)
  const project = await projectBySlug(url.searchParams.get('project') ?? '')
  if (!project) return NextResponse.json({ error: 'brak projektu' }, { status: 404 })
  const after = url.searchParams.get('after')
  return NextResponse.json({ events: await liveEvents(project.id, after && /^\d+$/.test(after) ? after : null) })
}
