import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useLocale } from '../i18n/LocaleContext.jsx'
import { useNotice } from '../context/NoticeContext.jsx'

export default function Layout() {
  const { user, isLoggedIn, clearSession } = useAuth()
  const { locale, setLocale, t } = useLocale()
  const { message, noticeType } = useNotice()
  const navigate = useNavigate()

  const noticeClass =
    noticeType === 'success'
      ? 'notice-success'
      : noticeType === 'error'
        ? 'notice-error'
        : 'notice-info'

  return (
    <>
      <div
        className={`global-notice ${message ? '' : 'hidden'} ${message ? noticeClass : ''}`}
        role="status"
        aria-live="polite"
      >
        {message}
      </div>
      <header>
        <div className="utility-bar">
          <div className="header-shell utility-bar-inner">
            <div className="utility-left">
              <NavLink to="/" end className={({ isActive }) => `utility-link${isActive ? ' active' : ''}`}>
                {t('home')}
              </NavLink>
              <NavLink to="/help" className={({ isActive }) => `utility-link${isActive ? ' active' : ''}`}>
                {t('help')}
              </NavLink>
              <NavLink to="/about" className={({ isActive }) => `utility-link${isActive ? ' active' : ''}`}>
                {t('about')}
              </NavLink>
              <NavLink to="/contact" className={({ isActive }) => `utility-link${isActive ? ' active' : ''}`}>
                {t('contact')}
              </NavLink>
            </div>
            <div className="utility-right">
              <label htmlFor="languageSelect">{t('language')}</label>
              <select
                id="languageSelect"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
              >
                <option value="en">English</option>
                <option value="zh-TW">繁體中文</option>
              </select>
            </div>
          </div>
        </div>

        <div className="brand-row">
          <div className="brand-row-inner">
            <div className="brand-block">
              <h1>{t('brandTitle')}</h1>
              <p className="brand-subtitle">{t('brandSubtitle')}</p>
            </div>
            <div className="brand-banner-visual">
              <div className="brand-banner-icons" aria-hidden="true">
                <span className="brand-banner-book" />
                <span className="brand-banner-book" />
                <span className="brand-banner-book" />
              </div>
              <p className="brand-banner-tagline">{t('brandBannerTagline')}</p>
            </div>
            <div className="header-actions session-panel">
              <span>
                {isLoggedIn
                  ? `${user?.username || ''} (role ${user?.role ?? '—'})`
                  : t('notLoggedIn')}
              </span>
              <button
                type="button"
                className={`btn ghost ${isLoggedIn ? '' : 'hidden'}`}
                onClick={() => navigate('/profile')}
              >
                {t('profile')}
              </button>
              <button
                type="button"
                id="headerAuthBtn"
                className={`btn ${isLoggedIn ? 'hidden' : ''}`}
                onClick={() => navigate('/auth')}
              >
                {t('loginRegister')}
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={!isLoggedIn}
                onClick={() => {
                  clearSession()
                  navigate('/')
                }}
              >
                {t('logout')}
              </button>
            </div>
          </div>
        </div>

        <nav className="main-nav">
          <div className="header-shell main-nav-inner">
            <NavLink to="/" end className={({ isActive }) => `btn nav-btn${isActive ? ' active' : ''}`}>
              {t('catalog')}
            </NavLink>
            <NavLink
              to="/dashboard"
              className={({ isActive }) => `btn nav-btn${isActive ? ' active' : ''}`}
            >
              {t('dashboard')}
            </NavLink>
          </div>
        </nav>
      </header>

      <main className="layout">
        <Outlet />
      </main>
    </>
  )
}
