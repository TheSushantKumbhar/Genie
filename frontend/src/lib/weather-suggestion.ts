export type WeatherKind = 'rainy' | 'cold' | 'hot' | 'mild'

export type WeatherSuggestion = {
  city: string
  temperatureC: number
  weatherCode: number
  kind: WeatherKind
  conditionLabel: string
  headline: string
  detail: string
  prompt: string | null
}

const CITY_COORDINATES: Record<string, { latitude: number; longitude: number }> = {
  bengaluru: { latitude: 12.9716, longitude: 77.5946 },
  mumbai: { latitude: 19.076, longitude: 72.8777 },
  delhi: { latitude: 28.6139, longitude: 77.209 },
  hyderabad: { latitude: 17.385, longitude: 78.4867 },
  chennai: { latitude: 13.0827, longitude: 80.2707 },
  pune: { latitude: 18.5204, longitude: 73.8567 },
}

const CACHE_KEY = 'twiggy-genie-weather'
const CACHE_TTL_MS = 30 * 60 * 1000

type WeatherCache = {
  city: string
  fetchedAt: number
  suggestion: WeatherSuggestion
}

function conditionLabelFor(code: number): string {
  if (code === 0) return 'Clear'
  if (code === 1 || code === 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code === 45 || code === 48) return 'Foggy'
  if (code >= 51 && code <= 57) return 'Drizzle'
  if (code >= 61 && code <= 67) return 'Rain'
  if (code >= 71 && code <= 77) return 'Snow'
  if (code >= 80 && code <= 82) return 'Rain showers'
  if (code >= 85 && code <= 86) return 'Snow showers'
  if (code >= 95 && code <= 99) return 'Thunderstorm'
  return 'Weather update'
}

function kindFor(temperatureC: number, code: number): WeatherKind {
  const rainy = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95 && code <= 99)
  if (rainy) return 'rainy'
  if (temperatureC <= 18) return 'cold'
  if (temperatureC >= 32) return 'hot'
  return 'mild'
}

export function buildWeatherSuggestion(
  city: string,
  temperatureC: number,
  weatherCode: number,
): WeatherSuggestion {
  const kind = kindFor(temperatureC, weatherCode)
  const conditionLabel = conditionLabelFor(weatherCode)
  const roundedTemp = Math.round(temperatureC)
  const detail = `${conditionLabel} · ${roundedTemp}°C in ${city}`
  const suggestions: Record<WeatherKind, { headline: string; prompt: string | null }> = {
    rainy: {
      headline: `Rainy in ${city} — something hot and comforting?`,
      prompt: 'Something hot and comforting for this rainy weather',
    },
    cold: {
      headline: `Chilly in ${city} — something hot and spicy?`,
      prompt: 'Something hot and spicy for this cold weather',
    },
    hot: {
      headline: `Hot in ${city} — something cool and light?`,
      prompt: 'Something cool and light for this hot weather',
    },
    mild: {
      headline: `Pleasant in ${city} — what sounds good?`,
      prompt: null,
    },
  }
  return {
    city,
    temperatureC,
    weatherCode,
    kind,
    conditionLabel,
    detail,
    headline: suggestions[kind].headline,
    prompt: suggestions[kind].prompt,
  }
}

function readCache(city: string): WeatherSuggestion | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as WeatherCache
    if (parsed.city.toLowerCase() !== city.toLowerCase()) return null
    if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null
    return parsed.suggestion
  } catch {
    return null
  }
}

function writeCache(suggestion: WeatherSuggestion) {
  if (typeof window === 'undefined') return
  try {
    const entry: WeatherCache = { city: suggestion.city, fetchedAt: Date.now(), suggestion }
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify(entry))
  } catch {
    // Storage may be unavailable in private modes; weather is optional.
  }
}

export async function getWeatherSuggestion(city: string): Promise<WeatherSuggestion | null> {
  const normalizedCity = city.trim()
  const coordinates = CITY_COORDINATES[normalizedCity.toLowerCase()]
  if (!coordinates) return null

  const cached = readCache(normalizedCity)
  if (cached) return cached

  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), 5000)
  try {
    const params = new URLSearchParams({
      latitude: String(coordinates.latitude),
      longitude: String(coordinates.longitude),
      current: 'temperature_2m,weather_code',
      timezone: 'auto',
    })
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
      signal: controller.signal,
    })
    if (!response.ok) return null
    const data = (await response.json()) as {
      current?: { temperature_2m?: number; weather_code?: number }
    }
    const temperatureC = data.current?.temperature_2m
    const weatherCode = data.current?.weather_code
    if (typeof temperatureC !== 'number' || typeof weatherCode !== 'number') return null
    const suggestion = buildWeatherSuggestion(normalizedCity, temperatureC, weatherCode)
    writeCache(suggestion)
    return suggestion
  } catch {
    return null
  } finally {
    window.clearTimeout(timeoutId)
  }
}
