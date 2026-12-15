import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'

/**
 * A side view of the air over Delhi, driven by live numbers:
 *  - particle count and colour follow PM2.5,
 *  - drift follows the east–west part of the live wind,
 *  - particles are trapped under a "lid" set by the mixing-layer height.
 */
export default function Atmosphere({ pm25, windKmh, windDir, mixingM, colour, lidLabel, boost = 1 }: {
  pm25: number | null; windKmh: number | null; windDir: number | null; mixingM: number | null; colour: string; lidLabel?: string; boost?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const params = useRef({ pm25, windKmh, windDir, mixingM, colour, lidLabel, boost })
  params.current = { pm25, windKmh, windDir, mixingM, colour, lidLabel, boost }

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    let w = 0, h = 0, dpr = 1, raf = 0, visible = true
    type P = { x: number; y: number; r: number; vx: number; vy: number; a: number; ph: number }
    let parts: P[] = []
    const mouse = { x: 0.5, y: 0.5 }

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1)
      w = canvas.clientWidth; h = canvas.clientHeight
      canvas.width = w * dpr; canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      seed()
    }
    const lidY = () => {
      const m = params.current.mixingM ?? 600
      const frac = Math.max(0.18, Math.min(0.85, m / 1600))      // deeper layer => higher lid
      return h * (1 - frac * 0.8) - h * 0.08
    }
    const seed = () => {
      const pm = params.current.pm25 ?? 60
      const count = Math.round((Math.min(900, 120 + pm * 3.2) * Math.min(1, (w * h) / (1440 * 900)) + 60) * params.current.boost)
      parts = Array.from({ length: count }, () => newP(true))
    }
    const newP = (anywhere: boolean): P => {
      const top = lidY()
      return {
        x: anywhere ? Math.random() * w : (Math.random() < .5 ? -10 : w + 10),
        y: top + Math.random() * (h - top),
        r: Math.random() < .08 ? 1.6 + Math.random() * 2.2 : 0.5 + Math.random() * 1.2,
        vx: 0, vy: 0, a: 0.15 + Math.random() * 0.55, ph: Math.random() * Math.PI * 2,
      }
    }
    const hexA = (hex: string, a: number) => {
      const n = parseInt(hex.slice(1), 16)
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
    }

    let t = 0
    const frame = () => {
      t += 1
      const { windKmh: wk, windDir: wd, colour: col, pm25: pm } = params.current
      const toward = ((wd ?? 270) + 180) * Math.PI / 180
      const ew = Math.sin(toward) * Math.max(0.6, wk ?? 3)       // + = blowing toward the east (right)
      const top = lidY()
      ctx.clearRect(0, 0, w, h)

      // haze below the lid, coloured by the air quality
      const haze = Math.min(0.7, (0.12 + (pm ?? 60) / 400) * params.current.boost)
      const g = ctx.createLinearGradient(0, top - 40, 0, h)
      g.addColorStop(0, hexA(col, 0))
      g.addColorStop(0.35, hexA(col, haze * 0.35))
      g.addColorStop(1, hexA(col, haze * 0.75))
      ctx.fillStyle = g
      ctx.fillRect(0, top - 40, w, h - top + 40)

      // the lid (temperature inversion / top of the mixing layer)
      ctx.beginPath()
      for (let x = 0; x <= w; x += 12) {
        const y = top + Math.sin(x / 140 + t / 90) * 5 + Math.sin(x / 47 + t / 60) * 1.5
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
      }
      ctx.strokeStyle = 'rgba(236,244,251,.38)'
      ctx.setLineDash([2, 6]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([])
      const lab = params.current.lidLabel
      if (lab) { ctx.font = '500 11px "Instrument Sans Variable", sans-serif'; ctx.fillStyle = 'rgba(236,244,251,.6)'; ctx.textAlign = 'left'; ctx.fillText(lab, 24, top - 12) }

      const px = (mouse.x - 0.5) * 12
      for (const p of parts) {
        p.ph += 0.01
        p.vx += (ew * 0.045 - p.vx) * 0.02
        p.vy = Math.sin(p.ph + p.x / 90) * 0.18
        p.x += p.vx + Math.cos(p.ph * 1.3) * 0.08
        p.y += p.vy
        if (p.y < top + 2) { p.y = top + 2; p.ph += Math.PI }               // bounce under the lid
        if (p.y > h) p.y = h - 1
        if (p.x > w + 12 || p.x < -12) Object.assign(p, newP(false), { x: p.x > w ? -10 : w + 10 })
        ctx.beginPath()
        ctx.arc(p.x + px * (p.r / 3), p.y, p.r, 0, Math.PI * 2)
        const bo = Math.min(1, params.current.boost * 0.7 + 0.3)
        ctx.fillStyle = p.r > 1.6 ? hexA(col, Math.min(1, p.a * 0.9 * bo * 1.3)) : `rgba(236,244,251,${Math.min(.9, p.a * 0.55 * bo * 1.3)})`
        ctx.fill()
      }
      if (!reduce && visible) raf = requestAnimationFrame(frame)
    }

    const onMove = (e: PointerEvent) => { mouse.x = e.clientX / window.innerWidth; mouse.y = e.clientY / window.innerHeight }
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible && !reduce) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame) }
    })
    resize(); frame()
    io.observe(canvas)
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener('resize', resize); window.removeEventListener('pointermove', onMove) }
  }, [reduce])

  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />
}
