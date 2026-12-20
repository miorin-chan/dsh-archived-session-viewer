import type { HTMLAttributes, KeyboardEvent, SyntheticEvent } from 'react'
import { ARCHIVE_SAFE } from '@miorin/dsh-session-list/archive'

/** DSH slot anchors name the package that rendered their content; host packages share this scope. */
export const NATIVE_OWNER = '@deepseek-ai/'
/** The viewer mounts the native conversation through its own slot, so its anchor wraps the whole transcript. */
export const SELF = '@miorin/dsh-archived-session-viewer'
export const SAFE = `[${ARCHIVE_SAFE}]`
const VOUCHED = `${SAFE}, ${SAFE} *`
export const PLUGIN_ANCHOR = `[data-plugin]:not([data-plugin^="${NATIVE_OWNER}"], [data-plugin="${SELF}"])`

/**
 * DSH 0.3.0-rc.4 controls that open the right sidebar, which only an open Session has: Markdown file links and
 * file mentions (every Markdown button besides image previews and code actions) and compaction summaries.
 * They stay inert even where a plugin vouches for the Markdown it renders.
 */
export const sidebarOnly = [
  ':is([data-text-interaction-source], [data-markdown-variant]) button:not(:has(img), [data-code-block-banner] *)',
  'button[data-compaction-seq]',
].join(', ')

// DSH 0.3.0-rc.4 host controls that read the transcript, open what it names or start a new chat from it.
// The plugin anchor rule below keeps plugin content out even where it sits inside these regions.
export const readingControls = [
  // Copy and branch. Plugin actions in the same row render inside their own anchors.
  '[data-clock] > button',
  '[data-clock="end"] > span > span > button[aria-haspopup="dialog"]',
  // Session totals and context use beside the composer; each opens a dialog of readings.
  '[data-composer-stat] > button[aria-haspopup="dialog"]',
  '[data-composer-dock] > span > button[aria-haspopup="dialog"]',
  // Links, image previews and code actions in message text and attachments.
  '[data-text-interaction-source] :is(a[href], button)',
  '[data-message-attachments] button',
  '[data-code-block-banner] button',
  '[data-chat-history] > button',
  'nav button[data-index]',
  '[data-conversation-overscroll] + div > button:only-child',
  'button[data-turn-process]', 'button[data-process-activity]',
  '[data-disclosure-row][aria-expanded]', '[data-disclosure-row] > button[aria-expanded]',
  'summary',
].join(', ')

export const control = 'button, [role="button"], a, [role="link"], [aria-haspopup], input, textarea, select, [contenteditable="true"], summary'

/**
 * Whether a control inside the archive transcript may act.
 * A plugin vouches for its own subtree with ARCHIVE_SAFE; other plugin content stays inert.
 * The stylesheet applies the same rule, so allowed controls are exactly those that look live.
 */
export function allowed(element: Element, root: Element): boolean {
  if (element.matches(sidebarOnly)) return false
  if (element.closest(SAFE) !== null) return true
  for (let node: Element | null = element; node !== null && node !== root; node = node.parentElement) {
    if (node.matches(PLUGIN_ANCHOR)) return false
  }
  return element.matches(readingControls)
}

function block(event: SyntheticEvent) {
  event.preventDefault()
  event.stopPropagation()
}

/** Pointer and keyboard targets are elements; anything else activates nothing. */
function elementOf(target: EventTarget | null): Element | null {
  return typeof (target as Partial<Element> | null)?.closest === 'function' ? target as Element : null
}

function canActivate(event: SyntheticEvent<HTMLDivElement>) {
  const target = elementOf(event.target)
  if (target === null || !event.currentTarget.contains(target)) return false
  const found = target.closest(control)
  return found !== null && event.currentTarget.contains(found) && allowed(found, event.currentTarget)
}

function guardActivation(event: SyntheticEvent<HTMLDivElement>) {
  if (!canActivate(event)) block(event)
}

/**
 * Native web links may prefer the right sidebar's browser, which the archive panel lacks.
 * Skipping their handler leaves the anchor's own `target="_blank"`, the same fallback the host uses.
 */
export const WEB_LINK = '[data-text-interaction-source] a[href][target="_blank"]'

function guardClick(event: SyntheticEvent<HTMLDivElement>) {
  if (!canActivate(event)) block(event)
  else if (elementOf(event.target)?.closest(WEB_LINK)) event.stopPropagation()
}

function guardPress(event: SyntheticEvent<HTMLDivElement>) {
  if (!canActivate(event)) event.stopPropagation() // Keep native text selection and scrolling.
}

function guardKey(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key === 'Escape' || event.key === 'Tab') return
  if (event.metaKey || event.ctrlKey) {
    if (!['a', 'c', 'f'].includes(event.key.toLowerCase())) block(event)
    return
  }
  // Enter and Space press a control; the menu keys open the context menu of a link, file or image.
  if (['Enter', ' ', 'ContextMenu'].includes(event.key) || (event.key === 'F10' && event.shiftKey)) {
    guardActivation(event)
    return
  }
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Shift'].includes(event.key)) block(event)
}

/** Escape first closes what a reading control opened: a usage dialog, a picker or an image preview. */
export const OPEN_LAYER = '[aria-expanded="true"], [popover], dialog, [role="dialog"], [aria-modal="true"]'

export function inLayer(target: EventTarget | null): boolean {
  return elementOf(target)?.closest(OPEN_LAYER) != null
}

// Only the archive transcript handles these events. Sidebar and panel navigation stay native.
// Dragging out stays native; nothing may be dropped or pasted into the archive.
export const archiveEvents: HTMLAttributes<HTMLDivElement> = {
  onPointerDownCapture: guardPress, onMouseDownCapture: guardPress, onClickCapture: guardClick,
  onDoubleClickCapture: block, onAuxClickCapture: guardActivation, onContextMenuCapture: guardActivation,
  onKeyDownCapture: guardKey, onBeforeInputCapture: block, onPasteCapture: block, onCutCapture: block,
  onDragEnterCapture: block, onDragOverCapture: block, onDropCapture: block, onSubmitCapture: block,
}

/** The same decision as {@link allowed}, for controls the stylesheet disarms. */
export const disallowedControls = [
  `.asv-native :is(${sidebarOnly})`,
  `.asv-native :is(${control}):not(${readingControls}):not(${VOUCHED})`,
  `.asv-native ${PLUGIN_ANCHOR} :is(${control}):not(${VOUCHED})`,
].join(', ')
