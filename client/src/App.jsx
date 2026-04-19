import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import AuthPage from './pages/AuthPage.jsx'
import BookDetailPage from './pages/BookDetailPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import HomePage from './pages/HomePage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import StaticInfoPage from './pages/StaticInfoPage.jsx'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="auth" element={<AuthPage />} />
        <Route path="book/:id" element={<BookDetailPage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="help" element={<StaticInfoPage kind="help" />} />
        <Route path="about" element={<StaticInfoPage kind="about" />} />
        <Route path="contact" element={<StaticInfoPage kind="contact" />} />
        <Route
          path="profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
