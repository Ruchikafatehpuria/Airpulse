import { useCallback, useEffect, useRef, useState } from 'react'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

export async function getJSON<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    throw new ApiError(navigator.onLine ? 'Could not reach the AIRPULSE server.' : 'You are offline.', 0)
  }
  let body: unknown = null
  try { body = await res.json() } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = (body && typeof body === 'object' && 'error' in body) ? String((body as { error: unknown }).error) : `Request failed (${res.status}).`
    throw new ApiError(msg, res.status)
  }
  return body as T
}

export const postJSON = <T,>(url: string, data: unknown) =>
  getJSON<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })

/** Fetch JSON with loading / error state. `url = null` skips the request. Refreshes every `refreshMs`. */
export function useApi<T>(url: string | null, refreshMs = 0) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState<boolean>(!!url)
  const seq = useRef(0)
  const shown = useRef<string | null>(null)

  const load = useCallback(async () => {
    if (!url) return
    const id = ++seq.current
    // a different address (e.g. another place): never show the previous place's numbers while loading
    if (shown.current !== url) { setData(null); setError(null); shown.current = url }
    setLoading(true)
    try {
      const d = await getJSON<T>(url)
      if (id === seq.current) { setData(d); setError(null) }
    } catch (e) {
      if (id === seq.current) setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      if (id === seq.current) setLoading(false)
    }
  }, [url])

  useEffect(() => {
    load()
    if (!refreshMs) return
    const t = setInterval(load, refreshMs)
    return () => clearInterval(t)
  }, [load, refreshMs])

  return { data, error, loading, reload: load }
}
