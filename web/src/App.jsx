import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import Header from './components/Header.jsx'
import SearchPanel from './components/SearchPanel.jsx'
import RouteMap from './components/RouteMap.jsx'
import ResultsList from './components/ResultsList.jsx'
import DetailDrawer from './components/DetailDrawer.jsx'
import SavedSearches from './components/SavedSearches.jsx'
import NotificationsPanel from './components/NotificationsPanel.jsx'
import AuthDialog from './components/AuthDialog.jsx'
import Toast from './components/Toast.jsx'

const initialForm = {
  start: '',
  goal: '',
  query: '',
  radiusKm: 10,
  maxDetourMin: 20,
  categoryId: '',
}

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('rd-theme') || 'dark')
  const [tab, setTab] = useState('search')
  const [form, setForm] = useState(initialForm)
  const [jobId, setJobId] = useState(() => new URLSearchParams(location.search).get('job'))
  const [job, setJob] = useState(null)
  const [maxDetour, setMaxDetour] = useState(null)
  const [user, setUser] = useState(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [detailUrl, setDetailUrl] = useState(null)
  const [saved, setSaved] = useState([])
  const [notifications, setNotifications] = useState([])
  const [toast, setToast] = useState(null)
  const [config, setConfig] = useState(null)

  const notify = useCallback((text, tone = 'ok') => setToast({ text, tone, id: Date.now() }), [])

  // Theme-Klasse am <html> + merken
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    localStorage.setItem('rd-theme', theme)
  }, [theme])

  // Grundzustand laden
  useEffect(() => {
    api.config().then(setConfig).catch(() => {})
    api.me().then((r) => setUser(r.user)).catch(() => {})
    refreshSide()
  }, [])

  const refreshSide = useCallback(() => {
    api.searches().then(setSaved).catch(() => {})
    api.notifications().then(setNotifications).catch(() => {})
  }, [])

  // Job laden und pollen, solange er läuft
  useEffect(() => {
    if (!jobId) return
    let alive = true
    let timer
    const load = async () => {
      try {
        const data = await api.job(jobId, maxDetour)
        if (!alive) return
        setJob(data)
        if (data.status === 'running' || data.status === 'queued') {
          timer = setTimeout(load, 1600)
        } else if (data.status === 'error') {
          notify(data.error || 'Suche fehlgeschlagen', 'err')
        } else if (data.status === 'done' && data.count > 0) {
          refreshSide()
        }
      } catch (err) {
        if (alive) notify(String(err.message || err), 'err')
      }
    }
    load()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [jobId, maxDetour, notify, refreshSide])

  const startSearch = useCallback(
    async (values) => {
      const payload = {
        start: values.start,
        goal: values.goal,
        query: values.query,
        radiusKm: Number(values.radiusKm) || 10,
        categoryId: values.categoryId || null,
        maxDetourMin: values.maxDetourMin ? Number(values.maxDetourMin) : null,
      }
      try {
        const { jobId: id } = await api.createJob(payload)
        setJob(null)
        setMaxDetour(payload.maxDetourMin)
        setJobId(id)
        setTab('search')
      } catch (err) {
        notify(String(err.message || err), 'err')
      }
    },
    [notify],
  )

  const saveSearch = useCallback(
    async (values) => {
      try {
        await api.createSearch({
          ...values,
          name: values.name || `${values.query} · ${values.start} → ${values.goal}`,
          radiusKm: Number(values.radiusKm) || 10,
          maxDetourMin: values.maxDetourMin ? Number(values.maxDetourMin) : null,
        })
        refreshSide()
        notify('Suche gespeichert – der Wächter meldet neue Treffer.')
      } catch (err) {
        notify(String(err.message || err), 'err')
      }
    },
    [notify, refreshSide],
  )

  const runSaved = useCallback(
    async (id) => {
      notify('Suche läuft …')
      try {
        const res = await api.runSearch(id)
        refreshSide()
        notify(
          res.new > 0 ? `${res.new} neue Treffer gefunden.` : 'Keine neuen Treffer.',
          res.new > 0 ? 'ok' : 'info',
        )
        if (res.job_id) {
          setJobId(res.job_id)
          setMaxDetour(null)
        }
      } catch (err) {
        notify(String(err.message || err), 'err')
      }
    },
    [notify, refreshSide],
  )

  const removeSaved = useCallback(
    async (id) => {
      await api.deleteSearch(id)
      refreshSide()
      notify('Gespeicherte Suche gelöscht.', 'info')
    },
    [notify, refreshSide],
  )

  const results = useMemo(() => job?.results || [], [job])
  const visible = useMemo(
    () => (maxDetour == null ? results : results.filter((r) => r.detour_min != null && r.detour_min <= maxDetour)),
    [results, maxDetour],
  )

  return (
    <div className="min-h-screen">
      <Header
        theme={theme}
        onTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        user={user}
        onAuth={() => setAuthOpen(true)}
        onLogout={async () => {
          await api.logout()
          setUser(null)
          notify('Abgemeldet.', 'info')
        }}
        tab={tab}
        onTab={setTab}
        unread={notifications.filter((n) => !n.read_at).length}
      />

      <main className="mx-auto grid max-w-7xl gap-4 px-4 pb-16 pt-4 lg:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          {tab === 'search' ? (
            <SearchPanel
              form={form}
              setForm={setForm}
              onSubmit={startSearch}
              onSave={saveSearch}
              config={config}
              busy={job?.status === 'running' || job?.status === 'queued'}
            />
          ) : (
            <SavedSearches items={saved} onRun={runSaved} onDelete={removeSaved} />
          )}
          <NotificationsPanel
            items={notifications}
            onRead={async () => {
              await api.notificationsRead()
              refreshSide()
            }}
            onOpen={(n) => {
              if (n.job_id) {
                setJobId(n.job_id)
                setMaxDetour(null)
              }
            }}
          />
        </div>

        <div className="space-y-4">
          <RouteMap job={job} results={visible} onSelect={(r) => setDetailUrl(r.url)} />
          <ResultsList
            job={job}
            items={visible}
            total={results.length}
            maxDetour={maxDetour}
            onMaxDetour={setMaxDetour}
            onSelect={(r) => setDetailUrl(r.url)}
          />
        </div>
      </main>

      {detailUrl && <DetailDrawer url={detailUrl} onClose={() => setDetailUrl(null)} />}
      {authOpen && (
        <AuthDialog
          onClose={() => setAuthOpen(false)}
          onSuccess={(u) => {
            setUser(u)
            setAuthOpen(false)
            refreshSide()
            notify(`Willkommen, ${u.email}`)
          }}
        />
      )}
      {toast && <Toast key={toast.id} toast={toast} onDone={() => setToast(null)} />}
    </div>
  )
}