/**
 * Who may vote in one election.
 *
 * Used by the Voters section and by an election's own Voters tab. It holds the
 * most sensitive data in the product, names and contact details, so it shows only
 * what the server released to this role and says so when something is withheld.
 * It reports who has voted, never what they chose. No screen can show that,
 * because the server doesn't store it.
 */

import { useState } from 'react'
import { electionApi } from '../../lib/api'
import { roleHas, type AdminRole } from '../../lib/rbac'
import type { ElectionSummary, RedactedRollVoter } from '../../lib/types'
import {
  Badge, Button, Dialog, DialogClose, Field, FieldRow, Notice, Sheet, Stat, Stats, TextInput, toast,
} from '../../ui/kit'
import { useConfirm } from '../control/ConfirmDialog'
import { DataTable, type Column } from '../control/DataTable'
import { useElevation, type ElevationOutcome } from '../control/elevation'
import { plural } from '../control/shared'
import { RollImport } from './RollImport'
import { lockReason } from './transitions'

export function RollPanel({
  role,
  election,
  roll,
  onChanged,
}: {
  role: AdminRole
  election: ElectionSummary
  roll: RedactedRollVoter[]
  onChanged: () => void
}) {
  const { run } = useElevation()
  const confirm = useConfirm()
  const [selected, setSelected] = useState<number[]>([])
  const [open, setOpen] = useState<'import' | 'add' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const mayManage = roleHas(role, 'voter.manage')
  const canManage = mayManage && election.edits_allowed
  const canImport = roleHas(role, 'voter.import') && election.edits_allowed
  const seesNames = roleHas(role, 'voter.view_pii')
  const idLabel = election.eligibility.identifierLabel || 'Voter ID'
  const eligible = roll.filter((voter) => voter.is_eligible === 1).length
  const voted = roll.filter((voter) => voter.has_voted === 1).length
  const unreachable = roll.filter((voter) => !canReach(voter, election)).length

  const finish = <T,>(outcome: ElevationOutcome<T>, message: (value: T) => string) => {
    if (outcome.status === 'failed') setError(outcome.error)
    if (outcome.status !== 'done') return
    setError(null)
    toast.success(message(outcome.value))
    setSelected([])
    onChanged()
  }

  const setEligibility = async (next: boolean) => {
    const people = plural(selected.length, 'voter')
    const answer = await confirm(
      next
        ? {
            title: `Allow ${people} to vote?`,
            confirmLabel: 'Allow to vote',
            body: <p>They will be able to sign in and vote in {election.title}.</p>,
          }
        : {
            title: `Exclude ${people}?`,
            confirmLabel: 'Exclude',
            tone: 'danger',
            body: <p>They stay on the list, but are refused if they try to vote in {election.title}. Votes already cast still count.</p>,
          },
    )
    if (!answer) return
    finish(
      await run({ permission: 'voter.manage' }, () => electionApi.setVoterEligibility(election.id, selected, next)),
      (value) => `${plural(value.updated, 'voter')} ${next ? 'can vote' : 'excluded'}`,
    )
  }

  const removeSelected = async () => {
    const answer = await confirm({
      title: `Remove ${plural(selected.length, 'voter')}?`,
      confirmLabel: 'Remove from list',
      tone: 'danger',
      requireTyped: 'REMOVE',
      body: <p>Their names and contact details are deleted from {election.title}. A vote already cast stays in the count.</p>,
    })
    if (!answer) return
    finish(
      await run({ permission: 'voter.manage' }, () => electionApi.removeVoters(election.id, selected)),
      (value) => `${plural(value.removed, 'voter')} removed`,
    )
  }

  const columns: Column<RedactedRollVoter>[] = [
    { key: 'voter_id', header: idLabel, render: (voter) => <strong className="num">{voter.voter_id}</strong> },
    {
      key: 'full_name',
      header: 'Name',
      render: (voter) => voter.full_name || <span className="muted">Hidden</span>,
    },
    { key: 'external_ref', header: election.eligibility.groupLabel || 'Group', secondary: true },
    {
      key: 'contact',
      header: 'Contact',
      secondary: true,
      sortable: false,
      render: (voter) =>
        voter.phone || voter.email ? (
          <span className="cell-lines">
            <span className="num">{voter.phone || 'No phone'}</span>
            <span className="muted">{voter.email || 'No email'}</span>
          </span>
        ) : (
          <span className="muted">{voter.can_verify_by_phone || voter.can_verify_by_email ? 'Hidden' : 'None'}</span>
        ),
    },
    {
      key: 'codes',
      header: 'Codes go to',
      secondary: true,
      value: (voter) => channels(voter),
      render: (voter) =>
        canReach(voter, election) ? channels(voter) || <span className="muted">Not needed</span> : <Badge tone="stop">{channels(voter) ? `${channels(voter)} only` : 'No contact'}</Badge>,
    },
    {
      key: 'is_eligible',
      header: 'May vote',
      render: (voter) => (voter.is_eligible ? 'Yes' : <Badge tone="hold">Excluded</Badge>),
    },
    {
      key: 'has_voted',
      header: 'Voted',
      render: (voter) => (voter.has_voted ? <Badge tone="open">Voted</Badge> : <span className="muted">Not yet</span>),
    },
  ]

  const actions = canImport && (
    <>
      <Button icon="plus" onClick={() => setOpen('add')}>Add voter</Button>
      <Button variant="primary" icon="upload" onClick={() => setOpen('import')}>Import voters</Button>
    </>
  )

  return (
    <div className="stack">
      <Stats>
        <Stat label="On the list" value={roll.length.toLocaleString('en-US')} />
        <Stat label="May vote" value={eligible.toLocaleString('en-US')} sub={roll.length > eligible ? `${roll.length - eligible} excluded` : 'Everyone on the list'} />
        <Stat label="Have voted" value={voted.toLocaleString('en-US')} sub={eligible > 0 ? `${((voted / eligible) * 100).toFixed(1)}% turnout` : undefined} />
        {election.rules.requireOtp && (
          <Stat label="Can’t receive a code" value={unreachable.toLocaleString('en-US')} tone={unreachable > 0 ? 'stop' : undefined} sub={unreachable > 0 ? 'Missing a phone or email' : 'Everyone can be reached'} />
        )}
      </Stats>

      {error && <Notice tone="stop">{error}</Notice>}
      {mayManage && !election.edits_allowed && <Notice tone="soon">{election.effective_status === 'open' || election.effective_status === 'paused' ? 'Voting has started, so this list is fixed.' : lockReason(election)}</Notice>}
      {!seesNames && roll.length > 0 && <Notice>Your role can see who has voted, but names and contact details are hidden.</Notice>}

      <Sheet flush title="Voter list" description="This shows who has voted. How anyone voted is not stored anywhere." actions={actions}>
        <DataTable
          columns={columns}
          rows={roll}
          rowKey={(voter) => voter.id}
          rowLabel={(voter) => voter.voter_id}
          caption={`Voters for ${election.title}`}
          searchPlaceholder={seesNames ? `Search ${idLabel} or name` : `Search ${idLabel}`}
          searchKeys={['voter_id', 'full_name', 'external_ref']}
          emptyTitle="Nobody on the list yet"
          emptyBody={<p>Nobody can vote until they are on this list. Import a list, or add people one at a time.</p>}
          selectable={canManage}
          selected={selected}
          onSelectedChange={setSelected}
          selectionActions={
            <>
              <Button onClick={() => void setEligibility(true)}>Allow to vote</Button>
              <Button onClick={() => void setEligibility(false)}>Exclude</Button>
              <Button variant="danger" onClick={() => void removeSelected()}>Remove</Button>
            </>
          }
          filters={[
            {
              key: 'eligibility',
              label: 'May vote',
              match: (row, value) => (value === 'yes') === (row.is_eligible === 1),
              options: [{ value: 'yes', label: 'May vote' }, { value: 'no', label: 'Excluded' }],
            },
            {
              key: 'voted',
              label: 'Voted',
              match: (row, value) => (value === 'yes') === (row.has_voted === 1),
              options: [{ value: 'yes', label: 'Has voted' }, { value: 'no', label: 'Not yet' }],
            },
            {
              key: 'codes',
              label: 'Contact',
              match: (row, value) => (value === 'complete') === (row.can_verify_by_phone && row.can_verify_by_email),
              options: [{ value: 'complete', label: 'Phone and email' }, { value: 'missing', label: 'Missing one' }],
            },
          ]}
        />
      </Sheet>

      {open === 'add' && (
        <AddVoter
          election={election}
          onClose={() => setOpen(null)}
          onAdded={(name) => {
            setOpen(null)
            toast.success(`${name} added`)
            onChanged()
          }}
        />
      )}
      {open === 'import' && (
        <RollImport
          election={election}
          onCancel={() => setOpen(null)}
          onImported={(added, skipped) => {
            setOpen(null)
            toast.success(`${plural(added, 'voter')} added`, skipped.length ? `${skipped.length} already on the list` : undefined)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

function channels(voter: RedactedRollVoter): string {
  if (voter.can_verify_by_phone && voter.can_verify_by_email) return 'Phone and email'
  if (voter.can_verify_by_phone) return 'Phone'
  return voter.can_verify_by_email ? 'Email' : ''
}

/** Whether this voter can get every code the election's rules ask for. */
function canReach(voter: RedactedRollVoter, { rules }: ElectionSummary): boolean {
  if (!rules.requireOtp) return true
  return (!rules.requirePhone || voter.can_verify_by_phone) && (!rules.requireEmail || voter.can_verify_by_email)
}

/** One late enrolment or correction. Sends the same command as an import, with one row. */
function AddVoter({ election, onClose, onAdded }: { election: ElectionSummary; onClose: () => void; onAdded: (name: string) => void }) {
  const { run } = useElevation()
  const [form, setForm] = useState({ voter_id: '', full_name: '', phone: '', email: '', external_ref: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const text = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }),
  })

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const voter = {
      voter_id: form.voter_id.trim().toUpperCase(),
      full_name: form.full_name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      external_ref: form.external_ref.trim(),
    }
    const outcome = await run({ permission: 'voter.import' }, () => electionApi.addVoters(election.id, [voter]))
    setBusy(false)
    if (outcome.status === 'failed') setError(outcome.error)
    if (outcome.status !== 'done') return
    if (outcome.value.added === 0) {
      setError(`${voter.voter_id} is already on this list.`)
      return
    }
    onAdded(voter.full_name)
  }

  return (
    <Dialog
      title="Add a voter"
      description={election.title}
      onClose={onClose}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <Button type="submit" form="voter-form" variant="primary" loading={busy}>{busy ? 'Adding…' : 'Add voter'}</Button>
        </>
      }
    >
      <form id="voter-form" className="form" onSubmit={submit}>
        {error && <Notice tone="stop">{error}</Notice>}
        <Field label={election.eligibility.identifierLabel || 'Voter ID'}>
          <TextInput {...text('voter_id')} required maxLength={80} autoFocus autoCapitalize="characters" spellCheck={false} />
        </Field>
        <Field label="Full name">
          <TextInput {...text('full_name')} required maxLength={160} />
        </Field>
        <FieldRow>
          <Field label="Phone" optional={!election.rules.requirePhone}>
            <TextInput {...text('phone')} type="tel" maxLength={40} />
          </Field>
          <Field label="Email" optional={!election.rules.requireEmail}>
            <TextInput {...text('email')} type="email" maxLength={200} />
          </Field>
        </FieldRow>
        {election.rules.requireOtp && <p className="field-hint">One-time codes go to these. Without them this person can&rsquo;t vote.</p>}
        <Field label={election.eligibility.groupLabel || 'Group'} optional>
          <TextInput {...text('external_ref')} maxLength={120} />
        </Field>
      </form>
    </Dialog>
  )
}
