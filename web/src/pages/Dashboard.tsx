import { motion } from 'motion/react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Cloud, CloudRain, Droplets, Eye, Gauge, Layers, Minus, Navigation, RefreshCw, Thermometer, Wind } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, Area } from 'recharts'
import { ChartCard, ChartTip, Counter, ErrorState, KindBadge, PageHeader, Panel, Reveal, SectionHead, Skeleton, Source, Term } from '../components/ui'
import { colourOf, pm25Colour } from '../lib/aqi'
import PlaceSearch, { type Hit } from '../components/PlaceSearch'
import Sparkline from '../components/Sparkline'
import { useApi } from '../lib/api'
import { downloadCSV } from '../lib/csv'
import { compass, fmtDateTime, hourLabel, n } from '../lib/format'
import { spearman } from '../lib/stats'
import type { Live, Loc, LocDetail, Pollutant } from '../lib/types'

const SERIES = [
  { key: 'pm25', label: 'PM2.5', unit: 'µg/m³' }, { key: 'pm10', label: 'PM10', unit: 'µg/m³' },
  { key: 'no2', label: 'NO₂', unit: 'µg/m³' }, { key: 'o3', label: 'O₃', unit: 'µg/m³' }, { key: 'aqi_hourly', label: 'AQI (hourly, indicative)', unit: '' },
] as const
const WX = [
  { key: 'wind', label: 'Wind speed', unit: 'km/h', colour: '#b9f3ff' }, { key: 'rh', label: 'Humidity', unit: '%', colour: '#4fe3c1' },
  { key: 'blh', label: 'Mixing height', unit: 'm', colour: '#c3b9ff' }, { key: 'temp', label: 'Temperature', unit: '°C', colour: '#fbbf24' },
  { key: 'precip', label: 'Rainfall', unit: 'mm', colour: '#60a5fa' },
] as const

export default function Dashboard() {
  const [params, setParams] = useSearchParams()
  // a searched place (?lat=&lon=&name=) or one of the 12 tracked locations (?loc=)
  const plat = params.get('lat'), plon = params.get('lon'), pname = params.get('name') || 'Selected place'
  const place = plat && plon ? `lat=${plat}&lon=${plon}&name=${encodeURIComponent(pname)}` : null
  const loc = place ? 'place' : params.get('loc') || localStorage.getItem('airpulse-loc') || 'new-delhi'
  const live = useApi<Live>(place ? `/api/live?${place}` : `/api/live?loc=${loc}`, 10 * 60_000)
  const detail = useApi<LocDetail>(place ? `/api/place?${place}` : `/api/location/${loc}`, 10 * 60_000)
  const all = useApi<{ locations: Loc[] }>('/api/locations', 10 * 60_000)
  const choose = (id: string) => { if (id === 'place') return; localStorage.setItem('airpulse-loc', id); setParams({ loc: id }) }
  const searched = (h: Hit) => h.tracked ? choose(h.tracked) : setParams({ lat: String(h.lat), lon: String(h.lon), name: h.name })
  const L = live.data

  return (
    <>
      <PageHeader scene="dashboard" eyebrow="Live intelligence" title={<>Air &amp; weather, <span className="text-cyan">right now.</span></>}
        right={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <PlaceSearch className="w-full sm:w-80" placeholder="Search any place (e.g. Saket)" onPick={searched} />
            <label className="sr-only" htmlFor="loc">Location</label>
            <select id="loc" value={loc} onChange={e => choose(e.target.value)} className="field !w-auto !rounded-full !py-2.5 pr-8">
              {place && <option value="place" className="bg-navy">{pname}</option>}
              {(all.data?.locations ?? (place ? [] : [{ id: loc, name: L?.name ?? 'New Delhi' } as Loc])).map(l => <option key={l.id} value={l.id} className="bg-navy">{l.name}</option>)}
            </select>
            <button onClick={() => { live.reload(); detail.reload() }} className="btn-ghost !py-2.5" aria-label="Refresh"><RefreshCw className={`size-4 ${live.loading ? 'animate-spin' : ''}`} /></button>
          </div>
        }>
        Six pollutants and eight weather variables for {L?.name ?? '…'}, with trends, health notes and how the weather is shaping the air.
      </PageHeader>

      <div className="mx-auto max-w-7xl space-y-24 px-5 pt-16 sm:px-8">
        {live.error && !L ? <ErrorState message={live.error} onRetry={live.reload} /> : (
          <>
            <AirSection L={L} d={detail.data} />
            <WeatherSection L={L} />
          </>
        )}
        <SeriesSection d={detail.data} error={detail.error} />
        <RelationshipSection d={detail.data} />
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <InsightsPanel L={L} />
          <CompareChart locs={all.data?.locations} current={loc} onPick={choose} />
        </div>
      </div>
    </>
  )
}

