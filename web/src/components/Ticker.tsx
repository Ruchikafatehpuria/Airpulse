import { Link } from 'react-router-dom'
import type { Loc } from '../lib/types'

/** Endless scrolling strip of the 12 NCR locations and their model AQI. Pauses on hover/focus. */
export default function Ticker({ locs }: { locs: Loc[] }) {
  if (!locs.length) return null
  const row = [...locs].sort((a, b) => (b.aqi ?? 0) - (a.aqi ?? 0))
  const item = (l: Loc, k: string, dup = false) => (
    <Link key={k} tabIndex={dup ? -1 : undefined} to={`/dashboard?loc=${l.id}`} className="group flex shrink-0 items-center gap-2.5 rounded-full border border-line bg-white/[.03] py-1.5 pl-2 pr-4 transition hover:border-cyan/40 hover:bg-cyan/[.06]"
      aria-label={`${l.name}: AQI ${l.aqi ?? 'unavailable'}, ${l.category?.name ?? ''}`}>
      <span className="num grid h-7 min-w-10 place-items-center rounded-full px-2 text-[12.5px] font-semibold text-night" style={{ background: l.category?.colour ?? '#5d7286' }}>{l.aqi ?? '—'}</span>
      <span className="text-[13.5px] text-dim transition group-hover:text-ink">{l.name}</span>
      <span className="text-[11px] text-faint">{l.category?.name}</span>
    </Link>
  )
  return (
    <div className="ticker relative overflow-hidden py-1 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
      <div className="ticker-track flex w-max gap-3">
        {row.map(l => item(l, l.id))}
        <span aria-hidden className="contents">{row.map(l => item(l, l.id + '-2', true))}</span>
      </div>
    </div>
  )
}
