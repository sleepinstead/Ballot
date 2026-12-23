/**
 * An election's details, rules and eligibility, on one page with one Save.
 *
 * Edits are held apart from the loaded election, so the workspace refreshing in
 * the background can't wipe out what someone is typing. Only the parts that
 * changed are sent, because changing the voting rules asks for a password.
 */

import { useState } from 'react'
import { electionApi } from '../../lib/api'
import { roleHas, type AdminRole } from '../../lib/rbac'
import { utcToWallTime, wallTimeToUtc } from '../../lib/time'
import type { EligibilityMode, ElectionSummary } from '../../lib/types'
import {
  Button, CheckField, Field, FieldRow, Notice, NumberInput, RadioCards, Select, Sheet, TextArea, TextInput, toast, type Option,
} from '../../ui/kit'
import { useElevation } from '../control/elevation'
import { VISIBILITY_OPTIONS } from '../control/shared'
import { ScheduleFields, TYPE_OPTIONS } from './schedule'
import { lockReason } from './transitions'

const MODE_OPTIONS: readonly Option<EligibilityMode>[] = [
  { value: 'roll', label: 'People on the voter list', detail: 'Only those an admin has added.' },
  { value: 'open_registration', label: 'Open registration', detail: 'Publishing doesn’t need a voter list.' },
]

function formOf(election: ElectionSummary) {
  return {
    details: {
      title: election.title,
      description: election.description,
      election_type: election.election_type,
      startsAt: utcToWallTime(election.starts_at, election.timezone),
      endsAt: utcToWallTime(election.ends_at, election.timezone),
    },
    rules: election.rules,
    eligibility: election.eligibility,
  }
}
type Form = ReturnType<typeof formOf>
const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b)