function Trend({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="text-faint">—</span>
  const Icon = pct > 3 ? ArrowUpRight : pct < -3 ? ArrowDownRight : Minus
  const cls = pct > 3 ? 'text-amber' : pct < -3 ? 'text-teal' : 'text-dim'
  return <span className={`inline-flex items-center gap-0.5 ${cls}`}><Icon className="size-3.5" /><span className="num">{pct > 0 ? '+' : ''}{pct}%</span></span>
}

function AirSection({ L, d }: { L: Live | null; d: LocDetail | null }) {
  const cat = L?.category
  // last 24 observed (model-analysis) hours per pollutant, for the traces
  const past = (d?.series ?? []).filter(r => r.kind !== 'forecast').slice(-24)
  return (
    <section aria-labelledby="air-h">
      <SectionHead eyebrow="A · Air quality intelligence" title={<span id="air-h">The air, <em className="text-cyan">measured six ways.</em></span>} right={L && <KindBadge kind={L.kind} />} />
      <div className="grid gap-12 lg:grid-cols-[.85fr_1.5fr]">
        {!L ? <Skeleton className="h-80" /> : (
          <div className="relative">
            <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full blur-3xl" style={{ background: `${cat?.colour ?? '#3ee0ff'}22` }} />
            <div className="relative">
              <div className="text-[12px] font-medium uppercase tracking-[.14em] text-dim"><Term tip="India's National Air Quality Index (CPCB). Uses 24-hour average PM2.5 and PM10 here; the highest sub-index wins.">AQI</Term> · {L.name}</div>
              <div className="mt-3 flex items-end gap-4">
                <div className="h-display text-[clamp(110px,12vw,180px)] leading-[.8]" style={{ color: cat?.colour }}><Counter value={L.aqi} /></div>
                <div className="pb-3">
                  <div className="font-display text-[28px] font-semibold leading-none tracking-[-.02em]" style={{ color: cat?.colour }}>{cat?.name}</div>
                  <div className="mt-2 text-[12px] text-faint">of 500 · CPCB scale</div>
                </div>
              </div>
              {/* where this AQI sits on the CPCB scale */}
              <div className="relative mt-7 h-1.5 rounded-full bg-[linear-gradient(90deg,#2e9d4f_0_10%,#8cc63f_10%_20%,#f2c12e_20%_40%,#f28c28_40%_60%,#d93636_60%_80%,#7e1f4f_80%_100%)]" aria-hidden>
                <motion.span className="absolute -top-1.5 size-4 -translate-x-1/2 rounded-full border-2 border-night bg-ink shadow" initial={{ left: '0%' }} animate={{ left: `${Math.min(100, (L.aqi ?? 0) / 5)}%` }} transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }} />
              </div>
              <div className="mt-2 flex justify-between text-[10.5px] text-faint"><span>0</span><span>100</span><span>200</span><span>300</span><span>400</span><span>500</span></div>
              <p className="mt-7 border-t border-line pt-5 text-[15px] leading-relaxed text-dim"><span className="font-semibold text-ink">Health advisory (CPCB). </span>{cat?.health}</p>
              {L.tomorrow && (
                <Link to="/alerts" className="group mt-5 flex items-center gap-3 border-t border-line pt-5 text-sm">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: L.tomorrow.colour }} />
                  <span><b>Tomorrow-warning rule:</b> <span className="text-dim">{L.tomorrow.headline} ({L.tomorrow.score}/{L.tomorrow.max_score})</span></span>
                  <ArrowRight className="ml-auto size-4 text-faint transition group-hover:translate-x-1 group-hover:text-ink" />
                </Link>
              )}
              <Source>{L.aqi_basis}. Source: {L.source}. Updated {fmtDateTime(L.updated)} IST. Model grid cell {L.grid.lat}°N, {L.grid.lon}°E{L.shares_cell_with.length ? `, shared with ${L.shares_cell_with.join(', ')}` : ''}.</Source>
            </div>
          </div>
        )}
        <div>
          <div className="hidden grid-cols-[1.1fr_1fr_1.4fr_1.3fr] gap-5 pb-3 text-[11px] uppercase tracking-[.12em] text-faint sm:grid">
            <span>Pollutant</span><span>Now</span><span>Last 24 h</span><span>Share of India's limit</span>
          </div>
          {(L?.pollutants ?? Array.from({ length: 6 })).map((p, i) => p
            ? <PollutantRow key={(p as Pollutant).key} p={p as Pollutant} i={i} spark={past.map(r => (r as unknown as Record<string, number | null>)[(p as Pollutant).key] ?? null)} />
            : <Skeleton key={i} className="mb-2 h-16" />)}
          <div className="border-t border-line" />
        </div>
      </div>
    </section>
  )
}

