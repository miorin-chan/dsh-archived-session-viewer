import {
  archiveZones, BLOCKED_HEADER_PLUGINS, BLOCKED_SIDEBAR_TARGETS, BLOCKED_TRANSCRIPT_PLUGINS, control,
  HIDDEN_HEADER_PLUGINS, HOST_REENTRY, PLUGIN_ANCHOR, PRESET_SWITCH, readingControls, READONLY_VIEWS, VOUCHED,
} from './controls.js'
import type { ArchiveState } from './viewer.js'

const liveInputScope = `${VOUCHED}, :is(${READONLY_VIEWS}) *`
const button = 'button, [role="button"]'

/**
 * Generate CSS scoped strictly to the open archive (its native header, main conversation,
 * right sidebar, and any open sidebar subagent descendants), leaving ordinary Sessions untouched.
 */
export function scopedCss(archive: ArchiveState): string {
  const { mainId, mainConv, conv, header, rightbar } = archiveZones(archive.id, archive.guardedSubagents)
  const disallowed = `${conv} :is(${BLOCKED_TRANSCRIPT_PLUGINS}) :is(${control}), ${conv} :is(${control}):not(${readingControls}):not(${VOUCHED})`
  const restorable = archive.restorable ? `
${mainConv} [data-composer-card] { --dsw-elevation-stroke-color: transparent; cursor: pointer }
${mainConv} [data-composer-card]::after {
  content: ''; position: absolute; inset: 0; box-sizing: border-box; pointer-events: none;
  border: 1px dashed currentColor; border-radius: var(--dsw-radius-panel);
  color: var(--dsw-alias-border-l4); transition: color 100ms ease;
}
@media (hover: hover) {
  ${mainConv} [data-composer-card]:hover::after { color: var(--dsw-alias-state-business-primary) }
}
${mainConv} [data-composer-card]:has(.asv-restore:focus-visible)::after {
  color: var(--dsw-alias-state-business-primary);
}
${mainConv} [data-composer-overlay] { bottom: 0; height: auto }
` : ''

  return `
/* Native header archive badge and disabled header mutations. */
[data-asv-badge="${mainId}"] { display: inline-flex; align-items: center; flex: none; white-space: nowrap }
${header} :is(${HIDDEN_HEADER_PLUGINS}) { display: none !important }
${header} ${PRESET_SWITCH} :is([data-header-badge-action-slot], .dshps-compact-icon) { display: none !important }
${header} ${PRESET_SWITCH} [data-header-badge] { cursor: default }
${header} :is(${BLOCKED_HEADER_PLUGINS}) button { pointer-events: none }

/* Guarded conversation surfaces (main archive and its sidebar subagents). */
${conv} { user-select: text; -webkit-user-select: text }
${conv} [data-text-interaction-surface],
${conv} [data-slot="conversation.input.dock"] :is(${BLOCKED_TRANSCRIPT_PLUGINS}),
${conv} :is(form, textarea, input:not([type="checkbox"]), [contenteditable="true"]):not([data-composer-seat] *, ${liveInputScope}) {
  display: none !important;
}
/* Disarm disallowed native controls and hide rejected action-row buttons; scope third-party
   plugin rules so host HOC/factory re-entry (data-slot-children) returns ownership to DSH. */
:is(${disallowed}) { cursor: default; interactivity: inert }
:is(${disallowed}):is(${button}):not([data-composer-seat] *) { opacity: .55 }
:is(${disallowed}):is([data-clock] *):is(${button}) { display: none !important }
@scope (${conv} ${PLUGIN_ANCHOR}) to (${HOST_REENTRY}) {
  :is(${control}):not(${VOUCHED}) { cursor: default; interactivity: inert }
  :is(${button}):not([data-composer-seat] *, ${VOUCHED}) { opacity: .55 }
  [data-clock] :is(${button}):not(${VOUCHED}) { display: none !important }
}

/* DSH 0.3.0-rc.4 renders the chain fallback beside an elected takeover. Keep the resident
   composer (whose block explains why it is inert) and hide approval or question takeovers. */
${conv} [data-slot="conversation.composer"] > [data-chain-overlay-fallback] { display: contents !important }
${conv} [data-slot="conversation.composer"] > :not([data-chain-overlay-fallback]) { display: none !important }

/* A block leaves the model seat enabled; in the archive it is inert, so it takes the disabled label colour. */
${conv} [data-composer-card] :is(button:enabled:not(.asv-restore), button:enabled:not(.asv-restore) *) {
  color: var(--dsw-alias-label-dimmed);
}
/* Source: @deepseek-ai/dsh-client-ui-conversation 0.3.0-rc.4, src/client/skeleton/InputBar.module.css,
   .cardWorkspaceTrigger. */
${restorable}
.asv-restore {
  position: absolute; inset: 0; z-index: 1; margin: 0; padding: 0; border: 0;
  border-radius: var(--dsw-radius-panel); background: transparent; cursor: pointer;
}
.asv-restore[aria-busy="true"] { cursor: progress }
.asv-restore:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}

/* Right sidebar: hide blocked guide cards and blocked mutating/terminal tab surfaces. */
${rightbar} :is(${BLOCKED_SIDEBAR_TARGETS}) { display: none !important }
`
}
