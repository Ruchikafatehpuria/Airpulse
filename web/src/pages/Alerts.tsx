import { AnimatePresence, motion } from 'motion/react'
import { Bell, CheckCircle2, Copy, Loader2, Mail, MessageCircle, Send, Smartphone } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { ErrorState, PageHeader, Panel, Skeleton } from '../components/ui'
import { getJSON, postJSON, useApi } from '../lib/api'

type Info = { channels: Record<string, boolean>; telegram_bot: string | null; subscribers: number; demo_mode: boolean }
type Fc = { target_date: string; level: string; colour: string; headline: string; expected_aqi: number | null; expected_category: string | null }
type SubRes = { ok: boolean; new: boolean; contact: string; channel_ready: boolean; welcome: string | null; manage_url: string }

const GROUPS = [
  { k: 'rider', t: 'Delivery rider / commuter' }, { k: 'police', t: 'Traffic police' },
  { k: 'teacher', t: 'Teacher / pregnant' }, { k: 'general', t: 'General public' },
]
const CHANNELS = [
  { k: 'whatsapp', t: 'WhatsApp', icon: MessageCircle, label: 'WhatsApp number', ph: '98765 43210', type: 'tel' },
  { k: 'sms', t: 'SMS', icon: Smartphone, label: 'Mobile number', ph: '98765 43210', type: 'tel' },
  { k: 'email', t: 'Email', icon: Mail, label: 'Email address', ph: 'you@example.com', type: 'email' },
  { k: 'telegram', t: 'Telegram', icon: Send, label: '', ph: '', type: 'text' },
]
const LEVELS = [
  { k: 'MODERATE', t: 'Moderate or worse', d: 'More messages; for asthma or pregnancy' },
  { k: 'POOR', t: 'Poor or worse', d: 'Recommended' },
  { k: 'SEVERE', t: 'Severe only', d: 'Fewest messages' },
]

