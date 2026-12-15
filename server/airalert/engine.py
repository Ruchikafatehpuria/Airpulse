"""Glue: fetch everything, run the rule, save it. Used by the web app and CLI."""
from datetime import datetime

import logging

from . import alerts, config, owm, planner, predictor, sources, storage

log = logging.getLogger(__name__)


def run_forecast(save=True, now=None):
    now = now or datetime.now()
    hourly = sources.fetch_hourly(past_days=2, forecast_days=4)
    node, node_source = sources.node_readings(hourly)
    features = predictor.build_features(hourly, now=now, node=node)
    forecast = predictor.predict(features)
    forecast.update({
        "generated_at": now.replace(microsecond=0).isoformat(),
        "location": {"name": config.LOCATION_NAME, "lat": config.LATITUDE, "lon": config.LONGITUDE},
        "node_source": node_source,
        "outlook": planner.outlook(hourly, now=now, first=forecast),
        "best_hours": planner.best_hours(hourly, features["target_date"]),
        "advice": {
            g: (tips[:2] if predictor.is_at_least(forecast["level"], "MODERATE")
                else ["No special precautions needed."])
            for g, tips in alerts.GROUP_ADVICE.items()
        },
    })
    forecast["data_source"] = sources.last_source
    forecast["now"] = forecast["second_opinion"] = None
    if owm.enabled():
        try:
            forecast["now"] = owm.now()
        except Exception as exc:  # never let the extra source break the forecast
            log.warning("OpenWeather now failed: %s", exc)
        try:
            if sources.last_source == "Open-Meteo":
                forecast["second_opinion"] = owm.second_opinion(features)
        except Exception as exc:
            log.warning("OpenWeather second opinion failed: %s", exc)
    if save:
        storage.save_forecast(forecast)
    return forecast, hourly, node
