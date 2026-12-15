import { AnimatePresence, motion } from 'motion/react'
import { CornerDownLeft, Loader2, MapPin, Search, Star, X } from 'lucide-react'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { getJSON } from '../lib/api'

export type Hit = { name: string; admin?: string | null; lat: number; lon: number; tracked?: string }

/**
 * Search any place in Delhi NCR.
 * Typing shows quick suggestions (the 12 tracked places + place names). Pressing Enter, or the
 * "Search" row, runs the full OpenStreetMap search and opens the best match straight away.
 */
export default function PlaceSearch({ onPick, className = '', placeholder = 'Search any place in Delhi NCR (e.g. Saket, Noida Sector 62)' }:
  { onPick: (h: Hit) => void; className?: string; placeholder?: string }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [suggesting, setSuggesting] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const listId = useId()

  // quick suggestions while typing
  useEffect(() => {
    setMsg(null); setActive(-1)
    if (q.trim().length < 2) { setHits(null); setSuggesting(false); return }
    let stale = false
    setSuggesting(true)
    const t = setTimeout(async () => {
      try {
        const r = await getJSON<{ results: Hit[] }>(`/api/search?q=${encodeURIComponent(q.trim())}`)
        if (!stale) setHits(r.results)
      } catch { if (!stale) setHits([]) }
      finally { if (!stale) setSuggesting(false) }
    }, 250)
    return () => { stale = true; clearTimeout(t) }
  }, [q])

  // close when clicking outside
  useEffect(() => {
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const pick = (h: Hit) => { onPick(h); setQ(h.name); setOpen(false); setHits(null); setMsg(null) }

  const fullSearch = async () => {
    const term = q.trim()
    if (term.length < 2) { setMsg('Type at least 2 letters.'); setOpen(true); return }
    setBusy(true); setMsg(null)
    try {
      const r = await getJSON<{ results: Hit[] }>(`/api/search?q=${encodeURIComponent(term)}&full=1`)
      const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      const exact = r.results.find(h => norm(h.name) === norm(term) || norm(h.name).startsWith(norm(term) + ' '))
      if (exact) pick(exact)
      else if (r.results.length) {
        // no area with that name: show what was found instead of silently opening a shop or road that merely contains the word
        setHits(r.results); setActive(-1); setOpen(true)
        setMsg(`No area called "${term}" in Delhi NCR. These places contain the name; pick one, or try a locality or sector.`)
      }
      else { setHits([]); setMsg(`No place called "${term}" found inside Delhi NCR. Try a nearby locality or sector.`); setOpen(true) }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Search is unavailable right now.'); setOpen(true)
    } finally { setBusy(false) }
  }

  const rows = hits ?? []
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive(a => Math.min(a + 1, rows.length)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, -1)) }
    else if (e.key === 'Escape') { setOpen(false) }
    else if (e.key === 'Enter') {
      e.preventDefault()
      if (active >= 0 && active < rows.length) pick(rows[active])
      else fullSearch()
    }
  }

  return (
    <div ref={box} className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
      <input value={q} onChange={e => { setQ(e.target.value); setOpen(true) }} onKeyDown={onKey} onFocus={() => setOpen(true)}
        placeholder={placeholder} aria-label="Search a place in Delhi NCR" role="combobox" aria-expanded={open} aria-controls={listId}
        aria-autocomplete="list" aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        className="field !rounded-full !pl-10 !pr-20" />
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
        {q && !busy && <button type="button" onClick={() => { setQ(''); setHits(null); setMsg(null) }} className="rounded-full p-1.5 text-faint hover:text-ink" aria-label="Clear search"><X className="size-3.5" /></button>}
        <button type="button" onClick={fullSearch} disabled={busy} className="grid size-8 place-items-center rounded-full bg-cyan/15 text-cyan hover:bg-cyan/25" aria-label="Search">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
        </button>
      </div>
      <AnimatePresence>
        {open && (q.trim().length >= 2 || msg) && (
          <motion.ul id={listId} role="listbox" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="absolute z-[1200] mt-2 max-h-[340px] w-full min-w-[280px] overflow-auto rounded-2xl border border-line bg-deep/95 py-1 shadow-2xl backdrop-blur">
            {rows.map((h, i) => (
              <li key={`${h.name}${h.lat}${h.lon}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <button type="button" onMouseEnter={() => setActive(i)} onClick={() => pick(h)}
                  className={`flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm ${i === active ? 'bg-cyan/10' : ''}`}>
                  {h.tracked ? <Star className="size-4 shrink-0 text-amber" /> : <MapPin className="size-4 shrink-0 text-cyan" />}
                  <span className="min-w-0 truncate">{h.name}</span>
                  <span className="ml-auto shrink-0 truncate pl-2 text-xs text-faint">{h.tracked ? 'tracked' : h.admin}</span>
                </button>
              </li>
            ))}
            {suggesting && !rows.length && <li className="flex items-center gap-2 px-4 py-2.5 text-sm text-faint"><Loader2 className="size-3.5 animate-spin" />Finding places…</li>}
            {q.trim().length >= 2 && (
              <li id={`${listId}-${rows.length}`} role="option" aria-selected={active === rows.length}>
                <button type="button" onMouseEnter={() => setActive(rows.length)} onClick={fullSearch}
                  className={`flex w-full items-center gap-2.5 border-t border-line px-4 py-2.5 text-left text-sm text-sky ${active === rows.length ? 'bg-cyan/10' : ''}`}>
                  <Search className="size-4 shrink-0" />Search all of Delhi NCR for “{q.trim()}”
                  <span className="ml-auto flex items-center gap-1 text-xs text-faint"><CornerDownLeft className="size-3" />Enter</span>
                </button>
              </li>
            )}
            {msg && <li className="px-4 py-3 text-sm text-amber">{msg}</li>}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
