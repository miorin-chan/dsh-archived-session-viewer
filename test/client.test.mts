import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import { build } from 'esbuild'
import { archiveEvents } from '../src/client/controls.ts'

// Exercise the same controller as the Client build without a DOM or a real Session.
const code = await build({ entryPoints: ['src/client/viewer.ts'], write: false, bundle: true, format: 'esm' })
const { createViewer, PANEL } = await import(`data:text/javascript;base64,${Buffer.from(code.outputFiles[0].contents).toString('base64')}`)
const require = createRequire(import.meta.url)
let bundle
globalThis.window = { __ModuleLoader__: { load(registration) { bundle = registration } } }
await import('../client.js')
assert.equal(bundle.id, '@miorin/dsh-archived-session-viewer')
const plugin = bundle.factory(name => {
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return {
    Tooltip: 'tooltip', Button: 'button', Tag: 'span', IconEyeOutlineRegular: 'svg', IconChevronLeftOutlineRegular: 'svg',
  }
  if (name === 'react') return { useSyncExternalStore: (_, getSnapshot) => getSnapshot() }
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

function fixture() {
  const items = ['a', 'b', 'live', 'child', 'empty'].map(id => [id, {
    id, displayTitle: id.toUpperCase(), origin: id === 'child' ? 'subagent' : 'user', blank: id === 'empty',
  }])
  const sessions = source({ byId: Object.fromEntries(items), currentId: 'live' })
  const workspaces = source({ phase: 'ready', archivedSessionIds: ['a', 'b', 'child', 'empty', 'missing'] })
  const read = source(true)
  const follow = source(true)
  const panel = source({ activePanelId: null })
  const available = new Set([PANEL, 'settings', null])
  const calls = []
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
      assert.equal(action, 'session/follow')
      return follow
    } },
  }
  const viewer = createViewer(ctx)
  const active = () => [sessions, workspaces, read, follow, panel].reduce((n, s) => n + s.count(), 0)
  const current = () => panel.getSnapshot().activePanelId
  return { ctx, viewer, sessions, workspaces, read, follow, calls, active, current, available }
}

