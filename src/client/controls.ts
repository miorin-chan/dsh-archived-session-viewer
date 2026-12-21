import { ARCHIVE_SAFE } from '@miorin/dsh-session-list/archive'
import {
  BLOCKED_TRANSCRIPT_PLUGINS,
  COMPOSER_STAT_CONTROLS,
  CONVERSATION_EVENTS,
  createReadonlyConversationGuard,
  READONLY_VIEW_PLUGINS,
  SESSION_PANEL_CONTROLS,
} from '@miorin/dsh-readonly-conversation'

export { CONVERSATION_EVENTS }

export const SELF = '@miorin/dsh-archived-session-viewer'

const [SCHEDULE, TIMELINE] = BLOCKED_TRANSCRIPT_PLUGINS
const LIVESHARE = '[data-plugin="@deepseek-ai/dsh-experimental-liveshare"]'
const TERMINAL = '[data-plugin="@deepseek-ai/dsh-client-ui-sidebar-terminal"]'
export const PRESET_SWITCH = '[data-plugin="@miorin/dsh-agent-preset-switch"]'

/** Native header entries hidden or rendered inert while viewing an archive. */
export const HIDDEN_HEADER_PLUGINS = `${SCHEDULE}, ${LIVESHARE}`
export const BLOCKED_HEADER_PLUGINS = `${HIDDEN_HEADER_PLUGINS}, ${PRESET_SWITCH}`

/** Right-sidebar tab kinds and guide/body selectors disabled in archived sessions. */
export const BLOCKED_SIDEBAR_KINDS = ['terminal', 'schedule', 'timeline'] as const
export const BLOCKED_SIDEBAR_TARGETS = [
  ...BLOCKED_SIDEBAR_KINDS.map(kind => `[data-sidebar-right-guide-entry="${kind}"]`),
  TERMINAL, SCHEDULE, TIMELINE,
].join(', ')

export const archiveGuard = createReadonlyConversationGuard({
  selfPlugin: SELF,
  safeAttr: ARCHIVE_SAFE,
  allowBranch: true,
  composer: 'resident',
  extraReadingControls: [...COMPOSER_STAT_CONTROLS, ...SESSION_PANEL_CONTROLS],
  readonlyViews: READONLY_VIEW_PLUGINS,
  contextMenuTargets: ['[data-session-panel-project]'],
})

const ACTIVATION_KEYS = new Set(['Enter', ' ', 'ContextMenu'])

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

/** Capture-phase handler for blocked controls inside the archived header or right sidebar. */
export function handleRestrictedZoneEvent(event: Event, blockedSelector: string, zone: Element): void {
  const target = typeof (event.target as Partial<Element> | null)?.closest === 'function' ? event.target as Element : null
  const hit = target?.closest(blockedSelector) ?? null
  if (hit === null || !zone.contains(hit)) return
  if (event.type === 'keydown') {
    const keyEvent = event as KeyboardEvent
    if (!ACTIVATION_KEYS.has(keyEvent.key) && !(keyEvent.key === 'F10' && keyEvent.shiftKey)) return
  }
  event.preventDefault()
  event.stopImmediatePropagation()
}
