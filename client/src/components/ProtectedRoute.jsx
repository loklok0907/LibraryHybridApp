import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

export default function ProtectedRoute({ children }) {
  const { isLoggedIn } = useAuth()
  const loc = useLocation()
  if (!isLoggedIn) {
    return <Navigate to="/auth" replace state={{ from: loc.pathname }} />
  }
  return children
}
