import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import { build } from 'esbuild'
import { allowed, archiveEvents, control, inLayer, OPEN_LAYER, PLUGIN_ANCHOR, readingControls, SAFE, SELF, sidebarOnly, WEB_LINK } from '../src/client/controls.ts'

// Exercise the same controller as the Client build without a DOM or a real Session.
const code = await build({ entryPoints: ['src/client/viewer.ts'], write: false, bundle: true, format: 'esm' })
const { createViewer, PANEL } = await import(`data:text/javascript;base64,${Buffer.from(code.outputFiles[0].contents).toString('base64')}`)
const require = createRequire(import.meta.url)
const modules = new Map()
globalThis.window = { __ModuleLoader__: { load({ id, factory }) { modules.set(id, factory) } } }
await import('@deepseek-ai/dsh-client-ui-slots/client')
await import('../client.js')
const { SlotCore } = modules.get('@deepseek-ai/dsh-client-ui-slots')(require)
const plugin = modules.get('@miorin/dsh-archived-session-viewer')(name => {
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return {
    Tooltip: 'tooltip', Button: 'button', Tag: 'span', IconEyeOutlineRegular: 'svg', IconChevronLeftOutlineRegular: 'svg',
  }
  if (name === 'react') return { ...require(name), useSyncExternalStore: (_, getSnapshot) => getSnapshot() }
  assert.equal(name, 'react/jsx-runtime')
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

function blocks() {
  const stores = new Map()
  const storeFor = id => {
    if (!stores.has(id)) stores.set(id, source(undefined))
    return stores.get(id)
  }
  return { storeFor, set: (id, block) => storeFor(id).set(block), forget: id => stores.delete(id) }
}

function fixture({ blockReason = restorable => restorable ? 'restore' : 'read' } = {}) {
  const origins = { child: 'subagent', side: 'side', b: 'rewind' }
  const items = ['a', 'b', 'live', 'child', 'side', 'empty'].map(id => [id, {
    id, displayTitle: id.toUpperCase(), origin: origins[id], blank: id === 'empty',
  }])
  const sessions = source({ byId: Object.fromEntries(items), currentId: 'live' })
  const workspaces = source({ phase: 'ready', archivedSessionIds: ['a', 'b', 'child', 'side', 'empty', 'missing'] })
  const read = source(true)
  const follow = source(true)
  const unarchive = source(true)
  const panel = source({ activePanelId: null })
  const available = new Set([PANEL, 'settings', null])
  const calls = []
  const restores = []
  const opened = []
  const ctx = {
    layout: {
      panelInfo: panel,
      selectPanel(activePanelId) {
        if (!available.has(activePanelId)) throw new Error('Unregistered panel')
        panel.set({ activePanelId })
      },
    },
    sessions: {
      list: sessions,
      retain(id, options) {
        const { promise, resolve, reject } = Promise.withResolvers()
        const reference = {
          sessionId: id, ready: promise, releases: 0,
          release() {
            assert.equal(++reference.releases, 1)
            sessions.set(sessions.getSnapshot())
          },
        }
        const finish = (openState = 'open') => resolve({ session: { getSnapshot() {
          assert.equal(reference.releases, 0, 'a released binding cannot be read')
          return { openState }
        } } })
        calls.push({ id, options, reference, finish, reject })
        return reference
      },
    },
    workspaces: { list: workspaces },
    remoteAccess: { source(kind, id, action) {
      assert.equal(kind, 'session')
      assert.ok(id)
      if (action === 'session/events') return read
      if (action === 'workspace/unarchiveSession') return unarchive
      assert.equal(action, 'session/follow')
      return follow
    } },
    conversation: { blocks: blocks() },
    uiWorkspace: {
      unarchiveSession(id) {
        const { promise, resolve, reject } = Promise.withResolvers()
        restores.push({ id, resolve, reject })
        return promise
      },
      openSession(id) {
        opened.push(id)
        ctx.layout.selectPanel(null)
      },
    },
  }
  const viewer = createViewer(ctx, { blockReason })
  const active = () => [sessions, workspaces, read, follow, unarchive, panel].reduce((n, s) => n + s.count(), 0)
  const current = () => panel.getSnapshot().activePanelId
  const block = id => ctx.conversation.blocks.storeFor(id).getSnapshot()
  return {
    ctx, viewer, sessions, workspaces, read, follow, unarchive, calls, restores, opened, active, current, available, block,
  }
}

async function opened(setup = fixture()) {
  setup.viewer.open('a')
  setup.calls[0].finish()
  await settle()
  assert.equal(setup.viewer.getSnapshot().status, 'open')
  return setup
}

test('only eligible archives can replace the central panel', () => {
  const { viewer, calls, read, follow, workspaces, active, current, available } = fixture()
  for (const id of ['live', 'missing', 'child', 'side', 'empty', '', null, 10]) assert.equal(viewer.open(id), false)
  for (const permission of [read, follow]) {
    permission.set(false)
    assert.equal(viewer.open('a'), false)
    permission.set(true)
  }
  const ready = workspaces.getSnapshot()
  workspaces.set({ ...ready, phase: 'pending' })
  assert.equal(viewer.open('a'), false)
  workspaces.set(ready)
  available.delete(PANEL)
  assert.equal(viewer.open('a'), false)
  assert.equal(current(), null)
  assert.equal(active(), 0)
  assert.equal(calls.length, 0)
  assert.equal(viewer.viewing.getSnapshot(), null)
  available.add(PANEL)
  assert.equal(viewer.open('a'), true)
  assert.equal(current(), PANEL)
  assert.equal(viewer.open('live'), false)
  assert.equal(viewer.getSnapshot().id, 'a')
  viewer.dispose()
})

test('the list sees only committed IDs across loading, failure, retry, rename and handoff', async () => {
  const { viewer, calls, sessions, active } = fixture()
  const { getSnapshot, subscribe } = viewer.viewing
  assert.equal(getSnapshot(), null)
  const changes = []
  const stop = subscribe(() => changes.push(getSnapshot()))
  assert.equal(active(), 0)
  assert.equal(viewer.open('a'), true)
  assert.equal(getSnapshot(), 'a')
  calls[0].reject(new Error('offline'))
  await settle()
  assert.equal(getSnapshot(), 'a')
  assert.equal(viewer.open('a'), true)
  calls[1].finish()
  await settle()
  const { byId } = sessions.getSnapshot()
  sessions.set({ ...sessions.getSnapshot(), byId: { ...byId, a: { ...byId.a, displayTitle: 'Renamed' } } })
  assert.equal(viewer.open('side'), false)
  assert.equal(getSnapshot(), 'a')
  assert.deepEqual(changes, ['a'])

  const duringRelease = []
  const off = sessions.subscribe(() => duringRelease.push(getSnapshot()))
  assert.equal(viewer.open('b'), true)
  off()
  assert.deepEqual(duringRelease, ['a'])
  assert.equal(getSnapshot(), 'b')
  assert.deepEqual(changes, ['a', 'b'])
  stop()
  assert.equal(active(), 6)
  const next = []
  const unsubscribe = subscribe(() => next.push(getSnapshot()))
  assert.equal(getSnapshot(), 'b')
  assert.deepEqual(calls.map(call => call.reference.releases), [1, 1, 0])
  viewer.back()
  calls[2].finish()
  await settle()
  assert.deepEqual(changes, ['a', 'b'])
  assert.deepEqual(next, [null])
  assert.equal(active(), 0)
  assert.equal(calls[2].reference.releases, 1)
  unsubscribe()
})

test('opening the same archive reuses its binding and preserves the current conversation', async () => {
  const { viewer, sessions, calls, active, current } = fixture()
  const updates = []
  const unsubscribe = viewer.subscribe(() => updates.push(viewer.getSnapshot()?.status))
  assert.equal(viewer.open('a'), true)
  assert.equal(viewer.open('a'), true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].id, 'a')
  assert.deepEqual(calls[0].options, { source: 'dsh-archived-session-viewer', facets: { conversation: true } })
  assert.equal(viewer.getSnapshot().status, 'loading')
  assert.equal(active(), 6)
  calls[0].finish()
  await settle()
  assert.equal(viewer.getSnapshot().reference, calls[0].reference)
  assert.equal(viewer.open('a'), true)
  assert.equal(calls.length, 1)
  const { byId } = sessions.getSnapshot()
  sessions.set({ ...sessions.getSnapshot(), byId: { ...byId, a: { ...byId.a, displayTitle: 'Renamed' } } })
  assert.equal(viewer.getSnapshot().title, 'Renamed')
  assert.equal(sessions.getSnapshot().currentId, 'live')
  viewer.back()
  assert.equal(current(), null)
  assert.equal(active(), 0)
  assert.equal(calls[0].reference.releases, 1)
  assert.deepEqual(updates, ['loading', 'open', 'open', undefined])
  unsubscribe()
})

test('switching A → B → A ignores late completion and returns to the original panel', async () => {
  const { viewer, ctx, calls, current, active } = fixture()
  ctx.layout.selectPanel('settings')
  for (const id of ['a', 'b', 'a']) assert.equal(viewer.open(id), true)
  assert.deepEqual(calls.map(c => c.reference.releases), [1, 1, 0])
  calls[0].finish()
  calls[1].reject(new Error('cancelled'))
  await settle()
  assert.equal(viewer.getSnapshot().status, 'loading')
  calls[2].finish()
  await settle()
  assert.equal(viewer.getSnapshot().reference, calls[2].reference)
  viewer.back()
  assert.equal(current(), 'settings')
  assert.equal(calls[2].reference.releases, 1)
  assert.equal(active(), 0)
})

test('native navigation away releases the reference and wins over late responses and teardown', async () => {
  const { viewer, ctx, calls, current, active } = fixture()
  viewer.open('a')
  ctx.layout.selectPanel('settings')
  assert.equal(calls[0].reference.releases, 1)
  assert.equal(viewer.getSnapshot(), null)
  assert.equal(viewer.viewing.getSnapshot(), null)
  assert.equal(active(), 0)
  calls[0].finish()
  await settle()
  viewer.retry()
  viewer.back()
  viewer.dispose()
  assert.equal(viewer.open('a'), false)
  assert.equal(calls.length, 1)
  assert.equal(current(), 'settings')
})

test('disabling the viewer returns to the conversation when the previous panel has gone', () => {
  const { viewer, ctx, available, calls, active, current } = fixture()
  ctx.layout.selectPanel('settings')
  viewer.open('a')
  available.delete('settings')
  viewer.dispose()
  assert.equal(current(), null)
  assert.equal(active(), 0)
  assert.equal(calls[0].reference.releases, 1)
})

test('a permission withdrawn while opening precludes a late binding even after it is restored', async () => {
  const { viewer, follow, calls, active } = fixture()
  viewer.open('a')
  follow.set(false)
  assert.equal(viewer.viewing.getSnapshot(), null)
  follow.set(true)
  calls[0].finish()
  await settle()
  assert.equal(viewer.getSnapshot(), null)
  assert.equal(calls[0].reference.releases, 1)
  assert.equal(active(), 0)
  assert.equal(viewer.open('a'), true)
  assert.equal(calls.length, 2)
  viewer.dispose()
})

for (const mode of ['throw', 'return']) {
  test(`a permission revoked inside retain keeps the archive out of the list (${mode})`, async () => {
    const { ctx, viewer, read, active, calls } = fixture()
    const ids = []
    const retain = ctx.sessions.retain
    viewer.viewing.subscribe(() => ids.push(viewer.viewing.getSnapshot()))
    ctx.sessions.retain = (...args) => {
      read.set(false)
      if (mode === 'throw') throw new Error('denied')
      return retain(...args)
    }
    assert.equal(viewer.open('a'), false)
    if (mode === 'return') {
      assert.equal(calls[0].reference.releases, 1)
      calls[0].reject(new Error('cancelled'))
      await settle()
    }
    assert.equal(viewer.getSnapshot(), null)
    assert.deepEqual(ids, [])
    assert.equal(active(), 0)
    viewer.dispose()
  })
}

for (const loss of ['read', 'follow', 'restored', 'missing', 'side', 'pending']) {
  test(`withdraws a visible archive on ${loss} and stops observing it`, async () => {
    const { viewer, sessions, workspaces, read, follow, calls, active, current } = fixture()
    const ids = []
    const stop = viewer.viewing.subscribe(() => ids.push(viewer.viewing.getSnapshot()))
    viewer.open('a')
    calls[0].finish()
    await settle()
    assert.equal(viewer.getSnapshot().status, 'open')
    if (loss === 'read') read.set(false)
    if (loss === 'follow') follow.set(false)
    if (loss === 'restored') workspaces.set({ phase: 'ready', archivedSessionIds: [] })
    if (loss === 'pending') workspaces.set({ phase: 'pending', archivedSessionIds: ['a'] })
    if (loss === 'missing') sessions.set({ byId: {} })
    if (loss === 'side') sessions.set({ byId: { a: { ...sessions.getSnapshot().byId.a, origin: 'side' } } })
    assert.equal(viewer.getSnapshot(), null)
    assert.equal(viewer.open('a'), false)
    assert.deepEqual(ids, ['a', null])
    stop()
    assert.equal(calls[0].reference.releases, 1)
    assert.equal(active(), 0)
    viewer.back()
    assert.equal(current(), null)
  })
}

for (const mode of ['throw', 'reject', 'error']) {
  test(`allows retry after a native opening failure (${mode})`, async () => {
    const { viewer, ctx, calls, active } = fixture()
    const retain = ctx.sessions.retain
    if (mode === 'throw') ctx.sessions.retain = () => { throw new Error('offline') }
    assert.equal(viewer.open('a'), true)
    if (mode === 'reject') calls[0].reject(new Error('offline'))
    if (mode === 'error') calls[0].finish('error')
    await settle()
    assert.equal(viewer.getSnapshot().status, 'failed')
    assert.equal(viewer.viewing.getSnapshot(), 'a')
    assert.equal(viewer.getSnapshot().reference, undefined)
    if (mode !== 'throw') assert.equal(calls[0].reference.releases, 1)
    ctx.sessions.retain = retain
    viewer.retry()
    viewer.retry()
    assert.equal(calls.length, mode === 'throw' ? 1 : 2)
    calls.at(-1).finish()
    await settle()
    assert.equal(viewer.getSnapshot().status, 'open')
    assert.equal(viewer.viewing.getSnapshot(), 'a')
    viewer.dispose()
    assert.equal(viewer.viewing.getSnapshot(), null)
    assert.equal(calls.at(-1).reference.releases, 1)
    assert.equal(active(), 0)
  })
}

// Only the selectors the guards ask about; the stylesheet's own matching is checked in the running page.
function node(attrs = {}, parent = null, { reading = false, isControl = false, sidebar = false } = {}) {
  const el = {
    parentElement: parent,
    matches(selector) {
      if (selector === SAFE) return 'data-archive-safe' in attrs
      if (selector === PLUGIN_ANCHOR) {
        return 'data-plugin' in attrs && !attrs['data-plugin'].startsWith('@deepseek-ai/') && attrs['data-plugin'] !== SELF
      }
      if (selector === readingControls) return reading
      if (selector === control) return isControl
      if (selector === sidebarOnly) return sidebar
      if (selector === WEB_LINK) return 'target' in attrs
      if (selector === OPEN_LAYER) return attrs['aria-expanded'] === 'true' || attrs.role === 'dialog'
      throw new Error(`unexpected selector ${selector}`)
    },
    closest(selector) {
      for (let at = el; at !== null; at = at.parentElement) if (at.matches(selector)) return at
      return null
    },
    contains(other) {
      for (let at = other; at; at = at.parentElement) if (at === el) return true
      return false
    },
  }
  return el
}

// The viewer's own anchor sits between the guarded root and the native transcript, as in DSH 0.3.0-rc.4.
function transcript() {
  const root = node({})
  const views = node({ 'data-plugin': SELF }, root)
  const chat = node({ 'data-plugin': '@deepseek-ai/dsh-client-ui-chat' }, views)
  const button = (parent, reading = true) => node({}, parent, { reading, isControl: true })
  const plugin = name => node({ 'data-plugin': name }, chat)
  return { root, chat, button, plugin }
}

test('the viewer recognizes its own slot anchor by its package name', async () => {
  const { name } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(SELF, name)
})

test('native reading controls and vouched plugin controls act; other controls stay inert', () => {
  const { root, chat, button, plugin } = transcript()
  assert.equal(allowed(button(chat), root), true)
  assert.equal(allowed(button(chat, false), root), false, 'a native control outside the reading list')
  // A plugin button in the action row matches the row's location but belongs to the plugin.
  assert.equal(allowed(button(plugin('@miorin/dsh-session-rewind')), root), false)
  assert.equal(allowed(button(node({ 'data-archive-safe': '' }, plugin('@miorin/dsh-session-mention')), false), root), true)
  assert.equal(allowed(button(node({ 'data-archive-safe': '' }, chat), false), root), true, 'a portaled card outside its anchor')
  assert.equal(allowed(button(plugin('')), root), false, 'a crashed entry')
  // A file link needs the right sidebar the archive lacks, in native text and in a vouched plugin card alike.
  assert.equal(allowed(node({}, chat, { reading: true, isControl: true, sidebar: true }), root), false)
  const card = node({ 'data-archive-safe': '' }, plugin('@miorin/dsh-message-translate'))
  assert.equal(allowed(node({}, card, { isControl: true, sidebar: true }), root), false)
  assert.equal(allowed(button(node({ 'data-plugin': '@deepseek-ai/dsh-client-ui-tools' }, plugin('@miorin/x'))), root), false,
    'native markup a plugin renders stays the plugin’s')
})

test('the transcript guards pass reading gestures and block writing ones', () => {
  const { root, chat, button, plugin } = transcript()
  const live = button(chat)
  const inert = button(plugin('@miorin/dsh-next-actions'))
  const text = node({}, chat)
  function blocked(name, target, keys = {}) {
    const event = {
      target, currentTarget: root, prevented: false, stopped: false, nativeEvent: {}, ...keys,
      preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true },
    }
    archiveEvents[name](event)
    return event
  }
  for (const name of ['onClickCapture', 'onAuxClickCapture', 'onContextMenuCapture']) {
    assert.equal(blocked(name, live).prevented, false)
    assert.equal(blocked(name, inert).prevented, true)
    assert.equal(blocked(name, inert).stopped, true)
  }
  assert.equal(blocked('onContextMenuCapture', text).prevented, true, 'selection gestures stay with the archive')
  assert.deepEqual([blocked('onPointerDownCapture', inert).prevented, blocked('onPointerDownCapture', inert).stopped], [false, true])
  assert.equal(blocked('onPointerDownCapture', live).stopped, false)
  for (const keys of [{ key: 'Enter' }, { key: ' ' }, { key: 'ContextMenu' }, { key: 'F10', shiftKey: true }]) {
    assert.equal(blocked('onKeyDownCapture', live, keys).prevented, false)
    assert.equal(blocked('onKeyDownCapture', inert, keys).prevented, true)
  }
  for (const key of ['a', 'c', 'f']) assert.equal(blocked('onKeyDownCapture', text, { key, metaKey: true }).prevented, false)
  for (const key of ['Tab', 'Escape', 'PageUp']) assert.equal(blocked('onKeyDownCapture', text, { key }).prevented, false)
  for (const keys of [{ key: 'v', metaKey: true }, { key: 'Enter', ctrlKey: true }, { key: 'x' }, { key: 'F10' }]) {
    assert.equal(blocked('onKeyDownCapture', live, keys).prevented, true)
  }
  for (const name of ['onPasteCapture', 'onCutCapture', 'onBeforeInputCapture', 'onDropCapture', 'onDragOverCapture', 'onSubmitCapture']) {
    assert.equal(blocked(name, live).prevented, true)
  }
  assert.equal(archiveEvents.onDragStartCapture, undefined, 'dragging an image or text out stays native')
  // A web link skips the host handler, which may target the missing right sidebar, and keeps its default.
  const web = node({ target: '_blank' }, chat, { reading: true, isControl: true })
  assert.deepEqual([blocked('onClickCapture', web).prevented, blocked('onClickCapture', web).stopped], [false, true])
  assert.equal(blocked('onClickCapture', live).stopped, false, 'other controls keep their own handler')
  assert.equal(blocked('onClickCapture', undefined).prevented, true)
})

