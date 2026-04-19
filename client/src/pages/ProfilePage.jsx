import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useLocale } from '../i18n/LocaleContext.jsx'
import { useNotice } from '../context/NoticeContext.jsx'

export default function ProfilePage() {
  const { authRequest } = useAuth()
  const { t } = useLocale()
  const { showNotice } = useNotice()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    last_name: '',
    first_name: '',
    username: '',
    email: '',
    phone: '',
    residential_address: ''
  })

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const me = await authRequest('/api/auth/me')
        if (cancelled) return
        setForm({
          last_name: me.last_name ?? '',
          first_name: me.first_name ?? '',
          username: me.username ?? '',
          email: me.email ?? '',
          phone: String(me.phone ?? me.mobile_phone ?? '').replace(/\D/g, '').slice(0, 8),
          residential_address: me.residential_address ?? ''
        })
      } catch (e) {
        showNotice(e.message || t('loadFail'), 'error')
        navigate('/auth')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authRequest, navigate, showNotice, t])

  async function onSubmit(e) {
    e.preventDefault()
    try {
      await authRequest('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          last_name: form.last_name,
          first_name: form.first_name,
          username: form.username,
          phone: form.phone,
          email: form.email,
          residential_address: form.residential_address
        })
      })
      showNotice('Saved', 'success')
    } catch (err) {
      showNotice(err.message || 'Save failed', 'error')
    }
  }

  return (
    <section className="view">
      <div className="shell card profile-page-card">
        <div className="card-header profile-page-header">
          <div>
            <p className="section-kicker">{t('account')}</p>
            <h2>{t('myProfile')}</h2>
          </div>
          <button type="button" className="btn" onClick={() => navigate(-1)}>
            {t('back')}
          </button>
        </div>
        <form className="form profile-form" onSubmit={onSubmit}>
          <label>{t('lastName')}</label>
          <input
            required
            value={form.last_name}
            onChange={(e) => setForm({ ...form, last_name: e.target.value })}
          />
          <label>{t('firstName')}</label>
          <input
            required
            value={form.first_name}
            onChange={(e) => setForm({ ...form, first_name: e.target.value })}
          />
          <label>{t('username')}</label>
          <input
            required
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
          />
          <label>{t('email')}</label>
          <input
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <label>{t('phone')}</label>
          <input
            required
            inputMode="numeric"
            maxLength={8}
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 8) })}
          />
          <label>{t('address')}</label>
          <input
            required
            value={form.residential_address}
            onChange={(e) => setForm({ ...form, residential_address: e.target.value })}
          />
          <button type="submit" className="btn primary">
            {t('saveProfile')}
          </button>
        </form>
      </div>
    </section>
  )
}
