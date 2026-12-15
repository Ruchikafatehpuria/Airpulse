import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Building2, CloudFog, CloudLightning, CloudRain, Globe2, Pause, Play, Sunrise } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MEDIA_V } from '../lib/scenes'

const SRC_HD = `/videos/hero-1080.mp4?v=${MEDIA_V}`
const SRC_SD = `/videos/hero-720.mp4?v=${MEDIA_V}`
const SRC_PORTRAIT = `/videos/hero-portrait.mp4?v=${MEDIA_V}`
const POSTER_WEBP = `/videos/hero-poster.webp?v=${MEDIA_V}`
const POSTER_MOBILE = `/videos/hero-poster-mobile.webp?v=${MEDIA_V}`
const POSTER_JPG = `/videos/hero-poster.jpg?v=${MEDIA_V}`

// Scene timing of the hero video (5 s scenes, 1.2 s crossfades => a new scene every 3.8 s, 24 s loop).
// Real footage, captioned with where it was actually filmed (credits: public/videos/CREDITS.md).
const STEP = 3.8
const SCENES = [
  { t: 'Sunrise', s: 'Above the clouds · Peak District, UK', icon: Sunrise },
  { t: 'Aerial city', s: 'Skyline at golden hour · Chicago, USA', icon: Building2 },
  { t: 'Thunderstorm', s: 'Supercell at sunset · Colorado, USA', icon: CloudLightning },
  { t: 'Heavy rain', s: 'Rain streaming down a window · Germany', icon: CloudRain },
  { t: 'Dense fog', s: 'Morning fog from a drone · Estonia', icon: CloudFog },
  { t: 'The atmosphere', s: 'Sunrise on Earth’s thin layer of air · from the ISS', icon: Globe2 },
]

/** Portrait phones get a sharp 9:16 cut; slow connections a 720p file; everyone else 1080p. */
function pickSource() {
  if (typeof window === 'undefined') return SRC_HD
  if (window.matchMedia('(max-aspect-ratio: 4/5)').matches) return SRC_PORTRAIT
  const c = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection
  const slow = c?.effectiveType != null && /(^|-)(2g|3g)$/.test(c.effectiveType)
  return slow || window.matchMedia('(max-width: 820px)').matches ? SRC_SD : SRC_HD
}

/**
 * Full-bleed cinematic hero background: muted looping H.264 video with poster fallback,
 * a subtle legibility overlay and film grain. 1080p on desktop, 720p on phones and slow connections.
 * Reduced motion or Save-Data => poster image only. Pauses when off-screen or the tab is hidden.
 */
