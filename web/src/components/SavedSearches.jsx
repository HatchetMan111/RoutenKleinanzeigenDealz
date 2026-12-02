// Gespeicherte Suchen: laufen im Hintergrund weiter, "Jetzt prüfen" startet sofort.

import { timeAgo } from '../format.js'

export default function SavedSearches({ items, onRun, onDelete }) {
  return (
    <section className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold tracking-tight">Gespeicherte Suchen</h2>
        <span className="chip">{items.length}</span>
      </div>

      {items.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--muted)' }}>
          Noch nichts gespeichert. Über „Speichern“ im Suchformular legt der Wächter eine Suche an.
        </p>
      )}

      <ul className="space-y-2">
        {items.map((s) => (
          <li
            key={s.id}
            className="rounded-xl border p-3"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{s.name}</div>
                <div className="truncate text-[11px]" style={{ color: 'var(--faint)' }}>
                  {s.query} · {s.start_label} → {s.goal_label}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  <span className="chip">alle {s.interval_min} Min.</span>
                  {s.max_detour_min != null && <span className="chip">≤ {s.max_detour_min} Min.</span>}
                  <span className="chip">
                    {s.last_run_at ? `geprüft ${timeAgo(s.last_run_at)}` : 'noch nicht geprüft'}
                  </span>
                  {s.last_new_count > 0 && <span className="chip chip-accent">{s.last_new_count} neu</span>}
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-1">
                <button className="btn btn-ghost px-2.5 py-1 text-xs" onClick={() => onRun(s.id)}>
                  Jetzt prüfen
                </button>
                <button className="btn btn-ghost px-2.5 py-1 text-xs" onClick={() => onDelete(s.id)}>
                  Löschen
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}