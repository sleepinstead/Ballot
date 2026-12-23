/**
 * Security: alerts, who is signed in, what is waiting for a second admin, and the
 * accounts themselves.
 *
 * Acknowledging an alert records that someone saw it. The alert is kept. Each tab
 * is fetched the first time it is opened, because API requests are rate limited.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { controlApi, type SecurityQueryResult } from '../../../lib/api'
import type { AdminAccount, AdminSessionSummary, ApprovalRequest, SecurityEvent, SecurityEventSeverity } from '../../../lib/adminTypes'
import { ADMIN_ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, roleHas, type AdminRole } from '../../../lib/rbac'
import type { ActionResult } from '../../../lib/types'
import {
  Badge, Button, Dialog, DialogClose, Empty, Field, FieldRow, Notice, PageHead, PasswordInput, RowMenu, Select, Sheet, Stat, Stats,
  Tabs, TextArea, TextInput, toast, type Tone,
} from '../../../ui/kit'
import type { AlertCounts } from '../../AdminApp'
import { useConfirm } from '../ConfirmDialog'
import { DataTable, type Column } from '../DataTable'
import { useElevation } from '../elevation'
import { Denied, LoadState, formatAge, formatInstant, plural, useControlData, type Loaded } from '../shared'

type Tab = 'alerts' | 'sessions' | 'approvals' | 'accounts'

const SEVERITY: Record<SecurityEventSeverity, { label: string; tone: Tone }> = {
  critical: { label: 'Critical', tone: 'stop' },
  warning: { label: 'Warning', tone: 'hold' },
  notice: { label: 'Notice', tone: 'neutral' },
  info: { label: 'Info', tone: 'neutral' },
}

const KIND_LABELS: Record<string, string> = {
  login_success: 'Signed in',
  login_failure: 'Failed sign-in',
  account_locked: 'Account locked',
  account_unlocked: 'Account unlocked',
  logout: 'Signed out',
  session_revoked: 'Session ended by an admin',
  mfa_enabled: 'Two-step sign-in turned on',
  mfa_disabled: 'Two-step sign-in turned off',
  mfa_failed: 'Wrong sign-in code',
  mfa_recovery_used: 'Recovery code used',
  password_changed: 'Password changed',
  rate_limited: 'Too many requests',
  permission_denied: 'Action refused',
  elevation_required: 'Extra check asked for',
  backup_created: 'Backup taken',
  backup_restored: 'Backup restored',
  system_reset: 'Server reset',
  admin_created: 'Admin added',
  admin_role_changed: 'Role changed',
  admin_disabled: 'Account disabled',
  origin_rejected: 'Request from another site refused',
  voter_verified: 'Voter confirmed',
  voter_verification_failed: 'Voter not confirmed',
  voter_verification_new_address: 'Voter on a new address',
  voter_session_replayed: 'Old voter session reused',
  ballot_credential_rejected: 'Voting pass refused',
  ballot_cast: 'Ballot recorded',
  voter_signed_out: 'Voter signed out',
}

const isLocked = (admin: AdminAccount) => admin.locked_until !== null && Date.parse(admin.locked_until) > Date.now()

export function SecurityPanel({ role, adminId, onAlertCounts }: { role: AdminRole; adminId: number; onAlertCounts: (counts: AlertCounts) => void }) {
  const canRead = roleHas(role, 'security.read')
  const [tab, setTab] = useState<Tab>('alerts')
  const [visited, setVisited] = useState<Tab[]>(['alerts'])
  const when = <T,>(name: Tab, load: () => Promise<ActionResult<T>>) => async (): Promise<ActionResult<T | null>> =>
    canRead && visited.includes(name) ? load() : { ok: true, value: null }

  const alerts = useControlData<SecurityQueryResult | null>(when('alerts', () => controlApi.security({ limit: 200 })), [visited.includes('alerts')])
  const sessions = useControlData<{ sessions: AdminSessionSummary[] } | null>(when('sessions', () => controlApi.sessions()), [visited.includes('sessions')])
  const approvals = useControlData<{ approvals: ApprovalRequest[] } | null>(when('approvals', () => controlApi.approvals('pending')), [visited.includes('approvals')])
  const accounts = useControlData<{ admins: AdminAccount[] } | null>(when('accounts', () => controlApi.accounts()), [visited.includes('accounts')])
  const unseen = alerts.data ? alerts.data.summary.unacknowledged_critical + alerts.data.summary.unacknowledged_warning : undefined
  useEffect(() => {
    if (unseen !== undefined) onAlertCounts({ security: unseen })
  }, [unseen, onAlertCounts])
  const byTab = { alerts, sessions, approvals, accounts }

  if (!canRead) return <Denied what="Security" />

  const summary = alerts.data?.summary

  return (
    <>
      <PageHead
        title="Security"
        actions={<Button icon="refresh" onClick={() => { for (const name of visited) byTab[name].reload() }}>Refresh</Button>}
      />
      {summary && (
        <Stats>
          <Stat label="Critical alerts" value={summary.unacknowledged_critical} tone={summary.unacknowledged_critical > 0 ? 'stop' : undefined} sub="Not acknowledged" />
          <Stat label="Warnings" value={summary.unacknowledged_warning} tone={summary.unacknowledged_warning > 0 ? 'soon' : undefined} sub="Not acknowledged" />
          <Stat label="Failed sign-ins" value={summary.failed_logins_24h} sub="Last 24 hours" />
          <Stat label="Signed in now" value={summary.active_sessions} />
          <Stat label="Locked accounts" value={summary.locked_accounts} tone={summary.locked_accounts > 0 ? 'soon' : undefined} />
          <Stat label="No two-step sign-in" value={summary.admins_without_mfa} tone={summary.admins_without_mfa > 0 ? 'soon' : undefined} sub="Active accounts" />
        </Stats>
      )}
      <Tabs
        label="Security"
        value={tab}
        onChange={(next) => {
          setTab(next)
          setVisited((current) => (current.includes(next) ? current : [...current, next]))
        }}
        items={[
          { value: 'alerts', label: 'Alerts', count: unseen, alert: Boolean(unseen) },
          { value: 'sessions', label: 'Sessions' },
          { value: 'approvals', label: 'Approvals', count: approvals.data?.approvals.length },
          { value: 'accounts', label: 'Accounts' },
        ]}
      >
        <LoadState loaded={byTab[tab] as Loaded<unknown>} label="Loading…" />
        {tab === 'alerts' && alerts.data && <Alerts rows={alerts.data.rows} canManage={roleHas(role, 'security.manage')} onChanged={alerts.reload} />}
        {tab === 'sessions' && sessions.data && <Sessions rows={sessions.data.sessions} canManage={roleHas(role, 'admin.manage')} adminId={adminId} onChanged={sessions.reload} />}
        {tab === 'approvals' && approvals.data && <Approvals rows={approvals.data.approvals} adminId={adminId} onChanged={approvals.reload} />}
        {tab === 'accounts' && accounts.data && <Accounts rows={accounts.data.admins} canManage={roleHas(role, 'admin.manage')} adminId={adminId} onChanged={() => { accounts.reload(); alerts.reload() }} />}
      </Tabs>
    </>
  )
}

/* --------------------------------------------------------------- alerts --- */

