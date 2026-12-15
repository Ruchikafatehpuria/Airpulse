import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring } from 'motion/react'
import { Bell, Menu, X } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import Lenis from 'lenis'
import { MaskLine } from './ui'
import { Link, NavLink, useLocation } from 'react-router-dom'

export const NAV = [
  { to: '/', label: 'Home' },
  { to: '/dashboard', label: 'Live Dashboard' },
  { to: '/map', label: 'NCR Map' },
  { to: '/forecast', label: 'AI Forecast' },
  { to: '/analytics', label: 'Analytics Lab' },
  { to: '/model', label: 'Model' },
  { to: '/health', label: 'Health' },
  { to: '/about', label: 'About' },
]

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span className="relative grid size-8 place-items-center rounded-[10px] border border-cyan/30 bg-gradient-to-b from-cyan/15 to-transparent">
        <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
          <path d="M3 17h5l3-7 4 13 3-8 2 2h9" fill="none" stroke="#3ee0ff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="font-display text-[17px] font-bold tracking-[.14em]">AIRPULSE</span>
    </span>
  )
}

function Nav() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [hidden, setHidden] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => { setOpen(false); setHidden(false); document.documentElement.dataset.nav = 'shown' }, [pathname])
  useEffect(() => {
    let lastY = window.scrollY
    const on = () => {
      const y = window.scrollY
      setScrolled(y > 12)
      // tuck the bar away while reading down the page, bring it back on any upward scroll
      if (Math.abs(y - lastY) > 6) { const h = y > lastY && y > 480; setHidden(h); document.documentElement.dataset.nav = h ? 'hidden' : 'shown'; lastY = y }
    }
    on(); window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  // magnetic pull on the main buttons (fine pointers only)
  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let cur: HTMLElement | null = null
    const reset = (el: HTMLElement) => { el.style.setProperty('--tx', '0px'); el.style.setProperty('--ty', '0px') }
    const move = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.('.magnetic') as HTMLElement | null
      if (cur && cur !== el) reset(cur)
      cur = el
      if (!el) return
      const r = el.getBoundingClientRect()
      el.style.setProperty('--tx', `${((e.clientX - r.left) / r.width - .5) * 10}px`)
      el.style.setProperty('--ty', `${((e.clientY - r.top) / r.height - .5) * 8}px`)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [])
  const { scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 40, restDelta: .001 })

  // cursor spotlight on glass cards
  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches) return
    let last: HTMLElement | null = null
    const move = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.('.glass') as HTMLElement | null
      if (last && last !== el) last.classList.remove('spot')
      if (el) {
        const r = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${e.clientX - r.left}px`)
        el.style.setProperty('--my', `${e.clientY - r.top}px`)
        el.classList.add('spot')
      }
      last = el
    }
    const leave = () => { last?.classList.remove('spot'); last = null }
    window.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('pointerleave', leave)
    return () => { window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave) }
  }, [])

  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  return (
    <header className={`fixed inset-x-0 top-0 z-[1000] transition-[translate,background-color,border-color] duration-500 ease-[cubic-bezier(.16,1,.3,1)] ${hidden && !open ? '-translate-y-full' : ''} ${scrolled || open ? 'border-b border-line bg-night/75 backdrop-blur-xl' : 'border-b border-transparent'}`}>
      <motion.div aria-hidden style={{ scaleX: progress }} className="absolute inset-x-0 bottom-[-1px] h-[2px] origin-left bg-gradient-to-r from-cyan via-sky to-[#8b7bff] opacity-80" />
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-5 sm:px-8">
        <Link to="/" aria-label="AIRPULSE home"><Logo /></Link>
        <nav className="ml-auto hidden items-center gap-1 xl:flex" aria-label="Main">
          {NAV.map(n => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}
              className={({ isActive }) => `relative rounded-full px-3 py-2 text-[13.5px] transition-colors ${isActive ? 'text-ink' : 'text-dim hover:text-ink'}`}>
              {({ isActive }) => (<>
                {isActive && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full border border-cyan/25 bg-cyan/10" transition={{ type: 'spring', bounce: .2, duration: .5 }} />}
                <span className="relative">{n.label}</span>
              </>)}
            </NavLink>
          ))}
        </nav>
        <Link to="/alerts" className="btn-glow magnetic !hidden !px-4 !py-2 text-sm sm:!inline-flex xl:ml-2"><Bell className="size-4" />Get alerts</Link>
        <button className="ml-auto rounded-full border border-line p-2 sm:ml-0 xl:hidden" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav id="mobile-nav" aria-label="Main" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t border-line xl:hidden">
            <div className="mx-auto grid max-w-7xl gap-1 px-5 py-4 sm:grid-cols-2 sm:px-8">
              {[...NAV, { to: '/alerts', label: 'Get alerts' }].map(n => (
                <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => `rounded-xl px-4 py-3 text-[15px] ${isActive ? 'bg-cyan/10 text-ink' : 'text-dim hover:bg-white/5'}`}>{n.label}</NavLink>
              ))}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  )
}

function Footer() {
  return (
    <footer className="relative mt-32 overflow-hidden border-t border-line">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(60%_80%_at_50%_0%,rgb(139_123_255/.14),transparent_70%)]" />
      <div className="relative mx-auto max-w-7xl px-5 pt-24 sm:px-8">
        <div className="grid items-end gap-10 lg:grid-cols-[1.5fr_1fr]">
          <h2 className="h-display text-[clamp(44px,6.4vw,104px)] leading-[.95] tracking-[-.02em]">
            <MaskLine>Know the air</MaskLine>
            <MaskLine delay={.1} className="aurora">before you breathe it.</MaskLine>
          </h2>
          <div className="lg:pb-3">
            <p className="max-w-sm text-[15px] leading-relaxed text-dim">A warning at 8 PM the evening before a poor-air day, built from the same forecast you see here.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/alerts" className="btn-glow magnetic"><Bell className="size-4" />Get 8 PM alerts</Link>
              <Link to="/forecast" className="btn-ghost magnetic">See the forecast</Link>
            </div>
          </div>
        </div>

        <div className="mt-24 grid gap-10 border-t border-line pt-12 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-dim">Air Pollution–Weather Coupled Forecasting System for Delhi NCR. Project P46 · Disaster Management · Rapid Prototyping for Engineering.</p>
            <p className="mt-4 text-xs leading-relaxed text-faint">Forecasts are guidance, not medical advice. In a health emergency call 112.</p>
          </div>
          <div>
            <div className="mb-4 text-[11.5px] font-medium uppercase tracking-[.14em] text-faint">Intelligence</div>
            <ul className="space-y-2.5 text-sm text-dim">
              {NAV.slice(1, 5).map(n => <li key={n.to}><Link className="link-u hover:text-ink" to={n.to}>{n.label}</Link></li>)}
            </ul>
          </div>
          <div>
            <div className="mb-4 text-[11.5px] font-medium uppercase tracking-[.14em] text-faint">Project</div>
            <ul className="space-y-2.5 text-sm text-dim">
              <li><Link className="link-u hover:text-ink" to="/model">Model performance</Link></li>
              <li><Link className="link-u hover:text-ink" to="/health">Health guidance</Link></li>
              <li><Link className="link-u hover:text-ink" to="/about">About &amp; method</Link></li>
              <li><Link className="link-u hover:text-ink" to="/alerts">8 PM alerts</Link></li>
              <li><a className="link-u hover:text-ink" href="/m">Phone view</a></li>
            </ul>
          </div>
          <div>
            <div className="mb-4 text-[11.5px] font-medium uppercase tracking-[.14em] text-faint">Data</div>
            <ul className="space-y-2.5 text-sm text-dim">
              <li><a className="link-u hover:text-ink" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CAMS, ERA5)</li>
              <li><a className="link-u hover:text-ink" href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">Copernicus CAMS</a></li>
              <li><a className="link-u hover:text-ink" href="https://openweathermap.org/" target="_blank" rel="noreferrer">OpenWeather</a></li>
              <li><a className="link-u hover:text-ink" href="https://cpcb.nic.in/" target="_blank" rel="noreferrer">CPCB AQI scale</a></li>
              <li><a className="link-u hover:text-ink" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></li>
            </ul>
          </div>
        </div>
      </div>

      {/* giant wordmark, cropped by the page edge */}
      <div aria-hidden className="relative mt-16 select-none overflow-hidden">
        <div className="footer-mark mx-auto max-w-[1600px] px-2 text-center font-display font-bold leading-[.78] tracking-[-.04em]">AIRPULSE</div>
      </div>
      <div className="relative border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-xs text-faint sm:px-8">
          <span>© {new Date().getFullYear()} AIRPULSE · Built with open data. No invented readings.</span>
          <Link to="/about#credits" className="link-u hover:text-ink">Footage &amp; data credits</Link>
        </div>
      </div>
    </footer>
  )
}

/** On route change a navy curtain with a cyan leading edge lifts off the new page. Skipped on first load and for reduced motion. */
function PageCurtain({ pathname, reduce }: { pathname: string; reduce: boolean }) {
  const [first, setFirst] = useState(true)
  useEffect(() => { const t = setTimeout(() => setFirst(false), 50); return () => clearTimeout(t) }, [])
  if (first || reduce) return null
  return (
    <motion.div key={pathname} aria-hidden className="pointer-events-none fixed inset-0 z-[1500] origin-top bg-void"
      initial={{ scaleY: 1 }} animate={{ scaleY: 0 }} transition={{ duration: .75, delay: .3, ease: [0.76, 0, 0.24, 1] }}>
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-cyan to-transparent" />
      <motion.div className="absolute inset-0 grid place-items-center" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: .25, delay: .3 }}>
        <svg viewBox="0 0 32 32" className="size-10">
          <motion.path d="M3 17h5l3-7 4 13 3-8 2 2h9" fill="none" stroke="#3ee0ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: .35, ease: 'easeOut' }} />
        </svg>
      </motion.div>
    </motion.div>
  )
}

export default function Layout({ children }: { children: ReactNode }) {
  const { pathname, hash } = useLocation()
  const reduce = useReducedMotion()
  // inertial smooth scrolling site-wide (off for reduced motion); maps, menus and inner scroll areas keep native scrolling
  useEffect(() => {
    if (reduce) return
    const lenis = new Lenis({
      lerp: 0.09,
      prevent: (node: HTMLElement) => !!node.closest?.('.leaflet-container, [data-lenis-prevent], .overflow-auto, .overflow-y-auto, .overflow-x-auto'),
    })
    let raf = 0
    const loop = (t: number) => { lenis.raf(t); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); lenis.destroy() }
  }, [reduce])
  useEffect(() => {
    if (!hash) { window.scrollTo({ top: 0 }); return }
    // links like /about#method: wait for the (lazy) page to render, then scroll to the section
    let tries = 0
    const t = setInterval(() => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)))
      if (el) {
        clearInterval(t)
        // scroll, then keep it aligned for ~1.5 s while lazy content above it settles (stops if the user scrolls)
        el.scrollIntoView({ block: 'start' })
        let n = 0, lastY = window.scrollY
        const fix = setInterval(() => {
          if (Math.abs(window.scrollY - lastY) > 4 || ++n > 10) { clearInterval(fix); return }
          if (Math.abs(el.getBoundingClientRect().top - 88) > 6) el.scrollIntoView({ block: 'start' })
          lastY = window.scrollY
        }, 150)
      }
      else if (++tries > 40) clearInterval(t)
    }, 75)
    return () => clearInterval(t)
  }, [pathname, hash, reduce])
  return (
    <>
      <a href="#main" className="fixed left-3 top-3 z-[2000] -translate-y-20 rounded-lg bg-cyan px-4 py-2 font-semibold text-night focus:translate-y-0">Skip to content</a>
      <Nav />
      <PageCurtain pathname={pathname} reduce={!!reduce} />
      <AnimatePresence mode="wait">
        <motion.main id="main" key={pathname} tabIndex={-1} className="outline-none"
          initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: .35, ease: [0.16, 1, 0.3, 1] }}>
          {children}
        </motion.main>
      </AnimatePresence>
      <Footer />
    </>
  )
}
