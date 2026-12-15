import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import type { Loc } from '../lib/types'

// Bounds of the 12 locations, padded. Positions are true lat/lon projected linearly.
const B = { lon0: 76.93, lon1: 77.62, lat0: 28.34, lat1: 28.8 }
// label side per place, so close neighbours don't overlap (l = left, r = right, t = above, b = below)
const SIDE: Record<string, 'l' | 'r' | 't' | 'b'> = { 'new-delhi': 'b', ito: 'r', 'rk-puram': 'l', 'punjabi-bagh': 'l', 'anand-vihar': 'r', 'greater-noida': 'l', rohini: 'r', dwarka: 't', faridabad: 'r', gurugram: 'r', noida: 'r', ghaziabad: 'r' }

/** A small schematic of the NCR locations, coloured by their 24-h AQI (model). */
export default function NcrMini({ locs, w = 360, h = 260 }: { locs: Loc[]; w?: number; h?: number }) {
  const x = (lon: number) => ((lon - B.lon0) / (B.lon1 - B.lon0)) * w
  const y = (lat: number) => (1 - (lat - B.lat0) / (B.lat1 - B.lat0)) * h
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label="Delhi NCR locations coloured by model AQI">
      <defs>
        <radialGradient id="glow"><stop offset="0" stopColor="#3ee0ff" stopOpacity=".12" /><stop offset="1" stopColor="#3ee0ff" stopOpacity="0" /></radialGradient>
        <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#94c5ff" opacity=".12" /></pattern>
      </defs>
      <rect width={w} height={h} fill="url(#dots)" />
      <ellipse cx={x(77.2)} cy={y(28.6)} rx={w * .45} ry={h * .45} fill="url(#glow)" />
      {/* Yamuna, approximate course */}
      <path d={`M ${x(77.21)} ${y(28.78)} C ${x(77.24)} ${y(28.7)}, ${x(77.25)} ${y(28.62)}, ${x(77.28)} ${y(28.56)} S ${x(77.33)} ${y(28.44)}, ${x(77.36)} ${y(28.36)}`}
        fill="none" stroke="#38bdf8" strokeOpacity=".35" strokeWidth="2" />
      {locs.map((l, i) => {
        const c = l.category?.colour ?? '#5d7286'
        return (
          <Link key={l.id} to={`/dashboard?loc=${l.id}`} aria-label={`${l.name}: AQI ${l.aqi ?? 'unavailable'}`}>
            <g className="group cursor-pointer">
              <circle cx={x(l.lon)} cy={y(l.lat)} r="6" fill={c} opacity=".35">
                <animate attributeName="r" values="6;18;6" dur="3.2s" begin={`${i * .27}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values=".45;0;.45" dur="3.2s" begin={`${i * .27}s`} repeatCount="indefinite" />
              </circle>
              <motion.circle cx={x(l.lon)} cy={y(l.lat)} r="5" fill={c} stroke="#050a13" strokeWidth="1.5"
                initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: .4 + i * .05, type: 'spring' }} />
              {(() => {
                const sd = SIDE[l.id] ?? 'r'
                const tx = x(l.lon) + (sd === 'r' ? 9 : sd === 'l' ? -9 : 0)
                const ty = y(l.lat) + (sd === 't' ? -10 : sd === 'b' ? 16 : 4)
                const anchor = sd === 'r' ? 'start' : sd === 'l' ? 'end' : 'middle'
                return <text x={tx} y={ty} textAnchor={anchor} className="fill-dim text-[10px] opacity-75 transition-opacity group-hover:opacity-100">{l.name}{l.aqi != null && <tspan className="num" dx="4" fill={c} fontWeight="600">{l.aqi}</tspan>}</text>
              })()}
            </g>
          </Link>
        )
      })}
    </svg>
  )
}
