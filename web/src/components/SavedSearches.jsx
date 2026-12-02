// Gespeicherte Suchen: laufen im Hintergrund weiter, "Jetzt prüfen" startet sofort.

import { timeAgo } from '../format.js'

export default function SavedSearches({ items, onRun, onDelete }) {
  return (
    <section className="card p-4">
      <h2 className="mb-3 text-sm font-semibold">Gespeicherte Suchen</h2>
      {items.length === 0 && (
        <p className="text-sm text-zinc-500">
          Noch nichts gespeichert. Über „Speichern“ im Suchformular legt der Wächter eine Suche an.
        </p>
      )}
      <ul className="space-y-2">
        {items.map((s) => (
          <li key={s.id} className="rounded-xl border border-white/10 bg-ink-950/50 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{s.name}</div>
                <div className="truncate text-[11px] text-zinc-500">
                  {s.query} · {s.start_label} → {s.goal_label}
                </div>
                <div className="mt-1 flex flex-wrap gap-1 text-[11px] text-zinc-500">
                  <span className="chip bg-white/5">alle {s.interval_min} Min.</span>
                  {s.max_detour_min != null && <span className="chip bg-white/5">≤ {s.max_detour_min} Min.</span>}
                  <span className="chip bg-white/5">
                    {s.last_run_at ? `geprüft ${timeAgo(s.last_run_at)}` : 'noch nicht geprüft'}
                  </span>
                  {s.last_new_count > 0 && (
                    <span className="chip bg-lime-400/20 text-lime-300">{s.last_new_count} neu</span>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-1">
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => onRun(s.id)}>
                  Jetzt prüfen
                </button>
                <button className="btn-ghost px-2 py-1 text-xs" onClick={() => onDelete(s.id)}>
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