/**
 * How an election is going: its figures, votes over time, and what is left to do
 * before it can open.
 *
 * The chart is rebuilt from the audit log. Each `vote_cast` entry is one ballot
 * with a time, so the line can't disagree with the log beside it. The read is
 * capped at the server's page limit, and the chart says so when that cuts it off.
 */

import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { controlApi, type AuditQueryResult } from '../../lib/api'
import type { BallotPreview, ElectionSummary } from '../../lib/types'
import { Empty, Figure, Mark, Notice, Share, Sheet, Stat, Stats } from '../../ui/kit'
import { plural, turnoutOf } from '../control/shared'

/** One page of the audit log, which is the server's maximum. */
const AUDIT_PAGE = 1000

const percent = (value: number) => `${value.toFixed(1)}%`

export function ElectionStats({ election }: { election: ElectionSummary }) {
  const turnout = turnoutOf(election)
  return (
    <Stats>
      <Stat label="People who voted" value={<Figure value={election.participant_count} />} sub={`of ${plural(election.eligible_count, 'eligible voter')}`} />
      <Stat
        label="Turnout"
        value={<Figure value={turnout} format={percent} />}
        sub={<Share value={turnout} label="Turnout" />}
      />
      <Stat label="Ballots in the box" value={<Figure value={election.ballot_count} />} />
      <Stat label="On the ballot" value={election.approved_candidate_count} sub={election.candidate_count > election.approved_candidate_count ? `${election.candidate_count - election.approved_candidate_count} not approved` : 'All approved'} />
    </Stats>
  )
}

/* ----------------------------------------------------------------- chart --- */

/**
 * Cumulative ballots over the voting window.
 *
 * The x-axis is bucketed to whole hours between the opening and closing instants
 * so the curve is a rate read, not a list of individual timestamps. Hours with
 * no ballots still appear, because the gaps are the interesting part.
 */
export function VotesOverTime({ election, serverOffsetMs }: { election: ElectionSummary; serverOffsetMs: number }) {
  const [events, setEvents] = useState<AuditQueryResult | null>(null)

  const cast = election.ballot_count
  useEffect(() => {
    let cancelled = false
    void controlApi
      .audit({ electionId: election.id, action: 'vote_cast', limit: AUDIT_PAGE })
      .then((result) => {
        if (!cancelled && result.ok) setEvents(result.value)
      })
    return () => {
      cancelled = true
    }
  }, [election.id, cast])

  const series = useMemo(() => {
    const from = Date.parse(election.starts_at)
    const to = Math.min(Date.parse(election.closed_at ?? election.ends_at), Date.now() + serverOffsetMs)
    const span = to - from
    if (!Number.isFinite(span) || span <= 0) return { points: [], ticks: [], truncated: false }

    // Keep the axis to a readable number of columns whatever the window is.
    const bucketHours = Math.max(1, Math.ceil(span / 3_600_000 / 48))
    const bucketMs = bucketHours * 3_600_000
    const buckets = Math.max(1, Math.ceil(span / bucketMs))
    const counts = new Array<number>(buckets).fill(0)

    const stamps = (events?.rows ?? [])
      .map((row) => Date.parse(row.created_at))
      .filter((value) => Number.isFinite(value))
      .sort((a, b) => a - b)

    for (const at of stamps) {
      const index = Math.floor((at - from) / bucketMs)
      if (index >= 0 && index < buckets) counts[index] += 1
    }

    const points: { at: string; votes: number }[] = []
    const ticks: string[] = []
    let running = 0
    let lastLabel = ''
    for (let index = 0; index < buckets; index += 1) {
      running += counts[index]
      const at = new Date(from + index * bucketMs)
      const label = dayOf(at.toISOString())
      // One tick per day, so a short window doesn't repeat the same date.
      if (label !== lastLabel) ticks.push(at.toISOString())
      lastLabel = label
      points.push({ at: at.toISOString(), votes: running })
    }
    return { points, ticks, truncated: (events?.total ?? 0) > (events?.rows.length ?? 0) }
  }, [events, election.starts_at, election.ends_at, serverOffsetMs])

  return (
    <Sheet title="Votes over time" description="Total ballots cast since voting opened.">
      {(events?.rows.length ?? 0) === 0 ? (
        <Empty title={!events ? 'Loading votes…' : cast > 0 ? 'No times to draw' : 'No votes yet'} compact>
          {events && cast > 0 && <p>The audit log has no entry for when these ballots were cast.</p>}
        </Empty>
      ) : (
        <>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series.points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="at" ticks={series.ticks} tickFormatter={dayOf} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--muted)' }} minTickGap={24} />
                <YAxis orientation="right" allowDecimals={false} tickLine={false} axisLine={false} width={44} tick={{ fontSize: 12, fill: 'var(--muted)' }} tickFormatter={(value: number) => value.toLocaleString('en-US')} />
                <Tooltip
                  cursor={{ stroke: 'var(--field-line)' }}
                  contentStyle={{ border: 0, borderRadius: 5, background: 'var(--slab)', color: 'var(--slab-ink)', fontSize: 13, padding: '8px 12px' }}
                  itemStyle={{ color: 'var(--slab-ink)' }}
                  labelStyle={{ color: 'var(--slab-muted)' }}
                  labelFormatter={(value) => new Date(String(value)).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  formatter={(value) => [Number(value).toLocaleString('en-US'), 'Ballots']}
                />
                <Area type="stepAfter" dataKey="votes" stroke="var(--mark)" strokeWidth={2.5} fill="var(--mark)" fillOpacity={0.1} dot={false} isAnimationActive={false} activeDot={{ r: 4, strokeWidth: 0, fill: 'var(--mark)' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {series.truncated && <p className="field-hint">Only the latest {AUDIT_PAGE.toLocaleString('en-US')} votes are drawn. The audit log has all of them.</p>}
        </>
      )}
    </Sheet>
  )
}

const dayOf = (instant: string) => new Date(instant).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** What has to be true before this election can run. Each line links to where it is fixed. */
export function Checklist({ election, preview, onOpen }: { election: ElectionSummary; preview: BallotPreview; onOpen: (tab: string) => void }) {
  const items = [
    { label: 'Two or more approved candidates', done: election.approved_candidate_count >= 2, tab: 'candidates' },
    { label: 'Voters on the list', done: election.eligible_count > 0 || election.eligibility.mode !== 'roll', tab: 'voters' },
    { label: 'A description for voters', done: election.description.trim().length > 0, tab: 'setup' },
  ]
  return (
    <Sheet title="Before you publish">
      <ul className="checklist">
        {items.map((item) => (
          <li key={item.label} className={item.done ? 'is-marked' : undefined}>
            <span className="room-step-box" aria-hidden="true"><Mark /></span>
            {item.done ? <span>{item.label}</span> : <button type="button" className="text-btn" onClick={() => onOpen(item.tab)}>{item.label}</button>}
            <span className="sr-only">{item.done ? ' (done)' : ' (to do)'}</span>
          </li>
        ))}
      </ul>
      {preview.blockers.length > 0 && (
        <Notice tone="soon" title="Can’t be published yet">
          <ul className="bullets">{preview.blockers.map((item) => <li key={item}>{item}</li>)}</ul>
        </Notice>
      )}
    </Sheet>
  )
}
