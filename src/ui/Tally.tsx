/**
 * A count, drawn as slips of paper.
 *
 * One component for every place a result is read: the voter's results page, the
 * console's Results section and an election's own workspace. Hatched slips are a
 * count that can still change; solid slips are certified. The legend says so in
 * words, because a pattern nobody has explained is decoration.
 */

import { motion } from 'motion/react'
import type { ElectionResults } from '../lib/types'
import { Badge, Figure, Slips, slipLegend } from './kit'

const KIND_LABEL = { nota: 'None of the above', abstain: 'Abstention' } as const

export function Tally({ results }: { results: ElectionResults }) {
  const max = results.rows.reduce((best, row) => Math.max(best, row.votes), 0)
  const final = Boolean(results.certified_at)
  const rows = [...results.rows].sort((a, b) => b.votes - a.votes || a.position - b.position)
  const leaders = rows.filter((row) => row.votes === max && max > 0)

  return (
    <div className="tally">
      <ol className="tally-rows">
        {rows.map((row) => {
          const leads = row.votes === max && max > 0
          return (
            <motion.li key={row.key} layout="position" transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="tally-row" data-leads={leads || undefined}>
              <span className="tally-name">
                <strong>{row.name}</strong>
                {row.organization && <span className="muted">{row.organization}</span>}
                {row.kind !== 'candidate' && row.name.toLowerCase() !== KIND_LABEL[row.kind].toLowerCase() && (
                  <span className="muted">{KIND_LABEL[row.kind]}</span>
                )}
                {leads && <Badge tone={final ? 'mark' : 'neutral'}>{leaders.length > 1 ? 'Tied' : final ? 'Elected' : 'Leading'}</Badge>}
              </span>
              <span className="tally-votes">
                <Figure value={row.votes} />
                <span className="muted num">{row.percentage.toFixed(1)}%</span>
              </span>
              <Slips value={row.votes} max={max} final={final} />
            </motion.li>
          )
        })}
      </ol>
      <p className="tally-legend">
        <span className="tally-key" data-final={final || undefined} aria-hidden="true" />
        {final ? 'Solid slips are certified and final.' : 'Hatched slips can still change until the result is certified.'}{' '}
        {slipLegend(max)}
      </p>
    </div>
  )
}
