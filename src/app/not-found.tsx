import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-zinc-400">
      <p>Nie ma takiej strony.</p>
      <Link href="/" className="btn">Wróć do panelu</Link>
    </main>
  )
}
