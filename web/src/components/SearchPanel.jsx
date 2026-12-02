// Suchformular: Start, Ziel, Suchbegriff, Umkreis, maximaler Umweg.
// Start/Ziel bekommen Ortsvorschläge von Nominatim (via /api/autocomplete).

import { useEffect, useRef, useState } from 'react'
import { api } from '../api.js'

function useAutocomplete(value) {
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (value.trim().length < 2) {
      setItems([])
      return
    }
    let alive = true
    const t = setTimeout(async () => {
      try {
        const res = await api.autocomplete(value)
        if (alive) {
          setItems(res)
          setOpen(true)
        }
      } catch {
        /* Vorschläge sind optional */
      }
    }, 350)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [value])
  return { items, open, setOpen }
}

function LocationField({ label, value, onChange, placeholder }) {
  const { items, open, setOpen } = useAutocomplete(value)
  return (
    <div className="relative">
      <label className="label">{label}</label>
      <input
        className="field"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        autoComplete="off"
      />
      {open && items.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-white/10 bg-ink-850 p-1 shadow-soft">
          {items.map((it) => (
            <li key={it.label + it.lat}>
              <button
                type="button"
                className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/5"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(it.short || it.label)
                  setOpen(false)
                }}
              >
                <span className="line-clamp-1">{it.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function SearchPanel({ form, setForm, onSubmit, onSave, config, busy }) {
  const set = (key) => (value) => setForm({ ...form, [key]: value })
  const [saving, setSaving] = useState(false)
  const canSubmit = form.start.trim().length > 1 && form.goal.trim().length > 1 && form.query.trim().length > 1

  return (
    <form className="card space-y-3 p-4" onSubmit={(e) => (e.preventDefault(), canSubmit && onSubmit(form))}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Neue Suche</h2>
        {config && <span className="chip bg-white/5 text-zinc-400">PLZ-Raster {config.sampleKm} km</span>}
      </div>

      <LocationField label="Start" value={form.start} onChange={set('start')} placeholder="z. B. Berlin" />
      <LocationField label="Ziel" value={form.goal} onChange={set('goal')} placeholder="z. B. Potsdam" />

      <div>
        <label className="label">Suchbegriff</label>
        <input
          className="field"
          value={form.query}
          onChange={(e) => set('query')(e.target.value)}
          placeholder="Sofa, Fahrrad, Waschmaschine …"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Umkreis je PLZ</label>
          <select className="field" value={form.radiusKm} onChange={(e) => set('radiusKm')(Number(e.target.value))}>
            {[5, 10, 15, 20, 30, 50].map((r) => (
              <option key={r} value={r}>
                {r} km
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Kategorie (optional)</label>
          <input
            className="field"
            value={form.categoryId}
            onChange={(e) => set('categoryId')(e.target.value.replace(/\D/g, ''))}
            placeholder="z. B. 161"
          />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <label className="label">Maximaler Umweg</label>
          <span className="text-xs text-zinc-400">
            {form.maxDetourMin ? `${form.maxDetourMin} Min.` : 'egal'}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={60}
          step={5}
          value={form.maxDetourMin ?? 60}
          onChange={(e) => set('maxDetourMin')(Number(e.target.value) === 60 ? '' : Number(e.target.value))}
          className="w-full accent-lime-400"
        />
      </div>

      <div className="flex gap-2 pt-1">
        <button className="btn-primary flex-1" disabled={!canSubmit || busy}>
          {busy ? 'Suche läuft …' : 'Route durchsuchen'}
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={!canSubmit}
          onClick={async () => {
            setSaving(true)
            await onSave(form)
            setSaving(false)
          }}
        >
          {saving ? '…' : 'Speichern'}
        </button>
      </div>
      <p className="text-[11px] leading-relaxed text-zinc-500">
        Gespeicherte Suchen laufen im Hintergrund weiter und melden neue Treffer – auch ohne Konto im
        Haushalt-Modus.
      </p>
    </form>
  )
}