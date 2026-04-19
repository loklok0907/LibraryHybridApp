import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { catalogOnlyActiveRows, request } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useLocale } from '../i18n/LocaleContext.jsx'
import { useNotice } from '../context/NoticeContext.jsx'
import BookCover from '../components/BookCover.jsx'
import HomeIsbnScannerModal from '../components/HomeIsbnScannerModal.jsx'
import { categoryTypeDisplayName } from '../lib/covers.js'
import { normalizeIsbnFromScan } from '../lib/isbn.js'

export default function HomePage() {
  const navigate = useNavigate()
  const { authRequest } = useAuth()
  const { t, tf } = useLocale()
  const { showNotice } = useNotice()
  const [resources, setResources] = useState([])
  const [catalogError, setCatalogError] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [homeQuery, setHomeQuery] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)
  const catalogAnchorRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const result = await authRequest('/api/resources')
      const rows = catalogOnlyActiveRows(Array.isArray(result) ? result : [])
      setResources(rows)
      setCatalogError('')
    } catch (e) {
      setResources([])
      setCatalogError(e.message || t('loadFail'))
      showNotice(e.message || t('loadFail'), 'error')
    }
  }, [authRequest, showNotice, t])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch catalog on mount / when load() identity changes
    void load()
  }, [load])

  const categoryCounts = useMemo(() => {
    const acc = {}
    resources.forEach((item) => {
      const key = item.type != null && item.type !== '' ? String(item.type) : 'other'
      acc[key] = (acc[key] || 0) + 1
    })
    return acc
  }, [resources])

  const visible = useMemo(() => {
    const q = homeQuery.trim().toLowerCase()
    return resources.filter((r) => {
      const rType = String(r.type ?? 'other')
      const categoryMatch =
        !selectedCategory || rType.toLowerCase() === selectedCategory.toLowerCase()
      const isbn = String(r.isbn || '')
        .toLowerCase()
        .replace(/[^0-9x]/g, '')
      const qIsbn = q.replace(/[^0-9x]/g, '')
      const searchMatch =
        !q ||
        (r.title || '').toLowerCase().includes(q) ||
        (r.author || '').toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q) ||
        (qIsbn.length >= 4 && isbn.includes(qIsbn))
      return categoryMatch && searchMatch
    })
  }, [resources, selectedCategory, homeQuery])

  /** Newest first within the current filter — same pool as `visible`, so nothing appears twice below. */
  const featured = useMemo(() => {
    return [...visible]
      .sort((a, b) => {
        const ta = a.created_at ? new Date(a.created_at).getTime() : 0
        const tb = b.created_at ? new Date(b.created_at).getTime() : 0
        return tb - ta
      })
      .slice(0, 8)
  }, [visible])

  const featuredIds = useMemo(() => new Set(featured.map((r) => r.resource_id)), [featured])

  const catalogRest = useMemo(
    () => visible.filter((r) => !featuredIds.has(r.resource_id)),
    [visible, featuredIds]
  )

  const totalMatching = visible.length
  const catCount = new Set(resources.map((r) => r.type || 'other')).size

  const onIsbnDecoded = useCallback(
    async (raw) => {
      const normalized = normalizeIsbnFromScan(raw)
      setScannerOpen(false)
      if (!normalized) {
        showNotice(t('scanNoIsbn'), 'error')
        return
      }
      try {
        const book = await request(`/api/resources/isbn/${encodeURIComponent(normalized)}`, {}, null)
        navigate(`/book/${book.resource_id}`)
      } catch {
        setHomeQuery(normalized)
        showNotice(t('homeSearchIsbnFallbackHint'), 'info')
      }
    },
    [navigate, showNotice, t]
  )

  return (
    <section className="view home-page">
      <section className="home-search-strip shell panel">
        <div className="search-strip-copy">
          <h2 className="section-kicker">{t('librarySearch')}</h2>
        </div>
        <div className="home-search-strip__main">
          <form
            className="home-search home-search--google"
            onSubmit={(e) => {
              e.preventDefault()
              catalogAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }}
            autoComplete="off"
          >
            <div className="home-search-shell" role="search">
              <span className="home-search-shell__lead" aria-hidden="true">
                <svg className="home-search-shell__icon" width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" fill="none" />
                  <path
                    d="M16.65 16.65L21 21"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
              </span>
              <input
                type="search"
                enterKeyHint="search"
                placeholder={t('searchPlaceholder')}
                value={homeQuery}
                onChange={(e) => setHomeQuery(e.target.value)}
              />
              <button
                type="button"
                className="home-search-fab"
                style={{ display: scannerOpen ? 'none' : 'inline-flex' }}
                aria-label={t('scannerBtn')}
                onClick={() => setScannerOpen(true)}
              >
                <svg className="home-search-fab__glyph" width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    d="M4 7V5a1 1 0 0 1 1-1h2m10 0h2a1 1 0 0 1 1 1v2M4 17v2a1 1 0 0 0 1 1h2m10 0h2a1 1 0 0 0 1-1v-2M9 9h6v6H9z"
                  />
                </svg>
                <span className="home-search-fab__text">{t('scannerFab')}</span>
              </button>
              <button
                type="button"
                className="home-search-fab home-search-fab--close"
                style={{ display: scannerOpen ? 'inline-flex' : 'none' }}
                aria-label={t('scannerCloseFab')}
                onClick={() => setScannerOpen(false)}
              >
                <svg className="home-search-fab__glyph" width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                </svg>
                <span className="home-search-fab__text">{t('scannerCloseFab')}</span>
              </button>
              <button type="submit" className="btn primary home-search-submit">
                {t('search')}
              </button>
            </div>
          </form>
        </div>
      </section>

      <section className="home-main-grid shell">
        <aside className="catalog-sidebar panel">
          <div className="home-section-head">
            <div>
              <p className="section-kicker">{t('collections')}</p>
              <h3>{t('browseCategories')}</h3>
            </div>
            <button
              type="button"
              className={`btn ${selectedCategory === '' ? 'active' : ''}`}
              onClick={() => setSelectedCategory('')}
            >
              {t('showAll')}
            </button>
          </div>
          <div className="sidebar-categories">
            {catalogError ? (
              <p className="hint">{catalogError}</p>
            ) : Object.keys(categoryCounts).length === 0 ? (
              <p className="hint">—</p>
            ) : (
              Object.entries(categoryCounts).map(([type, count]) => {
                const name = categoryTypeDisplayName(type, t)
                const active = selectedCategory === type ? 'active' : ''
                return (
                  <button
                    key={type}
                    type="button"
                    className={`category-chip ${active}`}
                    onClick={() => setSelectedCategory(type)}
                  >
                    <span className="category-chip-name">{name}</span>
                    <span className="category-chip-count">{tf('categoryBooksCount', { count })}</span>
                  </button>
                )
              })
            )}
          </div>
        </aside>

        <div className="catalog-main" ref={catalogAnchorRef}>
          <section className="panel">
            <div className="home-section-head">
              <h3>{t('popularNew')}</h3>
            </div>
            <div className="stats-strip">
              <div className="stat-pill">
                <span className="stat-label">{t('catalogItems')}</span>
                <strong>{totalMatching}</strong>
              </div>
              <div className="stat-pill">
                <span className="stat-label">{t('categories')}</span>
                <strong>{catCount}</strong>
              </div>
            </div>
            {featured.length > 0 ? (
              <div className="book-grid book-grid--featured">
                {featured.map((book) => (
                  <Link
                    key={book.resource_id}
                    to={`/book/${book.resource_id}`}
                    className="book-card"
                  >
                    <BookCover book={book} className="book-cover" alt="" />
                    <div className="book-meta">
                      <h4>{book.title}</h4>
                      <p>{book.author}</p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="hint">{t('loading')}</p>
            )}
          </section>

          {catalogRest.length > 0 ? (
            <section className="panel">
              <div className="home-section-head">
                <h3>{t('catalog')}</h3>
              </div>
              <div className="book-grid">
                {catalogRest.map((book) => (
                  <Link key={book.resource_id} to={`/book/${book.resource_id}`} className="book-card">
                    <BookCover book={book} className="book-cover" alt="" />
                    <div className="book-meta">
                      <h4>{book.title}</h4>
                      <p>{book.author}</p>
                      <span className="book-copies">
                        {Math.max(0, Number(book.total_copies || 0) - Number(book.borrowed_count || 0))}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="catalog-sideinfo panel">
          <p className="section-kicker">Library Services</p>
          <ul className="service-list">
            <li>Browse the public catalog without login</li>
            <li>Open any book cover to view details</li>
            <li>Use Member Access for account login</li>
            <li>Use Dashboard for circulation</li>
          </ul>
        </aside>
      </section>

      <HomeIsbnScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanDecoded={onIsbnDecoded}
      />
    </section>
  )
}