test('only eligible archives can replace the central panel', () => {
  const { viewer, calls, read, follow, workspaces, active, current, available } = fixture()
  for (const id of ['live', 'missing', 'child', 'empty', '', null, 10]) assert.equal(viewer.open(id), false)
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
  available.add(PANEL)
  assert.equal(viewer.open('a'), true)
  assert.equal(current(), PANEL)
  assert.equal(viewer.open('live'), false)
  assert.equal(viewer.getSnapshot().id, 'a')
  viewer.dispose()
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
  assert.equal(active(), 5)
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

for (const loss of ['read', 'follow', 'restored', 'missing', 'pending']) {
  test(`withdraws a visible archive on ${loss} and stops observing it`, async () => {
    const { viewer, sessions, workspaces, read, follow, calls, active, current } = fixture()
    viewer.open('a')
    calls[0].finish()
    await settle()
    assert.equal(viewer.getSnapshot().status, 'open')
    if (loss === 'read') read.set(false)
    if (loss === 'follow') follow.set(false)
    if (loss === 'restored') workspaces.set({ phase: 'ready', archivedSessionIds: [] })
    if (loss === 'pending') workspaces.set({ phase: 'pending', archivedSessionIds: ['a'] })
    if (loss === 'missing') sessions.set({ byId: {} })
    assert.equal(viewer.getSnapshot(), null)
    assert.equal(viewer.open('a'), false)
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
    assert.equal(viewer.getSnapshot().reference, undefined)
    if (mode !== 'throw') assert.equal(calls[0].reference.releases, 1)
    ctx.sessions.retain = retain
    viewer.retry()
    viewer.retry()
    assert.equal(calls.length, mode === 'throw' ? 1 : 2)
    calls.at(-1).finish()
    await settle()
    assert.equal(viewer.getSnapshot().status, 'open')
    viewer.dispose()
    assert.equal(calls.at(-1).reference.releases, 1)
    assert.equal(active(), 0)
  })
}

test('the transcript lets reading shortcuts through and blocks paste, submission and drops', () => {
  function blocked(handler, keys = {}) {
    const event = {
      prevented: false, stopped: false, ...keys,
      preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true },
    }
    handler(event)
    assert.equal(event.prevented, event.stopped)
    return event.prevented
  }
  for (const key of ['a', 'c', 'f']) assert.equal(blocked(archiveEvents.onKeyDownCapture, { key, metaKey: true }), false)
  for (const key of ['Tab', 'Escape', 'PageUp']) assert.equal(blocked(archiveEvents.onKeyDownCapture, { key }), false)
  assert.equal(blocked(archiveEvents.onKeyDownCapture, { key: 'Enter', ctrlKey: true }), true)
  for (const name of ['onPasteCapture', 'onCutCapture', 'onDropCapture', 'onSubmitCapture', 'onContextMenuCapture']) {
    assert.equal(blocked(archiveEvents[name]), true)
  }
})

test('the shipped Client binds row, menu, native Chat and optional service to a keyed main panel', async () => {
  const root = new Context()
  const { ctx, calls, active, current, follow, sessions, workspaces } = fixture()
  const slots = new Map()
  let menu, labels, mountMain, removeMain
  const services = {
    ...ctx,
    locale: { register(id, dict) { labels = dict; return () => { labels = undefined } }, bind: () => key => labels.zh[key] },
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
      assert.deepEqual(Object.keys(api), ['open'])
      assert.equal(Object.keys(labels).length, 8)
      for (const dict of Object.values(labels)) assert.deepEqual(Object.keys(dict), Object.keys(labels.en))
      const chat = 'archivedSessionViewer.conversation'
      const action = 'sidebar.workspaces.session.row.action'
      assert.deepEqual([...slots.keys()], ['main', chat, action, 'contextMenu.icon'])
      assert.equal(slots.get('main').spec.key, PANEL)
      assert.deepEqual(slots.get('main').spec.children[chat], { kind: 'single', scope: 'session' })
      assert.deepEqual(menu.resolve({ sessionId: 'live' }), [])
      const t = key => labels.zh[key]
      const row = () => slots.get(action).render({
        sessionId: 'a', t, useWorkspaces: pick => pick(workspaces.getSnapshot()), useSessions: pick => pick(sessions.getSnapshot()),
        useSessionAccess: (id, action) => ctx.remoteAccess.source('session', id, action).getSnapshot(),
      })
      follow.set(false)
      assert.equal(row(), null)
      assert.deepEqual(menu.resolve({ sessionId: 'a' }), [])
      assert.ok(menu.observe({ sessionId: 'a' }).includes(follow))
      follow.set(true)
      row().props.children.props.onClick()
      assert.equal(current(), PANEL)
      assert.equal(calls.at(-1).id, 'a')
      const [item] = menu.resolve({ sessionId: 'b' })
      assert.equal(item.label, '查看归档会话')
      item.run()
      assert.equal(calls.at(-1).id, 'b')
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
      assert.equal(capability(), undefined)
      assert.equal(slots.size, 0)
      assert.equal(menu, undefined)
      assert.equal(current(), null)
      assert.equal(calls.at(-1).reference.releases, 1)
      assert.equal(active(), 0)
      mountMain()
      assert.equal(api.open('a'), false)
      const next = capability()
      assert.equal(next.open('b'), true)
      await fiber.dispose()
      assert.equal(capability(), undefined)
      assert.equal(calls.at(-1).reference.releases, 1)
      assert.equal(next.open('b'), false)
      assert.equal(active(), 0)
      assert.equal(menu, undefined)
      assert.equal(labels, undefined)
      assert.equal(slots.size, 0)
    }
  } finally { await root.fiber.dispose() }
})
