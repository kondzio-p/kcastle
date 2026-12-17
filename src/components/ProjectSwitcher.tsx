'use client'

import { usePathname, useRouter } from 'next/navigation'

export function ProjectSwitcher({ projects, current }: { projects: { slug: string; name: string }[]; current?: string }) {
  const router = useRouter()
  const path = usePathname()
  return (
    <select
      aria-label="Projekt"
      className="input w-full cursor-pointer"
      value={current ?? ''}
      onChange={(e) => {
        const rest = current ? path.replace(`/p/${current}`, '') : ''
        router.push(e.target.value ? `/p/${e.target.value}${rest}` : '/projekty')
      }}
    >
      {!current && <option value="">Wybierz projekt…</option>}
      {projects.map((p) => (
        <option key={p.slug} value={p.slug}>
          {p.name}
        </option>
      ))}
    </select>
  )
}
