import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { request } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useLocale } from '../i18n/LocaleContext.jsx'
import { useNotice } from '../context/NoticeContext.jsx'
import {
  combineRegisterIdCard,
  filterIdMainInput,
  filterIdParenInput,
  filterPhoneDigits,
  isValidEmailFormat,
  validateIdentityCardFormat
} from '../lib/registerValidation.js'

export default function AuthPage() {
  const { setSession } = useAuth()
  const { t } = useLocale()
  const idCardFormatHint = t('profileIdCardFormatHint')
  const { showNotice } = useNotice()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') === 'register' ? 'register' : 'login'

  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  const [reg, setReg] = useState({
    last_name: '',
    first_name: '',
    username: '',
    phone: '',
    id_main: '',
    id_paren: '',
    email: '',
    password: ''
  })

  async function onLogin(e) {
    e.preventDefault()
    try {
      const data = await request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword })
      })
      setSession(data.user, data.token)
      showNotice('OK', 'success')
      navigate('/')
    } catch (err) {
      showNotice(err.message || t('loginFail'), 'error')
    }
  }

  async function onRegister(e) {
    e.preventDefault()
    const lastName = reg.last_name.trim()
    const firstName = reg.first_name.trim()
    const usernameTrim = reg.username.trim().slice(0, 50)
    const phoneDigits = filterPhoneDigits(reg.phone)
    const emailTrim = reg.email.trim().toLowerCase()
    const passwordTrim = reg.password.trim()
    const id_card_number = combineRegisterIdCard(reg.id_main, reg.id_paren)

    if (
      !lastName ||
      !firstName ||
      !usernameTrim ||
      !emailTrim ||
      !passwordTrim
    ) {
      showNotice(t('missingRegisterFields'), 'error')
      return
    }
    if (!/^\d{8}$/.test(phoneDigits)) {
      showNotice(t('profilePhoneEightInvalid'), 'error')
      return
    }
    if (!id_card_number) {
      showNotice(t('profileIdCardRequired'), 'error')
      return
    }
    if (!validateIdentityCardFormat(id_card_number)) {
      showNotice(t('profileIdCardInvalidFormat'), 'error')
      return
    }
    if (!isValidEmailFormat(emailTrim)) {
      showNotice(t('invalidEmailFormat'), 'error')
      return
    }

    try {
      const data = await request('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          last_name: lastName,
          first_name: firstName,
          username: usernameTrim,
          phone: phoneDigits,
          email: emailTrim,
          password: reg.password,
          id_card_number
        })
      })
      setSession(data.user, data.token)
      showNotice('OK', 'success')
      navigate('/')
    } catch (err) {
      showNotice(err.message || t('registerFail'), 'error')
    }
  }

  return (
    <section className="view auth-page">
      <div className="auth-shell card">
        <div className="auth-aside">
          <p className="section-kicker">Member</p>
          <h2>{t('loginTitle')}</h2>
          <p>{t('brandSubtitle')}</p>
        </div>
        <div className="auth-main">
          <div className="card-header">
            <h2>{t('loginTitle')}</h2>
            <div className="nav-tabs">
              <button
                type="button"
                className={`btn ${tab === 'login' ? 'active' : ''}`}
                onClick={() => setSearchParams({})}
              >
                {t('loginTab')}
              </button>
              <button
                type="button"
                className={`btn ${tab === 'register' ? 'active' : ''}`}
                onClick={() => setSearchParams({ tab: 'register' })}
              >
                {t('registerTab')}
              </button>
            </div>
          </div>

          {tab === 'login' ? (
            <form className="form auth-panel" onSubmit={onLogin}>
              <h3>{t('loginTab')}</h3>
              <input
                type="email"
                required
                autoComplete="email"
                placeholder={t('email')}
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
              />
              <input
                type="password"
                required
                placeholder={t('password')}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
              />
              <button type="submit" className="btn primary">
                {t('loginSubmit')}
              </button>
            </form>
          ) : (
            <form className="form auth-panel" onSubmit={onRegister} noValidate>
              <h3>{t('registerTab')}</h3>
              <input
                autoComplete="family-name"
                placeholder={t('lastName')}
                value={reg.last_name}
                onChange={(e) => setReg({ ...reg, last_name: e.target.value })}
              />
              <input
                autoComplete="given-name"
                placeholder={t('firstName')}
                value={reg.first_name}
                onChange={(e) => setReg({ ...reg, first_name: e.target.value })}
              />
              <input
                autoComplete="username"
                placeholder={t('username')}
                value={reg.username}
                onChange={(e) => setReg({ ...reg, username: e.target.value })}
              />
              <input
                inputMode="numeric"
                autoComplete="tel"
                maxLength={8}
                placeholder={`${t('phone')} — ${t('profilePhoneEightPlaceholder')}`}
                value={reg.phone}
                onChange={(e) => setReg({ ...reg, phone: filterPhoneDigits(e.target.value) })}
              />
              <label>{t('idCard')}</label>
              {idCardFormatHint ? (
                <p className="hint" style={{ margin: '0 0 8px' }}>
                  {idCardFormatHint}
                </p>
              ) : null}
              <div className="profile-id-split" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  className="profile-id-main"
                  id="registerIdCardMain"
                  maxLength={7}
                  autoComplete="off"
                  placeholder={t('profileIdCardMainPlaceholder')}
                  aria-label={t('idCard')}
                  value={reg.id_main}
                  onChange={(e) =>
                    setReg({ ...reg, id_main: filterIdMainInput(e.target.value) })
                  }
                />
                <span>(</span>
                <input
                  className="profile-id-paren"
                  id="registerIdCardParen"
                  maxLength={1}
                  style={{ width: 36 }}
                  autoComplete="off"
                  placeholder={t('profileIdCardParenPlaceholder')}
                  aria-label={t('profileIdCardParenAria')}
                  value={reg.id_paren}
                  onChange={(e) =>
                    setReg({ ...reg, id_paren: filterIdParenInput(e.target.value) })
                  }
                />
                <span>)</span>
              </div>
              <input
                type="email"
                autoComplete="email"
                placeholder={t('email')}
                value={reg.email}
                onChange={(e) => setReg({ ...reg, email: e.target.value })}
              />
              <input
                type="password"
                autoComplete="new-password"
                placeholder={t('password')}
                value={reg.password}
                onChange={(e) => setReg({ ...reg, password: e.target.value })}
              />
              <button type="submit" className="btn primary">
                {t('registerSubmit')}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  )
}
