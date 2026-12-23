/**
 * One election, from draft to certified.
 *
 * The top is the election's own paper, with where it is in its life and the next
 * thing that can be done to it. Everything else is a tab, and the tab is in the
 * address. Actions the server won't allow yet are listed with the reason, so
 * nobody has to guess why a button is missing.
 */

import { useCallback, useEffect, useState } from 'react'
import { electionApi, type ElectionDetail } from '../../lib/api'
import { LIFECYCLE_ACTION_LABELS, STATUS_LABELS } from '../../lib/lifecycle'
import { roleHas, type AdminRole } from '../../lib/rbac'
import { formatInZone } from '../../lib/time'
import { ELECTION_TYPE_LABELS, type ElectionStatus, type ElectionSummary, type LifecycleAction } from '../../lib/types'
import { Icon } from '../../ui/Icon'
import {
  Button, Countdown, Facts, Loading, Mark, Menu, Notice, Sheet, StatusBadge, Tabs, WindowBar, paperFor, useClock, type TabItem,
} from '../../ui/kit'
import { adminHref, go } from '../route'
import { AuditTrail } from './AuditTrail'
import { BallotPreviewPanel } from './BallotPreviewPanel'
import { CandidatesPanel } from './CandidatesPanel'
import { Checklist, ElectionStats, VotesOverTime } from './ElectionStats'
import { ElectionResultsView } from './ResultsView'
import { RollPanel } from './RollPanel'
import { SetupPanel } from './SetupPanel'
import { ACTION_ICONS, mayRun, proofFor, useTransitions } from './transitions'

type Tab = 'overview' | 'setup' | 'candidates' | 'voters' | 'preview' | 'results' | 'history'

export function ElectionWorkspace({
  electionId,
  tab: requested,
  role,
  serverOffsetMs,
  onChanged,
}: {
  electionId: string
  tab: string | null
  role: AdminRole
  serverOffsetMs: number
  onChanged: () => void
}) {
  const [detail, setDetail] = useState<ElectionDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const seesVoters = roleHas(role, 'voter.view')

  // Two reads, because the voter list is private and the election is not. A role
  // that can't see voters still gets the rest of the workspace.
  useEffect(() => {
    let cancelled = false
    void Promise.all([electionApi.get(electionId), seesVoters ? electionApi.roll(electionId) : null]).then(([election, roll]) => {
      if (cancelled) return
      const failed = !election.ok ? election.error : roll && !roll.ok ? roll.error : null
      setError(failed)
      if (election.ok) setDetail({ ...election.value, roll: roll?.ok ? roll.value.roll : [] })
    })
    return () => {
      cancelled = true
    }
  }, [electionId, seesVoters, refreshKey])

  const refresh = useCallback(() => {
    setRefreshKey((value) => value + 1)
    onChanged()
  }, [onChanged])
  const { request, busy, error: moveError } = useTransitions(refresh)

  // The state depends on the clock, so keep reading while it can still move.
  const live = ['open', 'scheduled', 'paused'].includes(detail?.election.effective_status ?? '')
  useEffect(() => {
    if (!live) return
    const interval = setInterval(() => setRefreshKey((value) => value + 1), 15_000)
    return () => clearInterval(interval)
  }, [live])

  if (!detail) {
    return error ? (
      <Notice tone="stop" action={<Button size="sm" onClick={() => setRefreshKey((value) => value + 1)}>Try again</Button>}>{error}</Notice>
    ) : (
      <Loading label="Opening the election…" />
    )
  }

  const { election, candidates, preview, roll } = detail
  const tabs: TabItem<Tab>[] = [
    { value: 'overview', label: 'Overview' },
    { value: 'setup', label: 'Setup' },
    { value: 'candidates', label: 'Candidates', count: candidates.length },
    ...(seesVoters ? [{ value: 'voters' as const, label: 'Voters', count: roll.length }] : []),
    { value: 'preview', label: 'Ballot preview' },
    ...(roleHas(role, 'results.view') ? [{ value: 'results' as const, label: 'Results' }] : []),
    ...(roleHas(role, 'audit.read') ? [{ value: 'history' as const, label: 'History' }] : []),
  ]
  const tab = tabs.find((item) => item.value === requested)?.value ?? 'overview'
  const openTab = (next: string) => go('elections', election.id, next === 'overview' ? null : next)

  return (
    <div className="workspace">
      <WorkspaceHead election={election} role={role} serverOffsetMs={serverOffsetMs} busy={busy} onAction={(action) => void request(election, action)} />
      {(error || moveError) && <Notice tone="stop">{moveError || error}</Notice>}
      <Tabs label="Parts of this election" value={tab} onChange={openTab} items={tabs}>
        {tab === 'overview' && (
          <div className="stack">
            <ElectionStats election={election} />
            <div className={`split${election.status === 'draft' ? ' split-wide' : ''}`}>
              <div className="stack">
                {roleHas(role, 'audit.read') && <VotesOverTime election={election} serverOffsetMs={serverOffsetMs} />}
                <Sheet title="Dates" description={election.description || undefined}>
                  <Facts
                    items={[
                      { label: 'Voting opens', value: formatInZone(election.starts_at, election.timezone) },
                      { label: 'Voting closes', value: formatInZone(election.ends_at, election.timezone) },
                      { label: 'Created', value: formatInZone(election.created_at, election.timezone) },
                      { label: 'Published', value: election.published_at ? formatInZone(election.published_at, election.timezone) : 'Not yet' },
                      Boolean(election.closed_at) && { label: 'Closed', value: formatInZone(election.closed_at!, election.timezone) },
                      Boolean(election.certified_at) && { label: 'Certified', value: formatInZone(election.certified_at!, election.timezone) },
                      { label: 'Election ID', value: election.id },
                    ]}
                  />
                </Sheet>
              </div>
              {election.status === 'draft' && <Checklist election={election} preview={preview} onOpen={openTab} />}
            </div>
          </div>
        )}
        {tab === 'setup' && <SetupPanel role={role} election={election} onChanged={refresh} />}
        {tab === 'candidates' && (
          <CandidatesPanel election={election} candidates={candidates} canManage={roleHas(role, 'candidate.manage')} onChanged={refresh} />
        )}
        {tab === 'voters' && <RollPanel role={role} election={election} roll={roll} onChanged={refresh} />}
        {tab === 'preview' && <BallotPreviewPanel electionId={election.id} refreshKey={refreshKey} />}
        {tab === 'results' && <ElectionResultsView election={election} />}
        {tab === 'history' && <AuditTrail electionId={election.id} timezone={election.timezone} refreshKey={refreshKey} />}
      </Tabs>
    </div>
  )
}

