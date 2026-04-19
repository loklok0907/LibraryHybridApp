import { useCallback, useEffect, useRef } from 'react'
import { useLocale } from '../i18n/LocaleContext.jsx'

const READER_ID = 'react-home-isbn-reader'

const scanConfig = {
  fps: 10,
  qrbox: { width: 300, height: 150 }
}

async function getHtml5QrcodeCameraConfig(Html5Qrcode) {
  if (typeof Html5Qrcode.getCameras === 'function') {
    try {
      const cameras = await Html5Qrcode.getCameras()
      if (cameras && cameras.length > 0) {
        const labelOf = (c) => String(c.label || '').toLowerCase()
        const scoreCam = (c) => {
          const lab = labelOf(c)
          let s = 0
          if (/obs|virtual|dummy|null|screen capture/i.test(lab)) s -= 200
          if (/back|rear|environment/i.test(lab)) s += 80
          if (/facetime|face hd|face time|iphone|ipad/i.test(lab)) s += 60
          if (/front|user|macbook|built-in|built in|integrated/i.test(lab)) s += 50
          if (/usb|hd webcam|camera/i.test(lab)) s += 15
          return s
        }
        const sorted = [...cameras].sort((a, b) => scoreCam(b) - scoreCam(a))
        return { deviceId: { exact: sorted[0].id } }
      }
    } catch (e) {
      console.warn('getCameras failed', e)
    }
  }
  return { facingMode: 'user' }
}

/**
 * Fullscreen ISBN scanner (parity with legacy `public/index.html` + `app.js`).
 */
export default function HomeIsbnScannerModal({ open, onClose, onScanDecoded }) {
  const { t } = useLocale()
  const scannerRef = useRef(null)
  const resultRef = useRef(null)
  const onDecodedRef = useRef(onScanDecoded)

  useEffect(() => {
    onDecodedRef.current = onScanDecoded
  }, [onScanDecoded])

  const dispose = useCallback(async () => {
    const scanner = scannerRef.current
    scannerRef.current = null
    if (!scanner) return
    try {
      const p = scanner.stop()
      if (p && typeof p.then === 'function') await p
    } catch {
      /* ignore */
    }
    try {
      if (typeof scanner.clear === 'function') scanner.clear()
    } catch {
      /* ignore */
    }
    const el = document.getElementById(READER_ID)
    if (el) el.innerHTML = ''
  }, [])

  useEffect(() => {
    if (!open) {
      void dispose()
      return
    }

    const resultEl = resultRef.current
    let cancelled = false

    void (async () => {
      if (resultEl) {
        resultEl.textContent = t('camOpen')
        resultEl.style.color = '#000'
      }

      await dispose()

      if (cancelled) return

      let Html5Qrcode
      try {
        ;({ Html5Qrcode } = await import('html5-qrcode'))
      } catch (e) {
        if (resultEl) {
          resultEl.textContent = `${t('scanError')} ${e?.message || e}`
          resultEl.style.color = 'red'
        }
        return
      }

      let scanner
      try {
        scanner = new Html5Qrcode(READER_ID)
        scannerRef.current = scanner
      } catch (e) {
        if (resultEl) {
          resultEl.textContent = `${t('scanError')}${e?.message || e}`
          resultEl.style.color = 'red'
        }
        return
      }

      let camConfig
      try {
        camConfig = await getHtml5QrcodeCameraConfig(Html5Qrcode)
      } catch {
        camConfig = { facingMode: 'user' }
      }

      if (cancelled) {
        await dispose()
        return
      }

      try {
        await scanner.start(
          camConfig,
          scanConfig,
          (decodedText) => {
            const raw = String(decodedText ?? '').trim()
            if (resultEl) {
              resultEl.textContent = `${t('scanSuccessful')}${raw}`
              resultEl.style.color = 'green'
            }
            void (async () => {
              try {
                await scanner.stop()
              } catch {
                /* ignore */
              }
              try {
                if (typeof scanner.clear === 'function') scanner.clear()
              } catch {
                /* ignore */
              }
              scannerRef.current = null
              const el = document.getElementById(READER_ID)
              if (el) el.innerHTML = ''
              onDecodedRef.current?.(raw)
            })()
          },
          () => {}
        )
      } catch (err) {
        if (resultEl) {
          resultEl.textContent = `${t('scanError')}${err?.message || err}`
          resultEl.style.color = 'red'
        }
        await dispose()
      }
    })()

    return () => {
      cancelled = true
      void dispose()
    }
  }, [open, dispose, t])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <div
      className={`isbn-scanner-modal${open ? ' is-open' : ''}`}
      aria-hidden={open ? 'false' : 'true'}
    >
      <button
        type="button"
        className="isbn-scanner-modal__backdrop"
        tabIndex={-1}
        aria-label={t('scannerCloseFab')}
        onClick={onClose}
      />
      <div className="isbn-scanner-modal__frame">
        <div
          className="isbn-scanner__panel isbn-scanner__panel--google isbn-scanner-modal__card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="react-home-scantitle"
        >
          <div className="isbn-scanner-modal__toolbar">
            <h2 id="react-home-scantitle" className="isbn-scanner__title isbn-scanner-modal__title">
              {t('scantitle')}
            </h2>
            <button
              type="button"
              className="btn ghost isbn-scanner-modal__close"
              aria-label={t('scannerCloseFab')}
              onClick={onClose}
            >
              ×
            </button>
          </div>
          <div className="isbn-scanner__inner isbn-scanner-modal__body">
            <div id={READER_ID} className="isbn-scanner__viewport" />
            <p ref={resultRef} className="isbn-scanner__result">
              {t('scanResult')}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
