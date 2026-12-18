'use client'

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DayPoint } from '@/lib/stats'

const axis = { stroke: '#52525b', fontSize: 11, tickLine: false, axisLine: false } as const
const shortDay = (d: string) => new Date(d).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })

function Tip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950/95 px-3 py-2 text-xs shadow-xl">
      <div className="mb-1 text-zinc-400">{label && (label.includes('T') ? new Date(label).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : shortDay(label))}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-zinc-300">{p.name}</span>
          <span className="ml-auto pl-4 font-mono text-zinc-100">{p.value}</span>
        </div>
      ))}
    </div>
  )
}

export function UsersChart({ data }: { data: DayPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
        <defs>
          <linearGradient id="gU" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e4e4e7" stopOpacity={0.25} />
            <stop offset="100%" stopColor="#e4e4e7" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="gA" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.3} />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="day" tickFormatter={shortDay} {...axis} minTickGap={24} />
        <YAxis {...axis} allowDecimals={false} />
        <Tooltip content={<Tip />} cursor={{ stroke: '#3f3f46' }} />
        <Area type="monotone" dataKey="users" name="Wszyscy" stroke="#e4e4e7" strokeWidth={1.5} fill="url(#gU)" />
        <Area type="monotone" dataKey="active" name="Aktywni" stroke="#38bdf8" strokeWidth={1.5} fill="url(#gA)" />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function SignInsChart({ data }: { data: DayPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
        <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="day" tickFormatter={shortDay} {...axis} minTickGap={24} />
        <YAxis {...axis} allowDecimals={false} />
        <Tooltip content={<Tip />} cursor={{ fill: '#18181b' }} />
        <Bar dataKey="signIns" name="Udane" stackId="a" fill="#34d399" radius={[0, 0, 0, 0]} />
        <Bar dataKey="failed" name="Nieudane" stackId="a" fill="#fbbf24" radius={[3, 3, 0, 0]} />
        <Bar dataKey="newUsers" name="Rejestracje" fill="#38bdf8" radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

const shortTick = (d: string) => (d.endsWith('T00:00') ? shortDay(d.slice(0, 10)) : d.slice(11, 16))

export interface AttackPoint {
  day: string
  ssh: number
  ports: number
  scans: number
  ok: number
  errors: number
}

export function AttacksChart({ data, hourly }: { data: AttackPoint[]; hourly?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 10, right: 8, left: -14, bottom: 0 }}>
        <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="day" tickFormatter={hourly ? shortTick : shortDay} {...axis} minTickGap={24} />
        <YAxis {...axis} allowDecimals={false} />
        <Tooltip content={<Tip />} cursor={{ fill: '#18181b' }} />
        <Bar isAnimationActive={false} dataKey="ports" name="Porty" stackId="a" fill="#a78bfa" />
        <Bar isAnimationActive={false} dataKey="ssh" name="SSH" stackId="a" fill="#f87171" />
        <Bar isAnimationActive={false} dataKey="scans" name="Skany stron" stackId="a" fill="#fbbf24" radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function TrafficChart({ data, hourly }: { data: AttackPoint[]; hourly?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 10, right: 8, left: -14, bottom: 0 }}>
        <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="day" tickFormatter={hourly ? shortTick : shortDay} {...axis} minTickGap={24} />
        <YAxis {...axis} allowDecimals={false} />
        <Tooltip content={<Tip />} cursor={{ stroke: '#3f3f46' }} />
        <Area isAnimationActive={false} type="monotone" dataKey="ok" name="Poprawne" stroke="#34d399" strokeWidth={1.5} fill="#34d399" fillOpacity={0.12} />
        <Area isAnimationActive={false} type="monotone" dataKey="errors" name="Błędy 4xx/5xx" stroke="#fbbf24" strokeWidth={1.5} fill="#fbbf24" fillOpacity={0.1} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
