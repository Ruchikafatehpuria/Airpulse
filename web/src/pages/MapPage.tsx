import L from 'leaflet'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Droplets, Layers, Loader2, MapPin, Thermometer, Wind, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChartCard, ChartTip, EmptyState, ErrorState, KindBadge, PageHeader, Panel, Skeleton, Source } from '../components/ui'
import { colourOf } from '../lib/aqi'
import PlaceSearch from '../components/PlaceSearch'
import { getJSON, useApi } from '../lib/api'
import { compass, fmtDateTime, hourLabel, n } from '../lib/format'
import type { Loc, LocDetail } from '../lib/types'

type Station = { id: number; name: string; lat: number; lon: number; provider: string; pm25: number; time: string; note: string }
type Stations = { available: boolean; reason?: string; source?: string; stations: Station[] }

const CENTER: [number, number] = [28.58, 77.24]

function locIcon(l: Loc, selected: boolean) {
  const c = l.category?.colour ?? '#5d7286'
  return L.divIcon({
    className: '',
    iconSize: [44, 44], iconAnchor: [22, 22],
    html: `<div style="position:relative;width:44px;height:44px;display:grid;place-items:center">
      ${selected ? '<span class="pin-pulse" style="position:absolute;inset:11px;width:auto;height:auto"><b></b></span>' : ''}
      <span style="position:absolute;inset:8px;border-radius:999px;background:${c};opacity:.5;animation:pulse-ring 2.6s cubic-bezier(.2,.6,.3,1) infinite"></span>
      <span style="position:relative;display:grid;place-items:center;min-width:30px;height:30px;padding:0 4px;border-radius:999px;background:${c};color:#06111f;font:600 11.5px 'JetBrains Mono Variable',monospace;border:2px solid ${selected ? '#eaf2f8' : '#050a13'};box-shadow:0 0 18px ${c}">${l.aqi ?? '–'}</span>
    </div>`,
  })
}

/** Teardrop pin for a searched / clicked place, with its AQI and a pulse. */
function pinIcon(l: Loc) {
  const c = l.category?.colour ?? '#3ee0ff'
  return L.divIcon({
    className: '', iconSize: [48, 62], iconAnchor: [24, 58],
    html: `<div style="position:relative;width:48px;height:62px">
      <span class="pin-pulse" style="position:absolute;left:14px;bottom:-6px;width:20px;height:12px"><b style="border-color:${c}"></b></span>
      <svg width="48" height="58" viewBox="0 0 48 58" style="position:absolute;top:0;left:0;z-index:1;filter:drop-shadow(0 6px 14px rgba(0,0,0,.6)) drop-shadow(0 0 12px ${c}88)">
        <path d="M24 56C24 56 4 34 4 21a20 20 0 0 1 40 0c0 13-20 35-20 35z" fill="${c}" stroke="#eaf2f8" stroke-width="2.5"/>
      </svg>
      <span style="position:absolute;z-index:2;top:12px;left:0;width:48px;text-align:center;line-height:1;color:#06111f;font:700 13px 'JetBrains Mono Variable',monospace">${l.aqi ?? '–'}</span>
    </div>`,
  })
}

function windIcon(dir: number, speed: number) {
  const len = 14 + Math.min(26, speed * 2.2)
  return L.divIcon({
    className: 'wind-arrow', iconSize: [60, 60], iconAnchor: [30, 30],
    html: `<svg width="60" height="60" viewBox="0 0 60 60" style="transform:rotate(${dir + 180}deg)"><g stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"><line x1="30" y1="${30 + len / 2}" x2="30" y2="${30 - len / 2}"/><polyline points="25,${36 - len / 2} 30,${30 - len / 2} 35,${36 - len / 2}"/></g></svg>`,
  })
}

const stationIcon = (v: number) => L.divIcon({
  className: '', iconSize: [16, 16], iconAnchor: [8, 8],
  html: `<span style="display:block;width:14px;height:14px;border-radius:3px;transform:rotate(45deg);background:${colourOf(v <= 30 ? 40 : v <= 60 ? 80 : v <= 90 ? 150 : v <= 120 ? 250 : v <= 250 ? 350 : 450)};border:2px solid #eaf2f8"></span>`,
})

