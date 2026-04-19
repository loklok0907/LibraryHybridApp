/** Match legacy `public/app.js` + server `authController` identity rules. */

export function normalizeIdentityCardInput(value) {
  let s = String(value || '')
    .trim()
    .replace(/[（﹙]/g, '(')
    .replace(/[）﹚]/g, ')')
  if (s.length > 0 && /^[a-z]/.test(s)) {
    s = s[0].toUpperCase() + s.slice(1)
  }
  s = s.replace(/\(([A-Za-z0-9])\)$/, (_, inner) => `(${inner.toUpperCase()})`)
  return s
}

/** e.g. A684321(4) — 1 letter + 6 digits + (1 alnum) */
export function validateIdentityCardFormat(raw) {
  const s = normalizeIdentityCardInput(raw)
  if (!s) return false
  return /^[A-Za-z]\d{6}\([A-Za-z0-9]\)$/.test(s)
}

export function combineRegisterIdCard(idMain, idParen) {
  let main = String(idMain || '')
    .trim()
    .replace(/[()]/g, '')
  let paren = String(idParen || '')
    .trim()
    .replace(/[()]/g, '')
  main = normalizeIdentityCardInput(main).replace(/[()]/g, '')
  paren = normalizeIdentityCardInput(paren).replace(/[()]/g, '')
  if (!main || !paren) return ''
  return normalizeIdentityCardInput(`${main}(${paren})`)
}

export function filterPhoneDigits(value) {
  return String(value || '')
    .replace(/\D/g, '')
    .slice(0, 8)
}

/** First char letter, next 6 digits — max 7 chars total */
export function filterIdMainInput(value) {
  let raw = String(value || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 7)
  raw = raw.replace(/^[^A-Za-z]+/, '')
  if (!raw) return ''
  const letter = raw[0].toUpperCase()
  const digits = raw.slice(1).replace(/[^0-9]/g, '').slice(0, 6)
  return letter + digits
}

export function filterIdParenInput(value) {
  let next = String(value || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 1)
  return next.toUpperCase()
}

export function isValidEmailFormat(email) {
  const s = String(email || '').trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
}
