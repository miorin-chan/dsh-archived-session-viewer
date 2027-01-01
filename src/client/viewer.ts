import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import type { SessionListState, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/remote'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/remote'
import type { ComposerBlock } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { ARCHIVE_READ as READ, ARCHIVE_FOLLOW as FOLLOW } from '@miorin/dsh-session-list/archive'
import { isListedSession } from '@miorin/dsh-session-list/catalog'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap { sidebarChat: unknown }
}

export const UNARCHIVE = 'workspace/unarchiveSession'

export interface ArchiveState {
  readonly id: SessionId
  readonly restorable: boolean
  readonly restoring: boolean
  /** Retained right-sidebar subagents under the open archive, guarded alongside it. */
  readonly guardedSubagents: readonly SessionId[]
}

/** `ignored` makes no request: the archive was not open, not restorable or already restoring. */
export type RestoreResult = 'restored' | 'failed' | 'ignored'

interface ViewerOptions {
  /** Placeholder of the resident composer, which stays blocked while the archive is open. */
  blockReason?: (restorable: boolean) => string
}

/** Whether `candidate` descends from `ancestor` strictly through subagent links. */
function isSubagentOf(byId: SessionListState['byId'], candidate: SessionId, ancestor: SessionId): boolean {
  const seen = new Set<SessionId>()
  let cursor: SessionId | undefined = candidate
  while (cursor !== undefined && !seen.has(cursor)) {
    seen.add(cursor)
    const row: SessionListState['byId'][SessionId] | undefined = byId[cursor]
    if (row?.origin !== 'subagent' || row.parentId === undefined) return false
    if (row.parentId === ancestor) return true
    cursor = row.parentId
  }
  return false
}

/** Right-sidebar subagent chats belonging to the open archive. */
export function archivedSubagents(byId: SessionListState['byId'], archiveId: SessionId): readonly SessionId[] {
  return Object.values(byId)
    .filter(row => (row.retainedBy?.sidebarChat ?? 0) > 0 && isSubagentOf(byId, row.id, archiveId))
    .map(row => row.id)
    .sort()
}

function sameIds(left: readonly SessionId[], right: readonly SessionId[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index])
}

function hasOtherMain(byId: SessionListState['byId'], exclude: SessionId, alsoExclude?: SessionId): boolean {
  return Object.values(byId).some(row => row.id !== exclude && row.id !== alsoExclude && (row.retainedBy?.mainView ?? 0) > 0)
}

/**
 * Own one archived Session directly in DSH's `mainView` so the native header, conversation views
 * and right sidebar bind to it without modifying the Host or leaving it persisted on reload.
 */
