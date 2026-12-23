/**
 * One election's count, as the console shows it.
 *
 * The visibility rule applies to admins too: the server withholds the count until
 * the rule allows it, so this says which rule is holding it back.
 */

import type { ElectionSummary } from '../../lib/types'
import { formatInZone } from '../../lib/time'
import { Empty, Figure, Loading, Notice, Stat, Stats } from '../../ui/kit'
import { Tally } from '../../ui/Tally'
import { useResults } from '../../voter/ResultsPanel'
import { VISIBILITY_LABELS, plural } from '../control/shared'

const percent = (value: number) => `${value.toFixed(1)}%`

export function ElectionResultsView({ election }: { election: ElectionSummary }) {
  const { results, error } = useResults(election.id)
  if (error && !results) return <Notice tone="stop">{error}</Notice>
  if (!results) return <Loading label="Counting…" />

  return (
    <div className="results">
      <Stats>
        <Stat label="Votes cast" value={<Figure value={results.total_votes} />} />
        <Stat label="Turnout" value={<Figure value={results.turnout} format={percent} />} sub={`${plural(results.eligible_count, 'person', 'people')} could vote`} />
        <Stat
          label={results.certified_at ? 'Elected' : 'Leading'}
          value={!results.visible ? 'Hidden' : results.winner ? results.winner.name : results.total_votes ? 'Tied' : 'No votes yet'}
          sub={results.certified_at ? `Certified ${formatInZone(results.certified_at, election.timezone)}` : 'Not certified'}
        />
      </Stats>
      {!results.visible ? (
        <Empty title="The count is hidden for now" compact>
          <p>
            {results.hidden_reason} The rule for this election is “{VISIBILITY_LABELS[election.rules.resultsVisibility]}”.
          </p>
        </Empty>
      ) : results.rows.length === 0 ? (
        <Notice>No votes have been recorded yet.</Notice>
      ) : (
        <Tally results={results} />
      )}
    </div>
  )
}
