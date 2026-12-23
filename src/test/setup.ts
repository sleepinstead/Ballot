import '@testing-library/jest-dom/vitest'
import { afterAll, beforeAll, beforeEach } from 'vitest'

const store = new Map<string, string>()
const localStorageMock = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
  key: (index: number) => [...store.keys()][index] ?? null,
  get length() {
    return store.size
  },
}
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true })

beforeEach(() => store.clear())

const originalFetch = globalThis.fetch
beforeAll(() => {
  if (!originalFetch) return
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url
    if (url.includes('/__api/')) {
      return new Response(JSON.stringify({ ok: true, value: {}, server_now: new Date().toISOString() }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return originalFetch(input as RequestInfo, init)
  }) as typeof fetch
})
afterAll(() => {
  globalThis.fetch = originalFetch
})

// jsdom has no PointerEvent. Base UI's checkbox dispatches one to its hidden input,
// as a browser would, so the environment gets the closest thing it does have.
if (typeof window !== 'undefined' && !window.PointerEvent) {
  window.PointerEvent = class PointerEvent extends MouseEvent {} as unknown as typeof window.PointerEvent
}

// jsdom declares scrollTo but only logs an error when it is called.
if (typeof window !== 'undefined') window.scrollTo = () => {}