function Alerts({ rows, canManage, onChanged }: { rows: SecurityEvent[]; canManage: boolean; onChanged: () => void }) {
  const { run } = useElevation()
  const acknowledge = async (event: SecurityEvent) => {
    const outcome = await run({ permission: 'security.manage' }, () => controlApi.acknowledgeSecurityEvent(event.id))
    if (outcome.status === 'failed') toast.error('Couldn’t acknowledge that', outcome.error)
    if (outcome.status === 'done') onChanged()
  }

  const columns: Column<SecurityEvent>[] = [
    {
      key: 'severity',
      header: 'Level',
      width: '110px',
      value: (event) => Object.keys(SEVERITY).indexOf(event.severity),
      render: (event) => <Badge tone={SEVERITY[event.severity].tone}>{SEVERITY[event.severity].label}</Badge>,
    },
    {
      key: 'summary',
      header: 'What happened',
      render: (event) => (
        <span className="cell-lines">
          <strong>{KIND_LABELS[event.kind] ?? event.kind}</strong>
          <span className="muted">{event.summary}</span>
        </span>
      ),
    },
    {
      key: 'admin_label',
      header: 'Who',
      secondary: true,
      render: (event) => (
        <span className="cell-lines">
          <span>{event.admin_label || 'Unknown'}</span>
          {event.ip && <span className="muted num">{event.ip}</span>}
        </span>
      ),
    },
    {
      key: 'created_at',
      header: 'When',
      width: '180px',
      render: (event) => (
        <span className="cell-lines">
          <span className="num">{formatInstant(event.created_at)}</span>
          <span className="muted">{formatAge(event.created_at)}</span>
        </span>
      ),
    },
  ]
  return (
    <Sheet flush>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        caption="Security alerts"
        searchPlaceholder="Search alerts"
        searchKeys={['summary', 'admin_label', 'ip', 'kind']}
        emptyTitle="No alerts"
        emptyBody={<p>Sign-ins and refused actions will be listed here.</p>}
        filters={[
          {
            key: 'severity',
            label: 'Level',
            match: (row, value) => row.severity === value,
            options: Object.entries(SEVERITY).map(([value, { label }]) => ({ value, label })),
          },
          {
            key: 'acknowledged',
            label: 'Seen',
            match: (row, value) => (value === 'yes') === row.acknowledged,
            options: [{ value: 'no', label: 'Not acknowledged' }, { value: 'yes', label: 'Acknowledged' }],
          },
          {
            key: 'kind',
            label: 'Event',
            match: (row, value) => row.kind === value,
            options: Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label })),
          },
        ]}
        rowActions={(event) =>
          event.acknowledged ? (
            <span className="muted">Seen {formatAge(event.acknowledged_at)}</span>
          ) : canManage ? (
            <Button size="sm" onClick={() => void acknowledge(event)}>Acknowledge</Button>
          ) : (
            <span className="muted">Not seen</span>
          )
        }
      />
    </Sheet>
  )
}

