import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useLocale } from '../i18n/LocaleContext.jsx'
import { useNotice } from '../context/NoticeContext.jsx'
import BookCover from '../components/BookCover.jsx'

export default function BookDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { authRequest, isLoggedIn } = useAuth()
  const { t } = useLocale()
  const { showNotice } = useNotice()
  const [book, setBook] = useState(null)
  const [days, setDays] = useState(14)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const data = await authRequest(`/api/resources/${id}`)
        if (!cancelled) setBook(data)
      } catch (e) {
        if (!cancelled) showNotice(e.message || t('loadFail'), 'error')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id, authRequest, showNotice, t])

  if (!book) {
    return (
      <section className="view">
        <p>{t('loading')}</p>
      </section>
    )
  }

  const rid = Number(book.resource_id)
  const available = Math.max(
    0,
    Number(book.total_copies || 0) - Number(book.borrowed_count || 0)
  )

  async function borrow() {
    try {
      await authRequest('/api/borrow/borrow', {
        method: 'POST',
        body: JSON.stringify({ resource_id: rid, days_to_due: days })
      })
      showNotice(t('borrowOk'), 'success')
      const fresh = await authRequest(`/api/resources/${id}`)
      setBook(fresh)
    } catch (e) {
      showNotice(e.message || 'Borrow failed', 'error')
    }
  }

  return (
    <section className="view">
      <div className="card">
        <div className="card-header detail-header">
          <div>
            <p className="section-kicker">Catalog</p>
            <h2>{t('bookDetails')}</h2>
          </div>
          <button type="button" className="btn" onClick={() => navigate('/')}>
            {t('backHome')}
          </button>
        </div>
        <div className="detail-layout">
          <BookCover book={book} className="detail-cover" alt="" />
          <div className="detail-meta">
            <h3>{book.title}</h3>
            <p>
              <strong>Author:</strong> {book.author || '—'}
            </p>
            <p>
              <strong>Available:</strong> {available} / {book.total_copies ?? 0}
            </p>
            <p>
              <strong>Description:</strong> {book.description || '—'}
            </p>

            {!isLoggedIn && (
              <div className="detail-borrow-panel">
                <p className="hint">{t('borrowLoginHint')}</p>
                <Link to="/auth" className="btn primary">
                  {t('loginRegister')}
                </Link>
              </div>
            )}
            {isLoggedIn && available <= 0 && (
              <div className="detail-borrow-panel">
                <p className="hint">{t('noCopies')}</p>
              </div>
            )}
            {isLoggedIn && available > 0 && (
              <div className="detail-borrow-panel">
                <div className="detail-borrow-actions">
                  <label className="detail-borrow-days">
                    {t('borrowDays')}
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={days}
                      onChange={(e) => setDays(Number(e.target.value))}
                    />
                  </label>
                  <button type="button" className="btn primary" onClick={borrow}>
                    {t('borrowThis')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