const POLL_TIPS: Record<string, string> = {
  pm25: 'Fine particles under 2.5 micrometres: from vehicles, burning and dust. They reach deep into the lungs.',
  pm10: 'Particles under 10 micrometres, mostly dust from roads and construction.',
  no2: 'Nitrogen dioxide, mostly from vehicle exhaust.',
  so2: 'Sulphur dioxide, mostly from coal burning in power plants and industry.',
  co: 'Carbon monoxide, from traffic and burning. Shown in mg/m³.',
  o3: 'Ozone, formed in sunlight from other pollutants; usually highest in the afternoon.',
}

function PollutantRow({ p, i, spark }: { p: Pollutant; i: number; spark: (number | null)[] }) {
  const pct = p.pct_of_limit ?? 0
  const c = pct > 200 ? '#d93636' : pct > 100 ? '#f28c28' : pct > 50 ? '#f2c12e' : '#2e9d4f'
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * .06, duration: .6, ease: [0.16, 1, 0.3, 1] }}
      className="group grid grid-cols-2 items-center gap-x-5 gap-y-3 border-t border-line py-4 transition-colors hover:bg-white/[.02] sm:grid-cols-[1.1fr_1fr_1.4fr_1.3fr]">
      <div>
        <Term tip={POLL_TIPS[p.key] ?? ''}><span className="text-[15px] font-semibold">{p.label}</span></Term>
        <div className="mt-1 text-[12px]"><Trend pct={p.trend_3h_pct} /> <span className="text-faint">vs 3 h ago ({p.prev_3h ?? '—'})</span></div>
      </div>
      <div className="flex items-baseline gap-1.5 justify-self-end sm:justify-self-auto">
        <span className="h-display text-[40px] leading-none"><Counter value={p.value} decimals={p.key === 'co' ? 2 : 0} /></span>
        <span className="text-xs text-faint">{p.unit}</span>
      </div>
      <div title="Last 24 hours (model analysis)"><Sparkline values={spark} colour={c} label={`${p.label} last 24 hours`} height={44} /></div>
      <div>
        <div className="relative h-1 overflow-hidden rounded-full bg-white/[.06]">
          <motion.div className="absolute inset-y-0 left-0 rounded-full" style={{ background: c }} initial={{ width: 0 }} whileInView={{ width: `${Math.min(100, pct / 3)}%` }} viewport={{ once: true }} transition={{ duration: 1.1, delay: .2 + i * .06 }} />
          <div className="absolute inset-y-0 left-[33.3%] w-px bg-ink/60" title="India's limit" />
        </div>
        <div className="mt-1.5 text-[11.5px] text-faint"><span className="num text-dim">{pct}%</span> of the {p.avg} limit ({p.limit})</div>
      </div>
    </motion.div>
  )
}

