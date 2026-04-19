import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'

const NoticeContext = createContext(null)

export function NoticeProvider({ children }) {
  const [message, setMessage] = useState('')
  const [type, setType] = useState('info')
  const timerRef = useRef(null)

  const showNotice = useCallback((msg, noticeType = 'info') => {
    setMessage(String(msg || ''))
    setType(noticeType === 'success' ? 'success' : noticeType === 'error' ? 'error' : 'info')
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setMessage('')
    }, 2800)
  }, [])

  const value = useMemo(() => ({ showNotice, message, noticeType: type }), [showNotice, message, type])

  return <NoticeContext.Provider value={value}>{children}</NoticeContext.Provider>
}

export function useNotice() {
  const ctx = useContext(NoticeContext)
  if (!ctx) throw new Error('useNotice outside NoticeProvider')
  return ctx
}