export function createViewer(
  ctx: Pick<Context, 'layout' | 'sessions' | 'workspaces' | 'remoteAccess' | 'conversation' | 'uiWorkspace' | 'locale'>,
  { blockReason }: ViewerOptions = {},
) {
  const { layout, sessions, workspaces, remoteAccess } = ctx
  const listeners = new Set<() => void>()
  const viewingListeners = new Set<() => void>()
  let viewingId: SessionId | null = null
  let state: ArchiveState | null = null
  let inWorkspace = false
  let reference: SessionReference | undefined
  let disposed = false
  let switching = false
  let unwatch: (() => void)[] = []
  const held = new Map<SessionId, ComposerBlock>()

  const activePanel = () => layout.panelInfo.getSnapshot().activePanelId
  const sources = (id: SessionId) => [
    sessions.list, workspaces.list, remoteAccess.source('session', id, READ), remoteAccess.source('session', id, FOLLOW),
  ] as const
  const restorable = (id: SessionId) => remoteAccess.source('session', id, UNARCHIVE).getSnapshot() === true

  function readable(id: SessionId) {
    if (disposed || typeof id !== 'string' || !id) return
    const item = sessions.list.getSnapshot().byId[id]
    if (item?.id !== id || !isListedSession(item)) return
    if (remoteAccess.source('session', id, READ).getSnapshot()
      && remoteAccess.source('session', id, FOLLOW).getSnapshot()) return item
  }

  const inAnyWorkspace = (id: SessionId) => {
    const items = workspaces.list.getSnapshot().items
    return Array.isArray(items) && items.some(item => item.sessionIds.includes(id))
  }

  function selection(id: SessionId) {
    const { phase, archivedSessionIds, deletingSessionIds = [] } = workspaces.list.getSnapshot()
    if (phase !== 'ready' || !archivedSessionIds.includes(id) || deletingSessionIds.includes(id)) return
    return readable(id)
  }

  /** Keep composer blocks on the open archive and its sidebar subagents, never clobbering other features' blocks. */
  function hold() {
    const blocks = ctx.conversation?.blocks
    const wanted = new Map<SessionId, string>()
    if (state && blockReason) {
      wanted.set(state.id, blockReason(state.restorable))
      const readonly = blockReason(false)
      for (const subId of state.guardedSubagents) wanted.set(subId, readonly)
    }
    for (const [id, block] of [...held]) {
      const next = wanted.get(id)
      if (next !== undefined && next === block.reason) continue
      if (blocks?.storeFor(id).getSnapshot() === block) blocks.set(id, undefined)
      held.delete(id)
    }
    if (!blocks) return
    for (const [id, reason] of wanted) {
      if (held.has(id) || blocks.storeFor(id).getSnapshot() !== undefined) continue
      const block: ComposerBlock = { reason }
      held.set(id, block)
      blocks.set(id, block)
    }
  }

  function publishViewing() {
    const next = state && activePanel() === null ? state.id : null
    if (next === viewingId) return
    viewingId = next
    for (const listener of viewingListeners) listener()
  }

  function notify() {
    publishViewing()
    for (const listener of listeners) listener()
  }

  function update(next: ArchiveState) {
    state = next
    hold()
    notify()
  }

  function unwatchAll() {
    for (const off of unwatch) off()
    unwatch = []
  }

  function clear() {
    unwatchAll()
    const owned = reference
    reference = undefined
    state = null
    inWorkspace = false
    hold()
    owned?.release()
    notify()
  }

  /** Transfer an unarchived Session cleanly to `uiWorkspace` in place when the conversation is visible. */
  function handoff(id: SessionId) {
    const reveal = activePanel() === null
    switching = true
    try {
      if (reveal) ctx.uiWorkspace.openSession(id)
    } catch {
      // If uiWorkspace declines, still drop our archive ownership cleanly below.
    } finally {
      clear()
      switching = false
    }
  }

  function watch(id: SessionId) {
    unwatchAll()
    unwatch = [layout.panelInfo, remoteAccess.source('session', id, UNARCHIVE), ...(ctx.locale ? [ctx.locale] : []), ...sources(id)]
      .map(source => source.subscribe(refresh))
  }

  function refresh() {
    if (!state || switching) return
    const { id } = state
    const { byId } = sessions.list.getSnapshot()
    // Yield immediately when another Session claims mainView so uiSession switches without a blank frame.
    if (hasOtherMain(byId, id)) return clear()
    const { phase, archivedSessionIds, deletingSessionIds = [] } = workspaces.list.getSnapshot()
    if (phase !== 'ready' || deletingSessionIds.includes(id) || !readable(id)) return clear()
    const listedInWorkspace = inAnyWorkspace(id)
    if (!archivedSessionIds.includes(id)) {
      // Cross-tab permanent deletion removes the session from both archivedSessionIds and its workspace.
      if (inWorkspace && !listedInWorkspace) return clear()
      return handoff(id)
    }
    if (listedInWorkspace) inWorkspace = true
    const canRestore = state.restoring ? state.restorable : restorable(id)
    const subagents = archivedSubagents(byId, id)
    if (state.restorable === canRestore && sameIds(state.guardedSubagents, subagents)) {
      hold()
      publishViewing()
      return
    }
    update({ ...state, restorable: canRestore, guardedSubagents: subagents })
  }

  function open(id: SessionId): boolean {
    if (!selection(id)) return false
    if (state?.id === id) {
      layout.selectPanel(null)
      publishViewing()
      return true
    }
    switching = true
    try {
      const { byId } = sessions.list.getSnapshot()
      const externalMain = hasOtherMain(byId, id, state?.id)
      let nextRef: SessionReference
      try {
        nextRef = sessions.retain(id, { source: 'mainView', facets: { conversation: true } })
      } catch {
        return false
      }
      const prevRef = reference
      reference = nextRef
      // Release the prior archive after retaining the new one so mainView switches directly.
      prevRef?.release()
      if (externalMain) {
        try {
          // Moves the previous ordinary Session to recentViews; uiWorkspace then leaves the archived
          // mainReference, so abort the follow-up openWorkspace navigation immediately below.
          ctx.uiWorkspace.openSession(id)
        } catch {
          clear()
          return false
        }
      }
      layout.beginNavigation()
      layout.selectPanel(null)
      const latest = sessions.list.getSnapshot().byId
      if (!selection(id) || hasOtherMain(latest, id)) {
        clear()
        return false
      }
      inWorkspace = inAnyWorkspace(id)
      watch(id)
      update({ id, restorable: restorable(id), restoring: false, guardedSubagents: archivedSubagents(latest, id) })
      return true
    } finally {
      switching = false
    }
  }

  /**
   * Unarchive the open archive and continue it in place.
   * @returns whether the request ran and succeeded.
   */
  async function restore(): Promise<RestoreResult> {
    const current = state
    if (!current || current.restoring || !current.restorable) return 'ignored'
    const { id } = current
    update({ ...current, restoring: true })
    try {
      await ctx.uiWorkspace.unarchiveSession(id)
    } catch {
      if (state?.id === id) update({ ...state, restoring: false })
      refresh()
      return 'failed'
    }
    // `workspaces.list` normally triggered `handoff` before `unarchiveSession` resolved.
    if (state?.id === id) handoff(id)
    return 'restored'
  }

  return {
    open, selection, sources, restore,
    viewing: {
      getSnapshot: () => viewingId,
      subscribe(listener: () => void) {
        if (!disposed) viewingListeners.add(listener)
        return () => { viewingListeners.delete(listener) }
      },
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getSnapshot: () => state,
    dispose() {
      disposed = true
      clear()
      viewingListeners.clear()
      listeners.clear()
    },
  }
}

export type Viewer = ReturnType<typeof createViewer>
