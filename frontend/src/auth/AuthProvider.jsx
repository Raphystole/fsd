import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AuthContext } from './AuthContext'
import { apiError, apiFetch, setCsrfToken, subscribeSession } from './api'
import { hasPermission } from './permissions'

function clearPrivateCache() {
  try { sessionStorage.removeItem('fsd-conveyor-cv01-v1') } catch { /* The database remains the source of truth. */ }
}

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const applySession = useCallback(session => {
    setCsrfToken(session.csrf_token)
    setUser(session.user)
    setError('')
  }, [])
  const refreshUser = useCallback(async () => {
    const requestGeneration = generation.current
    const response = await apiFetch('/api/auth/me')
    if (response.status === 401) return null
    if (!response.ok) throw new Error(await apiError(response))
    const session = await response.json()
    if (requestGeneration !== generation.current) return null
    applySession(session)
    return session.user
  }, [applySession])

  useEffect(() => {
    const unsubscribe = subscribeSession(type => {
      generation.current += 1
      if (type === 'signed-out') { setCsrfToken(''); clearPrivateCache(); setUser(null) }
      else if (type === 'password-change-required') setUser(current => current ? { ...current, must_change_password: true } : current)
    })
    let active = true
    refreshUser()
      .catch(err => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false; unsubscribe() }
  }, [refreshUser])

  useEffect(() => {
    if (!user) return
    let lastCheck = Date.now()
    const check = () => {
      if (document.visibilityState === 'hidden' || Date.now() - lastCheck < 30_000) return
      lastCheck = Date.now()
      refreshUser().catch(() => {})
    }
    const interval = window.setInterval(check, 60_000)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [user, refreshUser])

  const login = useCallback(async (loginValue, password) => {
    generation.current += 1
    const response = await apiFetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: loginValue.trim(), password }),
    })
    if (!response.ok) throw new Error(await apiError(response, 'Connexion impossible. Vérifiez votre identifiant et votre mot de passe.'))
    const session = await response.json()
    applySession(session)
    return session.user
  }, [applySession])
  const logout = useCallback(async () => {
    const response = await apiFetch('/api/auth/logout', { method: 'POST' })
    if (!response.ok && response.status !== 401) throw new Error(await apiError(response, 'La déconnexion a échoué. Réessayez.'))
    generation.current += 1
    setCsrfToken(''); clearPrivateCache(); setUser(null); setError('')
  }, [])
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const response = await apiFetch('/api/auth/password', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    })
    if (!response.ok) throw new Error(await apiError(response, 'Le mot de passe n’a pas pu être modifié.'))
    generation.current += 1
    applySession(await response.json())
  }, [applySession])
  const value = useMemo(() => ({
    user, loading, error, login, logout, changePassword, refreshUser,
    can: (resource, mode = 'read') => hasPermission(user, resource, mode),
  }), [user, loading, error, login, logout, changePassword, refreshUser])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
