import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { Context } from '@deepseek-ai/cordis'
import {
  assertEightLocaleParity,
  createObservableSource,
  createTestLocaleRuntime,
  createTestSlotRegistry,
  loadClientBundle,
} from '@miorin/dsh-plugin-test-kit'
import { build } from 'esbuild'
import {
  BLOCKED_TRANSCRIPT_PLUGINS as BLOCKED_PLUGINS,
  CONTROL_SELECTOR as control,
  HOST_REENTRY,
} from '@miorin/dsh-readonly-conversation'
import {
  archiveGuard, BLOCKED_HEADER_PLUGINS, BLOCKED_SIDEBAR_TARGETS, DEFAULT_TERMINAL_SHORTCUT,
  handleRestrictedZoneEvent, matchesShortcut, SELF,
} from '../src/client/controls.ts'

const BLOCKED_TRANSCRIPT_PLUGINS = BLOCKED_PLUGINS.join(', ')
const {
  allowed,
  handleEvent: handleConversationEvent,
  selectors: {
    pluginAnchor: PLUGIN_ANCHOR,
    readingControls,
    readonlyViews: READONLY_VIEWS,
    safe: SAFE,
  },
} = archiveGuard

// Exercise the same controller and stylesheet generator as the Client build without a DOM or a real Session.
const viewerCode = await build({ entryPoints: ['src/client/viewer.ts'], write: false, bundle: true, format: 'esm' })
const { archivedSubagents, createViewer } = await import(`data:text/javascript;base64,${Buffer.from(viewerCode.outputFiles[0].contents).toString('base64')}`)
const stylesCode = await build({ entryPoints: ['src/client/styles.ts'], write: false, bundle: true, format: 'esm' })
const { scopedCss } = await import(`data:text/javascript;base64,${Buffer.from(stylesCode.outputFiles[0].contents).toString('base64')}`)
const require = createRequire(import.meta.url)
const { plugin: { SlotCore } } = loadClientBundle<{ SlotCore: new () => any }>(
  require.resolve('@deepseek-ai/dsh-client-ui-slots/client'),
  { expectedId: '@deepseek-ai/dsh-client-ui-slots' },
)
const { plugin } = loadClientBundle(new URL('../client.js', import.meta.url), {
  expectedId: '@miorin/dsh-archived-session-viewer',
  react: { ...require('react'), useSyncExternalStore: (_, getSnapshot) => getSnapshot() },
  jsxRuntime: require('react/jsx-runtime'),
  primitives: {
    Tooltip: 'tooltip', Button: 'button', Tag: 'tag', Toast: 'toast',
    IconEyeOutlineRegular: 'svg', IconWarningOutlineRegular: 'svg',
  },
})

const source = createObservableSource

function blocks() {
  const stores = new Map()
  const storeFor = id => {
    if (!stores.has(id)) stores.set(id, source(undefined))
    return stores.get(id)
  }
  return { storeFor, set: (id, block) => storeFor(id).set(block), forget: id => stores.delete(id) }
}

/**
 * Simulates DSH 0.3.0-rc.4's `sessions.retain`, `retainedBy`, and `uiWorkspace`'s
 * `openSession` + `clearArchivedCurrent` semantics.
 */
