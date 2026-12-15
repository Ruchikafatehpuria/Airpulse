// CPCB National AQI categories (2014). Colours follow the CPCB scale.
export const CATEGORIES = [
  { name: 'Good', range: [0, 50], colour: '#2e9d4f', pm25: '0–30', pm10: '0–50',
    health: 'Minimal impact.' },
  { name: 'Satisfactory', range: [51, 100], colour: '#8cc63f', pm25: '31–60', pm10: '51–100',
    health: 'Minor breathing discomfort to sensitive people.' },
  { name: 'Moderate', range: [101, 200], colour: '#f2c12e', pm25: '61–90', pm10: '101–250',
    health: 'Breathing discomfort to people with lung disease such as asthma, and discomfort to people with heart disease, children and older adults.' },
  { name: 'Poor', range: [201, 300], colour: '#f28c28', pm25: '91–120', pm10: '251–350',
    health: 'Breathing discomfort to people on prolonged exposure, and discomfort to people with heart disease.' },
  { name: 'Very Poor', range: [301, 400], colour: '#d93636', pm25: '121–250', pm10: '351–430',
    health: 'Respiratory illness to people on prolonged exposure. Effect may be more pronounced in people with lung and heart diseases.' },
  { name: 'Severe', range: [401, 500], colour: '#7e1f4f', pm25: '250+', pm10: '430+',
    health: 'May cause respiratory effects even on healthy people, and serious health impacts on people with lung or heart diseases.' },
] as const

export function categoryOf(aqi: number | null | undefined) {
  if (aqi == null) return null
  return CATEGORIES.find(c => aqi <= c.range[1]) ?? CATEGORIES[CATEGORIES.length - 1]
}

export function colourOf(aqi: number | null | undefined) {
  return categoryOf(aqi)?.colour ?? '#5d7286'
}

/** Colour for a raw PM2.5 concentration, using the CPCB PM2.5 sub-index bands. */
export function pm25Colour(v: number | null | undefined) {
  if (v == null) return '#5d7286'
  return v <= 30 ? '#2e9d4f' : v <= 60 ? '#8cc63f' : v <= 90 ? '#f2c12e' : v <= 120 ? '#f28c28' : v <= 250 ? '#d93636' : '#7e1f4f'
}

// CPCB PM2.5 breakpoints (24-h, µg/m³) -> AQI sub-index
const PM25_BP: [number, number, number, number][] = [
  [0, 30, 0, 50], [31, 60, 51, 100], [61, 90, 101, 200], [91, 120, 201, 300], [121, 250, 301, 400], [251, 380, 401, 500],
]
export function pm25ToAqi(c: number) {
  const v = Math.round(c)
  for (const [cl, ch, il, ih] of PM25_BP) if (v <= ch) return Math.round(il + ((ih - il) / (ch - cl)) * (Math.max(v, cl) - cl))
  return 500
}

export const SEASON_OF = (m: number) => ([12, 1, 2].includes(m) ? 'winter' : [3, 4, 5].includes(m) ? 'pre-monsoon' : [6, 7, 8, 9].includes(m) ? 'monsoon' : 'post-monsoon')
export const SEASON_COLOURS: Record<string, string> = { winter: '#8fb8de', 'pre-monsoon': '#e3b04f', monsoon: '#7fbf9a', 'post-monsoon': '#e07a6a' }
