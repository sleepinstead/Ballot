/**
 * The administrator sign-in, at `#/admin` while signed out.
 *
 * Three states, because the server distinguishes them: creating the first
 * account, submitting a password, and satisfying a second factor.
 *
 * A password alone never opens a session once a second factor is configured. The
 * server returns "a second factor is required" instead of a session, and this
 * screen asks for the code. That is why the MFA step is a separate state rather
 * than an extra field on the form: a hidden field would invite a client to send
 * a password and a code together, which is exactly what must not happen.
 *
 * The form is on the left. The right half is what this server is running right now,
 * read from the same public list the voter portal shows, so an officer sees the
 * state of things before they sign in.
 */

import { useEffect, useRef, useState } from 'react'
import { authApi } from '../lib/api'
import type { ClientSession } from '../lib/adminTypes'
import type { ElectionSummary } from '../lib/types'
import { Icon } from '../ui/Icon'
import { TopBar } from '../ui/Shell'
import { Button, Field, Notice, PasswordInput, Stat, Stats, TextButton, TextInput, WindowBar, paperFor, useClock } from '../ui/kit'

type Stage = 'password' | 'mfa'

export function AdminLogin({
  needsBootstrap,
  elections = [],
  serverOffsetMs,
  onAuthenticated,
}: {
  needsBootstrap: boolean
  /** The public election list, for the office panel. Never anything private. */
  elections?: ElectionSummary[]
  serverOffsetMs: number
  onAuthenticated: (session: ClientSession) => void
}) {
  const [stage, setStage] = useState<Stage>('password')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [code, setCode] = useState('')
  const [mfaKnown, setMfaKnown] = useState<boolean | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)

  /*
   * Whether this account has a second factor, looked up while the username is
   * typed, so the screen can say "you'll be asked for a code next" before the
   * password is sent. Debounced, and only for usernames long enough to be real.
   */
  useEffect(() => {
    if (needsBootstrap || username.trim().length < 3) {
      setMfaKnown(null)
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      void authApi.status(username.trim()).then((result) => {
        if (!cancelled && result.ok) setMfaKnown(result.value.mfaEnabled)
      })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [username, needsBootstrap])

  const submitPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)

    if (needsBootstrap) {
      const created = await authApi.bootstrap({ username, password, display_name: displayName })
      setBusy(false)
      if (!created.ok) {
        setError(created.error)
        return
      }
      onAuthenticated(created.value.session)
      return
    }

    const signedIn = await authApi.login(username, password)
    setBusy(false)
    if (!signedIn.ok) {
      setError(signedIn.error)
      setPassword('')
      passwordRef.current?.focus()
      return
    }
    if (signedIn.value.mfaRequired || !signedIn.value.session) {
      setStage('mfa')
      return
    }
    onAuthenticated(signedIn.value.session)
  }

  const submitCode = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const result = await authApi.mfaVerify(username.trim(), code)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onAuthenticated(result.value.session)
  }

  return (
    <div className="page">
      <TopBar area="admin" />
      <div className="signin">
        <main className="signin-main">
          {stage === 'mfa' ? (
            <form className="signin-form" onSubmit={submitCode}>
              <h1>Enter your code</h1>
              <p className="signin-lede">
                Open your authenticator app and enter the six-digit code for <strong>{username}</strong>. A recovery code
                works too.
              </p>
              {error && <Notice tone="stop">{error}</Notice>}
              <Field label="Code">
                <TextInput
                  id="admin-code"
                  className="input-lg signin-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\s/g, ''))}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={12}
                  placeholder="000000"
                  autoFocus
                  required
                />
              </Field>
              <Button type="submit" variant="primary" size="lg" block loading={busy} disabled={code.length < 6}>
                {busy ? 'Checking…' : 'Verify and sign in'}
              </Button>
              <p>
                <TextButton
                  onClick={() => {
                    setStage('password')
                    setCode('')
                    setError(null)
                  }}
                >
                  Use a different account
                </TextButton>
              </p>
            </form>
          ) : (
            <form className="signin-form" onSubmit={submitPassword}>
              <h1>{needsBootstrap ? 'Create the first admin account' : 'Sign in to the console'}</h1>
              <p className="signin-lede">
                {needsBootstrap
                  ? 'This server has no admins yet. The account you create now becomes the Super Admin and owns every election here.'
                  : 'Manage elections, voter lists and results.'}
              </p>
              {error && <Notice tone="stop">{error}</Notice>}

              {needsBootstrap && (
                <Field label="Your name">
                  <TextInput
                    id="admin-display"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="Jordan Chen"
                    autoComplete="name"
                    autoFocus
                  />
                </Field>
              )}

              <Field
                label="Username"
                hint={needsBootstrap ? '3 to 40 characters: letters, numbers, dots, hyphens or underscores.' : undefined}
              >
                <TextInput
                  id="admin-username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus={!needsBootstrap}
                  required
                  minLength={3}
                />
              </Field>

              <Field
                label="Password"
                hint={
                  needsBootstrap
                    ? 'At least 12 characters, using three of: lower case, upper case, numbers, symbols.'
                    : undefined
                }
                aside={
                  !needsBootstrap && (
                    <TextButton
                      aria-expanded={helpOpen}
                      aria-controls="signin-help"
                      onClick={() => setHelpOpen((open) => !open)}
                    >
                      Forgot password?
                    </TextButton>
                  )
                }
              >
                <PasswordInput
                  id="admin-password"
                  ref={passwordRef}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                  required
                  minLength={needsBootstrap ? 12 : 1}
                />
              </Field>
              <div id="signin-help" hidden={!helpOpen}>
                <Notice>
                  A Super Admin can reset it under Security, in Accounts. Sign in with the temporary password they give
                  you.
                </Notice>
              </div>

              {mfaKnown && (
                <Notice tone="mark">This account uses two-step sign-in. You&rsquo;ll be asked for a code next.</Notice>
              )}

              <Button type="submit" variant="primary" size="lg" block loading={busy}>
                {busy ? 'Signing in…' : needsBootstrap ? 'Create account and sign in' : 'Sign in'}
              </Button>
              <p className="muted">
                {needsBootstrap
                  ? 'You can add more admins once you’re signed in.'
                  : 'No account? A Super Admin can create one for you.'}
              </p>
            </form>
          )}
          <nav className="signin-links" aria-label="Legal and policy">
            <a href="#/legal">Legal notices</a>
            <a href="#/terms">Terms</a>
            <a href="#/privacy">Privacy</a>
          </nav>
        </main>
        <OfficePanel elections={elections} serverOffsetMs={serverOffsetMs} />
      </div>
    </div>
  )
}

