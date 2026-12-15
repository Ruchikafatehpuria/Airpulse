import { animate, motion, useInView, useReducedMotion } from 'motion/react'
import { AlertTriangle, Download, Info, RefreshCw } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { SCENES, type SceneKey, sceneVideo, scenePoster } from '../lib/scenes'
import type { Kind } from '../lib/types'

export function Panel({ className = '', children, hover = false, ...rest }: { className?: string; children: ReactNode; hover?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`glass ${hover ? 'glass-hover' : ''} ${className}`} {...rest}>{children}</div>
}

const KIND: Record<Kind, { label: string; cls: string; tip: string }> = {
  observed: { label: 'Observed', cls: 'text-emerald-300 border-emerald-400/30 bg-emerald-400/10', tip: 'A real measurement from a ground monitoring station.' },
  model: { label: 'Model estimate', cls: 'text-sky-300 border-sky-400/30 bg-sky-400/10', tip: 'Output of an atmospheric model (CAMS / weather model), not a station measurement.' },
  forecast: { label: 'Forecast', cls: 'text-[#c3b9ff] border-[#8b7bff]/30 bg-[#8b7bff]/10', tip: 'A prediction of a future value; it has uncertainty.' },
}

export function KindBadge({ kind, label }: { kind: Kind; label?: string }) {
  const k = KIND[kind]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium ${k.cls}`} title={k.tip}>
      <span className="size-1.5 rounded-full bg-current" />{label ?? k.label}
    </span>
  )
}

/** Animated number that counts up when it scrolls into view. */
export function Counter({ value, decimals = 0, duration = 1.4, className = '' }: { value: number | null | undefined; decimals?: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })
  const reduce = useReducedMotion()
  const prev = useRef(0)
  useEffect(() => {
    const el = ref.current
    if (!el || value == null || !inView) return
    if (reduce) { el.textContent = value.toFixed(decimals); return }
    const c = animate(prev.current, value, {
      duration, ease: [0.16, 1, 0.3, 1],
      onUpdate: v => { el.textContent = v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) },
    })
    prev.current = value
    return () => c.stop()
  }, [value, inView, decimals, duration, reduce])
  return <span ref={ref} className={`num ${className}`}>{value == null ? '—' : '0'}</span>
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />
}

export function ErrorState({ message, onRetry, className = '' }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={`flex flex-col items-start gap-3 rounded-2xl border border-red-400/25 bg-red-500/[.06] p-5 ${className}`}>
      <div className="flex items-center gap-2 font-semibold text-red-200"><AlertTriangle className="size-4" /> Data unavailable</div>
      <p className="text-sm text-dim">{message}</p>
      {onRetry && <button onClick={onRetry} className="btn-ghost !py-2 text-sm"><RefreshCw className="size-4" />Try again</button>}
    </div>
  )
}

export function EmptyState({ title, children, icon }: { title: string; children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line p-8 text-center">
      <div className="text-cyan">{icon ?? <Info className="size-6" />}</div>
      <div className="font-semibold">{title}</div>
      <div className="max-w-md text-sm text-dim">{children}</div>
    </div>
  )
}

/** Fade + rise when scrolled into view. */
export function Reveal({ children, delay = 0, className = '', y = 24 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  const reduce = useReducedMotion()
  return (
    <motion.div className={className} initial={reduce ? false : { opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </motion.div>
  )
}

/** A term with a hover/focus explanation (keyboard accessible). */
export function Term({ children, tip }: { children: ReactNode; tip: string }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <span className="relative inline-block">
      <button type="button" aria-describedby={id} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="cursor-help border-b border-dotted border-cyan/60 text-inherit">{children}</button>
      <span id={id} role="tooltip" className={`pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2 rounded-xl border border-line bg-deep/95 p-3 text-left text-[12.5px] font-normal leading-relaxed text-dim shadow-2xl backdrop-blur transition ${open ? 'opacity-100' : 'opacity-0'}`}>{tip}</span>
    </span>
  )
}

/** One line of display type that slides up out of a mask when its (unclipped) wrapper scrolls into view. */
export function MaskLine({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.span className="line-mask" initial={reduce ? false : 'hidden'} whileInView="show" viewport={{ once: true, margin: '-30px' }}>
      <motion.span className={`block ${className}`} variants={{ hidden: { y: '105%' }, show: { y: 0 } }} transition={{ duration: 1.05, delay, ease: [0.16, 1, 0.3, 1] }}>{children}</motion.span>
    </motion.span>
  )
}

export function SectionHead({ eyebrow, title, children, right }: { eyebrow?: string; title: ReactNode; children?: ReactNode; right?: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <div className="relative mb-9 flex flex-wrap items-end justify-between gap-5 border-t border-line pt-8">
      {/* a short cyan tick that draws along the hairline when the section comes into view */}
      <motion.span aria-hidden className="absolute -top-px left-0 h-px w-24 origin-left bg-gradient-to-r from-cyan to-transparent"
        initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true, margin: '-40px' }} transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }} />
      <div className="max-w-3xl">
        {eyebrow && <div className="eyebrow mb-4">{eyebrow}</div>}
        <h2 className="h-display text-[clamp(34px,3.8vw,56px)] leading-[1]">
          <MaskLine>{title}</MaskLine>
        </h2>
        {children && <p className="mt-4 text-[15.5px] leading-relaxed text-dim">{children}</p>}
      </div>
      {right}
    </div>
  )
}

/** A chart with title, units, interpretation and CSV export: the standard for every graph. */
export function ChartCard({ title, subtitle, children, insight, onExport, right, className = '' }: {
  title: string; subtitle?: ReactNode; children: ReactNode; insight?: ReactNode; onExport?: () => void; right?: ReactNode; className?: string
}) {
  return (
    <Panel className={`flex flex-col p-5 sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-[17px] font-semibold tracking-tight">{title}</h3>
          {subtitle && <div className="mt-1 text-[12.5px] text-faint">{subtitle}</div>}
        </div>
        <div className="flex items-center gap-2">
          {right}
          {onExport && <button onClick={onExport} className="chip hover:border-cyan/50 hover:text-ink" title="Download this chart's data as CSV"><Download className="size-3.5" />CSV</button>}
        </div>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
      {insight && <div className="mt-4 border-t border-line pt-3 text-[13.5px] leading-relaxed text-dim"><span className="font-semibold text-ink">Reading it: </span>{insight}</div>}
    </Panel>
  )
}