function Choice({ name, value, checked, onChange, title, sub }: { name: string; value: string; checked: boolean; onChange: (v: string) => void; title: string; sub?: string }) {
  return (
    <label className={`relative flex cursor-pointer flex-col rounded-2xl border p-3.5 transition ${checked ? 'border-cyan/60 bg-cyan/[.08]' : 'border-line bg-white/[.02] hover:border-line hover:bg-white/[.04]'}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="peer sr-only" />
      <span className="text-[14px] font-semibold">{title}</span>
      {sub && <span className="mt-0.5 text-[12px] text-faint">{sub}</span>}
      <span className="pointer-events-none absolute inset-0 rounded-2xl peer-focus-visible:ring-2 peer-focus-visible:ring-cyan" />
    </label>
  )
}

/** The real preview message, shown after a short "typing" beat. */
function Bubble({ text }: { text: string }) {
  const [typing, setTyping] = useState(true)
  useEffect(() => { const t = setTimeout(() => setTyping(false), 900); return () => clearTimeout(t) }, [])
  return typing ? (
    <div className="inline-flex gap-1 rounded-2xl rounded-tl-sm bg-[#1d1f3d] px-4 py-3.5" aria-label="Loading message">
      {[0, 1, 2].map(i => <motion.span key={i} className="size-1.5 rounded-full bg-ink/60" animate={{ y: [0, -3, 0] }} transition={{ duration: .7, repeat: Infinity, delay: i * .12 }} />)}
    </div>
  ) : (
    <motion.div initial={{ opacity: 0, y: 8, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: .45, ease: [0.16, 1, 0.3, 1] }}
      className="origin-top-left whitespace-pre-wrap rounded-2xl rounded-tl-sm bg-[#1d1f3d] p-3.5 text-[13px] leading-relaxed text-ink">{text}</motion.div>
  )
}

export default function Alerts() {
  const info = useApi<Info>('/api/info')
  const fc = useApi<Fc>('/api/forecast')
  const [name, setName] = useState('')
  const [group, setGroup] = useState(() => localStorage.getItem('airpulse-group') || 'rider')
  const [channel, setChannel] = useState('whatsapp')
  const [level, setLevel] = useState('POOR')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<SubRes | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [stopTo, setStopTo] = useState('')
  const [stopMsg, setStopMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    localStorage.setItem('airpulse-group', group)
    getJSON<{ message: string }>(`/api/alerts/preview?group=${group}`).then(d => setPreview(d.message)).catch(() => setPreview(null))
  }, [group])

  const ch = CHANNELS.find(c => c.k === channel)!
  const ready = info.data?.channels[channel]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // check here first so mistakes get a friendly message without a failed request
    const t = to.trim()
    if (!name.trim()) { setErr('Please enter your name.'); return }
    if (ch.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) { setErr('Please enter a valid email address.'); return }
    if (ch.type === 'tel' && t.replace(/\D/g, '').length < 10) { setErr('Please enter a 10-digit mobile number (or include your country code).'); return }
    setBusy(true); setErr(null)
    try {
      setDone(await postJSON<SubRes>('/api/subscribe', { name, group, channel, to, min_level: level }))
      setName(''); setTo('')
    } catch (x) { setErr(x instanceof Error ? x.message : 'Something went wrong.') }
    finally { setBusy(false) }
  }
  const stop = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const d = await postJSON<{ removed: number }>('/api/unsubscribe', { to: stopTo })
      setStopMsg({ ok: d.removed > 0, t: d.removed ? "Done. You won't get any more alerts." : "We couldn't find that number or email in our list." })
    } catch (x) { setStopMsg({ ok: false, t: x instanceof Error ? x.message : 'Something went wrong.' }) }
  }

  return (
    <>
      <PageHeader scene="alerts" eyebrow="8 PM early warning" title={<>Know tomorrow's air, <span className="text-cyan">tonight.</span></>}>
        One message the evening before a bad-air day, in English and Hindi, with advice for your work. Free, and you can stop any time.
      </PageHeader>

      <div className="mx-auto grid max-w-7xl items-start gap-10 px-5 pt-16 sm:px-8 lg:grid-cols-[1.1fr_.9fr]">
        <Panel className="p-6 sm:p-10">
          <AnimatePresence mode="wait">
            {done ? (
              <motion.div key="done" initial={{ opacity: 0, scale: .97 }} animate={{ opacity: 1, scale: 1 }} className="text-center">
                <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: .1 }} className="mx-auto grid size-16 place-items-center rounded-full bg-teal/15 text-teal"><CheckCircle2 className="size-8" /></motion.div>
                <h2 className="h-display mt-5 text-3xl">{done.new ? "You're subscribed" : 'Your details are updated'}</h2>
                <p className="mx-auto mt-3 max-w-md text-dim">
                  {done.channel_ready ? (done.welcome === 'sent' ? `A welcome message is on its way to ${done.contact}.` : `Saved for ${done.contact}. The welcome message could not be sent just now.`)
                    : `Saved for ${done.contact}. Sending on ${ch.t} starts once the team connects it on the server.`}
                </p>
                <div className="mx-auto mt-6 max-w-lg rounded-2xl border border-line bg-white/[.03] p-4 text-left">
                  <div className="text-[12.5px] text-faint">Your private settings link: change your group or alert level, pause, or stop. Save it.</div>
                  <div className="mt-2 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-lg bg-night px-3 py-2 text-[12.5px] text-sky">{done.manage_url}</code>
                    <button className="chip hover:text-ink" onClick={async () => { await navigator.clipboard.writeText(done.manage_url).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1800) }}>
                      <Copy className="size-3.5" />{copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <div className="mt-6 flex justify-center gap-3"><a className="btn-glow" href={done.manage_url}>Open settings</a><button className="btn-ghost" onClick={() => setDone(null)}>Add someone else</button></div>
              </motion.div>
            ) : (
              <motion.form key="form" onSubmit={submit} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-9" noValidate>
                <div>
                  <label htmlFor="name" className="step-l"><span className="num">01</span>Your name</label>
                  <input id="name" className="field" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Arjun" autoComplete="given-name" maxLength={60} />
                </div>
                <fieldset>
                  <legend className="step-l"><span className="num">02</span>I am a…</legend>
                  <div className="grid grid-cols-2 gap-2.5">{GROUPS.map(g => <Choice key={g.k} name="group" value={g.k} checked={group === g.k} onChange={setGroup} title={g.t} />)}</div>
                </fieldset>
                <fieldset>
                  <legend className="step-l"><span className="num">03</span>Send my alert by</legend>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {CHANNELS.map(c => <Choice key={c.k} name="channel" value={c.k} checked={channel === c.k} onChange={setChannel} title={c.t}
                      sub={info.data ? (c.k === 'telegram' ? (info.data.telegram_bot ? 'Via our bot' : 'Not connected yet') : info.data.channels[c.k] ? 'Ready' : 'Saved; sending soon') : '…'} />)}
                  </div>
                </fieldset>
                {channel === 'telegram' ? (
                  <div className="rounded-2xl border border-line bg-white/[.03] p-4 text-sm text-dim">
                    {info.data?.telegram_bot ? <>Open <a className="text-sky hover:underline" href={info.data.telegram_bot} target="_blank" rel="noreferrer">our Telegram bot</a>, tap <b>Start</b> and pick your group. Send <b>/stop</b> any time.</>
                      : 'The Telegram bot is not connected on this server yet. Choose another channel, or ask the team to add a TELEGRAM_BOT_TOKEN.'}
                  </div>
                ) : (<>
                  <fieldset>
                    <legend className="step-l"><span className="num">04</span>Alert me when tomorrow looks</legend>
                    <div className="grid gap-2.5 sm:grid-cols-3">{LEVELS.map(l => <Choice key={l.k} name="level" value={l.k} checked={level === l.k} onChange={setLevel} title={l.t} sub={l.d} />)}</div>
                  </fieldset>
                  <div>
                    <label htmlFor="to" className="step-l"><span className="num">05</span>{ch.label}</label>
                    <input id="to" className="field" type={ch.type} inputMode={ch.type === 'tel' ? 'tel' : 'email'} value={to} onChange={e => setTo(e.target.value)} placeholder={ch.ph} autoComplete={ch.type === 'tel' ? 'tel' : 'email'} />
                    <p className="mt-1.5 text-[12px] text-faint">{ch.type === 'tel' ? 'Indian 10-digit number, or include your country code.' : "We'll only use it for these alerts."}</p>
                  </div>
                  {err && <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/[.07] px-4 py-3 text-sm text-red-100">{err}</div>}
                  <button className="btn-glow magnetic" disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Bell className="size-4" />}Subscribe</button>
                  {ready === false && <p className="text-[12px] text-faint">{ch.t} isn't connected on this server yet; your sign-up is saved and sending starts once it is.</p>}
                </>)}
                <p className="text-[12px] text-faint">We store only your name, group and contact to send these alerts, and never share them.</p>
              </motion.form>
            )}
          </AnimatePresence>
        </Panel>

        <div className="space-y-8 lg:sticky lg:top-24">
          <div className="border-t border-line pt-6">
            <div className="eyebrow mb-4">Tomorrow</div>
            {fc.error ? <ErrorState message={fc.error} onRetry={fc.reload} /> : !fc.data ? <Skeleton className="h-16" /> : (
              <div>
                <div className="h-display text-[clamp(30px,3vw,44px)] leading-[1.05]"><span className="mr-3 inline-block size-3.5 -translate-y-1.5 rounded-full" style={{ background: fc.data.colour }} />{fc.data.headline}</div>
                <div className="mt-3 text-[13px] text-dim">{fc.data.target_date}{fc.data.expected_aqi ? ` · expected AQI about ${fc.data.expected_aqi} (${fc.data.expected_category})` : ''} · tomorrow-warning rule</div>
              </div>
            )}
          </div>
          <div className="phone-float mx-auto w-full max-w-sm rounded-[2.2rem] border border-line bg-deep p-3 shadow-[0_40px_80px_-40px_rgba(0,0,0,.9)]">
            <div className="flex items-center gap-2.5 rounded-t-[1.7rem] bg-navy px-4 py-3">
              <div className="grid size-8 place-items-center rounded-full bg-cyan/15 text-cyan"><Bell className="size-4" /></div>
              <div><div className="text-sm font-semibold">AIRPULSE</div><div className="text-[10.5px] text-faint">today, 20:00</div></div>
            </div>
            <div className="min-h-[300px] rounded-b-[1.7rem] bg-[#0b0c1c] p-4">
              {preview ? <Bubble key={group + preview.length} text={preview} /> : <Skeleton className="h-60" />}
            </div>
          </div>
          <p className="text-center text-[12px] text-faint">This is the real message for tomorrow, for the group you pick.</p>
        </div>
      </div>

      <section id="stop" className="mx-auto mt-16 max-w-7xl px-5 sm:px-8">
        <Panel className="flex flex-wrap items-end gap-4 p-6">
          <div className="min-w-[240px] flex-1">
            <h2 className="h-display text-3xl">Stop alerts</h2>
            <p className="mt-1 text-[13.5px] text-dim">Enter the number or email you signed up with. On Telegram, send /stop to the bot.</p>
          </div>
          <form onSubmit={stop} className="flex w-full max-w-md gap-2">
            <label htmlFor="stop-to" className="sr-only">Number or email</label>
            <input id="stop-to" className="field" value={stopTo} onChange={e => setStopTo(e.target.value)} placeholder="Number or email" />
            <button className="btn-ghost shrink-0">Stop</button>
          </form>
          {stopMsg && <div role="status" className={`w-full text-sm ${stopMsg.ok ? 'text-teal' : 'text-amber'}`}>{stopMsg.t}</div>}
        </Panel>
      </section>
    </>
  )
}
