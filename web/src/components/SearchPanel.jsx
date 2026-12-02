// Suchformular: Start, Ziel, Suchbegriff, Umkreis, maximaler Umweg.
// Start/Ziel bekommen Ortsvorschläge von Nominatim (via /api/autocomplete).
// Auf dem Handy lässt es sich nach dem Start zu einer Zeile zusammenklappen.

import { useEffect, useState } from 'react'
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

function LocationField({ label, value, onChange, placeholder, marker }) {
  const { items, open, setOpen } = useAutocomplete(value)
  return (
    <div className="relative">
      <label className="label">{label}</label>
      <div className="relative">
        <span
          className="pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
          style={{
            background: marker === 'goal' ? '#fb7185' : 'var(--accent)',
            boxShadow: '0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent)',
          }}
        />
        <input
          className="field pl-8"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          autoComplete="off"
        />
      </div>
      {open && items.length > 0 && (
        <ul
          className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-xl border p-1 shadow-lg"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
          {items.map((it) => (
            <li key={it.label + it.lat}>
              <button
                type="button"
                className="block w-full truncate rounded-lg px-3 py-2 text-left text-sm transition hover:bg-[var(--surface-2)]"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(it.short || it.label)
                  setOpen(false)
                }}
              >
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Summary({ form, job, onExpand, busy }) {
  return (
    <div className="card flex items-center gap-3 p-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          <span className="truncate">{form.start || 'Start'}</span>
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="truncate">{form.goal || 'Ziel'}</span>
        </div>
        <div className="mt-0.5 truncate text-[11px]" style={{ color: 'var(--faint)' }}>
          {busy
            ? `PLZ ${job?.plzDone ?? 0}/${job?.plzTotal || '–'} · ${Math.round(job?.progress ?? 0)} %`
            : `${form.query || 'Suchbegriff'}${form.maxDetourMin ? ` · max. ${form.maxDetourMin} Min. Umweg` : ''}`}
        </div>
      </div>
      <button className="btn btn-ghost shrink-0 px-3 text-xs" onClick={onExpand}>
        Ändern
      </button>
    </div>
  )
}

export default function SearchPanel({
  form,
  setForm,
  onSubmit,
  onSave,
  config,
  busy,
  condensed,
  onExpand,
  job,
}) {
  const set = (key) => (value) => setForm({ ...form, [key]: value })
  const [saving, setSaving] = useState(false)
  const canSubmit =
    form.start.trim().length > 1 && form.goal.trim().length > 1 && form.query.trim().length > 1

  if (condensed) {
    return <Summary form={form} job={job} onExpand={onExpand} busy={busy} />
  }

  return (
    <form
      className="card space-y-3.5 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (canSubmit && !busy) onSubmit(form)
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold tracking-tight">Neue Suche</h2>
        {config && (
          <span className="chip" title="Abtastabstand der Route">
            Raster {config.sampleKm} km
          </span>
        )}
      </div>

      <div className="relative space-y-3.5">
        {/* Verbindungslinie zwischen Start und Ziel */}
        <span
          className="pointer-events-none absolute left-[5px] top-[2.35rem] h-[2.1rem] w-px"
          style={{ background: 'var(--border-strong)' }}
        />
        <LocationField
          label="Start"
          value={form.start}
          onChange={set('start')}
          placeholder="z. B. Berlin"
          marker="start"
        />
        <LocationField
          label="Ziel"
          value={form.goal}
          onChange={set('goal')}
          placeholder="z. B. Potsdam"
          marker="goal"
        />
      </div>

      <div>
        <label className="label">Suchbegriff</label>
        <input
          className="field"
          value={form.query}
          onChange={(e) => set('query')(e.target.value)}
          placeholder="Sofa, Fahrrad, Waschmaschine …"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="label">Umkreis je PLZ</label>
          <select
            className="field"
            value={form.radiusKm}
            onChange={(e) => set('radiusKm')(Number(e.target.value))}
          >
            {[5, 10, 15, 20, 30, 50].map((r) => (
              <option key={r} value={r}>
                {r} km
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Kategorie</label>
          <input
            className="field"
            value={form.categoryId}
            onChange={(e) => set('categoryId')(e.target.value.replace(/\D/g, ''))}
            placeholder="optional, z. B. 161"
            inputMode="numeric"
          />
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <label className="label">Maximaler Umweg</label>
          <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
            {form.maxDetourMin ? `${form.maxDetourMin} Min.` : 'egal'}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={60}
          step={5}
          value={form.maxDetourMin ?? 60}
          onChange={(e) =>
            set('maxDetourMin')(Number(e.target.value) === 60 ? '' : Number(e.target.value))
          }
          className="w-full accent-[var(--accent)]"
          aria-label="Maximaler Umweg in Minuten"
        />
        <div className="flex justify-between text-[10px]" style={{ color: 'var(--faint)' }}>
          <span>0</span>
          <span>30</span>
          <span>60</span>
        </div>
      </div>

      <label className="flex items-start gap-2.5 rounded-xl border p-2.5" style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}>
        <input
          type="checkbox"
          checked={form.exactDetour !== false}
          onChange={(e) => set('exactDetour')(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
        />
        <span className="text-[11px] leading-snug" style={{ color: 'var(--muted)' }}>
          <span className="font-medium" style={{ color: 'var(--text)' }}>Genauen Umweg rechnen</span>
          <br />
          Holt die exakte Position jeder Anzeige – dauert etwas länger, ist aber genauer als die PLZ.
        </span>
      </label>

      <div className="flex gap-2 pt-0.5">
        <button className="btn btn-primary flex-1" disabled={!canSubmit || busy}>
          {busy ? (
            <>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              Suche läuft
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" strokeLinecap="round" />
              </svg>
              Route durchsuchen
            </>
          )}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={!canSubmit || busy}
          onClick={async () => {
            setSaving(true)
            await onSave(form)
            setSaving(false)
          }}
          title="Suche speichern und im Hintergrund prüfen lassen"
        >
          {saving ? '…' : 'Speichern'}
        </button>
      </div>
      <p className="text-[11px] leading-relaxed" style={{ color: 'var(--faint)' }}>
        Gespeicherte Suchen laufen im Hintergrund weiter und melden neue Treffer – auch ohne Konto.
      </p>
    </form>
  )
}