import { NextResponse } from 'next/server'
import { allow, badRequest, readJson, tooMany, unauthorized } from '@/lib/api'
import { serverFromRequest, sync, syncSchema } from '@/lib/servers'

export const dynamic = 'force-dynamic'

/** Agent co kilka sekund odsyła listę banów fail2ban i wyniki poleceń, a dostaje nowe polecenia z panelu. */
export async function POST(request: Request) {
  const server = await serverFromRequest(request)
  if (!server) return unauthorized()
  if (!allow(`server-sync:${server.id}`, 120)) return tooMany()
  const parsed = syncSchema.safeParse(await readJson(request, 2 * 1024 * 1024))
  if (!parsed.success) return badRequest(parsed.error.issues.slice(0, 5))
  return NextResponse.json({ commands: await sync(server, parsed.data) })
}
