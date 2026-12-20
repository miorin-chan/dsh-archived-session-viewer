import type { SessionEventsPage, SessionPageRequest, SessionWireEvent } from '@deepseek-ai/dsh-api-session-controller/types'

export type Entry = {
  seq: number
  time: number
  kind: 'user' | 'assistant' | 'tool' | 'result' | 'error'
  text: string
  attachments: { kind: 'file' | 'image'; name?: string }[]
  name?: string
  interrupted?: boolean
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Only retain visible message blocks. In particular, user-role injections, context rewrites,
// attempts, reasoning, streams and opaque tool metadata are never rendered or searched.
function entry({ type, seq, time, data, surfaceOp }: SessionWireEvent): Entry | undefined {
  if (!record(data)) return
  if (type === 'tool/call' && typeof data.name === 'string' && typeof data.arguments === 'string') {
    return { seq, time, kind: 'tool', name: data.name, text: data.arguments, attachments: [] }
  }
  if (surfaceOp !== 'append') return
  const message = type === 'user/message' ? data : data.message
  if (!record(message) || !Array.isArray(message.content)) return
  let kind: Entry['kind']
  if (type === 'user/message' && record(message.source) && message.source.kind === 'user') kind = 'user'
  else if (type === 'assistant/message') kind = 'assistant'
  else if (type === 'tool/result') kind = message.isError === true ? 'error' : 'result'
  else return

  const attachments: Entry['attachments'] = []
  const parts: string[] = []
  for (const block of message.content) {
    if (!record(block)) continue
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
    if (block.type === 'file' || block.type === 'image') {
      const name = record(block.attachment) ? block.attachment.name : undefined
      attachments.push({ kind: block.type, name: typeof name === 'string' ? name : undefined })
    }
  }
  const text = parts.join('')
  const interrupted = kind === 'assistant' && data.interrupted === true
  if (!text.trim() && !attachments.length && !interrupted) return
  return { seq, time, kind, text, attachments, interrupted }
}

export type Boundary = Required<Pick<SessionPageRequest, 'throughSeq' | 'beforeSeq'>>

/** Keep the raw boundary even when every event on a page was hidden. */
export function readPage(page: SessionEventsPage, prior?: Boundary) {
  const { records, cursor, hasMore } = page
  if (!Number.isSafeInteger(cursor) || cursor < -1 || (prior && cursor !== prior.throughSeq)
    || typeof hasMore !== 'boolean' || !Array.isArray(records) || (!records.length && hasMore)) {
    throw new Error('Invalid archive page')
  }
  const entries: Entry[] = []
  let last = -1
  for (const { event } of records) {
    if (!Number.isSafeInteger(event.seq) || event.seq <= last || event.seq > cursor
      || (prior && event.seq >= prior.beforeSeq)) throw new Error('Invalid archive sequence')
    last = event.seq
    const row = entry(event)
    if (row) entries.push(row)
  }
  const earlier = hasMore ? { throughSeq: cursor, beforeSeq: records[0].event.seq } : undefined
  return { entries, earlier }
}

type Block = { kind: 'markdown' | 'literal'; text: string } | { kind: 'code'; lang: string; text: string }

// MarkdownText loads absolute images, including reference-style images. Never send a possible
// image opener to it. Fall back to verbatim text while keeping top-level code fences copyable.
export function archiveBlocks(text: string): Block[] {
  if (!text.includes('![')) return [{ kind: 'markdown', text }]
  const blocks: Block[] = []
  function prose(value: string) {
    if (value) blocks.push({ kind: value.includes('![') ? 'literal' : 'markdown', text: value })
  }
  const lines = text.split(/\r?\n/u)
  let start = 0
  for (let i = 0; i < lines.length; i++) {
    const marker = /^(`{3,}|~{3,})/u.exec(lines[i])?.[0]
    if (!marker) continue
    const info = lines[i].slice(marker.length).trim()
    if (marker[0] === '`' && info.includes('`')) continue
    const lang = info.split(/\s/u, 1)[0]
    const end = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`, 'u')
    let j = i + 1
    while (j < lines.length && !end.test(lines[j])) j++
    if (j === lines.length) break
    prose(lines.slice(start, i).join('\n'))
    blocks.push({ kind: 'code', lang, text: lines.slice(i + 1, j).join('\n') })
    start = j + 1
    i = j
  }
  prose(lines.slice(start).join('\n'))
  return blocks
}

export function matches(row: Entry, needle: string): boolean {
  return [row.text, row.name, ...row.attachments.map(item => item.name)]
    .some(text => text?.toLowerCase().includes(needle))
}
