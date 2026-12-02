// Marken-Header: Logo, Tabs, Theme-Umschalter, Konto.
// Auf schmalen Geräten rutscht die Navigation in eine zweite Zeile, damit
// nichts über den Rand hinausragt (und die Seite nicht seitlich kippt).

export default function Header({ theme, onTheme, user, onAuth, onLogout, tab, onTab, unread = 0 }) {
  const iconBtn =
    'grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition active:translate-y-px'
  const style = { background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text)' }

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-xl"
      style={{
        borderColor: 'var(--border)',
        background: 'color-mix(in srgb, var(--bg) 82%, transparent)',
      }}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
            style={{
              background: 'linear-gradient(140deg, var(--accent), #7ed957)',
              color: 'var(--accent-ink)',
            }}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M4 18 L9 9 L13 14 L20 5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="20" cy="5" r="1.7" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[15px] font-semibold tracking-tight">RoutenDealz</div>
            <div className="hidden truncate text-[11px] sm:block" style={{ color: 'var(--faint)' }}>
              Kleinanzeigen entlang deiner Route
            </div>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            className={iconBtn}
            style={style}
            onClick={() => onTab('search')}
            title="Benachrichtigungen"
            aria-label="Benachrichtigungen"
          >
            <span className="relative">
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6Z" strokeLinejoin="round" />
                <path d="M10 19a2 2 0 0 0 4 0" strokeLinecap="round" />
              </svg>
              {unread > 0 && (
                <span
                  className="absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold"
                  style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
                >
                  {unread}
                </span>
              )}
            </span>
          </button>
          <button
            className={iconBtn}
            style={style}
            onClick={onTheme}
            title="Hell/Dunkel"
            aria-label="Hell oder Dunkel"
          >
            <span className="text-[15px] leading-none">{theme === 'dark' ? '☀' : '☾'}</span>
          </button>
          {user ? (
            <button
              className="btn btn-ghost max-w-[7.5rem] truncate px-3 text-xs"
              onClick={onLogout}
              title={user.email}
            >
              {user.email.split('@')[0]}
            </button>
          ) : (
            <button className="btn btn-primary px-3 text-xs" onClick={onAuth}>
              Anmelden
            </button>
          )}
        </div>

        <nav
          className="order-3 flex w-full items-center gap-1 rounded-xl border p-1 sm:order-none sm:ml-3 sm:w-auto"
          style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
          {[
            ['search', 'Suche'],
            ['saved', 'Gespeichert'],
          ].map(([key, label]) => {
            const active = tab === key
            return (
              <button
                key={key}
                onClick={() => onTab(key)}
                className="flex-1 rounded-lg px-3 py-2 text-sm font-medium transition sm:flex-none"
                style={
                  active
                    ? { background: 'var(--accent)', color: 'var(--accent-ink)' }
                    : { color: 'var(--muted)' }
                }
              >
                {label}
              </button>
            )
          })}
        </nav>
      </div>
    </header>
  )
}