/* ------------------------------------------------------------- sessions --- */

function Sessions({ rows, canManage, adminId, onChanged }: { rows: AdminSessionSummary[]; canManage: boolean; adminId: number; onChanged: () => void }) {
  const { run } = useElevation()
  const confirm = useConfirm()
  const [error, setError] = useState<string | null>(null)

  const signOut = async (session: AdminSessionSummary) => {
    const own = session.admin_id === adminId
    const answer = await confirm({
      title: own ? 'Sign out your other devices?' : `Sign out ${session.display_name}?`,
      confirmLabel: 'Sign out',
      tone: 'danger',
      body: <p>{own ? 'You stay signed in here. Every other session of yours ends now.' : 'Every session they have ends now. They can sign in again.'}</p>,
    })
    if (!answer) return
    setError(null)
    // The session list holds no token, so sessions are ended per person.
    const outcome = await run(
      {
        permission: 'admin.manage',
        twoPerson: {
          permission: 'admin.manage',
          action: 'session.revoke_all',
          resource: 'sessions',
          payloadSummary: `Sign out ${session.display_name} (${session.username}) everywhere.`,
          justification: '',
        },
      },
      () => controlApi.revokeAllSessions(session.admin_id),
    )
    if (outcome.status === 'failed') setError(outcome.error)
    if (outcome.status !== 'done') return
    toast.success(`${plural(outcome.value.revoked, 'session')} ended`)
    onChanged()
  }

  const stateOf = (session: AdminSessionSummary) =>
    session.revoked_at ? 'Ended' : Date.parse(session.expires_at) <= Date.now() ? 'Expired' : 'Active'
  const columns: Column<AdminSessionSummary>[] = [
    {
      key: 'display_name',
      header: 'Admin',
      render: (session) => (
        <span className="cell-lines">
          <strong>{session.display_name}{session.current && ' (this session)'}</strong>
          <span className="muted">{ROLE_LABELS[session.role]}</span>
        </span>
      ),
    },
    { key: 'created_at', header: 'Signed in', render: (session) => <span className="num">{formatInstant(session.created_at)}</span> },
    { key: 'last_seen_at', header: 'Last active', secondary: true, render: (session) => formatAge(session.last_seen_at) },
    { key: 'mfa_verified_at', header: 'Signed in with', secondary: true, render: (session) => (session.mfa_verified_at ? 'Password and code' : 'Password') },
    { key: 'ip', header: 'Address', secondary: true, render: (session) => <span className="num">{session.ip ?? '–'}</span> },
    {
      key: 'state',
      header: 'State',
      value: stateOf,
      render: (session) => (
        <span className="cell-lines">
          <Badge tone={stateOf(session) === 'Active' ? 'open' : 'neutral'}>{stateOf(session)}</Badge>
          {session.revoked_reason && <span className="muted">{session.revoked_reason}</span>}
        </span>
      ),
    },
  ]
  return (
    <div className="stack">
      {error && <Notice tone="stop">{error}</Notice>}
      <Sheet flush>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          rowLabel={(row) => row.display_name}
          caption="Admin sessions"
          searchPlaceholder="Search people"
          searchKeys={['display_name', 'username', 'ip']}
          emptyTitle="No sessions"
          filters={[
            {
              key: 'state',
              label: 'State',
              match: (row, value) => stateOf(row) === value,
              options: ['Active', 'Ended', 'Expired'].map((value) => ({ value, label: value })),
            },
          ]}
          rowActions={
            canManage
              ? (session) =>
                  stateOf(session) === 'Active' && (
                    <Button size="sm" onClick={() => void signOut(session)}>{session.admin_id === adminId ? 'Sign out others' : 'Sign out'}</Button>
                  )
              : undefined
          }
        />
      </Sheet>
    </div>
  )
}

