'use client'

import { useActionState } from 'react'
import { blockAction } from '@/lib/actions'

export function ManualBlockForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(blockAction, null)
  return (
    <form action={action} className="card grid grid-cols-2 items-end gap-3 p-3 text-xs text-zinc-500 md:flex md:flex-wrap">
      <input type="hidden" name="slug" value={slug} />
      <label className="flex flex-col gap-1">
        Zablokuj IP ręcznie
        <input name="ip" required className="input w-full font-mono md:w-44" placeholder="83.1.2.3" />
      </label>
      <label className="flex flex-col gap-1">
        Na
        <select name="hours" className="input w-full md:w-auto" defaultValue="24">
          <option value="1">1 godzinę</option>
          <option value="24">24 godziny</option>
          <option value="168">7 dni</option>
          <option value="0">bezterminowo</option>
        </select>
      </label>
      <label className="col-span-2 flex flex-col gap-1 md:col-span-1">
        Powód
        <input name="reason" className="input w-full md:w-64" placeholder="opcjonalnie" />
      </label>
      <button className="btn col-span-2 justify-center md:col-span-1" disabled={pending}>Zablokuj</button>
      {state?.error && <span className="text-red-400">{state.error}</span>}
      {state?.ok && <span className="text-emerald-400">Zablokowano.</span>}
    </form>
  )
}
