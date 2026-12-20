import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { IconEyeOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import { mountSessionList, type ArchiveViewer } from '@miorin/dsh-session-list'
import { ARCHIVE_VIEWER_SERVICE } from '@miorin/dsh-session-list/archive'
import {
  archiveZones, BLOCKED_HEADER_PLUGINS, BLOCKED_SIDEBAR_KINDS, BLOCKED_SIDEBAR_TARGETS, DEFAULT_TERMINAL_SHORTCUT,
  handleConversationEvent, handleRestrictedZoneEvent, matchesShortcut, type ShortcutBinding,
} from './controls.js'
import { ID, LABELS } from './labels.js'
import { ArchiveBadge, RestoreButton } from './ui.js'
import { createViewer, type Viewer } from './viewer.js'

declare const __SESSION_LIST_STYLES__: string

/** Placed ahead of workspace (-20) and preset (-10) badges so the archive status sits beside the title. */
const HEADER_BADGE_ORDER = -30
const CONVERSATION_EVENTS = [
  'pointerdown', 'mousedown', 'click', 'dblclick', 'auxclick', 'contextmenu',
  'keydown', 'beforeinput', 'paste', 'cut', 'dragenter', 'dragover', 'drop', 'submit',
] as const
const RESTRICTED_EVENTS: ReadonlySet<string> = new Set([
  'pointerdown', 'mousedown', 'click', 'auxclick', 'contextmenu', 'keydown',
])
const BLOCKED_KINDS: ReadonlySet<string> = new Set(BLOCKED_SIDEBAR_KINDS)

interface OptionalSidebarRight {
  readonly mounted: { getSnapshot(): string | undefined; subscribe(fn: () => void): () => void }
  readonly openTabs: {
    getSnapshot(): readonly { readonly sessionId: string; readonly tabId: string; readonly kind: string }[]
    subscribe(fn: () => void): () => void
  }
  close(tabId: string): void
}

interface OptionalShortcuts {
  readonly catalog: {
    getSnapshot(): readonly { readonly id: string; readonly bindings?: readonly ShortcutBinding[] }[]
  }
}

export const inject = [
  'slots', 'locale', 'layout', 'workspaces', 'sessions', 'remoteAccess', 'contextMenus', 'conversation', 'uiWorkspace',
]

function terminalBindingsOf(ctx: Context): readonly ShortcutBinding[] {
  const shortcuts = ctx.get('shortcuts' as never) as OptionalShortcuts | undefined
  const entry = shortcuts?.catalog?.getSnapshot().find(item => item.id === 'terminal.new')
  return entry?.bindings && entry.bindings.length > 0 ? entry.bindings : [DEFAULT_TERMINAL_SHORTCUT]
}

/**
 * Install capture-phase event guards on `document` only while an archive is open.
 * Ordinary Sessions incur zero DOM listeners.
 */
function mountDocumentGuards(ctx: Context, viewer: Viewer) {
  if (typeof document === 'undefined') return () => {}
  let zones: ReturnType<typeof archiveZones> | null = null
  let listening = false

  const onEvent = (event: Event) => {
    if (!zones) return
    if (event.type === 'keydown' && ctx.layout.panelInfo.getSnapshot().activePanelId === null) {
      const keyEvent = event as KeyboardEvent
      if (terminalBindingsOf(ctx).some(binding => matchesShortcut(keyEvent, binding))) {
        keyEvent.preventDefault()
        keyEvent.stopImmediatePropagation()
        return
      }
    }
    const target = event.target as Partial<Element> | null
    if (typeof target?.closest !== 'function') return
    const conv = target.closest(zones.convSelector)
    if (conv) return handleConversationEvent(event, conv)
    if (!RESTRICTED_EVENTS.has(event.type)) return
    const header = target.closest(zones.header)
    if (header) return handleRestrictedZoneEvent(event, BLOCKED_HEADER_PLUGINS, header)
    const rightbar = target.closest(zones.rightbar)
    if (rightbar) handleRestrictedZoneEvent(event, BLOCKED_SIDEBAR_TARGETS, rightbar)
  }

  const detach = () => {
    if (!listening) return
    for (const type of CONVERSATION_EVENTS) document.removeEventListener(type, onEvent, true)
    listening = false
  }

  const sync = () => {
    const active = viewer.getSnapshot()
    if (!active) { zones = null; return detach() }
    zones = archiveZones(active.id, active.guardedSubagents)
    if (!listening) {
      for (const type of CONVERSATION_EVENTS) document.addEventListener(type, onEvent, true)
      listening = true
    }
  }

  const unsub = viewer.subscribe(sync)
  sync()
  return () => { unsub(); detach() }
}

/** Close blocked right-sidebar tab kinds (`terminal`, `schedule`, `timeline`) when restored or opened in an archive. */
function mountSidebarSanitizer(ctx: Context, viewer: Viewer) {
  ctx.inject(['sidebarRight' as never], (scope) => {
    const sidebar = scope.get('sidebarRight' as never) as OptionalSidebarRight | undefined
    if (!sidebar?.mounted || !sidebar?.openTabs || typeof sidebar.close !== 'function') return
    let closing = false
    const sanitize = () => {
      if (closing) return
      const archive = viewer.getSnapshot()
      if (!archive || sidebar.mounted.getSnapshot() !== archive.id) return
      const doomed = sidebar.openTabs.getSnapshot()
        .filter(tab => tab.sessionId === archive.id && BLOCKED_KINDS.has(tab.kind))
      if (doomed.length === 0) return
      closing = true
      try {
        for (const tab of doomed) sidebar.close(tab.tabId)
      } catch {
        // Ignore a racing close if the tab already vanished.
      } finally {
        closing = false
      }
    }
    scope.effect(() => {
      const offs = [viewer.subscribe(sanitize), sidebar.mounted.subscribe(sanitize), sidebar.openTabs.subscribe(sanitize)]
      sanitize()
      return () => { for (const off of offs) off() }
    })
  })
}

export function apply(ctx: Context) {
  ctx.effect(() => ctx.locale.register(ID, LABELS))
  const t = ctx.locale.bind(ID)
  const viewer = createViewer(ctx, { blockReason: restorable => t(restorable ? 'restoreHint' : 'readonlyHint') })
  mountSidebarSanitizer(ctx, viewer)
  ctx.effect(() => {
    const removeBadge = ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
      name: 'conversation.session.header.actions', id: ID, order: HEADER_BADGE_ORDER, locale: ID,
    }, function Badge({ sessionId, t }) {
      return <ArchiveBadge sessionId={sessionId} viewer={viewer} t={t} />
    }))
    const removeRestore = ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
      name: 'conversation.input.overlay', id: ID, locale: ID,
    }, function Restore({ sessionId, t }) {
      return <RestoreButton sessionId={sessionId} viewer={viewer} t={t} />
    }))
    const removeGuards = mountDocumentGuards(ctx, viewer)
    const service: ArchiveViewer = { open: viewer.open, viewing: viewer.viewing, viewLabel: () => t('viewHint') }
    const withdraw = ctx.provide(ARCHIVE_VIEWER_SERVICE, service)
    const removeIcon = ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({ name: 'contextMenu.icon', key: ID },
      () => <IconEyeOutlineRegular size={16} aria-hidden />))
    const removeMenu = ctx.contextMenus.register({
      id: ID, target: 'session', order: 448,
      observe: ({ sessionId }) => [ctx.locale, ...viewer.sources(sessionId)],
      resolve: ({ sessionId }) => viewer.selection(sessionId) ? [{
        id: 'view', label: t('view'), icon: { key: ID }, run: () => { viewer.open(sessionId) },
      }] : [],
    })
    const removeList = mountSessionList(ctx, {
      role: 'archive', viewer: service, styles: __SESSION_LIST_STYLES__, searchTimedOut: () => t('searchTimedOut'),
    })
    return () => {
      viewer.dispose()
      removeList()
      withdraw()
      removeMenu()
      removeIcon()
      removeGuards()
      removeRestore()
      removeBadge()
    }
  })
}
