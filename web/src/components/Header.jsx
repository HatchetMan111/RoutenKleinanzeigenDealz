// Marken-Header: Logo, Tabs, Theme-Umschalter, Konto.

export default function Header({ theme, onTheme, user, onAuth, onLogout, tab, onTab, unread = 0 }) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-ink-950/80 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-lime-400 text-ink-950">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M4 18 L9 9 L13 14 L20 5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="20" cy="5" r="1.6" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight">RoutenDealz</div>
            <div className="hidden text-[11px] text-zinc-400 sm:block">Kleinanzeigen entlang deiner Route</div>
          </div>
        </div>

        <nav className="order-3 flex w-full items-center gap-1 rounded-xl border border-white/10 p-1 sm:order-none sm:ml-4 sm:w-auto">
          <button
            onClick={() => onTab('search')}
            className={`rounded-lg px-3 py-1.5 text-sm ${tab === 'search' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            Suche
          </button>
          <button
            onClick={() => onTab('saved')}
            className={`rounded-lg px-3 py-1.5 text-sm ${tab === 'saved' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            Gespeichert
          </button>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <span className="relative hidden sm:inline">
            <button className="btn-ghost" onClick={() => onTab('search')} title="Benachrichtigungen">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6Z" strokeLinejoin="round" />
                <path d="M10 19a2 2 0 0 0 4 0" strokeLinecap="round" />
              </svg>
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-lime-400 px-1 text-[10px] font-bold text-ink-950">
                  {unread}
                </span>
              )}
            </button>
          </span>
          <button className="btn-ghost" onClick={onTheme} title="Hell/Dunkel">
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          {user ? (
            <button className="btn-ghost" onClick={onLogout} title={user.email}>
              {user.email.split('@')[0]}
            </button>
          ) : (
            <button className="btn-primary" onClick={onAuth}>
              Anmelden
            </button>
          )}
        </div>
      </div>
    </header>
  )
}