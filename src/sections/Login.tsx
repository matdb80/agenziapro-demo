import { useState } from 'react'
import { useStore } from '@/lib/store'
import { Bottone, Campo } from '@/components/comuni'

export function Login() {
  const { login } = useStore()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errore, setErrore] = useState<string | null>(null)

  const entra = (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim() || !password) {
      setErrore('Inserisci nome utente e password.')
      return
    }
    const err = login(username, password)
    if (err) setErrore(err)
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 shadow-lg">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-primary font-titolo text-3xl font-bold text-primary-foreground">
            A
          </div>
          <h1 className="text-2xl font-bold text-primary">AgenziaPro</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gestionale per agente plurimandatario — demo con dati dimostrativi
          </p>
        </div>

        <form onSubmit={entra} className="flex flex-col gap-4">
          {errore && (
            <div className="rounded-md border border-destructive bg-destructive/10 p-3 text-sm text-destructive">
              {errore}
            </div>
          )}

          <Campo label="Nome utente" obbligatorio>
            <input
              className="campo-input"
              value={username}
              onChange={(e) => { setUsername(e.target.value); setErrore(null) }}
              placeholder="mario.rossi"
              autoComplete="username"
            />
          </Campo>

          <Campo label="Password" obbligatorio>
            <input
              type="password"
              className="campo-input"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setErrore(null) }}
              placeholder="demo123"
              autoComplete="current-password"
            />
          </Campo>

          <Bottone tipo="submit" variante="primario">
            Accedi
          </Bottone>

          <div className="rounded-md bg-muted p-3 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">Accesso demo</p>
            <p>
              Utente: <span className="font-mono">mario.rossi</span> · Password:{' '}
              <span className="font-mono">demo123</span>
            </p>
            <p>
              Anche: <span className="font-mono">luisa.verdi</span> (ufficio ordini) e{' '}
              <span className="font-mono">paolo.neri</span> (sola lettura)
            </p>
            <p className="mt-2 font-semibold text-amber-800">Solo collaudo: non inserire dati aziendali reali. L'accesso è dimostrativo e il salvataggio è locale al browser.</p>
          </div>
        </form>
      </div>
    </div>
  )
}
