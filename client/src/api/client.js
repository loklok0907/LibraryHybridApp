/**
 * Same rules as public/app.js — Vite dev (5173) proxies /api to :3000; production same-origin.
 */
export function getApiBase() {
  if (typeof window === 'undefined') return ''
  const meta = document.querySelector('meta[name="api-base"]')
  const fromMeta = meta && meta.getAttribute('content')
  if (fromMeta != null && String(fromMeta).trim() !== '') {
    return String(fromMeta).trim().replace(/\/$/, '')
  }
  if (window.location.protocol === 'file:') {
    return 'http://127.0.0.1:3000'
  }
  const port = window.location.port
  const host = window.location.hostname
  const proto = window.location.protocol.replace(':', '')
  const knownDevStaticPorts = new Set(['5500', '5501', '8080', '5173', '4173', '1234', '4200'])
  if (port && knownDevStaticPorts.has(port)) {
    return `${proto}://${host}:3000`
  }
  return ''
}

export function apiUrl(path) {
  const p = path.startsWith('/') ? path : `/${path}`
  const base = getApiBase()
  return base ? `${base}${p}` : p
}

/**
 * Static files under Express `public/` (e.g. `/covers/foo.jpg`). On Vite :5173 a bare `/covers/...`
 * would hit the wrong origin — prefix backend base when needed.
 */
export function resolvePublicAssetUrl(url) {
  if (typeof window === 'undefined') return String(url || '')
  let s = String(url || '').trim()
  if (!s) return ''
  if (/^https?:\/\//i.test(s)) return s
  if (/^(data:|blob:)/i.test(s)) return s
  if (s.startsWith('//')) return s
  // DB sometimes stores "covers/foo.jpg" without leading slash — treat as site-root path
  if (!s.startsWith('/') && !s.includes('://')) {
    s = `/${s.replace(/^\.+\/*/, '')}`
  }
  if (s.startsWith('/')) {
    const base = getApiBase()
    return base ? `${base}${s}` : s
  }
  return s
}

export async function request(path, options = {}, token = null) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }
  const url = apiUrl(path)
  let res
  try {
    res = await fetch(url, { ...options, headers })
  } catch (e) {
    const detail = e && e.message ? e.message : String(e)
    throw new Error(`Network error (${detail})`)
  }
  const text = await res.text()
  let data
  try {
    data = text.length ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && data.error != null
        ? data.error
        : typeof data === 'string'
          ? data
          : JSON.stringify(data)
    throw new Error(msg || `HTTP ${res.status}`)
  }
  if (data === null || typeof data !== 'object') {
    throw new Error('Invalid JSON from server')
  }
  return data
}

export function catalogOnlyActiveRows(rows) {
  if (!Array.isArray(rows)) return []
  return rows.filter((r) => r != null && (r.status == null || Number(r.status) === 1))
}
