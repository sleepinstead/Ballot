/**
 * Application root.
 *
 * Three surfaces share one server: the front door, the voter portal and the
 * administration workspace. The root owns the bootstrap poll, the server clock
 * offset, and the routing between them. There is deliberately no offline voting
 * path: the server is the only authority for election state and timing.
 *
 * There is no landing page. `#/` is the front door: the root of the product is its
 * way in, and a reader who lands on a bare host is two clicks from a ballot.
 *
 * `#/enter` is the same screen and is kept as an explicit route, because it is what
 * people bookmark and what the exit controls name. It is a separate surface from the
 * portal and the console because those destinations need genuinely different opening
 * moves, one of which is a password: putting a sign-in form in front of everyone
 * would be a form in the way of the thing the product is actually for.
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  fetchState,
  forgetVoterSession,
  getServerOffset,
  ServerUnavailableError,
  voterApi,
  voterSessionElection,
  type Bootstrap,
} from './lib/api'
import { Doorway } from './ui/Doorway'
import { VoterFlow } from './voter/VoterFlow'
import { TopBar, SiteFoot } from './ui/Shell'
import { LegalPage, isLegalPage, type LegalPageId } from './ui/LegalPages'
import { Onboarding, VOTER_STEPS, replayOnboarding } from './ui/Onboarding'
import { Button, Loading, Notice, Sheet } from './ui/kit'

// The console is most of the code and none of the voter's business, so a voter's
// browser never downloads it.
const AdminApp = lazy(() => import('./admin/AdminApp').then((module) => ({ default: module.AdminApp })))

type Surface = 'start' | 'voter' | 'admin'

/**
 * Which document, if any, this hash points at.
 *
 * Read separately from `readSurface` because a document is not a surface: legal,
 * terms and privacy render in the ordinary page frame and are reachable from
 * anywhere, including while signed in.
 */
function readLegal(): LegalPageId | null {
  return isLegalPage(window.location.hash)
}

function readSurface(): Surface {
  const hash = window.location.hash.replace('#/', '')
  if (hash.startsWith('admin')) return 'admin'
  if (hash.startsWith('vote')) return 'voter'
  if (hash.startsWith('enter')) return 'start'
  // The root, and anything unrecognised, is the front door.
  return 'start'
}

