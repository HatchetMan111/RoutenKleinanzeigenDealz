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
  watched,
  onWatch,
}) {
  const [sort, setSort] = useState('detour')
  const [filters, setFilters] = useState({ free: false, vb: false, shipping: false, image: false, min: '', max: '' })
  const setFilter = (key) => (value) => setFilters({ ...filters, [key]: value })

  const filtered = useMemo(() => {
    const min = filters.min === '' ? null : Number(filters.min)
    const max = filters.max === '' ? null : Number(filters.max)
    return items.filter((r) => {
      if (filters.free && r.price_type !== 'free') return false
      if (filters.vb && r.price_type !== 'vb') return false
      if (filters.shipping && !r.shipping) return false
      if (filters.image && !r.image_url) return false
      if (min != null && (r.price == null || r.price < min)) return false
      if (max != null && (r.price == null || r.price > max)) return false
      return true
    })
  }, [items, filters])

  const activeCount =
    Number(filters.free) + Number(filters.vb) + Number(filters.shipping) + Number(filters.image) +
    Number(filters.min !== '') + Number(filters.max !== '')

  const sorted = useMemo(() => {
    const copy = [...filtered]
    if (sort === 'detour') copy.sort((a, b) => (a.detour_min ?? 1e9) - (b.detour_min ?? 1e9))
    if (sort === 'price') copy.sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9))
    if (sort === 'distance') copy.sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9))
    if (sort === 'route') copy.sort((a, b) => (a.route_km ?? 1e9) - (b.route_km ?? 1e9))
    return copy
  }, [filtered, sort])

  const chip = (active) => ({
    background: active ? 'var(--accent)' : 'var(--surface-2)',
    borderColor: active ? 'var(--accent)' : 'var(--border)',
    color: active ? 'var(--accent-ink)' : 'var(--muted)',
  })

  return (
    <section className="card p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-[15px] font-semibold tracking-tight">
          {job ? `${sorted.length} Treffer` : 'Treffer entlang der Route'}
          {job && total !== sorted.length && (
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
            <option value="route">Strecke</option>
            <option value="price">Preis</option>
            <option value="distance">Distanz</option>
          </select>
        </div>
      </div>

      {(job || running) && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
          <button className="chip chip-btn" style={chip(filters.free)} onClick={() => setFilter('free')(!filters.free)}>
            verschenken
          </button>
          <button className="chip chip-btn" style={chip(filters.vb)} onClick={() => setFilter('vb')(!filters.vb)}>
            VB
          </button>
          <button className="chip chip-btn" style={chip(filters.shipping)} onClick={() => setFilter('shipping')(!filters.shipping)}>
            Versand
          </button>
          <button className="chip chip-btn" style={chip(filters.image)} onClick={() => setFilter('image')(!filters.image)}>
            mit Bild
          </button>
          <div className="ml-auto flex items-center gap-1">
            <input
              className="field h-9 w-[4.5rem] px-2 py-0 text-xs"
              inputMode="decimal"
              placeholder="ab €"
              value={filters.min}
              onChange={(e) => setFilter('min')(e.target.value.replace(/[^0-9.,]/g, ''))}
              aria-label="Minimalpreis"
            />
            <span className="text-xs" style={{ color: 'var(--faint)' }}>–</span>
            <input
              className="field h-9 w-[4.5rem] px-2 py-0 text-xs"
              inputMode="decimal"
              placeholder="bis €"
              value={filters.max}
              onChange={(e) => setFilter('max')(e.target.value.replace(/[^0-9.,]/g, ''))}
              aria-label="Maximalpreis"
            />
            {activeCount > 0 && (
              <button
                className="chip chip-btn"
                onClick={() => setFilters({ free: false, vb: false, shipping: false, image: false, min: '', max: '' })}
                title="Filter zurücksetzen"
              >
                ✕ {activeCount}
              </button>
            )}
          </div>
        </div>
      )}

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
            <div
              className="flex h-full flex-col overflow-hidden rounded-2xl border"
              style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
            >
              <button
                type="button"
                onClick={() => onSelect(r)}
                className="group block w-full text-left"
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
                  <span
                    className={`chip absolute left-2 top-2 border-0 ${detourTone(r.detour_min)}`}
                    title={
                      r.detour_source === 'exact'
                        ? 'Umweg über die genaue Position der Anzeige'
                        : 'Umweg über die PLZ'
                    }
                  >
                    {r.detour_min == null ? 'Umweg –' : `+${Math.round(r.detour_min)} Min.`}
                  </span>
                  {(r.route_km != null || r.distance_km != null) && (
                    <span
                      className="chip absolute right-2 top-2 border-0"
                      style={{ background: 'rgba(0,0,0,.55)', color: '#e5e7dd' }}
                      title="Kilometer-Position auf der Route"
                    >
                      {r.route_km != null ? `km ${Math.round(r.route_km)}` : km(r.distance_km)}
                    </span>
                  )}
                  <span className="absolute bottom-2 left-2 text-sm font-semibold text-white drop-shadow">
                    {priceLabel(r)}
                  </span>
                </div>
                <div className="px-3 pt-2.5">
                  <div className="line-clamp-2 text-[13px] font-medium leading-snug">{r.title}</div>
                </div>
              </button>

              <div className="mt-auto flex items-center gap-2 px-3 pb-2.5 pt-1.5">
                <span className="min-w-0 flex-1 truncate text-[11px]" style={{ color: 'var(--faint)' }}>
                  {r.plz} {r.city}
                </span>
                <button
                  type="button"
                  onClick={() => onWatch?.(r)}
                  className="shrink-0 rounded-lg px-2 text-[11px] font-medium transition hover:bg-[var(--surface-2)]"
                  style={{
                    minHeight: '2.25rem',
                    color: watched?.has(r.ad_id) ? 'var(--accent)' : 'var(--muted)',
                  }}
                  aria-label={watched?.has(r.ad_id) ? 'Von der Merkliste entfernen' : 'Merken'}
                >
                  {watched?.has(r.ad_id) ? '★ gemerkt' : '☆ merken'}
                </button>
              </div>

              {(r.matched_terms || []).length > 0 && (
                <div className="flex flex-wrap gap-1 px-3 pb-2.5">
                  {r.matched_terms.map((term) => (
                    <span key={term} className="chip px-1.5 py-0.5 text-[10px]">
                      {term}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}