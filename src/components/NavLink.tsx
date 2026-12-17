'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function NavLink({ href, exact, children }: { href: string; exact?: boolean; children: React.ReactNode }) {
  const path = usePathname()
  const active = exact ? path === href : path.startsWith(href)
  return (
    <Link href={href} className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 ${active ? 'bg-zinc-800/80 text-zinc-100' : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'}`}>
      {children}
    </Link>
  )
}
