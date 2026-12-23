/**
 * The product's own drawing kit: ballot papers, pen marks, slips and time.
 *
 * Every election is printed on its own paper. The colour is chosen from the
 * election's id, so it is the same on every screen and every machine, and it is
 * never the only way two elections are told apart: the title is always there.
 *
 * Votes are drawn as slips of paper laid side by side. Hatched slips are a count
 * that can still change. Solid slips are certified.
 */

import type { CSSProperties, ReactNode } from 'react'

export type PaperName = 'buff' | 'sky' | 'rose' | 'mint' | 'lilac' | 'peach'
const PAPERS: PaperName[] = ['buff', 'sky', 'rose', 'mint', 'lilac', 'peach']

export function paperFor(electionId: string | null | undefined): PaperName {
  let hash = 82
  for (const char of electionId ?? '') {
    hash ^= char.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  hash ^= hash >>> 13
  return PAPERS[(hash >>> 0) % PAPERS.length]
}

/** A small swatch of an election's paper, for rows and menus. */
export function PaperChip({ electionId, size }: { electionId: string | null | undefined; size?: 'lg' }) {
  return <span className={`paper-chip${size ? ` paper-chip-${size}` : ''}`} data-paper={paperFor(electionId)} aria-hidden="true" />
}

/** An election's name beside its paper. */
export function ElectionName({ id, title, sub }: { id: string; title: string; sub?: ReactNode }) {
  return (
    <span className="election-name">
      <PaperChip electionId={id} />
      <span className="election-name-text">
        <span className="election-name-title">{title}</span>
        {sub && <span className="election-name-sub">{sub}</span>}
      </span>
    </span>
  )
}

/** The pen stroke inside a marked box. It overshoots the box, as a hand does. */
export function Mark() {
  return (
    <svg className="pen-mark" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <path pathLength={1} d="M4.500 15.200c2.600 1.300 4.500 3.600 6 7C13.200 14.300 17.800 7.300 25.500 2.500" />
    </svg>
  )
}

/** Ballots per slip, so a long count still reads as countable paper. */
function slipSize(max: number): number {
  if (max <= 60) return 1
  for (const size of [2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000]) {
    if (max / size <= 60) return size
  }
  return Math.ceil(max / 60)
}

/**
 * A run of slips, `value` long out of `max`.
 *
 * Decorative on its own: the figure is always printed beside it, so the drawing
 * is hidden from assistive technology.
 */
export function Slips({
  value,
  max,
  final,
  tone = 'mark',
  size = 'md',
}: {
  value: number
  max: number
  final: boolean
  tone?: 'mark' | 'ink' | 'paper'
  size?: 'sm' | 'md' | 'lg'
}) {
  const per = slipSize(max)
  const count = Math.max(1, Math.ceil(max / per))
  const width = max > 0 ? Math.min(100, (value / per / count) * 100) : 0
  return (
    <span className={`slips slips-${size}`} data-tone={tone} data-final={final || undefined} aria-hidden="true">
      <span className="slips-track" style={{ '--count': count } as CSSProperties}>
        <span className="slips-fill" style={{ width: `${width}%` }} />
      </span>
    </span>
  )
}

export function slipLegend(max: number): string {
  const per = slipSize(max)
  return per === 1 ? 'One slip is one vote.' : `One slip is ${per.toLocaleString('en-US')} votes.`
}

/** Turnout, or any share of a whole, as a single bar with its figure for screen readers. */
export function Share({ value, label, tone = 'mark' }: { value: number; label: string; tone?: 'mark' | 'ink' | 'paper' }) {
  const bounded = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  return (
    <span
      className="share"
      data-tone={tone}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(bounded * 10) / 10}
      aria-valuetext={`${bounded.toFixed(1)}%`}
    >
      <span className="share-fill" style={{ width: `${bounded}%` }} />
    </span>
  )
}

/** Where now falls in an election's voting window. */
export function WindowBar({ startsAt, endsAt, now }: { startsAt: string; endsAt: string; now: number }) {
  const start = Date.parse(startsAt)
  const end = Date.parse(endsAt)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null
  const at = Math.max(0, Math.min(100, ((now - start) / (end - start)) * 100))
  return (
    <span className="window-bar" aria-hidden="true">
      <span className="window-bar-past" style={{ width: `${at}%` }} />
      {at > 0 && at < 100 && <span className="window-bar-now" style={{ left: `${at}%` }} />}
    </span>
  )
}

/** A date printed the way a wall calendar prints it. */
export function DateTile({ instant, timeZone }: { instant: string; timeZone: string }) {
  const at = Date.parse(instant)
  let day = '–'
  let month = ''
  if (Number.isFinite(at)) {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short' }).formatToParts(new Date(at))
      day = parts.find((part) => part.type === 'day')?.value ?? day
      month = parts.find((part) => part.type === 'month')?.value ?? ''
    } catch {
      /* An unknown zone leaves the tile blank rather than wrong. */
    }
  }
  return (
    <span className="date-tile" aria-hidden="true">
      <span className="date-tile-month">{month}</span>
      <span className="date-tile-day">{day}</span>
    </span>
  )
}
