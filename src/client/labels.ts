import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'

export const ID = 'dsh-archived-session-viewer'
const en = {
  view: 'View archived chat', readonly: 'Archived · Read only',
  viewHint: 'Archived · Open in read-only mode',
  searchTimedOut: 'Part of the search timed out. Results may be incomplete.',
  restoreHint: 'Archived. Click to unarchive and continue', readonlyHint: 'Archived. Read only',
  restore: 'Unarchive and continue', restoreFailed: 'Could not unarchive this chat.', retry: 'Retry',
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { 'dsh-archived-session-viewer': keyof typeof en }
}

export type Translate = PropsLocale<typeof ID>['t']
export const LABELS = {
  en,
  zh: {
    view: '查看归档会话', readonly: '已归档 · 只读',
    viewHint: '已归档 · 可只读查看',
    searchTimedOut: '部分搜索已超时，结果可能不完整。',
    restoreHint: '已归档，点击取消归档并继续对话', readonlyHint: '已归档，仅可查看',
    restore: '取消归档并继续对话', restoreFailed: '无法取消归档这段会话。', retry: '重试',
  },
  ja: {
    view: 'アーカイブした会話を表示', readonly: 'アーカイブ済み · 読み取り専用',
    viewHint: 'アーカイブ済み · 読み取り専用で開けます',
    searchTimedOut: '検索の一部がタイムアウトしました。結果が不完全な場合があります。',
    restoreHint: 'アーカイブ済み。クリックするとアーカイブを解除して続けられます', readonlyHint: 'アーカイブ済み。閲覧のみ',
    restore: 'アーカイブを解除して続ける', restoreFailed: 'この会話のアーカイブを解除できませんでした。', retry: '再試行',
  },
  de: {
    view: 'Archivierten Chat ansehen', readonly: 'Archiviert · Schreibgeschützt',
    viewHint: 'Archiviert · Schreibgeschützt öffnen',
    searchTimedOut: 'Ein Teil der Suche hat das Zeitlimit überschritten. Die Ergebnisse sind möglicherweise unvollständig.',
    restoreHint: 'Archiviert. Klicken, um wiederherzustellen und fortzufahren', readonlyHint: 'Archiviert. Nur lesen',
    restore: 'Wiederherstellen und fortfahren', restoreFailed: 'Dieser Chat konnte nicht wiederhergestellt werden.', retry: 'Erneut versuchen',
  },
  es: {
    view: 'Ver chat archivado', readonly: 'Archivado · Solo lectura',
    viewHint: 'Archivado · Abrir en modo de solo lectura',
    searchTimedOut: 'Una parte de la búsqueda superó el tiempo de espera. Los resultados pueden estar incompletos.',
    restoreHint: 'Archivado. Haga clic para desarchivar y continuar', readonlyHint: 'Archivado. Solo lectura',
    restore: 'Desarchivar y continuar', restoreFailed: 'No se pudo desarchivar este chat.', retry: 'Reintentar',
  },
  fr: {
    view: 'Lire la discussion archivée', readonly: 'Archivée · Lecture seule',
    viewHint: 'Archivée · Ouvrir en lecture seule',
    searchTimedOut: 'Une partie de la recherche a dépassé le délai imparti. Les résultats peuvent être incomplets.',
    restoreHint: 'Archivée. Cliquez pour la désarchiver et continuer', readonlyHint: 'Archivée. Lecture seule',
    restore: 'Désarchiver et continuer', restoreFailed: 'Impossible de désarchiver cette discussion.', retry: 'Réessayer',
  },
  pt: {
    view: 'Ver conversa arquivada', readonly: 'Arquivada · Somente leitura',
    viewHint: 'Arquivada · Abrir em modo somente leitura',
    searchTimedOut: 'Uma parte da busca excedeu o tempo limite. Os resultados podem estar incompletos.',
    restoreHint: 'Arquivada. Clique para desarquivar e continuar', readonlyHint: 'Arquivada. Somente leitura',
    restore: 'Desarquivar e continuar', restoreFailed: 'Não foi possível desarquivar esta conversa.', retry: 'Tentar de novo',
  },
  ru: {
    view: 'Открыть архивный чат', readonly: 'В архиве · Только чтение',
    viewHint: 'В архиве · Открыть только для чтения',
    searchTimedOut: 'Время ожидания части поиска истекло. Результаты могут быть неполными.',
    restoreHint: 'В архиве. Нажмите, чтобы разархивировать и продолжить', readonlyHint: 'В архиве. Только чтение',
    restore: 'Разархивировать и продолжить', restoreFailed: 'Не удалось разархивировать этот чат.', retry: 'Повторить',
  },
} satisfies Record<string, typeof en>
