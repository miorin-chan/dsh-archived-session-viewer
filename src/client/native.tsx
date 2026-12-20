import type { SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { Button, IconChevronLeftOutlineRegular, Tag, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { useSyncExternalStore, type ReactNode } from 'react'
import { archiveEvents } from './controls.js'
import type { Translate } from './labels.js'
import { scriptRuns } from './script-runs.js'
import { css } from './styles.js'
import type { Viewer } from './viewer.js'

export const CONVERSATION = 'archivedSessionViewer.conversation'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    [CONVERSATION]: { kind: 'single'; scope: 'session'; owner: { target: SessionId; failure: ReactNode } }
  }
}

type PanelProps = PropsRenderSlots<typeof CONVERSATION> & { viewer: Viewer; t: Translate }

function Chat({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

export function NativeConversation({ sessionId, target, failure, useSession, renderFactorySlot, t }:
  PropsRuntime<typeof CONVERSATION> & PropsRenderFactories & { t: Translate }) {
  const state = useSession((snapshot: SessionSnapshot) => snapshot.openState)
  if (sessionId !== target || state === 'error') return failure
  if (state !== 'open') return <div className="asv-note" role="status">{t('loading')}</div>
  // The archive occupies the main panel, but its hidden composer must never be
  // the main Conversation's default file-paste target.
  return <div className="asv-native" {...archiveEvents}>
    {renderFactorySlot('conversation.content', {
      variant: 'embedded', phase: 'active', hero: false, onWorkspaceSelected: async () => {},
    }, { slots: { views: Chat }, fallback: <div className="asv-note" role="alert">{t('failed')}</div> })}
  </div>
}

/** This keyed main panel leaves the regular Conversation selection with DSH. */
export function ArchivePanel({ viewer, t, SessionProvider, renderSlot }: PanelProps) {
  const archive = useSyncExternalStore(viewer.subscribe, viewer.getSnapshot)
  const title = archive?.title || t('view')
  const failure = <div className="asv-note" role="alert">
    {t('failed')} <Button size="sm" variant="outline" onClick={viewer.retry}>{t('retry')}</Button>
  </div>
  return <section className="asv-panel" aria-label={title} onKeyDown={event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      viewer.back()
    }
  }}>
    <style>{css}</style>
    <header className="asv-header" data-window-drag="">
      <Tooltip label={t('back')} side="bottom">
        <Button className="asv-back" size="sm" aria-label={t('back')} onClick={viewer.back}>
          <IconChevronLeftOutlineRegular size={16} />
        </Button>
      </Tooltip>
      <h2 title={title}>{scriptRuns(title).map(({ text, script }, i) => <span key={i} data-script={script}>{text}</span>)}</h2>
      <Tag>{t('readonly')}</Tag>
    </header>
    {!archive && <div className="asv-note" role="status">{t('unavailable')}</div>}
    {archive?.status === 'loading' && <div className="asv-note" role="status">{t('loading')}</div>}
    {archive?.status === 'failed' && failure}
    {archive?.status === 'open' && <SessionProvider key={archive.id} session={archive.reference} empty={() => failure}>
      {renderSlot(CONVERSATION, { target: archive.id, failure }, { fallback: failure })}
    </SessionProvider>}
  </section>
}
