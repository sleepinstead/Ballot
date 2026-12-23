/**
 * Editing who is on a ballot.
 *
 * An election's Candidates tab and the console's Candidates section share the
 * editor and the confirmations here, so the same change asks the same question
 * wherever it is made.
 */

import { useCallback, useState } from 'react'
import { electionApi, type CandidateInput } from '../../lib/api'
import type { CandidateStatus, CandidateWithTally, ElectionSummary } from '../../lib/types'
import {
  Button, Dialog, DialogClose, Field, FieldRow, Notice, NumberInput, Select, TextArea, TextInput, toast, type MenuEntry,
} from '../../ui/kit'
import { useConfirm } from '../control/ConfirmDialog'
import { useElevation } from '../control/elevation'
import { CANDIDATE_STATUS_LABELS } from '../control/shared'

const VERBS: Record<CandidateStatus, string> = {
  draft: 'Move to draft',
  approved: 'Approve',
  withdrawn: 'Withdraw',
  disqualified: 'Disqualify',
}

export function useCandidateActions(onChanged: () => void) {
  const { run } = useElevation()
  const confirm = useConfirm()
  const [error, setError] = useState<string | null>(null)

  const setStatus = useCallback(
    async (election: ElectionSummary, candidate: CandidateWithTally, status: CandidateStatus) => {
      const removing = status === 'withdrawn' || status === 'disqualified'
      const reinstating = status === 'approved' && !election.edits_allowed
      const answer = await confirm({
        title: `${reinstating ? 'Reinstate' : VERBS[status]} ${candidate.name}?`,
        confirmLabel: reinstating ? 'Reinstate' : VERBS[status],
        tone: removing ? 'danger' : 'default',
        body: (
          <p>
            {removing
              ? `${candidate.name} comes off the ballot for ${election.title}. ${
                  election.edits_allowed
                    ? 'You can reverse this until voting opens.'
                    : 'Votes already cast for them are kept on record but not counted.'
                }`
              : status === 'approved'
                ? `${candidate.name} goes on the ballot for ${election.title}.`
                : `${candidate.name} comes off the ballot for ${election.title} until approved again.`}
          </p>
        ),
        reason: removing ? { label: 'Reason', hint: 'Saved in the audit log with your name.', required: true } : undefined,
      })
      if (!answer) return
      setError(null)
      const outcome = await run({ permission: 'candidate.manage' }, () =>
        electionApi.setCandidateStatus(election.id, candidate.id, status, answer.reason),
      )
      if (outcome.status === 'failed') setError(outcome.error)
      if (outcome.status !== 'done') return
      toast.success(`${candidate.name}: ${CANDIDATE_STATUS_LABELS[status].toLowerCase()}`)
      onChanged()
    },
    [confirm, run, onChanged],
  )

  const remove = useCallback(
    async (election: ElectionSummary, candidate: CandidateWithTally) => {
      const answer = await confirm({
        title: `Remove ${candidate.name}?`,
        confirmLabel: 'Remove candidate',
        tone: 'danger',
        body: <p>{candidate.name} is deleted from {election.title}. No voter has seen this ballot yet.</p>,
      })
      if (!answer) return
      setError(null)
      const outcome = await run({ permission: 'candidate.manage' }, () => electionApi.removeCandidate(election.id, candidate.id))
      if (outcome.status === 'failed') setError(outcome.error)
      if (outcome.status !== 'done') return
      toast.success(`${candidate.name} removed`)
      onChanged()
    },
    [confirm, run, onChanged],
  )

  /** What can be done to a candidate right now, given how far the election has got. */
  const entries = (election: ElectionSummary, candidate: CandidateWithTally, onEdit: () => void): MenuEntry[] => {
    const next: CandidateStatus[] = election.edits_allowed
      ? (['approved', 'draft', 'withdrawn', 'disqualified'] as const).filter((status) => status !== candidate.status)
      : election.status_changes_allowed
        ? candidate.status === 'approved' ? ['withdrawn', 'disqualified'] : ['approved']
        : []
    return [
      election.edits_allowed && { label: 'Edit', icon: 'edit', onSelect: onEdit },
      ...next.map((status) => ({
        label: status === 'approved' && !election.edits_allowed ? 'Reinstate' : VERBS[status],
        icon: status === 'approved' ? ('check' as const) : status === 'draft' ? ('undo' as const) : ('minus' as const),
        tone: status === 'disqualified' ? ('danger' as const) : undefined,
        onSelect: () => void setStatus(election, candidate, status),
      })),
      election.edits_allowed && 'rule',
      election.edits_allowed && { label: 'Remove', icon: 'trash', tone: 'danger', onSelect: () => void remove(election, candidate) },
    ]
  }

  return { entries, error }
}