/* ------------------------------------------------------------ approvals --- */

function Approvals({ rows, adminId, onChanged }: { rows: ApprovalRequest[]; adminId: number; onChanged: () => void }) {
  const [deciding, setDeciding] = useState<{ request: ApprovalRequest; approve: boolean } | null>(null)
  if (rows.length === 0) {
    return (
      <Sheet>
        <Empty title="Nothing waiting for approval">
          <p>Restoring a backup, resetting the server and changing an account all need a second admin. Their requests appear here.</p>
        </Empty>
      </Sheet>
    )
  }
  return (
    <>
      <ul className="approvals">
        {rows.map((request) => {
          const own = request.requested_by === adminId
          const expired = Date.parse(request.expires_at) <= Date.now()
          return (
            <li key={request.id}>
              <Sheet
                title={request.payload_summary || request.action}
                description={`${request.requested_by_label} asked ${formatAge(request.requested_at)}. ${expired ? 'Expired' : 'Expires'} ${formatInstant(request.expires_at)}.`}
              >
                <blockquote>{request.justification}</blockquote>
                <div className="signatures">
                  <span data-signed>{own ? 'You' : request.requested_by_label}</span>
                  <span>{own ? 'Another admin' : 'You'}</span>
                </div>
                {expired ? (
                  <p className="muted">This ran out before anyone decided. {own ? 'You' : request.requested_by_label} can ask again.</p>
                ) : own ? (
                  <p className="muted">You asked for this, so a different admin has to decide.</p>
                ) : (
                  <div className="form-actions">
                    <Button variant="primary" onClick={() => setDeciding({ request, approve: true })}>Approve</Button>
                    <Button onClick={() => setDeciding({ request, approve: false })}>Reject</Button>
                  </div>
                )}
              </Sheet>
            </li>
          )
        })}
      </ul>
      {deciding && (
        <Decide
          {...deciding}
          onClose={() => setDeciding(null)}
          onDone={() => {
            setDeciding(null)
            onChanged()
          }}
        />
      )}
    </>
  )
}

function Decide({ request, approve, onClose, onDone }: { request: ApprovalRequest; approve: boolean; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setBusy(true)
    const result = await controlApi.decideApproval(request.id, approve ? 'approved' : 'rejected', note)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast.success(approve ? 'Request approved' : 'Request rejected')
    onDone()
  }
  return (
    <Dialog
      title={approve ? 'Approve this request?' : 'Reject this request?'}
      onClose={onClose}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <Button variant={approve ? 'primary' : 'danger'} loading={busy} onClick={() => void submit()}>{approve ? 'Approve' : 'Reject'}</Button>
        </>
      }
    >
      <p>
        {approve
          ? `${request.requested_by_label} will be able to do this once. Approving doesn’t do it for them. Both names go in the audit log.`
          : `${request.requested_by_label} won’t be able to do this. Nothing changes on the server.`}
      </p>
      <Notice>{request.payload_summary || request.action}</Notice>
      <Field label="Note" optional hint="Saved in the audit log.">
        <TextArea rows={2} value={note} maxLength={400} onChange={(event) => setNote(event.target.value)} />
      </Field>
      {error && <Notice tone="stop">{error}</Notice>}
    </Dialog>
  )
}

/* ------------------------------------------------------------- accounts --- */

const ROLE_OPTIONS = ADMIN_ROLES.map((value) => ({ value, label: ROLE_LABELS[value], detail: ROLE_DESCRIPTIONS[value] }))
const PASSWORD_HINT = 'At least 12 characters, using three of: lower case, upper case, numbers, symbols.'

type AccountDialog = { kind: 'add' } | { kind: 'role' | 'password'; admin: AdminAccount }

