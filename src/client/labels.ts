import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'

export const ID = 'dsh-archived-session-viewer'
const en = {
  view: 'View archived chat', readonly: 'Archived · Read only', back: 'Back',
  loading: 'Loading messages…', failed: 'Could not load this chat.', retry: 'Retry', unavailable: 'This archive is no longer available.',
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { 'dsh-archived-session-viewer': keyof typeof en }
}

export type Translate = PropsLocale<typeof ID>['t']
export const LABELS = {
  en,
  zh: {
    view: '查看归档会话', readonly: '已归档 · 只读', back: '返回',
    loading: '正在加载消息…', failed: '无法加载这段会话。', retry: '重试', unavailable: '当前已无法查看这段归档会话。',
  },
  ja: {
    view: 'アーカイブした会話を表示', readonly: 'アーカイブ済み · 読み取り専用', back: '戻る',
    loading: '読み込み中…', failed: '会話を読み込めませんでした。', retry: '再試行', unavailable: 'このアーカイブは表示できません。',
  },
  de: {
    view: 'Archivierten Chat ansehen', readonly: 'Archiviert · Schreibgeschützt', back: 'Zurück',
    loading: 'Nachrichten werden geladen…', failed: 'Chat konnte nicht geladen werden.', retry: 'Erneut versuchen',
    unavailable: 'Dieses Archiv ist nicht mehr verfügbar.',
  },
  es: {
    view: 'Ver chat archivado', readonly: 'Archivado · Solo lectura', back: 'Volver',
    loading: 'Cargando mensajes…', failed: 'No se pudo cargar el chat.', retry: 'Reintentar', unavailable: 'Este archivo ya no está disponible.',
  },
  fr: {
    view: 'Lire la discussion archivée', readonly: 'Archivée · Lecture seule', back: 'Retour',
    loading: 'Chargement des messages…', failed: 'Impossible de charger la discussion.', retry: 'Réessayer',
    unavailable: 'Cette archive n’est plus disponible.',
  },
  pt: {
    view: 'Ver conversa arquivada', readonly: 'Arquivada · Somente leitura', back: 'Voltar',
    loading: 'Carregando mensagens…', failed: 'Não foi possível carregar a conversa.', retry: 'Tentar de novo',
    unavailable: 'Esta conversa arquivada não está mais disponível.',
  },
  ru: {
    view: 'Открыть архивный чат', readonly: 'В архиве · Только чтение', back: 'Назад',
    loading: 'Загрузка сообщений…', failed: 'Не удалось загрузить чат.', retry: 'Повторить', unavailable: 'Архивный чат больше недоступен.',
  },
} satisfies Record<string, typeof en>