function WeatherSection({ L }: { L: Live | null }) {
  const w = L?.weather
  const tiles = w ? [
    { icon: Thermometer, label: 'Temperature', v: n(w.temp, 1), u: '°C', sub: `feels like ${n(w.feels_like, 1)} °C` },
    { icon: Droplets, label: 'Relative humidity', v: n(w.rh), u: '%', sub: (w.rh ?? 0) >= 85 ? 'very humid: haze/fog likely' : 'water vapour in the air' },
    { icon: Wind, label: 'Wind speed', v: n(w.wind, 1), u: 'km/h', sub: `gusts ${n(w.gusts, 0)} km/h${(w.wind ?? 9) < 6 ? ' · light: slow dispersion' : ''}` },
    { icon: Navigation, label: 'Wind direction', v: compass(w.wind_dir), u: `${n(w.wind_dir)}°`, sub: 'direction the wind comes from', dir: w.wind_dir },
    { icon: Gauge, label: 'Pressure (sea level)', v: n(w.pressure, 0), u: 'hPa', sub: `surface ${n(w.surface_pressure, 0)} hPa` },
    { icon: CloudRain, label: 'Rainfall', v: n(w.precip, 1), u: 'mm', sub: 'in the current hour' },
    { icon: Cloud, label: 'Cloud cover', v: n(w.cloud), u: '%', sub: w.condition },
    { icon: Eye, label: 'Visibility', v: n(w.visibility_km, 1), u: 'km', sub: (w.visibility_km ?? 10) < 2 ? 'poor: smog or fog' : 'model estimate' },
    { icon: Layers, label: 'Mixing height', v: n(w.mixing_height_m), u: 'm', sub: (w.mixing_height_m ?? 999) < 200 ? 'shallow: pollution trapped' : 'depth air can mix into', tip: true },
  ] : []
  return (
    <section aria-labelledby="wx-h">
      <SectionHead eyebrow="B · Weather intelligence" title={<span id="wx-h">The weather <em className="text-cyan">around it.</em></span>} right={w && <KindBadge kind="model" label="Open-Meteo weather model" />} />
      {!w ? <Skeleton className="h-72" /> : (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[22px] border border-line bg-line sm:grid-cols-3">
          {tiles.map((t, i) => (
            <motion.div key={t.label} initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: i * .05, duration: .6 }}
              className={`group relative bg-night p-6 transition-colors hover:bg-navy sm:p-7 ${i === 8 ? 'col-span-2 sm:col-span-1' : ''}`}>
              <div className="flex items-center gap-2 text-[12.5px] text-dim">
                <t.icon className="size-4 text-cyan" style={t.dir != null ? { transform: `rotate(${t.dir + 180}deg)`, transition: 'transform 1s' } : undefined} />
                {t.tip ? <Term tip="Height of the layer of air near the ground where pollution mixes (boundary layer height). Low values on calm winter nights trap pollution.">{t.label}</Term> : t.label}
              </div>
              <div className="mt-4 flex items-baseline gap-1.5"><span className="h-display text-[46px] leading-none">{t.v}</span><span className="text-sm text-faint">{t.u}</span></div>
              <div className="mt-2 text-[12px] leading-snug text-faint">{t.sub}</div>
            </motion.div>
          ))}
        </div>
      )}
      {w && <Source>Source: {w.source}. Updated {fmtDateTime(w.updated)} IST. Values are model analyses for the location's grid point, not a weather-station reading.</Source>}
    </section>
  )
}

