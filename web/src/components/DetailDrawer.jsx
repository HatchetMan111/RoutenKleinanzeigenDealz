// Detailansicht: Beschreibung und Zustand werden erst beim Öffnen geladen.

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
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-md flex-col border-l border-white/10 bg-ink-900 shadow-soft">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h3 className="text-sm font-semibold">Anzeige</h3>
          <button className="btn-ghost" onClick={onClose}>
            Schließen
          </button>
        </div>
        <div className="flex-1 overflow-auto p-4 text-sm">
          {error && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-rose-300">{error}</p>}
          {!data && !error && <p className="text-zinc-500">Lade Beschreibung …</p>}
          {data && (
            <div className="space-y-3">
              {data.condition && (
                <div className="text-zinc-400">
                  Zustand: <span className="text-zinc-200">{data.condition}</span>
                </div>
              )}
              <div className="whitespace-pre-wrap leading-relaxed text-zinc-200">
                {data.descriptionText || 'Keine Beschreibung hinterlegt.'}
              </div>
              <a className="btn-primary inline-flex" href={url} target="_blank" rel="noopener noreferrer">
                Bei Kleinanzeigen öffnen
              </a>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}