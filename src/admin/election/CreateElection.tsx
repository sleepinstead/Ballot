/**
 * Creating an election.
 *
 * The form is on the left and the voter's paper is on the right, filling in as
 * you type, so the person writing the ballot sees it the way it will be read. A
 * new election is always a draft. Candidates and voters are added afterwards.
 */

import { useState } from 'react'
import { electionApi } from '../../lib/api'
import { formatInZone, isValidTimeZone, localTimeZone, utcToWallTime, wallTimeToUtc } from '../../lib/time'
import { ELECTION_TYPE_LABELS, type ElectionSummary, type ElectionType, type ResultsVisibility } from '../../lib/types'
import { defaultEligibility, defaultRules } from '../../lib/validate'
import {
  Button, CheckField, Field, FieldRow, Notice, NumberInput, PageHead, RadioCards, SearchSelect, Select, Sheet, TextArea, TextInput, toast,
} from '../../ui/kit'
import { VISIBILITY_OPTIONS } from '../control/shared'
import { ScheduleFields, TYPE_OPTIONS, zoneOptions } from './schedule'

const DAY = 86_400_000

/** The next whole hour, `days` from now, as the wall clock in a zone shows it. */
function hourFromNow(days: number, timeZone: string): string {
  const at = new Date(Date.now() + days * DAY)
  at.setMinutes(0, 0, 0)
  return utcToWallTime(at.toISOString(), timeZone)
}

export function CreateElection({ onCreated, onCancel }: { onCreated: (election: ElectionSummary) => void; onCancel: () => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [electionType, setElectionType] = useState<ElectionType>('university')
  const [timezone, setTimezone] = useState(() => localTimeZone())
  const [startsAt, setStartsAt] = useState(() => hourFromNow(1, localTimeZone()))
  const [endsAt, setEndsAt] = useState(() => hourFromNow(2, localTimeZone()))
  const [votesPerVoter, setVotesPerVoter] = useState(1)
  const [allowNotA, setAllowNotA] = useState(true)
  const [requireOtp, setRequireOtp] = useState(true)
  const [resultsVisibility, setResultsVisibility] = useState<ResultsVisibility>(defaultRules().resultsVisibility)
  const [identifierLabel, setIdentifierLabel] = useState(defaultEligibility().identifierLabel)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const startInstant = wallTimeToUtc(startsAt, timezone)
  const endInstant = wallTimeToUtc(endsAt, timezone)
  const ordered = Boolean(startInstant && endInstant && Date.parse(endInstant) > Date.parse(startInstant))

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!startInstant || !endInstant || !ordered || !isValidTimeZone(timezone)) return
    setError(null)
    setBusy(true)
    const result = await electionApi.create({
      title,
      description,
      election_type: electionType,
      timezone,
      starts_at: startInstant,
      ends_at: endInstant,
      rules: { ...defaultRules(), votesPerVoter, allowNotA, requireOtp, resultsVisibility },
      eligibility: { ...defaultEligibility(), identifierLabel },
    })
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    toast.success('Draft created', 'Next, add candidates and voters.')
    onCreated(result.value.election)
  }

  return (
    <form className="create" onSubmit={submit}>
      <PageHead title="New election" description="This creates a private draft. Voters see nothing until you publish it." />

      <div className="split split-form">
        <div className="stack">
          <Sheet title="What people are voting on">
            <div className="form">
              <Field label="Title" hint="Printed at the top of the ballot.">
                <TextInput value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={160} autoFocus />
              </Field>
              <Field label="Description" hint="What the vote is about and who it is for. Needed before you publish.">
                <TextArea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} />
              </Field>
              <Field label="Type">
                <Select value={electionType} options={TYPE_OPTIONS} onChange={setElectionType} />
              </Field>
            </div>
          </Sheet>

          <Sheet title="When voting is open">
            <div className="form">
              <Field label="Time zone" hint="Times below are in this zone. Each voter sees the same moment.">
                <SearchSelect value={timezone} options={zoneOptions(timezone)} onChange={setTimezone} placeholder="Search time zones" />
              </Field>
              <ScheduleFields
                startsAt={startsAt}
                endsAt={endsAt}
                startInstant={startInstant}
                endInstant={endInstant}
                timezone={timezone}
                onEnd={setEndsAt}
                onStart={(next) => {
                  setStartsAt(next)
                  const instant = wallTimeToUtc(next, timezone)
                  if (instant) setEndsAt(utcToWallTime(new Date(Date.parse(instant) + DAY).toISOString(), timezone))
                }}
              />
            </div>
          </Sheet>

          <Sheet title="How it works" description="You can change all of this until voting opens.">
            <div className="form">
              <FieldRow>
                <Field label="Choices per voter">
                  <NumberInput value={votesPerVoter} min={1} max={20} onChange={setVotesPerVoter} />
                </Field>
                <Field label="Voters identify with" hint="For example Student ID or Roll number.">
                  <TextInput value={identifierLabel} onChange={(event) => setIdentifierLabel(event.target.value)} maxLength={60} />
                </Field>
              </FieldRow>
              <div className="field">
                <span className="field-label">When voters can see the count</span>
                <RadioCards label="When voters can see the count" value={resultsVisibility} options={VISIBILITY_OPTIONS} onChange={setResultsVisibility} />
              </div>
              <div className="choice-list">
                <CheckField checked={allowNotA} onChange={setAllowNotA} label="Offer “None of the above”" />
                <CheckField
                  checked={requireOtp}
                  onChange={setRequireOtp}
                  label="Send a one-time code to confirm each voter"
                  detail="Without this, anyone who knows an ID can vote as that person."
                />
              </div>
            </div>
          </Sheet>

          {error && <Notice tone="stop">{error}</Notice>}
          <div className="form-actions">
            <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!ordered}>
              {busy ? 'Creating…' : 'Create draft'}
            </Button>
            <Button size="lg" variant="quiet" onClick={onCancel}>Cancel</Button>
          </div>
        </div>

        <aside className="proof proof-sticky" aria-label="Ballot preview">
          <div className="proof-sheet" data-paper="buff">
            <header className="proof-head">
              <p>{ELECTION_TYPE_LABELS[electionType]}</p>
              <h2 data-empty={!title || undefined}>{title || 'Your title here'}</h2>
              {description && <p>{description}</p>}
              <p>{votesPerVoter === 1 ? 'Mark one box.' : `Mark up to ${votesPerVoter} boxes.`}</p>
            </header>
            <ul className="ballot-options">
              {['First candidate', 'Second candidate'].map((name) => (
                <li key={name} className="ballot-option proof-option" data-kind="candidate">
                  <span className="mark-box mark-box-lg" aria-hidden="true" />
                  <span className="ballot-option-name muted">{name}</span>
                </li>
              ))}
              {allowNotA && (
                <li className="ballot-option proof-option" data-kind="nota">
                  <span className="mark-box mark-box-lg" aria-hidden="true" />
                  <span className="ballot-option-name">None of the above</span>
                </li>
              )}
            </ul>
            <p className="proof-foot">
              {ordered && startInstant && endInstant
                ? `Opens ${formatInZone(startInstant, timezone)}. Closes ${formatInZone(endInstant, timezone)}.`
                : 'Set the opening and closing times.'}
            </p>
          </div>
        </aside>
      </div>
    </form>
  )
}
