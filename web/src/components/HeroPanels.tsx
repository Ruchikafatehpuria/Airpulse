import { motion } from 'motion/react'
import { CloudFog, CloudRain, CloudSun, Droplets, Leaf, Moon, Sun, Thermometer, Wind } from 'lucide-react'
import { pm25Colour } from '../lib/aqi'
import { compass, fmtTime, n } from '../lib/format'
import type { Live, MlForecast } from '../lib/types'
import AqiRing from './AqiRing'
import { KindBadge, Skeleton } from './ui'

/** Live readings over the hero video, in a glowing HUD panel. Real data only; never invents numbers. */
export function LiveCard({ L, error, fc }: { L: Live | null; error: string | null; fc: MlForecast | null }) {
  const cat = L?.category
  const w = L?.weather
  const rows = L && w ? [
    { icon: Thermometer, cls: 'ico-bob', v: `${n(w.temp, 1)}°C`, l: 'Temperature' },
    { icon: Droplets, cls: 'ico-bob', v: `${n(w.rh)}%`, l: 'Humidity' },
    { icon: Wind, cls: 'ico-sway', v: `${n(w.wind, 1)} km/h`, l: `Wind from ${compass(w.wind_dir)}` },
    { icon: CloudRain, cls: 'ico-bob', v: `${n(w.precip, 1)} mm`, l: 'Rain this hour' },
  ] : []
  const bars = (fc?.points ?? []).filter(p => p.pm25 != null)
  const maxBar = Math.max(1, ...bars.map(p => p.pm25 ?? 0))
  return (
    <div className="hud p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="eyebrow flex items-center gap-2"><span className="size-1.5 animate-pulse rounded-full bg-emerald-300" />Live · {L?.name ?? 'New Delhi'}</div>
        {L && <KindBadge kind={L.kind} />}
      </div>
      {error && !L ? <p className="mt-4 text-sm text-dim">Live readings are unavailable right now. Nothing is shown rather than guessed.</p>
        : !L ? <Skeleton className="mt-4 h-56" /> : (<>
          <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-5">
            <AqiRing value={L.aqi} colour={cat?.colour ?? '#3ee0ff'} size={118} stroke={9} />
            <div className="space-y-1.5">
              {rows.map(r => (
                <div key={r.l} className="flex items-center gap-2.5" title={r.l}>
                  <r.icon className={`size-4 shrink-0 text-cyan ${r.cls}`} aria-hidden />
                  <span className="num text-[17px] text-white">{r.v}</span>
                  <span className="sr-only">{r.l}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Leaf className="size-4 shrink-0" style={{ color: cat?.colour }} aria-hidden />
            <span className="font-display text-[15px] font-semibold" style={{ color: cat?.colour }}>AQI {L.aqi} · {cat?.name}</span>
            <span className="num ml-auto text-[11.5px] text-ink/75">PM2.5 {n(L.pm25)} · PM10 {n(L.pm10)}</span>
          </div>
          {bars.length > 0 && (
            <div className="mt-4 border-t border-white/10 pt-3">
              <div className="mb-5 flex items-center justify-between text-[10.5px] font-medium uppercase tracking-[.14em] text-ink/70"><span>AI forecast · PM2.5</span><span className="normal-case tracking-normal text-faint">µg/m³</span></div>
              <div className="flex h-16 items-end gap-2">
                {bars.map((p, i) => {
                  const c = pm25Colour(p.pm25 ?? 0)
                  return (
                    <div key={p.h} className="relative flex h-full flex-1 items-end" title={`In ${p.h} h: ${p.pm25} µg/m³ (80% range ${p.pm25_lo}–${p.pm25_hi})`}>
                      <motion.div className="w-full rounded-t-md" style={{ background: `linear-gradient(180deg, ${c}, ${c}66)` }}
                        initial={{ height: 0 }} animate={{ height: `${Math.max(8, ((p.pm25 ?? 0) / maxBar) * 100)}%` }}
                        transition={{ delay: 1 + i * .1, duration: .8, ease: [0.16, 1, 0.3, 1] }} />
                      <span className="num absolute inset-x-0 -top-0.5 -translate-y-full text-center text-[10px] text-ink/80">{Math.round(p.pm25 ?? 0)}</span>
                    </div>
                  )
                })}
              </div>
              <div className="mt-1 flex gap-2">{bars.map(p => <span key={p.h} className="num flex-1 text-center text-[10px] text-ink/60">+{p.h}h</span>)}</div>
            </div>
          )}
          <div className="mt-3 text-[10.5px] text-ink/55">Model data (CAMS + Open-Meteo) · updated {fmtTime(L.updated)} IST</div>
        </>)}
    </div>
  )
}

/** "Next 24 h" panel from the Open-Meteo hourly forecast: temperature range, trend and conditions every 6 h. */
export function Next24({ fc }: { fc: MlForecast | null }) {
  if (!fc) return null
  const rows = fc.cams.filter(r => r.time > fc.origin).slice(0, 24)
  const temps = rows.map(r => r.temp).filter((t): t is number => t != null)
  if (rows.length < 12 || temps.length < 2) return null
  const lo = Math.min(...temps), hi = Math.max(...temps)
  const slots = [0, 6, 12, 18].map(k => rows[k]).filter(Boolean)
  const iconFor = (r: MlForecast['cams'][number]) => {
    const hr = +r.time.slice(11, 13)
    if ((r.precip ?? 0) >= 0.2) return CloudRain
    if ((r.rh ?? 0) >= 92 && (r.wind ?? 9) < 5) return CloudFog
    return hr >= 6 && hr < 18 ? Sun : Moon
  }
  const W = 200, H = 30
  const path = temps.map((t, i) => `${i ? 'L' : 'M'}${((i / (temps.length - 1)) * W).toFixed(1)},${(H - 3 - ((t - lo) / (hi - lo || 1)) * (H - 6)).toFixed(1)}`).join(' ')
  return (
    <div className="hud hidden p-4 sm:block">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2"><CloudSun className="ico-bob size-5 text-amber" aria-hidden /><span className="font-display font-semibold">Next 24 h</span></div>
        <span className="num text-[15px] text-white">{Math.round(lo)}°C – {Math.round(hi)}°C</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-2 h-8 w-full overflow-visible" aria-hidden>
        <motion.path d={path} fill="none" stroke="#b9f3ff" strokeWidth="1.6" vectorEffect="non-scaling-stroke" style={{ filter: 'drop-shadow(0 0 4px #3ee0ff)' }}
          initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 1.2, duration: 1.4 }} />
      </svg>
      <div className="mt-2 grid grid-cols-4 text-center">
        {slots.map(r => {
          const I = iconFor(r)
          return (
            <div key={r.time} className="flex flex-col items-center gap-1">
              <I className="ico-bob size-5 text-sky-200" aria-hidden />
              <span className="num text-[12px] text-white">{n(r.temp)}°</span>
              <span className="text-[10px] text-ink/60">{r.time.slice(11, 16)}</span>
            </div>
          )
        })}
      </div>
      <div className="mt-2 text-[10px] text-ink/55">Open-Meteo weather forecast · New Delhi</div>
    </div>
  )
}
