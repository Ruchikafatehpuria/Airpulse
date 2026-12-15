#!/usr/bin/env bash
# One-command start: creates the virtual env on first run, then starts the dashboard.
set -e
cd "$(dirname "$0")"
if [ ! -d .venv ]; then
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt
fi
if [ ! -f web_dist/index.html ]; then
  if command -v npm >/dev/null; then
    echo "Building the website (first run only)..."
    (cd ../web && npm install --no-audit --no-fund && npm run build)
  else
    echo "Note: Node.js not found, so the website pages can't be built. Install Node 20+ and run ./run.sh again."
  fi
fi
if [ ! -f data/ml/models.joblib ]; then
  echo "Training the forecast models on four years of data (first run only, about 2 minutes)..."
  .venv/bin/python cli.py train || echo "Training failed (no internet?). The site still runs; the AI forecast page will explain."
fi
exec .venv/bin/python app.py
