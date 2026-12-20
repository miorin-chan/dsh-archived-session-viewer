import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'

export const ID = 'dsh-archived-session-viewer'
const en = {
  view: 'View archived chat', readonly: 'Archived · Read only', back: 'Back',
  viewHint: 'Archived · Open in read-only mode',
  loading: 'Loading messages…', failed: 'Could not load this chat.', retry: 'Retry', unavailable: 'This archive is no longer available.',
  searchTimedOut: 'Part of the search timed out. Results may be incomplete.',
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
  },
  ja: {
    view: 'アーカイブした会話を表示', readonly: 'アーカイブ済み · 読み取り専用', back: '戻る',
    viewHint: 'アーカイブ済み · 読み取り専用で開けます',
    loading: '読み込み中…', failed: '会話を読み込めませんでした。', retry: '再試行', unavailable: 'このアーカイブは表示できません。',
    searchTimedOut: '検索の一部がタイムアウトしました。結果が不完全な場合があります。',
  },
  de: {
    view: 'Archivierten Chat ansehen', readonly: 'Archiviert · Schreibgeschützt', back: 'Zurück',
    viewHint: 'Archiviert · Schreibgeschützt öffnen',
    loading: 'Nachrichten werden geladen…', failed: 'Chat konnte nicht geladen werden.', retry: 'Erneut versuchen',
    unavailable: 'Dieses Archiv ist nicht mehr verfügbar.',
    searchTimedOut: 'Ein Teil der Suche hat das Zeitlimit überschritten. Die Ergebnisse sind möglicherweise unvollständig.',
  },
  es: {
    view: 'Ver chat archivado', readonly: 'Archivado · Solo lectura', back: 'Volver',
    viewHint: 'Archivado · Abrir en modo de solo lectura',
    loading: 'Cargando mensajes…', failed: 'No se pudo cargar el chat.', retry: 'Reintentar', unavailable: 'Este archivo ya no está disponible.',
    searchTimedOut: 'Una parte de la búsqueda superó el tiempo de espera. Los resultados pueden estar incompletos.',
  },
  fr: {
    view: 'Lire la discussion archivée', readonly: 'Archivée · Lecture seule', back: 'Retour',
    viewHint: 'Archivée · Ouvrir en lecture seule',
    loading: 'Chargement des messages…', failed: 'Impossible de charger la discussion.', retry: 'Réessayer',
    unavailable: 'Cette archive n’est plus disponible.',
    searchTimedOut: 'Une partie de la recherche a dépassé le délai imparti. Les résultats peuvent être incomplets.',
  },
  pt: {
    view: 'Ver conversa arquivada', readonly: 'Arquivada · Somente leitura', back: 'Voltar',
    viewHint: 'Arquivada · Abrir em modo somente leitura',
    loading: 'Carregando mensagens…', failed: 'Não foi possível carregar a conversa.', retry: 'Tentar de novo',
    unavailable: 'Esta conversa arquivada não está mais disponível.',
    searchTimedOut: 'Uma parte da busca excedeu o tempo limite. Os resultados podem estar incompletos.',
  },
  ru: {
    view: 'Открыть архивный чат', readonly: 'В архиве · Только чтение', back: 'Назад',
    viewHint: 'В архиве · Открыть только для чтения',
    loading: 'Загрузка сообщений…', failed: 'Не удалось загрузить чат.', retry: 'Повторить', unavailable: 'Архивный чат больше недоступен.',
    searchTimedOut: 'Время ожидания части поиска истекло. Результаты могут быть неполными.',
  },
} satisfies Record<string, typeof en>
