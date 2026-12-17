export function Flag({ code }: { code: string | null | undefined }) {
  if (!code) return null
  return <span className="mr-1 inline-block rounded bg-zinc-800 px-1 font-mono text-[10px] leading-4 text-zinc-400">{code.toUpperCase()}</span>
}
