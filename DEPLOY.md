# Putting the AIRPULSE website online

The website runs on your laptop with `cd server && ./run.sh` → http://localhost:5050.
To give it a public address anyone can open, use one of these.

## Option A: Render (free, permanent link, about 10 minutes)

1. Put the `AirAlert-P46` folder on GitHub (include `web/`; leave out `web/node_modules`) (a private repo is fine).
2. Sign in at https://render.com with GitHub → **New → Blueprint** → pick the repo.
   `render.yaml` sets everything up: it installs Python packages, builds the React site and trains the models.
3. When asked, fill in:
   * `ADMIN_PASSWORD`: a strong password (required, since the site is public)
   * `PUBLIC_URL`: your site address (e.g. `https://airpulse-p46.onrender.com`), so each alert carries the person's "settings / stop" link
   * `OPENWEATHER_API_KEY`: optional, adds OpenWeather as a second source
   * `OPENAQ_API_KEY`: optional, adds real CPCB station readings to the map
   * `TELEGRAM_BOT_TOKEN`, `SMTP_USER`, `SMTP_PASSWORD`: optional, for real alerts
4. Deploy. You get a link like `https://airpulse-p46.onrender.com`.

**Know the free tier's limits:**
* The site sleeps after 15 minutes without visitors, and the first visit then takes about 30 s.
  **While asleep, the 8 PM alert does not run.** For reliable alerts, use a paid instance
  (about $7 a month), or keep the laptop version running for the pilot.
  A free uptime pinger (e.g. UptimeRobot hitting `/healthz` every 10 min) keeps it awake.
* The disk is wiped on every redeploy: subscribers and the alert log reset. For a demo that's fine.
  For a real pilot, use a paid instance with a Render disk (e.g. mounted at `/var/data`) and set the environment variable
  `STORAGE_DIR=/var/data`. Subscribers, the team list and the alert log are then kept across deploys.

## Option B: share your laptop for the demo (2 minutes, no account needed)

With `./run.sh` running, in a second terminal:

```bash
# Cloudflare quick tunnel (install: brew install cloudflared)
cloudflared tunnel --url http://localhost:5050
```

It prints a public `https://….trycloudflare.com` link that works until you close it. **Set
`ADMIN_PASSWORD` in `.env` first**, because anyone with the link can reach the admin login.

## Option C: same Wi-Fi only

Phones on the same network can open `http://<your laptop IP>:5050`. The address is printed when the
server starts and shown under the QR code on the Live forecast page. College Wi-Fi often blocks this;
use your phone's hotspot.

## Before going public: checklist

- [ ] `ADMIN_PASSWORD` changed from the default
- [ ] At least one channel connected (email is the easiest free one: Gmail + App Password)
- [ ] Team names added on `/admin`
- [ ] Sign up yourself on `/subscribe`, and press **Send test alert** on `/admin`
