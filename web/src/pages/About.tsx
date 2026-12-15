import { motion } from 'motion/react'
import { ArrowRight, BrainCircuit, Cpu, Database, FileText, Radio, Send, Server } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Counter, PageHeader, Panel, Reveal, SectionHead, Skeleton } from '../components/ui'
import { useApi } from '../lib/api'
import { fmtTime } from '../lib/format'

type Team = { team_name: string; college: string; members: { name: string; usn: string; role: string }[] }
type Node = { source: string; readings: { ts: string; temperature: number | null; humidity: number | null; gas_ppm: number | null }[] }

const STATS = [
  { v: 82.2, d: 1, u: 'µg/m³', l: "New Delhi's annual PM2.5 in 2025", s: '16× the WHO guideline of 5 µg/m³ · IQAir World Air Quality Report 2025' },
  { v: 12000, d: 0, u: '', l: 'deaths a year in Delhi linked to PM2.5', s: 'about 1 in 9 deaths · Lancet Planetary Health, 2024' },
  { v: 8.2, d: 1, u: 'years', l: 'of life lost by an average Delhi resident', s: 'Air Quality Life Index 2025, EPIC, University of Chicago' },
  { v: 5, d: 0, u: 'of 14', l: '"severe" episodes forecast in 2024–25', s: 'CEEW, "How Well Can Delhi Predict Air Quality?" (Oct 2025)' },
]

const FOOTAGE = [
  ['Sunrise', 'Hyperlapse of cloud inversion at Mam Tor, Peak District, UK', 'Mohammad Usaid Abbasi', 'CC BY 3.0', 'https://commons.wikimedia.org/wiki/File:Hyperlapse_of_cloud_inversion_at_Mam_Tor,_Peak_District_National_Park,_England,_United_Kingdom.webm'],
  ['Aerial city', 'Every angle of downtown Chicago captured by drone (4K)', 'Neil Narain (Life with Neil)', 'CC BY 3.0', 'https://commons.wikimedia.org/wiki/File:EVERY_ANGLE_OF_DOWNTOWN_CHICAGO_CAPTURED_BY_DRONE!.webm'],
  ['Thunderstorm', 'Time Lapse of Thunderstorms (Weld County, Colorado)', 'Sean Korbitz', 'CC BY 3.0', 'https://commons.wikimedia.org/wiki/File:Time_Lapse_of_Thunderstorms.webm'],
  ['Heavy rain', 'Raindrops on a window, Radevormwald', 'Frank Vincentz', 'CC BY-SA 3.0', 'https://commons.wikimedia.org/wiki/File:Radevormwald_-_Raindrops_on_a_window_08_(1)_ies.webm'],
  ['Dense fog', 'Drone video of foggy Vetla village, Estonia', 'Sillerkiil', 'CC0', 'https://commons.wikimedia.org/wiki/File:Drone_video_of_foggy_Vetla_village_in_Estonia.ogv'],
  ['The atmosphere', 'Jeff’s Earth (4K), Earth seen from the International Space Station', 'Jeff Williams, NASA', 'Public domain', 'https://commons.wikimedia.org/wiki/File:Jeff%E2%80%99s_Earth_-_4K.webm'],
  ['Wildfire smoke (Health page)', 'Calgary smoky skies, 22 July 2024', 'InOldNews, Katherine KY Cheng', 'CC BY 2.0', 'https://commons.wikimedia.org/wiki/File:Calgary_smoky_skies_2024_07_22.webm'],
  ['Clouds at dusk (Alerts page)', 'Second Glow, sunset timelapse', 'John Fowler', 'CC BY 2.0', 'https://commons.wikimedia.org/wiki/File:Second_Glow_(video).webm'],
  ['Mountain sunrise (About page)', 'Sunrise timelapse, Thornton Hollow Overlook, Shenandoah NP', 'N. Lewis, US National Park Service', 'Public domain', 'https://commons.wikimedia.org/wiki/File:Sunrise_Timelapse_(30174294051).webm'],
]

const FLOW = [
  { icon: Radio, t: 'Sense', d: 'ESP32 node with MQ-135 gas and DHT22 sensors posts every minute to ThingSpeak.' },
  { icon: Database, t: 'Combine', d: 'Open-Meteo CAMS air quality (6 pollutants), weather forecasts and ERA5 history; optional OpenWeather and OpenAQ.' },
  { icon: BrainCircuit, t: 'Predict', d: 'Gradient-boosting models for 6–72 h, plus a transparent points rule for the 8 PM warning.' },
  { icon: Send, t: 'Alert', d: 'English + Hindi messages by WhatsApp, SMS, email or Telegram, tailored to riders, police and teachers.' },
]