/** What this server is running right now: counts, then the open ballots themselves. */
function OfficePanel({ elections, serverOffsetMs }: { elections: ElectionSummary[]; serverOffsetMs: number }) {
  const now = useClock(serverOffsetMs, 30_000)
  const count = (...states: ElectionSummary['effective_status'][]) =>
    elections.filter((item) => states.includes(item.effective_status)).length
  const open = elections.filter((item) => item.effective_status === 'open' || item.effective_status === 'paused')

  return (
    <aside className="signin-office" aria-label="About this server">
      <h2>{open.length > 0 ? 'Voting is open.' : 'No voting right now.'}</h2>
      <Stats>
        <Stat label="Open" value={open.length} />
        <Stat label="Coming up" value={count('scheduled', 'draft')} />
        <Stat label="Closed" value={count('closed', 'certified')} />
      </Stats>
      {open.length > 0 && (
        <ul className="signin-papers">
          {open.slice(0, 3).map((item) => (
            <li key={item.id} data-paper={paperFor(item.id)}>
              <strong>{item.title}</strong>
              <WindowBar startsAt={item.starts_at} endsAt={item.ends_at} now={now} />
            </li>
          ))}
        </ul>
      )}
      <p className="signin-secure">
        <Icon name="lock" />
        Sign-in details never leave {window.location.host}.
      </p>
    </aside>
  )
}
