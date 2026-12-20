import type { Context } from '@deepseek-ai/cordis'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { IconEyeOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { useSyncExternalStore } from 'react'
import { ID, LABELS } from './labels.js'
import { CONVERSATION, NativeConversation, NativePreview } from './native.js'
import { Reader } from './reader.js'
import { css } from './styles.js'
import { catalogEntry, createViewer, READ, SERVICE, type ArchivedSessionViewer } from './viewer.js'

export const inject = ['slots', 'locale', 'remote', 'remote.session', 'workspaces', 'sessions', 'remoteAccess', 'contextMenus']

export function apply(ctx: Context) {
  ctx.effect(() => ctx.locale.register(ID, LABELS))
  ctx.effect(() => ctx.slots.inject('shell.overlay', () => mountReader(ctx)))
}

// Keep every entry point and the optional service bound to one live display surface.
function mountReader(ctx: Context) {
  const viewer = createViewer(ctx)
  const label = ctx.locale.bind(ID)
  const removeOverlay = ctx.slots.register({
    name: 'shell.overlay', id: ID, locale: ID,
    children: { [CONVERSATION]: { kind: 'single', scope: 'session' } },
  }, function Overlay({ t, SessionProvider, renderSlot, useSessionAccess }) {
    const state = useSyncExternalStore(viewer.subscribe, viewer.getSnapshot)
    return <>
      <style>{css}</style>
      {state && <Reader key={state.id} view={state} t={t} load={viewer.load} close={viewer.close}
        preview={<NativePreview id={state.id} t={t} retainPreview={viewer.retainPreview} useSessionAccess={useSessionAccess}
          SessionProvider={SessionProvider} renderSlot={renderSlot} />} />}
    </>
  })
  const removeConversation = ctx.slots.inject(CONVERSATION, () => ctx.slots.register({
    name: CONVERSATION, locale: ID,
  }, NativeConversation))
  const withdraw = ctx.provide(SERVICE, { open: viewer.open } satisfies ArchivedSessionViewer)
  const removeAction = ctx.slots.inject('sidebar.workspaces.session.row.action', () => ctx.slots.register({
    name: 'sidebar.workspaces.session.row.action', id: ID, order: 50, locale: ID,
  }, function ViewAction({ sessionId, useWorkspaces, useSessions, useSessionAccess, t }) {
    const archived = useWorkspaces((snapshot: WorkspaceSnapshot) =>
      snapshot.phase === 'ready' && snapshot.archivedSessionIds.includes(sessionId))
    const visible = useSessions((snapshot: SessionListState) => !!catalogEntry(snapshot, sessionId))
    const allowed = useSessionAccess(sessionId, READ)
    if (!archived || !visible || !allowed) return null
    return <Tooltip label={t('view')} side="bottom" align="end" delayMs={500} portal>
      <button type="button" className="asv-action" aria-label={t('view')} onClick={() => viewer.open(sessionId)}>
        <IconEyeOutlineRegular size={14} />
      </button>
    </Tooltip>
  }))

  const removeIcon = ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({ name: 'contextMenu.icon', key: ID },
    () => <IconEyeOutlineRegular size={16} aria-hidden />))
  const removeMenu = ctx.contextMenus.register({
    id: ID, target: 'session', order: 448,
    observe: ({ sessionId }) => [ctx.locale, ctx.workspaces.list, ctx.sessions.list, viewer.access(sessionId)],
    resolve: ({ sessionId }) => viewer.selection(sessionId) ? [{
      id: 'view', label: label('view'), icon: { key: ID }, run: () => { viewer.open(sessionId) },
    }] : [],
  })
  return () => {
    viewer.dispose()
    withdraw()
    removeMenu()
    removeIcon()
    removeAction()
    removeConversation()
    removeOverlay()
  }
}
