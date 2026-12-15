const tz = 'Asia/Kolkata'
export const fmtTime = (iso?: string | null) =>
  iso ? new Date(iso.length <= 16 ? iso + ':00+05:30' : iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: tz }) : '—'
export const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso.length <= 16 ? iso + ':00+05:30' : iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz }) : '—'
export const fmtDay = (iso?: string | null) =>
  iso ? new Date(iso.length <= 16 ? iso + ':00+05:30' : iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }) : '—'
export const hourLabel = (iso: string) => {
  const d = new Date(iso + ':00+05:30')
  return d.toLocaleString('en-IN', { weekday: 'short', hour: '2-digit', hour12: false, timeZone: tz })
}
export const n = (v: number | null | undefined, d = 0) => (v == null || Number.isNaN(v) ? '—' : v.toFixed(d))
export const compass = (deg: number | null | undefined) => {
  if (deg == null) return '—'
  return ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(deg / 22.5) % 16]
}
export const MODEL_NAMES: Record<string, string> = {
  persistence: 'Persistence (baseline)', same_hour_yesterday: 'Same hour yesterday (baseline)',
  ridge: 'Ridge regression', random_forest: 'Random forest', gradient_boosting: 'Gradient boosting',
}