/** Looping real-footage backdrop for a page header. Poster only for reduced motion / Save-Data; pauses off-screen. */
function SceneBackdrop({ scene }: { scene: SceneKey }) {
  const reduce = useReducedMotion()
  const saveData = typeof navigator !== 'undefined' && (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  const still = reduce || saveData
  const ref = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const v = ref.current
    if (!v || still) return
    v.muted = true
    if (v.readyState >= 3) setReady(true)
    let visible = true
    const sync = () => { if (!visible || document.hidden) v.pause(); else v.play().catch(() => { /* poster stays */ }) }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync() })
    io.observe(v)
    document.addEventListener('visibilitychange', sync)
    sync()
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync) }
  }, [still, scene])
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-night [mask-image:linear-gradient(180deg,#000_70%,transparent_100%)]">
      <img src={scenePoster(scene)} alt="" decoding="async" fetchPriority="high"
        className={`ph-media absolute inset-0 size-full object-cover transition-opacity duration-1000 ${ready && !still && !failed ? 'opacity-0' : 'opacity-100'}`} />
      {!still && !failed && (
        <video key={scene} ref={ref} src={sceneVideo(scene)} poster={scenePoster(scene)} muted loop playsInline autoPlay preload="auto" tabIndex={-1} disablePictureInPicture
          onCanPlay={() => setReady(true)} onPlaying={() => setReady(true)} onError={() => setFailed(true)}
          className={`ph-media absolute inset-0 size-full object-cover transition-opacity duration-1000 ${ready ? 'opacity-100' : 'opacity-0'}`} />
      )}
      {/* legibility: light even tint, scrim behind the text, nav gradient, accent glow */}
      <div className="absolute inset-0 bg-[#020308]/30 sm:bg-[#020308]/15" />
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(3_7_14/.78)_0%,rgb(3_7_14/.5)_40%,rgb(3_7_14/.1)_75%,transparent_100%)]" />
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-night/80 to-transparent" />
      <div className="absolute inset-0 bg-[radial-gradient(700px_260px_at_15%_100%,color-mix(in_srgb,var(--a1)_22%,transparent),transparent_70%)]" />
      <div className="grain absolute inset-0 opacity-[.05] mix-blend-overlay" />
    </div>
  )
}

