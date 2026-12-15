import { motion } from 'motion/react'
import { ArrowRight, FlaskConical } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, ErrorBar, Legend, Line, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { ChartCard, ChartTip, Counter, EmptyState, ErrorState, KindBadge, PageHeader, Panel, Reveal, SectionHead, Skeleton } from '../components/ui'
import { pm25Colour, pm25ToAqi, SEASON_COLOURS, SEASON_OF } from '../lib/aqi'
import { useApi } from '../lib/api'
import { downloadCSV } from '../lib/csv'
import { MODEL_NAMES, n } from '../lib/format'
import { spearman } from '../lib/stats'
import type { Analytics as A, Binned, Metrics } from '../lib/types'

const SEASONS = [
  { k: 'all', label: 'All year' }, { k: 'winter', label: 'Winter (Dec–Feb)' }, { k: 'pre-monsoon', label: 'Pre-monsoon (Mar–May)' },
  { k: 'monsoon', label: 'Monsoon (Jun–Sep)' }, { k: 'post-monsoon', label: 'Post-monsoon (Oct–Nov)' },
]
const MODEL_COLOURS: Record<string, string> = { persistence: '#5d7286', same_hour_yesterday: '#94a8bc', ridge: '#fbbf24', random_forest: '#4fe3c1', gradient_boosting: '#8b7bff' }

export default function Analytics() {
  const [season, setSeason] = useState('all')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const qs = new URLSearchParams({ season, ...(start && { start }), ...(end && { end }) }).toString()
  const an = useApi<A>(`/api/analytics?${qs}`)
  const metrics = useApi<Metrics>('/api/ml/metrics')
  const D = an.data

  return (
    <>
      <PageHeader scene="analytics" eyebrow="Weather–pollution analytics lab" title={<>What four years of data <span className="text-cyan">actually show.</span></>}
        right={<div className="flex items-center gap-2"><FlaskConical className="size-5 text-cyan" /><KindBadge kind="model" label="CAMS + ERA5 reanalysis" /></div>}>
        Every chart below is computed from hourly data for the New Delhi grid cell. Filter by season or date range. Correlations describe how variables move together; they do not prove cause on their own.
      </PageHeader>

      <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-8">
        <Panel className="stick-under-nav z-30 sm:sticky mb-6 flex flex-wrap items-center gap-3 !bg-night/85 p-3 backdrop-blur-xl">
          <div className="seg max-w-full !flex-nowrap overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Season">{SEASONS.map(s => <button key={s.k} aria-pressed={season === s.k} onClick={() => setSeason(s.k)}>{s.label}</button>)}</div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-dim">
            <label htmlFor="from">From</label><input id="from" type="date" value={start} min="2022-08-05" max={end || undefined} onChange={e => setStart(e.target.value)} className="field !w-auto !py-1.5" />
            <label htmlFor="to">to</label><input id="to" type="date" value={end} min={start || '2022-08-05'} onChange={e => setEnd(e.target.value)} className="field !w-auto !py-1.5" />
            {(start || end) && <button className="chip hover:text-ink" onClick={() => { setStart(''); setEnd('') }}>Clear</button>}
          </div>
          {D && !D.empty && <span className="ml-auto text-[12px] text-faint num">{D.rows.toLocaleString('en-IN')} hours · {D.start} → {D.end}</span>}
        </Panel>

        {an.error ? <ErrorState message={an.error} onRetry={an.reload} /> : D?.empty ? (
          <EmptyState title="Not enough data in this filter">Pick a wider date range or a different season.</EmptyState>
        ) : !D ? <div className="grid gap-5 md:grid-cols-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-80" />)}</div> : (
          <motion.div key={qs} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-24">
            <Findings D={D} />
            <div>
              <SectionHead eyebrow="02 · The weather link" title={<>Which weather moves <em className="text-cyan">with the smoke.</em></>} />
              <div className="grid gap-5 md:grid-cols-2">
                <CorrMatrix D={D} />
                <Trends D={D} />
                <ScatterBin D={D} x="rh" label="Relative humidity" unit="%" bins={D.rh_bins} />
                <ScatterBin D={D} x="wind" label="Wind speed" unit="km/h" bins={D.wind_bins} />
              </div>
            </div>
            <div>
              <SectionHead eyebrow="03 · Lid, rain and pressure" title={<>The conditions that <em className="text-cyan">trap or wash it out.</em></>} />
              <div className="grid gap-5 md:grid-cols-2">
                <AqiTemp D={D} />
                <Rain D={D} />
                <Binned title="PM2.5 by mixing height" sub="Median and middle 50% of hours · µg/m³ · metres" bins={D.blh_bins} xlabel="Mixing height (m)"
                  text={b => `Median PM2.5 is ${n(b[0]?.median)} µg/m³ when the mixing layer is under 100 m, against ${n(b[b.length - 1]?.median)} µg/m³ above 1,500 m: a shallow layer leaves less air to dilute the same emissions.`} />
                <Binned title="PM2.5 by surface pressure" sub="Median and middle 50% of hours · hPa" bins={D.pressure_bins} xlabel="Surface pressure (hPa)"
                  text={b => { const t = [...b].filter(x => x.median != null).sort((p, q) => (q.median ?? 0) - (p.median ?? 0))[0]; return `Highest median PM2.5 (${n(t?.median)} µg/m³) at ${t?.bin} hPa. High pressure in Delhi comes with settled, cool winter weather, so pressure overlaps strongly with season.` }} />
              </div>
            </div>
            <div>
              <SectionHead eyebrow="04 · Daily rhythm" title={<>Night traps it, <em className="text-cyan">afternoon lifts it.</em></>} />
              <div className="grid gap-5 md:grid-cols-2">
                <Diurnal D={D} />
                <Weekday D={D} />
              </div>
            </div>
            <div>
              <SectionHead eyebrow="05 · From patterns to forecasts" title={<>What the models <em className="text-cyan">learned from it.</em></>} />
              <div className="grid gap-5 md:grid-cols-2">
                <ModelCompare m={metrics.data} />
                <Importance m={metrics.data} />
              </div>
            </div>
          </motion.div>
        )}
        <p className="mt-6 text-[12px] leading-relaxed text-faint">Source: {D?.source}. Kind: {D?.kind}. Correlation method: {D?.corr_method}.</p>
      </div>
    </>
  )
}

