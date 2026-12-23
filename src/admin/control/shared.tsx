/**
 * Shared pieces of the control centre.
 *
 * Small formatting helpers, the words used for candidate states and results
 * rules, and a data-loading hook that gives every panel the same loading, error
 * and refresh behaviour.
 */

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Permission } from '../../lib/rbac'
import { roleHas, type AdminRole } from '../../lib/rbac'
import type { CandidateStatus, ElectionStatus, ElectionSummary, ResultsVisibility } from '../../lib/types'
import { Badge, Button, Loading, Notice, Tip, type Option, type Tone } from '../../ui/kit'

/* ------------------------------------------------------------ formatting --- */

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`
}

export function formatPercent(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '–'
  return `${value.toFixed(digits)}%`
}

/** Compact age, e.g. `4m ago`, `2h ago`, `3d ago`. */
export function formatAge(instant: string | null, now = Date.now()): string {
  if (!instant) return '–'
  const at = Date.parse(instant)
  if (!Number.isFinite(at)) return '–'
  const seconds = Math.round((now - at) / 1000)
  if (seconds < 0) return 'in the future'
  if (seconds < 45) return `${seconds}s ago`
  if (seconds < 5400) return `${Math.round(seconds / 60)}m ago`
  if (seconds < 172_800) return `${Math.round(seconds / 3600)}h ago`
  return `${Math.round(seconds / 86_400)}d ago`
}

const LOCAL_INSTANT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

/** Local wall-clock rendering, for operators reading a log on their own machine. */
export function formatInstant(instant: string | null): string {
  if (!instant) return '–'
  const at = Date.parse(instant)
  return Number.isFinite(at) ? LOCAL_INSTANT.format(at) : instant
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '–'
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor((seconds % 86_400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m ${seconds % 60}s`
}

/** `12 chars` / `1.2 KB`, used to keep long identifiers from breaking a table. */
export function truncate(value: string, length = 12): string {
  if (!value) return '–'
  return value.length <= length ? value : `${value.slice(0, length)}…`
}

/** People who voted, as a share of those who could. */
export function turnoutOf(election: Pick<ElectionSummary, 'participant_count' | 'eligible_count'>): number {
  return election.eligible_count > 0 ? (election.participant_count / election.eligible_count) * 100 : 0
}

const URGENCY: ElectionStatus[] = ['open', 'paused', 'closed', 'scheduled', 'draft', 'certified', 'archived']

/** Elections someone may need to act on first, then by opening date. */
export function byUrgency(a: ElectionSummary, b: ElectionSummary): number {
  return URGENCY.indexOf(a.effective_status) - URGENCY.indexOf(b.effective_status) || a.starts_at.localeCompare(b.starts_at)
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`

/* ----------------------------------------------------------------- words --- */

/** When a tally may be seen. One wording, wherever the rule is shown or set. */
export const VISIBILITY_OPTIONS: readonly Option<ResultsVisibility>[] = [
  { value: 'live', label: 'While voting is open', detail: 'Everyone sees the running count.' },
  { value: 'after_close', label: 'After voting closes', detail: 'The count appears once voting ends.' },
  { value: 'after_certify', label: 'After certification', detail: 'The count appears once it is official.' },
  { value: 'never', label: 'Admins only', detail: 'Voters never see the count.' },
]
export const VISIBILITY_LABELS = Object.fromEntries(
  VISIBILITY_OPTIONS.map((option) => [option.value, option.label]),
) as Record<ResultsVisibility, string>

export const CANDIDATE_STATUS_LABELS: Record<CandidateStatus, string> = {
  draft: 'Draft',
  approved: 'Approved',
  withdrawn: 'Withdrawn',
  disqualified: 'Disqualified',
}
const CANDIDATE_HINTS: Record<CandidateStatus, string> = {
  draft: 'Not on the ballot until approved.',
  approved: 'On the ballot and able to receive votes.',
  withdrawn: 'Withdrew. Votes already cast are not counted.',
  disqualified: 'Removed from the count. The reason is in the audit log.',
}
const CANDIDATE_TONE: Record<CandidateStatus, Tone> = {
  draft: 'neutral',
  approved: 'open',
  withdrawn: 'hold',
  disqualified: 'stop',
}

export function CandidateBadge({ status }: { status: CandidateStatus }) {
  return (
    <Tip label={CANDIDATE_HINTS[status]}>
      <span>
        <Badge tone={CANDIDATE_TONE[status]}>{CANDIDATE_STATUS_LABELS[status]}</Badge>
      </span>
    </Tip>
  )
}

/**
 * Renders children only when the signed-in role holds the permission.
 *
 * Purely cosmetic: it keeps the interface honest about what the account can do.
 * The server independently refuses anything unauthorised, so removing this would
 * not open a hole.
 */
export function Can({ role, permission, children, fallback = null }: {
  role: AdminRole
  permission: Permission
  children: ReactNode
  fallback?: ReactNode
}) {
  return <>{roleHas(role, permission) ? children : fallback}</>
}

export function Denied({ what }: { what: string }) {
  return (
    <Notice tone="soon" title={`Your role can’t open ${what}`}>
      Ask a Super Admin if you need access. The server checks this on every request.
    </Notice>
  )
}

/** The first load of a panel, and the failure of one, drawn the same way everywhere. */
export function LoadState({ loaded, label }: { loaded: Loaded<unknown>; label: string }) {
  if (loaded.error) {
    return (
      <Notice tone="stop" action={<Button size="sm" onClick={loaded.reload}>Try again</Button>}>
        {loaded.error}
      </Notice>
    )
  }
  return loaded.data ? null : <Loading label={label} />
}

/* ------------------------------------------------------------ data loading --- */

export type Loaded<T> = {
  data: T | null
  error: string | null
  loading: boolean
  reload: () => void
}

/**
 * Load an authorised read, with the loading and error states every panel needs.
 *
 * `reload` is returned rather than a bare refetch so a mutation can refresh the
 * view it changed without the panel remounting.
 */
export function useControlData<T>(load: () => Promise<{ ok: true; value: T } | { ok: false; error: string }>, deps: unknown[] = []): Loaded<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [nonce, setNonce] = useState(0)

  // `load` is intentionally not a dependency: callers pass an inline closure and
  // `deps` is the explicit list of things that should trigger a refetch.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const runner = useCallback(load, deps)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void runner().then((result) => {
      if (cancelled) return
      setLoading(false)
      if (result.ok) {
        setData(result.value)
        setError(null)
      } else {
        setError(result.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [runner, nonce])

  return { data, error, loading, reload: () => setNonce((value) => value + 1) }
}
