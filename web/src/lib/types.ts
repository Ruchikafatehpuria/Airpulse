export type Kind = 'observed' | 'model' | 'forecast'

export interface Category { name: string; colour: string; health: string }

export interface Pollutant {
  key: string; label: string; unit: string; limit: number; avg: string
  value: number | null; prev_3h: number | null; trend_3h_pct: number | null; pct_of_limit: number | null
}

export interface Weather {
  kind: Kind; source: string; updated: string
  temp: number | null; feels_like: number | null; rh: number | null; wind: number | null; gusts: number | null
  wind_dir: number | null; pressure: number | null; surface_pressure: number | null; precip: number | null
  cloud: number | null; visibility_km: number | null; condition: string; is_day: number; mixing_height_m: number | null
}

export interface Loc {
  id: string; name: string; lat: number; lon: number; area: string
  grid: { lat: number; lon: number }; kind: Kind; source: string; updated: string
  aqi: number | null; aqi_basis: string; category: Category | null
  pm25: number | null; pm10: number | null; pm25_trend_3h_pct: number | null
  pollutants: Pollutant[]; weather: Weather; shares_cell_with: string[]
}

export interface Insight { level: 'ok' | 'watch' | 'alert'; title: string; text: string }

export interface Tomorrow {
  target_date: string; level: string; colour: string; headline: string; score: number; max_score: number
  expected_aqi: number | null; expected_category: string | null
}

export interface OwmNow {
  temp: number; description: string; icon: string; aqi_estimate: number | null; observed_at: string
}

export interface Live extends Loc { insights: Insight[]; tomorrow: Tomorrow | null; openweather: OwmNow | null }

export interface SeriesRow {
  time: string; pm25: number | null; pm10: number | null; no2: number | null; o3: number | null; aqi_hourly: number | null
  temp: number | null; rh: number | null; wind: number | null; wind_dir: number | null; precip: number | null; blh: number | null
  kind: Kind
}
export interface LocDetail extends Loc { series: SeriesRow[]; series_note: string }

export interface MlPoint {
  h: number; time: string; pm25: number | null; pm25_lo?: number; pm25_hi?: number; pm10: number | null
  aqi: number | null; category: string | null; cams_pm25: number | null
  weather?: { temp: number | null; rh: number | null; wind: number | null; wind_dir: number | null; precip: number | null; cloud: number | null; pressure: number | null }
}
export interface MlForecast {
  origin: string; trained_at: string
  history: { time: string; pm25: number | null; pm10: number | null; wind: number | null; rh: number | null; temp: number | null }[]
  cams: { time: string; pm25: number | null; pm10: number | null; wind: number | null; rh: number | null; temp: number | null; precip: number | null }[]
  points: MlPoint[]
  labels: Record<string, string>
}

export interface Score { mae: number; rmse: number; r2: number }
export interface HorizonReport {
  n_train: number; n_test: number; scores: Record<string, Score>; best: string
  interval_coverage?: number; interval_width?: number
  importance?: { feature: string; group: string; importance: number }[]
  importance_groups?: Record<string, number>
  sample?: { t: string; actual: number; pred: number; persist: number }[]
}
export interface Metrics {
  trained_at: string; train_seconds: number
  data: { rows: number; start: string; end: string; source: string }
  split: { train: [string, string]; gap_hours: number; test: [string, string] }
  horizons: Record<'pm25' | 'pm10', Record<string, HorizonReport>>
  limitations: string[]
}

export interface Binned { bin: string; median: number | null; p25: number | null; p75: number | null; n: number }
export interface Analytics {
  empty?: boolean; season: string; rows: number; start: string; end: string; source: string; kind: string
  vars: { key: string; label: string }[]; corr: (number | null)[][]; corr_method: string
  scatter: { date: string; pm25: number; rh: number; wind: number; temp: number; pressure: number; precip: number; month: number }[]
  wind_bins: Binned[]; rh_bins: Binned[]; blh_bins: Binned[]; temp_bins: Binned[]; pressure_bins: Binned[]
  rain: { group: string; days: number; pm25_same_day: number; pm25_next_day: number; change_pct: number }[]
  diurnal: { hour: number; pm25: number; wind: number; blh: number; temp: number; rh: number }[]
  monthly: { month: string; pm25: number; wind: number; temp: number; rh: number; precip: number }[]
  weekday: { day: string; pm25: number }[]
  wind_lag_corr: { lag_h: number; r: number }[]
}
