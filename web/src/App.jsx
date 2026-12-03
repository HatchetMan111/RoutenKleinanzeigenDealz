import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import Header from './components/Header.jsx'
import SearchPanel from './components/SearchPanel.jsx'
import RouteMap from './components/RouteMap.jsx'
import ResultsList from './components/ResultsList.jsx'
import DetailDrawer from './components/DetailDrawer.jsx'
import SavedSearches from './components/SavedSearches.jsx'
import Watchlist from './components/Watchlist.jsx'
import NotificationsPanel from './components/NotificationsPanel.jsx'
import SettingsPanel from './components/SettingsPanel.jsx'
import Toast from './components/Toast.jsx'

const initialForm = {
  start: '',
  goal: '',
  queries: [],
  mode: 'query',
  radiusKm: 10,
  maxDetourMin: 20,
  categoryId: '',
  exactDetour: true,
}

// Einmalig prüfen, ob wir auf einem schmalen Gerät sind (für das einklappbare
// Suchformular). Kein Resize-Listener nötig – ein Wechsel der Klasse ist genug.
const isNarrow = () => window.matchMedia('(max-width: 1023px)').matches

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('rd-theme') || 'dark')
  const [tab, setTab] = useState('search')
  const [form, setForm] = useState(initialForm)
  const [jobId, setJobId] = useState(() => new URLSearchParams(location.search).get('job'))
  const [job, setJob] = useState(null)
  const [maxDetour, setMaxDetour] = useState(null)
  const [detailUrl, setDetailUrl] = useState(null)
  const [saved, setSaved] = useState([])
  const [watch, setWatch] = useState([])
  const [watchBusy, setWatchBusy] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [toast, setToast] = useState(null)
  const [config, setConfig] = useState(null)
  const [condensed, setCondensed] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)

  const notify = useCallback((text, tone = 'ok') => setToast({ text, tone, id: Date.now() }), [])
  const refreshSide = useCallback(() => {
    api.searches().then(setSaved).catch(() => {})
    api.notifications().then(setNotifications).catch(() => {})
    api.watchlist().then(setWatch).catch(() => {})
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#0a0e0b' : '#f4f6f1')
    localStorage.setItem('rd-theme', theme)
  }, [theme])

  useEffect(() => {
    api.config().then(setConfig).catch(() => {})
    refreshSide()
  }, [refreshSide])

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
        mode: values.mode || 'query',
        queries: values.mode === 'free' ? [] : values.queries,
        radiusKm: Number(values.radiusKm) || 10,
        categoryId: values.categoryId || null,
        maxDetourMin: values.maxDetourMin ? Number(values.maxDetourMin) : null,
        exactDetour: values.exactDetour !== false,
      }
      try {
        const { jobId: id } = await api.createJob(payload)
        setJob(null)
        setMaxDetour(payload.maxDetourMin)
        setJobId(id)
        setTab('search')
        if (isNarrow()) setCondensed(true)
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
          queries: values.mode === 'free' ? [] : values.queries,
          name:
            values.name ||
            `${values.mode === 'free' ? 'Zu verschenken' : values.queries.join(', ')} · ${values.start} → ${values.goal}`,
          radiusKm: Number(values.radiusKm) || 10,
          maxDetourMin: values.maxDetourMin ? Number(values.maxDetourMin) : null,
          exactDetour: values.exactDetour !== false,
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
          if (isNarrow()) setCondensed(true)
        }
      } catch (err) {
        notify(String(err.message || err), 'err')
      }
    },
    [notify, refreshSide],
  )

  const toggleWatch = useCallback(
    async (item) => {
      try {
        if (watch.some((w) => w.ad_id === item.ad_id)) {
          await api.watchRemove(item.ad_id)
          setWatch((list) => list.filter((w) => w.ad_id !== item.ad_id))
          notify('Von der Merkliste entfernt.', 'info')
        } else {
          await api.watchAdd({ ...item, job_id: job?.id })
          refreshSide()
          notify('Gemerkt – bleibt mit Preis und Umweg gespeichert.')
        }
      } catch (err) {
        notify(String(err.message || err), 'err')
      }
    },
    [watch, job, refreshSide, notify],
  )

  const checkWatch = useCallback(async () => {
    setWatchBusy(true)
    try {
      const res = await api.watchCheck()
      refreshSide()
      notify(
        `${res.checked} geprüft · ${res.changed} Preisänderung · ${res.gone} nicht mehr verfügbar`,
        res.gone ? 'info' : 'ok',
      )
    } catch (err) {
      notify(String(err.message || err), 'err')
    } finally {
      setWatchBusy(false)
    }
  }, [refreshSide, notify])

  const watchRoute = useCallback(
    async (start, goal) => {
      setWatchBusy(true)
      try {
        const res = await api.watchRoute(start, goal)
        refreshSide()
        const near = res.items.filter((i) => i.detour_min != null && i.detour_min <= 30).length
        notify(`${near} Deals liegen auf der Route ${res.start} → ${res.goal}.`)
      } catch (err) {
        notify(String(err.message || err), 'err')
      } finally {
        setWatchBusy(false)
      }
    },
    [refreshSide, notify],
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
    () =>
      maxDetour == null
        ? results
        : results.filter((r) => r.detour_min != null && r.detour_min <= maxDetour),
    [results, maxDetour],
  )

  const running = job?.status === 'running' || job?.status === 'queued'

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        theme={theme}
        onTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        tab={tab}
        onTab={setTab}
        unread={notifications.filter((n) => !n.read_at).length}
        onBell={() => setNotifOpen(true)}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 pb-8 pt-3 sm:px-4 lg:grid lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-start lg:gap-4">
        <div className="min-w-0 space-y-3">
          {tab === 'search' && (
            <SearchPanel
              form={form}
              setForm={setForm}
              onSubmit={startSearch}
              onSave={saveSearch}
              config={config}
              busy={running}
              condensed={condensed}
              onExpand={() => setCondensed(false)}
              job={job}
            />
          )}
          {tab === 'saved' && (
            <SavedSearches items={saved} onRun={runSaved} onDelete={removeSaved} />
          )}
          {tab === 'watch' && (
            <Watchlist
              items={watch}
              onRemove={async (id) => {
                await api.watchRemove(id)
                refreshSide()
              }}
              onCheck={checkWatch}
              onRoute={watchRoute}
              busy={watchBusy}
              notify={notify}
            />
          )}
          {tab === 'settings' && <SettingsPanel notify={notify} />}
          <div className="hidden lg:block">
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
        </div>

        <div className="mt-3 min-w-0 space-y-3 lg:mt-0">
          <RouteMap job={job} results={visible} onSelect={(r) => setDetailUrl(r.url)} />
          <ResultsList
            job={job}
            items={visible}
            total={results.length}
            maxDetour={maxDetour}
            onMaxDetour={setMaxDetour}
            onSelect={(r) => setDetailUrl(r.url)}
            running={running}
            watched={new Set(watch.map((w) => w.ad_id))}
            onWatch={toggleWatch}
          />
          <div className="lg:hidden">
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
                  setCondensed(true)
                }
              }}
            />
          </div>
        </div>
      </main>

      <footer className="safe-bottom mt-auto border-t px-4 pt-4 text-center text-[11px]" style={{ borderColor: 'var(--border)', color: 'var(--faint)' }}>
        RoutenDealz · lokale Streckensuche · Umweg in Minuten, nicht Luftlinie
      </footer>

      {notifOpen && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setNotifOpen(false)} />
          <div
            className="relative h-full w-full max-w-sm overflow-auto border-l p-3"
            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
          >
            <div className="mb-2 flex justify-end">
              <button className="btn btn-ghost px-3 text-xs" onClick={() => setNotifOpen(false)}>
                Schließen
              </button>
            </div>
            <NotificationsPanel
              items={notifications}
              onRead={async () => {
                await api.notificationsRead()
                refreshSide()
              }}
              onOpen={(n) => {
                setNotifOpen(false)
                if (n.job_id) {
                  setJobId(n.job_id)
                  setMaxDetour(null)
                  setCondensed(isNarrow())
                }
              }}
            />
          </div>
        </div>
      )}
      {detailUrl && <DetailDrawer url={detailUrl} onClose={() => setDetailUrl(null)} />}
      {toast && <Toast key={toast.id} toast={toast} onDone={() => setToast(null)} />}
    </div>
  )
}