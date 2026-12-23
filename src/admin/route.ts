/**
 * Where the console is, read from the address bar.
 *
 *   #/admin/<section>              a section
 *   #/admin/<section>/<election>   a section, looking at one election
 *   #/admin/elections/new          the create form
 *   #/admin/elections/<id>/<tab>   one election's workspace
 *
 * Keeping this in the address means a reload, the Back button and a pasted link
 * all land on the same screen.
 */

import { useEffect, useState } from 'react'

export type AdminRoute = { section: string | null; id: string | null; tab: string | null }

export function adminHref(section: string, id?: string | null, tab?: string | null): string {
  return ['#/admin', section, id && encodeURIComponent(id), id && tab].filter(Boolean).join('/')
}

function read(): AdminRoute {
  const [section, id, tab] = window.location.hash.replace(/^#\/admin\/?/, '').split('/')
  let decoded: string | null = null
  try {
    decoded = id ? decodeURIComponent(id) : null
  } catch {
    /* A mangled address opens the section without an election. */
  }
  return { section: section || null, id: decoded, tab: tab || null }
}

export function useAdminRoute(): AdminRoute {
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.startsWith('#/admin')) setRoute(read())
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return route
}

export function go(section: string, id?: string | null, tab?: string | null) {
  window.location.hash = adminHref(section, id, tab)
}
