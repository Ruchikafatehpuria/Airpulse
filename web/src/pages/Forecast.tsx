import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, CloudRain, Droplets, Info, Thermometer, Wind } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar } from 'recharts'
import { ChartCard, ChartTip, Counter, ErrorState, KindBadge, PageHeader, Panel, Reveal, Skeleton, Source, Term } from '../components/ui'
import { colourOf } from '../lib/aqi'
import { useApi } from '../lib/api'
import { compass, fmtDateTime, hourLabel, MODEL_NAMES, n } from '../lib/format'
import type { Metrics, MlForecast } from '../lib/types'

const HORIZONS = [6, 12, 24, 48, 72]

export default function Forecast() {
  const fc = useApi<MlForecast>('/api/ml/forecast', 15 * 60_000)
  const metrics = useApi<Metrics>('/api/ml/metrics')
  const [h, setH] = useState(24)
  const [pol, setPol] = useState<'pm25' | 'pm10'>('pm25')
  const F = fc.data
  const point = F?.points.find(p => p.h === h)
  const rep = metrics.data?.horizons[pol][String(h)]
  const rep25 = metrics.data?.horizons.pm25[String(h)]

  const data = useMemo(() => {
    if (!F) return []
    const rows = new Map<string, Record<string, unknown>>()
    F.history.forEach(r => rows.set(r.time, { time: r.time, observed: r[pol] }))
    const limit = new Date(new Date(F.origin + ':00+05:30').getTime() + h * 3600e3)
    F.cams.filter(r => new Date(r.time + ':00+05:30') <= limit).forEach(r => rows.set(r.time, { ...(rows.get(r.time) ?? { time: r.time }), cams: r[pol] }))
    const last = F.history[F.history.length - 1]
    if (last) rows.set(last.time, { ...rows.get(last.time), ml: last[pol], band: pol === 'pm25' ? [last.pm25, last.pm25] : undefined })
    F.points.filter(p => p.h <= h).forEach(p => rows.set(p.time, {
      ...(rows.get(p.time) ?? { time: p.time }), ml: p[pol], band: pol === 'pm25' && p.pm25_lo != null ? [p.pm25_lo, p.pm25_hi] : undefined,
    }))
    return [...rows.values()].sort((a, b) => String(a.time).localeCompare(String(b.time)))
  }, [F, h, pol])

  const wx = (F?.cams ?? []).map(r => ({ time: r.time, wind: r.wind, rh: r.rh, temp: r.temp, precip: r.precip }))
  const unit = 'µg/m³'
  const cat = point?.aqi != null ? colourOf(point.aqi) : '#5d7286'

  return (
    <>
      <PageHeader scene="forecast" eyebrow="AI-powered forecasting" title={<>The air, <span className="text-cyan">72 hours ahead.</span></>}
        right={F && <div className="text-right text-[12.5px] text-faint">Forecast from {fmtDateTime(F.origin)} IST<br />Model trained {fmtDateTime(F.trained_at.slice(0, 16))}</div>}>
        A machine-learning forecaster trained on four years of hourly pollution and weather data for New Delhi. It predicts PM2.5 and PM10 6 to 72 hours ahead, with an 80% prediction range.
      </PageHeader>

      <div className="mx-auto max-w-7xl space-y-6 px-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="seg" role="group" aria-label="Forecast horizon">
            {HORIZONS.map(x => <button key={x} aria-pressed={h === x} onClick={() => setH(x)}>Next {x} h</button>)}
          </div>
          <div className="seg" role="group" aria-label="Pollutant">
            <button aria-pressed={pol === 'pm25'} onClick={() => setPol('pm25')}>PM2.5</button>
            <button aria-pressed={pol === 'pm10'} onClick={() => setPol('pm10')}>PM10</button>
          </div>
        </div>

        {fc.error ? <ErrorState message={fc.error} onRetry={fc.reload} /> : (
          <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
            <ChartCard title={`${pol === 'pm25' ? 'PM2.5' : 'PM10'} · past 72 h and next ${h} h`} subtitle={`New Delhi model grid cell · ${unit}`}
              onExport={() => { window.location.href = '/api/export/forecast.csv' }}
              insight={<>Solid cyan: past values from the CAMS analysis (a model estimate, not a station). Violet dashed with dots: the AIRPULSE ML forecast at 6, 12, 24, 48 and 72 hours{pol === 'pm25' ? ', with the shaded 80% range' : ''}. Grey dotted: the CAMS model's own forecast, shown for comparison.</>}>
              {!F ? <Skeleton className="h-[380px]" /> : (
                <div className="h-[380px]">
                  <ResponsiveContainer>
                    <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="fo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3ee0ff" stopOpacity=".3" /><stop offset="1" stopColor="#3ee0ff" stopOpacity="0" /></linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="time" tickFormatter={hourLabel} minTickGap={50} />
                      <YAxis width={46} label={{ value: `${pol === 'pm25' ? 'PM2.5' : 'PM10'} ${unit}`, angle: -90, position: 'insideLeft', offset: 8 }} />
                      <Tooltip content={<ChartTip unit={` ${unit}`} labelFmt={l => fmtDateTime(String(l))} />} />
                      <ReferenceArea x1={F.origin} x2={point?.time} fill="#8b7bff" fillOpacity={.04} />
                      <ReferenceLine y={pol === 'pm25' ? 60 : 100} stroke="#94a8bc" strokeDasharray="4 4" label={{ value: `India 24-h limit (${pol === 'pm25' ? 60 : 100})`, fill: '#94a8bc', fontSize: 11, position: 'insideTopRight' }} />
                      {pol === 'pm25' && <Area dataKey="band" name="80% range" stroke="#8b7bff" strokeOpacity={.3} fill="#8b7bff" fillOpacity={.16} connectNulls animationDuration={1200} />}
                      <Area dataKey="observed" name="Past (CAMS analysis)" stroke="#3ee0ff" strokeWidth={2} fill="url(#fo)" animationDuration={1200} />
                      <Line dataKey="cams" name="CAMS forecast" stroke="#94a8bc" strokeWidth={1.5} strokeDasharray="2 4" dot={false} connectNulls />
                      <Line dataKey="ml" name="AIRPULSE ML" stroke="#8b7bff" strokeWidth={2.5} strokeDasharray="7 5" connectNulls dot={{ r: 4.5, fill: '#8b7bff', stroke: '#050a13', strokeWidth: 2 }} animationDuration={1500} />
                      <ReferenceLine x={F.origin} stroke="#eaf2f8" strokeOpacity={.45} label={{ value: 'now', fill: '#94a8bc', fontSize: 11, position: 'insideTopLeft' }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </ChartCard>

            <AnimatePresence mode="wait">
              <motion.div key={`${h}-${pol}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: .3 }}>
                <Panel className="relative h-full overflow-hidden p-6">
                  <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full blur-3xl" style={{ background: `${cat}33` }} />
                  {!point ? <Skeleton className="h-80" /> : (
                    <div className="relative">
                      <div className="flex items-center justify-between"><div className="eyebrow">In {h} hours</div><KindBadge kind="forecast" /></div>
                      <div className="mt-1 text-sm text-dim">{fmtDateTime(point.time)} IST</div>
                      <div className="mt-5 text-[12px] uppercase tracking-widest text-faint"><Term tip="Calculated from the predicted hourly PM2.5 and PM10 with CPCB breakpoints. The official AQI uses 24-hour averages, so treat this as indicative.">Predicted AQI (indicative)</Term></div>
                      <div className="flex items-end gap-3">
                        <div className="h-display text-7xl" style={{ color: cat }}><Counter value={point.aqi} /></div>
                        <div className="pb-2 font-semibold" style={{ color: cat }}>{point.category}</div>
                      </div>
                      <div className="mt-5 grid grid-cols-2 gap-3">
                        <div className="rounded-2xl bg-white/[.03] p-3">
                          <div className="text-[11.5px] text-faint">PM2.5</div>
                          <div className="num text-2xl">{n(point.pm25)}</div>
                          <div className="text-[11px] text-faint">80%: {n(point.pm25_lo)}–{n(point.pm25_hi)} {unit}</div>
                        </div>
                        <div className="rounded-2xl bg-white/[.03] p-3">
                          <div className="text-[11.5px] text-faint">PM10</div>
                          <div className="num text-2xl">{n(point.pm10)}</div>
                          <div className="text-[11px] text-faint">{unit} · point forecast</div>
                        </div>
                      </div>
                      {point.weather && (
                        <div className="mt-4 grid grid-cols-2 gap-2 text-[13px] text-dim">
                          <div className="flex items-center gap-1.5"><Thermometer className="size-4 text-cyan" />{n(point.weather.temp, 1)} °C</div>
                          <div className="flex items-center gap-1.5"><Droplets className="size-4 text-cyan" />{n(point.weather.rh)}% RH</div>
                          <div className="flex items-center gap-1.5"><Wind className="size-4 text-cyan" />{n(point.weather.wind, 1)} km/h {compass(point.weather.wind_dir)}</div>
                          <div className="flex items-center gap-1.5"><CloudRain className="size-4 text-cyan" />{n(point.weather.precip, 1)} mm · {n(point.weather.cloud)}% cloud</div>
                        </div>
                      )}
                      {rep && (
                        <div className="mt-5 rounded-2xl border border-line p-3.5 text-[12.5px] leading-relaxed text-dim">
                          <div className="mb-1 flex items-center gap-1.5 font-semibold text-ink"><Info className="size-3.5 text-cyan" />Confidence at {h} h</div>
                          On unseen test data ({metrics.data?.split.test[0]} → {metrics.data?.split.test[1]}) the {MODEL_NAMES[rep.best].toLowerCase()} model was off by <b className="text-ink">{rep.scores[rep.best].mae} {unit}</b> on average (MAE), R² {rep.scores[rep.best].r2}.
                          {rep25?.interval_coverage != null && <> The 80% range contained the real value <b className="text-ink">{Math.round(rep25.interval_coverage * 100)}%</b> of the time.</>}
                          {' '}CAMS forecast for this hour: {n(point.cams_pm25)} {unit} PM2.5.
                        </div>
                      )}
                    </div>
                  )}
                </Panel>
              </motion.div>
            </AnimatePresence>
          </div>
        )}

        {F && (
          <Reveal>
            <Panel className="overflow-x-auto p-0">
              <table className="w-full min-w-[720px] text-left text-sm">
                <caption className="sr-only">Forecast for each horizon</caption>
                <thead className="text-[11.5px] uppercase tracking-wider text-faint">
                  <tr className="border-b border-line">{['Horizon', 'Time (IST)', 'PM2.5', '80% range', 'PM10', 'AQI (indicative)', 'CAMS PM2.5', 'Wind', 'RH'].map(x => <th key={x} className="px-5 py-3.5 font-medium">{x}</th>)}</tr>
                </thead>
                <tbody>
                  {F.points.map(p => (
                    <tr key={p.h} onClick={() => setH(p.h)} className={`cursor-pointer border-b border-line/60 transition ${p.h === h ? 'bg-[#8b7bff]/[.07]' : 'hover:bg-white/[.02]'}`}>
                      <td className="px-5 py-3 font-semibold">+{p.h} h</td>
                      <td className="px-5 py-3 text-dim">{fmtDateTime(p.time)}</td>
                      <td className="num px-5 py-3">{n(p.pm25)}</td>
                      <td className="num px-5 py-3 text-dim">{n(p.pm25_lo)}–{n(p.pm25_hi)}</td>
                      <td className="num px-5 py-3">{n(p.pm10)}</td>
                      <td className="px-5 py-3"><span className="inline-flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: colourOf(p.aqi) }} /><span className="num">{p.aqi}</span><span className="text-dim">{p.category}</span></span></td>
                      <td className="num px-5 py-3 text-dim">{n(p.cams_pm25)}</td>
                      <td className="num px-5 py-3 text-dim">{n(p.weather?.wind, 1)} km/h</td>
                      <td className="num px-5 py-3 text-dim">{n(p.weather?.rh)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </Reveal>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <ChartCard title="Predicted weather · next 72 h" subtitle="Open-Meteo weather forecast used as model input"
            insight="Lighter wind and rising humidity overnight usually line up with higher PM2.5 in Delhi; the model learns these patterns from four years of data.">
            {!F ? <Skeleton className="h-[260px]" /> : (
              <div className="h-[260px]">
                <ResponsiveContainer>
                  <ComposedChart data={wx} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="time" tickFormatter={hourLabel} minTickGap={50} />
                    <YAxis yAxisId="l" width={36} label={{ value: 'km/h · °C', angle: -90, position: 'insideLeft', offset: 10 }} />
                    <YAxis yAxisId="r" orientation="right" width={36} domain={[0, 100]} label={{ value: '% · mm', angle: 90, position: 'insideRight', offset: 10 }} />
                    <Tooltip content={<ChartTip labelFmt={l => fmtDateTime(String(l))} />} />
                    <Bar yAxisId="r" dataKey="precip" name="Rain mm" fill="#60a5fa" />
                    <Line yAxisId="r" dataKey="rh" name="Humidity %" stroke="#4fe3c1" dot={false} strokeWidth={2} />
                    <Line yAxisId="l" dataKey="wind" name="Wind km/h" stroke="#b9f3ff" dot={false} strokeWidth={2} />
                    <Line yAxisId="l" dataKey="temp" name="Temp °C" stroke="#fbbf24" dot={false} strokeWidth={2} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
          <Panel className="p-6">
            <div className="eyebrow mb-3">How this forecast is made</div>
            <ol className="space-y-3 text-[14px] leading-relaxed text-dim">
              <li><b className="text-ink">1 · Data.</b> {metrics.data ? `${metrics.data.data.rows.toLocaleString('en-IN')} hourly rows, ${metrics.data.data.start.slice(0, 10)} to ${metrics.data.data.end.slice(0, 10)}` : 'Four years of hourly rows'}: CAMS PM2.5/PM10/NO₂/CO and ERA5 weather (temperature, humidity, wind speed and direction, pressure, rain, cloud, mixing height).</li>
              <li><b className="text-ink">2 · Features.</b> Pollution lags and rolling means, weather now, the weather forecast up to the target hour, and time of day / season.</li>
              <li><b className="text-ink">3 · Models.</b> One model per horizon. Ridge, random forest and gradient boosting are compared with two baselines; the best on test data is used.</li>
              <li><b className="text-ink">4 · Honest testing.</b> Chronological split with a 72-hour gap: trained up to {metrics.data?.split.train[1] ?? '…'}, tested on {metrics.data?.split.test[0] ?? '…'} onwards. No shuffling, no leakage.</li>
            </ol>
            <Link to="/model" className="btn-ghost mt-5 text-sm">See full model evaluation <ArrowRight className="size-4" /></Link>
            <Source>Live forecasts use a weather forecast as input, while testing used observed (ERA5) weather, so live errors will be somewhat larger, especially at 48–72 h.</Source>
          </Panel>
        </div>
      </div>
    </>
  )
}
