import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import type { SessionListState, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/remote'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { ID } from './labels.js'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap { [ID]: unknown }
}

export const READ = 'session/events'
export const FOLLOW = 'session/follow'
export const PANEL = ID as MainPanelId
export const SERVICE = 'miorinArchivedSessionViewer'

export function catalogEntry(snapshot: SessionListState, id: SessionId) {
  const item = snapshot.byId[id]
  if (item?.id === id && item.origin !== 'subagent' && item.origin !== 'side' && !item.blank) return item
}

type Archive = { id: SessionId; title: string } & (
  | { status: 'loading' | 'open'; reference: SessionReference }
  | { status: 'failed'; reference?: never }
)

/** One archive reference for the selected panel, independent of the main Session. */
export function createViewer(ctx: Context) {
  const { layout, sessions, workspaces, remoteAccess } = ctx
  const listeners = new Set<() => void>()
  const viewingListeners = new Set<() => void>()
  let viewingId: SessionId | null = null
  let state: Archive | null = null
  let previous: MainPanelId | null = null
  let disposed = false
  let unwatch: (() => void)[] = []
  const activePanel = () => layout.panelInfo.getSnapshot().activePanelId
  const sources = (id: SessionId) => [
    sessions.list, workspaces.list, remoteAccess.source('session', id, READ), remoteAccess.source('session', id, FOLLOW),
  ] as const

  function selection(id: SessionId) {
    if (disposed || typeof id !== 'string' || !id) return
    const { phase, archivedSessionIds } = workspaces.list.getSnapshot()
    if (phase !== 'ready' || !archivedSessionIds.includes(id)) return
    const item = catalogEntry(sessions.list.getSnapshot(), id)
    if (item && remoteAccess.source('session', id, READ).getSnapshot()
      && remoteAccess.source('session', id, FOLLOW).getSnapshot()) return item
  }

  function update(next: Archive | null) {
    state = next
    // A synchronous release during a switch or retry must not publish an intermediate null.
    const id = next?.id ?? null
    if (id !== viewingId) {
      viewingId = id
      for (const listener of viewingListeners) listener()
    }
    for (const listener of listeners) listener()
  }

  function detach() {
    // Releasing the last reference can synchronously notify the Session list.
    for (const off of unwatch) off()
    unwatch = []
    const reference = state?.reference
    state = null
    reference?.release()
  }

  function clear() {
    detach()
    update(null)
  }

  function refresh() {
    if (!state) return
    if (activePanel() !== PANEL) return clear()
    const item = selection(state.id)
    if (!item) return clear()
    if (state.title !== item.displayTitle) update({ ...state, title: item.displayTitle })
  }

  function load(id: SessionId) {
    detach()
    if (!selection(id) || activePanel() !== PANEL) return update(null)
    unwatch = [layout.panelInfo, ...sources(id)].map(source => source.subscribe(refresh))
    let reference: SessionReference | undefined
    try {
      reference = sessions.retain(id, { source: ID, facets: { conversation: true } })
    } catch {
      // A failed retain can still show Retry if the panel and permissions are intact.
    }
    // A synchronous revocation during retain ran refresh before a new state existed.
    const item = selection(id)
    if (!item || activePanel() !== PANEL) {
      clear()
      void reference?.ready.catch(() => {})
      reference?.release()
      return
    }
    const target = { id, title: item.displayTitle }
    if (!reference) return update({ ...target, status: 'failed' })
    update({ ...target, status: 'loading', reference })
    // Compare the exact reference so an older attempt for the same id cannot win.
    const failed = () => {
      if (state?.reference !== reference) return
      update({ id, title: state.title, status: 'failed' })
      reference.release()
    }
    void reference.ready.then(({ session }) => {
      if (state?.reference !== reference) return
      if (session.getSnapshot().openState !== 'open') return failed()
      update({ ...state, status: 'open' })
    }, failed)
  }

  function open(id: SessionId): boolean {
    if (!selection(id)) return false
    const from = activePanel()
    try {
      layout.selectPanel(PANEL)
    } catch {
      // The main slot may have been withdrawn while a caller still had the service.
      return false
    }
    if (from !== PANEL) previous = from
    if (state?.id !== id || state.status === 'failed') load(id)
    return state?.id === id
  }

  function back() {
    if (activePanel() !== PANEL) return
    try {
      layout.selectPanel(previous)
    } catch {
      // A plugin that provided the previous panel may have been disabled.
      layout.selectPanel(null)
    }
  }

  return {
    open, back, selection, sources,
    viewing: {
      getSnapshot: () => viewingId,
      subscribe(listener: () => void) {
        if (!disposed) viewingListeners.add(listener)
        return () => { viewingListeners.delete(listener) }
      },
    },
    retry() { if (state && state.status !== 'loading') load(state.id) },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => state,
    dispose() {
      disposed = true
      back()
      clear()
      viewingListeners.clear()
      listeners.clear()
    },
  }
}

export type Viewer = ReturnType<typeof createViewer>
