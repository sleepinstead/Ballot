/**
 * The console's first screen.
 *
 * It answers three things in order: what is being voted on now, what needs
 * someone to act, and what comes next. Everything comes from one read, so the
 * figures always describe the same moment.
 */

import { useEffect, type ReactNode } from 'react'
import { controlApi } from '../../../lib/api'
import type { DashboardData, DashboardElectionRow } from '../../../lib/adminTypes'
import { formatInZoneShort } from '../../../lib/time'
import {
  Countdown, Empty, Figure, LinkButton, Notice, PageHead, PaperChip, Sheet, Slips, Stat, Stats, paperFor, useClock,
} from '../../../ui/kit'
import { Icon } from '../../../ui/Icon'
import type { AlertCounts } from '../../AdminApp'
import { adminHref } from '../../route'
import { actorName } from '../audit'
import { LoadState, formatAge, formatPercent, formatUptime, plural, useControlData } from '../shared'

const percent = (value: number) => formatPercent(value)

export function DashboardPanel({ canAccess, canCreate, serverOffsetMs, onAlertCounts }: {
  /** Whether the signed-in role may open a section, so no dead links are offered. */
  canAccess: (section: string) => boolean
  canCreate: boolean
  serverOffsetMs: number
  onAlertCounts: (counts: AlertCounts) => void
}) {
  const loaded = useControlData<DashboardData>(() => controlApi.dashboard())
  const { data } = loaded
  const now = useClock(serverOffsetMs, 30_000)

  const alerts = data ? data.security.unacknowledged_critical + data.security.unacknowledged_warning : 0
  useEffect(() => {
    if (data) onAlertCounts({ security: alerts })
  }, [data, alerts, onAlertCounts])

  if (!data) return <LoadState loaded={loaded} label="Loading…" />

  const current = data.elections.filter((row) => row.effective_status !== 'archived')
  const running = current.filter((row) => row.effective_status === 'open' || row.effective_status === 'paused')
  const eligible = current.reduce((sum, row) => sum + row.funnel.eligible, 0)
  const voted = current.reduce((sum, row) => sum + row.funnel.voted, 0)
  const attention = attentionItems(data)
  const hour = new Date(now).getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <>
      <PageHead
        title={`${greeting}, ${data.viewer.display_name.split(' ')[0]}`}
        actions={canCreate && <LinkButton variant="primary" icon="plus" href={adminHref('elections', 'new')}>New election</LinkButton>}
      />
      {loaded.error && <Notice tone="stop">{loaded.error}</Notice>}

      <div className="split split-wide">
        <Sheet tone="slab" title="Voting now" className="now">
          {running.length === 0 ? (
            <NothingOpen rows={current} now={now} />
          ) : (
            <ul className="now-list">
              {running.map((row) => (
                <li key={row.id}>
                  <a href={adminHref('elections', row.id)}>
                    <span className="now-name">
                      <PaperChip electionId={row.id} size="lg" />
                      <span>
                        <strong>{row.title}</strong>
                        <span>
                          {row.effective_status === 'paused' ? 'Paused. ' : ''}
                          <Countdown targetAt={Date.parse(row.ends_at)} serverOffsetMs={serverOffsetMs} prefix="Closes in " />
                        </span>
                      </span>
                    </span>
                    <span className="now-count">
                      <Figure value={row.funnel.voted} />
                      <span>of {plural(row.funnel.eligible, 'voter')}</span>
                    </span>
                    <Slips value={row.funnel.voted} max={Math.max(1, row.funnel.eligible)} final={false} tone="paper" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Sheet>

        <Sheet tone="buff" title="Needs attention" className="attention">
          {attention.length === 0 ? (
            <p>Nothing right now. There are no open alerts and the backup is recent.</p>
          ) : (
            <ul className="attention-list">
              {attention.map((item) => (
                <li key={item.title}>
                  {canAccess(item.section) ? (
                    <a href={adminHref(item.section)}>
                      <AttentionText {...item} />
                      <Icon name="chevron-right" />
                    </a>
                  ) : (
                    <AttentionText {...item} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      </div>

      <Stats>
        <Stat label="Elections" value={current.length} sub={`${data.totals.drafts} in draft`} />
        <Stat label="Registered voters" value={<Figure value={data.totals.registered_voters} />} />
        <Stat label="Votes cast" value={<Figure value={data.totals.ballots} />} />
        <Stat label="Turnout" value={<Figure value={eligible > 0 ? (voted / eligible) * 100 : 0} format={percent} />} sub="Across current elections" />
      </Stats>

      {current.length > 0 && <Calendar rows={current} now={now} />}

      {data.recent_activity.length > 0 && (
        <Sheet
          title="Recent activity"
          actions={canAccess('audit') && <LinkButton size="sm" href={adminHref('audit')}>Open audit log</LinkButton>}
        >
          <ol className="history">
            {data.recent_activity.slice(0, 8).map((event) => (
              <li key={event.id}>
                <time dateTime={event.created_at}>{formatAge(event.created_at, now)}</time>
                <div className="history-text"><p>{event.summary}</p></div>
                <span className="muted history-meta">{actorName(event)}</span>
              </li>
            ))}
          </ol>
        </Sheet>
      )}
    </>
  )
}

/** When nothing is open, say what opens next instead of showing an empty box. */
function NothingOpen({ rows, now }: { rows: DashboardElectionRow[]; now: number }): ReactNode {
  const next = rows
    .filter((row) => row.effective_status === 'scheduled' && Date.parse(row.starts_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0]
  const uncertified = rows.filter((row) => row.effective_status === 'closed').length
  return (
    <div className="now-none">
      <p className="now-none-title">No election is open.</p>
      {next && <p>Next is <a href={adminHref('elections', next.id)}>{next.title}</a>, opening {formatInZoneShort(next.starts_at, next.timezone)}.</p>}
      {uncertified > 0 && <p><a href={adminHref('results')}>{plural(uncertified, 'closed election')}</a> still {uncertified === 1 ? 'needs its result' : 'need results'} certified.</p>}
    </div>
  )
}

/* ------------------------------------------------------------- calendar --- */

const DAY = 86_400_000

/** Every voting window on one time line. A bar opens its election. */
function Calendar({ rows, now }: { rows: DashboardElectionRow[]; now: number }) {
  const starts = rows.map((row) => Date.parse(row.starts_at)).filter(Number.isFinite)
  const ends = rows.map((row) => Date.parse(row.ends_at)).filter(Number.isFinite)
  if (starts.length === 0 || ends.length === 0) return <Empty title="No dates set" compact />
  const from = Math.min(now, ...starts) - DAY / 2
  const to = Math.max(now, ...ends) + DAY / 2
  const at = (instant: number) => ((instant - from) / (to - from)) * 100

  // Whole-day ticks, thinned so that no more than eight are drawn.
  const step = Math.max(1, Math.ceil((to - from) / DAY / 8))
  const first = new Date(from)
  first.setHours(24, 0, 0, 0)
  const ticks: number[] = []
  for (let tick = first.getTime(); tick < to; tick += step * DAY) {
    // A date this close to the “Now” label would run into it.
    if (Math.abs(at(tick) - at(now)) > 5) ticks.push(tick)
  }
  const sorted = [...rows].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))

  return (
    <Sheet title="Voting windows">
      <div className="calendar">
        <div className="calendar-grid" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} style={{ left: `${at(tick)}%` }}>{new Date(tick).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
          ))}
          <span className="calendar-now" style={{ left: `${at(now)}%` }}>Now</span>
        </div>
        <ul>
          {sorted.map((row) => {
            const left = at(Date.parse(row.starts_at))
            const width = at(Date.parse(row.ends_at)) - left
            // A name that would run off the right-hand edge is set on the left of its bar.
            const flip = left + width > 64
            return (
              <li key={row.id}>
                <a href={adminHref('elections', row.id)} data-paper={paperFor(row.id)} data-status={row.effective_status} data-flip={flip || undefined}>
                  <span className="calendar-bar" style={{ left: `${left}%`, width: `${width}%` }} />
                  <span className="calendar-name" style={flip ? { right: `${100 - left}%` } : { left: `${left + width}%` }}>{row.title}</span>
                  <span className="sr-only">
                    , {formatInZoneShort(row.starts_at, row.timezone)} to {formatInZoneShort(row.ends_at, row.timezone)}
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      </div>
    </Sheet>
  )
}

/* ------------------------------------------------------------ attention --- */

type AttentionItem = { title: string; text: string; section: string }

function AttentionText({ title, text }: AttentionItem) {
  return (
    <span>
      <strong>{title}</strong>
      <span>{text}</span>
    </span>
  )
}

/** What needs a person, most urgent first. */
function attentionItems({ security, backup, health, approvals }: DashboardData): AttentionItem[] {
  const items: (AttentionItem | false)[] = [
    security.unacknowledged_critical > 0 && {
      title: plural(security.unacknowledged_critical, 'critical alert'),
      text: 'Nobody has acknowledged them yet.',
      section: 'security',
    },
    ...health.issues
      .filter((issue) => issue.severity === 'critical')
      .map((issue) => ({ title: 'Server problem', text: issue.message, section: 'settings' })),
    approvals.length > 0 && {
      title: `${plural(approvals.length, 'request')} waiting for approval`,
      text: 'A second admin has to approve or reject.',
      section: 'security',
    },
    security.locked_accounts > 0 && {
      title: plural(security.locked_accounts, 'locked account'),
      text: 'Too many wrong passwords.',
      section: 'security',
    },
    backup.stale && {
      title: backup.newest_age_seconds === null ? 'No backup yet' : 'Backup is out of date',
      text: backup.newest_age_seconds === null ? 'Nothing here could be recovered after a failure.' : `The newest is ${formatUptime(backup.newest_age_seconds)} old.`,
      section: 'backups',
    },
    security.admins_without_mfa > 0 && {
      title: `${plural(security.admins_without_mfa, 'admin')} without two-step sign-in`,
      text: 'A password alone lets someone in.',
      section: 'security',
    },
  ]
  return items.filter((item): item is AttentionItem => Boolean(item)).slice(0, 5)
}
