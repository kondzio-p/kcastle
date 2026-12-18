import { ago, fmtDateTime } from '@/lib/format'
import { maskIp } from '@/lib/mask'
import { privacyOn } from '@/lib/privacy'
import { activeBans, recentCommands, serverBySlug } from '@/lib/servers'
import { Header, Place } from '../ui'
import { AutobanForm, BanButton, ManualBanForm } from './BanForms'

export default async function BansPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const server = (await serverBySlug(slug))!
  const priv = await privacyOn()
  const [bans, commands] = await Promise.all([activeBans(server.id), recentCommands(server.id)])
  const jails = server.info?.jails ?? []
  const byJail = new Map<string, typeof bans>()
  for (const b of bans) byJail.set(b.jail, [...(byJail.get(b.jail) ?? []), b])
  return (
    <div className="space-y-6">
      <Header server={server} title="Bany fail2ban" sub={jails.length ? `jaile: ${jails.join(', ')}` : 'fail2ban niedostępny'} />
      <ManualBanForm slug={slug} jails={jails} />
      <AutobanForm slug={slug} autoban={server.autoban} ready={jails.includes('kcastle')} />
      {!jails.includes('kcastle') && (
        <p className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-200/90">
          Jail <code>kcastle</code> nie jest zainstalowany, więc ban z panelu zadziała tylko w istniejących jailach (np. sshd blokuje tylko SSH).
          Zainstaluj go na serwerze: <code className="text-zinc-100">sh agent/fail2ban/install.sh</code>. Banuje wszystkie porty hosta i ruch do kontenerów Dockera.
        </p>
      )}

      {[...byJail.entries()].map(([jail, list]) => (
        <section key={jail} className="card">
          <div className="card-h">
            <span>{jail}</span>
            <span className="normal-case tracking-normal text-zinc-600">{list.length} zbanowanych</span>
          </div>
          <ul className="divide-y divide-zinc-800/60">
            {list.map((b) => (
              <li key={b.ip} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <div>
                  <div className="font-mono text-[13px] text-zinc-200">{maskIp(b.ip, priv)}</div>
                  <div className="text-xs"><Place country={b.country} city={b.city} /> <span className="text-zinc-600" suppressHydrationWarning>· widoczny od {ago(b.since)}</span></div>
                </div>
                <BanButton slug={slug} ip={b.ip} jail={jail} action="unban" />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {bans.length === 0 && <div className="card px-4 py-10 text-center text-sm text-zinc-500">Brak aktywnych banów.</div>}

      <section className="card">
        <div className="card-h">Polecenia z panelu i automatyczne bany</div>
        <ul className="divide-y divide-zinc-800/60 text-sm">
          {commands.length === 0 && <li className="px-4 py-6 text-zinc-500">Nie było jeszcze poleceń.</li>}
          {commands.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
              <span>
                <span className={c.action === 'ban' ? 'text-red-300' : 'text-zinc-300'}>{c.action === 'ban' ? 'Ban' : 'Unban'}</span>{' '}
                <span className="font-mono text-[13px] text-zinc-200">{maskIp(c.ip, priv)}</span> <span className="text-zinc-500">w {c.jail}</span>
                {c.reason && <span className="text-zinc-500"> · {c.reason}</span>}
              </span>
              <span className="text-xs text-zinc-500" suppressHydrationWarning>
                {fmtDateTime(c.created_at)} · {c.created_by === 'auto' ? 'automatycznie' : priv ? '•••' : c.created_by} ·{' '}
                {c.done_at ? (c.ok ? <span className="text-emerald-400">wykonane</span> : <span className="text-red-400" title={c.result ?? ''}>błąd: {c.result}</span>) : <span className="text-amber-300">czeka na agenta</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