function fixture({ blockReason = restorable => restorable ? 'restore' : 'read', initialMain = 'live' } = {}) {
  const origins = { child: 'subagent', grand: 'subagent', side: 'side', b: 'rewind' }
  const parents = { child: 'a', grand: 'child' }
  const retained = new Map()
  const countsFor = id => {
    let map = retained.get(id)
    if (!map) { map = {}; retained.set(id, map) }
    return map
  }
  const makeById = () => Object.fromEntries(
    ['a', 'b', 'live', 'other', 'child', 'grand', 'side', 'empty'].map(id => [id, {
      id, displayTitle: id.toUpperCase(), origin: origins[id], parentId: parents[id], blank: id === 'empty',
      retainedBy: { ...countsFor(id) },
    }]),
  )
  const sessions = source({ byId: makeById() })
  const workspaces = source({
    phase: 'ready',
    items: [{ workspaceId: 'ws-1', sessionIds: ['a', 'b', 'live', 'other'] }],
    archivedSessionIds: ['a', 'b', 'child', 'side', 'empty', 'missing'],
    deletingSessionIds: [],
  })
  const read = source(true)
  const follow = source(true)
  const unarchive = source(true)
  const panel = source({ activePanelId: null })
  const calls = []
  const restores = []
  const opened = []
  let uiWorkspaceMain = null
  let activeNavigation = new AbortController()
  const beginNavigation = () => {
    activeNavigation.abort()
    activeNavigation = new AbortController()
    return activeNavigation.signal
  }

  function publishRetention(id) {
    const cur = sessions.getSnapshot()
    const row = cur.byId[id]
    if (!row) return
    sessions.set({ ...cur, byId: { ...cur.byId, [id]: { ...row, retainedBy: { ...countsFor(id) } } } })
  }

  function retain(id, options) {
    const { source: src } = options
    const map = countsFor(id)
    map[src] = (map[src] ?? 0) + 1
    const reference = {
      sessionId: id, ready: Promise.resolve({ session: { getSnapshot: () => ({ openState: 'open' }) } }), releases: 0,
      release() {
        assert.equal(++reference.releases, 1)
        map[src] = Math.max(0, (map[src] ?? 1) - 1)
        if (map[src] === 0) delete map[src]
        publishRetention(id)
      },
    }
    calls.push({ id, options, reference })
    publishRetention(id)
    return reference
  }

  // Mirror dsh-client-ui-workspace clearHiddenCurrent() -> leaveMain():
  // clear the archived mainReference and asynchronously open the workspace's blank Session unless aborted.
  function reconcileWorkspace() {
    if (!uiWorkspaceMain) return
    const { archivedSessionIds, deletingSessionIds = [] } = workspaces.getSnapshot()
    const current = uiWorkspaceMain.sessionId
    if (!archivedSessionIds.includes(current) && !deletingSessionIds.includes(current)) return
    const cleared = uiWorkspaceMain
    uiWorkspaceMain = null
    cleared.release()
    panel.set({ activePanelId: null })
    const nav = beginNavigation()
    queueMicrotask(() => {
      if (nav.aborted) return
      uiWorkspaceMain = retain('empty', { source: 'mainView', facets: { conversation: true } })
    })
  }
  sessions.subscribe(reconcileWorkspace)
  workspaces.subscribe(reconcileWorkspace)

  function uiOpenSession(id) {
    opened.push(id)
    const prev = uiWorkspaceMain
    const next = retain(id, { source: 'mainView', facets: { conversation: true } })
    uiWorkspaceMain = next
    prev?.release()
    panel.set({ activePanelId: null })
    reconcileWorkspace()
  }

  if (initialMain) uiWorkspaceMain = retain(initialMain, { source: 'mainView', facets: { conversation: true } })
  calls.length = 0

  const ctx = {
    layout: {
      panelInfo: panel,
      selectPanel(activePanelId) { panel.set({ activePanelId }) },
      beginNavigation,
    },
    sessions: { list: sessions, retain },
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
      openSession: uiOpenSession,
    },
  }
  const viewer = createViewer(ctx, { blockReason })
  // Subtract the 2 fixture-internal workspace reconcile listeners.
  const active = () => [sessions, workspaces, read, follow, unarchive, panel].reduce((n, s) => n + s.listenerCount, 0) - 2
  const currentPanel = () => panel.getSnapshot().activePanelId
  const block = id => ctx.conversation.blocks.storeFor(id).getSnapshot()
  const mainIds = () => Object.values(sessions.getSnapshot().byId)
    .filter(row => (row.retainedBy?.mainView ?? 0) > 0)
    .map(row => row.id)
  return {
    ctx, viewer, sessions, workspaces, read, follow, unarchive, calls, restores, opened,
    active, currentPanel, block, mainIds, retain,
  }
}

test('only eligible archives can enter mainView, evicting the prior ordinary session cleanly', async () => {
  const { viewer, calls, read, follow, workspaces, active, mainIds, opened } = fixture()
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
  assert.equal(active(), 0)
  assert.equal(calls.length, 0)
  assert.equal(viewer.viewing.getSnapshot(), null)
  assert.deepEqual(mainIds(), ['live'])

  assert.equal(viewer.open('a'), true)
  // Wait past the microtask where leaveMain's openWorkspace would have hijacked mainView if unaborted.
  await settle()
  assert.deepEqual(mainIds(), ['a'], 'only the viewer’s mainView retain remains on the archive')
  assert.deepEqual(opened, ['a'], 'uiWorkspace.openSession evicted the prior ordinary session')
  assert.equal(calls[0].options.source, 'mainView')
  assert.equal(viewer.getSnapshot().id, 'a')
  assert.equal(viewer.viewing.getSnapshot(), 'a')
  assert.equal(viewer.open('live'), false)
  assert.equal(viewer.getSnapshot().id, 'a')
  viewer.dispose()
  assert.deepEqual(mainIds(), [])
  assert.equal(active(), 0)
})

test('permanently deleting an archive clears the viewer without triggering handoff', () => {
  // Same-tab deletion adds the id to deletingSessionIds as it leaves archivedSessionIds.
  const first = fixture({ initialMain: null })
  assert.equal(first.viewer.open('a'), true)
  first.opened.length = 0
  const ws = first.workspaces.getSnapshot()
  first.workspaces.set({ ...ws, archivedSessionIds: ['b'], deletingSessionIds: ['a'] })
  assert.deepEqual(first.opened, [])
  assert.equal(first.viewer.getSnapshot(), null)
  assert.equal(first.viewer.open('a'), false)
  assert.deepEqual(first.mainIds(), [])
  first.viewer.dispose()

  // Cross-tab deletion drops the id from both archivedSessionIds and its workspace membership.
  const second = fixture({ initialMain: null })
  assert.equal(second.viewer.open('a'), true)
  second.opened.length = 0
  const ws2 = second.workspaces.getSnapshot()
  second.workspaces.set({
    ...ws2,
    items: [{ workspaceId: 'ws-1', sessionIds: ['b', 'live', 'other'] }],
    archivedSessionIds: ['b'],
  })
  assert.deepEqual(second.opened, [])
  assert.equal(second.viewer.getSnapshot(), null)
  assert.deepEqual(second.mainIds(), [])
  second.viewer.dispose()
})

