
import { rulesFor } from './config'
import { q } from './db'
import { listProjects } from './projects'

/** Usuwa zdarzenia starsze niż retencja projektu (i serwerów), zużyte rozwiązania ALTCHA i wygasłe sesje panelu. */
export async function cleanup() {
  for (const project of await listProjects()) {
    const days = rulesFor(project.config).retentionDays
    await q(`delete from event where project_id = $1 and created_at < now() - make_interval(days => $2)`, [project.id, days])
    await q(`delete from user_day where project_id = $1 and day < current_date - $2::int`, [project.id, Math.max(days, 400)])
  }
  await q('delete from used_solution where expires_at < now()')
  await q('delete from admin_session where expires_at < now()')
  await q(`delete from admin_login_attempt where created_at < now() - interval '30 days'`)
  await q(`delete from block where lifted_at is not null and lifted_at < now() - interval '90 days'`)
  const serverDays = Math.max(1, Number(process.env.SERVER_RETENTION_DAYS ?? 30) || 30)
  await q(`delete from server_event where created_at < now() - make_interval(days => $1)`, [serverDays])
  await q(`delete from server_command where created_at < now() - interval '90 days'`)
}
