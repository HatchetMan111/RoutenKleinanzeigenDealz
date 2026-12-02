// Trefferliste mit Umweg-Ampel und Filterleiste.

import { useMemo, useState } from 'react'
import { detourTone, km, minutes, priceLabel } from '../format.js'

const FILTERS = [5, 10, 20, 30]

export default function ResultsList({ job, items, total, maxDetour, onMaxDetour, onSelect }) {
  const [sort, setSort] = useState('detour')
  const sorted = useMemo(() => {
    const copy = [...items]
    if (sort === 'detour') copy.sort((a, b) => (a.detour_min ?? 1e9) - (b.detour_min ?? 1e9))
    if (sort === 'price') copy.sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9))
    if (sort === 'distance') copy.sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9))
    return copy
  }, [items, sort])

  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">
          {job ? `${items.length} Treffer` : 'Noch keine Suche'}
          {job && total !== items.length && <span className="text-zinc-500"> von {total}</span>}
        </h2>
        <div className="ml-auto flex items-center gap-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => onMaxDetour(maxDetour === f ? null : f)}
              className={`chip ${
                maxDetour === f ? 'bg-lime-400 text-ink-950' : 'bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              ≤ {f} Min.
            </button>
          ))}
          <button
            onClick={() => onMaxDetour(null)}
            className={`chip ${maxDetour == null ? 'bg-lime-400 text-ink-950' : 'bg-white/5 text-zinc-300 hover:bg-white/10'}`}
          >
            alle
          </button>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="ml-2 rounded-lg border border-white/10 bg-ink-950 px-2 py-1 text-xs text-zinc-300"
          >
            <option value="detour">Umweg</option>
            <option value="price">Preis</option>
            <option value="distance">Distanz</option>
          </select>
        </div>
      </div>

      {!job && <p className="text-sm text-zinc-500">Starte eine Suche, um Treffer entlang der Route zu sehen.</p>}
      {job?.status === 'error' && (
        <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{job.error}</p>
      )}
      {job?.status === 'done' && items.length === 0 && (
        <p className="text-sm text-zinc-500">
          Keine Treffer im gewählten Umweg. Erhöhe den Umweg-Puffer oder den Umkreis je PLZ.
        </p>
      )}

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {sorted.map((r) => (
          <li key={r.id}>
            <button
              onClick={() => onSelect(r)}
              className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-white/10 bg-ink-950/50 text-left transition hover:border-lime-400/40 hover:bg-ink-900"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-ink-800">
                {r.image_url ? (
                  <img
                    src={r.image_url}
                    alt={r.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="grid h-full place-items-center text-xs text-zinc-500">kein Bild</div>
                )}
                <span className={`absolute left-2 top-2 chip ${detourTone(r.detour_min)}`}>
                  {r.detour_min == null ? 'Umweg –' : `+${Math.round(r.detour_min)} Min.`}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3">
                <div className="line-clamp-2 text-sm font-medium leading-snug">{r.title}</div>
                <div className="mt-auto flex items-center justify-between pt-1">
                  <span className="text-sm font-semibold text-lime-300">{priceLabel(r)}</span>
                  <span className="text-[11px] text-zinc-500">
                    {r.plz} {r.city} {km(r.distance_km) && `· ${km(r.distance_km)}`}
                  </span>
                </div>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}