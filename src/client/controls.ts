import { ARCHIVE_SAFE } from '@miorin/dsh-session-list/archive'

/** DSH slot anchors name the package that rendered their content; host packages share this scope. */
const NATIVE_OWNER = '@deepseek-ai/'
export const SELF = '@miorin/dsh-archived-session-viewer'
export const SAFE = `[${ARCHIVE_SAFE}]`
export const VOUCHED = `${SAFE}, ${SAFE} *`
export const PLUGIN_ANCHOR = `[data-plugin]:not([data-plugin^="${NATIVE_OWNER}"], [data-plugin="${SELF}"])`
/** Host HOC/factory child re-entry returns DOM ownership from a wrapping third-party plugin back to DSH. */
export const HOST_REENTRY = `:is([data-slot-children], [data-slot-factory-children])[data-plugin^="${NATIVE_OWNER}"]`
const PLUGIN_BOUNDARY = `${PLUGIN_ANCHOR}, ${HOST_REENTRY}`

const SCHEDULE = '[data-plugin="@deepseek-ai/dsh-client-ui-schedule"]'
const TIMELINE = '[data-plugin="@deepseek-ai/dsh-timeline"]'
const LIVESHARE = '[data-plugin="@deepseek-ai/dsh-experimental-liveshare"]'
const TERMINAL = '[data-plugin="@deepseek-ai/dsh-client-ui-sidebar-terminal"]'
export const PRESET_SWITCH = '[data-plugin="@miorin/dsh-agent-preset-switch"]'

/** Built-in read-only conversation views whose controls and filters stay fully live. */
export const READONLY_VIEWS = [
  '[data-plugin="@deepseek-ai/dsh-client-ui-trajectory"]',
  '[data-plugin="@deepseek-ai/dsh-experimental-client-ui-stats"]',
].join(', ')

/** Built-in transcript or dock plugins whose session-mutating actions stay blocked in archives. */
export const BLOCKED_TRANSCRIPT_PLUGINS = `${SCHEDULE}, ${TIMELINE}`

/** Native header entries hidden or rendered inert while viewing an archive. */
export const HIDDEN_HEADER_PLUGINS = `${SCHEDULE}, ${LIVESHARE}`
export const BLOCKED_HEADER_PLUGINS = `${HIDDEN_HEADER_PLUGINS}, ${PRESET_SWITCH}`

/** Right-sidebar tab kinds and guide/body selectors disabled in archived sessions. */
export const BLOCKED_SIDEBAR_KINDS = ['terminal', 'schedule', 'timeline'] as const
export const BLOCKED_SIDEBAR_TARGETS = [
  ...BLOCKED_SIDEBAR_KINDS.map(kind => `[data-sidebar-right-guide-entry="${kind}"]`),
  TERMINAL, SCHEDULE, TIMELINE,
].join(', ')

export const control = 'button, [role="button"], a, [role="link"], [aria-haspopup], input, textarea, select, [contenteditable="true"], summary'

// DSH 0.3.0-rc.4 host controls that read history, inspect deliverables/plans/session details,
// open the right sidebar, or start a new chat. Third-party plugin anchors still require ARCHIVE_SAFE.
export const readingControls = [
  // Copy and branch. Plugin actions in the same row render inside their own anchors.
  '[data-clock] > button',
  '[data-clock="end"] > span > span > button[aria-haspopup="dialog"]',
  // Session totals and context use beside the composer; each opens a dialog of readings.
  '[data-composer-stat] > button[aria-haspopup="dialog"]',
  '[data-composer-dock] > span > button[aria-haspopup="dialog"]',
  // Links, file links/mentions, compaction summaries, image previews and code actions.
  '[data-text-interaction-source] :is(a[href], button)',
  '[data-markdown-variant] :is(a[href], button)',
  'button[data-compaction-seq]',
  '[data-message-attachments] button',
  '[data-code-block-banner] button',
  // Deliverables diff/file cards and submitted plan cards.
  '[data-changed-files] button',
  '[data-presented-file] button',
  '[data-presented-files-row] button',
  'button[data-plan-card]',
  // History navigation and collapsible tool/thinking rows.
  '[data-chat-history] > button',
  'nav button[data-index]',
  '[data-conversation-overscroll] + div > button:only-child',
  'button[data-turn-process]', 'button[data-process-activity]',
  '[data-disclosure-row][aria-expanded]', '[data-disclosure-row] > button[aria-expanded]',
  'summary',
  // Session panel (inside the chat scrollport): fold/inspect rows, open subagents aside, project folder menu.
  '[data-session-panel] [data-section-collapse]',
  '[data-session-panel] [data-activity-row]',
  '[data-session-panel] [data-activity-fold]',
  '[data-session-panel] [data-subagent-open-aside]',
  '[data-session-panel] [data-session-panel-project] button',
  // Read-only conversation views (Trajectory, Stats).
  `:is(${READONLY_VIEWS}) :is(${control})`,
].join(', ')

const WIDTH_HANDLE = '[data-width-handle]'
const PROJECT_ROW = '[data-session-panel-project]'
const ACTIVATION_KEYS = new Set(['Enter', ' ', 'ContextMenu'])
const NAVIGATION_KEYS = new Set([
  'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Shift',
])
/** Keys with Meta/Ctrl that edit or submit a conversation and must never run inside a guarded conversation. */
const BLOCKED_MODIFIED_KEYS = new Set(['v', 'x', 'z', 'y', 'enter', 'backspace', 'delete'])