export default function HeroVideo() {
  const reduce = useReducedMotion()
  const saveData = typeof navigator !== 'undefined' && (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  const still = reduce || saveData
  const ref = useRef<HTMLVideoElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [scene, setScene] = useState(0)
  const [userPaused, setUserPaused] = useState(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const src = useMemo(pickSource, [])

  // autoplay muted; pause off-screen / hidden tab to save battery
  useEffect(() => {
    const v = ref.current
    if (!v || still) return
    v.muted = true
    if (v.readyState >= 3) setReady(true)
    let visible = true
    const sync = () => {
      if (userPaused || !visible || document.hidden) v.pause()
      else v.play().catch(() => { /* autoplay blocked: poster stays */ })
    }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync() }, { threshold: .05 })
    if (wrap.current) io.observe(wrap.current)
    document.addEventListener('visibilitychange', sync)
    sync()
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync) }
  }, [still, userPaused])

  const fills = useRef<(HTMLSpanElement | null)[]>([])
  // chapter bar: past scenes full, the current one fills with playback (rAF, no re-render per frame)
  useEffect(() => {
    if (still) return
    let raf = 0
    const tick = () => {
      const v = ref.current
      if (v) {
        const t = v.currentTime
        const k = Math.max(0, t - 0.6)
        const i = Math.floor(k / STEP) % SCENES.length
        const frac = Math.min(1, (k % STEP) / STEP)
        fills.current.forEach((el, j) => { if (el) el.style.transform = `scaleX(${j < i ? 1 : j === i ? frac : 0})` })
        setScene(prev => (prev === i ? prev : i))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [still])

  const S = SCENES[scene]
  const seek = (i: number) => {
    const v = ref.current
    if (!v) return
    v.currentTime = i * STEP + 0.7
    if (!userPaused) v.play().catch(() => {})
  }

  return (<>
    <div ref={wrap} className="absolute inset-0 -z-10 overflow-hidden bg-night" aria-hidden="true">
      {/* poster: shown first, under the video, and alone for reduced motion */}
      <picture>
        <source media="(max-aspect-ratio: 4/5)" srcSet={POSTER_MOBILE} type="image/webp" />
        <source srcSet={POSTER_WEBP} type="image/webp" />
        <img src={POSTER_JPG} alt="" fetchPriority="high" decoding="async"
          className={`hero-media absolute inset-0 size-full object-cover transition-opacity duration-1000 ${ready && !still && !failed ? 'opacity-0' : 'opacity-100'}`} />
      </picture>
      {!still && !failed && (
        <video ref={ref} className={`hero-media hero-zoom absolute inset-0 size-full object-cover transition-opacity duration-1000 ${ready ? 'opacity-100' : 'opacity-0'}`}
          muted loop playsInline autoPlay preload="auto" poster={POSTER_JPG} tabIndex={-1} disablePictureInPicture
          onCanPlay={() => setReady(true)} onPlaying={() => setReady(true)} onLoadedData={() => setReady(true)} onError={() => setFailed(true)}>
          <source src={src} type="video/mp4" />
        </video>
      )}

      {/* legibility: a soft vignette-scrim behind the headline, the nav, and the chapter bar; the footage stays vivid elsewhere */}
      <div className="absolute inset-0 bg-[#030409]/35 sm:bg-[#030409]/[.18]" />
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_0%_100%,rgb(3_4_9/.82)_0%,rgb(3_4_9/.45)_38%,transparent_70%)]" />
      <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-[#030409]/70 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-night to-transparent" />
      <div className="grain absolute inset-0 opacity-[.045] mix-blend-overlay" />
    </div>

    {/* chapter bar: six real-footage scenes; click to jump */}
    {!still && (
      <div className="absolute inset-x-0 bottom-0 z-20">
        <div className="mx-auto flex max-w-7xl items-end gap-4 px-5 pb-6 sm:px-8">
          <nav aria-label="Video scenes" className="grid flex-1 grid-cols-6 gap-2 sm:gap-3">
            {SCENES.map((x, i) => (
              <button key={x.t} type="button" onClick={() => seek(i)} aria-current={i === scene ? 'true' : undefined}
                title={`${x.t}: ${x.s}`} className="group text-left">
                <span className="relative block h-[2px] overflow-hidden rounded-full bg-white/20">
                  <span ref={el => { fills.current[i] = el }} className="absolute inset-0 origin-left scale-x-0 bg-ink" />
                </span>
                <span className={`mt-2.5 flex items-baseline gap-2 text-[11.5px] transition ${i === scene ? 'text-ink' : 'text-ink/45 group-hover:text-ink/80'}`}>
                  <span className="num text-[10.5px] opacity-70">{String(i + 1).padStart(2, '0')}</span>
                  <span className="hidden truncate font-medium lg:inline">{x.t}</span>
                </span>
              </button>
            ))}
          </nav>
          <div className="hidden shrink-0 items-center gap-3 pb-0.5 md:flex" aria-live="off">
            <AnimatePresence mode="wait">
              <motion.span key={scene} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: .3 }}
                className="max-w-[260px] truncate text-right text-[11.5px] text-ink/55">{S.s}</motion.span>
            </AnimatePresence>
            <Link to="/about#credits" className="text-[10.5px] font-medium uppercase tracking-[.14em] text-ink/45 underline-offset-4 transition hover:text-ink hover:underline"
              title="Real footage from Wikimedia Commons, shown for illustration. It is not live footage of Delhi; live readings are beside the headline.">Credits</Link>
          </div>
          <button type="button" onClick={() => setUserPaused(p => !p)} aria-label={userPaused ? 'Play background video' : 'Pause background video'}
            className="grid size-9 shrink-0 place-items-center rounded-full border border-white/20 text-ink/70 transition hover:border-white/50 hover:text-ink">
            {userPaused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          </button>
        </div>
      </div>
    )}
  </>)
}