test('switching archives retains the target before releasing the old one and never calls uiWorkspace', () => {
  const { viewer, calls, sessions, opened, mainIds } = fixture({ initialMain: null })
  const changes = []
  const stop = viewer.viewing.subscribe(() => changes.push(viewer.viewing.getSnapshot()))
  assert.equal(viewer.open('a'), true)
  assert.deepEqual(opened, [])
  assert.deepEqual(mainIds(), ['a'])

  const duringRelease = []
  const off = sessions.subscribe(() => duringRelease.push(viewer.viewing.getSnapshot()))
  assert.equal(viewer.open('b'), true)
  off()
  assert.deepEqual(opened, [], 'archive-to-archive switch needs no uiWorkspace handoff')
  assert.deepEqual(duringRelease, ['a', 'a'], 'no intermediate null published to the list')
  assert.deepEqual(changes, ['a', 'b'])
  assert.deepEqual(mainIds(), ['b'])
  assert.deepEqual(calls.map(c => c.reference.releases), [1, 0])
  stop()
  viewer.dispose()
})

test('opening a global panel hides viewing without dropping the archive; navigating to a live chat yields', () => {
  const { viewer, ctx, calls, mainIds, currentPanel, active, block } = fixture()
  const viewingLog = []
  viewer.viewing.subscribe(() => viewingLog.push(viewer.viewing.getSnapshot()))
  assert.equal(viewer.open('a'), true)
  assert.deepEqual(block('a'), { reason: 'restore' })

  ctx.layout.selectPanel('settings')
  assert.equal(viewer.getSnapshot().id, 'a', 'archive stays retained behind global panels like an ordinary chat')
  assert.equal(viewer.viewing.getSnapshot(), null)
  assert.deepEqual(mainIds(), ['a'])

  // Re-opening the same archive closes the global panel without re-retaining.
  const retainsBefore = calls.length
  assert.equal(viewer.open('a'), true)
  assert.equal(currentPanel(), null)
  assert.equal(calls.length, retainsBefore)
  assert.equal(viewer.viewing.getSnapshot(), 'a')

  // Clicking an ordinary session claims mainView, causing the viewer to yield synchronously.
  ctx.uiWorkspace.openSession('other')
  assert.equal(viewer.getSnapshot(), null)
  assert.equal(viewer.viewing.getSnapshot(), null)
  assert.equal(block('a'), undefined)
  assert.deepEqual(mainIds(), ['other'])
  assert.equal(calls[0].reference.releases, 1)
  assert.equal(active(), 0)
  assert.deepEqual(viewingLog, ['a', null, 'a', null])
})

test('unarchiving via RestoreButton or externally hands the session to uiWorkspace in place', async () => {
  const { viewer, workspaces, restores, opened, block, mainIds, active } = fixture()
  viewer.open('a')
  opened.length = 0
  assert.deepEqual(block('a'), { reason: 'restore' })
  const result = viewer.restore()
  assert.equal(viewer.getSnapshot().restoring, true)
  assert.equal(await viewer.restore(), 'ignored')
  assert.deepEqual(restores.map(r => r.id), ['a'])

  // Host publishes the updated archive set before unarchiveSession resolves.
  workspaces.set({ ...workspaces.getSnapshot(), archivedSessionIds: ['b'] })
  restores[0].resolve()
  assert.equal(await result, 'restored')
  assert.deepEqual(opened, ['a'])
  assert.deepEqual(mainIds(), ['a'], 'uiWorkspace now owns mainView with zero gap')
  assert.equal(viewer.getSnapshot(), null)
  assert.equal(viewer.viewing.getSnapshot(), null)
  assert.equal(block('a'), undefined, 'composer becomes writable immediately')
  assert.equal(active(), 0)

  // External unarchive while behind a global panel clears without yanking the user out of Settings.
  viewer.open('b')
  opened.length = 0
  viewer.viewing.getSnapshot()
  workspaces.set({ ...workspaces.getSnapshot(), archivedSessionIds: [] })
  assert.deepEqual(opened, ['b'])
  assert.deepEqual(mainIds(), ['b'])
})

test('external unarchive behind a global panel clears without stealing focus from that panel', () => {
  const { viewer, ctx, workspaces, opened, currentPanel, mainIds } = fixture({ initialMain: null })
  viewer.open('a')
  ctx.layout.selectPanel('settings')
  opened.length = 0
  workspaces.set({ ...workspaces.getSnapshot(), archivedSessionIds: [] })
  assert.deepEqual(opened, [])
  assert.equal(currentPanel(), 'settings')
  assert.equal(viewer.getSnapshot(), null)
  assert.deepEqual(mainIds(), [])
})