function escapeAttr(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}

/** Scoped DOM selectors shared by the stylesheet and capture-phase event guards for one open archive. */
export function archiveZones(id: string, guardedSubagents: readonly string[]) {
  const mainId = escapeAttr(id)
  const convList = [id, ...guardedSubagents].map(sid => `[data-conversation-content][data-conversation-session="${escapeAttr(sid)}"]`)
  const convSelector = convList.join(', ')
  return {
    mainId,
    mainConv: convList[0],
    convSelector,
    conv: `:is(${convSelector})`,
    header: `header:has([data-asv-badge="${mainId}"])`,
    rightbar: `[data-sidebar-right-session="${mainId}"]`,
  }
}

function closestInside(element: Element, selector: string, root: Element): Element | null {
  const hit = element.closest(selector)
  return hit !== null && root.contains(hit) ? hit : null
}

function inThirdPartyPlugin(element: Element, root: Element): boolean {
  const hit = closestInside(element, PLUGIN_BOUNDARY, root)
  return hit !== null && hit.matches(PLUGIN_ANCHOR)
}

/**
 * Whether a control inside a guarded conversation root may act.
 * Built-in mutating plugins stay blocked; third-party plugin controls require ARCHIVE_SAFE,
 * while host children re-entered inside a third-party HOC/factory wrapper remain native.
 * `styles.ts` applies the exact complement in CSS so allowed controls are those that look live.
 */
export function allowed(element: Element, root: Element): boolean {
  if (closestInside(element, BLOCKED_TRANSCRIPT_PLUGINS, root)) return false
  if (closestInside(element, SAFE, root)) return true
  if (inThirdPartyPlugin(element, root)) return false
  return element.matches(readingControls)
}

function elementOf(target: EventTarget | null): Element | null {
  return typeof (target as Partial<Element> | null)?.closest === 'function' ? target as Element : null
}

function inReadonlyOrSafe(target: Element, root: Element): boolean {
  if (closestInside(target, BLOCKED_TRANSCRIPT_PLUGINS, root)) return false
  if (closestInside(target, SAFE, root)) return true
  const view = closestInside(target, READONLY_VIEWS, root)
  return view !== null && !inThirdPartyPlugin(target, view)
}

function canActivate(target: Element | null, root: Element, allowProjectRow = false): boolean {
  if (target === null || !root.contains(target)) return false
  const found = closestInside(target, control, root)
  if (found) return allowed(found, root)
  return allowProjectRow && closestInside(target, PROJECT_ROW, root) !== null
}

function isActivationKey(event: KeyboardEvent): boolean {
  return ACTIVATION_KEYS.has(event.key) || (event.key === 'F10' && event.shiftKey)
}

function block(event: Event) {
  event.preventDefault()
  event.stopPropagation()
}

export interface ShortcutBinding {
  readonly code: string
  readonly modifiers: readonly string[]
}

export const DEFAULT_TERMINAL_SHORTCUT: ShortcutBinding = { code: 'Backquote', modifiers: ['control'] }

/** Match a DOM keydown event against DSH's shortcut binding representation (`primary` = meta or ctrl). */
export function matchesShortcut(
  event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
  binding: ShortcutBinding,
): boolean {
  if (event.code !== binding.code) return false
  const mods = new Set(binding.modifiers)
  const primaryOk = mods.has('primary')
    ? (event.metaKey || event.ctrlKey)
    : (event.ctrlKey === mods.has('control') && event.metaKey === mods.has('meta'))
  return primaryOk && event.altKey === mods.has('alt') && event.shiftKey === mods.has('shift')
}

/** Capture-phase handler for one guarded conversation container (`[data-conversation-content]`). */
export function handleConversationEvent(event: Event, root: Element): void {
  const target = elementOf(event.target)
  switch (event.type) {
    case 'pointerdown':
    case 'mousedown':
      if (target && closestInside(target, WIDTH_HANDLE, root)) return
      if (!canActivate(target, root)) event.stopPropagation() // Keep native text selection and scrolling.
      return
    case 'click':
    case 'auxclick':
      if (!canActivate(target, root)) block(event)
      return
    case 'contextmenu':
      if (!canActivate(target, root, true)) block(event)
      return
    case 'keydown': {
      const keyEvent = event as KeyboardEvent
      if (target && inReadonlyOrSafe(target, root)) return
      if (keyEvent.metaKey || keyEvent.ctrlKey) {
        if (BLOCKED_MODIFIED_KEYS.has(keyEvent.key.toLowerCase())) block(event)
        return
      }
      if (isActivationKey(keyEvent)) {
        if (!canActivate(target, root, keyEvent.key === 'ContextMenu' || keyEvent.key === 'F10')) block(event)
        return
      }
      if (!NAVIGATION_KEYS.has(keyEvent.key)) block(event)
      return
    }
    case 'beforeinput':
    case 'paste':
    case 'cut':
      if (target && inReadonlyOrSafe(target, root)) return
      block(event)
      return
    default:
      block(event)
  }
}

/** Capture-phase handler for blocked controls inside the archived header or right sidebar. */
export function handleRestrictedZoneEvent(event: Event, blockedSelector: string, zone: Element): void {
  const target = elementOf(event.target)
  if (!target || !closestInside(target, blockedSelector, zone)) return
  if (event.type === 'keydown' && !isActivationKey(event as KeyboardEvent)) return
  event.preventDefault()
  event.stopImmediatePropagation()
}
