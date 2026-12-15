import { AnimatePresence, motion } from 'motion/react'
import { Baby, Bike, HeartPulse, Home as HomeIcon, PersonStanding, Phone, ShieldCheck, Stethoscope, Users, Wind } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { KindBadge, PageHeader, Panel, Reveal, SectionHead, Skeleton } from '../components/ui'
import { CATEGORIES, categoryOf } from '../lib/aqi'
import { useApi } from '../lib/api'
import type { Live } from '../lib/types'

// Activity guidance: an AIRPULSE summary of the MoHFW / NPCCHH health advisory on air pollution and CPCB health statements.
// It is general guidance, not medical advice.
const ACTIVITY: Record<string, { everyone: string; sensitive: string; mask: string }> = {
  Good: { everyone: 'Enjoy normal outdoor activity.', sensitive: 'Normal activity.', mask: 'Not needed for air pollution.' },
  Satisfactory: { everyone: 'Normal outdoor activity.', sensitive: 'Unusually sensitive people may notice minor discomfort; take breaks if needed.', mask: 'Not usually needed.' },
  Moderate: { everyone: 'Outdoor activity is generally fine; cut back if you feel discomfort.', sensitive: 'People with asthma, lung or heart disease, children and older adults should reduce long or strenuous outdoor exertion.', mask: 'Sensitive groups who must be outdoors for long may consider an N95.' },
  Poor: { everyone: 'Reduce prolonged or heavy outdoor exertion; prefer early afternoon if you must go out.', sensitive: 'Avoid strenuous outdoor activity. Keep medicines (such as inhalers) at hand.', mask: 'An N95 or N99 respirator is advised outdoors, especially for sensitive groups.' },
  'Very Poor': { everyone: 'Avoid prolonged outdoor exertion; move exercise indoors.', sensitive: 'Stay indoors as much as possible and keep activity light.', mask: 'Wear a well-fitted N95/N99 when outdoors. Cloth and surgical masks do not filter fine particles well.' },
  Severe: { everyone: 'Avoid outdoor physical activity. Keep windows closed during the worst hours.', sensitive: 'Remain indoors and keep activity light. Seek medical advice if symptoms appear.', mask: 'Wear a well-fitted N95/N99 for any time outdoors.' },
}

const GROUPS = [
  { icon: Baby, t: 'Children', d: 'Breathe faster and are often outdoors. Move sports and assemblies indoors on Poor or worse days.' },
  { icon: PersonStanding, t: 'Older adults', d: 'More likely to have heart or lung conditions that pollution can worsen.' },
  { icon: HeartPulse, t: 'Pregnant women', d: 'Studies link higher PM2.5 in pregnancy with low birth weight and preterm birth. Limit exposure on high-AQI days.' },
  { icon: Stethoscope, t: 'Heart or lung disease', d: 'Asthma, COPD and heart disease patients should follow their care plan and keep medicines handy.' },
  { icon: Bike, t: 'Outdoor workers', d: 'Delivery riders and traffic police spend hours in traffic. A fitted N95 and breaks away from traffic help.' },
  { icon: Users, t: 'Everyone on Severe days', d: 'At Severe levels, even healthy people can be affected.' },
]

