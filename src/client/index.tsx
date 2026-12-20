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
import { ID, LABELS } from './labels.js'
import { ArchivePanel, CONVERSATION, NativeConversation, RestoreButton } from './native.js'
import { createViewer, PANEL } from './viewer.js'

declare const __SESSION_LIST_STYLES__: string

export const inject = [
  'slots', 'locale', 'layout', 'workspaces', 'sessions', 'remoteAccess', 'contextMenus', 'conversation', 'uiWorkspace',
]

export function apply(ctx: Context) {
  ctx.effect(() => ctx.locale.register(ID, LABELS))
  ctx.effect(() => ctx.slots.inject('main', () => mountPanel(ctx)))
}

// Keep every entry point and the optional service bound to the same main panel.
function mountPanel(ctx: Context) {
  const t = ctx.locale.bind(ID)
  const viewer = createViewer(ctx, { blockReason: restorable => t(restorable ? 'restoreHint' : 'readonlyHint') })
  const removePanel = ctx.slots.register({
    name: 'main', key: PANEL, locale: ID,
    children: { [CONVERSATION]: { kind: 'single', scope: 'session' } },
  }, function Main({ t, SessionProvider, renderSlot }) {
    return <ArchivePanel viewer={viewer} t={t} SessionProvider={SessionProvider} renderSlot={renderSlot} />
  })
  const removeConversation = ctx.slots.inject(CONVERSATION, () => ctx.slots.register({
    name: CONVERSATION, locale: ID,
  }, NativeConversation))
  const removeRestore = ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay', id: ID, locale: ID,
  }, function Restore({ sessionId, t }) {
    return <RestoreButton sessionId={sessionId} viewer={viewer} t={t} />
  }))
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
    removeRestore()
    removeConversation()
    removePanel()
  }
}
