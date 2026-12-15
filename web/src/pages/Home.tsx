import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { Activity, ArrowRight, CloudFog, Wind } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, ErrorBar, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { IndexList, LidStory, LiveSentence } from '../components/HomeStory'
import NcrPillars from '../components/NcrPillars'
import HeroVideo from '../components/HeroVideo'
import Ticker from '../components/Ticker'
import { ChartTip, Counter, KindBadge, Panel, Reveal, SectionHead, Skeleton, Term } from '../components/ui'
import { pm25Colour } from '../lib/aqi'
import { useApi } from '../lib/api'
import { compass, hourLabel, n } from '../lib/format'
import type { Analytics, Live, Loc, Metrics, MlForecast } from '../lib/types'

const FACTORS = [
  { key: 'wind_bins', label: 'Wind speed', unit: 'km/h', icon: Wind, tip: 'Wind carries pollution away. Calm air lets it build up.' },
  { key: 'blh_bins', label: 'Mixing height', unit: 'm', icon: CloudFog, tip: 'The depth of air that pollution can mix into. On cold nights it can shrink to under 100 m, like a lid.' },
  { key: 'rh_bins', label: 'Humidity', unit: '%', icon: Activity, tip: 'In Delhi winters, very humid air comes with fog and haze.' },
  { key: 'temp_bins', label: 'Temperature', unit: '°C', icon: Activity, tip: 'Colder days in Delhi usually mean a more stable atmosphere.' },
] as const