test('a failed unarchive keeps the archive open and allows retry', async () => {
  const { viewer, restores, block, opened, mainIds } = fixture()
  viewer.open('a')
  opened.length = 0
  const result = viewer.restore()
  restores[0].reject(new Error('denied'))
  assert.equal(await result, 'failed')
  assert.equal(viewer.getSnapshot().id, 'a')
  assert.equal(viewer.getSnapshot().restoring, false)
  assert.deepEqual(block('a'), { reason: 'restore' })
  assert.deepEqual(opened, [])
  assert.deepEqual(mainIds(), ['a'])
  void viewer.restore()
  assert.equal(restores.length, 2)
  viewer.dispose()
  assert.equal(block('a'), undefined)
})

test('a permission revoked inside retain keeps the archive out of the list', () => {
  for (const mode of ['throw', 'return']) {
    const { ctx, viewer, read, active, calls, mainIds } = fixture({ initialMain: null })
    const ids = []
    const origRetain = ctx.sessions.retain
    viewer.viewing.subscribe(() => ids.push(viewer.viewing.getSnapshot()))
    ctx.sessions.retain = (...args) => {
      read.set(false)
      if (mode === 'throw') throw new Error('denied')
      return origRetain(...args)
    }
    assert.equal(viewer.open('a'), false)
    if (mode === 'return') assert.equal(calls[0].reference.releases, 1)
    assert.equal(viewer.getSnapshot(), null)
    assert.deepEqual(ids, [])
    assert.deepEqual(mainIds(), [])
    assert.equal(active(), 0)
    viewer.dispose()
  }
})

for (const loss of ['read', 'follow', 'missing', 'side', 'pending']) {
  test(`withdraws an open archive on ${loss} and stops observing it`, () => {
    const { viewer, sessions, workspaces, read, follow, calls, active, mainIds } = fixture({ initialMain: null })
    const ids = []
    const stop = viewer.viewing.subscribe(() => ids.push(viewer.viewing.getSnapshot()))
    viewer.open('a')
    if (loss === 'read') read.set(false)
    if (loss === 'follow') follow.set(false)
    if (loss === 'pending') workspaces.set({ phase: 'pending', archivedSessionIds: ['a'] })
    if (loss === 'missing') sessions.set({ byId: {} })
    if (loss === 'side') sessions.set({ byId: { ...sessions.getSnapshot().byId, a: { ...sessions.getSnapshot().byId.a, origin: 'side' } } })
    assert.equal(viewer.getSnapshot(), null)
    assert.equal(viewer.open('a'), false)
    assert.deepEqual(ids, ['a', null])
    stop()
    assert.equal(calls[0].reference.releases, 1)
    assert.deepEqual(mainIds(), [])
    assert.equal(active(), 0)
  })
}

test('composer blocks follow the open archive, its sidebar subagents, and leave other blocks alone', () => {
  let language = 'en'
  const { viewer, ctx, sessions, unarchive, block, retain } = fixture({
    initialMain: null,
    blockReason: restorable => `${language}:${restorable}`,
  })
  const other = { reason: 'model missing' }
  ctx.conversation.blocks.set('b', other)
  unarchive.set(false)
  viewer.open('a')
  assert.deepEqual(block('a'), { reason: 'en:false' })

  unarchive.set(true)
  assert.deepEqual(block('a'), { reason: 'en:true' })

  // Opening a direct and nested subagent of archive `a` in the right sidebar guards both read-only.
  const childRef = retain('child', { source: 'sidebarChat', facets: { conversation: true } })
  const grandRef = retain('grand', { source: 'sidebarChat', facets: { conversation: true } })
  // An ordinary session dragged into the right sidebar stays unguarded.
  const liveRef = retain('live', { source: 'sidebarChat', facets: { conversation: true } })
  assert.deepEqual(viewer.getSnapshot().guardedSubagents, ['child', 'grand'])
  assert.deepEqual(archivedSubagents(sessions.getSnapshot().byId, 'a'), ['child', 'grand'])
  assert.deepEqual(block('child'), { reason: 'en:false' })
  assert.deepEqual(block('grand'), { reason: 'en:false' })
  assert.equal(block('live'), undefined)

  language = 'zh'
  sessions.set({ ...sessions.getSnapshot() })
  assert.deepEqual(block('a'), { reason: 'zh:true' })
  assert.deepEqual(block('child'), { reason: 'zh:false' })

  childRef.release()
  assert.deepEqual(viewer.getSnapshot().guardedSubagents, ['grand'])
  assert.equal(block('child'), undefined)

  viewer.open('b')
  assert.equal(block('a'), undefined)
  assert.equal(block('grand'), undefined)
  assert.equal(block('b'), other, 'another feature’s block stays in place')
  grandRef.release()
  liveRef.release()
  viewer.dispose()
  assert.equal(block('b'), other)
})