test('Escape belongs to an open dialog or expanded control before it leaves the archive', () => {
  const { chat } = transcript()
  assert.equal(inLayer(node({ 'aria-expanded': 'true' }, chat)), true)
  assert.equal(inLayer(node({}, node({ role: 'dialog' }, chat))), true, 'focus inside a portaled dialog')
  assert.equal(inLayer(node({ 'aria-expanded': 'false' }, chat)), false)
  assert.equal(inLayer(chat), false)
  assert.equal(inLayer(null), false)
})

test('restoring keeps the archive on screen, then hands it to the main conversation', async () => {
  const setup = await opened()
  const { viewer, workspaces, restores, calls, block, current, active } = setup
  assert.deepEqual(block('a'), { reason: 'restore' })
  assert.equal(viewer.getSnapshot().restorable, true)
  const result = viewer.restore()
  assert.equal(viewer.getSnapshot().restoring, true)
  assert.equal(await viewer.restore(), 'ignored')
  assert.deepEqual(restores.map(r => r.id), ['a'])
  workspaces.set({ phase: 'ready', archivedSessionIds: ['b'] })
  assert.equal(viewer.getSnapshot().id, 'a', 'no unavailable flash before the handoff')
  assert.equal(viewer.viewing.getSnapshot(), 'a')
  restores[0].resolve()
  assert.equal(await result, 'restored')
  assert.deepEqual(setup.opened, ['a'])
  assert.equal(current(), null)
  assert.equal(viewer.getSnapshot(), null)
  assert.equal(viewer.viewing.getSnapshot(), null)
  assert.equal(block('a'), undefined, 'the main composer is writable again')
  assert.equal(calls[0].reference.releases, 1)
  assert.equal(active(), 0)
  assert.equal(viewer.open('a'), false)
})

