// Trefferliste mit Umweg-Ampel, Filterleiste und Skeleton beim Suchen.

import { useMemo, useState } from 'react'
import { detourTone, km, priceLabel } from '../format.js'

const FILTERS = [5, 10, 20, 30]

function Skeleton() {
  return (
    <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <li
          key={i}
          className="overflow-hidden rounded-2xl border"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
          <div className="aspect-[4/3] w-full animate-pulse" style={{ background: 'var(--surface-2)' }} />
          <div className="space-y-2 p-3">
            <div className="h-3 w-4/5 animate-pulse rounded" style={{ background: 'var(--surface-2)' }} />
            <div className="h-3 w-2/5 animate-pulse rounded" style={{ background: 'var(--surface-2)' }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function ResultsList({
  job,
  items,
  total,
  maxDetour,
  onMaxDetour,
  onSelect,
  running,
}) {
  const [sort, setSort] = useState('detour')

  const sorted = useMemo(() => {
    const copy = [...items]
    if (sort === 'detour') copy.sort((a, b) => (a.detour_min ?? 1e9) - (b.detour_min ?? 1e9))
    if (sort === 'price') copy.sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9))
    if (sort === 'distance') copy.sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9))
    return copy
  }, [items, sort])

  const chip = (active) => ({
    background: active ? 'var(--accent)' : 'var(--surface-2)',
    borderColor: active ? 'var(--accent)' : 'var(--border)',
    color: active ? 'var(--accent-ink)' : 'var(--muted)',
  })

  return (
    <section className="card p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-[15px] font-semibold tracking-tight">
          {job ? `${items.length} Treffer` : 'Treffer entlang der Route'}
          {job && total !== items.length && (
            <span className="ml-1 text-xs font-normal" style={{ color: 'var(--faint)' }}>
              von {total}
            </span>
          )}
        </h2>

        <div className="ml-auto flex min-w-0 items-center gap-1.5">
          <div className="no-scrollbar flex max-w-[15rem] items-center gap-1.5 overflow-x-auto sm:max-w-none">
            {FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => onMaxDetour(maxDetour === f ? null : f)}
                className="chip chip-btn shrink-0"
                style={chip(maxDetour === f)}
              >
                ≤ {f} Min.
              </button>
            ))}
            <button
              onClick={() => onMaxDetour(null)}
              className="chip chip-btn shrink-0"
              style={chip(maxDetour == null)}
            >
              alle
            </button>
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="field h-9 w-auto shrink-0 px-2 py-0 text-xs"
            aria-label="Sortierung"
          >
            <option value="detour">Umweg</option>
            <option value="price">Preis</option>
            <option value="distance">Distanz</option>
          </select>
        </div>
      </div>

      {!job && !running && (
        <div className="rounded-xl border border-dashed px-4 py-8 text-center" style={{ borderColor: 'var(--border)' }}>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>
            Starte eine Suche – Treffer erscheinen hier und auf der Karte.
          </p>
        </div>
      )}

      {job?.status === 'error' && (
        <p className="rounded-xl px-3 py-2 text-sm" style={{ background: 'rgba(244,63,94,.12)', color: '#fda4af' }}>
          {job.error}
        </p>
      )}

      {running && items.length === 0 && <Skeleton />}

      {job?.status === 'done' && items.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--muted)' }}>
          Keine Treffer im gewählten Umweg. Erhöhe den Puffer oder den Umkreis je PLZ.
        </p>
      )}

      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 2xl:grid-cols-3">
        {sorted.map((r) => (
          <li key={r.id} className="min-w-0">
            <button
              onClick={() => onSelect(r)}
              className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border text-left transition duration-200 hover:-translate-y-0.5"
              style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden" style={{ background: 'var(--surface-2)' }}>
                {r.image_url ? (
                  <img
                    src={r.image_url}
                    alt={r.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="grid h-full place-items-center text-xs" style={{ color: 'var(--faint)' }}>
                    kein Bild
                  </div>
                )}
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
                  style={{ background: 'linear-gradient(to top, rgba(0,0,0,.72), transparent)' }}
                />
                <span className={`chip absolute left-2 top-2 border-0 ${detourTone(r.detour_min)}`}>
                  {r.detour_min == null ? 'Umweg –' : `+${Math.round(r.detour_min)} Min.`}
                </span>
                {r.distance_km != null && (
                  <span
                    className="chip absolute right-2 top-2 border-0"
                    style={{ background: 'rgba(0,0,0,.55)', color: '#e5e7dd' }}
                  >
                    {km(r.distance_km)}
                  </span>
                )}
                <span className="absolute bottom-2 left-2 text-sm font-semibold text-white drop-shadow">
                  {priceLabel(r)}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-3">
                <div className="line-clamp-2 text-[13px] font-medium leading-snug">{r.title}</div>
                <div className="mt-auto pt-1.5 text-[11px]" style={{ color: 'var(--faint)' }}>
                  {r.plz} {r.city}
                </div>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}