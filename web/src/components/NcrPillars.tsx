import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { pm25Colour } from '../lib/aqi'

export type PillarLoc = { id: string; name: string; lat: number; lon: number; aqi: number | null; colour: string; category?: string }
export type GroundStation = { lat: number; lon: number; pm25: number | null; name: string }

/**
 * Delhi NCR as a tilted 3D dot field, drawn on a canvas from real data:
 *   pillars  = the 12 tracked locations; height = 24-h AQI (model estimate), colour = CPCB category
 *   points   = OpenAQ ground stations, coloured by their latest observed PM2.5
 *   streaks  = particles drifting with the live wind direction and speed
 * Hover a pillar for its reading; click to open it on the dashboard.
 */
export default function NcrPillars({ locs, stations, windDir, windKmh, focus = 'new-delhi', onPick, big = false }: {
  locs: PillarLoc[]; stations: GroundStation[]; windDir: number | null; windKmh: number | null; focus?: string; onPick?: (id: string) => void; big?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const data = useRef({ locs, stations, windDir, windKmh, focus, big })
  data.current = { locs, stations, windDir, windKmh, focus, big }
  const [hover, setHover] = useState<{ x: number; y: number; l: PillarLoc } | null>(null)
  const hoverId = useRef<string | null>(null)
  const pick = useRef(onPick)
  pick.current = onPick
  const draw = useRef<((t: number) => void) | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!
    let w = 0, h = 0, dpr = 1, raf = 0, visible = true
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 }

    // map lon/lat to plane units (x east, z south), centred on Delhi
    const toXZ = (lat: number, lon: number) => ({ x: (lon - 77.2) * 0.878 / 0.36, z: (28.62 - lat) / 0.36 })

    // organic dot field
    const dots: { x: number; z: number; e: number }[] = []
    for (let gx = -1.5; gx <= 1.5; gx += 0.05) for (let gz = -1.2; gz <= 1.2; gz += 0.05) {
      const th = Math.atan2(gz, gx)
      const edge = 1 + 0.09 * Math.sin(3 * th + .6) + 0.05 * Math.sin(7 * th + 1.3)
      const r = Math.hypot(gx / 1.3, gz / 1.02)
      if (r < edge) dots.push({ x: gx, z: gz, e: 1 - r / edge })
    }
    // wind particles
    const parts = Array.from({ length: 170 }, () => ({ x: (Math.random() - .5) * 2.8, z: (Math.random() - .5) * 2.2, px: 0, pz: 0, life: Math.random() }))

    const hexRGB = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
    const rgba = (hex: string, a: number) => { const [r, g, b] = hexRGB(hex); return `rgba(${r},${g},${b},${a})` }

    const resize = () => {
      const r = canvas.getBoundingClientRect()
      dpr = Math.min(2, window.devicePixelRatio || 1)
      w = r.width; h = r.height
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    let tops: { id: string; sx: number; sy: number; l: PillarLoc }[] = []
    const frame = (t: number) => {
      const { locs: L, stations: S, windDir: wd, windKmh: wk, focus: F } = data.current
      mouse.x += (mouse.tx - mouse.x) * .05; mouse.y += (mouse.ty - mouse.y) * .05
      const yaw = -0.42 + (reduce ? 0 : Math.sin(t * 0.00011) * 0.32) + mouse.x * 0.28
      const el = 0.6 + mouse.y * 0.06
      const ca = Math.cos(yaw), sa = Math.sin(yaw), ce = Math.cos(el), se = Math.sin(el)
      const B = data.current.big, S0 = B ? Math.min(w * 0.38, h * 0.8) : Math.min(w * 0.42, h * 0.68), cx = w * (B && w > 1100 ? 0.58 : B && w > 900 ? 0.56 : 0.5), cy = h * (B ? 0.58 : 0.6), D = 4.2
      const proj = (x: number, y: number, z: number) => {
        const rx = x * ca - z * sa, rz = x * sa + z * ca
        const sy = rz * se - y * ce, dz = rz * ce + y * se
        const f = D / (D - dz)
        return { sx: cx + rx * S0 * f, sy: cy + sy * S0 * f, f, dz }
      }
      ctx.clearRect(0, 0, w, h)

      // ground glow pools under each location, in its AQI colour
      const P = L.map(l => ({ l, ...toXZ(l.lat, l.lon) }))
      for (const p of P) {
        const q = proj(p.x, 0, p.z)
        const g = ctx.createRadialGradient(q.sx, q.sy, 0, q.sx, q.sy, 70 * q.f)
        g.addColorStop(0, rgba(p.l.colour, .22)); g.addColorStop(1, rgba(p.l.colour, 0))
        ctx.fillStyle = g
        ctx.beginPath(); ctx.ellipse(q.sx, q.sy, 70 * q.f, 70 * q.f * se, 0, 0, Math.PI * 2); ctx.fill()
      }

      // soft dark footprint under the map so it reads on bright footage
      { const q = proj(0, 0, 0), r = 1.35 * S0
        ctx.save(); ctx.translate(q.sx, q.sy); ctx.scale(1, se * 0.95)
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
        g.addColorStop(0, 'rgba(3,4,10,.48)'); g.addColorStop(.55, 'rgba(3,4,10,.3)'); g.addColorStop(1, 'rgba(3,4,10,0)')
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.restore() }
      // dot field
      for (const d of dots) {
        const q = proj(d.x, 0, d.z)
        const a = Math.min(1, .12 + d.e * 1.4) * (0.35 + 0.65 * (q.f - .75) / .5)
        ctx.fillStyle = `rgba(185,195,255,${Math.max(.06, a * .75)})`
        ctx.fillRect(q.sx - .8 * q.f, q.sy - .8 * q.f, 1.6 * q.f, 1.6 * q.f)
      }

      // wind streaks
      const toward = (((wd ?? 290) + 180) % 360) * Math.PI / 180
      const sp = 0.0016 + Math.min(20, wk ?? 5) * 0.00045
      const vx = Math.sin(toward) * sp, vz = -Math.cos(toward) * sp
      ctx.lineWidth = 1
      for (const p of parts) {
        p.px = p.x; p.pz = p.z
        if (!reduce) { p.x += vx; p.z += vz; p.life += .004 }
        if (Math.abs(p.x) > 1.5 || Math.abs(p.z) > 1.2 || p.life > 1) { p.x = (Math.random() - .5) * 2.8; p.z = (Math.random() - .5) * 2.2; p.px = p.x; p.pz = p.z; p.life = 0 }
        const a = proj(p.x, .02, p.z), b = proj(p.x - vx * 22, .02, p.z - vz * 22)
        ctx.strokeStyle = `rgba(185,243,255,${.38 * Math.sin(p.life * Math.PI)})`
        ctx.beginPath(); ctx.moveTo(b.sx, b.sy); ctx.lineTo(a.sx, a.sy); ctx.stroke()
      }

      // observed stations (ground points)
      for (const s of S) {
        if (s.pm25 == null) continue
        const { x, z } = toXZ(s.lat, s.lon)
        if (Math.abs(x) > 1.6 || Math.abs(z) > 1.3) continue
        const q = proj(x, 0, z), c = pm25Colour(s.pm25)
        ctx.fillStyle = rgba(c, .25); ctx.beginPath(); ctx.arc(q.sx, q.sy, 5 * q.f, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(q.sx, q.sy, 1.9 * q.f, 0, Math.PI * 2); ctx.fill()
      }

      // pillars, far to near
      const pulse = reduce ? .5 : (t % 2600) / 2600
      const items = P.map(p => {
        const hgt = 0.12 + Math.min(500, p.l.aqi ?? 0) / 500 * 1.9
        return { p, hgt, base: proj(p.x, 0, p.z), top: proj(p.x, hgt, p.z) }
      }).sort((a, b) => a.base.dz - b.base.dz)
      tops = []
      for (const it of items) {
        const { p, base, top } = it, c = p.l.colour, hot = hoverId.current === p.l.id || F === p.l.id
        // pulsing base ring
        ctx.strokeStyle = rgba(c, .55 * (1 - pulse)); ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.ellipse(base.sx, base.sy, (6 + pulse * 22) * base.f, (6 + pulse * 22) * base.f * se, 0, 0, Math.PI * 2); ctx.stroke()
        // beam
        const g = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy)
        g.addColorStop(0, rgba(c, .05)); g.addColorStop(.6, rgba(c, .55)); g.addColorStop(1, rgba(c, 1))
        ctx.strokeStyle = g; ctx.lineWidth = (hot ? 4 : 2.6) * top.f; ctx.lineCap = 'round'
        ctx.beginPath(); ctx.moveTo(base.sx, base.sy); ctx.lineTo(top.sx, top.sy); ctx.stroke()
        // glowing cap
        ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 18
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(top.sx, top.sy, (hot ? 5 : 3.6) * top.f, 0, Math.PI * 2); ctx.fill(); ctx.restore()
        // AQI value above the cap
        ctx.font = `600 ${Math.round((hot ? 15 : 11.5) * top.f)}px "Bricolage Grotesque Variable", sans-serif`
        ctx.textAlign = 'center'; ctx.fillStyle = hot ? '#fff' : 'rgba(242,243,251,.75)'
        if (hot || w >= 640) ctx.fillText(String(p.l.aqi ?? '—'), top.sx, top.sy - 10 * top.f)
        if (hot) {
          ctx.font = `500 ${Math.round(11 * top.f)}px "Instrument Sans Variable", sans-serif`
          ctx.fillStyle = 'rgba(242,243,251,.6)'; ctx.fillText(p.l.name.toUpperCase(), top.sx, top.sy - 28 * top.f)
        }
        tops.push({ id: p.l.id, sx: top.sx, sy: top.sy, l: p.l })
      }
      if (!reduce && visible) raf = requestAnimationFrame(frame)
    }

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      mouse.tx = (e.clientX - r.left) / r.width - .5; mouse.ty = (e.clientY - r.top) / r.height - .5
      const mx = e.clientX - r.left, my = e.clientY - r.top
      let best: (typeof tops)[number] | null = null, bd = 28
      for (const tp of tops) { const d = Math.hypot(tp.sx - mx, tp.sy - my); if (d < bd) { bd = d; best = tp } }
      hoverId.current = best?.id ?? null
      canvas.style.cursor = best ? 'pointer' : 'default'
      setHover(best ? { x: best.sx, y: best.sy, l: best.l } : null)
      if (reduce) frame(0)
    }
    const onLeave = () => { mouse.tx = 0; mouse.ty = 0; hoverId.current = null; setHover(null); canvas.style.cursor = 'default' }
    const onClick = () => { if (hoverId.current) pick.current?.(hoverId.current) }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !reduce) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame) } })
    const ro = new ResizeObserver(() => { resize(); if (reduce) frame(0) })
    draw.current = frame
    resize(); frame(performance.now())
    io.observe(canvas); ro.observe(canvas)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerleave', onLeave)
    canvas.addEventListener('click', onClick)
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerleave', onLeave); canvas.removeEventListener('click', onClick) }
  }, [reduce])

  // redraw a static frame when data changes under reduced motion
  useEffect(() => { if (reduce) draw.current?.(0) }, [reduce, locs, stations])

  return (
    <div className="relative size-full">
      <canvas ref={ref} className="absolute inset-0 size-full" role="img"
        aria-label={`3D map of Delhi NCR. Pillar heights show the 24-hour AQI at ${locs.length} locations: ${locs.map(l => `${l.name} ${l.aqi ?? 'unavailable'}`).join(', ')}.`} />
      {hover && (
        <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-white/15 bg-[#070914]/90 px-3 py-2 text-[12px] backdrop-blur-xl"
          style={{ left: hover.x, top: hover.y - 40 }}>
          <div className="font-semibold text-ink">{hover.l.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-dim"><span className="size-2 rounded-full" style={{ background: hover.l.colour }} />AQI {hover.l.aqi ?? '—'} · {hover.l.category} · click for details</div>
        </div>
      )}
    </div>
  )
}
