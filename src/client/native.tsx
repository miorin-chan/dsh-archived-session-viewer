import type { SessionReference, SessionSnapshot } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { useEffect, useState } from 'react'
import type { Translate } from './labels.js'
import { FOLLOW, type Viewer } from './viewer.js'

export const CONVERSATION = 'archivedSessionViewer.conversation'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    [CONVERSATION]: { kind: 'single'; scope: 'session'; owner: { target: SessionId } }
  }
}

type PreviewProps = PropsRenderSlots<typeof CONVERSATION> & Pick<Viewer, 'retainPreview'>
  & Pick<PropsRuntime<'shell.overlay'>, 'useSessionAccess'> & { id: SessionId; t: Translate }

function Chat({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat' })
}

// Resolve the factory inside the explicit session scope, just like a sidebar chat.
export function NativeConversation({ sessionId, target, useSession, renderFactorySlot, t }:
  PropsRuntime<typeof CONVERSATION> & PropsRenderFactories & { t: Translate }) {
  const state = useSession((snapshot: SessionSnapshot) => snapshot.openState)
  const failed = <div className="asv-note" role="alert">{t('previewFailed')}</div>
  if (sessionId !== target || state === 'error') return failed
  if (state !== 'open') return <div className="asv-note" role="status">{t('loading')}</div>
  return renderFactorySlot('conversation.content', {
    variant: 'embedded', phase: 'active', hero: false, onWorkspaceSelected: async () => {},
  }, { slots: { views: Chat }, fallback: failed })
}

export function NativePreview({ id, t, retainPreview, useSessionAccess, SessionProvider, renderSlot }: PreviewProps) {
  const allowed = useSessionAccess(id, FOLLOW)
  const [reference, setReference] = useState<SessionReference | null>()
  useEffect(() => {
    if (!allowed) {
      setReference(null)
      return
    }
    setReference(undefined)
    let held: SessionReference | undefined
    function release() {
      held?.release()
      held = undefined
    }
    function failed() {
      if (!held) return // Cleanup cancelled the initial wait.
      release()
      setReference(null)
    }
    try {
      held = retainPreview(id)
      if (!held) return setReference(null)
      void held.ready.then(({ session }) => {
        // An open attempt can settle with an error in the Session snapshot.
        if (!held) return
        if (session.getSnapshot().openState === 'open') setReference(held)
        else failed()
      }, failed)
    } catch {
      release()
      setReference(null)
    }
    return release
  }, [allowed, id, retainPreview])

  const failed = <div className="asv-note" role="alert">{t('previewFailed')}</div>
  if (!allowed || reference === null) return failed
  if (!reference) return <div className="asv-note" role="status">{t('loading')}</div>
  return <SessionProvider session={reference} empty={() => failed}>
    {renderSlot(CONVERSATION, { target: id }, { fallback: failed })}
  </SessionProvider>
}