const IDEAS = [
  ['Campus Air Node', 'ESP32 + MQ-135 + DHT22 → ThingSpeak, with AQI and weather data', true],
  ['"Tomorrow\'s Air" light', 'Green / yellow / red light for the next day', true],
  ['8 PM WhatsApp / SMS alert', 'Calm wind + cold night + high AQI → "poor air likely tomorrow"', true],
  ['Smog Trap Detector', 'Ground and rooftop sensors detect a temperature inversion', false],
  ['Smart Mask Band', 'Wristband vibrates when PM crosses a safe limit', false],
  ['School Alert System', 'Night-before message so assembly and sports move indoors', false],
  ['Balcony Sensor Network', "Residents' cheap nodes build a street-level map", false],
  ['Traffic Police Duty Alert', 'Night-before alert for N95 masks and shorter shifts', false],
] as const

const REFS = [
  'IQAir (2026). World Air Quality Report 2025.',
  'Lancet Planetary Health (2024). Short-term PM2.5 exposure and daily mortality in 10 Indian cities, 2008–2019.',
  'EPIC, University of Chicago (2025). Air Quality Life Index 2025 update.',
  'Vaishali, Verma G., Das R.M. (2023). Influence of Temperature and Relative Humidity on PM2.5 Concentration over Delhi. MAPAN. doi:10.1007/s12647-023-00656-8',
  'Balyan P., Kumar A., Dhaka S.K. (2026). Coupled Emission–Meteorology Controls on Early-Winter PM2.5 in Delhi-NCR. EGU26-672.',
  'Ignatious S.M., Rafiuddin M. (2025). How Well Can Delhi Predict Air Quality? CEEW Issue Brief.',
  'In-utero exposure to PM2.5 and adverse birth outcomes in India (2025). PLOS Global Public Health. doi:10.1371/journal.pgph.0003798',
  'Copernicus Atmosphere Monitoring Service (CAMS) global forecasts; ERA5 reanalysis (ECMWF), via Open-Meteo.',
  'CPCB (2014). National Air Quality Index.',
]

