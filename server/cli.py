"""Command-line tools.

  python cli.py forecast            # print tomorrow's forecast with reasons
  python cli.py alert               # send alerts now (only if level >= ALERT_MIN_LEVEL)
  python cli.py alert --force       # send a test alert whatever the level
  python cli.py preview rider       # show the message a group would get
  python cli.py backtest --days 60  # check the rule against real past data
  python cli.py train [--refresh]   # (re)train the ML forecaster; --refresh re-downloads history
"""
import argparse
import json

from airalert import alerts, backtest, engine


def show_forecast(fc):
    print(f"\n{fc['location']['name']} | forecast for {fc['target_date']} | node data: {fc['node_source']}")
    print(f">>> {fc['headline'].upper()}  [{fc['level']}, score {fc['score']}/{fc['max_score']}]")
    if fc.get("expected_aqi"):
        print(f"    Expected AQI ~{fc['expected_aqi']} ({fc['expected_category']})")
    print("\n  Factor                  Value          Points")
    for r in fc["reasons"]:
        val = "-" if r["value"] is None else f"{r['value']} {r['unit']}".strip()
        print(f"  {r['factor']:<23} {val:<14} {r['points']}/{r['max']}")
    print()


def main():
    p = argparse.ArgumentParser(description="AirAlert P46 tools")
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("forecast")
    f.add_argument("--json", action="store_true")
    a = sub.add_parser("alert")
    a.add_argument("--force", action="store_true")
    pv = sub.add_parser("preview")
    pv.add_argument("group", nargs="?", default="general",
                    choices=["general", "rider", "police", "teacher"])
    tr = sub.add_parser("train")
    tr.add_argument("--refresh", action="store_true")
    b = sub.add_parser("backtest")
    b.add_argument("--days", type=int, default=60)
    args = p.parse_args()

    if args.cmd == "train":
        from airalert import dataset, ml
        df = dataset.build(force=args.refresh)
        r = ml.train(df)
        for h, o in r["horizons"]["pm25"].items():
            s = o["scores"]
            print(f"PM2.5 +{h:>2}h  best={o['best']:<18} MAE {s[o['best']]['mae']:>6}  persistence {s['persistence']['mae']:>6}  R2 {s[o['best']]['r2']}  80% interval coverage {o['interval_coverage']}")
        print(f"Saved models to {ml.MODEL_FILE} in {r['train_seconds']} s")
        return
    if args.cmd == "backtest":
        backtest.print_report(backtest.run(args.days))
        return
    fc, _, _ = engine.run_forecast(save=args.cmd != "preview")
    if args.cmd == "forecast":
        print(json.dumps(fc, indent=2, ensure_ascii=False) if args.json else "", end="")
        if not args.json:
            show_forecast(fc)
    elif args.cmd == "alert":
        show_forecast(fc)
        print(json.dumps(alerts.send_alerts(fc, force=args.force), indent=2))
    elif args.cmd == "preview":
        print(alerts.compose(fc, args.group))


if __name__ == "__main__":
    main()
