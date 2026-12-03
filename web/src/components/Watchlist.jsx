// Merkliste: gespeicherte Deals, Verfügbarkeits-Check und Abgleich mit einer
// Strecke ("welche davon liegen noch auf dem Weg?").

import { useState } from 'react'
import { detourTone, km, priceLabel, timeAgo } from '../format.js'

export default function Watchlist({ items, onRemove, onCheck, onRoute, busy, notify }) {
  const [start, setStart] = useState('')
  const [goal, setGoal] = useState('')
  const [filter, setFilter] = useState('all')

  const active = items.filter((i) => i.status !== 'gone')
  const gone = items.filter((i) => i.status === 'gone')
  const shown = filter === 'gone' ? gone : filter === 'route' ? active.filter((i) => i.detour_min != null) : active

  const checkRoute = async () => {
    if (!start.trim() || !goal.trim()) {
      notify('Start und Ziel für den Routenabgleich angeben', 'info')
      return
    }
    await onRoute(start, goal)
  }

  return (
    <div className="space-y-3">
      <section className="card p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">Merkliste</h2>
            <p className="text-[11px]" style={{ color: 'var(--faint)' }}>
              {active.length} verfügbar · {gone.length} nicht mehr da
            </p>
          </div>
          <button className="btn btn-ghost px-3 text-xs" onClick={onCheck} disabled={busy || items.length === 0}>
            {busy ? 'prüfe …' : 'Verfügbarkeit prüfen'}
          </button>
        </div>

        <div className="grid gap-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              className="field"
              placeholder="Start der Route"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
            <input
              className="field"
              placeholder="Ziel der Route"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </div>
          <button className="btn btn-primary" onClick={checkRoute} disabled={busy || active.length === 0}>
            Auf Route prüfen
          </button>
        </div>

        <div className="mt-3 flex items-center gap-1.5">
          {[
            ['all', `alle (${active.length})`],
            ['route', 'auf Route'],
            ['gone', `weg (${gone.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              className="chip chip-btn"
              onClick={() => setFilter(key)}
              style={
                filter === key
                  ? { background: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-ink)' }
                  : undefined
              }
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {shown.length === 0 && (
        <section className="card p-4">
          <p className="text-sm" style={{ color: 'var(--muted)' }}>
            Noch nichts gemerkt. Bei jeder Suche auf „☆ merken“ tippen – die Deals bleiben hier mit
            Preis und Umweg gespeichert.
          </p>
        </section>
      )}

      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {shown.map((r) => (
          <li key={r.ad_id} className="min-w-0">
            <div
              className="flex h-full flex-col overflow-hidden rounded-2xl border"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--surface)',
                opacity: r.status === 'gone' ? 0.6 : 1,
              }}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden" style={{ background: 'var(--surface-2)' }}>
                {r.image_url ? (
                  <img src={r.image_url} alt={r.title} loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full place-items-center text-xs" style={{ color: 'var(--faint)' }}>
                    kein Bild
                  </div>
                )}
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
                  style={{ background: 'linear-gradient(to top, rgba(0,0,0,.72), transparent)' }}
                />
                {r.status === 'gone' ? (
                  <span className="chip absolute left-2 top-2 border-0" style={{ background: 'rgba(120,20,30,.9)', color: '#ffe4e6' }}>
                    nicht mehr verfügbar
                  </span>
                ) : (
                  <span className={`chip absolute left-2 top-2 border-0 ${detourTone(r.detour_min)}`}>
                    {r.detour_min == null ? 'Umweg –' : `+${Math.round(r.detour_min)} Min.`}
                  </span>
                )}
                {r.route_km != null && (
                  <span
                    className="chip absolute right-2 top-2 border-0"
                    style={{ background: 'rgba(0,0,0,.55)', color: '#e5e7dd' }}
                  >
                    km {Math.round(r.route_km)}
                  </span>
                )}
                <span className="absolute bottom-2 left-2 text-sm font-semibold text-white drop-shadow">
                  {priceLabel(r)}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-3">
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="line-clamp-2 text-[13px] font-medium leading-snug hover:underline"
                >
                  {r.title}
                </a>
                <div className="mt-auto flex items-center justify-between gap-2 pt-1.5 text-[11px]" style={{ color: 'var(--faint)' }}>
                  <span className="truncate">
                    {r.plz} {r.city}
                  </span>
                  <button
                    className="shrink-0 rounded-lg px-2 underline-offset-2 hover:bg-[var(--surface-2)] hover:underline"
                    style={{ minHeight: '2.25rem' }}
                    onClick={() => onRemove(r.ad_id)}
                  >
                    entfernen
                  </button>
                </div>
                {r.last_seen_at && (
                  <div className="pt-0.5 text-[10px]" style={{ color: 'var(--faint)' }}>
                    zuletzt gesehen {timeAgo(r.last_seen_at)}
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}