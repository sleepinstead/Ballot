/**
 * Voter interface.
 *
 * A linear flow: pick an election, prove identity, mark the ballot, keep the
 * receipt. The picker lays every open election out as its own coloured paper.
 * Once one is chosen, that paper becomes the left half of the screen and stays
 * there, carrying the election's name, its closing time and the voter's place in
 * the process; only the right half changes.
 *
 * Every screen reflects the lifecycle state the server reports, and the ballot is
 * only rendered when the server says voting is open.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  forgetVoterSession,
  markVoterSession,
  voterApi,
  voterSessionElection,
  type VoterBallotResult,
  type VoterBeginResult,
} from '../lib/api'
import { describeVotableState, formatInZone, formatWindow } from '../lib/time'
import {
  ELECTION_TYPE_LABELS,
  SPECIAL_OPTION_IDS,
  type BallotOption,
  type ElectionStatus,
  type ElectionSummary,
} from '../lib/types'
import { Icon } from '../ui/Icon'
import {
  Button,
  CodeInput,
  Countdown,
  Dialog,
  DialogClose,
  Empty,
  Facts,
  Field,
  Mark,
  MarkBox,
  Notice,
  PaperChip,
  StatusBadge,
  TextButton,
  TextInput,
  WindowBar,
  paperFor,
  toast,
  useClock,
} from '../ui/kit'
import { ResultsPanel } from './ResultsPanel'

type Stage = 'preview' | 'identify' | 'codes' | 'ballot' | 'receipt' | 'results'

/**
 * The stages the progress indicator names, in order.
 *
 * One entry per stage a voter can be on once they have chosen an election. The
 * picker itself is not a step: a progress bar on the first screen only says how
 * far there is to go before anything has started.
 */
const STEPS = [
  { id: 'preview', label: 'Overview' },
  { id: 'identify', label: 'Your ID' },
  { id: 'codes', label: 'Code' },
  { id: 'ballot', label: 'Ballot' },
  { id: 'receipt', label: 'Receipt' },
] as const

function stepFor(stage: Stage): number {
  if (stage === 'preview') return 0
  if (stage === 'identify') return 1
  if (stage === 'codes') return 2
  if (stage === 'ballot') return 3
  // 'results' is not a stage of its own — it is a detour off the ballot, reached
  // from a stage already passed, so it keeps that stage's marker rather than
  // inventing one.
  // On the receipt every step is behind the voter, so every bar is filled.
  if (stage === 'receipt') return STEPS.length
  return 3
}

/**
 * How the picker groups elections: by what a voter can do with each one.
 */
type ElectionGroupId = 'open' | 'upcoming' | 'closed'
const ELECTION_GROUPS: { id: ElectionGroupId; title: string }[] = [
  { id: 'open', title: 'Open now' },
  { id: 'upcoming', title: 'Coming up' },
  { id: 'closed', title: 'Closed' },
]
function groupFor(status: ElectionStatus): ElectionGroupId {
  if (status === 'open') return 'open'
  if (status === 'closed' || status === 'certified' || status === 'archived') return 'closed'
  return 'upcoming'
}

/**
 * Copy to the clipboard, reporting whether it worked.
 *
 * The receipt code is the only record a voter keeps, so the copy affordance has
 * to acknowledge itself either way rather than silently doing nothing when the
 * browser refuses clipboard access.
 */
async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

function ballotPurpose(description: string, title: string, type: string) {
  const outOfScope = /\b(candidates?|voters? rank|choices?|options?|preferential ballot|single transferable|voting (?:opens|closed|will)|results?|tally|certif\w*|draft|published|paused|archived|standing order|never published|whether\b.*\bor\b)\b/i
  const summary = description
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !outOfScope.test(sentence))
    .join(' ')
    .trim()
  const purpose = summary || `This ballot is for the ${type.toLowerCase()} titled “${title}.”`
  return `${purpose} The ballot records the official outcome of this election.`
}

