// Detailansicht: Beschreibung und Zustand werden erst beim Öffnen geladen.
// Auf dem Handy als Sheet von unten, am Desktop als Seitenpanel.

import { useEffect, useState } from 'react'
import { api } from '../api.js'

export default function DetailDrawer({ url, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    setData(null)
    setError(null)
    api
      .detail(url)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(String(e.message || e)))
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      alive = false
      window.removeEventListener('keydown', onKey)
    }
  }, [url, onClose])

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:justify-end">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <aside
        className="relative flex h-[86vh] w-full flex-col overflow-hidden rounded-t-2xl border-t sm:h-full sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0"
        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
      >
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-6 rounded-full sm:hidden" style={{ background: 'var(--border-strong)' }} />
            <h3 className="text-sm font-semibold">Anzeige</h3>
          </div>
          <button className="btn btn-ghost px-3 text-xs" onClick={onClose}>
            Schließen
          </button>
        </div>

        <div className="flex-1 overflow-auto p-4 text-sm">
          {error && (
            <p className="rounded-xl px-3 py-2" style={{ background: 'rgba(244,63,94,.12)', color: '#fda4af' }}>
              {error}
            </p>
          )}
          {!data && !error && (
            <p style={{ color: 'var(--faint)' }}>Lade Beschreibung …</p>
          )}
          {data && data.available === false && (
            <p className="rounded-xl px-3 py-2 text-xs" style={{ background: 'rgba(244,63,94,.12)', color: '#fda4af' }}>
              Diese Anzeige ist nicht mehr verfügbar.
            </p>
          )}
          {data && (
            <div className="space-y-4">
              {data.condition && (
                <div className="text-xs" style={{ color: 'var(--muted)' }}>
                  Zustand: <span style={{ color: 'var(--text)' }}>{data.condition}</span>
                </div>
              )}
              <div className="whitespace-pre-wrap leading-relaxed">
                {data.descriptionText || 'Keine Beschreibung hinterlegt.'}
              </div>
              {data.available !== false && (
                <a className="btn btn-primary w-full" href={url} target="_blank" rel="noopener noreferrer">
                  Bei Kleinanzeigen öffnen
                </a>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}