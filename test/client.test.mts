import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import { build } from 'esbuild'
import { archiveBlocks, matches, readPage } from '../src/client/history.ts'

// Exercise the same controller as the Client build, without a DOM or a real Session.
const code = await build({ entryPoints: ['src/client/viewer.ts'], write: false, bundle: true, format: 'esm' })
const { createViewer } = await import(`data:text/javascript;base64,${Buffer.from(code.outputFiles[0].contents).toString('base64')}`)
const require = createRequire(import.meta.url)
let bundle
globalThis.window = { __ModuleLoader__: { load(registration) { bundle = registration } } }
await import('../client.js')
assert.equal(bundle.id, '@miorin/dsh-archived-session-viewer')
const plugin = bundle.factory(name => {
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return {}
  assert.ok(['react', 'react/jsx-runtime'].includes(name), name)
  return require(name)
})

function source(value) {
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    set(next) { value = next; for (const fn of listeners) fn() },
    count: () => listeners.size,
  }
}

const block = (text: string) => ({ type: 'text', text })
const record = (seq, type, data, surfaceOp = 'append') => ({ type: 'event', event: { type, data, seq, surfaceOp, time: 1000 + seq } })
const user = (seq, text) => record(seq, 'user/message', { source: { kind: 'user' }, content: [block(text)] })
const page = (records, more = false, cursor = 20) => ({ ok: true, value: { records, hasMore: more, cursor } })
const denied = { ok: false, error: { code: 'remote-access/denied' } }
const failed = { ok: false, error: { code: 'gateway/unavailable' } }

function fixture() {
  const items = ['a', 'b', 'live', 'child', 'empty'].map(id => [id, {
    id, displayTitle: id.toUpperCase(), origin: id === 'child' ? 'subagent' : 'user', blank: id === 'empty',
  }])
  const sessions = source({ byId: Object.fromEntries(items) })
  const workspaces = source({ phase: 'ready', archivedSessionIds: ['a', 'b', 'child', 'empty', 'missing'] })
  const access = source(true)
  const calls = []
  const ctx = {
    sessions: { list: sessions }, workspaces: { list: workspaces },
    remoteAccess: { source(kind, id, action) {
      assert.equal(kind, 'session'); assert.equal(action, 'session/events'); assert.ok(id)
      return access
    } },
    remote: { session: { events(request, signal) {
      const { promise, resolve, reject } = Promise.withResolvers()
      calls.push({ request, signal, resolve, reject })
      return promise
    } } },
  }
  const viewer = createViewer(ctx)
  const active = () => sessions.count() + workspaces.count() + access.count()
  return { ctx, viewer, sessions, workspaces, access, calls, active }
}

test('keeps visible text, attachments, interrupted replies and inert tool records in order', () => {
  const value = page([
    user(0, 'Question'),
    record(1, 'user/message', { source: { kind: 'agent-instructions' }, content: [block('private')] }),
    record(2, 'user/message', { source: { kind: 'user' }, content: [block('rewrite')] }, { op: 'replace' }),
    record(3, 'system/message', { message: { content: [block('system')] } }),
    record(4, 'assistant/message', { message: { content: [block('Answer'), { type: 'reasoning', text: 'private' },
      { type: 'file', attachment: { name: 'Readme.txt', path: 'private' } }, { type: 'image' }] }, interrupted: true }),
    record(5, 'assistant/attempt', { stream: [block('private')] }),
    record(6, 'tool/call', { name: 'example', arguments: '{"fixture":1}' }),
    record(7, 'tool/result', { message: { content: [block('Error')], isError: true }, meta: 'private' }),
    record(8, 'assistant/message', { message: { content: [null, 1, { type: 'text', text: 0 }] } }),
  ]).value
  const saved = structuredClone(value)
  const { entries } = readPage(value)
  assert.deepEqual(entries.map(x => x.kind), ['user', 'assistant', 'tool', 'error'])
  assert.deepEqual(entries.map(x => x.text), ['Question', 'Answer', '{"fixture":1}', 'Error'])
  assert.equal(entries[1].interrupted, true)
  assert.equal(entries[1].attachments.length, 2)
  assert.equal(matches(entries[1], 'readme'), true)
  assert.equal(matches(entries[1], 'answer'), true)
  assert.equal(matches(entries[2], 'example'), true)
  assert.doesNotMatch(JSON.stringify(entries), /private|rewrite|system/)
  assert.deepEqual(value, saved)
})

