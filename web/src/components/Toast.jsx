// Kurze Statusmeldung unten rechts, verschwindet von selbst.

import { useEffect } from 'react'

export default function Toast({ toast, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4200)
    return () => clearTimeout(t)
  }, [onDone])

  const tone =
    toast.tone === 'err'
      ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
      : toast.tone === 'info'
        ? 'border-white/15 bg-ink-850/95 text-zinc-200'
        : 'border-lime-400/40 bg-ink-850/95 text-lime-100'

  return (
    <div className={`fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm shadow-soft ${tone}`}>
      {toast.text}
    </div>
  )
}