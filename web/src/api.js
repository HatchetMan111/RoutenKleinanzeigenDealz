// Schlanker API-Client – alle Rufe gehen unter /api (Dev: Vite-Proxy).

async function req(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const body = await res.json()
      detail = body.detail || detail
    } catch {
      /* Antwort war kein JSON */
    }
    throw new Error(detail)
  }
  if (res.status === 204) return null
  return res.json()
}

export const api = {
  health: () => req('/health'),
  config: () => req('/config'),
  autocomplete: (q) => req(`/autocomplete?q=${encodeURIComponent(q)}`),

  createJob: (body) => req('/jobs', { method: 'POST', body: JSON.stringify(body) }),
  job: (id, maxDetour) =>
    req(`/jobs/${id}${maxDetour != null ? `?maxDetour=${maxDetour}` : ''}`),
  jobs: () => req('/jobs'),
  deleteJob: (id) => req(`/jobs/${id}`, { method: 'DELETE' }),

  detail: (url) => req(`/detail?url=${encodeURIComponent(url)}`),

  searches: () => req('/searches'),
  createSearch: (body) => req('/searches', { method: 'POST', body: JSON.stringify(body) }),
  runSearch: (id) => req(`/searches/${id}/run`, { method: 'POST' }),
  deleteSearch: (id) => req(`/searches/${id}`, { method: 'DELETE' }),

  notifications: () => req('/notifications'),
  notificationsRead: () => req('/notifications/read', { method: 'POST' }),

  me: () => req('/auth/me'),
  login: (email, password) =>
    req('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (email, password) =>
    req('/auth/register', { method: 'POST', body: JSON.stringify({ email, password }) }),
  logout: () => req('/auth/logout', { method: 'POST' }),
}