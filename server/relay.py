"""Data relay: record the Open-Meteo answers the website needs and save them to one JSON file.

Run every 30 minutes by .github/workflows/data-relay.yml, which publishes the file on the
`relay` branch. When Open-Meteo refuses the hosted server (shared hosting addresses often hit
its daily limit), the server reads the identical answer from that file instead.

    python relay.py out/openmeteo.json
"""
import json
import sys
from datetime import datetime
from pathlib import Path

from airalert import backtest, dataset, intel, sources


def main(out):
    sources.RECORD = {}
    jobs = [
        ("forecast engine", lambda: sources.fetch_hourly(past_days=2, forecast_days=4)),
        ("ML model inputs", lambda: dataset.recent_and_forecast()),
        ("12 NCR places", lambda: intel._fetch_locations(intel.LOCATIONS)),
    ] + [(f"back-test {d} days", lambda d=d: sources.fetch_hourly(past_days=d + 2, forecast_days=1))
         for d in sorted({30, 60, 90, backtest.run.__defaults__[0]})]
    failed = []
    for name, job in jobs:
        try:
            job()
            print(f"ok    {name}")
        except Exception as exc:  # keep going; report at the end
            failed.append(name)
            print(f"FAIL  {name}: {exc}")
    if failed:
        # Publish nothing rather than a partial file: the last good file stays online.
        sys.exit(f"{len(failed)} source(s) failed; not publishing.")
    doc = {"generated_at": datetime.utcnow().isoformat(timespec="seconds") + "Z",
           "entries": sources.RECORD}
    path = Path(out)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":")))
    print(f"saved {len(sources.RECORD)} answers, {path.stat().st_size // 1024} KB -> {path}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "out/openmeteo.json")