export function PageHeader({ eyebrow, title, children, right, scene, compact = false }: { eyebrow: string; title: ReactNode; children?: ReactNode; right?: ReactNode; scene: SceneKey; compact?: boolean }) {
  const S = SCENES[scene]
  const reduce = useReducedMotion()
  return (
    <header className="ph relative isolate" style={{ '--a1': S.a1, '--a2': S.a2 } as React.CSSProperties}>
      <SceneBackdrop scene={scene} />
      <div className={`mx-auto flex max-w-7xl flex-col justify-end px-5 pt-28 sm:px-8 sm:pt-32 ${compact ? 'min-h-[340px] pb-10 sm:min-h-[400px]' : 'min-h-[460px] pb-12 sm:min-h-[560px] sm:pb-14'}`}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="eyebrow mb-4 flex items-center gap-2">
              <span className="h-px w-8 bg-gradient-to-r from-[var(--a1)] to-transparent" />{eyebrow}
            </motion.div>
            <h1 className="h-display text-[clamp(44px,6vw,92px)] leading-[.94] tracking-[-.02em] text-white [text-shadow:0_4px_30px_rgb(0_0_0/.45)]">
              <span className="line-mask"><motion.span className="block" initial={reduce ? false : { y: '105%' }} animate={{ y: 0 }} transition={{ duration: 1.1, delay: .08, ease: [0.16, 1, 0.3, 1] }}>{title}</motion.span></span>
            </h1>
            {children && <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .2 }}
              className="mt-4 text-[16.5px] leading-relaxed text-ink/85 [text-shadow:0_1px_12px_rgb(0_0_0/.6)]">{children}</motion.p>}
          </div>
          {right}
        </div>
      </div>
      <a href="/about#credits" className="absolute bottom-4 right-5 hidden items-center gap-2 rounded-full border border-white/10 bg-night/40 px-3 py-1 text-[11px] text-ink/70 backdrop-blur transition hover:text-ink sm:right-8 sm:flex"
        title="Real footage shown for illustration (not live). Click for credits.">
        <span className="size-1.5 rounded-full bg-[var(--a1)]" />{S.label}<span className="text-faint">· {S.where}</span>
      </a>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-[linear-gradient(90deg,transparent,var(--a1),var(--a2),transparent)] opacity-60" />
    </header>
  )
}

export function Source({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-[11.5px] leading-relaxed text-faint">{children}</p>
}

/** Dark tooltip for Recharts. */
export function ChartTip({ active, payload, label, unit = '', labelFmt }: {
  active?: boolean; payload?: { name: string; value: number | number[]; color: string; unit?: string }[]; label?: string | number; unit?: string; labelFmt?: (l: string | number) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line bg-deep/95 px-3 py-2 text-[12.5px] shadow-2xl backdrop-blur">
      {label != null && <div className="mb-1 text-faint">{labelFmt ? labelFmt(label) : label}</div>}
      {payload.filter(p => p.value != null).map(p => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-dim">{p.name}</span>
          <span className="num ml-auto pl-3 text-ink">{Array.isArray(p.value) ? p.value.map(v => Math.round(v)).join('–') : typeof p.value === 'number' ? Math.round(p.value * 10) / 10 : p.value}{p.unit ?? unit}</span>
        </div>
      ))}
    </div>
  )
}
