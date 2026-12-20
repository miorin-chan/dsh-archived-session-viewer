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

function fixture() {
  const origins = { child: 'subagent', side: 'side', b: 'rewind' }
  const items = ['a', 'b', 'live', 'child', 'side', 'empty'].map(id => [id, {
    id, displayTitle: id.toUpperCase(), origin: origins[id], blank: id === 'empty',
  }])
  const sessions = source({ byId: Object.fromEntries(items), currentId: 'live' })
  const workspaces = source({ phase: 'ready', archivedSessionIds: ['a', 'b', 'child', 'side', 'empty', 'missing'] })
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
  assert.equal(active(), 5)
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

test('the shipped Client keeps the original eye, menu and service without sidebar discovery APIs', async () => {
  const root = new Context()
  const { ctx, calls, active, current, follow, sessions, workspaces } = fixture()
  const slots = new Map()
  let language = 'zh'
  let menu, labels, mountMain, removeMain
  const services = {
    ...ctx,
    locale: { register(id, dict) { labels = dict; return () => { labels = undefined } }, bind: () => key => labels[language][key] },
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
        assert.equal(api.viewLabel(), dict.view)
      }
      language = 'zh'
      const chat = 'archivedSessionViewer.conversation'
      const action = 'sidebar.workspaces.session.row.action'
      assert.deepEqual([...slots.keys()], ['main', chat, action, 'contextMenu.icon'])
      assert.equal(slots.get('main').spec.key, PANEL)
      assert.deepEqual(slots.get('main').spec.children[chat], { kind: 'single', scope: 'session' })
      assert.equal(slots.get(action).spec.order, 50)
      assert.equal(slots.get(action).spec.id, PANEL)
      assert.equal(menu.id, PANEL)
      const t = key => labels.zh[key]
      const row = (sessionId = 'a') => slots.get(action).render({
        sessionId, t, useWorkspaces: pick => pick(workspaces.getSnapshot()), useSessions: pick => pick(sessions.getSnapshot()),
        useSessionAccess: (id, action) => ctx.remoteAccess.source('session', id, action).getSnapshot(),
      })
      for (const sessionId of ['live', 'child', 'side', 'empty', 'missing']) {
        assert.equal(row(sessionId), null)
        assert.deepEqual(menu.resolve({ sessionId }), [])
      }
      follow.set(false)
      assert.equal(row(), null)
      assert.deepEqual(menu.resolve({ sessionId: 'a' }), [])
      assert.ok(menu.observe({ sessionId: 'a' }).includes(follow))
      assert.equal(api.open('a'), false)
      assert.deepEqual(ids, [])
      follow.set(true)
      assert.equal(row().props.children.props['aria-label'], api.viewLabel())
      row().props.children.props.onClick()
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
    root.provide('locale', { register: () => () => {}, bind: () => key => key })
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
    assert.deepEqual(slots.entriesOfSlot(action).map(entry => entry.options.id), [PANEL])
    assert.deepEqual(slots.entriesOfSlot(mirror).map(entry => entry.options.id), [PANEL])
    assert.equal(slots.entriesOfSlot(mirror)[0].component, slots.entriesOfSlot(action)[0].component)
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
    assert.equal(slots.entriesOfSlot(action).length, 1)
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
    assert.equal(slots.entriesOfSlot(mirror).length, 1)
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
