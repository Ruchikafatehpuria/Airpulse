import { motion, useReducedMotion } from 'motion/react'
import { useId } from 'react'

/** Tiny line + area chart for the last N hours. Null values are skipped. */
export default function Sparkline({ values, colour, height = 36, label }: { values: (number | null)[]; colour: string; height?: number; label: string }) {
  const reduce = useReducedMotion()
  const id = useId().replace(/:/g, '')
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null)
  if (pts.length < 2) return <div style={{ height }} />
  const W = 100
  const xs = values.length - 1 || 1
  const ys = pts.map(p => p[1])
  const lo = Math.min(...ys), hi = Math.max(...ys)
  const span = hi - lo || 1
  const X = (i: number) => (i / xs) * W
  const Y = (v: number) => height - 3 - ((v - lo) / span) * (height - 6)
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${X(p[0]).toFixed(2)},${Y(p[1]).toFixed(2)}`).join(' ')
  const area = `${line} L${X(pts[pts.length - 1][0])},${height} L${X(pts[0][0])},${height} Z`
  const last = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="w-full overflow-visible" style={{ height }} role="img"
      aria-label={`${label}: last ${values.length} hours, from ${ys[0]} to ${last[1]}, range ${lo}–${hi}`}>
      <defs>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={colour} stopOpacity=".35" /><stop offset="1" stopColor={colour} stopOpacity="0" /></linearGradient>
      </defs>
      <motion.path d={area} fill={`url(#s${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : .6, duration: .6 }} />
      <motion.path d={line} fill="none" stroke={colour} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round"
        initial={{ pathLength: reduce ? 1 : 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: 'easeOut' }} />
      <circle cx={X(last[0])} cy={Y(last[1])} r="2.2" fill={colour} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
