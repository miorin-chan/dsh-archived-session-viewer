import { control, readingControls } from './controls.js'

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
.asv-native [data-composer-seat], .asv-native [data-conversation-region="composer"],
.asv-native [data-text-interaction-surface], .asv-native [data-conversation-tabs],
.asv-native [data-clock] :is(button, [role="button"]):not([data-clock] > button:first-of-type),
.asv-native :is(form, textarea, input:not([type="checkbox"]), [contenteditable="true"]) { display: none !important }
.asv-native :is(${control}):not(${readingControls}) { cursor: default; interactivity: inert }
.asv-native :is(button, [role="button"]):not(${readingControls}) { opacity: .55 }
@container (max-width: 480px) {
  .asv-header { padding-inline-end: 12px; gap: 6px }
}
`
