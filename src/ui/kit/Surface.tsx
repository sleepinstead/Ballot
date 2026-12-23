/** Sheets, headings, figures and the states a screen can be in. */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, useReducedMotion } from 'motion/react'
import { STATUS_LABELS } from '../../lib/lifecycle'
import { formatDuration } from '../../lib/time'
import type { ElectionStatus } from '../../lib/types'
import { Icon, type IconName } from '../Icon'
import { Tip } from './Button'

export type Tone = 'neutral' | 'mark' | 'open' | 'soon' | 'hold' | 'stop'

/** A white sheet with an optional heading row. */
export function Sheet({
  title,
  description,
  actions,
  children,
  tone,
  flush,
  className,
  id,
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  tone?: 'slab' | 'buff' | 'danger'
  /** Lets a table or list run to the sheet's edges. */
  flush?: boolean
  className?: string
  id?: string
}) {
  return (
    <section className={['sheet', tone && `sheet-${tone}`, flush && 'sheet-flush', className].filter(Boolean).join(' ')} id={id}>
      {(title || actions) && (
        <header className="sheet-head">
          <div className="sheet-head-text">
            {title && <h2 className="sheet-title">{title}</h2>}
            {description && <p className="sheet-desc">{description}</p>}
          </div>
          {actions && <div className="sheet-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function PageHead({
  title,
  description,
  actions,
  children,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {children}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </header>
  )
}

/** A figure that counts to its new value when it changes, never on first paint. */
export function Figure({ value, format = (n) => Math.round(n).toLocaleString('en-US') }: { value: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const from = useRef(value)
  const still = useReducedMotion()
  useEffect(() => {
    const node = ref.current
    if (!node || from.current === value) return
    if (still) {
      node.textContent = format(value)
      from.current = value
      return
    }
    const controls = animate(from.current, value, {
      duration: 0.7,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        from.current = latest
        node.textContent = format(latest)
      },
    })
    return () => controls.stop()
  }, [value, still, format])
  // The text is owned by the effect after mount, so React must not rewrite it.
  const [initial] = useState(() => format(value))
  return (
    <span className="num">
      <span ref={ref} aria-hidden="true">{initial}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  )
}

export function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  tone?: Tone
}) {
  return (
    <div className="stat" data-tone={tone}>
      <dt className="stat-label">{label}</dt>
      <dd className="stat-value">{value}</dd>
      {sub && <dd className="stat-sub">{sub}</dd>}
    </div>
  )
}

/** A row of figures on one sheet, divided like the columns of a form. */
export function Stats({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={['stats', className].filter(Boolean).join(' ')}>{children}</dl>
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="badge" data-tone={tone}>
      {children}
    </span>
  )
}

const STATUS_TONE: Record<ElectionStatus, Tone> = {
  draft: 'neutral',
  scheduled: 'soon',
  open: 'open',
  paused: 'hold',
  closed: 'neutral',
  certified: 'mark',
  archived: 'neutral',
}

/**
 * An election's state.
 *
 * Shows the state after the schedule clock is applied. When that differs from
 * what is stored, a clock mark says so, because the officer's next action works
 * on the stored one.
 */
export function StatusBadge({ status, effective }: { status: ElectionStatus; effective?: ElectionStatus }) {
  const shown = effective ?? status
  const drifted = effective !== undefined && effective !== status
  const badge = (
    <span className="badge badge-status" data-tone={STATUS_TONE[shown]} data-status={shown}>
      <span className="badge-dot" aria-hidden="true" />
      {STATUS_LABELS[shown]}
      {drifted && <Icon name="clock" size={13} strokeWidth={2.2} />}
      {drifted && <span className="sr-only"> (moved by its schedule)</span>}
    </span>
  )
  return drifted ? <Tip label="Moved here by its schedule">{badge}</Tip> : badge
}

/** A message that belongs to the page and stays until its cause is gone. */
export function Notice({
  tone = 'neutral',
  title,
  children,
  action,
}: {
  tone?: Tone
  title?: ReactNode
  children?: ReactNode
  action?: ReactNode
}) {
  const icon: IconName = tone === 'open' ? 'check' : tone === 'neutral' || tone === 'mark' ? 'info' : 'warning'
  return (
    <div className="notice" data-tone={tone} role={tone === 'stop' ? 'alert' : undefined}>
      <Icon name={icon} size={18} />
      <div className="notice-text">
        {title && <p className="notice-title">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action && <div className="notice-action">{action}</div>}
    </div>
  )
}

/** Nothing here yet, and what to do about it. */
export function Empty({
  title,
  children,
  action,
  compact,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className={`empty${compact ? ' empty-compact' : ''}`}>
      <span className="empty-paper" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <h3>{title}</h3>
      {children && <div className="empty-body">{children}</div>}
      {action && <div className="empty-actions">{action}</div>}
    </div>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <span className="spin" aria-hidden="true" />
      <p>{label}</p>
    </div>
  )
}

/** Label and value pairs. */
export function Facts({ items, columns }: { items: ({ label: string; value: ReactNode } | false | null)[]; columns?: 1 | 2 }) {
  return (
    <dl className={`facts${columns === 1 ? ' facts-1' : ''}`}>
      {items.map((item) =>
        item ? (
          <div key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}

/**
 * Live countdown to an absolute instant.
 *
 * The target is an epoch timestamp and the remaining time is derived from the
 * server-corrected clock on each tick, so it cannot drift by subtracting elapsed
 * time from a value that was already relative.
 */
export function Countdown({
  targetAt,
  serverOffsetMs,
  prefix,
}: {
  targetAt: number | null
  serverOffsetMs: number
  prefix?: string
}) {
  const now = useClock(serverOffsetMs)
  if (targetAt === null) return null
  const remaining = targetAt - now
  return (
    <span className="countdown num">
      {prefix}
      {remaining <= 0 ? 'now' : formatDuration(remaining)}
    </span>
  )
}

/** The server's clock, once a second. */
export function useClock(serverOffsetMs: number, everyMs = 1000): number {
  const [now, setNow] = useState(() => Date.now() + serverOffsetMs)
  useEffect(() => {
    setNow(Date.now() + serverOffsetMs)
    const interval = setInterval(() => setNow(Date.now() + serverOffsetMs), everyMs)
    return () => clearInterval(interval)
  }, [serverOffsetMs, everyMs])
  return now
}
