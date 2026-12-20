import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
// These public components come from the Web shell's seeded module table.
import {
  Button, CodeBlock, IconArchiveOutlineRegular, IconCloseOutlineRegular, IconSearchOutlineRegular, Input,
  MarkdownText, Modal, UserMessageBubble, type MarkdownLabels,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { archiveBlocks, matches, type Entry } from './history.js'
import { previewEvents } from './preview-controls.js'
import { scriptRuns } from './script-runs.js'
import type { Translate } from './labels.js'
import type { ReaderState, Viewer } from './viewer.js'

type Props = Pick<Viewer, 'load' | 'close'> & { view: ReaderState; t: Translate; preview: ReactNode }

function Message({ row, t, markdown, filtering }: {
  row: Entry; t: Translate; markdown: MarkdownLabels; filtering: boolean
}) {
  const attachments = row.attachments.map(({ kind, name }, i) =>
    <span className="asv-file" key={i}>{name || t(kind)}</span>)
  if (row.kind !== 'user' && row.kind !== 'assistant') {
    return <details className="asv-tool" open={filtering}>
      <summary tabIndex={0}>{t(row.kind)} {row.name}</summary>
      <pre>{row.text}</pre>{attachments}
    </details>
  }
  const date = new Date(row.time)
  return <article className={`asv-${row.kind}`} aria-label={t(row.kind)}>
    {row.kind === 'user'
      ? <UserMessageBubble className="asv-bubble">{attachments}{row.text}</UserMessageBubble>
      : <>{row.text && archiveBlocks(row.text).map((block, i) => {
        if (block.kind === 'code') return <CodeBlock key={i} code={block.text} lang={block.lang} {...markdown.code} />
        if (block.kind === 'literal') return <div key={i} className="asv-literal">{block.text}</div>
        return <MarkdownText key={i} text={block.text} labels={markdown} />
      })}{attachments}</>}
    <div className="asv-meta">
      {row.interrupted && <span>{t('interrupted')}</span>}
      {Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()}>
        {date.toLocaleString(document.documentElement.lang || undefined, { dateStyle: 'short', timeStyle: 'short' })}
      </time>}
    </div>
  </article>
}

export function Reader({ view, t, load, close, preview }: Props) {
  const [query, setQuery] = useState('')
  const [showPreview, setShowPreview] = useState(false)
  const available = view.status !== 'unavailable'
  const native = available && showPreview
  const log = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const focusFilter = useRef(false)
  const term = query.trim().toLowerCase()
  const rows = useMemo(() => term ? view.entries.filter(row => matches(row, term)) : view.entries, [term, view.entries])
  const title = view.title || t('view')
  const markdown = useMemo<MarkdownLabels>(() => ({
    code: { copyLabel: t('copy'), copiedLabel: t('copied') }, footnotes: t('footnotes'),
  }), [t])
  useLayoutEffect(() => { if (log.current) log.current.scrollTop = 0 }, [term])
  useLayoutEffect(() => {
    if (!native && focusFilter.current) {
      focusFilter.current = false
      search.current?.focus()
      search.current?.select()
    }
  }, [native])
  function loadEarlier() {
    // The page button disappears while loading. Leave keyboard focus in the scrollable region.
    log.current?.focus({ preventScroll: true })
    void load()
  }

  return <Modal headless open title={`${title} · ${t('readonly')}`} onClose={close} className="asv-reader"
    onKeyDownCapture={event => {
      if (available && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        event.stopPropagation()
        if (native) {
          focusFilter.current = true
          setShowPreview(false)
        } else {
          search.current?.focus()
          search.current?.select()
        }
      }
    }}>
    <div className="asv-header">
      <div className="asv-heading">
        <h2 title={title}>{scriptRuns(title).map(({ text, script }, i) => <span key={i} data-script={script}>{text}</span>)}</h2>
        <span className="asv-status"><IconArchiveOutlineRegular size={14} />{t('readonly')}</span>
      </div>
      {available && !native && <Input className="asv-filter" type="search" ref={search} icon={<IconSearchOutlineRegular />}
        value={query} placeholder={t('filter')} aria-label={t('filter')} onChange={event => setQuery(event.currentTarget.value)} />}
      {available && <Button type="button" size="sm" variant="outline" title={native ? t('back') : t('previewHint')}
        onClick={() => setShowPreview(!native)}>{t(native ? 'back' : 'preview')}</Button>}
      <Button className="asv-close" size="sm" type="button" aria-label={t('close')} title={t('close')} onClick={close}>
        <IconCloseOutlineRegular size={16} />
      </Button>
    </div>
    {native && <div className="asv-native" role="region" aria-label={t('preview')} {...previewEvents}>{preview}</div>}
    <div className="asv-log" hidden={native} ref={log} tabIndex={0} data-modal-autofocus="" role="region" aria-label={title}>
      <div className="asv-thread">
        {view.status === 'unavailable' && <div className="asv-note" role="status">{t('unavailable')}</div>}
        {view.status === 'failed' && <div className="asv-note" role="alert">{t('failed')}
          <Button size="sm" onClick={loadEarlier}>{t('retry')}</Button></div>}
        {view.status === 'loading' && <div className="asv-note" role="status">{t('loading')}</div>}
        {view.status === 'ready' && view.earlier && <div className="asv-note">
          <Button size="sm" variant="outline" onClick={loadEarlier}>{t('earlier')}</Button>
        </div>}
        {view.status === 'ready' && !rows.length && <div className="asv-note" role="status">{t(term ? 'noMatches' : 'empty')}</div>}
        {rows.map(row => <Message row={row} t={t} key={row.seq} markdown={markdown} filtering={!!term} />)}
      </div>
    </div>
  </Modal>
}
