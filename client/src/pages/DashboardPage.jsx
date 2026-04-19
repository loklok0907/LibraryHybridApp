import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useLocale } from '../i18n/LocaleContext.jsx'
import { useNotice } from '../context/NoticeContext.jsx'
import { catalogOnlyActiveRows, request } from '../api/client.js'
import { categoryTypeDisplayName } from '../lib/covers.js'
import {
  combineRegisterIdCard,
  filterIdMainInput,
  filterIdParenInput,
  filterPhoneDigits,
  isValidEmailFormat,
  validateIdentityCardFormat
} from '../lib/registerValidation.js'

const ADMIN_USERS_LIMIT = 10
const RESOURCE_ADMIN_FETCH = 200
const RESOURCE_PAGE_SIZE = 10

function AdminResourceStockCell({ resource, token, t, showNotice, onUpdated }) {
  const id = resource.resource_id
  const totalServer = resource.total_copies != null ? Number(resource.total_copies) : 1
  const [val, setVal] = useState(() => String(Math.max(1, Math.floor(totalServer) || 1)))

  useEffect(() => {
    setVal(String(Math.max(1, Math.floor(totalServer) || 1)))
  }, [id, totalServer])

  async function setStock() {
    const n = Math.floor(Number(val))
    if (!Number.isFinite(n) || n < 1) {
      showNotice(t('adminResourceStockInvalid'), 'error')
      return
    }
    try {
      await request(
        `/api/resources/${id}/copies`,
        { method: 'PATCH', body: JSON.stringify({ total_copies: n }) },
        token
      )
      showNotice(t('adminResourceStockSaved'), 'success')
      onUpdated()
    } catch (e) {
      showNotice(e.message || t('loadFail'), 'error')
    }
  }

  async function remove() {
    if (!confirm(t('confirmRetireResource'))) return
    try {
      await request(`/api/resources/${id}/retire`, { method: 'POST' }, token)
      showNotice(t('adminResourceRemoved'), 'success')
      onUpdated()
    } catch (e) {
      showNotice(e.message || t('loadFail'), 'error')
    }
  }

  return (
    <div className="admin-resource-stock-actions">
      <div className="admin-resource-stock-top">
        <input
          type="number"
          min={1}
          step={1}
          aria-label={t('resourceColTotalCopies')}
          value={val}
          onChange={(e) => setVal(e.target.value)}
        />
        <button type="button" className="btn" onClick={() => void setStock()}>
          {t('adminSetStockBtn')}
        </button>
      </div>
      <button type="button" className="btn ghost" onClick={() => void remove()}>
        {t('adminRemoveResourceBtn')}
      </button>
    </div>
  )
}

function emptyAdminCreateUserForm() {
  return {
    last_name: '',
    first_name: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    id_main: '',
    id_paren: '',
    role: '0'
  }
}

