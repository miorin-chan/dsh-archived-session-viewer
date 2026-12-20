import type { Context } from '@deepseek-ai/cordis'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { Button, IconEyeOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { mountSessionList, type ArchiveViewer } from '@miorin/dsh-session-list'
import { ARCHIVE_READ as READ, ARCHIVE_FOLLOW as FOLLOW, ARCHIVE_VIEWER_SERVICE } from '@miorin/dsh-session-list/archive'
import { ID, LABELS } from './labels.js'
import { ArchivePanel, CONVERSATION, NativeConversation } from './native.js'
import { catalogEntry, createViewer, PANEL } from './viewer.js'

declare const __SESSION_LIST_STYLES__: string

export const inject = ['slots', 'locale', 'layout', 'workspaces', 'sessions', 'remoteAccess', 'contextMenus']

export function apply(ctx: Context) {
  ctx.effect(() => ctx.locale.register(ID, LABELS))
  ctx.effect(() => ctx.slots.inject('main', () => mountPanel(ctx)))
}

// Keep every entry point and the optional service bound to the same main panel.
function mountPanel(ctx: Context) {
  const viewer = createViewer(ctx)
  const label = ctx.locale.bind(ID)
  const removePanel = ctx.slots.register({
    name: 'main', key: PANEL, locale: ID,
    children: { [CONVERSATION]: { kind: 'single', scope: 'session' } },
  }, function Main({ t, SessionProvider, renderSlot }) {
    return <ArchivePanel viewer={viewer} t={t} SessionProvider={SessionProvider} renderSlot={renderSlot} />
  })
  const removeConversation = ctx.slots.inject(CONVERSATION, () => ctx.slots.register({
    name: CONVERSATION, locale: ID,
  }, NativeConversation))
  const service: ArchiveViewer = { open: viewer.open, viewing: viewer.viewing, viewLabel: () => label('view') }
  const withdraw = ctx.provide(ARCHIVE_VIEWER_SERVICE, service)
  const removeAction = ctx.slots.inject('sidebar.workspaces.session.row.action', () => ctx.slots.register({
    name: 'sidebar.workspaces.session.row.action', id: ID, order: 50, locale: ID,
  }, function ViewAction({ sessionId, useWorkspaces, useSessions, useSessionAccess, t }) {
    const archived = useWorkspaces((snapshot: WorkspaceSnapshot) =>
      snapshot.phase === 'ready' && snapshot.archivedSessionIds.includes(sessionId))
    const visible = useSessions((snapshot: SessionListState) => !!catalogEntry(snapshot, sessionId))
    const readable = useSessionAccess(sessionId, READ)
    const followable = useSessionAccess(sessionId, FOLLOW)
    if (!archived || !visible || !readable || !followable) return null
    return <Tooltip label={t('view')} side="bottom" align="end" delayMs={500} portal>
      <Button type="button" size="sm" variant="toolbar" aria-label={t('view')} onClick={() => viewer.open(sessionId)}
        style={{ width: 24, height: 24, margin: -4, padding: 0 }}>
        <IconEyeOutlineRegular size={14} />
      </Button>
    </Tooltip>
  }))

  const removeIcon = ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({ name: 'contextMenu.icon', key: ID },
    () => <IconEyeOutlineRegular size={16} aria-hidden />))
  const removeMenu = ctx.contextMenus.register({
    id: ID, target: 'session', order: 448,
    observe: ({ sessionId }) => [ctx.locale, ...viewer.sources(sessionId)],
    resolve: ({ sessionId }) => viewer.selection(sessionId) ? [{
      id: 'view', label: service.viewLabel(), icon: { key: ID }, run: () => { viewer.open(sessionId) },
    }] : [],
  })
  const removeList = mountSessionList(ctx, {
    role: 'archive', viewer: service, styles: __SESSION_LIST_STYLES__, searchTimedOut: () => label('searchTimedOut'),
  })
  return () => {
    viewer.dispose()
    removeList()
    withdraw()
    removeMenu()
    removeIcon()
    removeAction()
    removeConversation()
    removePanel()
  }
}