test('never fetches Markdown images or rewrites literal, inline or fenced code', () => {
  const normal = '**bold**\n\n`code`'
  const image = '![a](https://example.org/a) ![b][c] ![d]\n\n[c]: https://example.org/c'
  const code = 'if (![1].includes(x)) return false'
  assert.deepEqual(archiveBlocks(normal), [{ kind: 'markdown', text: normal }])
  for (const text of [image, `\`${code}\``, `    ${code}`, '```js\n![unclosed']) {
    assert.deepEqual(archiveBlocks(text), [{ kind: 'literal', text }])
  }
  for (const marker of ['```', '~~~~']) {
    assert.deepEqual(archiveBlocks(`${normal}\n${marker}js\n${code}\n${marker}\n${image}`), [
      { kind: 'markdown', text: normal }, { kind: 'code', text: code, lang: 'js' }, { kind: 'literal', text: image },
    ])
  }
})

test('rejects invalid, repeated and drifting page boundaries and permits empty archives', () => {
  assert.deepEqual(readPage(page([], false, -1).value).entries, [])
  assert.throws(() => readPage(page([], false, -2).value), /Invalid archive page/)
  assert.throws(() => readPage(page([], true).value), /Invalid archive page/)
  for (const seqs of [[2, 1], [3, 3], [21], [-1]]) {
    assert.throws(() => readPage(page(seqs.map(n => user(n, 'hello'))).value), /Invalid archive sequence/)
  }
  const prior = { beforeSeq: 10, throughSeq: 20 }
  assert.throws(() => readPage(page([user(10, 'repeated')]).value, prior), /Invalid archive sequence/)
  assert.throws(() => readPage(page([user(1, 'stale')], false, 22).value, prior), /Invalid archive page/)
})

test('serves only readable archived catalog sessions and watches only while open', async () => {
  const { viewer, calls, access, active, sessions } = fixture()
  for (const id of ['live', 'missing', 'child', 'empty', '', null, 10]) assert.equal(viewer.open(id), false)
  access.set(false)
  assert.equal(viewer.open('a'), false)
  assert.equal(calls.length, 0)
  assert.equal(active(), 0)
  access.set(true)
  assert.equal(viewer.open('a'), true)
  assert.equal(viewer.getSnapshot().status, 'loading')
  assert.deepEqual(calls[0].request, { address: { kind: 'session', sessionId: 'a' }, maxMessages: 50 })
  assert.equal(active(), 3)
  calls[0].resolve(page([user(1, 'only')]))
  await settle()
  assert.equal(viewer.getSnapshot().status, 'ready')
  await viewer.load()
  assert.equal(calls.length, 1)
  sessions.set({ byId: { a: { id: 'a', displayTitle: 'Renamed' } } })
  assert.equal(viewer.getSnapshot().title, 'Renamed')
  viewer.close()
  assert.equal(viewer.getSnapshot(), null)
  assert.equal(active(), 0)
})

test('native preview retains only the requested archive with both read permissions', () => {
  const { ctx, viewer, access } = fixture()
  const follow = source(false)
  const read = ctx.remoteAccess.source
  ctx.remoteAccess.source = (kind, id, action) => action === 'session/follow' ? follow : read(kind, id, action)
  const retained = []
  const reference = { release() {} }
  ctx.sessions.retain = (id, options) => { retained.push([id, options]); return reference }
  assert.equal(viewer.retainPreview('a'), undefined)
  assert.equal(viewer.open('a'), true)
  assert.equal(viewer.retainPreview('a'), undefined)
  follow.set(true)
  assert.equal(viewer.retainPreview('b'), undefined)
  assert.equal(viewer.retainPreview('a'), reference)
  reference.release()
  access.set(false)
  assert.equal(viewer.retainPreview('a'), undefined)
  viewer.dispose()
  assert.deepEqual(retained, [['a', { source: 'dsh-archived-session-viewer', facets: { conversation: true } }]])
})

test('paginates through invisible records, pins the cut and retries the failed page only', async () => {
  const { viewer, calls } = fixture()
  viewer.open('a')
  await viewer.load()
  assert.equal(calls.length, 1)
  calls[0].resolve(page([record(7, 'session/title', {}), user(9, 'new')], true))
  await settle()
  const more = viewer.load()
  assert.deepEqual(calls[1].request, { ...calls[0].request, beforeSeq: 7, throughSeq: 20 })
  calls[1].resolve(failed)
  await more
  assert.equal(viewer.getSnapshot().status, 'failed')
  assert.equal(viewer.getSnapshot().entries[0].text, 'new')
  const retry = viewer.load()
  assert.deepEqual(calls[2].request, calls[1].request)
  calls[2].resolve(page([record(5, 'turn/start', {})], true))
  await retry
  const older = viewer.load()
  assert.equal(calls[3].request.beforeSeq, 5)
  calls[3].resolve(page([user(0, 'old')]))
  await older
  assert.deepEqual(viewer.getSnapshot().entries.map(row => row.text), ['old', 'new'])
  viewer.dispose()
})