function shuffled<T>(items: T[], seed: number): T[] {
  const copy = [...items]
  // Deterministic per-session shuffle so a reload does not reorder the ballot.
  let state = seed || 1
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (state * 1103515245 + 12345) % 2147483648
    const j = state % (i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

type Receipt = { receipts: string[]; submittedAt: string; digest: string }

export function VoterFlow({
  elections,
  serverOffsetMs,
  onChanged,
  electionId: routedId = null,
  onElectionChange,
}: {
  elections: ElectionSummary[]
  serverOffsetMs: number
  onChanged: () => void
  /** The election in the address bar, when the page owns the route. */
  electionId?: string | null
  onElectionChange?: (id: string | null) => void
}) {
  const [localId, setLocalId] = useState<string | null>(null)
  const electionId = onElectionChange ? routedId : localId
  const choose = onElectionChange ?? setLocalId

  const election = useMemo(
    () => elections.find((item) => item.id === electionId && item.status !== 'archived') ?? null,
    [elections, electionId],
  )

  if (elections.length === 0) {
    return (
      <Empty title="No elections are open to voters yet">
        <p>When an election is published, it will appear here. Check back later or ask your election officer.</p>
      </Empty>
    )
  }

  if (!election) return <Picker elections={elections} serverOffsetMs={serverOffsetMs} onChoose={choose} />

  // Keyed by the election, so opening another one can never show the last one's
  // code, ballot or receipt.
  return (
    <VotingRoom
      key={election.id}
      election={election}
      serverOffsetMs={serverOffsetMs}
      onBack={() => choose(null)}
      onChanged={onChanged}
    />
  )
}

/* ------------------------------------------------------------- the picker --- */

function Picker({
  elections,
  serverOffsetMs,
  onChoose,
}: {
  elections: ElectionSummary[]
  serverOffsetMs: number
  onChoose: (id: string) => void
}) {
  const now = useClock(serverOffsetMs, 30_000)
  const listed = elections.filter((item) => item.status !== 'archived')
  const groups = ELECTION_GROUPS.map((group) => ({
    ...group,
    items: listed.filter((item) => groupFor(item.effective_status) === group.id),
  })).filter((group) => group.items.length > 0)

  return (
    <div className="picker">
      <header className="picker-head">
        <h1>Choose your election</h1>
        <p>
          Pick the election you were invited to vote in. You&rsquo;ll confirm who you are before you see the ballot.
        </p>
      </header>

      {groups.map((group) => (
        <section key={group.id} className={`picker-group picker-${group.id}`} aria-labelledby={`group-${group.id}`}>
          <h2 id={`group-${group.id}`}>
            {group.title}
            <span className="tab-count">{group.items.length}</span>
          </h2>
          <ul>
            {group.items.map((item) => {
              const state = describeVotableState({
                status: item.effective_status,
                startsAt: item.starts_at,
                endsAt: item.ends_at,
                serverOffsetMs,
              })
              const window_ = formatWindow(item.starts_at, item.ends_at, item.timezone)
              const next =
                state.nextChangeAt !== null ? (
                  <Countdown targetAt={state.nextChangeAt} serverOffsetMs={serverOffsetMs} prefix={`${state.nextChangeLabel ?? 'Changes in'} `} />
                ) : (
                  state.headline
                )
              if (group.id === 'closed') {
                return (
                  <li key={item.id}>
                    <button type="button" className="closed-row" onClick={() => onChoose(item.id)}>
                      <PaperChip electionId={item.id} size="lg" />
                      <span className="closed-row-title">{item.title}</span>
                      <span className="closed-row-when">{window_.label}</span>
                      <StatusBadge status={item.status} effective={item.effective_status} />
                      <span className="closed-row-go">
                        See results <Icon name="arrow-right" />
                      </span>
                    </button>
                  </li>
                )
              }
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`ballot-card ballot-card-${group.id}`}
                    data-paper={paperFor(item.id)}
                    onClick={() => onChoose(item.id)}
                  >
                    <span className="ballot-card-top">
                      <span>{ELECTION_TYPE_LABELS[item.election_type]}</span>
                      {item.effective_status !== 'open' && <StatusBadge status={item.status} effective={item.effective_status} />}
                    </span>
                    <span className="ballot-card-title">{item.title}</span>
                    {item.description && <span className="ballot-card-desc">{item.description}</span>}
                    <span className="ballot-card-when">
                      <span>{window_.label}</span>
                      <WindowBar startsAt={item.starts_at} endsAt={item.ends_at} now={now} />
                      <span>{next}</span>
                    </span>
                    <span className="ballot-card-stub">
                      {group.id === 'open' && state.canVote ? 'Vote' : 'View details'}
                      <Icon name="arrow-right" size={20} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/* -------------------------------------------------------- one election open --- */

function VotingRoom({
  election,
  serverOffsetMs,
  onBack,
  onChanged,
}: {
  election: ElectionSummary
  serverOffsetMs: number
  onBack: () => void
  onChanged: () => void
}) {
  // A closed election has nothing to vote on, so it opens straight onto its results.
  const [stage, setStage] = useState<Stage>(() =>
    groupFor(election.effective_status) === 'closed' ? 'results' : 'preview',
  )
  const [error, setError] = useState<string | null>(null)
  const [begin, setBegin] = useState<VoterBeginResult | null>(null)
  const [ballot, setBallot] = useState<VoterBallotResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [identifier, setIdentifier] = useState('')
  /** Codes are keyed by challenge id, so the form never handles a channel index. */
  const [codes, setCodes] = useState<Record<string, string>>({})
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const now = useClock(serverOffsetMs, 5000)

  /**
   * Try to pick up an existing verified session.
   *
   * A refusal is not a failure. The cookie is `HttpOnly`, so the page cannot know
   * whether it holds a session and has to ask; the ordinary answer on a first
   * visit is "no", and that must not be reported to a voter as an error. Only a
   * refusal that is *not* about the session is worth showing.
   */
  const loadBallot = useCallback(async (id: string) => {
    const result = await voterApi.ballot(id)
    if (!result.ok) {
      if (result.code !== 'unauthorized' && result.code !== 'not_found') setError(result.error)
      return
    }
    setBallot(result.value)
  }, [])

  /*
   * Resume an in-progress verification when the page is reloaded.
   *
   * Only the server's answer decides whether a ballot is shown. A verified voter
   * goes to 'ballot' whether or not they have voted: BallotStage reads `has_voted`
   * and says so. It must never be 'receipt', because a receipt exists only in the
   * response to a vote this page just sent and the server will not return it again,
   * so that stage would render nothing at all.
   */
  useEffect(() => {
    if (stage !== 'identify') return
    let cancelled = false
    void (async () => {
      const result = await voterApi.ballot(election.id)
      if (cancelled) return
      if (result.ok) {
        markVoterSession(true, election.id)
        setBallot(result.value)
        setStage('ballot')
      } else {
        forgetVoterSession()
      }
    })()
    return () => {
      cancelled = true
    }
  }, [election.id, stage])

  // Move focus to the new step's heading, so a keyboard or screen reader user is
  // not left on a button that no longer exists. Steps with a field focus the field.
  const taskRef = useRef<HTMLElement>(null)
  const firstStage = useRef(true)
  useEffect(() => {
    if (firstStage.current) {
      firstStage.current = false
      return
    }
    window.scrollTo(0, 0)
    const task = taskRef.current
    if (task && !task.contains(document.activeElement)) {
      task.querySelector<HTMLElement>('[data-step-title]')?.focus({ preventScroll: true })
    }
  }, [stage])

  const state = describeVotableState({
    status: election.effective_status,
    startsAt: election.starts_at,
    endsAt: election.ends_at,
    serverOffsetMs,
  })

  const submitIdentifier = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const result = await voterApi.begin(election.id, identifier.trim())
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setBegin(result.value)
    // A null identity is the deliberate "we are not telling you" response for an
    // identifier that is not on the roll. The form still asks for a code, so the
    // screen looks identical either way and reveals nothing.
    setCodes({})
    setStage(result.value.requires_code && result.value.challenges.length > 0 ? 'codes' : 'ballot')
  }

  const submitCodes = async (event: FormEvent) => {
    event.preventDefault()
    if (!begin) return
    setBusy(true)
    setError(null)
    const answers = begin.challenges
      .map((challenge) => ({ challenge_id: challenge.challenge_id, code: (codes[challenge.challenge_id] ?? '').trim() }))
      .filter((answer) => answer.code.length > 0)
    const result = await voterApi.verify(election.id, begin.voter?.voter_id ?? identifier.trim(), answers)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    // No token to store: the server has set an HttpOnly cookie.
    markVoterSession(true, election.id)
    await loadBallot(election.id)
    setStage('ballot')
  }

  /**
   * Ask for a fresh voting credential.
   *
   * The credential is deliberately short lived, so a voter who paused over a long
   * ballot can carry on without re-entering a code. The server still holds the
   * authenticated session, so this is not a way around verification.
   */
  const requestCredential = useCallback(async () => {
    setBusy(true)
    setError(null)
    const result = await voterApi.credential(election.id)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    await loadBallot(election.id)
  }, [election.id, loadBallot])

  const signOut = async () => {
    await voterApi.logout(election.id)
    forgetVoterSession()
    setBallot(null)
    setBegin(null)
    setReceipt(null)
    setError(null)
    setIdentifier('')
    onBack()
    onChanged()
  }

  const activeStep = stepFor(stage)
  const window_ = formatWindow(election.starts_at, election.ends_at, election.timezone)
  const idLabel = election.eligibility.identifierLabel || 'Voter ID'

  return (
    <div className="room" data-paper={paperFor(election.id)}>
      <aside className="room-paper" aria-label="Your election">
        <button type="button" className="room-back" onClick={onBack}>
          <Icon name="arrow-left" />
          All elections
        </button>
        <div className="room-title">
          <p>{ELECTION_TYPE_LABELS[election.election_type]}</p>
          <h1>{election.title}</h1>
        </div>
        <div className="room-when">
          <p className="room-when-next">
            {state.nextChangeAt !== null ? (
              <Countdown targetAt={state.nextChangeAt} serverOffsetMs={serverOffsetMs} prefix={`${state.nextChangeLabel ?? 'Changes in'} `} />
            ) : (
              state.headline
            )}
          </p>
          <WindowBar startsAt={election.starts_at} endsAt={election.ends_at} now={now} />
          <p>
            {window_.label}
            {window_.zone && ` (${window_.zone})`}
          </p>
        </div>
        {stage !== 'results' && (
          <nav className="room-steps" aria-label="Progress">
            <ol>
              {STEPS.map((step, index) => (
                <li
                  key={step.id}
                  className={index < activeStep ? 'is-marked' : undefined}
                  aria-current={index === activeStep ? 'step' : undefined}
                >
                  <span className="room-step-box" aria-hidden="true">
                    <Mark />
                  </span>
                  {step.label}
                  {index < activeStep && <span className="sr-only"> (done)</span>}
                </li>
              ))}
            </ol>
          </nav>
        )}
      </aside>

      <section className={`room-task room-task-${stage}`} key={stage} ref={taskRef}>
        {error && <Notice tone="stop">{error}</Notice>}

        {stage === 'preview' && (
          <div className="task">
            <StepTitle>Description</StepTitle>
            <p className="task-lead">
              {ballotPurpose(election.description, election.title, ELECTION_TYPE_LABELS[election.election_type])}
            </p>
            <Facts
              items={[
                { label: 'Voting is', value: <StatusBadge status={election.status} effective={election.effective_status} /> },
                {
                  label: 'You’ll need',
                  value: `Your ${idLabel}${election.rules.requireOtp ? ' and a one-time code' : ''}`,
                },
                {
                  label: 'Your ballot',
                  value: election.rules.votesPerVoter === 1 ? 'Mark one choice' : `Mark ${election.rules.votesPerVoter} choices`,
                },
                {
                  label: 'Changing your vote',
                  value: election.rules.allowVoteChange ? 'Possible while voting is open' : 'Not possible once submitted',
                },
              ]}
            />
            {!state.canVote && <Notice tone="soon">{state.detail}</Notice>}
            <Button variant="primary" size="lg" iconEnd="arrow-right" onClick={() => setStage('identify')}>
              Continue to verification
            </Button>
          </div>
        )}

        {stage === 'identify' && (
          <form className="task" onSubmit={submitIdentifier}>
            <StepTitle>Cast your ballot securely.</StepTitle>
            <p className="task-lead">
              Enter the {idLabel} issued to you for this election. Who you are and how you vote are stored separately,
              so the two can never be linked.
            </p>
            {!state.canVote && (
              <Notice tone="soon" title={state.headline} action={<TextButton onClick={() => setStage('results')}>View results</TextButton>}>
                You can&rsquo;t vote in this election right now.
              </Notice>
            )}
            <Field label={idLabel} hint={election.eligibility.notes || undefined}>
              <TextInput
                className="input-lg"
                value={identifier}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                autoFocus={state.canVote}
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder="e.g. STU-2026-0001"
                required
                disabled={!state.canVote}
              />
            </Field>
            <Button type="submit" variant="primary" size="lg" block loading={busy} disabled={!state.canVote}>
              {busy ? 'Checking…' : 'Verify and continue'}
            </Button>
            <p className="muted">Not sure what your {idLabel} is? Ask your election officer.</p>
          </form>
        )}

        {stage === 'codes' && begin && (
          <form className="task" onSubmit={submitCodes}>
            <StepTitle>Enter your code.</StepTitle>
            <p className="task-lead">
              {/*
               * One wording, always. The server does not say whether this identifier
               * is on the roll, so neither does the screen.
               */}
              We&rsquo;ve sent a one-time code to the contact details registered to you. Codes expire after a few
              minutes.
            </p>
            {begin.demo_codes && (
              <Notice tone="soon" title="This is a demo server, so your codes are shown here.">
                {begin.demo_codes.phone && (
                  <>
                    Text message <code>{begin.demo_codes.phone}</code>{' '}
                  </>
                )}
                {begin.demo_codes.email && (
                  <>
                    Email <code>{begin.demo_codes.email}</code>
                  </>
                )}
              </Notice>
            )}
            {begin.challenges.map((challenge, index) => {
              const label = challenge.channel === 'phone' ? 'Code sent by text message' : 'Code sent by email'
              return (
                <div className="field" key={challenge.challenge_id}>
                  <label className="field-label" htmlFor={`code-${challenge.channel}`}>
                    {label}
                  </label>
                  <CodeInput
                    id={`code-${challenge.channel}`}
                    label={label}
                    length={challenge.digits}
                    autoFocus={index === 0}
                    value={codes[challenge.challenge_id] ?? ''}
                    onChange={(value) => setCodes((current) => ({ ...current, [challenge.challenge_id]: value }))}
                  />
                  <p className="field-hint">
                    Valid for {Math.round(challenge.expires_in / 60)} minutes. A wrong code counts as one attempt.
                  </p>
                </div>
              )
            })}
            <Button type="submit" variant="primary" size="lg" block loading={busy}>
              {busy ? 'Verifying…' : 'Verify and open ballot'}
            </Button>
            <p>
              <TextButton onClick={() => setStage('identify')}>Use a different {idLabel}</TextButton>
            </p>
          </form>
        )}

        {stage === 'ballot' && !ballot && (
          <Message title="Your ballot could not be opened">
            <p>
              The server didn&rsquo;t return a ballot. You haven&rsquo;t used your vote: a vote only counts once you
              submit it.
            </p>
            <div className="task-actions">
              <Button
                variant="primary"
                icon="refresh"
                onClick={() => {
                  setError(null)
                  setStage('identify')
                }}
              >
                Try again
              </Button>
              <Button onClick={onBack}>All elections</Button>
            </div>
          </Message>
        )}

        {stage === 'ballot' && ballot && (
          <BallotStage
            ballot={ballot}
            busy={busy}
            setBusy={setBusy}
            onVoted={async (payload) => {
              setReceipt(payload)
              setError(null)
              setStage('receipt')
              await loadBallot(election.id)
              onChanged()
            }}
            onError={setError}
            onRequestCredential={requestCredential}
            onViewResults={() => setStage('results')}
          />
        )}

        {stage === 'receipt' && receipt && (
          <ReceiptStage
            receipt={receipt}
            election={election}
            onViewResults={() => setStage('results')}
            onFinish={() => void signOut()}
          />
        )}

        {stage === 'results' && (
          <div className="task task-wide">
            <StepTitle>Results</StepTitle>
            <ResultsPanel electionId={election.id} />
            {voterSessionElection() === election.id && (
              <p>
                <Button onClick={() => void signOut()}>Finish and sign out</Button>
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

function StepTitle({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 className="task-title" data-step-title tabIndex={-1} id={id}>
      {children}
    </h2>
  )
}

/** A message that stands in for a step. A marked box means the thing is done. */
function Message({ title, done, children }: { title: string; done?: boolean; children: ReactNode }) {
  return (
    <div className="task">
      {done && (
        <span className="done-box is-marked" aria-hidden="true">
          <Mark />
        </span>
      )}
      <StepTitle>{title}</StepTitle>
      <div className="task-lead task-stack">{children}</div>
    </div>
  )
}

/* -------------------------------------------------------------- the ballot --- */

function BallotStage({
  ballot,
  busy,
  setBusy,
  onVoted,
  onError,
  onRequestCredential,
  onViewResults,
}: {
  ballot: VoterBallotResult
  busy: boolean
  setBusy: (value: boolean) => void
  onVoted: (payload: Receipt) => void | Promise<void>
  onError: (text: string) => void
  onRequestCredential: () => void
  onViewResults: () => void
}) {
  const base = useId()
  const required = ballot.rules.votesPerVoter
  const [selected, setSelected] = useState<number[]>([])
  const [confirming, setConfirming] = useState(false)

  const options = useMemo(() => {
    if (!ballot.rules.randomizeBallotOrder) return ballot.options
    // Only the candidates move. "None of the above" has to stay below the names it refers to.
    const seed = ballot.election.id.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 7)
    return [
      ...shuffled(ballot.options.filter((option) => option.kind === 'candidate'), seed),
      ...ballot.options.filter((option) => option.kind !== 'candidate'),
    ]
  }, [ballot.options, ballot.rules.randomizeBallotOrder, ballot.election.id])

  const idFor = (option: BallotOption) =>
    option.kind === 'nota' ? SPECIAL_OPTION_IDS.nota : option.kind === 'abstain' ? SPECIAL_OPTION_IDS.abstain : Number(option.key.split('-')[1])

  // At the limit, a new mark replaces the oldest one, so changing your mind takes
  // one press rather than two.
  const toggle = (option: BallotOption) => {
    const id = idFor(option)
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id)
      if (current.length >= required) return [...current.slice(1), id]
      return [...current, id]
    })
  }

  const submit = async () => {
    setBusy(true)
    const result = await voterApi.vote(ballot.election.id, selected)
    setBusy(false)
    setConfirming(false)
    if (!result.ok) {
      onError(result.error)
      return
    }
    await onVoted({
      receipts: result.value.receipts,
      submittedAt: result.value.submitted_at,
      digest: result.value.integrity_digest,
    })
  }

  if (ballot.has_voted) {
    return (
      <Message title="You have already voted" done>
        <p>
          Your ballot for this election was recorded. Each voter can vote once, and because your ballot is not stored
          against your identity there&rsquo;s nothing to show you about what you chose. Your receipt is the record of
          it.
        </p>
        <div className="task-actions">
          <Button onClick={onViewResults}>View results</Button>
        </div>
      </Message>
    )
  }

  if (!ballot.can_vote) {
    return (
      <Message title="Your voting session timed out">
        <p>
          For security, the permission to vote only lasts a short time. Get a new one to continue. You don&rsquo;t need
          to verify your identity again.
        </p>
        <div className="task-actions">
          <Button variant="primary" size="lg" loading={busy} onClick={onRequestCredential}>
            {busy ? 'Requesting…' : 'Continue voting'}
          </Button>
        </div>
      </Message>
    )
  }

  const chosen = options.filter((option) => selected.includes(idFor(option)))
  const complete = selected.length === required

  return (
    <div className="ballot">
      <div className="ballot-head">
        <StepTitle id={`${base}-title`}>{required === 1 ? 'Mark one choice.' : `Mark ${required} choices.`}</StepTitle>
        <p>Select a name to mark its box. Select it again to clear it.</p>
      </div>

      <div className="ballot-options" role="group" aria-labelledby={`${base}-title`}>
        {options.map((option) => {
          const id = idFor(option)
          const isSelected = selected.includes(id)
          return (
            <label key={option.key} className={`ballot-option${isSelected ? ' is-selected' : ''}`} data-kind={option.kind}>
              <MarkBox
                className="mark-box-lg"
                checked={isSelected}
                onCheckedChange={() => toggle(option)}
                aria-labelledby={`${base}-${option.key}-name`}
                aria-describedby={option.organization || option.description ? `${base}-${option.key}-about` : undefined}
              />
              {ballot.rules.showCandidateImages && option.image_url && option.kind === 'candidate' && (
                <img src={option.image_url} alt="" />
              )}
              <span className="ballot-option-text">
                <span className="ballot-option-name" id={`${base}-${option.key}-name`}>
                  {option.name}
                </span>
                <span id={`${base}-${option.key}-about`}>
                  {option.organization && <span className="ballot-option-org">{option.organization}</span>}
                  {option.description && <span className="ballot-option-desc">{option.description}</span>}
                </span>
              </span>
              {option.symbol && <span className="ballot-option-symbol" aria-hidden="true">{option.symbol}</span>}
            </label>
          )
        })}
      </div>

      <div className="ballot-bar">
        <p className="ballot-bar-count" aria-live="polite">
          <strong>
            {selected.length} of {required} marked
          </strong>
          <span>{chosen.length > 0 ? chosen.map((option) => option.name).join(', ') : 'Nothing is recorded until you submit.'}</span>
        </p>
        <Button variant="primary" size="lg" disabled={!complete} onClick={() => setConfirming(true)}>
          Review and submit
        </Button>
      </div>

      {confirming && (
        <Dialog
          title="Check your ballot"
          description="You’re about to submit a vote for:"
          onClose={() => setConfirming(false)}
          footer={
            <>
              <DialogClose disabled={busy}>Go back</DialogClose>
              <Button variant="primary" loading={busy} onClick={() => void submit()}>
                {busy ? 'Recording…' : 'Submit vote'}
              </Button>
            </>
          }
        >
          <ul className="review-list" data-paper={paperFor(ballot.election.id)}>
            {chosen.map((option) => (
              <li key={option.key}>
                <span className="room-step-box is-marked" aria-hidden="true">
                  <Mark />
                </span>
                <span>
                  <strong>{option.name}</strong>
                  {option.organization && <span>{option.organization}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p>
            {ballot.rules.allowVoteChange
              ? 'You can change this vote later while voting is open.'
              : 'You can’t change your vote after you submit it.'}
          </p>
        </Dialog>
      )}
    </div>
  )
}

/* ------------------------------------------------------------- the receipt --- */

function ReceiptStage({
  receipt,
  election,
  onViewResults,
  onFinish,
}: {
  receipt: Receipt
  election: ElectionSummary
  onViewResults: () => void
  onFinish: () => void
}) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="task">
      <StepTitle>Your ballot is cast</StepTitle>
      <p className="task-lead">
        {receipt.receipts.length > 0
          ? 'Keep the receipt code. It proves a ballot was recorded for this election, and it can’t reveal how you voted.'
          : 'It was recorded for this election. This election doesn’t issue receipt codes.'}
      </p>

      {receipt.receipts.length > 0 && (
        <div className="receipt-slot">
          <div className="receipt" data-paper={paperFor(election.id)}>
            <p className="receipt-label">Receipt code</p>
            {receipt.receipts.map((code) => (
              <p className="receipt-code" key={code}>
                {code}
              </p>
            ))}
            <dl>
              <div>
                <dt>Election</dt>
                <dd>{election.title}</dd>
              </div>
              <div>
                <dt>Recorded</dt>
                <dd>{formatInZone(receipt.submittedAt, election.timezone)}</dd>
              </div>
              {receipt.digest && (
                <div>
                  <dt>Integrity digest</dt>
                  <dd className="num">{receipt.digest.slice(0, 24)}…</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}

      <div className="task-actions">
        {receipt.receipts.length > 0 && (
          <Button
            icon={copied ? 'check' : 'copy'}
            size="lg"
            onClick={() => {
              void copyText(receipt.receipts.join('\n')).then((ok) => {
                setCopied(ok)
                if (!ok) toast.error('The code could not be copied', 'Your browser blocked it. Write the code down instead.')
              })
            }}
          >
            {copied ? 'Copied' : 'Copy code'}
          </Button>
        )}
        <Button variant="primary" size="lg" onClick={onFinish}>
          Finish and sign out
        </Button>
      </div>
      <p>
        <TextButton onClick={onViewResults}>View results</TextButton>
      </p>
    </div>
  )
}
