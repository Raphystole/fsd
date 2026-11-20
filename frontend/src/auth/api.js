let csrfToken = ''
const sessionListeners = new Set()

export function setCsrfToken(value) { csrfToken = value || '' }
export function subscribeSession(listener) {
  sessionListeners.add(listener)
  return () => sessionListeners.delete(listener)
}
function notify(type) { for (const listener of sessionListeners) listener(type) }

export async function apiFetch(path, options = {}) {
  if (typeof path !== 'string' || !path.startsWith('/api/')) throw new Error('Cette requête doit cibler l’API de maintenance.')
  const requestToken = csrfToken
  const method = (options.method || 'GET').toUpperCase()
  const headers = new Headers(options.headers)
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && requestToken) headers.set('X-CSRF-Token', requestToken)
  const response = await fetch(path, { ...options, method, headers, credentials: 'same-origin', cache: 'no-store', redirect: 'error' })
  if (response.status === 401 && path !== '/api/auth/login' && requestToken === csrfToken) notify('signed-out')
  if (response.status === 403) {
    const error = await response.clone().json().catch(() => null)
    if (error?.detail?.code === 'password_change_required' && requestToken === csrfToken) notify('password-change-required')
  }
  return response
}

export async function apiError(response, fallback = 'Le service est indisponible. Réessayez.') {
  const result = await response.json().catch(() => null)
  return typeof result?.detail === 'string' ? result.detail : result?.detail?.message || fallback
}
