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

  settings: () => req('/settings'),
  saveTelegram: (body) => req('/settings/telegram', { method: 'POST', body: JSON.stringify(body) }),
  clearTelegram: () => req('/settings/telegram', { method: 'DELETE' }),
  testTelegram: () => req('/settings/telegram/test', { method: 'POST' }),
  telegramUpdates: () => req('/settings/telegram/updates'),

}