function emptyAddResourceForm() {
  return {
    title: '',
    author: '',
    type: '',
    file_format: '',
    cover_url: '',
    file_url: '',
    total_copies: '1',
    description: '',
    isbn: ''
  }
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const { isLoggedIn, isAdmin, user, token } = useAuth()
  const { t, tf } = useLocale()
  const { showNotice } = useNotice()
  const [tab, setTab] = useState('summary')
  const [resources, setResources] = useState([])
  const [borrows, setBorrows] = useState({ current: [], history: [] })

  const [userKeyword, setUserKeyword] = useState('')
  const [debouncedUserQ, setDebouncedUserQ] = useState('')
  /** Single source for list URL: keyword changes reset page to 1 */
  const [userListQuery, setUserListQuery] = useState({ q: '', page: 1 })
  const [usersTick, setUsersTick] = useState(0)
  const [usersPayload, setUsersPayload] = useState(null)

  const [resFilters, setResFilters] = useState({ title: '', author: '', type: '' })
  const [resourceAdminList, setResourceAdminList] = useState([])
  const [resListPage, setResListPage] = useState(1)
  const [showAddResource, setShowAddResource] = useState(false)
  const [addForm, setAddForm] = useState(emptyAddResourceForm)
  const [showAdminCreateUser, setShowAdminCreateUser] = useState(false)
  const [adminCreateForm, setAdminCreateForm] = useState(emptyAdminCreateUserForm)

  const loadCatalog = useCallback(async () => {
    try {
      const result = await request('/api/resources', {}, token)
      setResources(catalogOnlyActiveRows(Array.isArray(result) ? result : []))
    } catch {
      setResources([])
    }
  }, [token])

  const loadBorrows = useCallback(async () => {
    if (!isLoggedIn) return
    try {
      const path = isAdmin ? '/api/borrow/all-borrows' : '/api/borrow/my-borrows'
      const data = await request(path, {}, token)
      setBorrows({
        current: Array.isArray(data.current) ? data.current : [],
        history: Array.isArray(data.history) ? data.history : []
      })
    } catch (e) {
      showNotice(e.message || t('loadFail'), 'error')
    }
  }, [isLoggedIn, isAdmin, token, showNotice, t])

  useEffect(() => {
    const id = setTimeout(() => setDebouncedUserQ(userKeyword.trim()), 280)
    return () => clearTimeout(id)
  }, [userKeyword])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync debounced keyword → list query + reset page
    setUserListQuery((prev) =>
      prev.q === debouncedUserQ ? prev : { q: debouncedUserQ, page: 1 }
    )
  }, [debouncedUserQ])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load catalog for dashboard stats
    void loadCatalog()
  }, [loadCatalog])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load borrow lists when session changes
    void loadBorrows()
  }, [loadBorrows])

  useEffect(() => {
    if (tab !== 'users' || !isAdmin || !token) return
    const { q, page: reqPage } = userListQuery
    let cancelled = false
    ;(async () => {
      try {
        const qp = q ? `&q=${encodeURIComponent(q)}` : ''
        const data = await request(
          `/api/users?page=${reqPage}&limit=${ADMIN_USERS_LIMIT}${qp}`,
          {},
          token
        )
        if (cancelled) return
        const total = Number(data.total) || 0
        const limit = Number(data.limit) || ADMIN_USERS_LIMIT
        const totalPages = Math.max(1, Math.ceil(total / limit) || 1)
        let page = Number(data.page) || reqPage
        if (page > totalPages) page = totalPages
        if (page !== reqPage) {
          setUserListQuery((prev) => ({ ...prev, page }))
        }
        setUsersPayload({
          users: Array.isArray(data.users) ? data.users : [],
          total,
          page,
          totalPages,
          limit
        })
      } catch (e) {
        if (!cancelled) {
          setUsersPayload(null)
          showNotice(e.message || t('loadFail'), 'error')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [tab, isAdmin, token, userListQuery, usersTick, showNotice, t])

  const fetchResourceAdmin = useCallback(async () => {
    if (!token) return
    const p = new URLSearchParams()
    p.set('limit', String(RESOURCE_ADMIN_FETCH))
    p.set('offset', '0')
    if (resFilters.title.trim()) p.set('title', resFilters.title.trim())
    if (resFilters.author.trim()) p.set('author', resFilters.author.trim())
    if (resFilters.type) p.set('type', resFilters.type)
    try {
      const data = await request(`/api/resources?${p.toString()}`, {}, token)
      setResourceAdminList(catalogOnlyActiveRows(Array.isArray(data) ? data : []))
      setResListPage(1)
    } catch (e) {
      setResourceAdminList([])
      showNotice(e.message || t('loadFail'), 'error')
    }
  }, [resFilters, token, showNotice, t])

  useEffect(() => {
    if (tab !== 'resources' || !isAdmin) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load catalog admin list
    void fetchResourceAdmin()
  }, [tab, isAdmin, fetchResourceAdmin])

  useEffect(() => {
    if (!isAdmin && (tab === 'users' || tab === 'resources')) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- non-admin cannot stay on admin tabs
      setTab('summary')
    }
  }, [isAdmin, tab])

  useEffect(() => {
    if (tab !== 'resources') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- add-book panel only on catalog tab
      setShowAddResource(false)
    }
  }, [tab])

  useEffect(() => {
    if (tab !== 'users') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- admin create-user panel only on users tab
      setShowAdminCreateUser(false)
    }
  }, [tab])

  async function updateUserRole(userId, prevRole, nextRole) {
    if (nextRole === prevRole) return
    try {
      await request(`/api/users/${userId}/role`, { method: 'PUT', body: JSON.stringify({ role: nextRole }) }, token)
      showNotice(t('adminUserTableSaved'), 'success')
      setUsersTick((x) => x + 1)
    } catch (e) {
      showNotice(e.message || t('loadFail'), 'error')
      setUsersTick((x) => x + 1)
    }
  }

  async function updateUserStatus(userId, prevStatus, nextStatus) {
    if (nextStatus === prevStatus) return
    try {
      await request(
        `/api/users/${userId}/status`,
        { method: 'PUT', body: JSON.stringify({ status: nextStatus }) },
        token
      )
      showNotice(t('adminUserTableSaved'), 'success')
      setUsersTick((x) => x + 1)
    } catch (e) {
      showNotice(e.message || t('loadFail'), 'error')
      setUsersTick((x) => x + 1)
    }
  }

  async function submitAdminCreateUser(e) {
    e.preventDefault()
    if (!isAdmin || !token) return
    const f = adminCreateForm
    const lastName = f.last_name.trim()
    const firstName = f.first_name.trim()
    const usernameTrim = f.username.trim().slice(0, 50)
    const phoneDigits = filterPhoneDigits(f.phone)
    const emailTrim = f.email.trim().toLowerCase()
    const id_card_number = combineRegisterIdCard(f.id_main, f.id_paren)
    const roleNum = Number(f.role)

    if (!lastName || !firstName || !usernameTrim || !emailTrim || !String(f.password).trim()) {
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
    if (![0, 1, 2].includes(roleNum)) {
      showNotice(t('loadFail'), 'error')
      return
    }
    try {
      await request(
        '/api/users',
        {
          method: 'POST',
          body: JSON.stringify({
            last_name: lastName,
            first_name: firstName,
            username: usernameTrim,
            phone: phoneDigits,
            email: emailTrim,
            password: f.password,
            id_card_number,
            role: roleNum
          })
        },
        token
      )
      showNotice(t('adminCreateUserSuccess'), 'success')
      setAdminCreateForm(emptyAdminCreateUserForm())
      setShowAdminCreateUser(false)
      setUsersTick((x) => x + 1)
    } catch (err) {
      showNotice(err.message || t('registerFail'), 'error')
    }
  }

  async function doReturn(borrowId) {
    if (!confirm(t('confirmReturn'))) return
    try {
      await request(`/api/borrow/return/${borrowId}`, { method: 'POST' }, token)
      showNotice(t('returnOk'), 'success')
      void loadBorrows()
      void loadCatalog()
    } catch (e) {
      showNotice(e.message || 'Return failed', 'error')
    }
  }

  async function submitAddResource(e) {
    e.preventDefault()
    if (!isAdmin || !token) return
    const tp = String(addForm.type).trim()
    if (!addForm.title.trim() || !addForm.author.trim() || !tp) {
      showNotice(t('addResourceRequired'), 'error')
      return
    }
    const typeNum = Number(tp)
    if (![1, 2, 3].includes(typeNum)) {
      showNotice(t('addResourceTypeInvalid'), 'error')
      return
    }
    const body = {
      title: addForm.title.trim(),
      author: addForm.author.trim(),
      type: typeNum,
      file_format: addForm.file_format.trim() || null,
      cover_url: addForm.cover_url.trim() || null,
      file_url: addForm.file_url.trim() || null,
      total_copies: Math.max(1, Math.floor(Number(addForm.total_copies) || 1)),
      description: addForm.description.trim() || null,
      isbn: addForm.isbn.trim() || null
    }
    try {
      const created = await request('/api/resources', { method: 'POST', body: JSON.stringify(body) }, token)
      showNotice(t('addResourceSuccess'), 'success')
      setAddForm(emptyAddResourceForm())
      setShowAddResource(false)
      void loadCatalog()
      void fetchResourceAdmin()
      if (created?.resource_id != null) {
        navigate(`/book/${created.resource_id}`)
      }
    } catch (err) {
      showNotice(err.message || t('loadFail'), 'error')
    }
  }

  const total = resources.length
  const catCount = new Set(resources.map((r) => r.type || 'other')).size

  const users = usersPayload?.users ?? []
  const uTotal = usersPayload?.total ?? 0
  const uPage = usersPayload?.page ?? userListQuery.page
  const uTotalPages = usersPayload?.totalPages ?? 1
  const idCardFormatHint = t('profileIdCardFormatHint')

  const resTotalPages = Math.max(1, Math.ceil(resourceAdminList.length / RESOURCE_PAGE_SIZE))
  const resPageClamped = Math.min(resListPage, resTotalPages)
  const resSlice = resourceAdminList.slice(
    (resPageClamped - 1) * RESOURCE_PAGE_SIZE,
    resPageClamped * RESOURCE_PAGE_SIZE
  )

  function borrowUserLabel(rec) {
    const uid = rec?.user_id != null ? String(rec.user_id) : ''
    const un = rec?.username ? String(rec.username) : ''
    if (uid && un) return `${uid} · ${un}`
    return uid || un || '—'
  }

  function fmt(iso) {
    if (!iso) return '—'
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString()
  }

  function statusLabel(s) {
    const n = Number(s)
    if (n === 1) return t('statusOut')
    if (n === 2) return t('statusReturned')
    return String(s ?? '—')
  }

  return (
    <section className="view">
      <section className="dashboard-shell shell">
        <section className="dashboard-layout">
          <aside className="dashboard-sidebar card">
            <p className="section-kicker">{t('dashSidebarKicker')}</p>
            <h3>{t('dashMenuTitle')}</h3>
            <button
              type="button"
              className={`btn dash-tab-btn ${tab === 'summary' ? 'active' : ''}`}
              onClick={() => setTab('summary')}
            >
              {t('dashOverview')}
            </button>
            <button
              type="button"
              className={`btn dash-tab-btn ${tab === 'borrow' ? 'active' : ''}`}
              onClick={() => setTab('borrow')}
            >
              {t('dashBorrow')}
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  className={`btn dash-tab-btn ${tab === 'users' ? 'active' : ''}`}
                  onClick={() => setTab('users')}
                >
                  {t('usersTab')}
                </button>
                <button
                  type="button"
                  className={`btn dash-tab-btn ${tab === 'resources' && !showAddResource ? 'active' : ''}`}
                  onClick={() => {
                    setTab('resources')
                    setShowAddResource(false)
                  }}
                >
                  {t('resourcesTab')}
                </button>
                <button
                  type="button"
                  className={`btn dash-tab-btn ${tab === 'resources' && showAddResource ? 'active' : ''}`}
                  style={{ marginTop: 10 }}
                  onClick={() => {
                    setTab('resources')
                    setShowAddResource(true)
                  }}
                >
                  {t('addBookSidebarBtn')}
                </button>
              </>
            )}
            <p className="hint">
              {!isLoggedIn
                ? t('dashAccessHint')
                : isAdmin
                  ? t('dashAccessAdmin')
                  : t('dashAccessMember')}
            </p>
          </aside>

          <section className="dashboard-content">
            {tab === 'summary' && (
              <section className="card dash-panel">
                <div className="card-header">
                  <h2>{t('dashSummary')}</h2>
                </div>
                <section className="dashboard-summary">
                  <article className="summary-card">
                    <span className="summary-label">{t('catalogItems')}</span>
                    <strong>{total}</strong>
                  </article>
                  <article className="summary-card">
                    <span className="summary-label">{t('categories')}</span>
                    <strong>{catCount}</strong>
                  </article>
                  <article className="summary-card">
                    <span className="summary-label">{t('sessionLabel')}</span>
                    <strong>{isLoggedIn ? user?.username : t('guestSession')}</strong>
                  </article>
                </section>
              </section>
            )}

            {tab === 'borrow' && (
              <section className="card dash-panel">
                <div className="card-header">
                  <h2>{t('dashBorrow')}</h2>
                </div>
                {!isLoggedIn && <p className="hint">{t('dashAccessHint')}</p>}
                {isLoggedIn && (
                  <>
                    <h4>{isAdmin ? t('borrowRecordsAdmin') : t('borrowRecords')}</h4>
                    <h5 className="borrow-output-section-title">{t('onLoan')}</h5>
                    <BorrowTable
                      rows={borrows.current}
                      variant="current"
                      isAdmin={isAdmin}
                      t={t}
                      fmt={fmt}
                      statusLabel={statusLabel}
                      borrowUserLabel={borrowUserLabel}
                      onReturn={doReturn}
                    />
                    <h5 className="borrow-output-section-title" style={{ marginTop: 20 }}>
                      {t('pastLoans')}
                    </h5>
                    <BorrowTable
                      rows={borrows.history}
                      variant="history"
                      isAdmin={isAdmin}
                      t={t}
                      fmt={fmt}
                      statusLabel={statusLabel}
                      borrowUserLabel={borrowUserLabel}
                      onReturn={doReturn}
                    />
                  </>
                )}
              </section>
            )}

            {tab === 'users' && isAdmin && (
              <section className="card dash-panel">
                <div className="card-header dashboard-users-header">
                  <div className="dashboard-users-header-lead">
                    <p className="section-kicker">{t('dashAdminKicker')}</p>
                    <div className="dashboard-users-title-row">
                      <h2>{t('usersTab')}</h2>
                      <button
                        type="button"
                        className="btn primary dashboard-users-new-account"
                        aria-expanded={showAdminCreateUser}
                        onClick={() => {
                          setShowAdminCreateUser((open) => {
                            const next = !open
                            if (next) setAdminCreateForm(emptyAdminCreateUserForm())
                            return next
                          })
                        }}
                      >
                        {t('newAccountBtn')}
                      </button>
                    </div>
                    <p className="hint dashboard-users-role-hint" id="usersAdminHint">
                      {t('usersAdminHint')}
                    </p>
                  </div>
                  <div className="dashboard-users-filter-bar" id="adminUsersKeywordPanel">
                    <h3 className="dashboard-users-filter-title">{t('filterUsersHeading')}</h3>
                    <p className="hint dashboard-users-filter-hint">{t('filterUsersHint')}</p>
                    <div className="dashboard-users-filter-controls">
                      <label htmlFor="adminUserKeyword">{t('usersKeywordLabel')}</label>
                      <input
                        id="adminUserKeyword"
                        type="search"
                        autoComplete="off"
                        placeholder={t('adminUsersFilterPlaceholder')}
                        value={userKeyword}
                        onChange={(e) => setUserKeyword(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {showAdminCreateUser ? (
                  <div className="create-user-by-admin-panel" style={{ marginBottom: 18 }}>
                    <div className="card-header" style={{ marginBottom: 8 }}>
                      <h3 style={{ margin: 0 }}>{t('adminCreateUserHeading')}</h3>
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={() => setShowAdminCreateUser(false)}
                      >
                        {t('adminCreateUserCollapse')}
                      </button>
                    </div>
                    <p className="hint admin-create-user-intro">{t('adminCreateUserIntro')}</p>
                    <form
                      className="grid-form add-resource-form admin-create-user-form"
                      onSubmit={submitAdminCreateUser}
                      noValidate
                    >
                      <div className="add-resource-field">
                        <label htmlFor="adminCreateLast">{t('lastName')}</label>
                        <input
                          id="adminCreateLast"
                          autoComplete="family-name"
                          value={adminCreateForm.last_name}
                          onChange={(e) =>
                            setAdminCreateForm((f) => ({ ...f, last_name: e.target.value }))
                          }
                        />
                      </div>
                      <div className="add-resource-field">
                        <label htmlFor="adminCreateFirst">{t('firstName')}</label>
                        <input
                          id="adminCreateFirst"
                          autoComplete="given-name"
                          value={adminCreateForm.first_name}
                          onChange={(e) =>
                            setAdminCreateForm((f) => ({ ...f, first_name: e.target.value }))
                          }
                        />
                      </div>
                      <div className="add-resource-field">
                        <label htmlFor="adminCreateUser">{t('username')}</label>
                        <input
                          id="adminCreateUser"
                          autoComplete="username"
                          value={adminCreateForm.username}
                          onChange={(e) =>
                            setAdminCreateForm((f) => ({ ...f, username: e.target.value }))
                          }
                        />
                      </div>
                      <div className="add-resource-field">
                        <label htmlFor="adminCreateEmail">{t('email')}</label>
                        <input
                          id="adminCreateEmail"
                          type="email"
                          autoComplete="email"
                          value={adminCreateForm.email}
                          onChange={(e) =>
                            setAdminCreateForm((f) => ({ ...f, email: e.target.value }))
                          }
                        />
                      </div>
                      <div className="add-resource-span-all admin-create-mid-row">
                        <div className="add-resource-field admin-create-phone-field">
                          <label htmlFor="adminCreatePhone">{t('phone')}</label>
                          <input
                            id="adminCreatePhone"
                            inputMode="numeric"
                            maxLength={8}
                            autoComplete="tel"
                            placeholder={`${t('profilePhoneEightPlaceholder')}`}
                            value={adminCreateForm.phone}
                            onChange={(e) =>
                              setAdminCreateForm((f) => ({
                                ...f,
                                phone: filterPhoneDigits(e.target.value)
                              }))
                            }
                          />
                        </div>
                        <div className="add-resource-field admin-create-role-field">
                          <label htmlFor="adminCreateRole">{t('adminCreateUserRoleLabel')}</label>
                          <select
                            id="adminCreateRole"
                            className="admin-create-role-select"
                            value={adminCreateForm.role}
                            onChange={(e) =>
                              setAdminCreateForm((f) => ({ ...f, role: e.target.value }))
                            }
                          >
                            <option value="0">{t('adminRoleOption0')}</option>
                            <option value="1">{t('adminRoleOption1')}</option>
                            <option value="2">{t('adminRoleOption2')}</option>
                          </select>
                        </div>
                        <div className="add-resource-field admin-create-id-block">
                          <span style={{ fontWeight: 600 }}>{t('idCard')}</span>
                          {idCardFormatHint ? (
                            <p className="hint admin-create-id-hint">{idCardFormatHint}</p>
                          ) : null}
                          <div
                            className="profile-id-split"
                            style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
                          >
                            <input
                              className="profile-id-main"
                              id="adminCreateIdMain"
                              maxLength={7}
                              placeholder={t('profileIdCardMainPlaceholder')}
                              aria-label={t('idCard')}
                              value={adminCreateForm.id_main}
                              onChange={(e) =>
                                setAdminCreateForm((f) => ({
                                  ...f,
                                  id_main: filterIdMainInput(e.target.value)
                                }))
                              }
                            />
                            <span>(</span>
                            <input
                              className="profile-id-paren"
                              id="adminCreateIdParen"
                              maxLength={1}
                              style={{ width: 40 }}
                              placeholder={t('profileIdCardParenPlaceholder')}
                              aria-label={t('profileIdCardParenAria')}
                              value={adminCreateForm.id_paren}
                              onChange={(e) =>
                                setAdminCreateForm((f) => ({
                                  ...f,
                                  id_paren: filterIdParenInput(e.target.value)
                                }))
                              }
                            />
                            <span>)</span>
                          </div>
                        </div>
                      </div>
                      <div className="add-resource-field add-resource-span-2 admin-create-password-field">
                        <label htmlFor="adminCreatePwd">{t('password')}</label>
                        <input
                          id="adminCreatePwd"
                          type="password"
                          autoComplete="new-password"
                          value={adminCreateForm.password}
                          onChange={(e) =>
                            setAdminCreateForm((f) => ({ ...f, password: e.target.value }))
                          }
                        />
                      </div>
                      <button type="submit" className="btn primary add-resource-span-all">
                        {t('adminCreateUserSubmit')}
                      </button>
                    </form>
                  </div>
                ) : null}

                <div className="dashboard-users-table-panel">
                  <div className="table-wrap dashboard-users-table">
                    {!users.length ? (
                      <p>{t('usersNone')}</p>
                    ) : (
                      <table>
                        <thead>
                          <tr>
                            <th>{t('usersColId')}</th>
                            <th>{t('lastName')}</th>
                            <th>{t('firstName')}</th>
                            <th>{t('username')}</th>
                            <th>{t('phone')}</th>
                            <th>{t('email')}</th>
                            <th>{t('usersColIdCard')}</th>
                            <th>{t('usersColRole')}</th>
                            <th>{t('usersColStatus')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {users.map((u) => {
                            const rid = u.user_id
                            const ro = Number(u.role)
                            const st = Number(u.status)
                            const roleVal = [0, 1, 2].includes(ro) ? ro : 0
                            const statusVal = st === 0 || st === 1 ? st : 1
                            return (
                              <tr key={rid}>
                                <td>{rid}</td>
                                <td>{u.last_name || ''}</td>
                                <td>{u.first_name || ''}</td>
                                <td>{u.username || ''}</td>
                                <td>{u.phone || ''}</td>
                                <td>{u.email || ''}</td>
                                <td>{u.id_card_number != null && u.id_card_number !== '' ? u.id_card_number : '—'}</td>
                                <td className="admin-user-role-cell">
                                  <select
                                    className="admin-inline-select admin-user-role-select"
                                    aria-label={t('usersColRole')}
                                    value={String(roleVal)}
                                    onChange={(e) =>
                                      void updateUserRole(rid, roleVal, Number(e.target.value))
                                    }
                                  >
                                    <option value="0">{t('adminRoleOption0')}</option>
                                    <option value="1">{t('adminRoleOption1')}</option>
                                    <option value="2">{t('adminRoleOption2')}</option>
                                  </select>
                                </td>
                                <td className="admin-user-status-cell">
                                  <select
                                    className="admin-inline-select admin-user-status-select"
                                    aria-label={t('usersColStatus')}
                                    value={String(statusVal)}
                                    onChange={(e) =>
                                      void updateUserStatus(rid, statusVal, Number(e.target.value))
                                    }
                                  >
                                    <option value="0">{t('adminUserStatusOpt0')}</option>
                                    <option value="1">{t('adminUserStatusOpt1')}</option>
                                  </select>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                  <div
                    className={`admin-users-pagination${uTotalPages <= 1 ? ' hidden' : ''}`}
                    aria-label="Pagination"
                  >
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={uPage <= 1}
                      onClick={() =>
                        setUserListQuery((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                      }
                    >
                      {t('adminUsersPrev')}
                    </button>
                    <span className="admin-users-page-info">
                      {tf('adminUsersPageInfo', {
                        page: uPage,
                        totalPages: uTotalPages,
                        total: uTotal
                      })}
                    </span>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={uPage >= uTotalPages}
                      onClick={() =>
                        setUserListQuery((prev) => ({ ...prev, page: prev.page + 1 }))
                      }
                    >
                      {t('adminUsersNext')}
                    </button>
                  </div>
                </div>
              </section>
            )}

            {tab === 'resources' && isAdmin && (
              <section className="card dash-panel">
                <div className="card-header">
                  <div>
                    <p className="section-kicker">{t('dashCatalogMgmtKicker')}</p>
                    <h2>{t('resourcesTab')}</h2>
                  </div>
                  <button type="button" className="btn" onClick={() => void fetchResourceAdmin()}>
                    {t('resourceRefreshBtn')}
                  </button>
                </div>

                {showAddResource ? (
                  <div className="create-user-by-admin-panel" style={{ marginBottom: 18 }}>
                    <div className="card-header" style={{ marginBottom: 8 }}>
                      <h3 style={{ margin: 0 }}>{t('addResourceHeading')}</h3>
                      <button type="button" className="btn ghost" onClick={() => setShowAddResource(false)}>
                        {t('addResourceCollapse')}
                      </button>
                    </div>
                    <p className="hint add-resource-intro">{t('addResourceIntroHint')}</p>
                    <form className="grid-form add-resource-form" onSubmit={submitAddResource}>
                      <div className="add-resource-field add-resource-span-2">
                        <label htmlFor="addResTitle">{t('addResourceLabelTitle')}</label>
                        <input
                          id="addResTitle"
                          required
                          autoComplete="off"
                          value={addForm.title}
                          onChange={(e) => setAddForm((f) => ({ ...f, title: e.target.value }))}
                        />
                      </div>
                      <div className="add-resource-field add-resource-span-2">
                        <label htmlFor="addResAuthor">{t('addResourceLabelAuthor')}</label>
                        <input
                          id="addResAuthor"
                          required
                          autoComplete="off"
                          value={addForm.author}
                          onChange={(e) => setAddForm((f) => ({ ...f, author: e.target.value }))}
                        />
                      </div>
                      <div className="add-resource-field">
                        <label htmlFor="addResType">{t('addResourceLabelType')}</label>
                        <select
                          id="addResType"
                          required
                          value={addForm.type}
                          onChange={(e) => setAddForm((f) => ({ ...f, type: e.target.value }))}
                        >
                          <option value="">{t('addResourceTypePlaceholder')}</option>
                          <option value="1">{t('addResourceTypeOpt1')}</option>
                          <option value="2">{t('addResourceTypeOpt2')}</option>
                          <option value="3">{t('addResourceTypeOpt3')}</option>
                        </select>
                      </div>
                      <div className="add-resource-field">
                        <label htmlFor="addResIsbn">{t('addResourceLabelIsbn')}</label>
                        <input
                          id="addResIsbn"
                          autoComplete="off"
                          value={addForm.isbn}
                          onChange={(e) => setAddForm((f) => ({ ...f, isbn: e.target.value }))}
                        />
                      </div>
                      <div className="add-resource-field add-resource-span-2">
                        <label htmlFor="addResFileFormat">{t('addResourceLabelFileFormat')}</label>
                        <input
                          id="addResFileFormat"
                          autoComplete="off"
                          value={addForm.file_format}
                          onChange={(e) => setAddForm((f) => ({ ...f, file_format: e.target.value }))}
                        />
                      </div>
                      <div className="add-resource-field add-resource-span-2">
                        <label htmlFor="addResCoverUrl">{t('addResourceLabelCoverUrl')}</label>
                        <input
                          id="addResCoverUrl"
                          inputMode="url"
                          autoComplete="off"
                          value={addForm.cover_url}
                          onChange={(e) => setAddForm((f) => ({ ...f, cover_url: e.target.value }))}
                        />
                      </div>
                      <div className="add-resource-field add-resource-span-2">
                        <label htmlFor="addResFileUrl">{t('addResourceLabelFileUrl')}</label>
                        <input
                          id="addResFileUrl"
                          inputMode="url"
                          autoComplete="off"
                          value={addForm.file_url}
                          onChange={(e) => setAddForm((f) => ({ ...f, file_url: e.target.value }))}
                        />
                      </div>
                      <div className="add-resource-field">
                        <label htmlFor="addResTotalCopies">{t('addResourceLabelTotalCopies')}</label>
                        <input
                          id="addResTotalCopies"
                          type="number"
                          min={1}
                          step={1}
                          value={addForm.total_copies}
                          onChange={(e) => setAddForm((f) => ({ ...f, total_copies: e.target.value }))}
                        />
                      </div>
                      <div className="add-resource-field add-resource-span-2">
                        <label htmlFor="addResDescription">{t('addResourceLabelDescription')}</label>
                        <textarea
                          id="addResDescription"
                          rows={4}
                          value={addForm.description}
                          onChange={(e) => setAddForm((f) => ({ ...f, description: e.target.value }))}
                        />
                      </div>
                      <button type="submit" className="btn primary add-resource-span-all">
                        {t('addResourceBtn')}
                      </button>
                    </form>
                  </div>
                ) : null}

                <form
                  className="inline-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void fetchResourceAdmin()
                  }}
                >
                  <input
                    type="search"
                    placeholder={t('resourceSearchTitlePh')}
                    value={resFilters.title}
                    onChange={(e) => setResFilters((f) => ({ ...f, title: e.target.value }))}
                  />
                  <input
                    type="search"
                    placeholder={t('resourceSearchAuthorPh')}
                    value={resFilters.author}
                    onChange={(e) => setResFilters((f) => ({ ...f, author: e.target.value }))}
                  />
                  <select
                    aria-label={t('resourceTypeFilter')}
                    value={resFilters.type}
                    onChange={(e) => setResFilters((f) => ({ ...f, type: e.target.value }))}
                  >
                    <option value="">{t('resourceTypeAll')}</option>
                    <option value="1">{t('categoryType_1')}</option>
                    <option value="2">{t('categoryType_2')}</option>
                    <option value="3">{t('categoryType_3')}</option>
                  </select>
                  <button type="submit" className="btn primary">
                    {t('resourceSearchBtn')}
                  </button>
                </form>
                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table className="admin-resources-table">
                    <thead>
                      <tr>
                        <th>{t('colResource')}</th>
                        <th>{t('colTitle')}</th>
                        <th>{t('colAuthor')}</th>
                        <th>{t('colIsbn')}</th>
                        <th>{t('resourceColType')}</th>
                        <th>{t('resourceColTotalCopies')}</th>
                        <th>{t('resourceColAvailable')}</th>
                        <th>{t('resourceColStockActions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!resSlice.length ? (
                        <tr>
                          <td colSpan={8}>{t('noRecords')}</td>
                        </tr>
                      ) : (
                        resSlice.map((r) => {
                          const total = Math.max(0, Math.floor(Number(r.total_copies) || 0))
                          const borrowed = Math.max(0, Math.floor(Number(r.borrowed_count) || 0))
                          const available = Math.max(0, total - borrowed)
                          return (
                            <tr key={r.resource_id}>
                              <td>
                                <Link to={`/book/${r.resource_id}`}>{r.resource_id}</Link>
                              </td>
                              <td>{r.title || '—'}</td>
                              <td>{r.author || '—'}</td>
                              <td>{r.isbn || '—'}</td>
                              <td>{categoryTypeDisplayName(r.type, t)}</td>
                              <td>{r.total_copies != null ? String(r.total_copies) : '—'}</td>
                              <td>{String(available)}</td>
                              <td>
                                <AdminResourceStockCell
                                  resource={r}
                                  token={token}
                                  t={t}
                                  showNotice={showNotice}
                                  onUpdated={() => {
                                    void fetchResourceAdmin()
                                    void loadCatalog()
                                  }}
                                />
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <div
                  className={`admin-users-pagination admin-resources-pagination${resTotalPages <= 1 ? ' hidden' : ''}`}
                >
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={resPageClamped <= 1}
                    onClick={() => setResListPage((p) => Math.max(1, p - 1))}
                  >
                    {t('adminUsersPrev')}
                  </button>
                  <span className="admin-users-page-info">
                    {tf('resourcePageInfo', {
                      page: resPageClamped,
                      totalPages: resTotalPages,
                      count: resourceAdminList.length
                    })}
                  </span>
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={resPageClamped >= resTotalPages}
                    onClick={() => setResListPage((p) => p + 1)}
                  >
                    {t('adminUsersNext')}
                  </button>
                </div>
              </section>
            )}
          </section>
        </section>
      </section>
    </section>
  )
}

function BorrowTable({ rows, variant, isAdmin, t, fmt, statusLabel, borrowUserLabel, onReturn }) {
  const isCurrent = variant === 'current'
  return (
    <div className="borrow-records-table-wrap">
      <table className="borrow-records-table">
        <thead>
          <tr>
            <th>{t('colBorrowId')}</th>
            {isAdmin && <th>{t('colUser')}</th>}
            <th>{t('colResource')}</th>
            <th>{t('colTitle')}</th>
            <th>{t('colBorrowed')}</th>
            <th>{t('colDue')}</th>
            {isCurrent ? (
              <>
                <th>{t('colDaysLeft')}</th>
                <th>{t('colStatus')}</th>
                <th />
              </>
            ) : (
              <>
                <th>{t('colReturned')}</th>
                <th>{t('colFine')}</th>
                <th>{t('colStatus')}</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {!rows?.length ? (
            <tr>
              <td
                colSpan={isCurrent ? (isAdmin ? 10 : 9) : isAdmin ? 9 : 8}
                className="borrow-empty-cell"
              >
                {t('noRecords')}
              </td>
            </tr>
          ) : (
            rows.map((rec) => (
              <tr key={rec.borrow_id}>
                <td>{rec.borrow_id}</td>
                {isAdmin && <td>{borrowUserLabel(rec)}</td>}
                <td>{rec.resource_id}</td>
                <td>{rec.title}</td>
                <td>{fmt(rec.borrow_time)}</td>
                <td>{fmt(rec.due_time)}</td>
                {isCurrent ? (
                  <>
                    <td>
                      {rec.days_left != null && Number.isFinite(Number(rec.days_left))
                        ? String(Math.ceil(Number(rec.days_left)))
                        : '—'}
                    </td>
                    <td>{statusLabel(rec.status)}</td>
                    <td>
                      {Number(rec.status) === 1 ? (
                        <button
                          type="button"
                          className="btn btn-sm ghost"
                          onClick={() => onReturn(rec.borrow_id)}
                        >
                          {t('returnBtn')}
                        </button>
                      ) : (
                        ''
                      )}
                    </td>
                  </>
                ) : (
                  <>
                    <td>{fmt(rec.return_time)}</td>
                    <td>{rec.fine != null ? String(rec.fine) : '—'}</td>
                    <td>{statusLabel(rec.status)}</td>
                  </>
                )}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}
