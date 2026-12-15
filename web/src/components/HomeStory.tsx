import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { Activity, ArrowUpRight, Droplets, Layers, Thermometer, Wind } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { pm25Colour } from '../lib/aqi'
import { compass, fmtTime, n } from '../lib/format'
import type { Analytics, Live, MlForecast } from '../lib/types'
import Atmosphere from './Atmosphere'
import { Counter, Skeleton } from './ui'

const WHO_PM25_24H = 15 // WHO 2021 air-quality guideline, 24-hour mean, µg/m³

/* ------------------------------------------------------------------ */
/* Hero readout: live numbers set like a spec sheet, no boxes.         */
/* ------------------------------------------------------------------ */
export function HeroReadout({ L, error, fc }: { L: Live | null; error: string | null; fc: MlForecast | null }) {
  const cat = L?.category
  const w = L?.weather
  const pts = (fc?.points ?? []).filter(p => p.pm25 != null)
  const col = cat?.colour ?? '#3ee0ff'
  const frac = Math.min(1, (L?.aqi ?? 0) / 500)
  // 270° gauge
  const R = 66, C = 2 * Math.PI * R, ARC = C * .75
  const tiles = L && w ? [
    { i: Activity, k: 'PM2.5', v: n(L.pm25), u: 'µg/m³', c: pm25Colour(L.pm25) },
    { i: Activity, k: 'PM10', v: n(L.pm10), u: 'µg/m³' },
    { i: Thermometer, k: 'Temp', v: n(w.temp, 1), u: '°C' },
    { i: Droplets, k: 'Humidity', v: n(w.rh), u: '%' },
    { i: Wind, k: `Wind ${compass(w.wind_dir)}`, v: n(w.wind, 1), u: 'km/h' },
    { i: Layers, k: 'Mixing layer', v: n(w.mixing_height_m), u: 'm' },
  ] : []
  return (
    <div className="readout relative overflow-hidden rounded-[28px] p-6">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full blur-3xl" style={{ background: `${col}30` }} />
      <div className="relative flex items-center justify-between gap-3 text-[11px] font-medium uppercase tracking-[.14em] text-ink/80">
        <span className="flex items-center gap-2"><span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-300 opacity-60" /><span className="relative size-1.5 rounded-full bg-emerald-300" /></span>{L?.name ?? 'New Delhi'} · now</span>
        <span className="rounded-full border border-white/15 px-2.5 py-1 normal-case tracking-normal text-ink/60">Model estimate</span>
      </div>
      {error && !L ? <p className="relative mt-6 text-sm text-dim">Live readings are unavailable right now. Nothing is shown rather than guessed.</p>
        : !L || !w ? <Skeleton className="relative mt-6 h-80" /> : (<>
          <div className="relative mt-4 flex items-center gap-5">
            <div className="relative size-[156px] shrink-0">
              <svg viewBox="0 0 156 156" className="size-full -rotate-[225deg]" aria-hidden>
                <circle cx="78" cy="78" r={R} fill="none" stroke="rgb(255 255 255 / .09)" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${ARC} ${C}`} />
                <motion.circle cx="78" cy="78" r={R} fill="none" stroke={col} strokeWidth="9" strokeLinecap="round"
                  initial={{ strokeDasharray: `0 ${C}` }} animate={{ strokeDasharray: `${ARC * frac} ${C}` }} transition={{ duration: 1.8, delay: .9, ease: [0.16, 1, 0.3, 1] }}
                  style={{ filter: `drop-shadow(0 0 10px ${col}88)` }} />
              </svg>
              <div className="absolute inset-0 grid place-items-center text-center">
                <div>
                  <div className="h-display text-[58px] leading-none" style={{ color: col }}><Counter value={L.aqi} /></div>
                  <div className="mt-1 text-[10.5px] uppercase tracking-[.16em] text-ink/55">AQI · of 500</div>
                </div>
              </div>
            </div>
            <div>
              <div className="font-display text-[30px] font-semibold leading-none tracking-[-.02em]" style={{ color: col }}>{cat?.name}</div>
              <p className="mt-3 text-[12.5px] leading-relaxed text-ink/65">{cat?.health}</p>
              <div className="mt-3 text-[11px] text-ink/45">24-h average · CPCB scale</div>
            </div>
          </div>
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {tiles.map(t => (
              <div key={t.k} className="rounded-2xl border border-white/[.08] bg-white/[.04] px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-[10.5px] text-ink/55"><t.i className="size-3 text-cyan" />{t.k}</div>
                <div className="mt-1 flex items-baseline gap-1"><span className="num text-[19px] font-medium" style={t.c ? { color: t.c } : undefined}>{t.v}</span><span className="text-[10px] text-ink/45">{t.u}</span></div>
              </div>
            ))}
          </div>
          {pts.length > 1 && <Spark pts={pts} />}
          <div className="relative text-[10.5px] text-ink/40">CAMS + Open-Meteo · updated {fmtTime(L.updated)} IST</div>
        </>)}
    </div>
  )
}

function Spark({ pts }: { pts: MlForecast['points'] }) {
  const W = 340, H = 44
  const vals = pts.map(p => p.pm25 as number)
  const lo = Math.min(...vals) * .9, hi = Math.max(...vals) * 1.05
  const x = (i: number) => (i / (pts.length - 1)) * (W - 12) + 6
  const y = (v: number) => H - 6 - ((v - lo) / (hi - lo || 1)) * (H - 14)
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.pm25 as number).toFixed(1)}`).join(' ')
  return (
    <div className="relative mt-4 border-t border-white/10 py-3">
      <div className="flex justify-between text-[11.5px] text-ink/60"><span>PM2.5 forecast · ML</span><span className="text-ink/45">next {pts[pts.length - 1].h} h</span></div>
      <svg viewBox={`0 0 ${W} ${H + 14}`} className="mt-2 w-full overflow-visible" role="img" aria-label={`Forecast PM2.5: ${pts.map(p => `+${p.h} h ${Math.round(p.pm25 ?? 0)}`).join(', ')} µg/m³`}>
        <defs><linearGradient id="sparkg" x1="0" x2="1"><stop offset="0" stopColor="#3ee0ff" /><stop offset="1" stopColor="#b9f3ff" /></linearGradient></defs>
        <motion.path d={d} fill="none" stroke="url(#sparkg)" strokeWidth="1.6" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, delay: .9, ease: [0.16, 1, 0.3, 1] }} />
        {pts.map((p, i) => (
          <g key={p.h}>
            <circle cx={x(i)} cy={y(p.pm25 as number)} r="3.5" fill={pm25Colour(p.pm25)} />
            <text x={x(i)} y={H + 12} textAnchor="middle" className="fill-ink/45 text-[10px]">+{p.h}h</text>
          </g>
        ))}
      </svg>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* One sentence, written from the live numbers.                       */
/* ------------------------------------------------------------------ */
export function LiveSentence({ L }: { L: Live | null }) {
  if (!L) return <Skeleton className="h-48" />
  const cat = L.category
  const x = L.pm25 != null ? L.pm25 / WHO_PM25_24H : null
  const hl = (c: ReactNode, colour?: string) => <span style={{ color: colour ?? 'var(--color-cyan)' }}>{c}</span>
  return (
    <p className="h-display max-w-6xl text-[clamp(34px,4.6vw,72px)] leading-[1.06] text-ink">
      Right now, the air in {L.name} is {hl(cat?.name?.toLowerCase() ?? 'unknown', cat?.colour)}.{' '}
      {L.pm25 != null && <>Fine particles stand at {hl(`${n(L.pm25)} µg/m³`, pm25Colour(L.pm25))}{x != null && x >= 1.2 && <>, {hl(`${x.toFixed(1)}×`)} the WHO daily guideline</>}. </>}
      {L.weather.mixing_height_m != null && <span className="text-ink/45">The air is mixing {n(L.weather.mixing_height_m)} m deep, with {n(L.weather.wind, 1)} km/h of wind.</span>}
    </p>
  )
}

/* ------------------------------------------------------------------ */
/* "The lid": scroll from 2 pm to 2 am on a median Delhi winter day.   */
/* ------------------------------------------------------------------ */
const PATH = [14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2]

export function LidStory({ data }: { data: Analytics | null }) {
  const ref = useRef<HTMLElement>(null)
  const reduce = useReducedMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const [p, setP] = useState(0)
  useMotionValueEvent(scrollYProgress, 'change', v => setP(v))
  const bar = useTransform(scrollYProgress, [0, 1], ['0%', '100%'])

  const rows = useMemo(() => {
    const d = data?.diurnal ?? []
    return PATH.map(h => d.find(r => r.hour === h)).filter((r): r is NonNullable<typeof r> => !!r)
  }, [data])

  const ok = !!data && rows.length === PATH.length
  if (!ok) return (
    <section ref={ref} className="relative mx-auto max-w-7xl px-5 py-24 sm:px-8"><Skeleton className="h-[60vh]" /></section>
  )
  // interpolate along the path
  const f = Math.min(.9999, Math.max(0, p)) * (rows.length - 1)
  const i = Math.floor(f), t = f - i
  const a = rows[i], b = rows[Math.min(rows.length - 1, i + 1)]
  const blh = a.blh + (b.blh - a.blh) * t
  const pm = a.pm25 + (b.pm25 - a.pm25) * t
  const hour = a.hour
  const steps = [
    { at: 0, h: '2 pm', t: 'The sun warms the ground.', d: `Warm air rises and churns. The same emissions spread through about ${Math.round(rows[0].blh)} m of air.` },
    { at: .34, h: '6 pm', t: 'Sunset. The lid comes down.', d: `The ground cools fast, warm air sits on top of cold air, and the mixing layer falls to about ${Math.round(rows[4].blh)} m in an hour or two.` },
    { at: .7, h: '2 am', t: 'Same city. Same smoke. Less air.', d: `By night the layer is about ${Math.round(rows[12].blh)} m deep. Median PM2.5 is ${Math.round(rows[12].pm25)} µg/m³, against ${Math.round(rows[0].pm25)} at 2 pm.` },
  ]
  const step = [...steps].reverse().find(s => p >= s.at) ?? steps[0]

  return (
    <section ref={ref} className="relative" style={{ height: reduce ? 'auto' : '320vh' }} aria-labelledby="lid-title">
      <div className={`${reduce ? '' : 'sticky top-0'} h-[100svh] overflow-hidden`}>
        <div className="absolute inset-0 bg-[radial-gradient(80%_70%_at_70%_60%,rgb(156_200_228/.07),transparent_70%)]" />
        <div className="absolute inset-0">
          <Atmosphere pm25={pm} windKmh={4} windDir={300} mixingM={blh} colour={pm25Colour(pm)} boost={1.8} />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-night to-transparent" />

        <div className="relative mx-auto grid h-full max-w-7xl grid-rows-[auto_1fr_auto] px-5 pb-10 pt-28 sm:px-8">
          <div className="flex items-center justify-between">
            <div className="eyebrow">02 · The lid over Delhi</div>
            <div className="hidden text-[12px] text-ink/45 sm:block">Median winter day, Dec–Feb {data.start.slice(0, 4)}–{data.end.slice(2, 4)} · CAMS + ERA5</div>
          </div>

          <div className="grid items-center gap-10 lg:grid-cols-[1fr_auto]">
            <div>
              <motion.div key={step.h} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7, ease: [0.16, 1, 0.3, 1] }}>
                <h2 id="lid-title" className="h-display max-w-3xl text-[clamp(40px,5.6vw,92px)] leading-[.98]">{step.t}</h2>
                <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink/70">{step.d}</p>
              </motion.div>
            </div>
            <div className="text-right">
              <div className="h-display outline-num text-[clamp(90px,13vw,210px)] leading-none tabular-nums">{String(hour).padStart(2, '0')}:00</div>
            </div>
          </div>

          <div>
            <div className="grid grid-cols-2 gap-6 border-t border-white/12 pt-5 sm:grid-cols-3">
              <div><div className="text-[12px] text-ink/50">Mixing height</div><div className="h-display mt-1 text-[44px] leading-none">{Math.round(blh)}<span className="ml-1 font-sans text-[15px] text-ink/50">m</span></div></div>
              <div><div className="text-[12px] text-ink/50">Median PM2.5</div><div className="h-display mt-1 text-[44px] leading-none" style={{ color: pm25Colour(pm) }}>{Math.round(pm)}<span className="ml-1 font-sans text-[15px] text-ink/50">µg/m³</span></div></div>
              <div className="col-span-2 sm:col-span-1"><div className="text-[12px] text-ink/50">Scroll the night forward</div>
                <div className="mt-4 h-[2px] overflow-hidden rounded-full bg-white/15"><motion.div className="h-full bg-ink" style={{ width: bar }} /></div>
                <div className="mt-2 flex justify-between text-[11px] text-ink/45"><span>2 pm</span><span>6 pm</span><span>10 pm</span><span>2 am</span></div>
              </div>
            </div>
            <p className="mt-4 text-[11.5px] text-ink/40">The particle field is an illustration driven by the real medians: its ceiling follows the mixing height and its colour the PM2.5. Medians of {data.rows.toLocaleString('en-IN')} winter hours for the New Delhi grid cell; an association, not a measurement of any one day.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Editorial index of the product's sections.                          */
/* ------------------------------------------------------------------ */
export function IndexList({ items }: { items: { to: string; t: string; d: string }[] }) {
  return (
    <div className="border-b border-line">
      {items.map((c, i) => (
        <Link key={c.to} to={c.to} className="idx-row group">
          <span className="num relative text-[13px] text-faint">{String(i + 1).padStart(2, '0')}</span>
          <span className="relative">
            <span className="idx-title h-display block text-[clamp(30px,3.6vw,54px)] leading-none">{c.t}</span>
            <span className="mt-2 block max-w-xl text-[14px] leading-relaxed text-dim">{c.d}</span>
          </span>
          <span className="idx-arrow relative grid size-11 place-items-center rounded-full border border-line text-ink/70"><ArrowUpRight className="size-4" /></span>
        </Link>
      ))}
    </div>
  )
}