export default function Home() {
  const live = useApi<Live>('/api/live', 10 * 60_000)
  const locs = useApi<{ locations: Loc[] }>('/api/locations')
  const metrics = useApi<Metrics>('/api/ml/metrics')
  const winter = useApi<Analytics>('/api/analytics?season=winter')
  const ml = useApi<MlForecast>('/api/ml/forecast')
  const stations = useApi<{ available: boolean; stations: { lat: number; lon: number; pm25: number | null; name: string }[] }>('/api/stations')
  const navigate = useNavigate()
  const pillars = useMemo(() => (locs.data?.locations ?? []).map(l => ({ id: l.id, name: l.name, lat: l.lat, lon: l.lon, aqi: l.aqi, colour: l.category?.colour ?? '#686d8d', category: l.category?.name })), [locs.data])
  const groundStations = stations.data?.available ? stations.data.stations : []
  const reduce = useReducedMotion()
  const heroRef = useRef<HTMLElement>(null)
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const fade = useTransform(scrollYProgress, [0, 1], [1, 0.2])
  const lift = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -80])

  const L = live.data
  const cat = L?.category
  const m24 = metrics.data?.horizons.pm25['24']
  const skill = m24 ? Math.round(100 * (1 - m24.scores[m24.best].mae / m24.scores.persistence.mae)) : null

  return (
    <>
      {/* ---------------- HERO ---------------- */}
      <section ref={heroRef} className="relative isolate flex min-h-[100svh] items-end overflow-hidden" aria-labelledby="hero-title">
        <HeroVideo />
        {/* footage stays bright: only a soft shade at the bottom-left for the text */}
        <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(70%_60%_at_0%_100%,rgb(3_4_9/.72),transparent_70%)]" />

        {/* the 3D Delhi NCR map, large, across the hero */}
        <motion.div initial={{ opacity: 0, scale: .95 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.8, delay: .2, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-x-0 bottom-20 top-16 z-0">
          {pillars.length > 0 && <NcrPillars big locs={pillars} stations={groundStations} windDir={L?.weather.wind_dir ?? null} windKmh={L?.weather.wind ?? null}
            onPick={id => navigate(`/dashboard?loc=${id}`)} />}
          <div className="pointer-events-none absolute right-5 top-10 hidden max-w-[280px] rounded-xl bg-black/30 px-3 py-2 text-right text-[11px] leading-relaxed text-white/80 backdrop-blur-md sm:right-8 lg:block">
            <b className="text-white">Delhi NCR, live.</b> Pillar height = 24-h AQI at 12 places (model estimate) · dots = {groundStations.length || 'no'} CPCB stations (observed) · streaks = wind{L ? ` from ${compass(L.weather.wind_dir)}, ${n(L.weather.wind, 1)} km/h` : ''}
          </div>
        </motion.div>

        <motion.div style={{ opacity: fade, y: lift }} className="pointer-events-none relative z-10 mx-auto w-full max-w-7xl px-5 pb-28 sm:px-8 lg:pb-28">
          <div className="pointer-events-auto max-w-[560px]">
            <h1 id="hero-title" className="h-display text-[clamp(40px,4.6vw,72px)] leading-[.98] tracking-[-.032em] text-white [text-shadow:0_2px_24px_rgb(0_0_0/.45)]">
              <span className="line-mask"><motion.span className="block" initial={reduce ? false : { y: '105%' }} animate={{ y: 0 }} transition={{ duration: 1.1, delay: .15, ease: [0.16, 1, 0.3, 1] }}>Smarter forecast.</motion.span></span>
              <span className="line-mask"><motion.span className="block text-white/70" initial={reduce ? false : { y: '105%' }} animate={{ y: 0 }} transition={{ duration: 1.1, delay: .28, ease: [0.16, 1, 0.3, 1] }}>Healthier tomorrow.</motion.span></span>
            </h1>
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .7, duration: .8 }} className="mt-7 flex flex-wrap items-center gap-3">
              <Link to="/dashboard" className="btn-glow magnetic">Explore Live Dashboard <ArrowRight className="size-4" /></Link>
              <Link to="/about#method" className="btn-ghost magnetic !bg-black/20 backdrop-blur-xl">Discover Our System</Link>
            </motion.div>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: .95, duration: .8 }} className="mt-7 flex items-center gap-4 [text-shadow:0_1px_14px_rgb(0_0_0/.5)]">
              {L ? (<>
                <span className="grid h-12 min-w-14 place-items-center rounded-full px-3 text-[22px] font-semibold text-black" style={{ background: cat?.colour }}><Counter value={L.aqi} /></span>
                <div className="text-[13px] leading-snug">
                  <div className="font-semibold text-white">{L.name} · {cat?.name}</div>
                  <div className="text-white/70">AQI now · PM2.5 {n(L.pm25)} µg/m³ · model estimate</div>
                </div>
              </>) : live.error ? <div className="text-sm text-white/70">Live readings unavailable right now.</div> : <Skeleton className="h-12 w-72" />}
            </motion.div>
          </div>
        </motion.div>
      </section>

      {/* ---------------- 01 · RIGHT NOW ---------------- */}
      <section id="numbers" className="mx-auto max-w-7xl px-5 pb-24 pt-28 sm:px-8">
        <Reveal><div className="eyebrow mb-10">01 · Right now</div></Reveal>
        <Reveal><LiveSentence L={L} /></Reveal>
        <Reveal className="mt-16">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="text-[12.5px] text-ink/55">Across Delhi NCR · 24-h AQI, model estimate</div>
            <Link to="/map" className="text-[12.5px] text-ink/70 underline-offset-4 hover:text-ink hover:underline">Compare on the map →</Link>
          </div>
          {locs.data ? <Ticker locs={locs.data.locations} /> : locs.error ? null : <Skeleton className="h-11" />}
        </Reveal>
        <div className="mt-16 grid gap-y-10 border-t border-line pt-10 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { v: metrics.data?.data.rows, d: 0, label: 'hourly records analysed', sub: metrics.data ? `${metrics.data.data.start.slice(0, 7)} → ${metrics.data.data.end.slice(0, 7)}, CAMS + ERA5` : '' },
            { v: 12, d: 0, label: 'NCR locations tracked', sub: 'from Dwarka to Greater Noida' },
            { v: skill, d: 0, suf: '%', label: 'lower 24-h error than "no change"', sub: m24 ? `MAE ${m24.scores[m24.best].mae} vs ${m24.scores.persistence.mae} µg/m³, test period` : '' },
            { v: m24?.interval_coverage != null ? m24.interval_coverage * 100 : null, d: 0, suf: '%', label: 'of real values inside our 80% band', sub: 'measured on unseen test data' },
          ].map((s, i) => (
            <Reveal key={i} delay={i * .06} className="pr-6 lg:border-l lg:border-line lg:pl-6 lg:first:border-l-0 lg:first:pl-0">
              <div className="h-display text-[64px] leading-none text-ink"><Counter value={s.v ?? null} decimals={s.d} />{s.v != null && s.suf}</div>
              <div className="mt-4 text-[15px] text-ink/85">{s.label}</div>
              <div className="mt-1 text-[12.5px] text-faint">{s.sub}</div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------- 02 · THE LID ---------------- */}
      <LidStory data={winter.data} />

      <Coupling data={winter.data} loading={winter.loading} />

      {/* ---------------- FORECAST PREVIEW ---------------- */}
      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
        <SectionHead eyebrow="04 · AI forecast" title={<>The next 72 hours, with <em className="text-cyan">honest</em> uncertainty.</>}
          right={<Link to="/forecast" className="btn-ghost">Open AI Forecast <ArrowRight className="size-4" /></Link>}>
          A gradient-boosting model trained on four years of hourly data predicts PM2.5 6 to 72 hours ahead. The shaded band is an 80% range calibrated on unseen data.
        </SectionHead>
        <Reveal><ForecastPreview fc={ml.data} error={ml.error} /></Reveal>
      </section>

      {/* ---------------- 05 · EXPLORE ---------------- */}
      <section className="mx-auto max-w-7xl px-5 py-24 sm:px-8">
        <div className="grid gap-14 lg:grid-cols-[.8fr_1.2fr]">
          <Reveal>
            <div className="eyebrow mb-4">05 · Explore</div>
            <h2 className="h-display text-[clamp(40px,4.6vw,68px)] leading-[1]">Everything the air is <em className="text-cyan">doing,</em> in one place.</h2>
            <div className="mt-10 border-t border-line pt-6">
              <div className="mb-4 text-[12px] font-medium uppercase tracking-[.14em] text-ink/55">Insight engine · live</div>
              <div className="space-y-5">
                {L ? L.insights.slice(0, 3).map((x, i) => (
                  <div key={i} className="flex gap-3">
                    <span className={`mt-2 size-1.5 shrink-0 rounded-full ${x.level === 'alert' ? 'bg-alarm' : x.level === 'watch' ? 'bg-amber' : 'bg-teal'}`} />
                    <div><div className="font-medium text-ink">{x.title}</div><p className="mt-1 text-[13.5px] leading-relaxed text-dim">{x.text}</p></div>
                  </div>
                )) : <><Skeleton className="h-16" /><Skeleton className="h-16" /></>}
              </div>
            </div>
          </Reveal>
          <Reveal delay={.08}>
            <IndexList items={[
              { to: '/dashboard', t: 'Live Dashboard', d: 'Six pollutants, eight weather variables, trends and health notes for 12 places.' },
              { to: '/map', t: 'NCR Map', d: 'Zoom, search and compare locations, with wind and intensity overlays.' },
              { to: '/forecast', t: 'AI Forecast', d: '6 to 72-hour PM2.5, PM10 and AQI forecasts with prediction intervals.' },
              { to: '/analytics', t: 'Analytics Lab', d: 'Correlations, seasonal patterns and the effect of rain, wind and mixing height.' },
              { to: '/health', t: 'Health guidance', d: 'CPCB categories, precautions and advice for sensitive groups.' },
              { to: '/alerts', t: '8 PM alerts', d: 'A warning the evening before a poor-air day, by WhatsApp, SMS, email or Telegram.' },
            ]} />
          </Reveal>
        </div>
      </section>
    </>
  )
}

