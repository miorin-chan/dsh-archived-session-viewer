import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'

export const ID = 'dsh-archived-session-viewer'
const en = {
  view: 'View archived chat', readonly: 'Archived · Read only', back: 'Back',
  viewHint: 'Archived · Open in read-only mode',
  loading: 'Loading messages…', failed: 'Could not load this chat.', retry: 'Retry', unavailable: 'This archive is no longer available.',
  searchTimedOut: 'Part of the search timed out. Results may be incomplete.',
  restoreHint: 'Archived. Click to unarchive and continue', readonlyHint: 'Archived. Read only',
  restore: 'Unarchive and continue', restoreFailed: 'Could not unarchive this chat.',
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { 'dsh-archived-session-viewer': keyof typeof en }
}

export type Translate = PropsLocale<typeof ID>['t']
export const LABELS = {
  en,
  zh: {
    view: '查看归档会话', readonly: '已归档 · 只读', back: '返回',
    viewHint: '已归档 · 可只读查看',
    loading: '正在加载消息…', failed: '无法加载这段会话。', retry: '重试', unavailable: '当前已无法查看这段归档会话。',
    searchTimedOut: '部分搜索已超时，结果可能不完整。',
    restoreHint: '已归档，点击取消归档并继续对话', readonlyHint: '已归档，仅可查看',
    restore: '取消归档并继续对话', restoreFailed: '无法取消归档这段会话。',
  },
  ja: {
    view: 'アーカイブした会話を表示', readonly: 'アーカイブ済み · 読み取り専用', back: '戻る',
    viewHint: 'アーカイブ済み · 読み取り専用で開けます',
    loading: '読み込み中…', failed: '会話を読み込めませんでした。', retry: '再試行', unavailable: 'このアーカイブは表示できません。',
    searchTimedOut: '検索の一部がタイムアウトしました。結果が不完全な場合があります。',
    restoreHint: 'アーカイブ済み。クリックするとアーカイブを解除して続けられます', readonlyHint: 'アーカイブ済み。閲覧のみ',
    restore: 'アーカイブを解除して続ける', restoreFailed: 'この会話のアーカイブを解除できませんでした。',
  },
  de: {
    view: 'Archivierten Chat ansehen', readonly: 'Archiviert · Schreibgeschützt', back: 'Zurück',
    viewHint: 'Archiviert · Schreibgeschützt öffnen',
    loading: 'Nachrichten werden geladen…', failed: 'Chat konnte nicht geladen werden.', retry: 'Erneut versuchen',
    unavailable: 'Dieses Archiv ist nicht mehr verfügbar.',
    searchTimedOut: 'Ein Teil der Suche hat das Zeitlimit überschritten. Die Ergebnisse sind möglicherweise unvollständig.',
    restoreHint: 'Archiviert. Klicken, um wiederherzustellen und fortzufahren', readonlyHint: 'Archiviert. Nur lesen',
    restore: 'Wiederherstellen und fortfahren', restoreFailed: 'Dieser Chat konnte nicht wiederhergestellt werden.',
  },
  es: {
    view: 'Ver chat archivado', readonly: 'Archivado · Solo lectura', back: 'Volver',
    viewHint: 'Archivado · Abrir en modo de solo lectura',
    loading: 'Cargando mensajes…', failed: 'No se pudo cargar el chat.', retry: 'Reintentar', unavailable: 'Este archivo ya no está disponible.',
    searchTimedOut: 'Una parte de la búsqueda superó el tiempo de espera. Los resultados pueden estar incompletos.',
    restoreHint: 'Archivado. Haz clic para desarchivar y continuar', readonlyHint: 'Archivado. Solo lectura',
    restore: 'Desarchivar y continuar', restoreFailed: 'No se pudo desarchivar este chat.',
  },
  fr: {
    view: 'Lire la discussion archivée', readonly: 'Archivée · Lecture seule', back: 'Retour',
    viewHint: 'Archivée · Ouvrir en lecture seule',
    loading: 'Chargement des messages…', failed: 'Impossible de charger la discussion.', retry: 'Réessayer',
    unavailable: 'Cette archive n’est plus disponible.',
    searchTimedOut: 'Une partie de la recherche a dépassé le délai imparti. Les résultats peuvent être incomplets.',
    restoreHint: 'Archivée. Cliquez pour la désarchiver et continuer', readonlyHint: 'Archivée. Lecture seule',
    restore: 'Désarchiver et continuer', restoreFailed: 'Impossible de désarchiver cette discussion.',
  },
  pt: {
    view: 'Ver conversa arquivada', readonly: 'Arquivada · Somente leitura', back: 'Voltar',
    viewHint: 'Arquivada · Abrir em modo somente leitura',
    loading: 'Carregando mensagens…', failed: 'Não foi possível carregar a conversa.', retry: 'Tentar de novo',
    unavailable: 'Esta conversa arquivada não está mais disponível.',
    searchTimedOut: 'Uma parte da busca excedeu o tempo limite. Os resultados podem estar incompletos.',
    restoreHint: 'Arquivada. Clique para desarquivar e continuar', readonlyHint: 'Arquivada. Somente leitura',
    restore: 'Desarquivar e continuar', restoreFailed: 'Não foi possível desarquivar esta conversa.',
  },
  ru: {
    view: 'Открыть архивный чат', readonly: 'В архиве · Только чтение', back: 'Назад',
    viewHint: 'В архиве · Открыть только для чтения',
    loading: 'Загрузка сообщений…', failed: 'Не удалось загрузить чат.', retry: 'Повторить', unavailable: 'Архивный чат больше недоступен.',
    searchTimedOut: 'Время ожидания части поиска истекло. Результаты могут быть неполными.',
    restoreHint: 'В архиве. Нажмите, чтобы разархивировать и продолжить', readonlyHint: 'В архиве. Только чтение',
    restore: 'Разархивировать и продолжить', restoreFailed: 'Не удалось разархивировать этот чат.',
  },
} satisfies Record<string, typeof en>
