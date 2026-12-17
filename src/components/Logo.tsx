/** Znak KCastle: "K" w kwadracie (jak w logo Konradzki Media) i napis CASTLE. */
export function LogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 170 170" className={className} aria-hidden="true">
      <rect width="170" height="170" fill="#fafafa" />
      <path fill="#1d1d1b" d="M42.22,42.04h36.73v15.56h-9.05v24.96l27.45-23.94v-16.58h29.26v16.69h-6.4l-28.58,24.56,27.39,27.73h6.96v16.81h-28.46v-16.81l-27.62-27.62v28.92h9.05v15.51h-36.73v-15.51h8.88v-54.72h-8.88v-15.56Z" />
    </svg>
  )
}

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const lg = size === 'lg'
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="KCastle">
      <LogoMark className={lg ? 'h-10 w-10' : 'h-7 w-7'} />
      <span className={`font-brand font-extrabold uppercase leading-none tracking-[0.14em] text-zinc-100 ${lg ? 'text-2xl' : 'text-lg'}`}>Castle</span>
    </span>
  )
}
