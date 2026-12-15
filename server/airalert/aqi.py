"""Indian National Air Quality Index (NAQI, CPCB) from PM2.5 / PM10.

We use the same scale as CPCB's SAMEER app, so our numbers can be checked against
government stations. (The deck points out that apps using different scales give
numbers that don't match.)
"""

# (conc_low, conc_high, aqi_low, aqi_high) as 24-hour averages in µg/m³
PM25_BREAKPOINTS = [
    (0, 30, 0, 50),
    (30, 60, 50, 100),
    (60, 90, 100, 200),
    (90, 120, 200, 300),
    (120, 250, 300, 400),
    (250, 500, 400, 500),
]

PM10_BREAKPOINTS = [
    (0, 50, 0, 50),
    (50, 100, 50, 100),
    (100, 250, 100, 200),
    (250, 350, 200, 300),
    (350, 430, 300, 400),
    (430, 600, 400, 500),
]

CATEGORIES = [
    # (max_aqi, name, colour, short health advice)
    (50, "Good", "#2e9d4f", "Minimal impact."),
    (100, "Satisfactory", "#8cc63f", "Minor breathing discomfort for sensitive people."),
    (200, "Moderate", "#f2c12e", "Discomfort for people with lung or heart disease, children and older adults."),
    (300, "Poor", "#f28c28", "Breathing discomfort for most people on long exposure."),
    (400, "Very Poor", "#d93636", "Respiratory illness on long exposure."),
    (10_000, "Severe", "#7e1f4f", "Affects healthy people; serious impact on those with existing disease."),
]


def _sub_index(conc, table):
    if conc is None:
        return None
    conc = max(0.0, float(conc))
    for c_lo, c_hi, i_lo, i_hi in table:
        if conc <= c_hi:
            return round(i_lo + (i_hi - i_lo) * (conc - c_lo) / (c_hi - c_lo))
    return 500


def pm25_to_aqi(pm25):
    return _sub_index(pm25, PM25_BREAKPOINTS)


def pm10_to_aqi(pm10):
    return _sub_index(pm10, PM10_BREAKPOINTS)


def aqi_from_pm(pm25=None, pm10=None):
    """NAQI is the worst of the pollutant sub-indices."""
    values = [v for v in (pm25_to_aqi(pm25), pm10_to_aqi(pm10)) if v is not None]
    return max(values) if values else None


def category(aqi):
    """Return dict(name, colour, advice) for an AQI value."""
    if aqi is None:
        return {"name": "Unknown", "colour": "#888888", "advice": ""}
    for max_aqi, name, colour, advice in CATEGORIES:
        if aqi <= max_aqi:
            return {"name": name, "colour": colour, "advice": advice}
    return {"name": "Severe", "colour": "#7e1f4f", "advice": CATEGORIES[-1][3]}
