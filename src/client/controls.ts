import type { HTMLAttributes, KeyboardEvent, SyntheticEvent } from 'react'

// DSH 0.3.0-rc.4 places copy first in each message's action row. Keep the other
// buttons out of the archive even when another plugin contributes a new action.
export const readingControls = [
  '[data-clock] > button:first-of-type',
  '[data-code-block-banner] button',
  '[data-chat-history] > button',
  'nav button[data-index]',
  '[data-conversation-overscroll] + div > button:only-child',
  'button[data-turn-process]', 'button[data-process-activity]',
  '[data-disclosure-row][aria-expanded]', '[data-disclosure-row] > button[aria-expanded]',
  'summary',
].join(', ')

export const control = 'button, [role="button"], a, [role="link"], [aria-haspopup], input, textarea, select, [contenteditable="true"], summary'

function block(event: SyntheticEvent) {
  event.preventDefault()
  event.stopPropagation()
}

function canActivate(event: SyntheticEvent<HTMLDivElement>) {
  const target = event.target
  if (!(target instanceof Element) || !event.currentTarget.contains(target)) return false
  return target.closest(control)?.matches(readingControls) === true
}

function guardActivation(event: SyntheticEvent<HTMLDivElement>) {
  if (!canActivate(event)) block(event)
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
  if (event.key === 'Enter' || event.key === ' ') {
    guardActivation(event)
    return
  }
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Shift'].includes(event.key)) block(event)
}

// Only the read-only transcript handles these events. Sidebar and panel navigation stay native.
export const archiveEvents: HTMLAttributes<HTMLDivElement> = {
  onPointerDownCapture: guardPress, onMouseDownCapture: guardPress, onClickCapture: guardActivation,
  onDoubleClickCapture: block, onAuxClickCapture: block, onContextMenuCapture: block,
  onKeyDownCapture: guardKey, onBeforeInputCapture: block, onPasteCapture: block, onCutCapture: block,
  onDragStartCapture: block, onDragEnterCapture: block, onDragOverCapture: block, onDropCapture: block, onSubmitCapture: block,
}
