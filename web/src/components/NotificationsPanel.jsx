// Benachrichtigungen über neue Treffer.

import { timeAgo } from '../format.js'

export default function NotificationsPanel({ items, onRead, onOpen }) {
  const unread = items.filter((n) => !n.read_at).length
  return (
    <section className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">
          Benachrichtigungen {unread > 0 && <span className="text-lime-300">({unread})</span>}
        </h2>
        {unread > 0 && (
          <button className="text-xs text-zinc-400 hover:text-zinc-200" onClick={onRead}>
            alle gelesen
          </button>
        )}
      </div>
      {items.length === 0 && <p className="text-sm text-zinc-500">Noch keine Meldungen.</p>}
      <ul className="space-y-1">
        {items.slice(0, 8).map((n) => (
          <li key={n.id}>
            <button
              onClick={() => onOpen(n)}
              className={`w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-white/5 ${
                n.read_at ? 'text-zinc-400' : 'text-zinc-100'
              }`}
            >
              <div className="flex items-center gap-2">
                {!n.read_at && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime-400" />}
                <span className="line-clamp-1">{n.title}</span>
              </div>
              <div className="line-clamp-1 pl-3.5 text-[11px] text-zinc-500">
                {n.body} · {timeAgo(n.created_at)}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}