export default function Health() {
  const live = useApi<Live>('/api/live')
  const [aqi, setAqi] = useState(250)
  useEffect(() => { if (live.data?.aqi != null) setAqi(live.data.aqi) }, [live.data?.aqi])
  const cat = categoryOf(aqi)!
  const act = ACTIVITY[cat.name]

  return (
    <>
      <PageHeader scene="health" eyebrow="Health & safety intelligence" title={<>Know what the number <span className="text-cyan">means for you.</span></>}>
        India's Air Quality Index, the official health statements for each category, and practical precautions based on government advisories. General guidance only, not medical advice.
      </PageHeader>

      <div className="mx-auto max-w-7xl space-y-16 px-5 sm:px-8">
        <Panel className="relative overflow-hidden p-6 sm:p-8">
          <motion.div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full blur-3xl" animate={{ background: `${cat.colour}30` }} />
          <div className="relative grid gap-8 lg:grid-cols-[1fr_1.2fr]">
            <div>
              <div className="flex items-center gap-2">
                <div className="eyebrow">Explore the scale</div>
                {live.data && (aqi === live.data.aqi
                  ? <span className="chip !border-cyan/30 !text-cyan"><span className="size-1.5 animate-pulse rounded-full bg-cyan" />Showing live New Delhi AQI</span>
                  : <button onClick={() => setAqi(live.data!.aqi ?? 0)} className="chip hover:text-ink">Back to live New Delhi AQI ({live.data.aqi})</button>)}
              </div>
              <div className="mt-5 flex items-end gap-4">
                <motion.div key={cat.name} initial={{ scale: .9, opacity: .5 }} animate={{ scale: 1, opacity: 1 }} className="h-display num text-8xl" style={{ color: cat.colour, textShadow: `0 0 60px ${cat.colour}55` }}>{aqi}</motion.div>
                <div className="pb-3"><div className="font-display text-2xl font-semibold" style={{ color: cat.colour }}>{cat.name}</div><div className="text-xs text-faint">AQI {cat.range[0]}–{cat.range[1]}</div></div>
              </div>
              <label htmlFor="aqi" className="sr-only">AQI value</label>
              <input id="aqi" type="range" min={0} max={500} value={aqi} onChange={e => setAqi(+e.target.value)} className="mt-6 w-full accent-cyan"
                style={{ background: 'linear-gradient(90deg,#2e9d4f 0 10%,#8cc63f 10% 20%,#f2c12e 20% 40%,#f28c28 40% 60%,#d93636 60% 80%,#7e1f4f 80%)', height: 8, borderRadius: 999, appearance: 'none' }} />
              <div className="mt-2 flex justify-between text-[11px] text-faint num"><span>0</span><span>100</span><span>200</span><span>300</span><span>400</span><span>500</span></div>
              <p className="mt-5 text-[14.5px] leading-relaxed"><span className="text-faint">CPCB health statement: </span>{cat.health}</p>
              {live.data ? <div className="mt-4 flex items-center gap-2 text-[12px] text-faint"><KindBadge kind="model" />Live value: New Delhi, 24-h model estimate</div> : live.loading ? <Skeleton className="mt-4 h-5 w-48" /> : null}
            </div>
            <AnimatePresence mode="wait">
              <motion.div key={cat.name} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: .3 }} className="grid gap-3">
                {[
                  { icon: Users, t: 'Everyone', d: act.everyone },
                  { icon: HeartPulse, t: 'Sensitive groups', d: act.sensitive },
                  { icon: ShieldCheck, t: 'Masks', d: act.mask },
                ].map(x => (
                  <div key={x.t} className="flex gap-4 rounded-2xl border border-line bg-white/[.025] p-4">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl" style={{ background: `${cat.colour}22`, color: cat.colour }}><x.icon className="size-5" /></div>
                    <div><div className="font-semibold">{x.t}</div><p className="mt-0.5 text-[13.5px] leading-relaxed text-dim">{x.d}</p></div>
                  </div>
                ))}
              </motion.div>
            </AnimatePresence>
          </div>
        </Panel>

        <section>
          <SectionHead eyebrow="CPCB National Air Quality Index" title="The six categories">The AQI takes the worst sub-index of the measured pollutants. For particles it uses 24-hour averages; breakpoints below are in µg/m³.</SectionHead>
          <div className="grid gap-3">
            {CATEGORIES.map((c, i) => (
              <Reveal key={c.name} delay={i * .04}>
                <div className="glass glass-hover grid items-center gap-4 p-4 sm:grid-cols-[180px_110px_130px_1fr]" style={{ borderLeft: `4px solid ${c.colour}` }}>
                  <div className="flex items-center gap-3"><span className="size-3 rounded-full" style={{ background: c.colour }} /><span className="font-display text-lg font-semibold">{c.name}</span></div>
                  <div className="num text-sm text-dim">AQI {c.range[0]}–{c.range[1]}</div>
                  <div className="text-[12.5px] text-faint">PM2.5 {c.pm25}<br />PM10 {c.pm10}</div>
                  <div className="text-[13.5px] leading-relaxed text-dim">{c.health}</div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <Reveal>
            <Panel className="h-full p-6">
              <div className="eyebrow mb-3">General precautions</div>
              <h3 className="font-display text-xl font-semibold">On high-pollution days</h3>
              <ul className="mt-4 space-y-3 text-[14px] leading-relaxed text-dim">
                {[
                  [Wind, 'Check the AQI and the forecast before planning time outdoors. In winter, early mornings and late evenings are often the worst hours.'],
                  [PersonStanding, 'Avoid strenuous outdoor exercise when the AQI is Poor or worse; exercise indoors instead.'],
                  [HomeIcon, 'Keep doors and windows closed during the worst hours and ventilate when the air is cleaner. Avoid burning wood, waste, incense or mosquito coils indoors.'],
                  [ShieldCheck, 'If you must be outdoors on Poor or worse days, a well-fitted N95 or N99 respirator filters fine particles. Cloth and surgical masks offer little protection against PM2.5.'],
                  [Bike, 'Prefer public transport or shared rides, and avoid waiting long beside heavy traffic.'],
                ].map(([Icon, t], i) => {
                  const I = Icon as typeof Wind
                  return <li key={i} className="flex gap-3"><I className="mt-0.5 size-4 shrink-0 text-cyan" />{t as string}</li>
                })}
              </ul>
            </Panel>
          </Reveal>
          <Reveal delay={.08}>
            <Panel className="h-full border-red-400/25 p-6">
              <div className="eyebrow mb-3 !text-red-300">When to get help</div>
              <h3 className="font-display text-xl font-semibold">Warning signs</h3>
              <p className="mt-3 text-[14px] leading-relaxed text-dim">Seek medical help promptly for breathlessness, chest pain or tightness, a persistent cough, wheezing, dizziness, unusual tiredness, or irregular heartbeat, especially in children, older adults, pregnant women and people with heart or lung disease.</p>
              <a href="tel:112" className="mt-5 inline-flex items-center gap-3 rounded-2xl border border-red-400/30 bg-red-500/10 px-5 py-3 font-semibold text-red-100 transition hover:bg-red-500/20">
                <Phone className="size-5" />Emergency: call 112 (ambulance 108)
              </a>
              <p className="mt-4 text-[12.5px] text-faint">AIRPULSE gives general guidance and forecasts, not medical advice. Follow your doctor's advice for any condition.</p>
            </Panel>
          </Reveal>
        </section>

        <section>
          <SectionHead eyebrow="Sensitive groups" title="Who needs to be most careful" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {GROUPS.map((g, i) => (
              <Reveal key={g.t} delay={i * .05}>
                <Panel hover className="h-full p-5">
                  <g.icon className="size-5 text-cyan" />
                  <div className="mt-3 font-display text-lg font-semibold">{g.t}</div>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-dim">{g.d}</p>
                </Panel>
              </Reveal>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link to="/alerts" className="btn-glow">Get a warning the evening before</Link>
            <Link to="/forecast" className="btn-ghost">See the 72-hour forecast</Link>
          </div>
        </section>

        <Panel className="p-6 text-[13px] leading-relaxed text-dim">
          <div className="eyebrow mb-3 !text-faint">Sources</div>
          <ul className="space-y-1.5">
            <li>Central Pollution Control Board (2014). <a className="text-sky underline-offset-2 hover:underline" href="https://cpcb.nic.in/National-Air-Quality-Index/" target="_blank" rel="noreferrer">National Air Quality Index</a>: categories, breakpoints and health statements.</li>
            <li>Ministry of Health &amp; Family Welfare, National Programme on Climate Change and Human Health: <a className="text-sky underline-offset-2 hover:underline" href="https://ncdc.mohfw.gov.in/" target="_blank" rel="noreferrer">health advisories on air pollution</a> (precautions, masks, vulnerable groups).</li>
            <li>World Health Organization (2021). <a className="text-sky underline-offset-2 hover:underline" href="https://www.who.int/publications/i/item/9789240034228" target="_blank" rel="noreferrer">Global Air Quality Guidelines</a>.</li>
            <li>The activity and mask guidance by category is an AIRPULSE summary of these sources, written in plain language.</li>
          </ul>
        </Panel>
      </div>
    </>
  )
}
