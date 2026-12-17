import { NextResponse } from 'next/server'
import { allow, badRequest, decideSchema, readJson, tooMany, unauthorized } from '@/lib/api'
import { projectFromRequest } from '@/lib/projects'
import { decide } from '@/lib/rules'

export const dynamic = 'force-dynamic'

/** Wtyczka pyta przed logowaniem, rejestracją i resetem hasła: przepuścić, wyzwanie czy blokada. */
export async function POST(request: Request) {
  const project = await projectFromRequest(request)
  if (!project) return unauthorized()
  if (!allow(`decide:${project.id}`, Number(process.env.DECIDE_PER_MINUTE ?? 600))) return tooMany()
  const parsed = decideSchema.safeParse(await readJson(request, 8 * 1024))
  if (!parsed.success) return badRequest(parsed.error.issues)
  return NextResponse.json(await decide(project, parsed.data))
}