/** Three headline findings, recomputed for whatever season / date range is selected. */
function Findings({ D }: { D: A }) {
  const pm = D.vars.findIndex(v => v.key === 'pm25')
  const top = ['temp', 'rh', 'wind', 'pressure', 'precip', 'cloud', 'blh']
    .map(k => ({ k, r: D.corr[pm][D.vars.findIndex(v => v.key === k)] ?? 0 }))
    .sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0]
  const lbl = D.vars.find(v => v.key === top.k)?.label ?? top.k
  const b = D.blh_bins.filter(x => x.median != null)
  const ratio = b.length > 1 ? (b[0].median as number) / (b[b.length - 1].median as number) : null
  const peak = [...D.diurnal].sort((x, y) => y.pm25 - x.pm25)[0]
  const low = [...D.diurnal].sort((x, y) => x.pm25 - y.pm25)[0]
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`
  const items = [
    { big: <><span className="text-[.5em] align-top">r =</span> {top.r.toFixed(2)}</>, t: `${lbl} is the weather variable most closely linked with PM2.5`, s: top.r < 0 ? 'as it rises, PM2.5 tends to fall' : 'as it rises, PM2.5 tends to rise' },
    { big: ratio != null ? <><Counter value={ratio} decimals={1} />×</> : '—', t: 'more PM2.5 under a mixing layer below 100 m than above 1,500 m', s: b.length > 1 ? `median ${n(b[0].median)} vs ${n(b[b.length - 1].median)} µg/m³` : '' },
    { big: hh(peak.hour), t: `is the dirtiest hour on average; ${hh(low.hour)} is the cleanest`, s: `median ${Math.round(peak.pm25)} vs ${Math.round(low.pm25)} µg/m³` },
  ]
  return (
    <section aria-labelledby="find-h">
      <SectionHead eyebrow="01 · Key findings" title={<span id="find-h">Three things the data <em className="text-cyan">keeps saying.</em></span>}>
        Recomputed for the filter above: {D.rows.toLocaleString('en-IN')} hours, {D.start} to {D.end}. Associations, not proof of cause.
      </SectionHead>
      <div className="grid gap-px overflow-hidden rounded-[22px] border border-line bg-line md:grid-cols-3">
        {items.map((x, i) => (
          <Reveal key={i} delay={i * .08} className="h-full">
            <div className="h-full bg-night p-8 transition-colors hover:bg-navy">
              <div className="num text-[11.5px] text-cyan">0{i + 1}</div>
              <div className="h-display mt-5 text-[clamp(56px,5.4vw,84px)] leading-none">{x.big}</div>
              <p className="mt-5 text-[15.5px] leading-relaxed text-ink/90">{x.t}</p>
              <p className="mt-1.5 text-[12.5px] text-faint">{x.s}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  )
}

function CorrMatrix({ D }: { D: A }) {
  const [hover, setHover] = useState<[number, number] | null>(null)
  const col = (r: number | null) => {
    if (r == null) return 'transparent'
    const a = Math.min(1, Math.abs(r))
    return r >= 0 ? `rgba(249,115,22,${a * .9})` : `rgba(62,224,255,${a * .85})`
  }
  const pm = D.vars.findIndex(v => v.key === 'pm25')
  const weather = ['temp', 'rh', 'wind', 'pressure', 'precip', 'cloud', 'blh']
  const strongest = weather.map(k => ({ k, i: D.vars.findIndex(v => v.key === k) })).map(x => ({ ...x, r: D.corr[pm][x.i] ?? 0 })).sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
  const lbl = (k: string) => D.vars.find(v => v.key === k)?.label
  return (
    <ChartCard className="md:col-span-2" title="Correlation matrix" subtitle="Spearman rank correlation, hourly values. Orange = move together, cyan = move opposite."
      onExport={() => downloadCSV(D.vars.map((v, i) => ({ variable: v.label, ...Object.fromEntries(D.vars.map((w, j) => [w.label, D.corr[i][j]])) })), `correlation-${D.season}`)}
      insight={<>Among weather variables, PM2.5 is most closely linked with <b className="text-ink">{lbl(strongest[0].k)}</b> (r = {strongest[0].r.toFixed(2)}), then <b className="text-ink">{lbl(strongest[1].k)}</b> ({strongest[1].r.toFixed(2)}) and <b className="text-ink">{lbl(strongest[2].k)}</b> ({strongest[2].r.toFixed(2)}). Many weather variables are linked with each other and with season, so a single correlation can't isolate one cause.</>}>
      <div className="overflow-x-auto">
        <div className="inline-grid min-w-[640px] gap-[3px]" style={{ gridTemplateColumns: `110px repeat(${D.vars.length}, minmax(38px, 1fr))` }} onMouseLeave={() => setHover(null)}>
          <div />
          {D.vars.map((v, j) => <div key={v.key} className={`pb-1 text-center text-[10.5px] ${hover?.[1] === j ? 'text-ink' : 'text-faint'}`} style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', height: 84 }}>{v.label}</div>)}
          {D.vars.map((v, i) => (<Fragment key={v.key}>
            <div className={`flex items-center pr-2 text-[11.5px] ${hover?.[0] === i ? 'text-ink' : 'text-dim'}`}>{v.label}</div>
            {D.corr[i].map((r, j) => (
              <motion.div key={`${i}-${j}`} initial={{ opacity: 0, scale: .6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: (i + j) * .012 }}
                onMouseEnter={() => setHover([i, j])} title={`${v.label} vs ${D.vars[j].label}: r = ${r}`}
                className={`grid aspect-square place-items-center rounded-md text-[10.5px] num ${hover && (hover[0] === i || hover[1] === j) ? 'ring-1 ring-white/30' : ''}`}
                style={{ background: col(r), color: Math.abs(r ?? 0) > .45 ? '#04121a' : '#94a8bc' }}>
                {r == null ? '' : r.toFixed(1).replace('0.', '.').replace('-0', '-')}
              </motion.div>
            ))}
          </Fragment>))}
        </div>
      </div>
      {hover && <div className="mt-3 text-sm text-dim">{D.vars[hover[0]].label} × {D.vars[hover[1]].label}: <b className="num text-ink">r = {D.corr[hover[0]][hover[1]]}</b></div>}
    </ChartCard>
  )
}

function Trends({ D }: { D: A }) {
  const peak = [...D.monthly].sort((a, b) => b.pm25 - a.pm25)[0]
  const low = [...D.monthly].sort((a, b) => a.pm25 - b.pm25)[0]
  return (
    <ChartCard className="md:col-span-2" title="Pollution and weather trends" subtitle="Monthly mean PM2.5 (µg/m³, bars) with mean wind (km/h) and temperature (°C)"
      onExport={() => downloadCSV(D.monthly, `monthly-${D.season}`)}
      insight={peak && low && <>The dirtiest month in this selection was <b className="text-ink">{peak.month}</b> ({n(peak.pm25)} µg/m³) and the cleanest <b className="text-ink">{low.month}</b> ({n(low.pm25)} µg/m³). PM2.5 rises each winter as temperatures and wind speeds fall; the monsoon months are the cleanest.</>}>
      <div className="h-[320px]">
        <ResponsiveContainer>
          <ComposedChart data={D.monthly} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" minTickGap={20} />
            <YAxis yAxisId="l" width={44} label={{ value: 'PM2.5 µg/m³', angle: -90, position: 'insideLeft', offset: 8 }} />
            <YAxis yAxisId="r" orientation="right" width={40} label={{ value: 'km/h · °C', angle: 90, position: 'insideRight', offset: 8 }} />
            <Tooltip content={<ChartTip />} />
            <Legend />
            <Bar yAxisId="l" dataKey="pm25" name="PM2.5 µg/m³" radius={[4, 4, 0, 0]}>{D.monthly.map(m => <Cell key={m.month} fill={pm25Colour(m.pm25)} fillOpacity={.8} />)}</Bar>
            <Line yAxisId="r" dataKey="temp" name="Temperature °C" stroke="#fbbf24" dot={false} strokeWidth={2} />
            <Line yAxisId="r" dataKey="wind" name="Wind km/h" stroke="#b9f3ff" dot={false} strokeWidth={2} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  )
}

function SeasonLegend() {
  return <div className="mt-2 flex flex-wrap gap-3 text-[11.5px] text-faint">{Object.entries(SEASON_COLOURS).map(([k, c]) => <span key={k} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: c }} />{k}</span>)}<span>· each dot = one day</span></div>
}

function ScatterBin({ D, x, label, unit, bins }: { D: A; x: 'rh' | 'wind'; label: string; unit: string; bins: Binned[] }) {
  const r = useMemo(() => spearman(D.scatter.map(d => d[x]), D.scatter.map(d => d.pm25)), [D, x])
  const valid = bins.filter(b => b.median != null && b.n >= 30)
  return (
    <ChartCard title={`PM2.5 vs ${label.toLowerCase()}`} subtitle={`Daily means · ${D.scatter.length} sampled days · Spearman r = ${r.toFixed(2)}`}
      onExport={() => downloadCSV(D.scatter.map(d => ({ date: d.date, pm25: d.pm25, [x]: d[x] })), `pm25-vs-${x}-${D.season}`)}
      insight={x === 'wind'
        ? <>Median hourly PM2.5 is {n(valid[0]?.median)} µg/m³ at {valid[0]?.bin} km/h against {n(valid[valid.length - 1]?.median)} µg/m³ at {valid[valid.length - 1]?.bin} km/h{r < -0.2 ? '. Calmer days carry more PM2.5: wind dilutes and carries pollution away, though calm days also cluster in winter.' : '. In this selection the link between wind and PM2.5 is weak.'}</>
        : r > 0.2
          ? <>More humid days tend to be dirtier here (r = {r.toFixed(2)}). In Delhi winters high humidity comes with fog and haze, when particles can absorb water and grow; season is part of this link.</>
          : r < -0.2
            ? <>In this selection, more humid days are cleaner (r = {r.toFixed(2)}): humid air here mostly means monsoon rain, which removes particles.</>
            : <>Humidity and PM2.5 are only weakly linked in this selection (r = {r.toFixed(2)}).</>}>
      <div className="h-[260px]">
        <ResponsiveContainer>
          <ScatterChart margin={{ top: 10, right: 10, left: 0, bottom: 14 }}>
            <CartesianGrid />
            <XAxis type="number" dataKey={x} name={label} unit={` ${unit}`} domain={['auto', 'auto']} label={{ value: `${label} (${unit})`, position: 'insideBottom', offset: -8 }} />
            <YAxis type="number" dataKey="pm25" name="PM2.5" width={42} label={{ value: 'PM2.5 µg/m³', angle: -90, position: 'insideLeft', offset: 8 }} />
            <ZAxis range={[22, 22]} />
            <Tooltip content={<ChartTip />} />
            <Scatter data={D.scatter} name="Day">{D.scatter.map((d, i) => <Cell key={i} fill={SEASON_COLOURS[SEASON_OF(d.month)]} fillOpacity={.55} />)}</Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <SeasonLegend />
    </ChartCard>
  )
}

function AqiTemp({ D }: { D: A }) {
  const pts = useMemo(() => D.scatter.map(d => ({ ...d, aqi: pm25ToAqi(d.pm25) })), [D])
  const r = useMemo(() => spearman(pts.map(p => p.temp), pts.map(p => p.aqi)), [pts])
  return (
    <ChartCard title="AQI vs temperature" subtitle={`Daily mean temperature vs AQI (PM2.5 sub-index) · Spearman r = ${r.toFixed(2)}`}
      onExport={() => downloadCSV(pts.map(p => ({ date: p.date, temp_c: p.temp, aqi_pm25: p.aqi })), `aqi-vs-temp-${D.season}`)}
      insight={<>Colder days have higher AQI (r = {r.toFixed(2)}). Cold nights strengthen the surface inversion that traps pollution, and winter also brings stubble and heating emissions, so temperature partly stands in for season.</>}>
      <div className="h-[260px]">
        <ResponsiveContainer>
          <ScatterChart margin={{ top: 10, right: 10, left: 0, bottom: 14 }}>
            <CartesianGrid />
            <XAxis type="number" dataKey="temp" name="Temperature" unit=" °C" domain={['auto', 'auto']} label={{ value: 'Temperature (°C)', position: 'insideBottom', offset: -8 }} />
            <YAxis type="number" dataKey="aqi" name="AQI" width={42} label={{ value: 'AQI', angle: -90, position: 'insideLeft', offset: 10 }} />
            <ZAxis range={[22, 22]} />
            <Tooltip content={<ChartTip />} />
            <ReferenceLine y={200} stroke="#f28c28" strokeDasharray="4 4" label={{ value: 'Poor starts (201)', fill: '#f28c28', fontSize: 11, position: 'insideTopRight' }} />
            <Scatter data={pts} name="Day">{pts.map((d, i) => <Cell key={i} fill={SEASON_COLOURS[SEASON_OF(d.month)]} fillOpacity={.55} />)}</Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <SeasonLegend />
    </ChartCard>
  )
}

function Rain({ D }: { D: A }) {
  const data = D.rain.map(r => ({ ...r, group: r.group.replace(' (0 mm)', '') }))
  const heavy = D.rain.find(r => r.group.startsWith('Rain'))
  const dry = D.rain.find(r => r.group.startsWith('Dry'))
  return (
    <ChartCard title="Rainfall and particulate removal" subtitle="Mean PM2.5 on the day and on the next day, grouped by that day's rain · µg/m³"
      onExport={() => downloadCSV(D.rain, `rain-${D.season}`)}
      insight={heavy && dry ? <>After a day with ≥ 5 mm of rain ({heavy.days} days), PM2.5 the next day was typically <b className="text-ink">{heavy.change_pct > 0 ? '+' : ''}{heavy.change_pct}%</b> versus the same day, compared with {dry.change_pct > 0 ? '+' : ''}{dry.change_pct}% after dry days. {heavy.change_pct < dry.change_pct - 5 ? 'This is consistent with rain washing particles out of the air (wet deposition).' : 'In this selection there is no clear wash-out effect.'}{heavy.days < 15 ? ' Few rainy days: treat with care.' : ''}</> : 'Not enough rainy days in this selection.'}>
      <div className="h-[260px]">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="group" tickLine={false} />
            <YAxis width={42} label={{ value: 'PM2.5 µg/m³', angle: -90, position: 'insideLeft', offset: 8 }} />
            <Tooltip content={<ChartTip unit=" µg/m³" />} />
            <Legend />
            <Bar dataKey="pm25_same_day" name="Same day" fill="#b9f3ff" fillOpacity={.55} radius={[6, 6, 0, 0]} />
            <Bar dataKey="pm25_next_day" name="Next day" fill="#3ee0ff" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  )
}

function Binned({ title, sub, bins, xlabel, text }: { title: string; sub: string; bins: Binned[]; xlabel: string; text: (b: Binned[]) => string }) {
  const data = bins.filter(b => b.median != null && b.n >= 30).map(b => ({ ...b, err: [b.median! - b.p25!, b.p75! - b.median!] }))
  return (
    <ChartCard title={title} subtitle={sub} onExport={() => downloadCSV(bins as unknown as Record<string, unknown>[], title.toLowerCase().replace(/\W+/g, '-'))} insight={data.length ? text(data) : 'Not enough data.'}>
      <div className="h-[240px]">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 14 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="bin" tickLine={false} label={{ value: xlabel, position: 'insideBottom', offset: -8 }} />
            <YAxis width={42} label={{ value: 'PM2.5 µg/m³', angle: -90, position: 'insideLeft', offset: 8 }} />
            <Tooltip content={<ChartTip unit=" µg/m³" />} />
            <Bar dataKey="median" name="Median PM2.5" radius={[6, 6, 0, 0]}>
              {data.map(b => <Cell key={b.bin} fill={pm25Colour(b.median)} fillOpacity={.85} />)}
              <ErrorBar dataKey="err" width={5} stroke="#eaf2f8" strokeOpacity={.55} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  )
}

function Diurnal({ D }: { D: A }) {
  const peak = [...D.diurnal].sort((a, b) => b.pm25 - a.pm25)[0]
  const low = [...D.diurnal].sort((a, b) => a.pm25 - b.pm25)[0]
  return (
    <ChartCard title="Hourly pattern" subtitle="Median by hour of day (IST): PM2.5 (µg/m³) and mixing height (m)"
      onExport={() => downloadCSV(D.diurnal, `diurnal-${D.season}`)}
      insight={<>PM2.5 peaks around <b className="text-ink">{String(peak.hour).padStart(2, '0')}:00</b> ({n(peak.pm25)} µg/m³) and is lowest around <b className="text-ink">{String(low.hour).padStart(2, '0')}:00</b> ({n(low.pm25)}). The curve mirrors the mixing height: when the sun deepens the mixed layer in the afternoon, the same pollution is spread through more air.</>}>
      <div className="h-[260px]">
        <ResponsiveContainer>
          <ComposedChart data={D.diurnal} margin={{ top: 10, right: 0, left: 0, bottom: 14 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="hour" interval={2} tickFormatter={h => `${String(h).padStart(2, '0')}`} label={{ value: 'Hour of day (IST)', position: 'insideBottom', offset: -8 }} />
            <YAxis yAxisId="l" width={42} label={{ value: 'PM2.5', angle: -90, position: 'insideLeft', offset: 10 }} />
            <YAxis yAxisId="r" orientation="right" width={44} label={{ value: 'Mixing m', angle: 90, position: 'insideRight', offset: 8 }} />
            <Tooltip content={<ChartTip labelFmt={l => `${String(l).padStart(2, '0')}:00`} />} />
            <Legend verticalAlign="top" />
            <Bar yAxisId="r" dataKey="blh" name="Mixing height m" fill="#c3b9ff" fillOpacity={.25} radius={[3, 3, 0, 0]} />
            <Line yAxisId="l" dataKey="pm25" name="PM2.5 µg/m³" stroke="#3ee0ff" strokeWidth={2.5} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  )
}

function Weekday({ D }: { D: A }) {
  const mx = Math.max(...D.weekday.map(d => d.pm25)), mn = Math.min(...D.weekday.map(d => d.pm25))
  return (
    <ChartCard title="Day-of-week pattern" subtitle="Mean PM2.5 by weekday · µg/m³" onExport={() => downloadCSV(D.weekday, `weekday-${D.season}`)}
      insight={<>Weekdays differ by about {n(mx - mn)} µg/m³ ({n(100 * (mx - mn) / mn)}%): much smaller than the effect of weather or season. A regional model like CAMS also smooths traffic patterns, so local weekday effects can be larger at street level.</>}>
      <div className="h-[260px]">
        <ResponsiveContainer>
          <BarChart data={D.weekday} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="day" tickLine={false} />
            <YAxis width={42} domain={[Math.floor(mn * .9), 'auto']} label={{ value: 'PM2.5 µg/m³', angle: -90, position: 'insideLeft', offset: 8 }} />
            <Tooltip content={<ChartTip unit=" µg/m³" />} />
            <Bar dataKey="pm25" name="Mean PM2.5" fill="#4fe3c1" fillOpacity={.75} radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  )
}

function ModelCompare({ m }: { m: Metrics | null }) {
  const names = ['persistence', 'same_hour_yesterday', 'ridge', 'random_forest', 'gradient_boosting']
  const data = m ? Object.entries(m.horizons.pm25).map(([h, o]) => ({ h: `+${h} h`, ...Object.fromEntries(names.map(k => [k, o.scores[k]?.mae])) })) : []
  return (
    <ChartCard title="Model performance comparison" subtitle="PM2.5 mean absolute error on the test period (lower is better) · µg/m³"
      onExport={m ? () => { window.location.href = '/api/export/metrics.csv' } : undefined}
      right={<Link to="/model" className="chip hover:text-ink">Details <ArrowRight className="size-3" /></Link>}
      insight="Machine-learning models beat both baselines at every horizon. The gap is largest at 6–12 hours, where recent pollution plus the weather forecast carry the most information.">
      {!m ? <Skeleton className="h-[260px]" /> : (
        <div className="h-[260px]">
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="h" tickLine={false} />
              <YAxis width={40} label={{ value: 'MAE µg/m³', angle: -90, position: 'insideLeft', offset: 10 }} />
              <Tooltip content={<ChartTip unit=" µg/m³" />} />
              <Legend formatter={v => MODEL_NAMES[v] ?? v} />
              {names.map(k => <Bar key={k} dataKey={k} name={k} fill={MODEL_COLOURS[k]} radius={[3, 3, 0, 0]} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  )
}

function Importance({ m }: { m: Metrics | null }) {
  const g = m?.horizons.pm25['24'].importance_groups
  const data = g ? Object.entries(g).map(([k, v]) => ({ group: k, share: Math.round(v * 1000) / 10 })) : []
  return (
    <ChartCard title="Feature importance (24 h model)" subtitle="Share of permutation importance by feature group · %"
      right={<Link to="/model" className="chip hover:text-ink">All features <ArrowRight className="size-3" /></Link>}
      insight={data.length ? <>Recent pollution carries {data.find(d => d.group === 'Recent pollution')?.share}% of the 24-hour model's skill, and the weather forecast to the target hour {data.find(d => d.group.startsWith('Weather forecast'))?.share}%. Weather is what lets the model beat "tomorrow = today".</> : undefined}>
      {!m ? <Skeleton className="h-[260px]" /> : (
        <div className="h-[260px]">
          <ResponsiveContainer>
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 30, left: 10, bottom: 14 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" unit="%" label={{ value: 'Share of importance (%)', position: 'insideBottom', offset: -8 }} />
              <YAxis type="category" dataKey="group" width={150} tickLine={false} />
              <Tooltip content={<ChartTip unit="%" />} />
              <Bar dataKey="share" name="Share" radius={[0, 6, 6, 0]}>{data.map((d, i) => <Cell key={d.group} fill={['#8b7bff', '#3ee0ff', '#4fe3c1', '#fbbf24', '#94a8bc'][i]} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  )
}
