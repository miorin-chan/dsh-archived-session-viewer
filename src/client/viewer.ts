import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/remote'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { readPage, type Boundary, type Entry } from './history.js'
import { ID } from './labels.js'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap { [ID]: unknown }
}

export const READ = 'session/events'
export const FOLLOW = 'session/follow'
export const SERVICE = 'miorinArchivedSessionViewer'

export interface ArchivedSessionViewer {
  /** True means the reader took ownership, including any later load error. */
  open(sessionId: SessionId): boolean
}

interface View {
  id: SessionId
  title: string
  entries: readonly Entry[]
  earlier?: Boundary
  status: 'loading' | 'ready' | 'failed' | 'unavailable'
}

export function catalogEntry(snapshot: SessionListState, id: SessionId) {
  const item = snapshot.byId[id]
  if (item?.id === id && item.origin !== 'subagent' && !item.blank) return item
}

/** One reader per Client. Retain neither a Session binding nor a cache after closing. */
export function createViewer(ctx: Context) {
  const sessions = ctx.sessions.list
  const workspaces = ctx.workspaces.list
  const access = (id: SessionId) => ctx.remoteAccess.source('session', id, READ)
  const listeners = new Set<() => void>()
  let state: View | null = null
  let disposed = false
  let request: AbortController | undefined
  let unwatch: (() => void)[] = []

  function update(next: View | null) {
    state = next
    for (const listener of listeners) listener()
  }

  function selection(id: SessionId) {
    if (disposed || typeof id !== 'string' || !id) return
    const { phase, archivedSessionIds } = workspaces.getSnapshot()
    if (phase !== 'ready' || !archivedSessionIds.includes(id)) return
    const item = catalogEntry(sessions.getSnapshot(), id)
    if (item && access(id).getSnapshot()) return item
  }

  function clear() {
    request?.abort()
    request = undefined
    for (const off of unwatch) off()
    unwatch = []
  }

  function close() {
    clear()
    update(null)
  }

  function unavailable(id: SessionId) {
    clear()
    update({ id, title: '', status: 'unavailable', entries: [] })
  }

  function refresh() {
    if (!state || state.status === 'unavailable') return
    const item = selection(state.id)
    if (!item) return unavailable(state.id)
    if (state.title !== item.displayTitle) update({ ...state, title: item.displayTitle })
  }

  async function load() {
    if (!state || request || state.status === 'unavailable' || (state.status === 'ready' && !state.earlier)) return
    const { id, earlier, entries } = state
    if (!selection(id)) return unavailable(id)
    const controller = new AbortController()
    request = controller
    const { signal } = controller
    if (state.status !== 'loading') update({ ...state, status: 'loading' })
    try {
      const result = await ctx.remote.session.events({
        address: { kind: 'session', sessionId: id }, maxMessages: 50, ...earlier,
      }, signal)
      if (signal.aborted || !state) return
      if (!selection(id)) return unavailable(id)
      if (!result.ok) throw result.error
      const page = readPage(result.value, earlier)
      update({ ...state, status: 'ready', entries: [...page.entries, ...entries], earlier: page.earlier })
    } catch (error) {
      if (signal.aborted || !state) return
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
      if (code === 'remote-access/denied' || code === 'session/not-found') return unavailable(id)
      update({ ...state, status: 'failed' })
    } finally {
      if (request === controller) request = undefined
    }
  }

  function open(id: SessionId): boolean {
    const item = selection(id)
    if (!item) return false
    clear()
    unwatch = [sessions.subscribe(refresh), workspaces.subscribe(refresh), access(id).subscribe(refresh)]
    update({ id, title: item.displayTitle, status: 'loading', entries: [] })
    void load()
    return true
  }

  // The preview owns this reference. Opening the ordinary reader never retains a Session.
  function retainPreview(id: SessionId) {
    if (state?.id !== id || state.status === 'unavailable' || !selection(id)) return
    if (!ctx.remoteAccess.source('session', id, FOLLOW).getSnapshot()) return
    return ctx.sessions.retain(id, { source: ID, facets: { conversation: true } })
  }

  return {
    open, load, close, selection, access, retainPreview,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => state,
    dispose() { disposed = true; close(); listeners.clear() },
  }
}

export type Viewer = ReturnType<typeof createViewer>
export type ReaderState = NonNullable<ReturnType<Viewer['getSnapshot']>>