test('cancels a replaced request and discards late responses on close and disposal', async () => {
  const { viewer, calls, active } = fixture()
  viewer.open('a')
  viewer.open('b')
  assert.equal(calls[0].signal.aborted, true)
  calls[1].resolve(page([user(7, 'B')]))
  calls[0].resolve(page([user(1, 'A')]))
  await settle()
  assert.deepEqual(viewer.getSnapshot().entries.map(row => row.text), ['B'])
  viewer.open('a')
  viewer.close()
  assert.equal(calls[2].signal.aborted, true)
  calls[2].reject(new Error('aborted'))
  await settle()
  assert.equal(viewer.getSnapshot(), null)
  viewer.open('b')
  viewer.dispose()
  assert.equal(calls[3].signal.aborted, true)
  assert.equal(active(), 0)
  assert.equal(viewer.open('a'), false)
})

for (const loss of ['access', 'restored', 'missing', 'denied', 'not-found', 'pending']) {
  test(`clears loaded history and stops paging when the target is lost (${loss})`, async () => {
    const { viewer, sessions, workspaces, access, calls, active } = fixture()
    viewer.open('a')
    calls[0].resolve(page([user(1, 'private')], true))
    await settle()
    const next = viewer.load()
    if (loss === 'access') access.set(false)
    if (loss === 'restored') workspaces.set({ phase: 'ready', archivedSessionIds: [] })
    if (loss === 'pending') workspaces.set({ phase: 'pending', archivedSessionIds: ['a'] })
    if (loss === 'missing') sessions.set({ byId: {} })
    if (loss === 'not-found') calls[1].reject({ code: 'session/not-found' })
    else calls[1].resolve(loss === 'denied' ? denied : page([user(0, 'private')]))
    await next
    assert.equal(viewer.getSnapshot().status, 'unavailable')
    assert.equal(viewer.getSnapshot().title, '')
    assert.deepEqual(viewer.getSnapshot().entries, [])
    assert.equal(active(), 0)
    await viewer.load()
    assert.equal(calls.length, 2)
  })
}

test('a failed first load can retry without changing the target or page boundary', async () => {
  const { viewer, calls } = fixture()
  viewer.open('a')
  calls[0].reject(new Error('offline'))
  await settle()
  assert.equal(viewer.getSnapshot().status, 'failed')
  assert.deepEqual(viewer.getSnapshot().entries, [])
  const retry = viewer.load()
  assert.deepEqual(calls[1].request, calls[0].request)
  calls[1].resolve(page([user(0, 'recovered')]))
  await retry
  assert.equal(viewer.getSnapshot().status, 'ready')
  assert.equal(viewer.getSnapshot().entries[0].text, 'recovered')
  viewer.dispose()
})

test('the shipped Client registers and removes its menu, row, overlay, translations and service together', async () => {
  const root = new Context()
  const { ctx, calls, active } = fixture()
  const slots = new Set<string>()
  let menu, labels, mountOverlay, removeOverlay
  const services = {
    ...ctx, 'remote.session': ctx.remote.session,
    locale: { register(id, dict) { labels = dict; return () => { labels = undefined } }, bind: () => key => labels.zh[key] },
    contextMenus: { register(item) { menu = item; return () => { menu = undefined } } },
    slots: {
      inject(slot, run) {
        if (slot !== 'shell.overlay') return run()
        mountOverlay = () => { removeOverlay = run() }
        mountOverlay()
        return () => removeOverlay()
      },
      register({ name }) { slots.add(name); return () => slots.delete(name) },
    },
  }
  try {
    for (const [key, service] of Object.entries(services)) root.provide(key, service)
    const capability = () => root.get('miorinArchivedSessionViewer')
    assert.equal(capability(), undefined)
    for (let round = 0; round < 2; round++) {
      const fiber = await root.plugin(plugin)
      const api = capability()
      assert.deepEqual(Object.keys(api), ['open'])
      assert.equal(Object.keys(labels).length, 8)
      assert.deepEqual(slots, new Set([
        'shell.overlay', 'archivedSessionViewer.conversation', 'sidebar.workspaces.session.row.action', 'contextMenu.icon',
      ]))
      assert.deepEqual(menu.resolve({ sessionId: 'live' }), [])
      const [item] = menu.resolve({ sessionId: 'a' })
      assert.equal(item.label, '查看归档会话')
      item.run()
      assert.equal(calls.at(-1).request.address.sessionId, 'a')
      removeOverlay()
      assert.equal(capability(), undefined)
      assert.equal(slots.size, 0)
      assert.equal(menu, undefined)
      assert.equal(calls.at(-1).signal.aborted, true)
      assert.equal(active(), 0)
      mountOverlay()
      assert.equal(api.open('a'), false)
      const next = capability()
      assert.equal(next.open('b'), true)
      await fiber.dispose()
      assert.equal(capability(), undefined)
      assert.equal(calls.at(-1).signal.aborted, true)
      assert.equal(next.open('b'), false)
      assert.equal(active(), 0)
      assert.equal(menu, undefined)
      assert.equal(labels, undefined)
      assert.equal(slots.size, 0)
    }
  } finally { await root.fiber.dispose() }
})
