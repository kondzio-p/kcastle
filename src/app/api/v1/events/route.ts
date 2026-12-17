import { NextResponse } from 'next/server'
import { z } from 'zod'
import { allow, badRequest, eventSchema, readJson, tooMany, unauthorized } from '@/lib/api'
import { recordEvent } from '@/lib/events'
import { projectFromRequest } from '@/lib/projects'

export const dynamic = 'force-dynamic'

const body = z.union([eventSchema, z.object({ events: z.array(eventSchema).max(100) })])

/** Przyjmuje jedno zdarzenie albo paczkę { events: [...] }. Tylko zapis. */
export async function POST(request: Request) {
  const project = await projectFromRequest(request)
  if (!project) return unauthorized()
  const parsed = body.safeParse(await readJson(request))
  if (!parsed.success) return badRequest(parsed.error.issues)
  const events = 'events' in parsed.data ? parsed.data.events : [parsed.data]
  const limit = Number(process.env.EVENTS_PER_MINUTE ?? 1200)
  for (const event of events) {
    if (!allow(`events:${project.id}`, limit)) return tooMany()
    await recordEvent(project.id, event)
  }
  return NextResponse.json({ ok: true, count: events.length })
}
