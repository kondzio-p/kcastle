import Link from 'next/link'
import { logoutAction, togglePrivacyAction } from '@/lib/actions'
import { privacyOn } from '@/lib/privacy'
import { Logo, LogoMark } from './Logo'
import type { ProjectRow } from '@/lib/projects'
import { NavLink } from './NavLink'
import { ProjectSwitcher } from './ProjectSwitcher'
import { listServers, type ServerRow } from '@/lib/servers'

export async function Shell({ projects, current, server, email, children }: { projects: ProjectRow[]; current?: ProjectRow; server?: ServerRow; email: string; children: React.ReactNode }) {
  const base = current ? `/p/${current.slug}` : ''
  const sbase = server ? `/s/${server.slug}` : ''
  const servers = await listServers()
  const serverNav = server && (
    <>
      <NavLink href={sbase} exact>Ataki</NavLink>
      <NavLink href={`${sbase}/strony`}>Strony</NavLink>
      <NavLink href={`${sbase}/zdarzenia`}>Dziennik</NavLink>
      <NavLink href={`${sbase}/bany`}>Bany</NavLink>
      <NavLink href={`${sbase}/ustawienia`}>Agent</NavLink>
    </>
  )
  const privacy = await privacyOn()
  const privacyButton = (
    <form action={togglePrivacyAction}>
      <button
        title="Maskuje e-maile, nazwiska i końcówki adresów IP (np. przy udostępnianiu ekranu)"
        className={`rounded-md border px-2 py-1 text-xs ${privacy ? 'border-sky-500/50 bg-sky-500/10 text-sky-300' : 'border-zinc-800 text-zinc-400 hover:text-zinc-200'}`}
      >
        {privacy ? 'Tryb prywatny: wł.' : 'Tryb prywatny'}
      </button>
    </form>
  )
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950 md:flex">
        <Link href="/" className="px-5 py-5">
          <Logo />
        </Link>
        <div className="px-3">
          <ProjectSwitcher projects={projects.map((p) => ({ slug: p.slug, name: p.name }))} current={current?.slug} />
        </div>
        {current && (
          <nav className="mt-4 flex flex-col gap-0.5 px-3 text-sm">
            <NavLink href={base} exact>Przegląd</NavLink>
            <NavLink href={`${base}/zdarzenia`}>Zdarzenia</NavLink>
            <NavLink href={`${base}/uzytkownicy`}>Użytkownicy</NavLink>
            <NavLink href={`${base}/blokady`}>Blokady</NavLink>
            <NavLink href={`${base}/ustawienia`}>Ustawienia</NavLink>
          </nav>
        )}
        <div className="mt-6 px-5 text-[11px] font-medium uppercase tracking-wider text-zinc-600">Serwery</div>
        <nav className="mt-2 flex flex-col gap-0.5 px-3 text-sm">
          {servers.map((s) => (
            <div key={s.id}>
              <NavLink href={`/s/${s.slug}`} exact>
                <span className="inline-flex items-center gap-2">
                  <span className={`h-1.5 w-1.5 rounded-full ${s.last_seen && Date.now() - new Date(s.last_seen).getTime() < 60_000 ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                  {s.name}
                </span>
              </NavLink>
              {server?.slug === s.slug && <div className="ml-4 mt-0.5 flex flex-col gap-0.5 border-l border-zinc-800 pl-2">{serverNav}</div>}
            </div>
          ))}
          <NavLink href="/serwery" exact>{servers.length ? 'Zarządzaj…' : 'Dodaj serwer'}</NavLink>
        </nav>
        <div className="mt-auto border-t border-zinc-800/80 p-4 text-xs text-zinc-500">
          <div className="mb-3">{privacyButton}</div>
          <Link href="/projekty" className="mb-1 block hover:text-zinc-300">Projekty</Link>
          <Link href="/konto" className="mb-3 block hover:text-zinc-300">Konto i 2FA</Link>
          <div className="truncate">{email}</div>
          <form action={logoutAction}>
            <button className="mt-2 text-zinc-400 hover:text-zinc-100">Wyloguj</button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/95 backdrop-blur md:hidden">
          <div className="flex items-center gap-3 px-4 pt-3">
            <Link href="/projekty" aria-label="Projekty" className="shrink-0">
              <LogoMark />
            </Link>
            <div className="min-w-0 flex-1">
              <ProjectSwitcher projects={projects.map((p) => ({ slug: p.slug, name: p.name }))} current={current?.slug} />
            </div>
            {privacyButton}
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 py-2 text-sm [scrollbar-width:none]">
            {current ? (
              <>
                <NavLink href={base} exact>Przegląd</NavLink>
                <NavLink href={`${base}/zdarzenia`}>Zdarzenia</NavLink>
                <NavLink href={`${base}/uzytkownicy`}>Użytkownicy</NavLink>
                <NavLink href={`${base}/blokady`}>Blokady</NavLink>
                <NavLink href={`${base}/ustawienia`}>Ustawienia</NavLink>
              </>
            ) : server ? (
              serverNav
            ) : (
              <NavLink href="/projekty">Projekty</NavLink>
            )}
            {!server && <NavLink href="/serwery">Serwery</NavLink>}
            <NavLink href="/konto">Konto</NavLink>
          </nav>
        </div>
        <main className="mx-auto max-w-[1400px] p-4 md:p-8">{children}</main>
      </div>
    </div>
  )
}
