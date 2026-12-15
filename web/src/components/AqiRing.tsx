import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useEffect, useId } from 'react'

// CPCB bands on the 0–500 scale
const BANDS = [
  { to: 50, c: '#2e9d4f' }, { to: 100, c: '#8cc63f' }, { to: 200, c: '#f2c12e' },
  { to: 300, c: '#f28c28' }, { to: 400, c: '#d93636' }, { to: 500, c: '#7e1f4f' },
]
const SWEEP = 270 // degrees of the gauge arc

/**
 * Animated 270° AQI gauge: faint CPCB-coloured band track, a glowing progress arc in the
 * category colour, and a counting number in the middle.
 */
export default function AqiRing({ value, colour, size = 200, stroke = 14, label, sub }:
  { value: number | null; colour: string; size?: number; stroke?: number; label?: string; sub?: string }) {
  const reduce = useReducedMotion()
  const gid = useId().replace(/:/g, '')
  const ticks = size >= 160
  const r = (size - stroke) / 2 - (ticks ? 16 : 6)
  const cx = size / 2, cy = size / 2
  const C = 2 * Math.PI * r
  const arc = C * SWEEP / 360
  const frac = value == null ? 0 : Math.max(0, Math.min(1, value / 500))
  const mv = useMotionValue(0)
  const shown = useTransform(mv, v => Math.round(v).toString())
  const dash = useTransform(mv, v => `${arc * Math.min(1, v / 500)} ${C}`)

  useEffect(() => {
    if (value == null) return
    if (reduce) { mv.set(value); return }
    const a = animate(mv, value, { duration: 1.6, ease: [0.16, 1, 0.3, 1] })
    return () => a.stop()
  }, [value, reduce, mv])

  // band segments of the background track
  let start = 0
  const segs = BANDS.map(b => { const s = { from: start / 500, to: b.to / 500, c: b.c }; start = b.to; return s })
  const rot = 90 + (360 - SWEEP) / 2 // start at bottom-left

  // tip position for the glowing dot
  const tipA = ((rot + SWEEP * frac) * Math.PI) / 180

  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 overflow-visible" aria-hidden>
        <defs>
          <filter id={`g${gid}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
        </defs>
        <g transform={`rotate(${rot} ${cx} ${cy})`}>
          {segs.map(s => (
            <circle key={s.c} cx={cx} cy={cy} r={r} fill="none" stroke={s.c} strokeOpacity=".18" strokeWidth={stroke}
              strokeDasharray={`${Math.max(0, arc * (s.to - s.from) - 3)} ${C}`} strokeDashoffset={-arc * s.from} />
          ))}
          {/* glow + arc */}
          <motion.circle cx={cx} cy={cy} r={r} fill="none" stroke={colour} strokeWidth={stroke + 6} strokeLinecap="round"
            style={{ strokeDasharray: dash }} opacity=".45" filter={`url(#g${gid})`} />
          <motion.circle cx={cx} cy={cy} r={r} fill="none" stroke={colour} strokeWidth={stroke} strokeLinecap="round"
            style={{ strokeDasharray: dash }} />
        </g>
        {value != null && (
          <motion.circle cx={cx + r * Math.cos(tipA)} cy={cy + r * Math.sin(tipA)} r={stroke / 2.6} fill="#fff"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduce ? 0 : 1.5 }}
            style={{ filter: `drop-shadow(0 0 6px ${colour})` }} />
        )}
        {/* tick labels */}
        {[0, 100, 200, 300, 400, 500].map(t => {
          const a = ((rot + SWEEP * t / 500) * Math.PI) / 180
          const rr = r + stroke / 2 + 10
          return ticks ? <text key={t} x={cx + rr * Math.cos(a)} y={cy + rr * Math.sin(a) + 3} textAnchor="middle" className="fill-faint num" fontSize={size / 22}>{t}</text> : null
        })}
      </svg>
      <div className="relative text-center">
        <motion.div className="h-display num leading-none" style={{ color: colour, fontSize: size * .3, textShadow: `0 0 40px ${colour}66` }}>
          {value == null ? '—' : shown}
        </motion.div>
        {label && <div className="mt-1 font-display font-semibold" style={{ color: colour, fontSize: Math.max(12, size * .085) }}>{label}</div>}
        {sub && <div className="mt-0.5 text-faint" style={{ fontSize: Math.max(10, size * .055) }}>{sub}</div>}
      </div>
    </div>
  )
}
