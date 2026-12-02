// Kurze Statusmeldung unten, verschwindet von selbst.

import { useEffect } from 'react'

export default function Toast({ toast, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4200)
    return () => clearTimeout(t)
  }, [onDone])

  const tone =
    toast.tone === 'err'
      ? { background: 'rgba(80,7,20,.92)', borderColor: 'rgba(244,63,94,.45)', color: '#ffe4e6' }
      : toast.tone === 'info'
        ? { background: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)' }
        : { background: 'var(--surface)', borderColor: 'var(--accent)', color: 'var(--text)' }

  return (
    <div
      className="fixed inset-x-3 bottom-3 z-50 rounded-xl border px-4 py-3 text-sm shadow-lg sm:inset-x-auto sm:right-4 sm:max-w-sm"
      style={tone}
      role="status"
    >
      {toast.text}
    </div>
  )
}