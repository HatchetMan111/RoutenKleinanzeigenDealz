// Anmeldung/Registrierung – optional, lokaler Haushalt-Modus bleibt Standard.

import { useState } from 'react'
import { api } from '../api.js'

export default function AuthDialog({ onClose, onSuccess }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = mode === 'login' ? await api.login(email, password) : await api.register(email, password)
      onSuccess(res.user)
    } catch (err) {
      setError(String(err.message || err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <form onSubmit={submit} className="card relative w-full max-w-sm space-y-3 p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-semibold tracking-tight">
            {mode === 'login' ? 'Anmelden' : 'Konto anlegen'}
          </h3>
          <button
            type="button"
            className="text-xs underline-offset-2 hover:underline"
            style={{ color: 'var(--faint)' }}
            onClick={onClose}
          >
            schließen
          </button>
        </div>
        <div>
          <label className="label">E-Mail</label>
          <input
            className="field"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Passwort</label>
          <input
            className="field"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && (
          <p className="rounded-xl px-3 py-2 text-xs" style={{ background: 'rgba(244,63,94,.12)', color: '#fda4af' }}>
            {error}
          </p>
        )}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? '…' : mode === 'login' ? 'Anmelden' : 'Registrieren'}
        </button>
        <button
          type="button"
          className="w-full text-center text-xs underline-offset-2 hover:underline"
          style={{ color: 'var(--faint)' }}
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
        >
          {mode === 'login' ? 'Noch kein Konto? Registrieren' : 'Schon ein Konto? Anmelden'}
        </button>
        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--faint)' }}>
          Konten trennen nur die gespeicherten Suchen. Die Suche selbst bleibt ohne Anmeldung.
        </p>
      </form>
    </div>
  )
}