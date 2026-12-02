// Kleine Helfer für Anzeige und Formatierung.

export const euro = (value) =>
  value == null
    ? '–'
    : new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value)

export const priceLabel = (item) => {
  if (item.price_type === 'free') return 'Zu verschenken'
  if (item.price == null) return 'Preis auf Anfrage'
  return euro(item.price) + (item.price_type === 'vb' ? ' VB' : '')
}

export const minutes = (value) => (value == null ? '–' : `${Math.round(value)} Min.`)

export const km = (value) => (value == null ? '' : `${Math.round(value)} km`)

// Ampel für den Umweg: je länger, desto weniger lohnt es sich.
export const detourTone = (value) => {
  if (value == null) return 'bg-zinc-700/60 text-zinc-200'
  if (value <= 5) return 'bg-lime-400/20 text-lime-300'
  if (value <= 15) return 'bg-amber-400/20 text-amber-300'
  if (value <= 30) return 'bg-orange-500/20 text-orange-300'
  return 'bg-rose-500/20 text-rose-300'
}

export const timeAgo = (ts) => {
  if (!ts) return ''
  const diff = Date.now() / 1000 - ts
  if (diff < 60) return 'gerade eben'
  if (diff < 3600) return `vor ${Math.floor(diff / 60)} Min.`
  if (diff < 86400) return `vor ${Math.floor(diff / 3600)} Std.`
  return new Date(ts * 1000).toLocaleDateString('de-DE')
}