function FlyTo({ to }: { to: [number, number] | null }) {
  const map = useMap()
  useEffect(() => { if (to) map.flyTo(to, Math.max(map.getZoom(), 11), { duration: 1.2 }) }, [to, map])
  return null
}

function ClickPick({ onPick }: { onPick: (lat: number, lon: number) => void }) {
  useMapEvents({ click: e => onPick(e.latlng.lat, e.latlng.lng) })
  return null
}

export default function MapPage() {
  const locs = useApi<{ locations: Loc[]; note: string }>('/api/locations', 10 * 60_000)
  const stations = useApi<Stations>('/api/stations')
  const [sel, setSel] = useState<Loc | null>(null)
  const [fly, setFly] = useState<[number, number] | null>(null)
  const [layers, setLayers] = useState({ intensity: true, wind: true, stations: true })
  const [busy, setBusy] = useState(false)
  const [pickErr, setPickErr] = useState<string | null>(null)

  const all = locs.data?.locations ?? []
  const detail = useApi<LocDetail>(!sel ? null : sel.id.startsWith('pt-') ? `/api/place?lat=${sel.lat}&lon=${sel.lon}&name=${encodeURIComponent(sel.name)}` : `/api/location/${sel.id}`)

  const pickPoint = async (lat: number, lon: number, name = 'Selected point') => {
    const known = all.find(l => l.name === name)
    if (known) { setSel(known); setFly([known.lat, known.lon]); return }
    // same bounds the server uses; answer outside-NCR clicks here instead of sending a request that must fail
    if (lon < 76.80 || lon > 77.65 || lat < 28.30 || lat > 28.95) { setPickErr('That point is outside Delhi NCR. Click inside the NCR area, or search a locality.'); return }
    setBusy(true); setPickErr(null)
    try {
      const p = await getJSON<Loc>(`/api/point?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&name=${encodeURIComponent(name)}`)
      setSel(p); setFly([lat, lon])
    } catch (e) { setPickErr(e instanceof Error ? e.message : 'Could not load that point.') }
    finally { setBusy(false) }
  }

  const compare = useMemo(() => [...all].sort((a, b) => (b.aqi ?? 0) - (a.aqi ?? 0)).map(l => ({ id: l.id, name: l.name, aqi: l.aqi, pm25: l.pm25 })), [all])

  return (
    <>
      <PageHeader scene="map" compact eyebrow="Geospatial intelligence" title={<>Delhi NCR, <span className="text-cyan">mapped.</span></>}>
        Twelve places across Delhi, Noida, Ghaziabad, Gurugram and Faridabad. Click a marker, search any locality, or click anywhere inside NCR for a model estimate at that point.
      </PageHeader>

      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <PlaceSearch className="min-w-[260px] flex-1 sm:max-w-md" onPick={h => {
            const known = h.tracked && all.find(l => l.id === h.tracked)
            if (known) { setSel(known); setFly([known.lat, known.lon]) } else pickPoint(h.lat, h.lon, h.name)
            if (window.innerWidth < 1024) setTimeout(() => document.getElementById('place-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 400)
          }} />
          <div className="seg" role="group" aria-label="Map layers">
            <span className="flex items-center gap-1 px-2 text-xs text-faint"><Layers className="size-3.5" />Layers</span>
            {([['intensity', 'Intensity'], ['wind', 'Wind'], ['stations', 'Stations']] as const).map(([k, label]) => (
              <button key={k} aria-pressed={layers[k]} onClick={() => setLayers(s => ({ ...s, [k]: !s[k] }))}>{label}</button>
            ))}
          </div>
          {busy && <Loader2 className="size-5 animate-spin text-cyan" />}
        </div>
        {pickErr && <div className="mb-3 rounded-xl border border-amber/30 bg-amber/5 px-4 py-2 text-sm text-amber">{pickErr}</div>}

        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <div className="relative h-[620px] overflow-hidden rounded-[20px] border border-line">
            {locs.error ? <div className="p-6"><ErrorState message={locs.error} onRetry={locs.reload} /></div> : (
              <MapContainer center={CENTER} zoom={10} minZoom={8} maxZoom={15} className="h-full w-full" scrollWheelZoom maxBounds={[[27.8, 76.2], [29.4, 78.3]]}>
                <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" className="tiles-dark"
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
                <FlyTo to={fly} />
                <ClickPick onPick={(lat, lon) => pickPoint(lat, lon)} />
                {layers.intensity && all.map(l => (
                  <Circle key={`i-${l.id}`} center={[l.lat, l.lon]} radius={4500 + (l.pm25 ?? 0) * 40} interactive={false}
                    pathOptions={{ stroke: false, fillColor: l.category?.colour ?? '#5d7286', fillOpacity: .16 }} />
                ))}
                {layers.wind && all.filter(l => l.weather.wind_dir != null).map(l => (
                  <Marker key={`w-${l.id}`} position={[l.lat + .035, l.lon]} icon={windIcon(l.weather.wind_dir!, l.weather.wind ?? 0)} interactive={false} />
                ))}
                {all.map(l => (
                  <Marker key={l.id} position={[l.lat, l.lon]} icon={locIcon(l, sel?.id === l.id)} eventHandlers={{ click: () => { setSel(l); setFly([l.lat, l.lon]) } }} title={`${l.name}: AQI ${l.aqi}`} />
                ))}
                {sel?.id.startsWith('pt-') && <Marker position={[sel.lat, sel.lon]} icon={pinIcon(sel)} zIndexOffset={1000} title={`${sel.name}: AQI ${sel.aqi}`} />}
                {layers.stations && stations.data?.stations.map(s => (
                  <Marker key={`s-${s.id}`} position={[s.lat, s.lon]} icon={stationIcon(s.pm25)}>
                    <Popup><b>{s.name}</b><br />PM2.5 <b>{s.pm25}</b> µg/m³ (observed, hourly)<br /><span style={{ opacity: .7 }}>{s.provider} · {fmtDateTime(s.time)}</span><br /><span style={{ opacity: .7 }}>{s.note}</span></Popup>
                  </Marker>
                ))}
              </MapContainer>
            )}
            {!locs.data && !locs.error && <div className="absolute inset-0 z-[500] grid place-items-center bg-night/60"><Loader2 className="size-8 animate-spin text-cyan" /></div>}
            <div className="pointer-events-none absolute bottom-8 left-3 z-[500] rounded-xl border border-line bg-night/80 p-3 text-[11px] backdrop-blur">
              <div className="mb-1.5 font-semibold text-dim">AQI (CPCB)</div>
              {[['Good', '#2e9d4f'], ['Satisfactory', '#8cc63f'], ['Moderate', '#f2c12e'], ['Poor', '#f28c28'], ['Very Poor', '#d93636'], ['Severe', '#7e1f4f']].map(([k, c]) => (
                <div key={k} className="flex items-center gap-2 text-faint"><span className="size-2.5 rounded-full" style={{ background: c }} />{k}</div>
              ))}
              <div className="mt-2 flex items-center gap-2 text-faint"><span className="size-2.5 rotate-45 rounded-[2px] border border-ink bg-amber" />Station (observed)</div>
            </div>
          </div>

          <aside id="place-panel" aria-live="polite" className="scroll-mt-24">
            <AnimatePresence mode="wait">
              {sel ? <LocPanel key={sel.id} l={sel} d={detail.data} onClose={() => setSel(null)} /> : (
                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Panel className="p-5">
                    <EmptyState title="Pick a place" icon={<MapPin className="size-6" />}>Click a marker or anywhere inside NCR, or search a locality, to see its air and weather here.</EmptyState>
                  </Panel>
                </motion.div>
              )}
            </AnimatePresence>
            <Panel className="mt-4 p-4 text-[12.5px] leading-relaxed text-dim">
              <div className="mb-2 flex flex-wrap gap-2"><KindBadge kind="model" /><KindBadge kind="observed" /></div>
              {locs.data?.note}
              <div className="mt-2">{stations.data?.available ? `Diamonds: latest observed PM2.5 from ${stations.data.source}.` : stations.data?.reason}</div>
            </Panel>
          </aside>
        </div>

        <div className="mt-6">
          <ChartCard title="AQI comparison across NCR" subtitle="24-h AQI, model estimate · click a bar to select" onExport={() => { window.location.href = '/api/export/locations.csv' }}>
            {!locs.data ? <Skeleton className="h-[280px]" /> : (
              <div className="h-[280px]">
                <ResponsiveContainer>
                  <BarChart data={compare} margin={{ top: 10, right: 10, left: 0, bottom: 30 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="name" interval={0} angle={-30} textAnchor="end" height={50} tickLine={false} />
                    <YAxis width={40} label={{ value: 'AQI', angle: -90, position: 'insideLeft', offset: 10 }} />
                    <Tooltip content={<ChartTip />} />
                    <Bar dataKey="aqi" name="AQI (24 h)" radius={[6, 6, 0, 0]} className="cursor-pointer"
                      onClick={(e: { payload?: { id: string } }) => { const l = all.find(x => x.id === e.payload?.id); if (l) { setSel(l); setFly([l.lat, l.lon]) } }}>
                      {compare.map(c => <Cell key={c.id} fill={colourOf(c.aqi)} fillOpacity={sel?.id === c.id ? 1 : .6} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
        </div>
      </div>
    </>
  )
}

function LocPanel({ l, d, onClose }: { l: Loc; d: LocDetail | null; onClose: () => void }) {
  const c = l.category?.colour
  const isPoint = l.id.startsWith('pt-')
  return (
    <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: .3 }}>
      <Panel className="relative overflow-hidden p-5">
        <div className="pointer-events-none absolute -right-16 -top-16 size-52 rounded-full blur-3xl" style={{ background: `${c}40` }} />
        <button onClick={onClose} className="absolute right-3 top-3 rounded-full p-1.5 text-faint hover:bg-white/5 hover:text-ink" aria-label="Close"><X className="size-4" /></button>
        <div className="text-xs text-faint">{l.area}</div>
        <h3 className="font-display text-2xl font-semibold">{l.name}</h3>
        <div className="mt-3 flex items-end gap-3">
          <div className="h-display text-6xl" style={{ color: c }}>{l.aqi ?? '—'}</div>
          <div className="pb-2"><div className="font-semibold" style={{ color: c }}>{l.category?.name}</div><div className="text-[11px] text-faint">24-h AQI · model</div></div>
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-dim">{l.category?.health}</p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {l.pollutants.slice(0, 6).map(p => (
            <div key={p.key} className="rounded-xl bg-white/[.03] p-2.5">
              <div className="text-[11px] text-faint">{p.label}</div>
              <div className="num text-[15px]">{p.value ?? '—'}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] text-dim">
          <div className="flex items-center gap-1"><Thermometer className="size-3.5 text-cyan" />{n(l.weather.temp, 1)} °C</div>
          <div className="flex items-center gap-1"><Droplets className="size-3.5 text-cyan" />{n(l.weather.rh)}%</div>
          <div className="flex items-center gap-1"><Wind className="size-3.5 text-cyan" />{n(l.weather.wind, 1)} {compass(l.weather.wind_dir)}</div>
        </div>
        {!isPoint && (
          <div className="mt-4 h-[120px]">
            {d ? (
              <ResponsiveContainer>
                <AreaChart data={d.series} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                  <XAxis dataKey="time" hide /><YAxis hide />
                  <Tooltip content={<ChartTip unit=" µg/m³" labelFmt={x => hourLabel(String(x))} />} />
                  <Area dataKey="pm25" name="PM2.5" stroke={c} fill={c} fillOpacity={.15} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            ) : <Skeleton className="h-full" />}
            <div className="text-[11px] text-faint">PM2.5, past 48 h → next 72 h (model)</div>
          </div>
        )}
        {l.shares_cell_with?.length > 0 && <p className="mt-3 text-[11.5px] text-faint">Same model cell as {l.shares_cell_with.join(', ')}.</p>}
        <Source>Updated {fmtDateTime(l.updated)} IST · {l.source}</Source>
        <Link to={isPoint ? `/dashboard?lat=${l.lat}&lon=${l.lon}&name=${encodeURIComponent(l.name)}` : `/dashboard?loc=${l.id}`} className="btn-glow mt-4 w-full justify-center !py-2.5 text-sm">Open full dashboard <ArrowRight className="size-4" /></Link>
      </Panel>
    </motion.div>
  )
}
