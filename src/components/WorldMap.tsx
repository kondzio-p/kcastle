import { readFileSync } from 'node:fs'
import path from 'node:path'
import { geoEqualEarth, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import type { FeatureCollection } from 'geojson'

let land: string | null = null
const W = 900
const H = 400
const projection = geoEqualEarth().scale(175).translate([W / 2, H / 2 + 50])

/** Kontury państw z pakietu world-atlas, liczone raz po stronie serwera (bez kafelków z internetu). */
function outline() {
  if (land) return land
  const topo = JSON.parse(readFileSync(path.join(process.cwd(), 'node_modules/world-atlas/countries-110m.json'), 'utf8'))
  const countries = feature(topo, topo.objects.countries) as unknown as FeatureCollection
  land = geoPath(projection)(countries) ?? ''
  return land
}

export function WorldMap({ points }: { points: { city: string | null; country: string | null; lat: number; lon: number; ok: number; bad: number }[] }) {
  const max = Math.max(1, ...points.map((p) => p.ok + p.bad))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full">
      <path d={outline()} fill="#18181b" stroke="#27272a" strokeWidth={0.6} />
      {points.map((p, i) => {
        const xy = projection([p.lon, p.lat])
        if (!xy) return null
        const r = 2.5 + Math.sqrt((p.ok + p.bad) / max) * 9
        const color = p.bad > p.ok ? '#f87171' : '#34d399'
        return (
          <g key={i}>
            <circle cx={xy[0]} cy={xy[1]} r={r * 2} fill={color} opacity={0.12} />
            <circle cx={xy[0]} cy={xy[1]} r={r} fill={color} opacity={0.75}>
              <title>{`${p.city ?? 'nieznane'}${p.country ? `, ${p.country}` : ''}: ${p.ok} udanych, ${p.bad} podejrzanych`}</title>
            </circle>
          </g>
        )
      })}
    </svg>
  )
}