const STAGES: ElectionStatus[] = ['draft', 'scheduled', 'open', 'closed', 'certified']
/** The move that carries an election forward, which gets the main button. */
const FORWARD: LifecycleAction[] = ['resume', 'open', 'publish', 'certify']

function WorkspaceHead({
  election,
  role,
  serverOffsetMs,
  busy,
  onAction,
}: {
  election: ElectionSummary
  role: AdminRole
  serverOffsetMs: number
  busy: boolean
  onAction: (action: LifecycleAction) => void
}) {
  const now = useClock(serverOffsetMs, 30_000)
  const state = election.effective_status
  const nextAt = state === 'open' || state === 'paused' ? Date.parse(election.ends_at) : state === 'scheduled' ? Date.parse(election.starts_at) : null
  const offered = election.actions.filter((entry) => mayRun(role, entry.action))
  const forward = offered.find((entry) => entry.available && FORWARD.includes(entry.action))
  const direct = offered.filter((entry) => entry.available && entry !== forward && ['pause', 'close'].includes(entry.action))
  const rest = offered.filter((entry) => entry !== forward && !direct.includes(entry))
  const reached = state === 'archived' ? (election.certified_at ? 5 : 0) : STAGES.indexOf(state === 'paused' ? 'open' : state)

  return (
    <header className="ws-head" data-paper={paperFor(election.id)}>
      <div className="ws-top">
        <a className="back-link" href={adminHref('elections')}>
          <Icon name="arrow-left" />
          All elections
        </a>
        <StatusBadge status={election.status} effective={state} />
      </div>
      <div className="ws-title">
        <div>
          <h1>{election.title}</h1>
          <p>{ELECTION_TYPE_LABELS[election.election_type]}</p>
        </div>
        {offered.length > 0 && (
          <div className="ws-actions">
            {direct.map((entry) => (
              <Button key={entry.action} icon={ACTION_ICONS[entry.action]} disabled={busy} onClick={() => onAction(entry.action)}>
                {LIFECYCLE_ACTION_LABELS[entry.action]}
              </Button>
            ))}
            {forward && (
              <Button variant="primary" icon={ACTION_ICONS[forward.action]} loading={busy} onClick={() => onAction(forward.action)}>
                {LIFECYCLE_ACTION_LABELS[forward.action]}
              </Button>
            )}
            {rest.length > 0 && (
              <Menu
                trigger={<Button iconEnd="chevron-down">More</Button>}
                items={[...rest]
                  .sort((a, b) => Number(b.available) - Number(a.available))
                  .map((entry) => ({
                    label: LIFECYCLE_ACTION_LABELS[entry.action],
                    detail: entry.available ? (proofFor(entry.action) ?? undefined) : readable(entry.reason, election),
                    icon: ACTION_ICONS[entry.action],
                    disabled: !entry.available || busy,
                    onSelect: () => onAction(entry.action),
                  }))}
              />
            )}
          </div>
        )}
      </div>
      <div className="ws-foot">
        <ol className="stages" aria-label="Progress">
          {STAGES.map((stage, index) => (
            <li key={stage} className={index < reached || (stage === 'certified' && reached >= 4) ? 'is-marked' : undefined} aria-current={index === reached ? 'step' : undefined}>
              <span className="room-step-box" aria-hidden="true"><Mark /></span>
              {stage === 'open' && state === 'paused' ? STATUS_LABELS.paused : STATUS_LABELS[stage]}
            </li>
          ))}
        </ol>
        <div className="ws-when">
          {nextAt !== null && (
            <strong>
              <Countdown targetAt={nextAt} serverOffsetMs={serverOffsetMs} prefix={state === 'scheduled' ? 'Opens in ' : 'Closes in '} />
            </strong>
          )}
          <WindowBar startsAt={election.starts_at} endsAt={election.ends_at} now={now} />
        </div>
      </div>
    </header>
  )
}

/** The server gives times in UTC. Show them in the election's own zone. */
function readable(reason: string, election: ElectionSummary): string {
  return reason.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/, (instant) => formatInZone(instant, election.timezone))
}
