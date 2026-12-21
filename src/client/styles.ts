import {
  archiveGuard, archiveZones, BLOCKED_HEADER_PLUGINS, BLOCKED_SIDEBAR_TARGETS, HIDDEN_HEADER_PLUGINS, PRESET_SWITCH,
} from './controls.js'
import type { ArchiveState } from './viewer.js'

/**
 * Generate CSS scoped strictly to the open archive (its native header, main conversation,
 * right sidebar, and any open sidebar subagent descendants), leaving ordinary Sessions untouched.
 */
export function scopedCss(archive: ArchiveState): string {
  const { mainId, mainConv, conv, header, rightbar } = archiveZones(archive.id, archive.guardedSubagents)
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
${archiveGuard.css(conv)}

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
