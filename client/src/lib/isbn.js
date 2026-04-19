/** Match legacy `normalizeIsbnFromScan` — compare with DB `resources.isbn` (usually digits only). */
export function normalizeIsbnFromScan(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  const digits = s.replace(/[^\dXx]/g, '')
  return digits.length ? digits : s
}

export function isbnDigitsForLookup(isbn) {
  return normalizeIsbnFromScan(isbn).replace(/x/gi, 'X')
}

/** Open Library cover by ISBN (10 or 13). Empty string if unusable. */
export function openLibraryCoverUrl(isbn) {
  const d = isbnDigitsForLookup(isbn)
  if (d.length < 10) return ''
  const core = d.length >= 13 ? d.slice(0, 13) : d.slice(0, 10)
  return `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(core)}-M.jpg`
}
