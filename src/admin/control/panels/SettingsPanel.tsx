/**
 * Settings, for this server and for your own account.
 *
 * Edits are held as a draft and saved together. Two of them ask first: showing
 * voters' codes on screen, which lets anyone vote as anyone, and requiring
 * two-step sign-in, which can lock admins out.
 */

import { useState, type ReactNode } from 'react'
import { authApi, controlApi } from '../../../lib/api'
import type { MfaSetup, PlatformSettings, SystemHealth } from '../../../lib/adminTypes'
import { roleHas, type AdminRole } from '../../../lib/rbac'
import {
  Badge, Button, CheckField, Dialog, DialogClose, Facts, Field, FieldRow, Loading, Notice, NumberInput, PageHead, PasswordInput, RadioCards,
  Sheet, SwitchField, TextInput, toast,
} from '../../../ui/kit'
import { useConfirm } from '../ConfirmDialog'
import { useElevation } from '../elevation'
import { LoadState, VISIBILITY_OPTIONS, formatBytes, formatUptime, useControlData } from '../shared'

const SECTIONS = [
  ['account', 'Your account'],
  ['codes', 'Voter codes'],
  ['access', 'Admin sign-in'],
  ['voters', 'Voters and results'],
  ['limits', 'Limits and backups'],
  ['demo', 'Demo mode'],
  ['system', 'System'],
] as const

