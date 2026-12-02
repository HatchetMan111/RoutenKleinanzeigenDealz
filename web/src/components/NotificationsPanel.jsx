// Benachrichtigungen über neue Treffer.

import { timeAgo } from '../format.js'

export default function NotificationsPanel({ items, onRead, onOpen }) {
  const unread = items.filter((n) => !n.read_at).length
  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold tracking-tight">
          Benachrichtigungen
          {unread > 0 && <span className="ml-1 text-xs" style={{ color: 'var(--accent)' }}>({unread})</span>}
        </h2>
        {unread > 0 && (
          <button
            className="text-xs underline-offset-2 hover:underline"
            style={{ color: 'var(--faint)' }}
            onClick={onRead}
          >
            alle gelesen
          </button>
        )}
      </div>

      {items.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--faint)' }}>
          Noch keine Meldungen.
        </p>
      )}

      <ul className="space-y-0.5">
        {items.slice(0, 8).map((n) => (
          <li key={n.id}>
            <button
              onClick={() => onOpen(n)}
              className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-sm transition hover:bg-[var(--surface-2)]"
              style={{ color: n.read_at ? 'var(--muted)' : 'var(--text)' }}
            >
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: n.read_at ? 'transparent' : 'var(--accent)' }}
              />
              <span className="min-w-0">
                <span className="line-clamp-1">{n.title}</span>
                <span className="line-clamp-1 block text-[11px]" style={{ color: 'var(--faint)' }}>
                  {n.body} · {timeAgo(n.created_at)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}