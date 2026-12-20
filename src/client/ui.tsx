import type { SessionId } from '@deepseek-ai/dsh-session'
import { IconWarningOutlineRegular, Tag, Toast } from '@deepseek-ai/dsh-client-ui-primitives'
import { useRef, useState, useSyncExternalStore } from 'react'
import { ARCHIVE_SAFE } from '@miorin/dsh-session-list/archive'
import type { Translate } from './labels.js'
import { scopedCss } from './styles.js'
import type { Viewer } from './viewer.js'

/** Static archive indicator placed in the native Session header; renders nothing for ordinary Sessions. */
export function ArchiveBadge({ sessionId, viewer, t }: { sessionId: SessionId; viewer: Viewer; t: Translate }) {
  const archive = useSyncExternalStore(viewer.subscribe, viewer.getSnapshot)
  if (archive?.id !== sessionId) return null
  return <>
    <style>{scopedCss(archive)}</style>
    <span data-asv-badge={sessionId} {...{ [ARCHIVE_SAFE]: '' }}><Tag>{t('readonly')}</Tag></span>
  </>
}

/**
 * One transparent button over the resident composer card: the archive's only way back to writing.
 * The composer itself stays native and blocked; this entry renders nothing outside the archive.
 */
export function RestoreButton({ sessionId, viewer, t }: { sessionId: SessionId; viewer: Viewer; t: Translate }) {
  const archive = useSyncExternalStore(viewer.subscribe, viewer.getSnapshot)
  const button = useRef<HTMLButtonElement>(null)
  const [failures, setFailures] = useState(0)
  const restore = () => {
    void viewer.restore().then((result) => { if (result === 'failed') setFailures(count => count + 1) })
  }
  const toast = failures > 0 && <Toast key={failures} text={t('restoreFailed')} icon={<IconWarningOutlineRegular />}
    anchor={button.current?.closest<HTMLElement>('[data-composer-card]') ?? null}
    actions={[{ label: t('retry'), onClick: restore }]} onDone={() => setFailures(0)} />
  if (archive?.id !== sessionId || !archive.restorable) return toast || null
  return <>
    <button ref={button} type="button" className="asv-restore" {...{ [ARCHIVE_SAFE]: '' }}
      aria-label={t('restore')} title={t('restore')} aria-busy={archive.restoring || undefined} onClick={restore} />
    {toast}
  </>
}
