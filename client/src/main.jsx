import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { NoticeProvider } from './context/NoticeContext.jsx'
import { LocaleProvider } from './i18n/LocaleContext.jsx'
import '../../public/styles.css'
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <NoticeProvider>
        <LocaleProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </LocaleProvider>
      </NoticeProvider>
    </BrowserRouter>
  </StrictMode>
)
