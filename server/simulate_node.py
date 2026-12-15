"""Pretend to be the ESP32 node, for testing before the hardware is ready.

  python simulate_node.py --thingspeak      # push to your ThingSpeak channel
  python simulate_node.py --server          # post to the local server's /api/ingest
  python simulate_node.py --server --once   # send a single reading

Readings follow the real Delhi weather and PM2.5 right now, plus sensor noise.
"""
import argparse
import random
import time
from datetime import datetime

from airalert import config, sources  # first: silences a harmless macOS SSL warning

import requests


def one_reading():
    hourly = sources.fetch_hourly(past_days=1, forecast_days=1)
    key = datetime.now().strftime("%Y-%m-%dT%H:00")
    row = next((r for r in hourly if r["time"] == key), hourly[-1])
    pm = row["pm25"] or 60
    ppm = 410 + pm * 2.4 + random.gauss(0, 25)
    return {
        "temperature": round(row["temperature"] + random.gauss(0.8, 0.4), 1),
        "humidity": round(min(100, max(5, row["humidity"] + random.gauss(0, 2.5))), 1),
        "gas_raw": int(min(3300, 600 + ppm * 1.1)),
        "gas_ppm": round(ppm, 1),
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--thingspeak", action="store_true")
    p.add_argument("--server", action="store_true")
    p.add_argument("--url", default=f"http://localhost:{config.PORT}")
    p.add_argument("--interval", type=int, default=60, help="seconds (ThingSpeak free: >= 15)")
    p.add_argument("--once", action="store_true")
    a = p.parse_args()
    if not (a.thingspeak or a.server):
        p.error("choose --thingspeak and/or --server")

    while True:
        r = one_reading()
        print(datetime.now().strftime("%H:%M:%S"), r)
        if a.thingspeak:
            if not config.THINGSPEAK_WRITE_KEY:
                raise SystemExit("Set THINGSPEAK_WRITE_KEY in server/.env")
            resp = requests.get("https://api.thingspeak.com/update", params={
                "api_key": config.THINGSPEAK_WRITE_KEY, "field1": r["temperature"],
                "field2": r["humidity"], "field3": r["gas_raw"], "field4": r["gas_ppm"]}, timeout=15)
            print("  ThingSpeak entry:", resp.text, "(0 = rejected, wait 15 s between updates)")
        if a.server:
            resp = requests.post(a.url + "/api/ingest", json=dict(r, token=config.NODE_API_TOKEN,
                                                                  node_id="simulator"), timeout=15)
            print("  server:", resp.status_code, resp.text.strip())
        if a.once:
            break
        time.sleep(max(15, a.interval))


if __name__ == "__main__":
    main()
