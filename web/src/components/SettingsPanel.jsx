// Einstellungen: Telegram-Bot für neue Treffer, dazu Hinweise zum Wächter.
// Alles bleibt lokal – Token und Chat-ID liegen in der Datenbank des Containers.

import { useEffect, useState } from 'react'
import { api } from '../api.js'

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative h-9 w-16 shrink-0 rounded-full border transition"
      style={{
        background: checked ? 'var(--accent)' : 'var(--surface-2)',
        borderColor: checked ? 'var(--accent)' : 'var(--border)',
      }}
    >
      <span
        className="absolute top-0.5 h-7 w-7 rounded-full transition-all"
        style={{
          left: checked ? '2.2rem' : '0.2rem',
          background: checked ? 'var(--accent-ink)' : 'var(--muted)',
        }}
      />
    </button>
  )
}

export default function SettingsPanel({ notify }) {
  const [settings, setSettings] = useState(null)
  const [token, setToken] = useState('')
  const [chatId, setChatId] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState(null)
  const [updates, setUpdates] = useState([])

  const load = async () => {
    try {
      const s = await api.settings()
      setSettings(s)
      setEnabled(s.telegram.enabled)
      setChatId(s.telegram.chatId || '')
      setToken('')
    } catch (err) {
      notify(String(err.message || err), 'err')
    }
  }

  useEffect(() => {
    load()
  }, [])

  const save = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const s = await api.saveTelegram({ enabled, chatId, token: token || null })
      setSettings(s)
      setToken('')
      setStatus({ tone: 'ok', text: 'Gespeichert.' })
    } catch (err) {
      setStatus({ tone: 'err', text: String(err.message || err) })
    } finally {
      setBusy(false)
    }
  }

  const test = async () => {
    setBusy(true)
    setStatus(null)
    try {
      await api.testTelegram()
      setStatus({ tone: 'ok', text: 'Testnachricht gesendet.' })
    } catch (err) {
      setStatus({ tone: 'err', text: String(err.message || err) })
    } finally {
      setBusy(false)
    }
  }

  const findChat = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const list = await api.telegramUpdates()
      setUpdates(list)
      if (list.length === 0) {
        setStatus({
          tone: 'info',
          text: 'Noch keine Nachricht gefunden. Schreibe deinem Bot zuerst /start.',
        })
      } else {
        setChatId(list[0].chatId)
        setStatus({ tone: 'ok', text: `Chat-ID übernommen: ${list[0].chatId}` })
      }
    } catch (err) {
      setStatus({ tone: 'err', text: String(err.message || err) })
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const s = await api.clearTelegram()
      setSettings(s)
      setEnabled(false)
      setChatId('')
      setToken('')
      setStatus({ tone: 'info', text: 'Telegram-Verbindung entfernt.' })
    } catch (err) {
      setStatus({ tone: 'err', text: String(err.message || err) })
    } finally {
      setBusy(false)
    }
  }

  const toneStyle = (tone) =>
    tone === 'err'
      ? { background: 'rgba(244,63,94,.12)', color: '#fda4af' }
      : tone === 'ok'
        ? { background: 'color-mix(in srgb, var(--accent) 16%, transparent)', color: 'var(--text)' }
        : { background: 'var(--surface-2)', color: 'var(--muted)' }

  return (
    <div className="space-y-3">
      <section className="card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">Telegram-Bot</h2>
            <p className="text-[11px]" style={{ color: 'var(--faint)' }}>
              Neue Treffer direkt aufs Handy
            </p>
          </div>
          <Toggle checked={enabled} onChange={setEnabled} label="Telegram aktiv" />
        </div>

        <div className="space-y-3">
          <div>
            <label className="label">Bot-Token</label>
            <input
              className="field"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={settings?.telegram.tokenSet ? `gespeichert (${settings.telegram.tokenHint})` : '123456789:AA…'}
              autoComplete="off"
            />
            <p className="mt-1 text-[11px]" style={{ color: 'var(--faint)' }}>
              Bei @BotFather anlegen, „/newbot“ – der Token steht dann im Chat.
            </p>
          </div>

          <div>
            <label className="label">Chat-ID</label>
            <div className="flex gap-2">
              <input
                className="field"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                placeholder="z. B. 123456789"
                inputMode="numeric"
              />
              <button type="button" className="btn btn-ghost shrink-0 px-3 text-xs" onClick={findChat} disabled={busy}>
                Ermitteln
              </button>
            </div>
            <p className="mt-1 text-[11px]" style={{ color: 'var(--faint)' }}>
              Bot zuerst anschreiben („/start“), dann „Ermitteln“ – oder Chat-ID bei @userinfobot ablesen.
            </p>
            {updates.length > 0 && (
              <ul className="mt-1 space-y-0.5">
                {updates.slice(0, 3).map((u) => (
                  <li key={u.chatId}>
                    <button
                      type="button"
                      className="text-[11px] underline-offset-2 hover:underline"
                      style={{ color: 'var(--muted)' }}
                      onClick={() => setChatId(u.chatId)}
                    >
                      {u.chatId} · {u.name || 'Chat'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {status && (
            <p className="rounded-xl px-3 py-2 text-xs" style={toneStyle(status.tone)}>
              {status.text}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary flex-1" onClick={save} disabled={busy}>
              Speichern
            </button>
            <button
              className="btn btn-ghost"
              onClick={test}
              disabled={busy || !settings?.telegram.tokenSet || !chatId}
              title="Testnachricht an den Chat senden"
            >
              Test senden
            </button>
            {settings?.telegram.tokenSet && (
              <button className="btn btn-ghost" onClick={remove} disabled={busy}>
                Entfernen
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-[15px] font-semibold tracking-tight">Wächter</h2>
        <ul className="space-y-1.5 text-[13px]" style={{ color: 'var(--muted)' }}>
          <li className="flex justify-between gap-3">
            <span>Prüfintervall</span>
            <span style={{ color: 'var(--text)' }}>
              {settings ? `${settings.notifyIntervalMin} Min.` : '–'}
            </span>
          </li>
          <li className="flex justify-between gap-3">
            <span>Web-UI</span>
            <span style={{ color: 'var(--text)' }}>
              {settings?.telegram.baseUrl || 'lokal im LAN'}
            </span>
          </li>
          <li className="flex justify-between gap-3">
            <span>Konten</span>
            <span style={{ color: 'var(--text)' }}>keine – alles lokal</span>
          </li>
        </ul>
        <p className="mt-2 text-[11px] leading-relaxed" style={{ color: 'var(--faint)' }}>
          Gespeicherte Suchen werden im Hintergrund geprüft. Neue Treffer erscheinen hier und – wenn
          Telegram aktiv ist – als Nachricht.
        </p>
      </section>
    </div>
  )
}