function Accounts({ rows, canManage, adminId, onChanged }: { rows: AdminAccount[]; canManage: boolean; adminId: number; onChanged: () => void }) {
  const confirm = useConfirm()
  const { run } = useElevation()
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<AccountDialog | null>(null)

  /** Every account change needs a second admin, who is shown `summary`. */
  const attempt = async <T,>(action: string, resource: string, summary: string, done: string, call: (token?: string) => Promise<ActionResult<T>>) => {
    setError(null)
    const outcome = await run(
      { permission: 'admin.manage', twoPerson: { permission: 'admin.manage', action, resource, payloadSummary: summary, justification: '' } },
      call,
    )
    if (outcome.status === 'failed') return outcome.error
    if (outcome.status === 'done') {
      setDialog(null)
      toast.success(done)
      onChanged()
    }
    return null
  }
  const update = (admin: AdminAccount, patch: { role?: string; disabled?: boolean; unlock?: boolean }, what: string) =>
    attempt('admin.update', `admin:${admin.username}`, `${what} (${admin.username}).`, `${admin.display_name} updated`, (token) =>
      controlApi.updateAccount(admin.id, patch, token),
    )

  const setDisabled = async (admin: AdminAccount, disabled: boolean) => {
    if (disabled) {
      const answer = await confirm({
        title: `Disable ${admin.display_name}?`,
        confirmLabel: 'Disable account',
        tone: 'danger',
        body: <p>They are signed out and can’t sign in until the account is enabled again.</p>,
      })
      if (!answer) return
    }
    setError(await update(admin, { disabled }, `${disabled ? 'Disable' : 'Enable'} ${admin.display_name}`))
  }

  const columns: Column<AdminAccount>[] = [
    {
      key: 'display_name',
      header: 'Admin',
      render: (admin) => (
        <span className="cell-lines">
          <strong>{admin.display_name}{admin.id === adminId && ' (you)'}</strong>
          <span className="muted">{admin.username}</span>
        </span>
      ),
    },
    { key: 'role', header: 'Role', render: (admin) => ROLE_LABELS[admin.role] },
    { key: 'mfa_enabled', header: 'Two-step sign-in', secondary: true, render: (admin) => (admin.mfa_enabled ? 'On' : <Badge tone="soon">Off</Badge>) },
    { key: 'last_login_at', header: 'Last sign-in', secondary: true, render: (admin) => (admin.last_login_at ? formatAge(admin.last_login_at) : 'Never') },
    {
      key: 'state',
      header: 'State',
      value: (admin) => (admin.disabled ? 2 : isLocked(admin) ? 1 : 0),
      render: (admin) =>
        admin.disabled ? <Badge tone="stop">Disabled</Badge>
          : isLocked(admin) ? <Badge tone="hold">Locked</Badge>
            : admin.must_change_password ? <Badge tone="soon">Must change password</Badge>
              : <Badge tone="open">Active</Badge>,
    },
  ]

  return (
    <div className="stack">
      {error && <Notice tone="stop">{error}</Notice>}
      <Sheet
        flush
        title="Admin accounts"
        description="A second admin has to approve any change to an account, and the person is signed out when it is made."
        actions={canManage && <Button variant="primary" icon="plus" onClick={() => setDialog({ kind: 'add' })}>Add admin</Button>}
      >
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          rowLabel={(row) => row.display_name}
          caption="Admin accounts"
          searchPlaceholder="Search admins"
          searchKeys={['display_name', 'username']}
          rowActions={
            canManage
              ? (admin) =>
                  admin.id !== adminId && (
                    <RowMenu
                      label={`Actions for ${admin.display_name}`}
                      items={[
                        { label: 'Change role', icon: 'user', onSelect: () => setDialog({ kind: 'role', admin }) },
                        { label: 'Reset password', icon: 'key', onSelect: () => setDialog({ kind: 'password', admin }) },
                        isLocked(admin) && {
                          label: 'Unlock',
                          icon: 'lock',
                          onSelect: () => void update(admin, { unlock: true }, `Unlock ${admin.display_name}`).then(setError),
                        },
                        'rule',
                        { label: admin.disabled ? 'Enable' : 'Disable', icon: admin.disabled ? 'check' : 'close', tone: admin.disabled ? undefined : 'danger', onSelect: () => void setDisabled(admin, !admin.disabled) },
                      ]}
                    />
                  )
              : undefined
          }
        />
      </Sheet>
      {dialog?.kind === 'add' && (
        <AddAdmin
          onClose={() => setDialog(null)}
          onSubmit={(input) =>
            attempt('admin.create', 'admins', `Add ${input.display_name || input.username} as ${ROLE_LABELS[input.role]}.`, `${input.display_name || input.username} added`, (token) =>
              controlApi.createAccount(input, token),
            )
          }
        />
      )}
      {dialog?.kind === 'role' && (
        <ChangeRole
          admin={dialog.admin}
          onClose={() => setDialog(null)}
          onSubmit={(next) => update(dialog.admin, { role: next }, `Change ${dialog.admin.display_name} from ${ROLE_LABELS[dialog.admin.role]} to ${ROLE_LABELS[next]}`)}
        />
      )}
      {dialog?.kind === 'password' && (
        <ResetPassword
          admin={dialog.admin}
          onClose={() => setDialog(null)}
          onSubmit={(password) =>
            attempt('admin.password', 'admins', `Reset the password for ${dialog.admin.display_name} (${dialog.admin.username}).`, 'Password reset', (token) =>
              controlApi.resetAccountPassword(dialog.admin.id, password, token),
            )
          }
        />
      )}
    </div>
  )
}

