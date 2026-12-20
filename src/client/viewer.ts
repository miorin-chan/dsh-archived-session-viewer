import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/remote'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/remote'
import type { ComposerBlock } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { ARCHIVE_READ as READ, ARCHIVE_FOLLOW as FOLLOW } from '@miorin/dsh-session-list/archive'
import { isListedSession } from '@miorin/dsh-session-list/catalog'
import { ID } from './labels.js'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap { [ID]: unknown }
}

export const PANEL = ID as MainPanelId
export const UNARCHIVE = 'workspace/unarchiveSession'

type Archive = { id: SessionId; title: string } & (
  | { status: 'loading'; reference: SessionReference }
  | { status: 'open'; reference: SessionReference; restorable: boolean; restoring: boolean }
  | { status: 'failed'; reference?: never }
)

/** `ignored` makes no request: the archive was not open, not restorable or already restoring. */
export type RestoreResult = 'restored' | 'failed' | 'ignored'

interface ViewerOptions {
  /** Placeholder of the resident composer, which stays blocked while the archive is open. */
  blockReason?: (restorable: boolean) => string
}

/** One archive reference for the selected panel, independent of the main Session. */
export function createViewer(ctx: Context, { blockReason }: ViewerOptions = {}) {
  const { layout, sessions, workspaces, remoteAccess } = ctx
  const listeners = new Set<() => void>()
  const viewingListeners = new Set<() => void>()
  let viewingId: SessionId | null = null
  let state: Archive | null = null
  let previous: MainPanelId | null = null
  let disposed = false
  let unwatch: (() => void)[] = []
  // The archive leaves the archived set before the main Conversation takes it over.
  let restoring: SessionId | null = null
  let held: { id: SessionId; block: ComposerBlock } | null = null
  const activePanel = () => layout.panelInfo.getSnapshot().activePanelId
  const sources = (id: SessionId) => [
    sessions.list, workspaces.list, remoteAccess.source('session', id, READ), remoteAccess.source('session', id, FOLLOW),
  ] as const
  const restorable = (id: SessionId) => remoteAccess.source('session', id, UNARCHIVE).getSnapshot() === true

  function selection(id: SessionId) {
    if (disposed || typeof id !== 'string' || !id) return
    const { phase, archivedSessionIds } = workspaces.list.getSnapshot()
    if (phase !== 'ready' || (id !== restoring && !archivedSessionIds.includes(id))) return
    const item = sessions.list.getSnapshot().byId[id]
    if (item?.id !== id || !isListedSession(item)) return
    if (remoteAccess.source('session', id, READ).getSnapshot()
      && remoteAccess.source('session', id, FOLLOW).getSnapshot()) return item
  }

  /** Block the composer of the open archive only, and never clear a block another feature raised. */
  function hold() {
    const blocks = ctx.conversation?.blocks
    const id = state?.status === 'open' ? state.id : null
    const reason = id === null ? undefined : blockReason?.(state?.status === 'open' && state.restorable)
    if (held && (held.id !== id || held.block.reason !== reason)) {
      if (blocks?.storeFor(held.id).getSnapshot() === held.block) blocks.set(held.id, undefined)
      held = null
    }
    if (id === null || reason === undefined || held || !blocks || blocks.storeFor(id).getSnapshot() !== undefined) return
    held = { id, block: { reason } }
    blocks.set(id, held.block)
  }

  function update(next: Archive | null) {
    state = next
    // The composer renders with the next snapshot, so its block changes first.
    hold()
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
    // Unarchiving may withdraw the permission it used; the placeholder keeps its text until the handoff.
    const canRestore = state.status === 'open' && (state.restoring ? state.restorable : restorable(state.id))
    if (state.title === item.displayTitle && (state.status !== 'open' || state.restorable === canRestore)) {
      // A language switch only rewrites the composer placeholder.
      hold()
      return
    }
    update(state.status === 'open'
      ? { ...state, title: item.displayTitle, restorable: canRestore }
      : { ...state, title: item.displayTitle })
  }

  function load(id: SessionId) {
    detach()
    if (!selection(id) || activePanel() !== PANEL) return update(null)
    unwatch = [layout.panelInfo, remoteAccess.source('session', id, UNARCHIVE), ...(ctx.locale ? [ctx.locale] : []), ...sources(id)]
      .map(source => source.subscribe(refresh))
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
      update({ ...state, status: 'open', reference, restorable: restorable(id), restoring: false })
    }, failed)
  }

  /**
   * Unarchive the open archive and continue it in the main Conversation.
   * @returns whether the request ran and succeeded.
   */
  async function restore(): Promise<RestoreResult> {
    const current = state
    if (current?.status !== 'open' || current.restoring || !current.restorable || restoring !== null) return 'ignored'
    const { id } = current
    restoring = id
    update({ ...current, restoring: true })
    try {
      await ctx.uiWorkspace.unarchiveSession(id)
    } catch {
      restoring = null
      if (state?.id === id && state.status === 'open') update({ ...state, restoring: false })
      refresh()
      return 'failed'
    }
    restoring = null
    // A user who left the panel meanwhile keeps their navigation; the chat is no longer archived either way.
    if (state?.id !== id || activePanel() !== PANEL) return 'restored'
    try {
      // The native open selects the Conversation panel, so refresh releases this reference.
      ctx.uiWorkspace.openSession(id)
    } catch {
      back()
    } finally {
      if (state?.id === id) clear()
    }
    return 'restored'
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
    open, back, selection, sources, restore,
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
