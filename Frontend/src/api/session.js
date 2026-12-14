const tokenKey = 'heartbeatAccessToken'
export const sessionExpired = 'heartbeat-session-expired'

export function saveToken(token) {
  sessionStorage.setItem(tokenKey, token)
}

export function clearToken() {
  sessionStorage.removeItem(tokenKey)
}

export async function patientFetch(path, options = {}) {
  const token = sessionStorage.getItem(tokenKey)
  const headers = new Headers(options.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(path, { ...options, headers })
  if (response.status === 401 && token === sessionStorage.getItem(tokenKey)) {
    clearToken()
    window.dispatchEvent(new Event(sessionExpired))
  }
  return response
}

export async function loadPatient(signal) {
  if (!sessionStorage.getItem(tokenKey)) return null
  const response = await patientFetch('/api/auth/me', { signal })
  if (!response.ok) throw new Error('Could not verify your session.')
  return response.json()
}

export async function signIn(mode, details, signal) {
  const response = await fetch(`/api/auth/${mode}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(details),
    signal,
  })
  const result = await response.json()
  if (!response.ok) {
    throw new Error(typeof result.detail === 'string' ? result.detail : 'Check the details you entered and try again.')
  }
  return result
}
