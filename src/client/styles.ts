import { control, readingControls } from './preview-controls.js'

export const css = `
.asv-action {
  display: inline-grid; place-items: center; flex: none; width: 24px; height: 24px; margin: -4px;
  padding: 0; border: 0; border-radius: var(--dsw-radius-xs); background: transparent;
  color: var(--dsw-alias-label-tertiary); cursor: pointer;
}
.asv-action:hover { color: var(--dsw-alias-label-primary) }
.asv-action:focus-visible { outline-offset: -2px }
.asv-reader.asv-reader {
  width: min(860px, 100%); height: min(84dvh, 920px); max-height: 100%; gap: 0; padding: 0;
  container-type: inline-size; color: var(--dsw-alias-label-primary);
}
.asv-header {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 16px 20px 14px 24px;
  border-bottom: .5px solid var(--dsw-alias-border-l1);
}
.asv-heading { min-width: 0; flex: 1 }
.asv-heading h2 {
  margin: 0; font-size: 16px; font-weight: 500; line-height: 24px; white-space: nowrap;
  text-overflow: ellipsis; overflow: hidden;
}
.asv-heading [data-script='alphabetic']:lang(zh) { font-size-adjust: ex-height .56 }
.asv-status, .asv-meta, .asv-note { display: flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary) }
.asv-status, .asv-meta { font-size: 12px; line-height: 18px }
.asv-reader .asv-filter { width: 224px; max-width: 100%; min-width: 0 }
.asv-reader .asv-close { width: 28px; padding: 0 }
.asv-native {
  display: flex; flex: 1; min-height: 0; min-width: 0; overflow: hidden;
  background: var(--dsw-alias-bg-base); user-select: text; -webkit-user-select: text;
}
.asv-native .asv-note { margin: auto; padding: 20px; text-align: center }
.asv-native [data-conversation-scroll] { overscroll-behavior: contain }
.asv-native [data-composer-seat], .asv-native [data-conversation-region="composer"],
.asv-native [data-text-interaction-surface], .asv-native [data-conversation-tabs],
.asv-native [data-clock] :is(button, [role="button"]):not([data-clock] > button:first-of-type),
.asv-native :is(form, textarea, input:not([type="checkbox"]), [contenteditable="true"]) { display: none !important }
.asv-native :is(${control}):not(${readingControls}) { cursor: default; interactivity: inert }
.asv-native :is(button, [role="button"]):not(${readingControls}) { opacity: .55 }
.asv-log {
  flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; outline-offset: -3px;
  background: var(--dsw-alias-bg-base);
  user-select: text; -webkit-user-select: text; overflow-wrap: anywhere;
}
.asv-thread {
  max-width: 748px; margin: 0 auto; padding: 24px 28px 36px;
  font-size: var(--dsh-content-font-size, 15px); line-height: 1.6;
}
.asv-thread > * + * { margin-top: 22px }
.asv-note { justify-content: center; font-size: 14px; padding: 6px 0 }
.asv-user { display: flex; flex-direction: column; align-items: flex-end }
.asv-bubble { max-width: 76%; white-space: pre-wrap }
.asv-literal { white-space: pre-wrap }
.asv-assistant > * + :not(.asv-meta) { margin-top: 12px }
.asv-file { display: block; font-size: 13px; color: var(--dsw-alias-label-secondary) }
.asv-meta { margin-top: 5px; color: var(--dsw-alias-label-tertiary) }
.asv-tool { color: var(--dsw-alias-label-secondary); font-size: 13px }
.asv-tool + .asv-tool { margin-top: 6px }
.asv-tool summary { cursor: pointer }
.asv-tool pre {
  margin: 8px 0; padding: 12px; background: var(--dsw-alias-bg-layer-1); border-radius: var(--dsw-radius-md);
  white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px;
}
@container (max-width: 650px) {
  .asv-header { padding: 12px 14px; gap: 8px }
  .asv-reader .asv-filter { order: 1; width: 100% }
  .asv-thread { padding: 18px 16px 24px }
  .asv-bubble { max-width: 88% }
}
`
