/** What has happened to one election, newest first, grouped by day. */

import { useEffect, useState } from 'react'
import { electionApi } from '../../lib/api'
import { STATUS_LABELS } from '../../lib/lifecycle'
import type { AuditEvent, ElectionStatus } from '../../lib/types'
import { Badge, Empty, Loading, Notice, Sheet } from '../../ui/kit'
import { actionLabel, actorName } from '../control/audit'

const LIMIT = 200

export function AuditTrail({ electionId, timezone, refreshKey }: { electionId: string; timezone: string; refreshKey: number }) {
  const [events, setEvents] = useState<AuditEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void electionApi.audit(electionId, LIMIT).then((result) => {
      if (cancelled) return
      if (result.ok) setEvents([...result.value.events].sort((a, b) => b.created_at.localeCompare(a.created_at)))
      setError(result.ok ? null : result.error)
    })
    return () => {
      cancelled = true
    }
  }, [electionId, refreshKey])

  if (error && !events) return <Notice tone="stop">{error}</Notice>
  if (!events) return <Loading label="Loading history…" />

  const day = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const days = new Map<string, AuditEvent[]>()
  for (const event of events) {
    const key = day.format(new Date(event.created_at))
    days.set(key, [...(days.get(key) ?? []), event])
  }

  return (
    <Sheet
      title="History"
      description={`Every change and vote event, in ${timezone.replace(/_/g, ' ')} time.${events.length >= LIMIT ? ` Showing the latest ${LIMIT}. The audit log has the rest.` : ''}`}
    >
      {events.length === 0 && (
        <Empty title="Nothing recorded yet" compact>
          <p>Every change to this election will be listed here.</p>
        </Empty>
      )}
      {[...days].map(([label, entries]) => (
        <section key={label} className="history-day">
          <h3>{label}</h3>
          <ol className="history">
            {entries.map((event) => (
              <li key={event.id}>
                <time className="num" dateTime={event.created_at}>{time.format(new Date(event.created_at))}</time>
                <div className="history-text">
                  <strong>{actionLabel(event.action)}</strong>
                  <p>{event.summary}</p>
                </div>
                <div className="history-meta">
                  {event.from_status && event.to_status && (
                    <Badge>
                      {STATUS_LABELS[event.from_status as ElectionStatus] ?? event.from_status} to{' '}
                      {(STATUS_LABELS[event.to_status as ElectionStatus] ?? event.to_status).toLowerCase()}
                    </Badge>
                  )}
                  <span className="muted">{actorName(event)}</span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </Sheet>
  )
}