test('a failed unarchive keeps the archive and allows another attempt', async () => {
  const { viewer, restores, block, ...setup } = await opened()
  const result = viewer.restore()
  restores[0].reject(new Error('denied'))
  assert.equal(await result, 'failed')
  assert.equal(viewer.getSnapshot().status, 'open')
  assert.equal(viewer.getSnapshot().restoring, false)
  assert.deepEqual(block('a'), { reason: 'restore' })
  assert.deepEqual(setup.opened, [])
  void viewer.restore()
  assert.equal(restores.length, 2)
  viewer.dispose()
  assert.equal(block('a'), undefined)
})

test('leaving the archive while it unarchives keeps the new navigation', async () => {
  const { viewer, ctx, restores, workspaces, current, ...setup } = await opened()
  const result = viewer.restore()
  ctx.layout.selectPanel('settings')
  assert.equal(viewer.getSnapshot(), null)
  workspaces.set({ phase: 'ready', archivedSessionIds: ['b'] })
  restores[0].resolve()
  assert.equal(await result, 'restored')
  assert.deepEqual(setup.opened, [])
  assert.equal(current(), 'settings')
})

test('without the unarchive permission the composer stays read only', async () => {
  const setup = fixture()
  setup.unarchive.set(false)
  const { viewer, unarchive, restores, block } = await opened(setup)
  assert.equal(viewer.getSnapshot().restorable, false)
  assert.deepEqual(block('a'), { reason: 'read' })
  assert.equal(await viewer.restore(), 'ignored')
  assert.equal(restores.length, 0)
  unarchive.set(true)
  assert.equal(viewer.getSnapshot().restorable, true)
  assert.deepEqual(block('a'), { reason: 'restore' })
  unarchive.set(false)
  assert.deepEqual(block('a'), { reason: 'read' })
  viewer.dispose()
})