export default function About() {
  const team = useApi<Team>('/api/team')
  const node = useApi<Node>('/api/node', 60_000)
  const last = node.data?.readings.at(-1)
  const members = (team.data?.members ?? []).filter(m => m.name)
  const nodeName: Record<string, string> = { thingspeak: 'Live from ThingSpeak', direct: 'Live, uploaded directly', simulated: 'Demo: simulated readings (no node connected yet)', none: 'No node connected' }

  return (
    <>
      <PageHeader scene="about" eyebrow="About the project" title={<>Why we built <span className="text-cyan">AIRPULSE.</span></>}>
        Delhi NCR breathes some of the most polluted air on Earth, and people get almost no warning about tomorrow. AIRPULSE (Project P46) couples weather and pollution data to see bad-air days coming and tell people the evening before.
      </PageHeader>

      <div className="mx-auto max-w-7xl space-y-20 px-5 sm:px-8">
        <section id="research">
          <div className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {STATS.map((s, i) => (
              <Reveal key={i} delay={i * .05} className="bg-night p-6">
                <div className="h-display text-4xl"><Counter value={s.v} decimals={s.d} /> <span className="text-base text-dim">{s.u}</span></div>
                <div className="mt-2 font-medium">{s.l}</div>
                <div className="mt-1 text-[12px] text-faint">{s.s}</div>
              </Reveal>
            ))}
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              ['Arjun, delivery rider', '8–10 hours a day on a bike. Riders in Ghaziabad breathed about 180 µg/m³ PM2.5 on the job (Atmospheric Pollution Research, 2023).'],
              ['Suresh, traffic police', '8-hour shifts at a junction. 1 in 3 Delhi traffic police were found with severe respiratory illness in a hospital camp (BLK Hospital, 2019).'],
              ['Priya, pregnant teacher', 'Outdoor assembly in smog. Every 10 µg/m³ more PM2.5 in pregnancy is linked to +12% preterm births (PLOS Global Public Health, 2025).'],
            ].map(([t, d], i) => (
              <Reveal key={t} delay={i * .06}><Panel hover className="h-full p-5"><div className="font-display text-lg font-semibold">{t}</div><p className="mt-2 text-[13.5px] leading-relaxed text-dim">{d}</p></Panel></Reveal>
            ))}
          </div>
          <Panel className="mt-5 p-6">
            <div className="eyebrow mb-2">Problem statement</div>
            <p className="text-[16px] leading-relaxed">How might we help delivery executives, traffic police officers and pregnant women in Delhi NCR get an early warning before a poor-air day, going from <b>0 hours</b> of advance warning (AQI apps show only today's value) to <b className="text-cyan">24 hours</b>?</p>
          </Panel>
        </section>

        <section id="method">
          <SectionHead eyebrow="How it works" title="From sensor to warning in four steps" />
          <div className="relative grid gap-4 md:grid-cols-4">
            <div className="absolute left-0 right-0 top-12 hidden h-px bg-gradient-to-r from-transparent via-cyan/40 to-transparent md:block" />
            {FLOW.map((f, i) => (
              <Reveal key={f.t} delay={i * .1}>
                <Panel hover className="relative h-full p-5">
                  <div className="grid size-12 place-items-center rounded-2xl border border-cyan/30 bg-cyan/10 text-cyan"><f.icon className="size-5" /></div>
                  <div className="mt-4 text-[11px] text-faint num">0{i + 1}</div>
                  <div className="font-display text-xl font-semibold">{f.t}</div>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-dim">{f.d}</p>
                </Panel>
              </Reveal>
            ))}
          </div>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <Panel className="p-6 text-[14px] leading-relaxed text-dim">
              <div className="mb-2 flex items-center gap-2 font-semibold text-ink"><Server className="size-4 text-cyan" />Architecture</div>
              Python backend (Flask, pandas, scikit-learn) with a REST API; React + TypeScript front end (Vite, Tailwind, Motion, Recharts, Leaflet). The trained models, metrics and the 4-year dataset are saved in <code className="text-sky">server/data/ml/</code> and retrained with <code className="text-sky">python cli.py train</code>.
            </Panel>
            <Panel className="p-6 text-[14px] leading-relaxed text-dim">
              <div className="mb-2 flex items-center gap-2 font-semibold text-ink"><FileText className="size-4 text-cyan" />Honesty rules</div>
              Every value is labelled observed, model estimate or forecast. Station readings appear only from real stations (OpenAQ). Model accuracy comes from an untouched test period. Correlation is never presented as proof of cause.
            </Panel>
          </div>
        </section>

        <section id="hardware" className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <div>
            <SectionHead eyebrow="Hardware" title="The ₹1,200 campus air node">ESP32 microcontroller, MQ-135 gas sensor, DHT22 temperature and humidity sensor, and an RGB "Tomorrow's Air" light that shows the next day's forecast.</SectionHead>
            <Panel className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead className="text-[11.5px] uppercase tracking-wider text-faint"><tr className="border-b border-line"><th className="px-5 py-3 text-left font-medium">Part</th><th className="px-5 py-3 text-left font-medium">ESP32 pin</th><th className="px-5 py-3 text-right font-medium">≈ ₹</th></tr></thead>
                <tbody className="text-dim">
                  {[['ESP32 DevKit V1', '—', 400], ['MQ-135 gas sensor (via 10k/20k divider)', 'GPIO34', 150], ['DHT22 temperature + humidity', 'GPIO4', 250], ['RGB LED + 220 Ω resistors', 'GPIO25/26/27', 20], ['0.96" OLED (optional)', 'I2C 21/22', 200], ['Breadboard, wires, 5 V adapter, enclosure', '—', 370]].map(([a, b, c]) => (
                    <tr key={a as string} className="border-b border-line/60"><td className="px-5 py-2.5">{a}</td><td className="num px-5 py-2.5">{b}</td><td className="num px-5 py-2.5 text-right">{c}</td></tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>
          <Panel className="self-end p-6">
            <div className="flex items-center gap-2"><Cpu className="size-4 text-cyan" /><span className="font-semibold">Node status</span>
              <span className="chip ml-auto">{node.data ? nodeName[node.data.source] ?? node.data.source : '…'}</span></div>
            {!node.data ? <Skeleton className="mt-4 h-24" /> : (
              <div className="mt-5 grid grid-cols-3 gap-3">
                {[['Temperature', last?.temperature, '°C'], ['Humidity', last?.humidity, '%'], ['Gas (CO₂-eq)*', last?.gas_ppm != null ? Math.round(last.gas_ppm) : null, 'ppm']].map(([k, v, u]) => (
                  <motion.div key={k as string} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl bg-white/[.03] p-4 text-center">
                    <div className="num text-2xl">{v ?? '—'}</div><div className="text-[11.5px] text-faint">{k} {u}</div>
                  </motion.div>
                ))}
              </div>
            )}
            <p className="mt-4 text-[12px] leading-relaxed text-faint">*The MQ-135 senses gases, not particles: we use it as a local trend signal, not a certified PM reading. {last && `Last reading ${fmtTime(last.ts.slice(0, 16))}.`} Build guide: hardware/WIRING.md · virtual circuit: firmware/wokwi/.</p>
          </Panel>
        </section>

        <section id="team">
          <SectionHead eyebrow="Team" title={team.data?.team_name || 'The P46 team'}>Project P46 · Disaster Management · Rapid Prototyping for Engineering{team.data?.college ? ` · ${team.data.college}` : ''}</SectionHead>
          {members.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {members.map(m => (
                <Panel key={m.name} hover className="flex items-center gap-4 p-5">
                  <div className="grid size-12 shrink-0 place-items-center rounded-full border border-cyan/30 bg-cyan/10 font-display text-lg font-bold text-cyan">{m.name[0]}</div>
                  <div><div className="font-semibold">{m.name}</div><div className="text-[12.5px] text-faint">{[m.role, m.usn].filter(Boolean).join(' · ')}</div></div>
                </Panel>
              ))}
            </div>
          ) : <Panel className="p-5 text-sm text-dim">Team names are added from the <a className="text-sky hover:underline" href="/admin">admin page</a>.</Panel>}

          <div className="mt-10">
            <div className="eyebrow mb-4">Crazy 8 · eight ideas, three combined</div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {IDEAS.map(([t, d, chosen], i) => (
                <div key={t} className={`rounded-2xl border p-4 text-[13px] ${chosen ? 'border-cyan/40 bg-cyan/[.06]' : 'border-line bg-white/[.02]'}`}>
                  <div className="font-semibold">{i + 1} · {t}</div><div className="mt-1 text-dim">{d}</div>
                  {chosen && <div className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-cyan">In the prototype</div>}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 grid gap-3 md:grid-cols-4">
            {[['Week 1 · Build', 'Node firmware; live data to ThingSpeak'], ['Week 2 · Combine', 'AQI and weather APIs; dashboard'], ['Week 3 · Predict & alert', 'Warning rule, ML forecaster, 8 PM alerts'], ['Week 4 · Test', 'Compare the node with CPCB; pilot with riders, police and teachers']].map(([t, d], i) => (
              <div key={t} className="border-t-2 pt-4" style={{ borderColor: i < 3 ? '#3ee0ff' : 'rgb(148 197 255 / .2)' }}>
                <div className="font-display font-semibold">{t}</div><div className="mt-1 text-[13px] text-dim">{d}</div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <SectionHead eyebrow="References" title="Sources" />
          <ol className="list-decimal space-y-2 pl-5 text-[13.5px] leading-relaxed text-dim">{REFS.map(r => <li key={r}>{r}</li>)}</ol>
          <div id="credits" className="mt-10">
            <div className="eyebrow mb-2">Footage credits</div>
            <p className="mb-4 max-w-3xl text-[13px] leading-relaxed text-dim">The homepage video and the page-header backgrounds are edits of real clips from Wikimedia Commons, used to illustrate weather and air conditions. They are not live footage of Delhi: each caption says where the clip was filmed. The edited videos are shared under CC BY-SA 4.0.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {FOOTAGE.map(([scene, title, author, lic, url]) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-line bg-white/[.02] p-3 text-[12.5px] transition hover:border-cyan/40">
                  <div className="font-semibold text-ink">{scene}</div>
                  <div className="mt-0.5 text-dim">{title}</div>
                  <div className="mt-1 text-faint">{author} · {lic}</div>
                </a>
              ))}
            </div>
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/report" className="btn-glow"><FileText className="size-4" />Download today's report</a>
            <Link to="/model" className="btn-ghost">Model evaluation <ArrowRight className="size-4" /></Link>
          </div>
        </section>
      </div>
    </>
  )
}
