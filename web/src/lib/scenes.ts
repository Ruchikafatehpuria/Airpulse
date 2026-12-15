// Per-page cinematic header scenes: short seamless loops of real footage (scripts/build-page-loops.sh).
// `where` is where the clip was actually filmed (credits on the About page). Accent colours give each page its own identity.
export type SceneKey = 'dashboard' | 'map' | 'forecast' | 'analytics' | 'model' | 'health' | 'alerts' | 'about'

export type Scene = { label: string; where: string; a1: string; a2: string }

export const SCENES: Record<SceneKey, Scene> = {
  dashboard: { label: 'Sunrise above the clouds', where: 'Peak District, UK', a1: '#3ee0ff', a2: '#8b7bff' },
  map: { label: 'City at golden hour', where: 'Chicago, USA', a1: '#3ee0ff', a2: '#6fa8ff' },
  forecast: { label: 'Thunderstorm at dusk', where: 'Weld County, Colorado', a1: '#8b7bff', a2: '#3ee0ff' },
  analytics: { label: 'Morning fog from a drone', where: 'Estonia', a1: '#6fc8ff', a2: '#8b7bff' },
  model: { label: 'Rain on glass', where: 'Radevormwald, Germany', a1: '#3ee0ff', a2: '#a78bff' },
  health: { label: 'Wildfire smoke haze', where: 'Calgary, Canada', a1: '#4fe3c1', a2: '#3ee0ff' },
  alerts: { label: 'Clouds at dusk', where: 'timelapse by John Fowler', a1: '#8b7bff', a2: '#c9a8ff' },
  about: { label: 'Mountain sunrise', where: 'Shenandoah National Park, USA', a1: '#b9f3ff', a2: '#8b7bff' },
}

// bump when the footage is rebuilt: /videos is cached for a day
export const MEDIA_V = '7'
export const sceneVideo = (k: SceneKey) => `/videos/pages/${k}.mp4?v=${MEDIA_V}`
export const scenePoster = (k: SceneKey) => `/videos/pages/${k}.webp?v=${MEDIA_V}`
