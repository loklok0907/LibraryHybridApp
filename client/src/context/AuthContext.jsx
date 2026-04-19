import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { request } from '../api/client.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('token') || '')
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('user') || 'null')
    } catch {
      return null
    }
  })

  const setSession = useCallback((u, tok) => {
    setUser(u)
    setToken(tok)
    localStorage.setItem('token', tok)
    localStorage.setItem('user', JSON.stringify(u))
  }, [])

  const clearSession = useCallback(() => {
    setUser(null)
    setToken('')
    localStorage.removeItem('token')
    localStorage.removeItem('user')
  }, [])

  const authRequest = useCallback(
    async (path, options = {}) => {
      return request(path, options, token || null)
    },
    [token]
  )

  const isLoggedIn = Boolean(user && token)
  const isAdmin = Number(user?.role) === 2

  const value = useMemo(
    () => ({
      token,
      user,
      setSession,
      clearSession,
      authRequest,
      isLoggedIn,
      isAdmin
    }),
    [token, user, setSession, clearSession, authRequest, isLoggedIn, isAdmin]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}
