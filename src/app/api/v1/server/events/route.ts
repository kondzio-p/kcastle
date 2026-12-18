import { NextResponse } from 'next/server'
import { z } from 'zod'
import { allow, badRequest, readJson, tooMany, unauthorized } from '@/lib/api'
import { autoBan, recordServerEvents, serverEventSchema, serverFromRequest } from '@/lib/servers'

export const dynamic = 'force-dynamic'

const body = z.object({ events: z.array(serverEventSchema).max(1000) })

/** Agent serwera wysyła paczki zdarzeń (SSH, porty, HTTP, fail2ban). Tylko zapis. */
export async function POST(request: Request) {
  const server = await serverFromRequest(request)
  if (!server) return unauthorized()
  if (!allow(`server-events:${server.id}`, Number(process.env.SERVER_BATCHES_PER_MINUTE ?? 240))) return tooMany()
  const parsed = body.safeParse(await readJson(request, 1024 * 1024))
  if (!parsed.success) return badRequest(parsed.error.issues.slice(0, 5))
  const { count, scanIps } = await recordServerEvents(server.id, parsed.data.events)
  const banned = await autoBan(server, scanIps)
  return NextResponse.json({ ok: true, count, banned: banned.length })
}