// Minimal DOM stub matching the selectors the guards consult.
function node(attrs = {}, parent = null, { reading = false, isControl = false, widthHandle = false, projectRow = false } = {}) {
  const el = {
    parentElement: parent,
    matches(selector) {
      if (selector === SAFE) return 'data-archive-safe' in attrs
      if (selector === PLUGIN_ANCHOR) {
        return 'data-plugin' in attrs && !attrs['data-plugin'].startsWith('@deepseek-ai/') && attrs['data-plugin'] !== SELF
      }
      if (selector === HOST_REENTRY) {
        return ('data-slot-children' in attrs || 'data-slot-factory-children' in attrs)
          && typeof attrs['data-plugin'] === 'string' && attrs['data-plugin'].startsWith('@deepseek-ai/')
      }
      if (selector === `${PLUGIN_ANCHOR}, ${HOST_REENTRY}`) {
        return el.matches(PLUGIN_ANCHOR) || el.matches(HOST_REENTRY)
      }
      if (selector === BLOCKED_TRANSCRIPT_PLUGINS) {
        return attrs['data-plugin'] === '@deepseek-ai/dsh-client-ui-schedule' || attrs['data-plugin'] === '@deepseek-ai/dsh-timeline'
      }
      if (selector === BLOCKED_HEADER_PLUGINS) {
        return ['@deepseek-ai/dsh-client-ui-schedule', '@deepseek-ai/dsh-experimental-liveshare', '@miorin/dsh-agent-preset-switch'].includes(attrs['data-plugin'])
      }
      if (selector === BLOCKED_SIDEBAR_TARGETS) {
        return ['terminal', 'schedule', 'timeline'].includes(attrs['data-sidebar-right-guide-entry'])
          || ['@deepseek-ai/dsh-client-ui-sidebar-terminal', '@deepseek-ai/dsh-client-ui-schedule', '@deepseek-ai/dsh-timeline'].includes(attrs['data-plugin'])
      }
      if (selector === READONLY_VIEWS) {
        return attrs['data-plugin'] === '@deepseek-ai/dsh-client-ui-trajectory'
          || attrs['data-plugin'] === '@deepseek-ai/dsh-experimental-client-ui-stats'
      }
      if (selector === '[data-width-handle]') return widthHandle
      if (selector === '[data-session-panel-project]') return projectRow
      if (selector === readingControls) return reading
      if (selector === control) return isControl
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

function transcript() {
  const root = node({})
  const chat = node({ 'data-plugin': '@deepseek-ai/dsh-client-ui-chat' }, root)
  const button = (parent, reading = true) => node({}, parent, { reading, isControl: true })
  const pluginNode = name => node({ 'data-plugin': name }, chat)
  return { root, chat, button, pluginNode }
}

test('the viewer recognizes its own slot anchor by its package name', async () => {
  const { name } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(SELF, name)
})

test('reading controls, sidebar triggers, and ARCHIVE_SAFE plugins act; mutating plugins stay inert', () => {
  const { root, chat, button, pluginNode } = transcript()
  assert.equal(allowed(button(chat), root), true)
  assert.equal(allowed(button(chat, false), root), false, 'a native control outside the reading list')
  assert.equal(allowed(button(pluginNode('@miorin/dsh-session-rewind')), root), false)
  assert.equal(allowed(button(node({ 'data-archive-safe': '' }, pluginNode('@miorin/dsh-repo-atelier')), false), root), true)
  assert.equal(allowed(button(node({ 'data-archive-safe': '' }, chat), false), root), true)
  assert.equal(allowed(button(pluginNode('')), root), false, 'a crashed entry')
  // Built-in schedule and timeline controls stay blocked even if marked.
  assert.equal(allowed(button(pluginNode('@deepseek-ai/dsh-client-ui-schedule'), true), root), false)
  assert.equal(allowed(button(pluginNode('@deepseek-ai/dsh-timeline'), true), root), false)
  assert.equal(allowed(button(node({ 'data-plugin': '@deepseek-ai/dsh-client-ui-tools' }, pluginNode('@miorin/x'))), root), false,
    'native markup a plugin renders stays the plugin’s')

  // Third-party HOC wrapper (e.g. dsh-session-caesura on conversation.hero.frame) leaves re-entered host children live,
  // while blocking the HOC wrapper's own buttons and any third-party slot items nested inside host children.
  const hocWrapper = node({ 'data-plugin': '@miorin/dsh-session-caesura', 'data-slot-children': 'conversation.hero.frame' }, root)
  const hostReentry = node({ 'data-plugin': '@deepseek-ai/dsh-client-ui-conversation', 'data-slot-children': 'conversation.hero.frame' }, hocWrapper)
  const innerChat = node({ 'data-plugin': '@deepseek-ai/dsh-client-ui-chat' }, hostReentry)
  assert.equal(allowed(button(hocWrapper), root), false, 'controls owned directly by the HOC wrapper stay blocked')
  assert.equal(allowed(button(innerChat), root), true, 'native reading controls inside re-entered host children stay live')
  assert.equal(allowed(button(innerChat, false), root), false, 'non-reading native controls inside host children stay blocked')
  assert.equal(allowed(button(node({ 'data-plugin': '@miorin/dsh-session-caesura' }, innerChat)), root), false,
    'third-party slot entries inside re-entered host children stay blocked')
  assert.equal(allowed(button(node({ 'data-archive-safe': '' }, node({ 'data-plugin': '@miorin/dsh-repo-atelier' }, innerChat)), false), root), true)
})

test('conversation event guard passes reading, sidebar, width handles, and read-only views while blocking writes', () => {
  const { root, chat, button, pluginNode } = transcript()
  const live = button(chat)
  const inert = button(pluginNode('@miorin/dsh-next-actions'))
  const text = node({}, chat)
  const handle = node({}, root, { widthHandle: true })
  const project = node({}, chat, { projectRow: true })
  const trajectory = node({ 'data-plugin': '@deepseek-ai/dsh-client-ui-trajectory' }, root)
  const trajectoryInput = node({}, trajectory, { reading: true, isControl: true })

  function dispatch(type, target, keys = {}) {
    const event = {
      type, target, prevented: false, stopped: false, immediate: false, ...keys,
      preventDefault() { this.prevented = true },
      stopPropagation() { this.stopped = true },
      stopImmediatePropagation() { this.immediate = true },
    }
    handleConversationEvent(event, root)
    return event
  }

  for (const type of ['click', 'auxclick', 'contextmenu']) {
    assert.equal(dispatch(type, live).prevented, false)
    assert.equal(dispatch(type, live).stopped, false, 'allowed clicks reach native sidebar/browser handlers')
    assert.equal(dispatch(type, inert).prevented, true)
    assert.equal(dispatch(type, inert).stopped, true)
  }
  assert.equal(dispatch('contextmenu', text).prevented, true)
  assert.equal(dispatch('contextmenu', project).prevented, false, 'project directory row allows its context menu')
  assert.equal(dispatch('pointerdown', handle).stopped, false, 'width drag handles remain usable')
  assert.deepEqual([dispatch('pointerdown', inert).prevented, dispatch('pointerdown', inert).stopped], [false, true])

  // Global navigation shortcuts pass; editing/submitting shortcuts stay blocked.
  for (const keys of [
    { key: 'a', metaKey: true }, { key: 'c', metaKey: true }, { key: 'f', metaKey: true },
    { key: 'p', metaKey: true }, { key: 't', metaKey: true }, { key: 'k', metaKey: true },
    { key: 'Tab', ctrlKey: true }, { key: 'Escape' }, { key: 'Tab' }, { key: 'PageUp' },
  ]) {
    assert.equal(dispatch('keydown', text, keys).prevented, false)
  }
  for (const keys of [
    { key: 'v', metaKey: true }, { key: 'x', metaKey: true }, { key: 'z', metaKey: true },
    { key: 'Enter', ctrlKey: true }, { key: 'a' },
  ]) {
    assert.equal(dispatch('keydown', live, keys).prevented, true)
  }
  // Read-only views (Trajectory/Stats) allow typing and pasting in their own filter inputs.
  for (const type of ['keydown', 'beforeinput', 'paste', 'cut']) {
    assert.equal(dispatch(type, trajectoryInput, { key: 'a' }).prevented, false)
  }
  for (const type of ['beforeinput', 'paste', 'cut', 'drop', 'dragover', 'submit', 'dblclick']) {
    assert.equal(dispatch(type, live).prevented, true)
  }
})

test('restricted zone handler blocks disabled header/sidebar entries and terminal shortcut', () => {
  const header = node({})
  const scheduleBtn = node({}, node({ 'data-plugin': '@deepseek-ai/dsh-client-ui-schedule' }, header), { isControl: true })
  const presetBtn = node({}, node({ 'data-plugin': '@miorin/dsh-agent-preset-switch' }, header), { isControl: true })
  const workspaceBtn = node({}, node({ 'data-plugin': '@miorin/dsh-workspace-title-badge' }, header), { isControl: true })

  function hit(zone, selector, type, target, extra = {}) {
    const event = {
      type, target, prevented: false, immediate: false, ...extra,
      preventDefault() { this.prevented = true },
      stopImmediatePropagation() { this.immediate = true },
    }
    handleRestrictedZoneEvent(event, selector, zone)
    return event
  }
  assert.equal(hit(header, BLOCKED_HEADER_PLUGINS, 'click', scheduleBtn).prevented, true)
  assert.equal(hit(header, BLOCKED_HEADER_PLUGINS, 'click', presetBtn).prevented, true)
  assert.equal(hit(header, BLOCKED_HEADER_PLUGINS, 'click', workspaceBtn).prevented, false)

  const rightbar = node({})
  const termGuide = node({ 'data-sidebar-right-guide-entry': 'terminal' }, rightbar)
  const filesGuide = node({ 'data-sidebar-right-guide-entry': 'files' }, rightbar)
  assert.equal(hit(rightbar, BLOCKED_SIDEBAR_TARGETS, 'click', termGuide).prevented, true)
  assert.equal(hit(rightbar, BLOCKED_SIDEBAR_TARGETS, 'keydown', termGuide, { key: 'Enter' }).prevented, true)
  assert.equal(hit(rightbar, BLOCKED_SIDEBAR_TARGETS, 'keydown', termGuide, { key: 'Tab' }).prevented, false)
  assert.equal(hit(rightbar, BLOCKED_SIDEBAR_TARGETS, 'click', filesGuide).prevented, false)

  assert.equal(matchesShortcut({ code: 'Backquote', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, DEFAULT_TERMINAL_SHORTCUT), true)
  assert.equal(matchesShortcut({ code: 'Backquote', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false }, DEFAULT_TERMINAL_SHORTCUT), false)
  assert.equal(matchesShortcut({ code: 'KeyJ', ctrlKey: false, metaKey: true, altKey: false, shiftKey: true }, { code: 'KeyJ', modifiers: ['primary', 'shift'] }), true)
})

test('scopedCss targets only the active archive and its subagents', () => {
  const cssRestorable = scopedCss({ id: 'a"1', restorable: true, restoring: false, guardedSubagents: ['sub1'] })
  assert.match(cssRestorable, /data-conversation-session="a\\"1"/)
  assert.match(cssRestorable, /data-conversation-session="sub1"/)
  assert.match(cssRestorable, /data-sidebar-right-session="a\\"1"/)
  assert.match(cssRestorable, /@scope \(.*\) to \(:is\(\[data-slot-children\], \[data-slot-factory-children\]\)\[data-plugin\^="@deepseek-ai\/"\]\)/)
  assert.ok(cssRestorable.includes('[data-question-reply] button'), 'QuestionReply copy stays allowed in archive')
  assert.ok(cssRestorable.includes('[data-testid="todo-panel"] :is(button, [role="button"])'), 'TodoPanel toggle stays allowed in archive')
  assert.match(cssRestorable, /border: 1px dashed currentColor/)
  assert.doesNotMatch(cssRestorable, /data-conversation-tabs/)

  const cssReadonly = scopedCss({ id: 'a', restorable: false, restoring: false, guardedSubagents: [] })
  assert.doesNotMatch(cssReadonly, /border: 1px dashed currentColor/)
})

test('the shipped Client registers header badge, restore overlay, sidebar sanitizer, and cleans up', async () => {
  const root = new Context()
  const { ctx, calls, active, follow, mainIds } = fixture()
  const slots = createTestSlotRegistry()
  const locale = createTestLocaleRuntime({ active: 'zh' })
  let menu
  const mounted = source(undefined)
  const openTabs = source([])
  const closed = []
  const sidebarRight = {
    mounted, openTabs,
    close(tabId) {
      closed.push(tabId)
      openTabs.set(openTabs.getSnapshot().filter(t => t.tabId !== tabId))
    },
  }
  const services = {
    ...ctx,
    sidebarRight,
    locale,
    contextMenus: { register(item) { menu = item; return () => { menu = undefined } } },
    slots,
  }
  try {
    for (const [key, service] of Object.entries(services)) root.provide(key, service)
    const capability = () => root.get('miorinArchivedSessionViewer')
    assert.equal(capability(), undefined)
    for (let round = 0; round < 2; round++) {
      closed.length = 0
      const fiber = root.plugin(plugin)
      await fiber
      const api = capability()
      assert.deepEqual(Object.keys(api).sort(), ['open', 'viewLabel', 'viewing'])
      const labels = locale.getNamespace('dsh-archived-session-viewer')
      assertEightLocaleParity(labels)
      for (const [lang, dict] of Object.entries(labels)) {
        locale.setLocale(lang)
        assert.equal(api.viewLabel(), dict.viewHint)
        assert.equal(menu.resolve({ sessionId: 'a' })[0].label, dict.view)
      }
      locale.setLocale('zh')
      assert.equal(api.viewLabel(), '已归档 · 可只读查看')
      assert.equal(slots.size, 3)
      for (const name of ['contextMenu.icon', 'conversation.input.overlay', 'conversation.session.header.actions']) {
        assert.equal(slots.has(name), true)
      }
      assert.equal(slots.get('conversation.session.header.actions').options.order, -30)

      follow.set(false)
      assert.deepEqual(menu.resolve({ sessionId: 'a' }), [])
      assert.equal(api.open('a'), false)
      follow.set(true)
      assert.equal(api.open('a'), true)
      assert.deepEqual(mainIds(), ['a'])
      assert.equal(api.viewing.getSnapshot(), 'a')

      // Header badge renders only for the open archive, returning null for ordinary sessions.
      const t = locale.bind('dsh-archived-session-viewer')
      const badgeEntry = slots.get('conversation.session.header.actions').component
      const liveBadge = badgeEntry({ sessionId: 'live', t })
      assert.equal(liveBadge.type(liveBadge.props), null)
      const archiveBadge = badgeEntry({ sessionId: 'a', t })
      const renderedBadge = archiveBadge.type(archiveBadge.props)
      assert.equal(renderedBadge.props.children[0].type, 'style')
      assert.equal(renderedBadge.props.children[1].props['data-asv-badge'], 'a')

      // Sidebar sanitizer closes blocked tabs (terminal/schedule/timeline) while keeping allowed tabs.
      openTabs.set([
        { sessionId: 'a', tabId: 't-files', kind: 'files' },
        { sessionId: 'a', tabId: 't-term', kind: 'terminal' },
        { sessionId: 'a', tabId: 't-sched', kind: 'schedule' },
        { sessionId: 'a', tabId: 't-time', kind: 'timeline' },
        { sessionId: 'a', tabId: 't-vcs', kind: 'repo-atelier' },
        { sessionId: 'live', tabId: 't-live-term', kind: 'terminal' },
      ])
      mounted.set('a')
      assert.deepEqual(closed, ['t-term', 't-sched', 't-time'])
      assert.deepEqual(openTabs.getSnapshot().map(tab => tab.tabId), ['t-files', 't-vcs', 't-live-term'])

      await fiber.dispose()
      assert.equal(capability(), undefined)
      assert.equal(api.viewing.getSnapshot(), null)
      assert.equal(calls.at(-1).reference.releases, 1)
      assert.equal(active(), 0)
      assert.equal(menu, undefined)
      assert.equal(locale.namespaceCount, 0)
      assert.equal(locale.listenerCount, 0)
      assert.equal(slots.size, 0)
      assert.equal(mounted.listenerCount, 0)
      assert.equal(openTabs.listenerCount, 0)
      mounted.set(undefined)
    }
  } finally { await root.fiber.dispose() }
})

test('the shipped Client keeps one archive open while the sidebar provider arrives, changes and disappears', async () => {
  const root = new Context()
  const { ctx, calls, active, mainIds } = fixture({ initialMain: null })
  const slots = new SlotCore()
  const browser = 'sidebar.workspaces'
  const action = 'sidebar.workspaces.session.row.action'
  const mirror = `dsh-session-list.archive.${action}`
  const single = { kind: 'single', scope: 'root' }
  const keyed = { kind: 'keyed', scope: 'root' }
  const list = { kind: 'list', scope: 'root' }
  const shell = slots.register({
    name: 'root',
    children: {
      [browser]: single,
      'contextMenu.icon': keyed,
      'conversation.session.header.actions': { kind: 'list', scope: 'session' },
      'conversation.input.overlay': { kind: 'list', scope: 'session' },
    },
  }, () => null)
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
    'deleteWorkspace', 'insertWorkspaceBefore', 'unarchiveSession', 'createWorkspace',
    'requestSearch', 'requestAddWorkspace', 'closeAddWorkspace', 'setDirectoryBusy',
  ].map(name => [name, () => {}]))
  const hooks = Object.fromEntries([
    'workspaceActionRequest', 'contextMenuOpener', 'directoryFlow', 'hostInfo', 'workspaceShortcuts', 'shortcuts',
    'headerActionCount', 'searchRetryMs', 'searchRetryMaxMs',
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
    root.provide('locale', createTestLocaleRuntime({ active: 'zh' }))
    root.provide('contextMenus', { register(item) { menus.add(item); return () => menus.delete(item) } })
    const fiber = root.plugin(plugin)
    await fiber
    const api = root.get('miorinArchivedSessionViewer')
    assert.equal(api.open('live'), false)
    assert.equal(api.open('a'), true)
    const [call] = calls
    const removeNative = mountNative()
    await settle()
    const winner = () => slots.entriesOfSlot(browser)[0]
    const archive = winner()
    assert.equal(archive.options.priority, -1)
    assert.equal(archive.inject().archive.getSnapshot(), api)

    const children = Object.fromEntries(Object.entries(archive.children)
      .map(([key, spec]) => [key.replace('dsh-session-list.archive.', 'dsh-session-list.watched.'), spec]))
    const removeWatched = slots.register({ name: browser, priority: -2, children }, () => null)
    await settle()
    assert.equal(winner().options.priority, -2)
    assert.equal(api.viewing.getSnapshot(), 'a')
    assert.equal(call.reference.releases, 0)
    removeWatched()
    await settle()
    assert.equal(winner(), archive)
    removeNative()
    await settle()
    assert.equal(api.viewing.getSnapshot(), 'a')
    assert.equal(call.reference.releases, 0)
    await fiber.dispose()
    await settle()
    assert.equal(api.viewing.getSnapshot(), null)
    assert.deepEqual(mainIds(), [])
    assert.equal(call.reference.releases, 1)
    assert.equal(active(), 0)
    assert.equal(menus.size, 0)
    assert.equal(slots.spec(mirror), undefined)
  } finally {
    await root.fiber.dispose()
    shell()
  }
})
