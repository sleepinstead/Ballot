/**
 * Results and turnout for voters.
 *
 * Whether results are visible at all is decided by the election's
 * `resultsVisibility` rule, which the server enforces, so this only renders what
 * the server chose to send.
 */

import { useEffect, useState } from 'react'
import { electionApi } from '../lib/api'
import type { ElectionResults } from '../lib/types'
import { Empty, Figure, Loading, Notice, Stat, Stats } from '../ui/kit'
import { Tally } from '../ui/Tally'

/** Poll one election's results while the page is open. */
export function useResults(electionId: string) {
  const [results, setResults] = useState<ElectionResults | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const response = await electionApi.results(electionId)
      if (cancelled) return
      if (!response.ok) setError(response.error)
      else {
        setResults(response.value.results)
        setError(null)
      }
    }
    setResults(null)
    void load()
    const interval = setInterval(() => void load(), 10_000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [electionId])

  return { results, error }
}

const percent = (value: number) => `${value.toFixed(1)}%`

export function ResultsPanel({ electionId }: { electionId: string }) {
  const { results, error } = useResults(electionId)

  if (error && !results) return <Notice tone="stop">{error}</Notice>
  if (!results) return <Loading label="Loading results…" />

  if (!results.visible) {
    return (
      <Empty title="Results are not published yet">
        <p>{results.hidden_reason}</p>
      </Empty>
    )
  }

  return (
    <div className="results">
      <Stats>
        <Stat label="Votes cast" value={<Figure value={results.total_votes} />} sub={`${results.eligible_count.toLocaleString('en-US')} people could vote`} />
        <Stat label="Turnout" value={<Figure value={results.turnout} format={percent} />} sub="People who voted" />
        <Stat
          label={results.certified_at ? 'Elected' : 'Leading'}
          value={results.winner ? results.winner.name : results.total_votes ? 'Tied' : 'No votes yet'}
          sub={results.winner ? `${results.winner.votes.toLocaleString('en-US')} vote${results.winner.votes === 1 ? '' : 's'}` : undefined}
        />
      </Stats>
      {results.rows.length === 0 ? (
        <Notice>No votes have been recorded yet.</Notice>
      ) : (
        <Tally results={results} />
      )}
    </div>
  )
}
