import { motion } from 'motion/react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChartCard, ChartTip, Counter, ErrorState, PageHeader, Panel, Reveal, SectionHead, Skeleton, Term } from '../components/ui'
import { useApi } from '../lib/api'
import { downloadCSV } from '../lib/csv'
import { fmtDay, MODEL_NAMES } from '../lib/format'
import type { Metrics } from '../lib/types'

const COLOURS: Record<string, string> = { persistence: '#5d7286', same_hour_yesterday: '#94a8bc', ridge: '#fbbf24', random_forest: '#4fe3c1', gradient_boosting: '#8b7bff' }
type Backtest = { days: number; accuracy: number; hit_rate: number | null; false_alarm_ratio: number | null; baseline_always_warn_accuracy: number; baseline_persistence_accuracy: number; confusion: Record<string, number> }

export default function Model() {
  const m = useApi<Metrics>('/api/ml/metrics')
  const bt = useApi<Backtest>('/api/backtest?days=90')
  const [target, setTarget] = useState<'pm25' | 'pm10'>('pm25')
  const [h, setH] = useState('24')
  const M = m.data

  if (m.error) return <div className="mx-auto max-w-7xl px-5 pt-32 sm:px-8"><ErrorState message={m.error} onRetry={m.reload} /></div>
  const H = M?.horizons[target]
  const hs = H ? Object.keys(H) : []
  const models = H ? Object.keys(H[hs[0]].scores) : []
  const best24 = M?.horizons.pm25['24']
  const maeRows = hs.map(x => ({ h: `+${x} h`, ...Object.fromEntries(models.map(k => [k, H![x].scores[k].mae])) }))
  const skillRows = hs.map(x => ({ h: `+${x} h`, skill: Math.round(100 * (1 - H![x].scores[H![x].best].mae / H![x].scores.persistence.mae)) }))
  const covRows = M ? Object.entries(M.horizons.pm25).map(([x, o]) => ({ h: `+${x} h`, coverage: Math.round((o.interval_coverage ?? 0) * 1000) / 10, width: o.interval_width })) : []
  const sel = M?.horizons.pm25[h]
  const imp = (sel?.importance ?? []).map(f => ({ ...f, pct: Math.round(f.importance * 1000) / 10 }))

  return (
    <>
      <PageHeader scene="model" eyebrow="Model performance" title={<>Measured, <span className="text-cyan">not claimed.</span></>}>
        Every number on this page comes from data the models never saw while training. We compare them with simple baselines, so you can see what the machine learning really adds.
      </PageHeader>

      <div className="mx-auto max-w-7xl space-y-10 px-5 pt-16 sm:px-8">
        {/* the verdict, in one sentence, from the test-period scores */}
        <section aria-label="Summary">
          <div className="eyebrow mb-8">01 · The verdict</div>
          {!best24 ? <Skeleton className="h-40" /> : (() => {
            const b = best24.scores[best24.best], p = best24.scores.persistence
            const gain = Math.round(100 * (1 - b.mae / p.mae))
            return (
              <Reveal>
                <p className="h-display max-w-6xl text-[clamp(32px,4.2vw,64px)] leading-[1.08]">
                  A day ahead, the forecast misses PM2.5 by <em className="text-cyan">{b.mae.toFixed(1)} µg/m³</em> on average. That is <em className="text-cyan">{gain}% better</em> than assuming tomorrow will look like today
                  <span className="text-ink/45">, and the real value lands inside our 80% range {Math.round((best24.interval_coverage ?? 0) * 100)}% of the time.</span>
                </p>
              </Reveal>
            )
          })()}
        </section>

        <div className="grid gap-px overflow-hidden rounded-[22px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {[
            { v: best24?.scores[best24.best].mae, d: 1, u: ' µg/m³', l: 'PM2.5 error at 24 h (MAE)', s: best24 ? `vs ${best24.scores.persistence.mae} for "no change"` : '' },
            { v: best24?.scores[best24.best].r2, d: 2, u: '', l: 'R² at 24 h', s: 'share of variation explained' },
            { v: best24?.interval_coverage != null ? best24.interval_coverage * 100 : null, d: 0, u: '%', l: '80% range coverage at 24 h', s: 'target 80%, measured on test data' },
            { v: M?.data.rows, d: 0, u: '', l: 'hourly rows', s: M ? `trained in ${M.train_seconds} s` : '' },
          ].map((x, i) => (
            <div key={i} className="bg-night p-7 transition-colors hover:bg-navy">
              <div className="h-display text-[58px] leading-none">{M ? <><Counter value={x.v ?? null} decimals={x.d} />{x.u && <span className="ml-1 font-sans text-base text-dim">{x.u.trim()}</span>}</> : <Skeleton className="h-12 w-32" />}</div>
              <div className="mt-4 font-medium">{x.l}</div>
              <div className="mt-0.5 text-[12.5px] text-faint">{x.s}</div>
            </div>
          ))}
        </div>

        {M && (
          <Reveal>
            <Panel className="p-6">
              <div className="eyebrow mb-4">Chronological split · no shuffling, no leakage</div>
              <div className="flex h-12 overflow-hidden rounded-xl text-[12px] font-medium">
                <motion.div initial={{ width: 0 }} whileInView={{ width: '72%' }} viewport={{ once: true }} transition={{ duration: 1 }} className="flex items-center justify-center bg-cyan/20 text-cyan">Train · {M.split.train[0]} → {M.split.train[1]}</motion.div>
                <div className="w-[2%] bg-[repeating-linear-gradient(45deg,#5d7286_0,#5d7286_2px,transparent_2px,transparent_6px)]" title={`${M.split.gap_hours}-hour gap`} />
                <motion.div initial={{ width: 0 }} whileInView={{ width: '26%' }} viewport={{ once: true }} transition={{ duration: 1, delay: .3 }} className="flex items-center justify-center bg-[#8b7bff]/20 text-[#ddd6ff]">Test · {M.split.test[0]} → {M.split.test[1]}</motion.div>
              </div>
              <p className="mt-4 text-[13.5px] leading-relaxed text-dim">
                Models learn only from the past and are scored on a later period that includes a full winter. A {M.split.gap_hours}-hour gap keeps targets of the last training rows out of the test period. The prediction range is calibrated on the last year of training data (<Term tip="Split-conformal calibration: we measure how far real values fall outside the quantile models' range on held-out data, then widen the range by that amount.">split-conformal</Term>), never on the test period.
              </p>
            </Panel>
          </Reveal>
        )}

        <SectionHead eyebrow="02 · Leaderboard" title={<>Five models, <em className="text-cyan">one honest test.</em></>}
          right={<div className="seg" role="group" aria-label="Target pollutant">
            <button aria-pressed={target === 'pm25'} onClick={() => setTarget('pm25')}>PM2.5</button>
            <button aria-pressed={target === 'pm10'} onClick={() => setTarget('pm10')}>PM10</button>
          </div>}>
          Two simple baselines and three machine-learning models, all scored on the same unseen test period.
        </SectionHead>

        {!H ? <Skeleton className="h-80" /> : (
          <Reveal>
            <Panel className="overflow-x-auto p-0">
              <table className="w-full min-w-[860px] text-sm">
                <caption className="p-5 pb-0 text-left"><span className="font-display text-[17px] font-semibold">Test-period scores · {target === 'pm25' ? 'PM2.5' : 'PM10'}</span><span className="ml-2 text-[12.5px] text-faint">MAE and RMSE in µg/m³ (lower is better), R² (higher is better). Best per horizon highlighted.</span></caption>
                <thead className="text-[11.5px] uppercase tracking-wider text-faint">
                  <tr className="border-b border-line"><th className="px-5 py-3.5 text-left font-medium">Model</th>{hs.map(x => <th key={x} colSpan={3} className="px-3 py-3.5 text-center font-medium">+{x} h</th>)}</tr>
                  <tr className="border-b border-line text-[10.5px]"><th />{hs.map(x => ['MAE', 'RMSE', 'R²'].map(k => <th key={x + k} className="px-2 py-2 text-right font-medium">{k}</th>))}</tr>
                </thead>
                <tbody>
                  {models.map(k => (
                    <tr key={k} className="border-b border-line/60">
                      <td className="whitespace-nowrap px-5 py-3"><span className="mr-2 inline-block size-2 rounded-full" style={{ background: COLOURS[k] }} />{MODEL_NAMES[k]}</td>
                      {hs.map(x => {
                        const s = H[x].scores[k], b = H[x].best === k
                        return [s.mae, s.rmse, s.r2].map((v, i) => <td key={x + i} className={`num px-2 py-3 text-right ${b ? 'font-semibold text-[#ddd6ff]' : 'text-dim'} ${b && i === 0 ? 'bg-[#8b7bff]/10' : ''}`}>{v}</td>)
                      })}
                    </tr>
                  ))}
                  <tr className="text-[12px] text-faint"><td className="px-5 py-3">Test samples</td>{hs.map(x => <td key={x} colSpan={3} className="num px-3 py-3 text-center">{H[x].n_test.toLocaleString('en-IN')}</td>)}</tr>
                </tbody>
              </table>
            </Panel>
          </Reveal>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <ChartCard title="Error grows with lead time" subtitle={`MAE by horizon · ${target === 'pm25' ? 'PM2.5' : 'PM10'} · µg/m³`} onExport={() => { window.location.href = '/api/export/metrics.csv' }}
            insight="All models get worse further ahead, as expected. The machine-learning models stay clearly below both baselines at every horizon.">
            {!H ? <Skeleton className="h-[280px]" /> : (
              <div className="h-[280px]">
                <ResponsiveContainer>
                  <LineChart data={maeRows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="h" />
                    <YAxis width={42} label={{ value: 'MAE µg/m³', angle: -90, position: 'insideLeft', offset: 10 }} />
                    <Tooltip content={<ChartTip unit=" µg/m³" />} />
                    <Legend formatter={v => MODEL_NAMES[v] ?? v} />
                    {models.map(k => <Line key={k} dataKey={k} name={k} stroke={COLOURS[k]} strokeWidth={k === 'gradient_boosting' ? 3 : 1.8} strokeDasharray={k.includes('persist') || k.includes('same') ? '5 4' : undefined} dot={{ r: 3 }} />)}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
          <ChartCard title="Skill over “no change”" subtitle="How much lower the best model's MAE is than persistence · %"
            insight="Skill above 0% means the model adds value over assuming tomorrow equals today. The 24-hour horizon is hardest to beat, because air at the same hour tomorrow often resembles today's.">
            {!H ? <Skeleton className="h-[280px]" /> : (
              <div className="h-[280px]">
                <ResponsiveContainer>
                  <BarChart data={skillRows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="h" />
                    <YAxis width={40} unit="%" />
                    <Tooltip content={<ChartTip unit="%" />} />
                    <Bar dataKey="skill" name="Skill vs persistence" radius={[8, 8, 0, 0]}>{skillRows.map(r => <Cell key={r.h} fill="#8b7bff" fillOpacity={.4 + r.skill / 100} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
        </div>

        <SectionHead eyebrow="03 · Inside the 80% range" title={<>Actual vs predicted, <em className="text-cyan">on unseen data.</em></>}
          right={<div className="seg" role="group" aria-label="Horizon">{Object.keys(M?.horizons.pm25 ?? {}).map(x => <button key={x} aria-pressed={h === x} onClick={() => setH(x)}>+{x} h</button>)}</div>}>
          The last 45 days of the test period for PM2.5. If the model only copied the present, the violet line would simply lag the cyan one.
        </SectionHead>
        <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
          <ChartCard title={`PM2.5 at +${h} h · actual vs predicted`} subtitle="µg/m³ · every 3rd forecast origin" onExport={sel?.sample ? () => downloadCSV(sel.sample!, `actual-vs-pred-${h}h`) : undefined}>
            {!sel?.sample ? <Skeleton className="h-[300px]" /> : (
              <div className="h-[300px]">
                <ResponsiveContainer>
                  <ComposedChart data={sel.sample} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="t" tickFormatter={t => fmtDay(String(t))} minTickGap={60} />
                    <YAxis width={42} label={{ value: 'PM2.5 µg/m³', angle: -90, position: 'insideLeft', offset: 8 }} />
                    <Tooltip content={<ChartTip unit=" µg/m³" labelFmt={l => fmtDay(String(l))} />} />
                    <Legend />
                    <Line dataKey="actual" name="Actual (CAMS)" stroke="#3ee0ff" strokeWidth={2} dot={false} />
                    <Line dataKey="pred" name="ML prediction" stroke="#8b7bff" strokeWidth={2} dot={false} />
                    <Line dataKey="persist" name="Persistence" stroke="#5d7286" strokeDasharray="4 4" dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
          <ChartCard title="Is the 80% range honest?" subtitle="Share of test values inside the range, per horizon"
            insight={covRows.length ? <>Measured coverage is {Math.min(...covRows.map(c => c.coverage))}–{Math.max(...covRows.map(c => c.coverage))}%, {Math.max(...covRows.map(c => c.coverage)) < 78 ? 'a little below the 80% target: the range is slightly too narrow, so treat it as a minimum spread.' : Math.min(...covRows.map(c => c.coverage)) > 85 ? 'above the 80% target: the range is cautious (wider than needed).' : 'close to the 80% target.'} Average width {covRows[2]?.width} µg/m³ at 24 h.</> : undefined}>
            <div className="h-[300px]">
              <ResponsiveContainer>
                <BarChart data={covRows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="h" />
                  <YAxis width={40} domain={[0, 100]} unit="%" />
                  <Tooltip content={<ChartTip unit="%" />} />
                  <ReferenceLine y={80} stroke="#eaf2f8" strokeDasharray="4 4" label={{ value: 'target 80%', fill: '#94a8bc', fontSize: 11, position: 'insideTopRight' }} />
                  <Bar dataKey="coverage" name="Coverage" fill="#4fe3c1" fillOpacity={.75} radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>

        <ChartCard title={`Feature importance · PM2.5 +${h} h`} subtitle="Permutation importance on test data: how much the error grows when a feature is shuffled (log-scale MAE)"
          onExport={imp.length ? () => downloadCSV(imp, `importance-${h}h`) : undefined}
          insight="Recent PM2.5 dominates short horizons. At longer horizons, the weather forecast to the target hour and the season matter more, which is exactly the weather–pollution coupling this project is about.">
          {!imp.length ? <Skeleton className="h-[420px]" /> : (
            <div className="h-[420px]">
              <ResponsiveContainer>
                <BarChart data={imp} layout="vertical" margin={{ top: 0, right: 30, left: 20, bottom: 0 }}>
                  <CartesianGrid horizontal={false} />
                  <XAxis type="number" />
                  <YAxis type="category" dataKey="feature" width={170} tickLine={false} />
                  <Tooltip content={<ChartTip />} />
                  <Bar dataKey="importance" name="Importance" radius={[0, 6, 6, 0]}>
                    {imp.map(f => <Cell key={f.feature} fill={{ 'Recent pollution': '#8b7bff', 'Weather now': '#3ee0ff', 'Weather forecast to target': '#4fe3c1', 'Time of day / season': '#fbbf24' }[f.group] ?? '#94a8bc'} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-4 text-[12px] text-faint">{[['Recent pollution', '#8b7bff'], ['Weather now', '#3ee0ff'], ['Weather forecast to target', '#4fe3c1'], ['Time of day / season', '#fbbf24']].map(([k, c]) => <span key={k} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: c }} />{k}</span>)}</div>
        </ChartCard>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel className="p-6">
            <div className="eyebrow mb-3">The 8 PM warning rule</div>
            <h3 className="font-display text-xl font-semibold">"Poor air likely tomorrow", back-tested</h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-dim">The evening alert uses a transparent points rule (wind, cold night, humidity, mixing height, today's AQI, CAMS forecast). Replayed on the last 90 days of real data:</p>
            {bt.error ? <p className="mt-4 text-sm text-dim">{bt.error}</p> : !bt.data ? <Skeleton className="mt-4 h-24" /> : (
              <div className="mt-4 grid grid-cols-2 gap-3">
                {[
                  ['Correct days', bt.data.accuracy], ['Poor days warned', bt.data.hit_rate],
                  ['False alarms', bt.data.false_alarm_ratio], ['Baseline: "tomorrow = today"', bt.data.baseline_persistence_accuracy],
                ].map(([k, v]) => (
                  <div key={k as string} className="rounded-2xl bg-white/[.03] p-4"><div className="num text-2xl">{v == null ? '—' : `${Math.round((v as number) * 100)}%`}</div><div className="text-[12px] text-faint">{k}</div></div>
                ))}
              </div>
            )}
            <p className="mt-3 text-[11.5px] text-faint">The back-test uses past observed weather, so live skill may be a little lower.</p>
          </Panel>
          <Panel className="p-6">
            <div className="eyebrow mb-3 flex items-center gap-2"><AlertTriangle className="size-3.5" />Limitations</div>
            <ul className="space-y-3 text-[13.5px] leading-relaxed text-dim">
              {(M?.limitations ?? []).map(t => <li key={t} className="flex gap-2.5"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-amber" />{t}</li>)}
            </ul>
            <div className="mt-5 flex gap-2.5 rounded-2xl border border-teal/25 bg-teal/[.05] p-4 text-[13px] text-dim">
              <CheckCircle2 className="size-4 shrink-0 text-teal" />Upgrade path: add an OpenAQ key and retrain on CPCB station observations (python cli.py train) to learn street-level patterns.
            </div>
            {M && <p className="mt-3 text-[11.5px] text-faint">Trained {M.trained_at.replace('T', ' ')} · {M.data.source}</p>}
          </Panel>
        </div>
      </div>
    </>
  )
}