const STATUS_OPTIONS = (Object.keys(CANDIDATE_STATUS_LABELS) as CandidateStatus[]).map((value) => ({
  value,
  label: CANDIDATE_STATUS_LABELS[value],
}))

/** Add a candidate, or edit one. */
export function CandidateEditor({
  election,
  candidate,
  position,
  onClose,
  onSaved,
}: {
  election: ElectionSummary
  candidate?: CandidateWithTally | null
  /** Where a new candidate goes when it isn't said. */
  position?: number
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<CandidateInput>({
    name: candidate?.name ?? '',
    organization: candidate?.organization ?? '',
    abbreviation: candidate?.abbreviation ?? '',
    description: candidate?.description ?? '',
    image_url: candidate?.image_url ?? '',
    symbol: candidate?.symbol ?? '',
    position: candidate?.position ?? position ?? election.candidate_count + 1,
    status: candidate?.status ?? 'approved',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const text = (key: 'name' | 'organization' | 'abbreviation' | 'description' | 'image_url' | 'symbol') => ({
    value: form[key] ?? '',
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }),
  })

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const result = candidate
      ? await electionApi.updateCandidate(election.id, candidate.id, form as Record<string, unknown>)
      : await electionApi.addCandidate(election.id, form)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast.success(candidate ? `${form.name} saved` : `${form.name} added to the ballot`)
    onSaved()
  }

  return (
    <Dialog
      size="lg"
      title={candidate ? `Edit ${candidate.name}` : 'Add a candidate'}
      description={election.title}
      onClose={onClose}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <Button type="submit" form="candidate-form" variant="primary" loading={busy}>
            {busy ? 'Saving…' : candidate ? 'Save changes' : 'Add candidate'}
          </Button>
        </>
      }
    >
      <form id="candidate-form" className="form" onSubmit={save}>
        {error && <Notice tone="stop">{error}</Notice>}
        <FieldRow>
          <Field label="Name">
            <TextInput {...text('name')} required maxLength={120} autoFocus />
          </Field>
          <Field label="Party or organisation" optional>
            <TextInput {...text('organization')} maxLength={120} />
          </Field>
        </FieldRow>
        <Field label="Statement" optional hint="Shown under the name on the ballot.">
          <TextArea {...text('description')} rows={3} maxLength={1000} />
        </Field>
        <FieldRow>
          <Field label="Short name" optional hint="Up to 16 characters.">
            <TextInput {...text('abbreviation')} maxLength={16} />
          </Field>
          <Field label="Symbol" optional hint="Up to 8 characters.">
            <TextInput {...text('symbol')} maxLength={8} />
          </Field>
          <Field label="Place on the ballot">
            <NumberInput value={form.position ?? 1} min={1} onChange={(value) => setForm({ ...form, position: value })} />
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label="Photo address" optional hint="A web address, or a path on this server.">
            <TextInput {...text('image_url')} maxLength={500} />
          </Field>
          <Field label="Status">
            <Select value={form.status as CandidateStatus} options={STATUS_OPTIONS} onChange={(status) => setForm({ ...form, status })} />
          </Field>
        </FieldRow>
      </form>
    </Dialog>
  )
}