/** The frame of an account form. `onSubmit` gives back what went wrong, if anything. */
function AccountForm({ title, description, action, onClose, onSubmit, children }: {
  title: string
  description?: string
  action: string
  onClose: () => void
  onSubmit: () => Promise<string | null>
  children: ReactNode
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <Dialog
      title={title}
      description={description}
      onClose={onClose}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <Button type="submit" form="account-form" variant="primary" loading={busy}>{action}</Button>
        </>
      }
    >
      <form
        id="account-form"
        className="form"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setError(await onSubmit())
          setBusy(false)
        }}
      >
        {error && <Notice tone="stop">{error}</Notice>}
        {children}
      </form>
    </Dialog>
  )
}

function AddAdmin({ onClose, onSubmit }: { onClose: () => void; onSubmit: (input: { username: string; password: string; display_name: string; role: AdminRole }) => Promise<string | null> }) {
  const [form, setForm] = useState({ username: '', password: '', display_name: '', role: 'election_officer' as AdminRole })
  return (
    <AccountForm title="Add an admin" action="Add admin" onClose={onClose} onSubmit={() => onSubmit(form)}>
      <FieldRow>
        <Field label="Name">
          <TextInput value={form.display_name} required autoFocus autoComplete="off" onChange={(event) => setForm({ ...form, display_name: event.target.value })} />
        </Field>
        <Field label="Username">
          <TextInput value={form.username} required minLength={3} maxLength={40} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(event) => setForm({ ...form, username: event.target.value })} />
        </Field>
      </FieldRow>
      <Field label="Role" hint={ROLE_DESCRIPTIONS[form.role]}>
        <Select value={form.role} options={ROLE_OPTIONS} onChange={(role) => setForm({ ...form, role })} />
      </Field>
      <Field label="First password" hint={PASSWORD_HINT}>
        <PasswordInput value={form.password} required minLength={12} autoComplete="new-password" onChange={(event) => setForm({ ...form, password: event.target.value })} />
      </Field>
    </AccountForm>
  )
}

function ChangeRole({ admin, onClose, onSubmit }: { admin: AdminAccount; onClose: () => void; onSubmit: (role: AdminRole) => Promise<string | null> }) {
  const [role, setRole] = useState(admin.role)
  return (
    <AccountForm title={`Change ${admin.display_name}’s role`} action="Change role" onClose={onClose} onSubmit={async () => (role === admin.role ? 'Choose a different role.' : onSubmit(role))}>
      <Field label="Role" hint={ROLE_DESCRIPTIONS[role]}>
        <Select value={role} options={ROLE_OPTIONS} onChange={setRole} />
      </Field>
    </AccountForm>
  )
}

function ResetPassword({ admin, onClose, onSubmit }: { admin: AdminAccount; onClose: () => void; onSubmit: (password: string) => Promise<string | null> }) {
  const [password, setPassword] = useState('')
  return (
    <AccountForm title={`Reset ${admin.display_name}’s password`} description="They are signed out everywhere. Give them this password in person." action="Reset password" onClose={onClose} onSubmit={() => onSubmit(password)}>
      <Field label="Temporary password" hint={PASSWORD_HINT}>
        <PasswordInput value={password} required minLength={12} autoFocus autoComplete="new-password" onChange={(event) => setPassword(event.target.value)} />
      </Field>
    </AccountForm>
  )
}