export function SettingsPanel({ role, session, onChanged }: {
  role: AdminRole
  session: { admin: { mfa_enabled: boolean } }
  onChanged: () => void
}) {
  const canManage = roleHas(role, 'settings.manage')
  const { run } = useElevation()
  const confirm = useConfirm()
  const loaded = useControlData(() => controlApi.settings())
  const health = useControlData<{ health: SystemHealth }>(() => controlApi.health())
  const [draft, setDraft] = useState<PlatformSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const saved = loaded.data?.settings
  const settings = draft ?? saved
  if (!saved || !settings) {
    return (
      <>
        <PageHead title="Settings" />
        <LoadState loaded={loaded} label="Loading settings…" />
      </>
    )
  }

  const changes = describeChanges(saved, settings)
  const dirty = JSON.stringify(saved) !== JSON.stringify(settings)
  const set = <K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) => setDraft({ ...settings, [key]: value })

  const save = async () => {
    if (settings.revealDemoPasscodes && !saved.revealDemoPasscodes) {
      const answer = await confirm({
        title: 'Show voters’ codes on screen?',
        confirmLabel: 'Save settings',
        tone: 'danger',
        requireTyped: 'REVEAL',
        body: <p>Anyone who can open this site will be able to vote as anyone on a voter list. Only use this for a demo with made-up voters.</p>,
      })
      if (!answer) return
    }
    if (settings.requireMfa && !saved.requireMfa) {
      const answer = await confirm({
        title: 'Require two-step sign-in?',
        confirmLabel: 'Save settings',
        tone: 'danger',
        requireTyped: 'REQUIRE MFA',
        body: <p>Admins who haven’t set it up won’t be able to sign in. Ask everyone to set it up first.</p>,
      })
      if (!answer) return
    }
    setSaving(true)
    setError(null)
    const outcome = await run(
      {
        permission: 'settings.manage',
        twoPerson: { permission: 'settings.manage', action: 'settings.write', resource: 'settings', payloadSummary: changes, justification: '' },
      },
      (approvalToken) => controlApi.writeSettings(settings, approvalToken),
    )
    setSaving(false)
    if (outcome.status === 'failed') setError(outcome.error)
    if (outcome.status !== 'done') return
    setDraft(null)
    toast.success('Settings saved')
    loaded.reload()
    health.reload()
    onChanged()
  }

  type NumberKey = { [K in keyof PlatformSettings]: PlatformSettings[K] extends number ? K : never }[keyof PlatformSettings]
  const number = (key: NumberKey, min: number, max: number, label: string, suffix?: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <NumberInput value={settings[key]} min={min} max={max} suffix={suffix} disabled={!canManage} onChange={(value) => set(key, value)} />
    </Field>
  )

  return (
    <>
      <PageHead title="Settings" description={canManage ? undefined : 'Your role can read these, but not change them.'} />
      {error && <Notice tone="stop">{error}</Notice>}
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings sections">
          <ul>
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                {/* A button, because the address bar's hash is the route. */}
                <button type="button" onClick={() => document.getElementById(`settings-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{label}</button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="stack">
          <Sheet id="settings-account" title="Your account">
            <Account mfaEnabled={session.admin.mfa_enabled} onChanged={onChanged} />
          </Sheet>

          <Sheet id="settings-codes" title="Voter codes" description="The one-time codes that confirm who a voter is. Each works once.">
            <FieldRow>
              {number('otpDigits', 4, 10, 'Length', 'digits')}
              {number('otpTtlSeconds', 30, 1800, 'Works for', 'seconds')}
              {number('otpResendCooldownSeconds', 0, 900, 'Wait before a new code', 'seconds')}
              {number('otpMaxAttempts', 1, 10, 'Wrong tries allowed')}
              {number('otpLockoutSeconds', 30, 3600, 'Then locked for', 'seconds')}
            </FieldRow>
          </Sheet>

          <Sheet id="settings-access" title="Admin sign-in">
            <div className="choice-list">
              <SwitchField checked={settings.requireMfa} disabled={!canManage} onChange={(value) => set('requireMfa', value)} label="Require two-step sign-in" detail="Admins who haven’t set it up can’t sign in." />
              <SwitchField checked={settings.allowAdminCreation} disabled={!canManage} onChange={(value) => set('allowAdminCreation', value)} label="Allow new admin accounts" />
            </div>
            <FieldRow>
              {number('sessionIdleMinutes', 5, 1440, 'Sessions last', 'minutes')}
              {number('maxLoginAttempts', 1, 20, 'Wrong passwords allowed')}
              {number('lockoutMinutes', 1, 1440, 'Then locked for', 'minutes')}
            </FieldRow>
          </Sheet>

          <Sheet id="settings-voters" title="Voters and results">
            <SwitchField checked={settings.maintenanceMode} disabled={!canManage} onChange={(value) => set('maintenanceMode', value)} label="Maintenance mode" detail="Restricts voter access while admins keep working." />
            <div className="field">
              <span className="field-label">When voters can see the count, for new elections</span>
              <RadioCards label="When voters can see the count, for new elections" value={settings.defaultResultsVisibility} options={VISIBILITY_OPTIONS} disabled={!canManage} onChange={(value) => set('defaultResultsVisibility', value)} />
            </div>
          </Sheet>

          <Sheet id="settings-limits" title="Limits and backups" description="The request limit applies to each network address. Sign-in has its own, lower limit.">
            <FieldRow>
              {number('rateLimitRequests', 5, 1000, 'Requests allowed')}
              {number('rateLimitWindowSeconds', 10, 3600, 'In every', 'seconds')}
              {number('backupRetention', 1, 100, 'Backups to keep')}
            </FieldRow>
          </Sheet>

          <Sheet id="settings-demo" title="Demo mode" tone={settings.revealDemoPasscodes ? 'danger' : undefined}>
            <CheckField checked={settings.revealDemoPasscodes} disabled={!canManage} onChange={(value) => set('revealDemoPasscodes', value)} label="Show voters’ codes on screen" detail="Anyone who can open this site could then vote as anyone. Never use it with real voters." />
            <p className="field-hint">If the server was started with <code>ELECTION_DEMO_OTP=1</code>, codes are shown whatever this says.</p>
          </Sheet>

          <Sheet id="settings-system" title="System">
            {health.data ? <Health health={health.data.health} /> : health.error ? <Notice tone="stop">{health.error}</Notice> : <Loading label="Checking…" />}
          </Sheet>
        </div>
      </div>
      {dirty && (
        <div className="save-bar" role="region" aria-label="Unsaved changes">
          <span className="save-bar-text"><strong>Unsaved changes</strong> <span>{changes}</span></span>
          <Button onClick={() => { setDraft(null); setError(null) }}>Discard</Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save changes'}</Button>
        </div>
      )}
    </>
  )
}

const HEALTH = { ok: ['open', 'Healthy'], degraded: ['soon', 'Needs a look'], critical: ['stop', 'Critical'] } as const

function Health({ health }: { health: SystemHealth }) {
  const [tone, label] = HEALTH[health.status]
  return (
    <>
      <Facts
        items={[
          { label: 'Status', value: <Badge tone={tone}>{label}</Badge> },
          { label: 'Running for', value: formatUptime(health.uptime_seconds) },
          { label: 'Database', value: formatBytes(health.database_size_bytes) },
          { label: 'Database version', value: health.schema_version },
          { label: 'Node.js', value: health.node_version },
        ]}
      />
      {health.issues.map((issue) => (
        <Notice key={issue.message} tone={issue.severity === 'critical' ? 'stop' : issue.severity === 'warning' ? 'soon' : 'neutral'}>{issue.message}</Notice>
      ))}
    </>
  )
}

/* --------------------------------------------------------- your account --- */

function Account({ mfaEnabled, onChanged }: { mfaEnabled: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState<'password' | 'mfa-off' | null>(null)
  const [setup, setSetup] = useState<MfaSetup | null>(null)
  const [error, setError] = useState<string | null>(null)

  const begin = async () => {
    setError(null)
    const result = await authApi.mfaBegin()
    if (result.ok) setSetup(result.value.setup)
    else setError(result.error)
  }

  return (
    <>
      {error && <Notice tone="stop">{error}</Notice>}
      <div className="setting-rows">
        <SettingRow title="Two-step sign-in" text={mfaEnabled ? 'On. You enter a code from your authenticator app each time you sign in.' : 'Off. Anyone with your password can sign in as you.'}>
          {mfaEnabled ? <Button onClick={() => setOpen('mfa-off')}>Turn off</Button> : <Button variant="primary" onClick={() => void begin()}>Set up</Button>}
        </SettingRow>
        <SettingRow title="Password" text="Changing it doesn’t sign out your other devices.">
          <Button onClick={() => setOpen('password')}>Change password</Button>
        </SettingRow>
      </div>
      {open === 'password' && <ChangePassword onClose={() => setOpen(null)} />}
      {open === 'mfa-off' && <TurnOffMfa onClose={() => setOpen(null)} onDone={() => { setOpen(null); onChanged() }} />}
      {setup && <SetUpMfa setup={setup} onClose={() => setSetup(null)} onDone={() => { setSetup(null); onChanged() }} />}
    </>
  )
}

function SettingRow({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="setting-row">
      <div>
        <strong>{title}</strong>
        <p className="muted">{text}</p>
      </div>
      {children}
    </div>
  )
}

/** A small form in a dialog. `onSubmit` gives back what went wrong, or null. */
function FormDialog({ title, action, tone, size, disabled, dismissable, onClose, onSubmit, children }: {
  title: string
  action: string
  tone?: 'danger'
  size?: 'lg'
  disabled?: boolean
  dismissable?: boolean
  onClose: () => void
  onSubmit: () => Promise<string | null>
  children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <Dialog
      title={title}
      size={size}
      dismissable={dismissable}
      onClose={onClose}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <Button type="submit" form="setting-form" variant={tone ?? 'primary'} loading={busy} disabled={disabled}>{action}</Button>
        </>
      }
    >
      <form
        id="setting-form"
        className="form"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setError(await onSubmit())
          setBusy(false)
        }}
      >
        {children}
        {error && <Notice tone="stop">{error}</Notice>}
      </form>
    </Dialog>
  )
}

function CodeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <Field label={label}>
      <TextInput value={value} onChange={(event) => onChange(event.target.value.replace(/\s/g, ''))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" required />
    </Field>
  )
}

function SetUpMfa({ setup, onClose, onDone }: { setup: MfaSetup; onClose: () => void; onDone: () => void }) {
  const [code, setCode] = useState('')
  const [kept, setKept] = useState(false)
  return (
    <FormDialog
      title="Set up two-step sign-in"
      size="lg"
      action="Turn on"
      dismissable={false}
      disabled={code.length < 6 || !kept}
      onClose={onClose}
      onSubmit={async () => {
        const result = await authApi.mfaConfirm(code)
        if (!result.ok) return result.error
        toast.success('Two-step sign-in is on')
        onDone()
        return null
      }}
    >
      <div>
        <h3>Add this key to your authenticator app</h3>
        <pre className="example">{setup.secret}</pre>
        <details className="more">
          <summary>Use a setup link instead</summary>
          <pre className="example">{setup.uri}</pre>
        </details>
      </div>
      <div>
        <h3>Save your recovery codes</h3>
        <p className="muted">Each one works once. They are the only way in if you lose your phone, and they won&rsquo;t be shown again.</p>
        <ul className="recovery num">{setup.recovery_codes.map((item) => <li key={item}>{item}</li>)}</ul>
        <CheckField checked={kept} onChange={setKept} label="I’ve saved these codes" />
      </div>
      <CodeField label="Code from your app" value={code} onChange={setCode} />
    </FormDialog>
  )
}

function TurnOffMfa({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  return (
    <FormDialog
      title="Turn off two-step sign-in?"
      action="Turn off"
      tone="danger"
      disabled={!password || code.length < 6}
      onClose={onClose}
      onSubmit={async () => {
        const result = await authApi.mfaDisable(password, code)
        if (!result.ok) return result.error
        toast.success('Two-step sign-in is off')
        onDone()
        return null
      }}
    >
      <p>Your password alone will be enough to sign in.</p>
      <Field label="Your password">
        <PasswordInput value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
      </Field>
      <CodeField label="Code from your app" value={code} onChange={setCode} />
    </FormDialog>
  )
}

function ChangePassword({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  return (
    <FormDialog
      title="Change your password"
      action="Change password"
      onClose={onClose}
      onSubmit={async () => {
        const result = await authApi.changePassword(current, next)
        if (!result.ok) return result.error
        toast.success('Password changed', 'You can sign out other devices under Security, in Sessions.')
        onClose()
        return null
      }}
    >
      <Field label="Current password">
        <PasswordInput value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required />
      </Field>
      <Field label="New password" hint="At least 12 characters, using three of: lower case, upper case, numbers, symbols.">
        <PasswordInput value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" minLength={12} required />
      </Field>
    </FormDialog>
  )
}

/** Plain-language summary of what a settings change actually does. */
function describeChanges(before: PlatformSettings, after: PlatformSettings): string {
  const parts: string[] = []
  if (before.allowAdminCreation !== after.allowAdminCreation) {
    parts.push(after.allowAdminCreation ? 'admins can be added' : 'admins can’t be added')
  }
  if (before.requireMfa !== after.requireMfa) {
    parts.push(after.requireMfa ? 'two-step sign-in required' : 'two-step sign-in optional')
  }
  if (before.sessionIdleMinutes !== after.sessionIdleMinutes) {
    parts.push(`session lifetime ${after.sessionIdleMinutes} minutes`)
  }
  if (before.maxLoginAttempts !== after.maxLoginAttempts) {
    parts.push(`lockout after ${after.maxLoginAttempts} attempts`)
  }
  if (before.lockoutMinutes !== after.lockoutMinutes) {
    parts.push(`lockout lasts ${after.lockoutMinutes} minutes`)
  }
  if (before.rateLimitRequests !== after.rateLimitRequests || before.rateLimitWindowSeconds !== after.rateLimitWindowSeconds) {
    parts.push(`rate limit ${after.rateLimitRequests} per ${after.rateLimitWindowSeconds}s`)
  }
  if (before.backupRetention !== after.backupRetention) {
    parts.push(`keep ${after.backupRetention} backups`)
  }
  if (before.defaultResultsVisibility !== after.defaultResultsVisibility) {
    parts.push(`default results ${after.defaultResultsVisibility.replace(/_/g, ' ')}`)
  }
  if (before.revealDemoPasscodes !== after.revealDemoPasscodes) {
    parts.push(after.revealDemoPasscodes ? 'codes revealed to voters' : 'codes hidden from voters')
  }
  if (before.maintenanceMode !== after.maintenanceMode) {
    parts.push(after.maintenanceMode ? 'maintenance mode on' : 'maintenance mode off')
  }
  if (before.otpDigits !== after.otpDigits) {
    parts.push(`codes ${after.otpDigits} digits`)
  }
  if (before.otpTtlSeconds !== after.otpTtlSeconds) {
    parts.push(`codes valid ${after.otpTtlSeconds}s`)
  }
  if (before.otpMaxAttempts !== after.otpMaxAttempts) {
    parts.push(`${after.otpMaxAttempts} guesses per code`)
  }
  if (before.otpLockoutSeconds !== after.otpLockoutSeconds) {
    parts.push(`code lockout ${after.otpLockoutSeconds}s`)
  }
  if (before.otpResendCooldownSeconds !== after.otpResendCooldownSeconds) {
    parts.push(`resend cooldown ${after.otpResendCooldownSeconds}s`)
  }
  return parts.length ? parts.join('; ') : 'no effective change'
}
