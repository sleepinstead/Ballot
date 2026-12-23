/** Results: every election with a count on the left, the chosen one on the right. */

import type { ElectionSummary } from '../../../lib/types'
import { ElectionName, Empty, LinkButton, PageHead, Sheet, StatusBadge } from '../../../ui/kit'
import { ElectionResultsView } from '../../election/ResultsView'
import { adminHref } from '../../route'
import { byUrgency, formatPercent, turnoutOf } from '../shared'

export function ResultsPanel({ elections, selectedElectionId }: { elections: ElectionSummary[]; selectedElectionId: string | null }) {
  // A draft has no votes and an archived election is reached from its own page.
  const counted = elections.filter((item) => !['draft', 'scheduled', 'archived'].includes(item.effective_status)).sort(byUrgency)
  const current = counted.find((item) => item.id === selectedElectionId) ?? counted[0]

  if (!current) {
    return (
      <>
        <PageHead title="Results" />
        <Sheet><Empty title="Nothing to count yet"><p>An election appears here once voting has opened.</p></Empty></Sheet>
      </>
    )
  }
  return (
    <>
      <PageHead title="Results" description="A count is provisional until voting closes and the result is certified." />
      <div className="master">
        <nav className="master-list" aria-label="Elections with results">
          <ul>
            {counted.map((item) => (
              <li key={item.id}>
                <a href={adminHref('results', item.id)} aria-current={item.id === current.id ? 'page' : undefined}>
                  <ElectionName id={item.id} title={item.title} sub={`${formatPercent(turnoutOf(item))} turnout`} />
                  <StatusBadge status={item.status} effective={item.effective_status} />
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Sheet
          title={current.title}
          actions={<LinkButton size="sm" href={adminHref('elections', current.id)} iconEnd="arrow-right">Open election</LinkButton>}
        >
          <ElectionResultsView key={current.id} election={current} />
        </Sheet>
      </div>
    </>
  )
}