test('the composer block follows the open archive and leaves other blocks alone', async () => {
  let language = 'en'
  const setup = fixture({ blockReason: restorable => `${language}:${restorable}` })
  const { viewer, ctx, calls, sessions, block } = setup
  const other = { reason: 'model missing' }
  ctx.conversation.blocks.set('b', other)
  viewer.open('a')
  assert.equal(block('a'), undefined, 'no block while loading')
  assert.equal(await viewer.restore(), 'ignored')
  calls[0].finish()
  await settle()
  assert.deepEqual(block('a'), { reason: 'en:true' })
  language = 'zh'
  sessions.set(sessions.getSnapshot())
  assert.deepEqual(block('a'), { reason: 'zh:true' })
  viewer.open('b')
  assert.equal(block('a'), undefined)
  calls[1].finish()
  await settle()
  assert.equal(block('b'), other, 'another feature’s block stays in place')
  viewer.open('a')
  calls[2].finish()
  await settle()
  const theirs = { reason: 'replaced' }
  ctx.conversation.blocks.set('a', theirs)
  viewer.dispose()
  assert.equal(block('a'), theirs)
  assert.equal(block('b'), other)
})

test('the shipped Client keeps the menu and service without sidebar discovery APIs', async () => {
  const root = new Context()
  const { ctx, calls, active, current, follow } = fixture()
  const slots = new Map()
  let language = 'zh'
  let menu, labels, mountMain, removeMain
  const services = {
    ...ctx,
    locale: {
      register(id, dict) { labels = dict; return () => { labels = undefined } }, bind: () => key => labels[language][key],
      subscribe: () => () => {},
    },
    contextMenus: { register(item) { menu = item; return () => { menu = undefined } } },
    slots: {
      inject(slot, run) {
        if (slot !== 'main') return run()
        mountMain = () => { removeMain = run() }
        mountMain()
        return () => removeMain()
      },
      register(spec, render) { slots.set(spec.name, { spec, render }); return () => slots.delete(spec.name) },
    },
  }
  try {
    for (const [key, service] of Object.entries(services)) root.provide(key, service)
    const capability = () => root.get('miorinArchivedSessionViewer')
    assert.equal(capability(), undefined)
    for (let round = 0; round < 2; round++) {
      const fiber = await root.plugin(plugin)
      const api = capability()
      assert.deepEqual(Object.keys(api).sort(), ['open', 'viewLabel', 'viewing'])
      assert.deepEqual(Object.keys(api.viewing).sort(), ['getSnapshot', 'subscribe'])
      assert.equal(api.viewing.getSnapshot(), null)
      const ids = []
      api.viewing.subscribe(() => ids.push(api.viewing.getSnapshot()))
      assert.deepEqual(Object.keys(labels).sort(), ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh'])
      for (const [locale, dict] of Object.entries(labels)) {
        language = locale
        assert.deepEqual(Object.keys(dict), Object.keys(labels.en))
        assert.ok(dict.searchTimedOut)
        assert.ok(dict.viewHint)
        assert.equal(api.viewLabel(), dict.viewHint)
        assert.equal(menu.resolve({ sessionId: 'a' })[0].label, dict.view)
      }
      language = 'zh'
      const chat = 'archivedSessionViewer.conversation'
      assert.equal(api.viewLabel(), '已归档 · 可只读查看')
      assert.deepEqual([...slots.keys()], ['main', chat, 'conversation.input.overlay', 'contextMenu.icon'])
      assert.equal(slots.get('main').spec.key, PANEL)
      assert.deepEqual(slots.get('main').spec.children[chat], { kind: 'single', scope: 'session' })
      assert.equal(slots.get('contextMenu.icon').spec.key, PANEL)
      assert.equal(menu.id, PANEL)
      const t = key => labels.zh[key]
      for (const sessionId of ['live', 'child', 'side', 'empty', 'missing']) {
        assert.deepEqual(menu.resolve({ sessionId }), [])
      }
      follow.set(false)
      assert.deepEqual(menu.resolve({ sessionId: 'a' }), [])
      assert.ok(menu.observe({ sessionId: 'a' }).includes(follow))
      assert.equal(api.open('a'), false)
      assert.deepEqual(ids, [])
      follow.set(true)
      assert.equal(api.open('a'), true)
      assert.equal(current(), PANEL)
      assert.equal(calls.at(-1).id, 'a')
      assert.equal(api.viewing.getSnapshot(), 'a')
      const [item] = menu.resolve({ sessionId: 'b' })
      assert.equal(item.label, '查看归档会话')
      item.run()
      assert.equal(calls.at(-1).id, 'b')
      assert.equal(calls.at(-2).reference.releases, 1)
      assert.equal(api.viewing.getSnapshot(), 'b')
      const main = slots.get('main').render({
        t, SessionProvider: 'session-provider', renderSlot: (name, props) => [name, props.target],
      })
      const binding = () => main.type(main.props).props.children.find(child => child?.type === 'session-provider')
      assert.equal(binding(), undefined)
      calls.at(-1).finish()
      await settle()
      assert.equal(binding().props.session, calls.at(-1).reference)
      assert.deepEqual(binding().props.children, [chat, 'b'])
      const render = slots.get(chat).render
      let factories = 0
      const props = {
        target: 'b', sessionId: 'b', t, failure: 'failed', useSession: pick => pick({ openState: 'open' }),
        renderFactorySlot(name, options, { slots }) {
          factories++
          assert.equal(name, 'conversation.content')
          assert.equal(options.hero, false)
          assert.equal(options.variant, 'embedded')
          return slots.views({ renderSlot: (name, props) => [name, props] })
        },
      }
      assert.equal(render({ ...props, sessionId: 'live' }), 'failed')
      assert.equal(render({ ...props, useSession: () => 'error' }), 'failed')
      assert.deepEqual(render(props).props.children, ['conversation.session', { view: 'chat' }])
      assert.equal(factories, 1)
      removeMain()
      assert.deepEqual(ids, ['a', 'b', null])
      assert.equal(api.viewing.getSnapshot(), null)
      assert.equal(capability(), undefined)
      assert.equal(slots.size, 0)
      assert.equal(menu, undefined)
      assert.equal(current(), null)
      assert.equal(calls.at(-1).reference.releases, 1)
      assert.equal(active(), 0)
      mountMain()
      assert.equal(api.open('a'), false)
      const next = capability()
      assert.notEqual(next, api)
      assert.equal(next.viewing.getSnapshot(), null)
      assert.equal(next.open('b'), true)
      assert.equal(next.viewing.getSnapshot(), 'b')
      await fiber.dispose()
      assert.equal(capability(), undefined)
      assert.equal(next.viewing.getSnapshot(), null)
      assert.deepEqual(ids, ['a', 'b', null])
      assert.equal(calls.at(-1).reference.releases, 1)
      assert.equal(next.open('b'), false)
      assert.equal(active(), 0)
      assert.equal(menu, undefined)
      assert.equal(labels, undefined)
      assert.equal(slots.size, 0)
    }
  } finally { await root.fiber.dispose() }
})

test('the shipped Client keeps one panel while the sidebar arrives, changes provider and disappears', async () => {
  const root = new Context()
  const { ctx, calls, active, current } = fixture()
  const slots = new SlotCore()
  const browser = 'sidebar.workspaces'
  const action = 'sidebar.workspaces.session.row.action'
  const mirror = `dsh-session-list.archive.${action}`
  const single = { kind: 'single', scope: 'root' }
  const keyed = { kind: 'keyed', scope: 'root' }
  const list = { kind: 'list', scope: 'root' }
  const shell = slots.register({ name: 'root', children: { main: keyed, [browser]: single, 'contextMenu.icon': keyed } }, () => null)
  // SlotCore supplies the host's real priority, collision and child lifetime rules.
  // Adapt only the renderer's declaration-scoped injection method for the fixture.
  slots.inject = (name, mount) => {
    let remove
    function sync() {
      remove?.()
      remove = slots.spec(name) && mount()
    }
    const stop = slots.subscribeDeclaration(name, sync)
    sync()
    return () => { stop(); remove?.() }
  }
  const actions = Object.fromEntries([
    'settleWorkspaceAction', 'startSession', 'open', 'searchSessions', 'requestSessionRename', 'notifyArchivedNotOpenable',
    'renameWorkspace', 'deleteWorkspace', 'insertWorkspaceBefore', 'unarchiveSession', 'createWorkspace',
    'requestSearch', 'requestAddWorkspace', 'closeAddWorkspace', 'setDirectoryBusy',
  ].map(name => [name, () => {}]))
  const hooks = Object.fromEntries([
    'workspaceActionRequest', 'contextMenuOpener', 'directoryFlow', 'hostInfo', 'workspaceShortcuts', 'shortcuts',
  ].map(name => [name, source(null)]))
  const store = { spec: { persist: 'dsh.workspace.view.v5' }, create() {} }
  const mountNative = () => slots.register({
    name: browser, locale: 'workspace', store,
    children: {
      'sidebar.workspaces.directoryFlow': single, [action]: list, 'sidebar.session.row.hover': list,
      'sidebar.session.row.leading': { ...list, inline: true }, 'sidebar.session.row.trailing': { ...list, inline: true },
    },
    inject: () => ({ ...actions, hooks, searchResultLimit: 20 }),
  }, () => null)
  const menus = new Set()
  try {
    for (const [key, service] of Object.entries(ctx)) root.provide(key, service)
    root.provide('slots', slots)
    root.provide('locale', { register: () => () => {}, bind: () => key => key, subscribe: () => () => {} })
    root.provide('contextMenus', { register(item) { menus.add(item); return () => menus.delete(item) } })
    const fiber = await root.plugin(plugin)
    const api = root.get('miorinArchivedSessionViewer')
    assert.equal(menus.size, 1)
    assert.equal(slots.entries(browser).length, 0)
    // Existing consumers only know open(id) and require a synchronous boolean.
    const { open } = api
    assert.equal(open('live'), false)
    assert.equal(open('a'), true)
    const [call] = calls
    call.finish()
    await settle()
    const removeNative = mountNative()
    await settle()
    const winner = () => slots.entriesOfSlot(browser)[0]
    const archive = winner()
    assert.equal(archive.options.priority, -1)
    assert.equal(archive.store, store)
    const injected = archive.inject()
    assert.equal(injected.role, 'archive')
    assert.equal(injected.archive.getSnapshot(), api)
    assert.equal(injected.searchTimedOut(), 'searchTimedOut')
    assert.match(injected.styles, /\.WorkspaceBrowser_root\s*\{/)
    assert.equal(injected.archive.open('a'), true)
    assert.equal(slots.entries(browser).length, 2)
    assert.equal(slots.entriesOfSlot(action).length, 0)
    assert.equal(slots.entriesOfSlot(mirror).length, 0)
    assert.equal(menus.size, 1)

    const children = Object.fromEntries(Object.entries(archive.children)
      .map(([key, spec]) => [key.replace('dsh-session-list.archive.', 'dsh-session-list.watched.'), spec]))
    const removeWatched = slots.register({ name: browser, priority: -2, children }, () => null)
    await settle()
    assert.equal(winner().options.priority, -2)
    assert.equal(slots.entries(browser).length, 3)
    assert.equal(api.viewing.getSnapshot(), 'a')
    assert.equal(call.reference.releases, 0)
    removeWatched()
    await settle()
    assert.equal(winner(), archive)
    assert.equal(root.get('miorinArchivedSessionViewer'), api)
    assert.equal(api.viewing.getSnapshot(), 'a')
    assert.equal(calls.length, 1)
    assert.equal(call.reference.releases, 0)

    const removeOther = slots.register({ name: browser, priority: -2 }, () => null)
    await settle()
    assert.equal(slots.spec(mirror), undefined)
    assert.equal(menus.size, 1)
    assert.equal(api.viewing.getSnapshot(), 'a')
    removeOther()
    await settle()
    assert.equal(winner().options.priority, -1)
    removeNative()
    await settle()
    assert.equal(slots.entries(browser).length, 0)
    assert.equal(slots.spec(mirror), undefined)
    assert.equal(api.viewing.getSnapshot(), 'a')
    assert.equal(call.reference.releases, 0)
    const removeNext = mountNative()
    await settle()
    assert.equal(winner().options.priority, -1)
    assert.equal(winner().inject().archive.getSnapshot(), api)
    await fiber.dispose()
    await settle()
    assert.equal(api.viewing.getSnapshot(), null)
    assert.equal(api.open('b'), false)
    assert.equal(injected.archive.getSnapshot(), undefined)
    assert.equal(injected.archive.open('a'), false)
    assert.equal(current(), null)
    assert.equal(call.reference.releases, 1)
    assert.equal(active(), 0)
    assert.equal(menus.size, 0)
    assert.equal(slots.entries(browser).length, 1)
    assert.equal(winner().options.priority ?? 0, 0)
    assert.equal(slots.spec(mirror), undefined)
    assert.equal(slots.entries(action).length, 0)
    removeNext()
  } finally {
    await root.fiber.dispose()
    shell()
  }
})
