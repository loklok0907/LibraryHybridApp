import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react'
import { STRINGS } from './strings.js'

const LocaleContext = createContext(null)

export function LocaleProvider({ children }) {
  const [locale, setLocale] = useState(() => localStorage.getItem('locale') || 'en')

  const t = useCallback(
    (key) => {
      const table = locale === 'zh-TW' ? STRINGS['zh-TW'] : STRINGS.en
      return table[key] ?? key
    },
    [locale]
  )

  const tf = useCallback(
    (key, vars) => {
      let s = t(key)
      if (vars && typeof s === 'string') {
        Object.entries(vars).forEach(([k, v]) => {
          s = s.replace(`{${k}}`, String(v))
        })
      }
      return s
    },
    [t]
  )

  const setLocaleAndStore = useCallback((loc) => {
    setLocale(loc)
    localStorage.setItem('locale', loc)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale === 'zh-TW' ? 'zh-Hant' : 'en'
  }, [locale])

  const value = useMemo(
    () => ({ locale, setLocale: setLocaleAndStore, t, tf }),
    [locale, setLocaleAndStore, t, tf]
  )

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

export function useLocale() {
  const ctx = useContext(LocaleContext)
  if (!ctx) throw new Error('useLocale outside LocaleProvider')
  return ctx
}