export function SetupPanel({ role, election, onChanged }: { role: AdminRole; election: ElectionSummary; onChanged: () => void }) {
  const { run } = useElevation()
  const [draft, setDraft] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const saved = formOf(election)
  const form = draft ?? saved
  const { details, rules, eligibility } = form
  const locked = !election.edits_allowed
  const noDetails = locked || !roleHas(role, 'election.edit')
  const noRules = locked || !roleHas(role, 'election.setRules')
  const dirty = draft !== null && differs(draft, saved)

  const edit = <K extends keyof Form>(part: K, patch: Partial<Form[K]>) =>
    setDraft({ ...form, [part]: { ...form[part], ...patch } })
  const starts = wallTimeToUtc(details.startsAt, election.timezone)
  const ends = wallTimeToUtc(details.endsAt, election.timezone)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!starts || !ends) {
      setError('Enter a valid opening and closing time.')
      return
    }
    setBusy(true)
    setError(null)
    const steps = [
      differs(details, saved.details) &&
        (() =>
          run({ permission: 'election.edit' }, () =>
            electionApi.update(election.id, {
              title: details.title,
              description: details.description,
              election_type: details.election_type,
              starts_at: starts,
              ends_at: ends,
            }),
          )),
      differs(rules, saved.rules) &&
        (() => run({ permission: 'election.setRules' }, () => electionApi.setRules(election.id, rules))),
      differs(eligibility, saved.eligibility) &&
        (() => run({ permission: 'election.edit' }, () => electionApi.setEligibility(election.id, eligibility))),
    ]
    for (const step of steps) {
      if (!step) continue
      const outcome = await step()
      if (outcome.status !== 'done') {
        // Parts already saved are saved. Reload so the form compares against them.
        if (outcome.status === 'failed') setError(outcome.error)
        setBusy(false)
        onChanged()
        return
      }
    }
    setBusy(false)
    setDraft(null)
    toast.success('Changes saved')
    onChanged()
  }

  const rule = (key: keyof typeof rules, label: string, detail?: string) => (
    <CheckField checked={Boolean(rules[key])} disabled={noRules} label={label} detail={detail} onChange={(value) => edit('rules', { [key]: value })} />
  )

  return (
    <form className="stack" onSubmit={save}>
      {locked && <Notice tone="soon">{lockReason(election)}</Notice>}
      <div className="split split-even">
        <div className="stack">
          <Sheet title="Details">
            <div className="form">
              <Field label="Title">
                <TextInput value={details.title} disabled={noDetails} required maxLength={160} onChange={(event) => edit('details', { title: event.target.value })} />
              </Field>
              <Field label="Description">
                <TextArea rows={4} value={details.description} disabled={noDetails} maxLength={2000} onChange={(event) => edit('details', { description: event.target.value })} />
              </Field>
              <Field label="Type">
                <Select value={details.election_type} options={TYPE_OPTIONS} disabled={noDetails} onChange={(value) => edit('details', { election_type: value })} />
              </Field>
            </div>
          </Sheet>
          <Sheet title="Voting window" description={`Times are in ${election.timezone.replace(/_/g, ' ')}. The time zone was set when the election was created.`}>
            <div className="form">
              <ScheduleFields
                startsAt={details.startsAt}
                endsAt={details.endsAt}
                startInstant={starts}
                endInstant={ends}
                timezone={election.timezone}
                disabled={noDetails}
                onStart={(value) => edit('details', { startsAt: value })}
                onEnd={(value) => edit('details', { endsAt: value })}
              />
            </div>
          </Sheet>
          <Sheet title="Who can vote">
            <div className="form">
              <RadioCards label="Who can vote" value={eligibility.mode} options={MODE_OPTIONS} disabled={noDetails} onChange={(mode) => edit('eligibility', { mode })} />
              <FieldRow>
                <Field label="Voters identify with">
                  <TextInput value={eligibility.identifierLabel} disabled={noDetails} maxLength={60} onChange={(event) => edit('eligibility', { identifierLabel: event.target.value })} />
                </Field>
                <Field label="Voters are grouped by" optional>
                  <TextInput value={eligibility.groupLabel} disabled={noDetails} maxLength={60} placeholder="Department" onChange={(event) => edit('eligibility', { groupLabel: event.target.value })} />
                </Field>
              </FieldRow>
              <Field label="Help text for voters" optional hint="Shown where voters enter their ID.">
                <TextArea rows={3} value={eligibility.notes} disabled={noDetails} maxLength={500} onChange={(event) => edit('eligibility', { notes: event.target.value })} />
              </Field>
            </div>
          </Sheet>
        </div>

        <div className="stack">
          <Sheet title="The ballot">
            <div className="form">
              <Field label="Choices per voter">
                <NumberInput value={rules.votesPerVoter} min={1} max={20} disabled={noRules} onChange={(value) => edit('rules', { votesPerVoter: value })} />
              </Field>
              <div className="choice-list">
                {rule('allowNotA', 'Offer “None of the above”')}
                {rule('allowAbstain', 'Offer “Abstain”')}
                {rule('randomizeBallotOrder', 'Shuffle candidates for each voter')}
                {rule('showCandidateImages', 'Show candidate photos')}
                {rule('issueReceipts', 'Give each voter a receipt code')}
                {/* Changing a vote means finding it, and finding it means linking it to
                    its voter. The ballot store is built so that can't be done. */}
                <CheckField checked={false} disabled onChange={() => {}} label="Let voters change their vote" detail="Not possible on a secret ballot: no vote can be traced back to its voter." />
              </div>
            </div>
          </Sheet>
          <Sheet title="Checking who someone is">
            <div className="choice-list">
              {rule('requireOtp', 'Send one-time codes', 'Without this, anyone who knows an ID can vote as that person.')}
              {rule('requirePhone', 'Confirm by phone')}
              {rule('requireEmail', 'Confirm by email')}
            </div>
          </Sheet>
          <Sheet title="When voters can see the count">
            <RadioCards label="When voters can see the count" value={rules.resultsVisibility} options={VISIBILITY_OPTIONS} disabled={noRules} onChange={(value) => edit('rules', { resultsVisibility: value })} />
          </Sheet>
        </div>
      </div>
      {error && <Notice tone="stop">{error}</Notice>}
      {dirty && (
        <div className="save-bar" role="region" aria-label="Unsaved changes">
          <strong>Unsaved changes</strong>
          <Button onClick={() => { setDraft(null); setError(null) }}>Discard</Button>
          <Button type="submit" variant="primary" loading={busy}>{busy ? 'Saving…' : 'Save changes'}</Button>
        </div>
      )}
    </form>
  )
}
