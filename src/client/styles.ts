import { disallowedControls, PLUGIN_ANCHOR, readingControls, SAFE } from './controls.js'

const vouched = `${SAFE}, ${SAFE} *`

export const css = `
.asv-panel {
  display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; height: 100%;
  background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); container-type: inline-size;
}
.asv-header {
  display: flex; flex: none; align-items: center; gap: 10px; padding: 10px 28px 10px 20px;
  padding-inline-start: max(20px, var(--dsh-frame-leading-clearance, 0px));
  border-bottom: .5px solid var(--dsw-alias-border-l3);
}
.asv-header .asv-back { width: 28px; padding: 0; flex: none; -webkit-app-region: no-drag }
.asv-header h2 {
  margin: 0; min-width: 0; font-size: 16px; font-weight: 500; line-height: 30px;
  white-space: nowrap; text-overflow: ellipsis; overflow: hidden;
}
.asv-header [data-script='alphabetic']:lang(zh) { font-size-adjust: ex-height .56 }
.asv-header > :last-child { flex: none; white-space: nowrap }
.asv-note {
  display: flex; align-items: center; gap: 10px; margin: auto; padding: 20px; text-align: center;
  color: var(--dsw-alias-label-secondary); font-size: 14px;
}
.asv-native {
  display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; overflow: hidden;
  user-select: text; -webkit-user-select: text;
}
.asv-native [data-conversation-content] {
  --dsh-conversation-column-width: 100cqi;
  --dsh-chat-content-width: min(calc(100% - 32px), var(--dsh-chat-content-width-resolved, 880px));
}
.asv-native [data-conversation-scroll] { overscroll-behavior: contain }
.asv-native [data-text-interaction-surface], .asv-native [data-conversation-tabs],
.asv-native :is(form, textarea, input:not([type="checkbox"]), [contenteditable="true"]):not([data-composer-seat] *, ${vouched}) {
  display: none !important
}
/* Hide action-row buttons the archive refuses instead of showing them disabled. */
.asv-native [data-clock] :is(button, [role="button"]):not(${readingControls}):not(${vouched}),
.asv-native [data-clock] ${PLUGIN_ANCHOR} :is(button, [role="button"]):not(${vouched}) {
  display: none !important
}
:is(${disallowedControls}) { cursor: default; interactivity: inert }
:is(${disallowedControls}):is(button, [role="button"]):not([data-composer-seat] *) { opacity: .55 }

/* DSH 0.3.0-rc.4 renders the chain fallback beside an elected takeover. The archive keeps the resident
   composer, whose block shows why it is inert, and drops approval or question takeovers. */
.asv-native [data-slot="conversation.composer"] > [data-chain-overlay-fallback] { display: contents !important }
.asv-native [data-slot="conversation.composer"] > :not([data-chain-overlay-fallback]) { display: none !important }
/* The whole card is one unarchive target, as the native card that asks for a workspace.
   Source: @deepseek-ai/dsh-client-ui-conversation 0.3.0-rc.4, src/client/skeleton/InputBar.module.css,
   .cardWorkspaceTrigger. */
.asv-native[data-restorable] [data-composer-card] { --dsw-elevation-stroke-color: transparent; cursor: pointer }
.asv-native[data-restorable] [data-composer-card]::after {
  content: ''; position: absolute; inset: 0; box-sizing: border-box; pointer-events: none;
  border: 1px dashed currentColor; border-radius: var(--dsw-radius-panel);
  color: var(--dsw-alias-border-l4); transition: color 100ms ease;
}
@media (hover: hover) {
  .asv-native[data-restorable] [data-composer-card]:hover::after { color: var(--dsw-alias-state-business-primary) }
}
.asv-native[data-restorable] [data-composer-card]:has(.asv-restore:focus-visible)::after {
  color: var(--dsw-alias-state-business-primary)
}
/* A block leaves the model seat enabled; in the archive it is inert, so it takes the disabled label colour. */
.asv-native [data-composer-card] :is(button:enabled:not(.asv-restore), button:enabled:not(.asv-restore) *) {
  color: var(--dsw-alias-label-dimmed)
}
.asv-native[data-restorable] [data-composer-overlay] { bottom: 0; height: auto }
.asv-restore {
  position: absolute; inset: 0; z-index: 1; margin: 0; padding: 0; border: 0;
  border-radius: var(--dsw-radius-panel); background: transparent; cursor: pointer;
}
.asv-restore[aria-busy="true"] { cursor: progress }
.asv-restore:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
@container (max-width: 480px) {
  .asv-header { padding-inline-end: 12px; gap: 6px }
}
`