function Coupling({ data, loading }: { data: Analytics | null; loading: boolean }) {
  const [f, setF] = useState<(typeof FACTORS)[number]>(FACTORS[0])
  const rows = data ? (data[f.key] as Analytics['wind_bins']).filter(b => b.median != null && b.n >= 30) : []
  const chart = rows.map(b => ({ ...b, err: [b.median! - b.p25!, b.p75! - b.median!] }))
  const hi = rows.length ? rows.reduce((a, b) => (b.median! > a.median! ? b : a)) : null
  const lo = rows.length ? rows.reduce((a, b) => (b.median! < a.median! ? b : a)) : null
  return (
    <section className="relative overflow-hidden py-24">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 sm:px-8 lg:grid-cols-[.85fr_1.15fr]">
        <Reveal>
          <div className="eyebrow mb-4">03 · Pollution–weather coupling</div>
          <h2 className="h-display text-[clamp(40px,4.6vw,68px)] leading-[1]">Weather decides how <em className="text-cyan">bad</em> the air gets.</h2>
          <p className="mt-5 text-[16px] leading-relaxed text-dim">
            Emissions in Delhi don't change much from one winter day to the next. The weather does. On calm, cold nights the{' '}
            <Term tip="The layer of air near the ground where pollution mixes. Its top acts like a lid; on winter nights it can sink below 100 m.">mixing layer</Term>{' '}
            shrinks and the same smoke is squeezed into less air. Pick a weather factor to see four winters of real data.
          </p>
          <div className="mt-7 flex flex-wrap gap-2" role="group" aria-label="Weather factor">
            {FACTORS.map(x => (
              <button key={x.key} onClick={() => setF(x)} aria-pressed={f.key === x.key}
                className={`chip !px-4 !py-2 !text-[13px] transition ${f.key === x.key ? '!border-ink !bg-ink !text-night' : 'hover:!text-ink'}`}>
                <x.icon className="size-3.5" />{x.label}
              </button>
            ))}
          </div>
          {hi && lo && (
            <motion.p key={f.key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-6 rounded-2xl border border-line bg-white/[.02] p-4 text-[14px] leading-relaxed text-dim">
              In winter hours with {f.label.toLowerCase()} of <b className="text-ink">{hi.bin} {f.unit}</b>, the median PM2.5 was{' '}
              <b className="num text-ink">{n(hi.median)}</b> µg/m³, against <b className="num text-ink">{n(lo.median)}</b> µg/m³ at{' '}
              <b className="text-ink">{lo.bin} {f.unit}</b>. This is an association in the data; emissions and season also play a part.
            </motion.p>
          )}
        </Reveal>
        <Reveal delay={.1}>
          <Panel className="p-6">
            <div className="mb-1 flex items-center justify-between">
              <div className="font-display font-semibold">Median PM2.5 by {f.label.toLowerCase()} · winter (Dec–Feb)</div>
              <KindBadge kind="model" label="CAMS + ERA5" />
            </div>
            <div className="mb-4 text-[12.5px] text-faint">Bars: median. Whiskers: middle 50% of hours. µg/m³.</div>
            <div className="h-[320px]">
              {loading || !data ? <Skeleton className="h-full" /> : (
                <ResponsiveContainer>
                  <BarChart data={chart} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="bin" label={{ value: `${f.label} (${f.unit})`, position: 'insideBottom', offset: -12 }} tickLine={false} />
                    <YAxis width={44} label={{ value: 'PM2.5 µg/m³', angle: -90, position: 'insideLeft', offset: 8 }} />
                    <Tooltip content={<ChartTip unit=" µg/m³" />} />
                    <ReferenceLine y={60} stroke="#94a8bc" strokeDasharray="4 4" label={{ value: 'India 24-h limit (60)', position: 'insideTopRight', fill: '#94a8bc', fontSize: 11 }} />
                    <Bar dataKey="median" name="Median PM2.5" radius={[8, 8, 0, 0]} animationDuration={900}>
                      {chart.map(b => <Cell key={b.bin} fill={pm25Colour(b.median)} fillOpacity={.85} />)}
                      <ErrorBar dataKey="err" width={6} stroke="#eaf2f8" strokeOpacity={.6} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            <p className="mt-3 text-[12.5px] text-faint">{f.tip}</p>
          </Panel>
        </Reveal>
      </div>
    </section>
  )
}

function ForecastPreview({ fc, error }: { fc: MlForecast | null; error: string | null }) {
  const data = useMemo(() => {
    if (!fc) return []
    const rows = new Map<string, Record<string, unknown>>()
    fc.history.slice(-36).forEach(r => rows.set(r.time, { time: r.time, observed: r.pm25 }))
    fc.cams.forEach(r => rows.set(r.time, { ...(rows.get(r.time) ?? { time: r.time }), cams: r.pm25 }))
    fc.points.forEach(p => rows.set(p.time, { ...(rows.get(p.time) ?? { time: p.time }), ml: p.pm25, band: [p.pm25_lo, p.pm25_hi] }))
    const last = fc.history[fc.history.length - 1]
    if (last) rows.set(last.time, { ...rows.get(last.time), ml: last.pm25, band: [last.pm25, last.pm25] })
    return [...rows.values()].sort((a, b) => String(a.time).localeCompare(String(b.time)))
  }, [fc])
  if (error) return <Panel className="p-6 text-dim">{error}</Panel>
  if (!fc) return <Skeleton className="h-[340px]" />
  return (
    <Panel className="p-6">
      <div className="h-[320px]">
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="obs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3ee0ff" stopOpacity=".35" /><stop offset="1" stopColor="#3ee0ff" stopOpacity="0" /></linearGradient>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="time" tickFormatter={hourLabel} minTickGap={40} />
            <YAxis width={44} label={{ value: 'PM2.5 µg/m³', angle: -90, position: 'insideLeft', offset: 8 }} />
            <Tooltip content={<ChartTip unit=" µg/m³" labelFmt={l => hourLabel(String(l))} />} />
            <Area dataKey="band" name="80% range" stroke="none" fill="#8b7bff" fillOpacity={.18} connectNulls isAnimationActive />
            <Area dataKey="observed" name="Past (CAMS analysis)" stroke="#3ee0ff" strokeWidth={2} fill="url(#obs)" connectNulls />
            <Line dataKey="cams" name="CAMS forecast" stroke="#94a8bc" strokeDasharray="2 4" dot={false} connectNulls />
            <Line dataKey="ml" name="AIRPULSE ML" stroke="#8b7bff" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 4, fill: '#8b7bff' }} connectNulls />
            <ReferenceLine x={fc.origin} stroke="#eaf2f8" strokeOpacity={.4} label={{ value: 'now', fill: '#94a8bc', fontSize: 11, position: 'insideTopLeft' }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 flex flex-wrap gap-2"><KindBadge kind="model" label="Past: CAMS analysis" /><KindBadge kind="forecast" label="AIRPULSE ML forecast" /><KindBadge kind="forecast" label="CAMS forecast (dotted)" /></div>
    </Panel>
  )
}
