import { resolvePublicAssetUrl } from '../api/client.js'
import { openLibraryCoverUrl } from './isbn.js'

export function isPlaceholderCoverUrl(url) {
  const u = String(url || '').trim()
  if (!u) return true
  const low = u.toLowerCase()
  if (low.includes('example.com') || low.includes('example.org')) return true
  if (low.includes('yourcdn.com') || low.includes('changeme')) return true
  return false
}

function svgEscapeForCover(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function svgFallbackDataUri(title) {
  const t = svgEscapeForCover((title || 'Book').slice(0, 28))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420"><rect fill="#edf4e6" width="300" height="420"/><rect fill="#6db527" width="300" height="5"/><text x="150" y="208" text-anchor="middle" fill="#35581f" font-family="system-ui,Segoe UI,sans-serif" font-size="13">${t}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

export function fallbackCover(title) {
  return svgFallbackDataUri(title)
}

export function coverSrc(book) {
  const title = book?.title || 'Book'
  const raw = book?.cover_url
  const ol = openLibraryCoverUrl(book?.isbn)
  if (!isPlaceholderCoverUrl(raw)) {
    return resolvePublicAssetUrl(String(raw).trim())
  }
  if (ol) return ol
  return fallbackCover(title)
}

/** @param { (k: string) => string } t */
export function categoryTypeDisplayName(type, t) {
  const key = `categoryType_${String(type)}`
  const label = t(key)
  if (label !== key) return label
  return t('categoryTypeFallback').replace('{type}', String(type))
}
