import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'

export const ID = 'dsh-archived-session-viewer'
const en = {
  view: 'View archived chat', readonly: 'Archived · Read only', close: 'Close',
  filter: 'Filter loaded messages', earlier: 'Load earlier messages', loading: 'Loading messages…',
  failed: 'Could not load messages.', retry: 'Retry', unavailable: 'This archive is no longer available.',
  empty: 'No messages to show.', noMatches: 'No matches in the loaded messages.',
  user: 'You', assistant: 'Assistant', tool: 'Tool call', result: 'Tool output', error: 'Tool error',
  interrupted: 'Interrupted', image: 'Image', file: 'File', copy: 'Copy code', copied: 'Copied', footnotes: 'Footnotes',
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { 'dsh-archived-session-viewer': keyof typeof en }
}

export type Translate = PropsLocale<typeof ID>['t']
export const LABELS = {
  en,
  zh: {
    view: '查看归档会话', readonly: '已归档 · 只读', close: '关闭', filter: '筛选已加载的消息', earlier: '加载更早的消息',
    loading: '正在加载消息…', failed: '加载消息失败。', retry: '重试', unavailable: '当前已无法查看这段归档会话。',
    empty: '暂无可显示的消息。', noMatches: '已加载的消息中没有匹配项。',
    user: '你', assistant: '助手', tool: '工具调用', result: '工具输出', error: '工具出错',
    interrupted: '已中断', image: '图片', file: '文件', copy: '复制代码', copied: '已复制', footnotes: '脚注',
  },
  ja: {
    view: 'アーカイブした会話を表示', readonly: 'アーカイブ済み · 読み取り専用', close: '閉じる', filter: '読み込み済みのメッセージを絞り込む',
    earlier: '以前のメッセージを読み込む', loading: '読み込み中…', failed: '読み込めませんでした。', retry: '再試行',
    unavailable: 'このアーカイブは表示できません。', empty: '表示するメッセージはありません。', noMatches: '読み込み済みのメッセージに一致はありません。',
    user: 'あなた', assistant: 'アシスタント', tool: 'ツール呼び出し', result: 'ツール出力', error: 'ツールエラー',
    interrupted: '中断', image: '画像', file: 'ファイル', copy: 'コードをコピー', copied: 'コピーしました', footnotes: '脚注',
  },
  de: {
    view: 'Archivierten Chat ansehen', readonly: 'Archiviert · Schreibgeschützt', close: 'Schließen', filter: 'Geladene Nachrichten filtern',
    earlier: 'Ältere Nachrichten laden', loading: 'Nachrichten werden geladen…', failed: 'Laden fehlgeschlagen.', retry: 'Erneut versuchen',
    unavailable: 'Dieses Archiv ist nicht mehr verfügbar.', empty: 'Keine Nachrichten zum Anzeigen.', noMatches: 'Keine Treffer in den geladenen Nachrichten.',
    user: 'Du', assistant: 'Assistent', tool: 'Werkzeugaufruf', result: 'Werkzeugausgabe', error: 'Werkzeugfehler',
    interrupted: 'Unterbrochen', image: 'Bild', file: 'Datei', copy: 'Code kopieren', copied: 'Kopiert', footnotes: 'Fußnoten',
  },
  es: {
    view: 'Ver chat archivado', readonly: 'Archivado · Solo lectura', close: 'Cerrar', filter: 'Filtrar mensajes cargados',
    earlier: 'Cargar mensajes anteriores', loading: 'Cargando mensajes…', failed: 'No se pudieron cargar los mensajes.', retry: 'Reintentar',
    unavailable: 'Este archivo ya no está disponible.', empty: 'No hay mensajes que mostrar.', noMatches: 'Sin coincidencias en los mensajes cargados.',
    user: 'Tú', assistant: 'Asistente', tool: 'Llamada a herramienta', result: 'Resultado de herramienta', error: 'Error de herramienta',
    interrupted: 'Interrumpido', image: 'Imagen', file: 'Archivo', copy: 'Copiar código', copied: 'Copiado', footnotes: 'Notas al pie',
  },
  fr: {
    view: 'Lire la discussion archivée', readonly: 'Archivée · Lecture seule', close: 'Fermer', filter: 'Filtrer les messages chargés',
    earlier: 'Charger les messages précédents', loading: 'Chargement des messages…', failed: 'Échec du chargement.', retry: 'Réessayer',
    unavailable: 'Cette archive n’est plus disponible.', empty: 'Aucun message à afficher.', noMatches: 'Aucun résultat dans les messages chargés.',
    user: 'Vous', assistant: 'Assistant', tool: 'Appel d’outil', result: 'Résultat de l’outil', error: 'Erreur de l’outil',
    interrupted: 'Interrompu', image: 'Image', file: 'Fichier', copy: 'Copier le code', copied: 'Copié', footnotes: 'Notes de bas de page',
  },
  pt: {
    view: 'Ver conversa arquivada', readonly: 'Arquivada · Somente leitura', close: 'Fechar', filter: 'Filtrar mensagens carregadas',
    earlier: 'Carregar mensagens anteriores', loading: 'Carregando mensagens…', failed: 'Não foi possível carregar as mensagens.', retry: 'Tentar de novo',
    unavailable: 'Esta conversa arquivada não está mais disponível.', empty: 'Nenhuma mensagem para mostrar.', noMatches: 'Nenhum resultado nas mensagens carregadas.',
    user: 'Você', assistant: 'Assistente', tool: 'Chamada de ferramenta', result: 'Saída da ferramenta', error: 'Erro da ferramenta',
    interrupted: 'Interrompido', image: 'Imagem', file: 'Arquivo', copy: 'Copiar código', copied: 'Copiado', footnotes: 'Notas de rodapé',
  },
  ru: {
    view: 'Открыть архивный чат', readonly: 'В архиве · Только чтение', close: 'Закрыть', filter: 'Фильтр загруженных сообщений',
    earlier: 'Загрузить предыдущие сообщения', loading: 'Загрузка сообщений…', failed: 'Не удалось загрузить сообщения.', retry: 'Повторить',
    unavailable: 'Архивный чат больше недоступен.', empty: 'Нет сообщений для отображения.', noMatches: 'Среди загруженных сообщений совпадений нет.',
    user: 'Вы', assistant: 'Ассистент', tool: 'Вызов инструмента', result: 'Результат инструмента', error: 'Ошибка инструмента',
    interrupted: 'Прервано', image: 'Изображение', file: 'Файл', copy: 'Копировать код', copied: 'Скопировано', footnotes: 'Сноски',
  },
} satisfies Record<string, typeof en>