function SeriesSection({ d, error }: { d: LocDetail | null; error: string | null }) {
  const [k, setK] = useState<(typeof SERIES)[number]>(SERIES[0])
  const now = d?.series.findLast(r => r.kind === 'model')?.time
  const data = (d?.series ?? []).map(r => ({ time: r.time, past: r.kind === 'model' ? r[k.key] : null, future: r.kind === 'forecast' || r.time === now ? r[k.key] : null }))
  return (
    <ChartCard title={`${k.label} · past 48 h and next 72 h`} subtitle={<>Solid: model analysis (past). Dashed: CAMS model forecast. {k.unit && `Unit: ${k.unit}.`} {d?.name}</>}
      onExport={d ? () => downloadCSV(d.series as unknown as Record<string, unknown>[], `${d.id}-hourly`) : undefined}
      right={<div className="seg" role="group" aria-label="Pollutant">{SERIES.map(s => <button key={s.key} aria-pressed={k.key === s.key} onClick={() => setK(s)}>{s.label.split(' ')[0]}</button>)}</div>}
      insight={d && <>{d.series_note}</>}>
      {error ? <ErrorState message={error} /> : !d ? <Skeleton className="h-[300px]" /> : (
        <div className="h-[300px]">
          <ResponsiveContainer>
            <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3ee0ff" stopOpacity=".3" /><stop offset="1" stopColor="#3ee0ff" stopOpacity="0" /></linearGradient></defs>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="time" tickFormatter={hourLabel} minTickGap={50} />
              <YAxis width={46} label={{ value: k.unit || 'AQI', angle: -90, position: 'insideLeft', offset: 8 }} />
              <Tooltip content={<ChartTip unit={k.unit ? ` ${k.unit}` : ''} labelFmt={l => fmtDateTime(String(l))} />} />
              {k.key === 'pm25' && <ReferenceLine y={60} stroke="#94a8bc" strokeDasharray="4 4" label={{ value: '24-h limit 60', fill: '#94a8bc', fontSize: 11, position: 'insideTopRight' }} />}
              {k.key === 'pm10' && <ReferenceLine y={100} stroke="#94a8bc" strokeDasharray="4 4" label={{ value: '24-h limit 100', fill: '#94a8bc', fontSize: 11, position: 'insideTopRight' }} />}
              <Area dataKey="past" name="Model analysis" stroke="#3ee0ff" strokeWidth={2} fill="url(#sg)" connectNulls={false} />
              <Line dataKey="future" name="CAMS forecast" stroke="#8b7bff" strokeWidth={2} strokeDasharray="6 4" dot={false} />
              {now && <ReferenceLine x={now} stroke="#eaf2f8" strokeOpacity={.4} label={{ value: 'now', fill: '#94a8bc', fontSize: 11, position: 'insideTopLeft' }} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  )
}

function RelationshipSection({ d }: { d: LocDetail | null }) {
  const [v, setV] = useState<(typeof WX)[number]>(WX[0])
  const rows = useMemo(() => (d?.series ?? []).filter(r => r.pm25 != null && r[v.key] != null), [d, v])
  const r = useMemo(() => rows.length > 10 ? spearman(rows.map(x => x[v.key] as number), rows.map(x => x.pm25 as number)) : null, [rows, v])
  const strength = r == null ? '' : Math.abs(r) >= .6 ? 'strong' : Math.abs(r) >= .3 ? 'moderate' : 'weak'
  return (
    <section aria-labelledby="rel-h">
      <SectionHead eyebrow="C · Pollution–weather relationship" title={<span id="rel-h">How the weather is shaping the air</span>}
        right={<Link to="/analytics" className="btn-ghost text-sm">Four years of data in the Analytics Lab <ArrowRight className="size-4" /></Link>}>
        The same 5-day window as above, PM2.5 against one weather variable. Correlation shows variables moving together, not proof that one causes the other.
      </SectionHead>
      <div className="mb-4 seg" role="group" aria-label="Weather variable">{WX.map(w => <button key={w.key} aria-pressed={v.key === w.key} onClick={() => setV(w)}>{w.label}</button>)}</div>
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <ChartCard title={`PM2.5 and ${v.label.toLowerCase()} over time`} subtitle={`Left axis PM2.5 (µg/m³) · right axis ${v.label} (${v.unit})`}>
          {!d ? <Skeleton className="h-[280px]" /> : (
            <div className="h-[280px]">
              <ResponsiveContainer>
                <ComposedChart data={d.series} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="time" tickFormatter={hourLabel} minTickGap={50} />
                  <YAxis yAxisId="l" width={42} />
                  <YAxis yAxisId="r" orientation="right" width={46} />
                  <Tooltip content={<ChartTip labelFmt={l => fmtDateTime(String(l))} />} />
                  <Area yAxisId="l" dataKey="pm25" name="PM2.5 µg/m³" stroke="#3ee0ff" fill="#3ee0ff" fillOpacity={.12} strokeWidth={2} />
                  <Line yAxisId="r" dataKey={v.key} name={`${v.label} ${v.unit}`} stroke={v.colour} strokeWidth={2} dot={false} type={v.key === 'precip' ? 'step' : 'monotone'} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
        <ChartCard title={`PM2.5 vs ${v.label.toLowerCase()}`} subtitle={`Each dot is one hour (${rows.length} hours). Spearman r = ${r == null ? '—' : r.toFixed(2)}`}
          insight={r != null && <>A {strength} {r < 0 ? 'negative' : 'positive'} association in this window: when {v.label.toLowerCase()} was {r < 0 ? 'higher' : 'higher'}, PM2.5 tended to be {r < 0 ? 'lower' : 'higher'}. Five days is a short sample; see the Analytics Lab for the long-term pattern.</>}>
          {!d ? <Skeleton className="h-[230px]" /> : (
            <div className="h-[230px]">
              <ResponsiveContainer>
                <ScatterChart margin={{ top: 10, right: 10, left: 0, bottom: 14 }}>
                  <CartesianGrid />
                  <XAxis type="number" dataKey={v.key} name={v.label} unit={` ${v.unit}`} label={{ value: `${v.label} (${v.unit})`, position: 'insideBottom', offset: -8 }} />
                  <YAxis type="number" dataKey="pm25" name="PM2.5" width={42} />
                  <ZAxis range={[28, 28]} />
                  <Tooltip content={<ChartTip />} />
                  <Scatter data={rows} name="Hours">
                    {rows.map((x, i) => <Cell key={i} fill={pm25Colour(x.pm25)} fillOpacity={x.kind === 'forecast' ? .35 : .8} />)}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>
      </div>
    </section>
  )
}

function InsightsPanel({ L }: { L: Live | null }) {
  return (
    <Reveal>
      <Panel className="h-full p-6">
        <div className="eyebrow mb-1">AI insight engine</div>
        <h3 className="font-display text-xl font-semibold">What the numbers say</h3>
        <p className="mb-4 mt-1 text-[12.5px] text-faint">Generated from the live readings, the forecast and the ML model. Wording describes associations, not proven causes.</p>
        <div className="space-y-3">
          {!L ? <><Skeleton className="h-20" /><Skeleton className="h-20" /></> : L.insights.map((x, i) => (
            <motion.div key={x.title} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * .06 }}
              className={`rounded-2xl border p-4 ${x.level === 'alert' ? 'border-red-400/30 bg-red-500/[.06]' : x.level === 'watch' ? 'border-amber/30 bg-amber/[.05]' : 'border-teal/25 bg-teal/[.04]'}`}>
              <div className="text-[14.5px] font-semibold">{x.title}</div>
              <p className="mt-1 text-[13.5px] leading-relaxed text-dim">{x.text}</p>
            </motion.div>
          ))}
        </div>
      </Panel>
    </Reveal>
  )
}

function CompareChart({ locs, current, onPick }: { locs?: Loc[]; current: string; onPick: (id: string) => void }) {
  const data = (locs ?? []).map(l => ({ id: l.id, name: l.name, aqi: l.aqi })).sort((a, b) => (b.aqi ?? 0) - (a.aqi ?? 0))
  return (
    <ChartCard title="Compare NCR locations" subtitle="24-h AQI, model estimate. Click a bar to switch location."
      onExport={locs ? () => { window.location.href = '/api/export/locations.csv' } : undefined}
      insight="Locations in the same CAMS model cell show the same value; differences between nearby places are not resolved by a ~40 km model.">
      {!locs ? <Skeleton className="h-[330px]" /> : (
        <div className="h-[330px]">
          <ResponsiveContainer>
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 30, left: 10, bottom: 0 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" domain={[0, 'dataMax + 20']} />
              <YAxis type="category" dataKey="name" width={96} tickLine={false} />
              <Tooltip content={<ChartTip />} />
              <Bar dataKey="aqi" name="AQI" radius={[0, 6, 6, 0]} className="cursor-pointer" onClick={(e: { payload?: { id: string } }) => e.payload && onPick(e.payload.id)}>
                {data.map(x => <Cell key={x.id} fill={colourOf(x.aqi)} fillOpacity={x.id === current ? 1 : .45} stroke={x.id === current ? '#eaf2f8' : 'none'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  )
}
