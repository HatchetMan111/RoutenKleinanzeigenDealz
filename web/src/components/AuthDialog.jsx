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
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <form onSubmit={submit} className="card relative w-full max-w-sm space-y-3 p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">{mode === 'login' ? 'Anmelden' : 'Konto anlegen'}</h3>
          <button type="button" className="text-xs text-zinc-400 hover:text-zinc-200" onClick={onClose}>
            schließen
          </button>
        </div>
        <div>
          <label className="label">E-Mail</label>
          <input className="field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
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
        {error && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? '…' : mode === 'login' ? 'Anmelden' : 'Registrieren'}
        </button>
        <button
          type="button"
          className="w-full text-center text-xs text-zinc-400 hover:text-zinc-200"
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
        >
          {mode === 'login' ? 'Noch kein Konto? Registrieren' : 'Schon ein Konto? Anmelden'}
        </button>
        <p className="text-[11px] leading-relaxed text-zinc-500">
          Konten trennen nur die gespeicherten Suchen. Die Suche selbst bleibt ohne Anmeldung.
        </p>
      </form>
    </div>
  )
}