/** The election named in `#/vote/<id>`, so a link can open one ballot directly. */
function readElectionId(): string | null {
  const match = /^#\/vote\/(.+)$/.exec(window.location.hash)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

/**
 * What the back control on a document should say, and where it should go.
 *
 * It remembers the surface the reader was on, not the last document, because a
 * reader who arrived from the portal wants the portal back and not a sideways
 * step into terms. Two documents read in a row still send you to where you
 * started.
 *
 * Labels are named rather than generic because "back" without a destination is
 * the thing that made this unreadable in the first place.
 */
const BACK_LABEL: Record<Surface, string> = {
  start: 'Back to the front door',
  voter: 'Back to the voter portal',
  admin: 'Back to the console',
}
function surfaceRoute(surface: Surface): string {
  if (surface === 'admin') return '#/admin'
  if (surface === 'voter') return '#/vote'
  if (surface === 'start') return '#/enter'
  return '#/'
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null)
  const [surface, setSurface] = useState<Surface>(readSurface)
  const [legal, setLegal] = useState<LegalPageId | null>(readLegal)
  const [electionId, setElectionId] = useState<string | null>(readElectionId)
  // The surface a document was opened from, so its back control can name a real
  // destination. Seeded from the current hash so a document opened cold — pasted
  // in a new tab — still has somewhere sensible to go back to.
  const [documentFrom, setDocumentFrom] = useState<Surface>(readSurface)
  const [offline, setOffline] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const next = await fetchState()
      setBootstrap(next)
      setOffline(null)
    } catch (error) {
      setOffline(
        error instanceof ServerUnavailableError
          ? error.message
          : 'The election server could not be reached.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Keep the view fresh: lifecycle transitions, pauses and other administrators'
  // actions all need to reach voters without a manual reload.
  useEffect(() => {
    const interval = setInterval(() => void load(), 10_000)
    return () => clearInterval(interval)
  }, [load])

  useEffect(() => {
    const onHash = () => {
      const nextSurface = readSurface()
      const nextLegal = readLegal()
      // Leaving a document is not an origin, and neither is arriving on one, so
      // only a real surface updates where the back control points.
      if (!nextLegal) setDocumentFrom(nextSurface)
      setSurface(nextSurface)
      setLegal(nextLegal)
      setElectionId(readElectionId())
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  /*
   * The surface frame.
   *
   * Keyed by the route and nothing else, so the arrival plays when the reader
   * moves and never when the ten-second poll lands. The page the reader arrived
   * on stays still: a front door should not arrive with a flourish. `moved` is set
   * during render because the class has to be right on the render that remounts
   * the frame; one commit later the animation would already be over.
   */
  const route = legal ? `legal:${legal}` : surface
  const firstRoute = useRef(route)
  const moved = useRef(false)
  if (route !== firstRoute.current) moved.current = true
  const frame = (node: ReactNode) => (
    <div className={moved.current ? 'surface surface-in' : 'surface'} key={route}>
      {node}
    </div>
  )

  // A new page starts at its top. The browser does this for real navigations, not
  // for hash changes.
  useEffect(() => {
    if (moved.current) window.scrollTo(0, 0)
  }, [route])

  // The documents have nothing to do with the database, so they render before the
  // connection is even attempted.
  if (legal) {
    return frame(<LegalPage id={legal} backTo={surfaceRoute(documentFrom)} backLabel={BACK_LABEL[documentFrom]} />)
  }

  if (loading) return <Loading label="Connecting to the election server…" />

  if (offline) {
    return (
      <div className="page">
        <TopBar />
        <main className="offline">
          <Sheet>
            <h1>The election server isn&rsquo;t answering</h1>
            <p>{offline}</p>
            <p>Start it in the project folder, then try again:</p>
            <code className="command">npm run dev</code>
            <Notice tone="soon">
              Voting is off while the server is unreachable. Election timing, eligibility and the one-vote rule are all
              enforced there, so there is no safe way to cast a ballot offline.
            </Notice>
            <Button variant="primary" size="lg" icon="refresh" onClick={() => void load()}>
              Try again
            </Button>
          </Sheet>
        </main>
        <SiteFoot sub="No election data is cached in this browser." />
      </div>
    )
  }

  /*
   * Leave the portal.
   *
   * This ends the session as well as changing the address. An exit that leaves
   * the voter cookie live would drop the next person at a shared machine into the
   * previous voter's session. The server call may fail: somebody on a machine
   * with no election server still has to be able to leave the page.
   */
  const exitPortal = async () => {
    const signedInTo = voterSessionElection()
    if (signedInTo) {
      try {
        await voterApi.logout(signedInTo)
      } catch {
        // The local session is forgotten below either way, and the server treats
        // an absent session as already signed out.
      }
    }
    forgetVoterSession()
    window.location.hash = '#/enter'
    void load()
  }

  if (!bootstrap) return <Loading />

  const serverOffsetMs = getServerOffset()

  if (surface === 'start') {
    return frame(<Doorway elections={bootstrap.elections} serverOffsetMs={serverOffsetMs} />)
  }

  // The console owns the whole page and shares no chrome with the voter portal: an
  // operator's screen and a voter's screen should not look like the same screen.
  if (surface === 'admin') {
    return frame(
      <Suspense fallback={<Loading label="Opening the console…" />}>
        <AdminApp
          serverOffsetMs={serverOffsetMs}
          needsBootstrap={!bootstrap.admins_exist}
          publicElections={bootstrap.elections}
          session={bootstrap.session}
          onSessionChange={() => void load()}
          onChanged={() => void load()}
        />
      </Suspense>,
    )
  }

  return frame(
    <div className="page">
      <TopBar
        area="vote"
        actions={
          <>
            <Button variant="quiet" onClick={() => replayOnboarding('voter')}>
              Help
            </Button>
            <Button onClick={() => void exitPortal()}>Exit</Button>
          </>
        }
      />
      <main className="voter">
        <VoterFlow
          elections={bootstrap.elections}
          serverOffsetMs={serverOffsetMs}
          onChanged={() => void load()}
          electionId={electionId}
          onElectionChange={(id) => {
            window.location.hash = id ? `#/vote/${encodeURIComponent(id)}` : '#/vote'
          }}
        />
      </main>
      <SiteFoot sub="Your choices are never stored with your name." />
      <Onboarding id="voter" steps={VOTER_STEPS} auto={false} />
    </div>,
  )
}
