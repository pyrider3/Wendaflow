import {AppIcon} from './components/icons.jsx';
import {Inspector} from './components/inspector/Inspector.jsx';
import {ConfirmDialog} from './components/ConfirmDialog.jsx';
import {SettingsDialog} from './components/settings/SettingsDialog.jsx';
import {BrandMark} from './components/BrandMark.jsx';
import {Page,Group,Row,Fields,Field,Input,Select,Switch,Button,Chips,Status} from './components/settings/ui.jsx';
import {PersonalCloud} from './cloud/PersonalCloud.jsx';
import {mergeCloudIntoPickerItems,collectLocalCanvasesToUpload,computeCrossScreenViewport} from './cloud/syncHelpers.mjs';
import {isTemporaryCanvas,durableCanvasIndex,LIBRARY_KEY,mergeCanvases,loadLibrary,writeLibrary,openLibraryTab,visibleLibraryTabs,duplicateCanvasState,reorderLibraryTabs,libraryItems as listLibraryCanvases,summarizeCanvas,moveFolderInMeta,deleteFolderFromMeta,folderParentId} from './canvas/library.mjs';
import {storedZip} from './canvas/zip.mjs';
import {CanvasHome} from './components/CanvasWorkspace.jsx';
import {canEditCard,cardIds,pastedCardNodes} from './cards/interaction-policy.mjs';
import React, { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import { ThoughtEditor, quickThoughtCopy } from './quick-thought/QuickThought.jsx';
import { thoughtIds, boxThoughtIds, marqueeBounds, completeThoughtMarquee, attachThoughtChild, newThought, deletionBackups, removeNodeRecords } from './quick-thought/ideas.js';
import {removeSliceRecords,sliceBackups} from './quick-thought/slice.js';
import {useQuickSlice} from './quick-thought/useQuickSlice.js';
import { LOCAL_PROXY_URL, PUBLIC_WEB } from './localProxy.js';
import {CanvasCard} from './cards/CanvasCard.jsx';
import {GroupFrame, groupAccentColor} from './cards/GroupFrame.jsx';
import {ContextMenu} from './components/ContextMenu.jsx';
import {resolveContextMenuOpen, resolveMenuTargetNodes, sharedNodeColor, recolorNodes} from './components/contextMenuHelpers.mjs';
import {isGroupNode, containedNodeIds, containedCardCount, expandDragIdsWithGroups, groupBoundsForNodes, nextGroupTitle, smartGroupTitle, createGroupNode, resizeGroupRect, marqueeHitsScreenRect, sortNodesForRender, captureGroupMembers, refitGroupsAfterLayout, hiddenByCollapsedGroups, visualGroupRect, outermostLockedGroupFor, enclosingGroupsFor, isBigTitleActive, nextBorderStyle, captureAutoFitOwners, applyAutoFitToNodes, refitAutoFitGroupsForDrop, computeDetachPosition, collectSubtreeIds} from './canvas/groups.mjs';
import {cameraBounds,cardsInView,connectionInView} from './canvas/visibility.mjs';
import {PiModelOptions, PiThinkingOptions, parsePiSelection, piSelectionValue} from './components/PiOptions.jsx';
import {SuggestTextarea} from './components/SuggestTextarea.jsx';
import {TaskOverview} from './components/TaskOverview.jsx';
import {piEffortLevels, piModelGroups} from './components/ModelPanel.jsx';
import {PiHistory} from './components/PiHistory.jsx';
import {openJobStream} from './agents/job-stream.js';
import {EffortRail, ModelMenu, RunnerMark, RunnerMenu} from './components/ModelMenu.jsx';
import {ParallelModelPicker, buildParallelModelItems, pruneParallelSelection} from './components/ParallelModelPicker.jsx';
import { DEFAULT_CUSTOM_THEME, customThemeVars, normalizeCustomTheme } from './themes/custom-theme.mjs';
import { resolveThemeAttributes } from './themes/themeMeta.mjs';
import { LONG_PRESS_MS, shouldCancelLongPress, computeKeyboardInset, computeVisualViewportLayout, isKeyboardOpen, computeMobileFocusViewport, shouldTouchPanFromCard, updatePanVelocity, stepPanInertia } from './components/mobileViewport.mjs';
// Themes that were removed, and the closest one that replaces a saved choice of them.
const RETIRED_THEMES = { sage: 'fog', paper: 'notebook', midnight: 'obsidian', graphite: 'obsidian', starlight: 'obsidian' };
import {ExitAnimated} from './components/useExitAnimation.js';
const POP_EXIT = { inPlace: true, duration: 150, to: 'translateY(6px) scale(.97)' };
const BOTTOM_TOAST_EXIT = { duration: 170, to: 'translateY(10px) scale(.96)' };
const NO_WORKSPACE = '__none__';
import {ModelConnectionsPanel} from './components/ModelConnectionsPanel.jsx';
import {DEFAULT_OLLAMA, DEFAULT_CLOUD, loadLocalProfiles, loadCloudProfiles, resolveInitialChatModel, resolveModelProfile} from './components/modelProfiles.mjs';
import {AGENT_IDS, AGENT_LABELS, buildRunnerModelGroups, resolveRunnerEffortLevels} from './agents/catalog.mjs';
import {pinchViewport} from './canvas/pinch.mjs';
import {ThreadView} from './components/ThreadView.jsx';
import {ChatModeView, ViewModeSwitch, NEW_CHAT_LEAF} from './components/ChatModeView.jsx';
import './components/motion.css';
import {SelectionBranchPopover} from './cards/SelectionBranchPopover.jsx';
import {formatCanvasLink, resolveCanvasLink, resolveNodeInCanvas} from './canvas/canvasLinks.mjs';
import {searchAllCanvases} from './canvas/globalSearch.mjs';
import {threadIndex, threadPath, newestLeaf, resolveThreadLeaf, newestCardId} from './canvas/thread.mjs';
import {QuickThoughtSwitch} from './quick-thought/QuickThoughtSwitch.jsx';
import './styles.css';
import './themes/presets.css';
import './components/controls.css';
import './themes/contrast-black.css';
import './themes/dark-controls.css';
import './cards/thought-text.css';
import './quick-thought/motion.css';
import { normalizeWdf, remapNodes } from './canvas/document.mjs';
import {createGraphIndex, updateGraphIndex} from './canvas/graph-index.mjs';
import {tidyLayout} from './canvas/tidy-layout.mjs';
import { useCrispWorld } from './canvas/useCrispWorld.js';
import {viewportTransform,needsViewportSnapshot,ConnectionGeometry,connectionPath,LatestFrame,advanceViewport} from './canvas/camera.mjs';
import {useCanvasNodes} from './canvas/useCanvasNodes.js';
import {detachParent} from './canvas/parents.mjs';
import {diagramPrompt,parseDiagram,applyDiagram} from './canvas/ai-diagram.mjs';
import {usePlugins,PLUGINS} from './plugins/registry.js';
import {useComfyPlugin} from './plugins/comfyui/useComfyPlugin.jsx';
import {useAiControlPlugin} from './plugins/ai-control/useAiControlPlugin.jsx';
import {useDebatePlugin} from './plugins/debate/useDebatePlugin.jsx';
import {useVaultBridgePlugin} from './plugins/vault-bridge/useVaultBridgePlugin.jsx';
import {useAgentBridge} from './agent-api/useAgentBridge.js';
import {applyNodeOps,canvasMeta} from './agent-api/ops.mjs';
import './agent-api/agent-badge.css';
import {crossedDragThreshold,combineSelection,connectionIntent,updateRelationDragState,relativeIdeaPoint,directionalNeighbor,tabAction,applyMarqueeDomSelection} from './quick-thought/interactions.mjs';
import './quick-thought/interaction.css';
import './cards/selection.css';
import './themes/black-readability.css';
import './themes/gallery.css';
import './components/export-menu.css';
import './themes/dark-popovers.css';
import './components/polish.css';
import './cards/group-frame.css';
import './components/mobile.css';
import './components/desktop-window.css';

const AppearancePanel = lazy(() => import('./components/AppearancePanel.jsx').then((m) => ({ default: m.AppearancePanel })));
const AgentsPanel = lazy(() => import('./components/AgentsPanel.jsx').then((m) => ({ default: m.AgentsPanel })));
const CompareView = lazy(() => import('./cards/CompareView.jsx').then((m) => ({ default: m.CompareView })));
const PiLogin = lazy(() => import('./components/PiLogin.jsx').then((m) => ({ default: m.PiLogin })));
const PiSessionImport = lazy(() => import('./components/PiSessionImport.jsx').then((m) => ({ default: m.PiSessionImport })));
const ShortcutHelp = lazy(() => import('./quick-thought/ShortcutHelp.jsx').then((m) => ({ default: m.ShortcutHelp })));
const EMPTY_LIST = [];
import { pulseThought, animateSlice } from './quick-thought/motion.js';
import { createLazyCatalog, loadLocalePack, translate, localizeKnown } from './i18n/runtime.mjs';
import { AppErrorBoundary, SurfaceErrorBoundary } from './components/ErrorBoundary.jsx';
import { MobileMoreMenu, MobileDock } from './components/MobileChrome.jsx';
import { CanvasContextMenus } from './components/CanvasContextMenus.jsx';
import { SearchPanel, LibraryPanel, CanvasMiniMap, MergeWorkbench, RelationEditorPopover } from './components/WorkspaceOverlays.jsx';
import {
  CANVAS_INDEX_KEY, isNewerVersion, hasCopyableTextSelection, capturePointer,
  openCanvasDb, readCanvasState, writeCanvasState, deleteCanvasState,
  loadState, ancestors, patchLatestRequest, semanticPreview,
  findBranchPosition, isDescendant, outputAssets, localArtifactPath,
} from './canvas/canvasDb.mjs';
import { chatOptionSupport, contextAttachments, contextMessages, contextPlan, listOllamaModels, streamCloud, streamOllama } from './modelGateway';

const OFFICIAL_NOTIFICATION_SERVER = 'https://wendaflow.qnjyxh.xyz';
const APP_VERSION = '0.2.18';

const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta';
const CLOUD_FORMAT_PRESETS = {
  responses: { endpoint: 'https://api.openai.com/v1', model: 'gpt-5.4' },
  'openai-compatible': { endpoint: 'https://api.openai.com/v1', model: 'gpt-4.1-mini' },
  anthropic: { endpoint: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5' },
  gemini: { endpoint: GEMINI_ENDPOINT, model: 'gemini-2.5-flash' },
};
const DEFAULT_CHAT_OPTIONS = { thinking: false, reasoning: 'none', temperature: .7 };
// Older profiles stored a reasoning level separately from the thought toggle.
// The toggle now has one unambiguous meaning: off means no reasoning request.
const normalizeChatOptions = (options = {}) => {
  const resolved = { ...DEFAULT_CHAT_OPTIONS, ...options };
  return !resolved.thinking || resolved.reasoning === 'none' ? { ...resolved, thinking: false, reasoning: 'none' } : resolved;
};
const DEFAULT_AGENT_SETTINGS = {
  codex: { model: '', reasoning: 'high', accessMode: 'workspace-write', profile: '', ephemeral: true, addDir: '' },
  claude: { model: '', effort: 'high', permissionMode: 'default', maxTurns: '', verbose: false },
  deepseek: { profile: 'headless', reasoning: 'high', thinking: true },
  pi: { command: '', provider: '', model: '', thinking: '', permission: 'ask', readOnly: false, extraArgs: '', saveSession: true },
  antigravity: { command: '', model: '', effort: 'high', permissionMode: 'auto', sandbox: false },
  cursor: { command: '', model: '', permissionMode: 'default', apiKey: '' },
};
const UI_LANGUAGES = [
  ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['en', 'English'], ['ja', '日本語'], ['ko', '한국어'],
  ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['pt-BR', 'Português'], ['ru', 'Русский'], ['ar', 'العربية'],
];
const UI_COPY = {
  'zh-CN': { canvasHint: '拖动画布 · 右键框选 · Shift / Ctrl 多选 · Alt 拖动子树 · Delete 删除', empty: '空画布', emptyHint: '在下方输入第一句话开始', attach: '＋ 图片 / 文件', shortcut: 'Enter 发送 · Shift Enter 换行', chat: '对话', idea: '想法', action: '行动', newCanvas: '新画布 · 从零开始', rootHint: '输入一个问题，AI 将从零开始回答……', ideaHint: '记录一个不需要 AI 回答的想法……', dropChat: '松开以添加到这次对话', language: '界面语言', languageHint: '仅改变软件界面文字；卡片内容与 AI 回复不会被自动翻译。', save: '保存', saving: '保存中…', saved: '已保存', saveFailed: '保存失败', fitCanvas: '适应画布', autoLayout: '自动整理', minimap: '小地图', focusPath: '专注路径', allCanvases: '所有画布', search: '搜索', library: '资料库', settings: '设置', localArchives: '本地 WDF 存档', savedCanvases: '已保存的画布', importWdf: '导入 WDF', createCanvas: '创建新画布', createCanvasHint: '从一个空白输入框开始', appearance: '外观', appearanceHint: '选择适合环境的界面，画布内容不会改变。', modelConnections: '模型连接', modelConnectionsHint: '本地与云端 API', projectData: '项目数据', projectDataHint: '导入与导出', themeDisplay: '主题与显示', interfaceTheme: '界面主题', interfaceThemeHint: '基础主题与高对比度主题，后者优先保证读写清晰。', preview: '缩放预览', previewHint: '缩小画布时仅显示标题；关闭后卡片始终保持完整内容。', enabled: '已开启', disabled: '已关闭', customTheme: '自定义', customThemeHint: '颜色会立即应用，并保存在当前设备。', restoreColors: '恢复默认颜色', currentNode: '当前节点', selectedNodes: '个节点已选择', overview: '概览', context: '上下文', operations: '操作', manualInput: '手动输入', nodeActions: '节点操作', editNode: '编辑节点', retryModel: '换模型重试', searchPlaceholder: '搜索标题、问题、回答或模型…', noResults: '没有匹配的节点', results: '项结果', currentCanvas: '当前画布', uploadCurrent: '＋ 上传到当前输入', libraryEmpty: '还没有文件。可以在此上传，或从任意输入框添加文件。', navigate: '导航', close: '关闭' },
  'zh-TW': { canvasHint: '拖曳畫布 · 右鍵框選 · Shift / Ctrl 多選 · Alt 拖曳子樹 · Delete 刪除', empty: '空白畫布', emptyHint: '在下方輸入第一句話開始', attach: '＋ 圖片 / 檔案', shortcut: 'Enter 傳送 · Shift Enter 換行', chat: '對話', idea: '想法', action: '行動', newCanvas: '新畫布 · 從零開始', rootHint: '輸入問題，AI 將從零開始回答……', ideaHint: '記錄一個不需要 AI 回答的想法……', dropChat: '放開即可加入這次對話', language: '介面語言', languageHint: '僅變更軟體介面文字；卡片內容與 AI 回覆不會自動翻譯。' },
  en: { canvasHint: 'Drag canvas · Right-drag to select · Shift / Ctrl multi-select · Alt drag subtree · Delete', empty: 'Empty canvas', emptyHint: 'Start with your first message below', attach: '＋ Image / File', shortcut: 'Enter to send · Shift Enter for newline', chat: 'Chat', idea: 'Idea', action: 'Action', newCanvas: 'New canvas · Start from scratch', rootHint: 'Ask a question and let AI answer from scratch…', ideaHint: 'Capture an idea without an AI reply…', dropChat: 'Release to add to this conversation', language: 'Interface language', languageHint: 'Changes app controls only. Cards and AI responses are not translated.', save: 'Save', saving: 'Saving…', saved: 'Saved', saveFailed: 'Save failed', fitCanvas: 'Fit canvas', autoLayout: 'Auto arrange', minimap: 'Minimap', focusPath: 'Focus path', allCanvases: 'All canvases', search: 'Search', library: 'Library', settings: 'Settings', localArchives: 'Local WDF archives', savedCanvases: 'Saved canvases', importWdf: 'Import WDF', createCanvas: 'Create canvas', createCanvasHint: 'Start with an empty composer', appearance: 'Appearance', appearanceHint: 'Choose an interface for your environment. Canvas content will not change.', modelConnections: 'Model connections', modelConnectionsHint: 'Local and cloud APIs', projectData: 'Project data', projectDataHint: 'Import and export', themeDisplay: 'Theme and display', interfaceTheme: 'Interface theme', interfaceThemeHint: 'Standard and high-contrast themes for clear reading and writing.', preview: 'Zoom preview', previewHint: 'Show only titles when zoomed out. Turn this off to keep full card content at every zoom level.', enabled: 'On', disabled: 'Off', customTheme: 'Custom theme', customThemeHint: 'Colors apply instantly and are saved in this browser.', restoreColors: 'Restore default colors', currentNode: 'Current node', selectedNodes: 'nodes selected', overview: 'Overview', context: 'Context', operations: 'Actions', manualInput: 'Manual input', nodeActions: 'Node actions', editNode: 'Edit node', retryModel: 'Retry with another model', searchPlaceholder: 'Search titles, questions, answers, or models…', noResults: 'No matching nodes', results: 'results', currentCanvas: 'Current canvas', uploadCurrent: '＋ Upload to current input', libraryEmpty: 'No files yet. Upload here or add files from any composer.', navigate: 'Navigate', close: 'Close' },
  ja: { canvasHint: 'キャンバスをドラッグ · 右ドラッグで選択 · Shift / Ctrl 複数選択 · Alt で子ツリー移動 · Delete 削除', empty: '空のキャンバス', emptyHint: '下の入力欄から最初のメッセージを始めましょう', attach: '＋ 画像 / ファイル', shortcut: 'Enter 送信 · Shift Enter 改行', chat: '会話', idea: 'アイデア', action: '実行', newCanvas: '新しいキャンバス · ゼロから開始', rootHint: '質問を入力すると、AI がゼロから回答します…', ideaHint: 'AI の回答が不要なアイデアを記録…', dropChat: '離すとこの会話に追加されます', language: '表示言語', languageHint: 'アプリの操作表示のみ変更します。カードと AI の回答は翻訳されません。' },
  ko: { canvasHint: '캔버스 드래그 · 오른쪽 드래그로 선택 · Shift / Ctrl 다중 선택 · Alt 하위 트리 이동 · Delete 삭제', empty: '빈 캔버스', emptyHint: '아래 입력창에서 첫 메시지를 시작하세요', attach: '＋ 이미지 / 파일', shortcut: 'Enter 전송 · Shift Enter 줄바꿈', chat: '대화', idea: '아이디어', action: '실행', newCanvas: '새 캔버스 · 처음부터 시작', rootHint: '질문을 입력하면 AI가 처음부터 답변합니다…', ideaHint: 'AI 답변이 필요 없는 아이디어를 기록하세요…', dropChat: '놓으면 이 대화에 추가됩니다', language: '인터페이스 언어', languageHint: '앱 조작 문구만 변경됩니다. 카드와 AI 응답은 번역되지 않습니다.' },
  es: { canvasHint: 'Arrastra el lienzo · Botón derecho para seleccionar · Shift / Ctrl múltiple · Alt mueve subárbol · Supr eliminar', empty: 'Lienzo vacío', emptyHint: 'Empieza con tu primer mensaje abajo', attach: '＋ Imagen / Archivo', shortcut: 'Enter para enviar · Shift Enter para nueva línea', chat: 'Chat', idea: 'Idea', action: 'Acción', newCanvas: 'Nuevo lienzo · Empezar desde cero', rootHint: 'Escribe una pregunta y la IA responderá desde cero…', ideaHint: 'Guarda una idea sin respuesta de IA…', dropChat: 'Suelta para añadir a esta conversación', language: 'Idioma de la interfaz', languageHint: 'Solo cambia la interfaz. Las tarjetas y respuestas de IA no se traducen.' },
  fr: { canvasHint: 'Glisser le canevas · Clic droit pour sélectionner · Shift / Ctrl multiple · Alt déplace la branche · Suppr supprimer', empty: 'Canevas vide', emptyHint: 'Commencez avec votre premier message ci-dessous', attach: '＋ Image / Fichier', shortcut: 'Entrée pour envoyer · Maj Entrée pour nouvelle ligne', chat: 'Discussion', idea: 'Idée', action: 'Action', newCanvas: 'Nouveau canevas · Commencer de zéro', rootHint: 'Posez une question et l’IA répondra depuis zéro…', ideaHint: 'Notez une idée sans réponse de l’IA…', dropChat: 'Déposez pour ajouter à cette discussion', language: 'Langue de l’interface', languageHint: 'Change seulement l’interface. Les cartes et réponses IA ne sont pas traduites.' },
  de: { canvasHint: 'Leinwand ziehen · Rechts ziehen zum Auswählen · Shift / Ctrl Mehrfachauswahl · Alt Unterbaum bewegen · Entf löschen', empty: 'Leere Leinwand', emptyHint: 'Beginne unten mit deiner ersten Nachricht', attach: '＋ Bild / Datei', shortcut: 'Enter zum Senden · Shift Enter für Zeilenumbruch', chat: 'Chat', idea: 'Idee', action: 'Aktion', newCanvas: 'Neue Leinwand · Von vorn beginnen', rootHint: 'Stelle eine Frage, die KI antwortet von Grund auf…', ideaHint: 'Eine Idee ohne KI-Antwort festhalten…', dropChat: 'Loslassen, um zur Unterhaltung hinzuzufügen', language: 'Oberflächensprache', languageHint: 'Ändert nur die Bedienoberfläche. Karten und KI-Antworten werden nicht übersetzt.' },
  'pt-BR': { canvasHint: 'Arraste a tela · Botão direito para selecionar · Shift / Ctrl múltiplo · Alt move a subárvore · Delete excluir', empty: 'Tela vazia', emptyHint: 'Comece com sua primeira mensagem abaixo', attach: '＋ Imagem / Arquivo', shortcut: 'Enter para enviar · Shift Enter para nova linha', chat: 'Conversa', idea: 'Ideia', action: 'Ação', newCanvas: 'Nova tela · Começar do zero', rootHint: 'Digite uma pergunta e a IA responderá do zero…', ideaHint: 'Registre uma ideia sem resposta da IA…', dropChat: 'Solte para adicionar a esta conversa', language: 'Idioma da interface', languageHint: 'Altera apenas a interface. Cartões e respostas da IA não são traduzidos.' },
  ru: { canvasHint: 'Перетаскивание холста · Правая кнопка для выбора · Shift / Ctrl множественный выбор · Alt переместить ветвь · Delete удалить', empty: 'Пустой холст', emptyHint: 'Начните с первого сообщения ниже', attach: '＋ Изображение / файл', shortcut: 'Enter — отправить · Shift Enter — новая строка', chat: 'Диалог', idea: 'Идея', action: 'Действие', newCanvas: 'Новый холст · Начать с нуля', rootHint: 'Задайте вопрос, и ИИ ответит с нуля…', ideaHint: 'Запишите идею без ответа ИИ…', dropChat: 'Отпустите, чтобы добавить к этому диалогу', language: 'Язык интерфейса', languageHint: 'Меняет только интерфейс. Карточки и ответы ИИ не переводятся.' },
  ar: { canvasHint: 'اسحب اللوحة · زر الفأرة الأيمن للتحديد · Shift / Ctrl لتحديد متعدد · Alt لتحريك الفرع · Delete للحذف', empty: 'لوحة فارغة', emptyHint: 'ابدأ برسالتك الأولى في الأسفل', attach: '＋ صورة / ملف', shortcut: 'Enter للإرسال · Shift Enter لسطر جديد', chat: 'محادثة', idea: 'فكرة', action: 'إجراء', newCanvas: 'لوحة جديدة · ابدأ من الصفر', rootHint: 'اكتب سؤالاً وسيجيب الذكاء الاصطناعي من الصفر…', ideaHint: 'سجّل فكرة لا تحتاج إلى رد من الذكاء الاصطناعي…', dropChat: 'أفلت للإضافة إلى هذه المحادثة', language: 'لغة الواجهة', languageHint: 'يغيّر واجهة التطبيق فقط. لا تُترجم البطاقات وردود الذكاء الاصطناعي.' },
};
const NODE_COLORS = [
  ['default', '默认', ''], ['sage', '雾青', '#edf7f1'], ['amber', '琥珀', '#fff4dc'],
  ['rose', '玫瑰', '#fff0f0'], ['sky', '晴空', '#eef6ff'], ['lilac', '紫雾', '#f5efff'],
];

// UI_COPY stores short, keyed labels.  This companion table covers the longer
// interface phrases passed through tr().  A missing phrase deliberately falls
// back to English — never to Chinese — so mixed-language screens are avoided.
const PHRASE_PACKS = {
  'zh-TW': { 'Save': '儲存', 'Settings': '設定', 'Cancel': '取消', 'Done': '完成', 'Delete': '刪除', 'Close': '關閉', 'Action settings': '本次行動設定', 'Conversation settings': '本次對話設定', 'Model': '模型', 'Reasoning effort': '推理強度', 'Working directory': '工作目錄', 'Choose folder': '選擇資料夾', 'Artifacts': '產物', 'Action controls': '行動操作', 'Node actions': '節點操作', 'Current node': '目前節點', 'Context': '上下文', 'Actions': '操作', 'Question in this turn': '本輪問題', 'Delete links': '刪除連線' },
  ja: { 'Save': '保存', 'Settings': '設定', 'Cancel': 'キャンセル', 'Done': '完了', 'Delete': '削除', 'Close': '閉じる', 'Action settings': '実行設定', 'Conversation settings': '会話設定', 'Model': 'モデル', 'Reasoning effort': '推論の強さ', 'Working directory': '作業ディレクトリ', 'Choose folder': 'フォルダーを選択', 'Artifacts': '成果物', 'Action controls': '実行操作', 'Node actions': 'ノード操作', 'Current node': '現在のノード', 'Context': 'コンテキスト', 'Actions': '操作', 'Question in this turn': 'このターンの質問', 'Delete links': '接続を削除' },
  ko: { 'Save': '저장', 'Settings': '설정', 'Cancel': '취소', 'Done': '완료', 'Delete': '삭제', 'Close': '닫기', 'Action settings': '실행 설정', 'Conversation settings': '대화 설정', 'Model': '모델', 'Reasoning effort': '추론 강도', 'Working directory': '작업 디렉터리', 'Choose folder': '폴더 선택', 'Artifacts': '결과물', 'Action controls': '실행 제어', 'Node actions': '노드 작업', 'Current node': '현재 노드', 'Context': '컨텍스트', 'Actions': '작업', 'Question in this turn': '이번 대화의 질문', 'Delete links': '연결 삭제' },
  es: { 'Save': 'Guardar', 'Settings': 'Configuración', 'Cancel': 'Cancelar', 'Done': 'Listo', 'Delete': 'Eliminar', 'Close': 'Cerrar', 'Action settings': 'Configuración de acción', 'Conversation settings': 'Configuración de conversación', 'Model': 'Modelo', 'Reasoning effort': 'Esfuerzo de razonamiento', 'Working directory': 'Directorio de trabajo', 'Choose folder': 'Elegir carpeta', 'Artifacts': 'Resultados', 'Action controls': 'Controles de acción', 'Node actions': 'Acciones del nodo', 'Current node': 'Nodo actual', 'Context': 'Contexto', 'Actions': 'Acciones', 'Question in this turn': 'Pregunta de este turno', 'Delete links': 'Eliminar conexiones' },
  fr: { 'Save': 'Enregistrer', 'Settings': 'Paramètres', 'Cancel': 'Annuler', 'Done': 'Terminé', 'Delete': 'Supprimer', 'Close': 'Fermer', 'Action settings': 'Paramètres de l’action', 'Conversation settings': 'Paramètres de conversation', 'Model': 'Modèle', 'Reasoning effort': 'Effort de raisonnement', 'Working directory': 'Dossier de travail', 'Choose folder': 'Choisir un dossier', 'Artifacts': 'Livrables', 'Action controls': 'Contrôles d’action', 'Node actions': 'Actions du nœud', 'Current node': 'Nœud actuel', 'Context': 'Contexte', 'Actions': 'Actions', 'Question in this turn': 'Question de ce tour', 'Delete links': 'Supprimer les liens' },
  de: { 'Save': 'Speichern', 'Settings': 'Einstellungen', 'Cancel': 'Abbrechen', 'Done': 'Fertig', 'Delete': 'Löschen', 'Close': 'Schließen', 'Action settings': 'Aktionsoptionen', 'Conversation settings': 'Gesprächseinstellungen', 'Model': 'Modell', 'Reasoning effort': 'Denkaufwand', 'Working directory': 'Arbeitsverzeichnis', 'Choose folder': 'Ordner auswählen', 'Artifacts': 'Ergebnisse', 'Action controls': 'Aktionssteuerung', 'Node actions': 'Knotenaktionen', 'Current node': 'Aktueller Knoten', 'Context': 'Kontext', 'Actions': 'Aktionen', 'Question in this turn': 'Frage dieser Runde', 'Delete links': 'Verbindungen löschen' },
  'pt-BR': { 'Save': 'Salvar', 'Settings': 'Configurações', 'Cancel': 'Cancelar', 'Done': 'Concluído', 'Delete': 'Excluir', 'Close': 'Fechar', 'Action settings': 'Configurações da ação', 'Conversation settings': 'Configurações da conversa', 'Model': 'Modelo', 'Reasoning effort': 'Nível de raciocínio', 'Working directory': 'Diretório de trabalho', 'Choose folder': 'Escolher pasta', 'Artifacts': 'Resultados', 'Action controls': 'Controles da ação', 'Node actions': 'Ações do nó', 'Current node': 'Nó atual', 'Context': 'Contexto', 'Actions': 'Ações', 'Question in this turn': 'Pergunta desta rodada', 'Delete links': 'Excluir conexões' },
  ru: { 'Save': 'Сохранить', 'Settings': 'Настройки', 'Cancel': 'Отмена', 'Done': 'Готово', 'Delete': 'Удалить', 'Close': 'Закрыть', 'Action settings': 'Настройки действия', 'Conversation settings': 'Настройки диалога', 'Model': 'Модель', 'Reasoning effort': 'Уровень рассуждения', 'Working directory': 'Рабочая папка', 'Choose folder': 'Выбрать папку', 'Artifacts': 'Результаты', 'Action controls': 'Управление действием', 'Node actions': 'Действия узла', 'Current node': 'Текущий узел', 'Context': 'Контекст', 'Actions': 'Действия', 'Question in this turn': 'Вопрос этого шага', 'Delete links': 'Удалить связи' },
  ar: { 'Save': 'حفظ', 'Settings': 'الإعدادات', 'Cancel': 'إلغاء', 'Done': 'تم', 'Delete': 'حذف', 'Close': 'إغلاق', 'Action settings': 'إعدادات الإجراء', 'Conversation settings': 'إعدادات المحادثة', 'Model': 'النموذج', 'Reasoning effort': 'مستوى الاستدلال', 'Working directory': 'مجلد العمل', 'Choose folder': 'اختر مجلداً', 'Artifacts': 'المخرجات', 'Action controls': 'عناصر تحكم الإجراء', 'Node actions': 'إجراءات العقدة', 'Current node': 'العقدة الحالية', 'Context': 'السياق', 'Actions': 'الإجراءات', 'Question in this turn': 'سؤال هذه الجولة', 'Delete links': 'حذف الروابط' },
};

// Shared settings/navigation vocabulary.  Keep these explicit and offline: UI
// translation must never send card content or model output to a third party.
const COMPLETE_UI_PACKS = {
  'zh-TW': { 'About':'關於','Notifications':'通知','Current version':'目前版本','Official website':'官方網站','Notification service':'通知服務','Model connections':'模型連線','Appearance':'外觀','Project data':'專案資料','Local models':'本機模型','Cloud model library':'雲端模型庫','API configuration':'API 設定','Display name':'顯示名稱','Server URL':'服務位址','Model name':'模型名稱','Test connection':'測試連線','In-app notifications':'應用程式內通知','Receive notifications':'接收通知','Activation code':'啟用碼','Export WDF':'匯出 WDF','Import WDF':'匯入 WDF','Save':'儲存','Close':'關閉','Delete':'刪除','Cancel':'取消','Done':'完成' },
  ja: { 'About':'情報','Notifications':'通知','Current version':'現在のバージョン','Official website':'公式サイト','Notification service':'通知サービス','Model connections':'モデル接続','Appearance':'外観','Project data':'プロジェクトデータ','Local models':'ローカルモデル','Cloud model library':'クラウドモデルライブラリ','API configuration':'API 設定','Display name':'表示名','Server URL':'サーバー URL','Model name':'モデル名','Test connection':'接続をテスト','In-app notifications':'アプリ内通知','Receive notifications':'通知を受け取る','Activation code':'アクティベーションコード','Export WDF':'WDF をエクスポート','Import WDF':'WDF をインポート','Save':'保存','Close':'閉じる','Delete':'削除','Cancel':'キャンセル','Done':'完了' },
  ko: { 'About':'정보','Notifications':'알림','Current version':'현재 버전','Official website':'공식 웹사이트','Notification service':'알림 서비스','Model connections':'모델 연결','Appearance':'모양','Project data':'프로젝트 데이터','Local models':'로컬 모델','Cloud model library':'클라우드 모델 라이브러리','API configuration':'API 설정','Display name':'표시 이름','Server URL':'서버 URL','Model name':'모델 이름','Test connection':'연결 테스트','In-app notifications':'앱 내 알림','Receive notifications':'알림 받기','Activation code':'활성화 코드','Export WDF':'WDF 내보내기','Import WDF':'WDF 가져오기','Save':'저장','Close':'닫기','Delete':'삭제','Cancel':'취소','Done':'완료' },
  es: { 'About':'Acerca de','Notifications':'Notificaciones','Current version':'Versión actual','Official website':'Sitio web oficial','Notification service':'Servicio de notificaciones','Model connections':'Conexiones de modelos','Appearance':'Apariencia','Project data':'Datos del proyecto','Local models':'Modelos locales','Cloud model library':'Biblioteca de modelos en la nube','API configuration':'Configuración de API','Display name':'Nombre visible','Server URL':'URL del servidor','Model name':'Nombre del modelo','Test connection':'Probar conexión','In-app notifications':'Notificaciones en la aplicación','Receive notifications':'Recibir notificaciones','Activation code':'Código de activación','Export WDF':'Exportar WDF','Import WDF':'Importar WDF','Save':'Guardar','Close':'Cerrar','Delete':'Eliminar','Cancel':'Cancelar','Done':'Listo' },
  fr: { 'About':'À propos','Notifications':'Notifications','Current version':'Version actuelle','Official website':'Site officiel','Notification service':'Service de notifications','Model connections':'Connexions de modèles','Appearance':'Apparence','Project data':'Données du projet','Local models':'Modèles locaux','Cloud model library':'Bibliothèque de modèles cloud','API configuration':'Configuration API','Display name':'Nom affiché','Server URL':'URL du serveur','Model name':'Nom du modèle','Test connection':'Tester la connexion','In-app notifications':'Notifications intégrées','Receive notifications':'Recevoir les notifications','Activation code':'Code d’activation','Export WDF':'Exporter WDF','Import WDF':'Importer WDF','Save':'Enregistrer','Close':'Fermer','Delete':'Supprimer','Cancel':'Annuler','Done':'Terminé' },
  de: { 'About':'Info','Notifications':'Benachrichtigungen','Current version':'Aktuelle Version','Official website':'Offizielle Website','Notification service':'Benachrichtigungsdienst','Model connections':'Modellverbindungen','Appearance':'Darstellung','Project data':'Projektdaten','Local models':'Lokale Modelle','Cloud model library':'Cloud-Modellbibliothek','API configuration':'API-Konfiguration','Display name':'Anzeigename','Server URL':'Server-URL','Model name':'Modellname','Test connection':'Verbindung testen','In-app notifications':'In-App-Benachrichtigungen','Receive notifications':'Benachrichtigungen empfangen','Activation code':'Aktivierungscode','Export WDF':'WDF exportieren','Import WDF':'WDF importieren','Save':'Speichern','Close':'Schließen','Delete':'Löschen','Cancel':'Abbrechen','Done':'Fertig' },
  'pt-BR': { 'About':'Sobre','Notifications':'Notificações','Current version':'Versão atual','Official website':'Site oficial','Notification service':'Serviço de notificações','Model connections':'Conexões de modelos','Appearance':'Aparência','Project data':'Dados do projeto','Local models':'Modelos locais','Cloud model library':'Biblioteca de modelos na nuvem','API configuration':'Configuração de API','Display name':'Nome de exibição','Server URL':'URL do servidor','Model name':'Nome do modelo','Test connection':'Testar conexão','In-app notifications':'Notificações no aplicativo','Receive notifications':'Receber notificações','Activation code':'Código de ativação','Export WDF':'Exportar WDF','Import WDF':'Importar WDF','Save':'Salvar','Close':'Fechar','Delete':'Excluir','Cancel':'Cancelar','Done':'Concluído' },
  ru: { 'About':'О приложении','Notifications':'Уведомления','Current version':'Текущая версия','Official website':'Официальный сайт','Notification service':'Служба уведомлений','Model connections':'Подключения моделей','Appearance':'Внешний вид','Project data':'Данные проекта','Local models':'Локальные модели','Cloud model library':'Библиотека облачных моделей','API configuration':'Настройка API','Display name':'Отображаемое имя','Server URL':'URL сервера','Model name':'Название модели','Test connection':'Проверить подключение','In-app notifications':'Уведомления в приложении','Receive notifications':'Получать уведомления','Activation code':'Код активации','Export WDF':'Экспорт WDF','Import WDF':'Импорт WDF','Save':'Сохранить','Close':'Закрыть','Delete':'Удалить','Cancel':'Отмена','Done':'Готово' },
  ar: { 'About':'حول','Notifications':'الإشعارات','Current version':'الإصدار الحالي','Official website':'الموقع الرسمي','Notification service':'خدمة الإشعارات','Model connections':'اتصالات النماذج','Appearance':'المظهر','Project data':'بيانات المشروع','Local models':'النماذج المحلية','Cloud model library':'مكتبة النماذج السحابية','API configuration':'إعداد API','Display name':'اسم العرض','Server URL':'عنوان الخادم','Model name':'اسم النموذج','Test connection':'اختبار الاتصال','In-app notifications':'إشعارات داخل التطبيق','Receive notifications':'تلقي الإشعارات','Activation code':'رمز التفعيل','Export WDF':'تصدير WDF','Import WDF':'استيراد WDF','Save':'حفظ','Close':'إغلاق','Delete':'حذف','Cancel':'إلغاء','Done':'تم' },
};

let cachedTranslations = null;
function getTranslations() {
  if (!cachedTranslations) cachedTranslations = createLazyCatalog(UI_COPY, PHRASE_PACKS, COMPLETE_UI_PACKS);
  return cachedTranslations;
}
function translateLocale(locale, chinese, english) {
  if (locale === 'zh-CN') return chinese;
  if (locale === 'en') return english;
  return translate(getTranslations(), locale, chinese, english);
}

function readUiLanguage() {
  const value = localStorage.getItem('wendaflow-ui-language');
  return UI_LANGUAGES.some(([id]) => id === value) ? value : 'zh-CN';
}
// Helpers outside React resolve the current persisted locale on each invocation.
function tr(chinese, english) { return translateLocale(readUiLanguage(), chinese, english); }

function loadCanvasBoot() {
  const now = new Date().toISOString();
  try {
    const saved=JSON.parse(localStorage.getItem(CANVAS_INDEX_KEY));
    if(Array.isArray(saved?.canvases) && saved.canvases.length) {
      let policy={};try{policy=JSON.parse(localStorage.getItem('wendaflow-autosave-v1')||'{}');}catch{}
      const index=durableCanvasIndex(saved.canvases,saved.activeId,policy);
      return {canvases:index.canvases.map(canvas=>({...canvas,createdAt:canvas.createdAt||now,updatedAt:canvas.updatedAt||canvas.createdAt||now})),activeId:index.activeId};
    }
  } catch {}
  return {canvases:[{id:'canvas-main',name:tr('主画布','Main canvas'),createdAt:now,updatedAt:now,temporary:true}],activeId:'canvas-main'};
}

function formatCanvasTime(value, language = 'zh-CN') {
  if (!value) return translateLocale(language,'未知','Unknown');
  return new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function statusLabel(status, language = 'zh-CN') {
  const tr = (zh,en) => translateLocale(language,zh,en);
  const labels = {done:tr('已完成','Completed'),queued:tr('排队中','Queued'),running:tr('执行中','Running'),thinking:tr('思考中','Thinking'),streaming:tr('生成中','Generating'),approval:tr('等待授权','Awaiting approval'),failed:tr('失败','Failed'),stopped:tr('已暂停','Stopped')};
  return labels[status] || '';
}

function questionTitle(text, fallback = tr('新起点',"New starting point")) {
  // A node title is the user's actual question/idea, not a generated summary.
  // Keep every word; the compact canvas renderer decides how much to display.
  return (text || '').trim().replace(/\s+/g, ' ') || fallback;
}

function actionArtifacts(node) {
  const linked = outputAssets(node.content || '').map((asset, index) => ({ id: `link-${index}-${asset.url}`, name: asset.name, href: asset.url, localPath: /^[A-Za-z]:[\\/]/.test(asset.url) ? asset.url : '', image: asset.image, state: tr('生成内容',"Generated content") }));
  const generated = (node.execution?.artifacts || []).map((artifact, index) => ({ id: artifact.id || `generated-${index}-${artifact.name}`, jobId: node.execution?.jobId, name: artifact.name, href: artifact.url, localPath: artifact.localPath, image: artifact.image, state: artifact.state || tr('生成文件',"Generated file"), size: artifact.size }));
  const changed = String(node.execution?.after?.status || '').split(/\r?\n/).filter(Boolean).flatMap((line, index) => {
    const match = line.match(/^(.{1,2})\s+(.+)$/);
    if (!match) return [];
    const code = match[1].trim() || 'M';
    const file = match[2].split(' -> ').at(-1).trim();
    if (!file) return [];
    return [{ id: `file-${index}-${file}`, name: file, state: code.includes('?') || code.includes('A') ? tr('新增文件',"New file") : code.includes('D') ? tr('已删除',"Deleted") : tr('已修改',"Modified") }];
  });
  const seen = new Set();
  return [...generated, ...linked, ...changed].filter((item) => {
    const key = String(item.localPath || item.href || item.name || item.id).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function ModelPicker({ value, onChange, options, language }) {
  const tr = (zh,en) => translateLocale(language,zh,en);
  const [open, setOpen] = useState(false);
  const selected = options.find((item) => item.value === value) || options[0];
  return <div className="model-picker">
    <button type="button" className={open ? 'open' : ''} onClick={() => setOpen((state) => !state)} aria-haspopup="listbox" aria-expanded={open}><span>{selected?.label || tr('选择模型',"Select model")}</span><i>⌄</i></button>
    {open && <div className="model-picker-menu" role="listbox">{options.map((item) => <button type="button" role="option" aria-selected={item.value === value} key={item.value} className={item.value === value ? 'selected' : ''} onClick={() => { onChange(item.value); setOpen(false); }}><span>{item.label}</span><i>{item.value === value ? '✓' : ''}</i></button>)}</div>}
  </div>;
}

function App() {
  const canvasBoot = useMemo(loadCanvasBoot, []);
  const [canvases, setCanvases] = useState(()=>{
    let closed=[];try{closed=JSON.parse(localStorage.getItem('wendaflow-closed-canvases')||'[]');}catch{}
    return mergeCanvases(canvasBoot.canvases,Array.isArray(closed)?closed.map(c=>({...c,closedAt:c.closedAt||c.updatedAt||'legacy'})):[]);
  });
  const [workspaceMeta,setWorkspaceMeta]=useState(()=>{const meta=loadLibrary(localStorage,canvases);if(window.innerWidth<700)meta.sidebar=false;return meta;});
  const workspaceMetaRef=useRef(workspaceMeta);
  const canvasesRef=useRef(canvases);
  useLayoutEffect(()=>{canvasesRef.current=canvases;},[canvases]);
  const [canvasFilter,setCanvasFilter]=useState('all');
  const [canvasManagementOpen,setCanvasManagementOpen]=useState(true);
  const canvasPickerOpenerRef=useRef(null);
  const [workspaceBusy,setWorkspaceBusy]=useState(false);
  const workspaceBusyRef=useRef(false);
  const [canvasSummaries,setCanvasSummaries]=useState({});
  const [activeCanvasId, setActiveCanvasId] = useState(canvasBoot.activeId);
  const [canvasMenuOpen, setCanvasMenuOpen] = useState(()=>canvasBoot.canvases.some(canvas=>!canvas.temporary)&&(workspaceMeta.openTabs.length===0||Boolean(workspaceMeta.cards[canvasBoot.activeId]?.trashedAt)));
  const [closingPanels, setClosingPanels] = useState(new Set());
  const [editingCanvasId, setEditingCanvasId] = useState(null);
  const [saveStatus, setSaveStatus] = useState('');
  const imeComposingRef = useRef(false);
  const imePendingSaveRef = useRef(false);
  useEffect(() => {
    const start = () => { imeComposingRef.current = true; };
    const end = () => { imeComposingRef.current = false; if (imePendingSaveRef.current) { imePendingSaveRef.current = false; window.setTimeout(() => { if (!imeComposingRef.current) void saveCanvasRef.current?.(true); }, 400); } };
    document.addEventListener('compositionstart', start, true); document.addEventListener('compositionend', end, true);
    return () => { document.removeEventListener('compositionstart', start, true); document.removeEventListener('compositionend', end, true); };
  }, []);
  const saveCanvasRef = useRef(null);
  const [autosavePolicy,setAutosavePolicy]=useState(()=>{try{const value=JSON.parse(localStorage.getItem('wendaflow-autosave-v1')||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}});
  const autosavePolicyRef=useRef(autosavePolicy);
  const canvasDraftsRef=useRef(new Map());
  const discardedCanvasIdsRef=useRef(new Set());
  const canvasSavesRef=useRef(new Map());
  const canvasCloseQueueRef=useRef(Promise.resolve());
  function enableCanvasAutosave(id){const next={...autosavePolicyRef.current,[id]:true};localStorage.setItem('wendaflow-autosave-v1',JSON.stringify(next));autosavePolicyRef.current=next;setAutosavePolicy(next);}

  const [savedCanvases, setSavedCanvases] = useState([]);
  const [trashCanvases,setTrashCanvases]=useState([]);
  const transitionRequestRef=useRef(0);
  const archiveTombstones=useRef((()=>{try{return new Set(JSON.parse(localStorage.getItem('wendaflow-removed-archives')||'[]'));}catch{return new Set();}})());
  const [closedCanvases,setClosedCanvases]=useState(()=>{try{const saved=JSON.parse(localStorage.getItem('wendaflow-closed-canvases')||'[]');return Array.isArray(saved)?saved.filter(c=>c&&typeof c.id==='string').slice(0,20):[];}catch{return [];}});
  useEffect(()=>{localStorage.setItem('wendaflow-closed-canvases',JSON.stringify(closedCanvases));},[closedCanvases]);
  const say=(zh,en)=>uiLanguage.startsWith('zh')?zh:en;
  const [canvasLibraryStatus, setCanvasLibraryStatus] = useState('');
  const [canvasTransition, setCanvasTransition] = useState('');
  const [theme, setTheme] = useState(() => { const saved = localStorage.getItem('wonderful-theme'); return !saved ? 'contrast-light' : RETIRED_THEMES[saved] || (/^(contrast-(blue|amber|plum)|slate)$/.test(saved) ? 'obsidian' : saved); });
  const [uiLanguage, setUiLanguage] = useState(readUiLanguage);
  const selectUiLanguage = (next) => {
    void loadLocalePack(getTranslations(), next).finally(() => setUiLanguage(next));
  };
  const [quickThought, setQuickThought] = useState(()=>localStorage.getItem('wendaflow-quick-thought')==='1');
  const [quickEditor,setQuickEditor]=useState(null);
  const previousNodeType=useRef('conversation');
  const quickSpace=useRef(false);
  const quickCopy=quickThoughtCopy(uiLanguage);
  useEffect(()=>{localStorage.setItem('wendaflow-quick-thought',quickThought?'1':'0');},[quickThought]);
  useEffect(()=>{panFramesRef.current?.clear();dragFramesRef.current?.clear();resizeFramesRef.current?.clear();relationFramesRef.current?.clear();marqueeRectRef.current=null;relationRectRef.current=null;panInputRef.current=null;cameraGestureRef.current=false;publishNodeSizes();if(foldTimerRef.current)clearTimeout(foldTimerRef.current);setFoldingId(null);setInspectorOpen(false);setSelectedConnections([]);setLineSelectionMenu(null);setLinkingFrom(null);setDragging(null);setMarquee(null);setRelationDrag(null);relationDragRef.current=null;setEditingNode(null);setEditingGroupId(null);setInlineEditSize(null);setQuickEditor(null);quickBlankClick.current=null;clearQuickSlicePreview();setMobileSelectMode(false);setMobileComposerToolsOpen(false);},[activeCanvasId]);
  useEffect(()=>{
    const down=e=>{if(e.key===' '&&!e.target.closest?.('input,textarea,select,button,[contenteditable="true"]')){quickSpace.current=true;canvasRef.current?.classList.add('space-panning');e.preventDefault();}};
    const up=e=>{if(e.key===' '){quickSpace.current=false;canvasRef.current?.classList.remove('space-panning');}};const blur=()=>{quickSpace.current=false;canvasRef.current?.classList.remove('space-panning');};
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);
    return()=>{quickSpace.current=false;canvasRef.current?.classList.remove('space-panning');window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);};
  },[quickThought]);

  const tr = (chinese, english) => translateLocale(uiLanguage, chinese, english);
  const systemText = (value) => value ? localizeKnown(getTranslations(), uiLanguage, value) : value;
  const openExternalUrl = (url) => {
    if (!url) return;
    if (window.wonderfulWindow?.openExternal) {
      window.wonderfulWindow.openExternal(url).catch(() => window.open(url, '_blank', 'noopener,noreferrer'));
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };
  const colorLabel = (id) => ({default:tr('默认','Default'),sage:tr('雾青','Mist'),amber:tr('琥珀','Amber'),rose:tr('玫瑰','Rose'),sky:tr('晴空','Sky'),lilac:tr('紫雾','Lilac')})[id] || tr('默认','Default');
  const mergeGoalLabel = (goal) => ({'综合结论':tr('综合结论','Synthesize conclusions'),'并列比较':tr('并列比较','Compare side by side'),'找出冲突':tr('找出冲突','Find conflicts'),'制定行动':tr('制定行动','Plan actions')})[goal];
  const copy = useMemo(() => Object.fromEntries(Object.entries(UI_COPY.en).map(([key,english]) => [key,tr(UI_COPY['zh-CN'][key],english)])), [uiLanguage]);
  const text = (key, chinese = key) => copy[key] ?? chinese;
  // "Classic preview" is deliberately kept separate from camera zoom.  It
  // restores the reliable title-only preview that existed before the recent
  // staged rich-content experiment, and can be disabled completely.
  const [previewEnabled, setPreviewEnabled] = useState(() => localStorage.getItem('wonderful-preview-enabled') === 'true');
  const [customTheme, setCustomTheme] = useState(() => {
    try { return normalizeCustomTheme(JSON.parse(localStorage.getItem('wonderful-custom-theme') || '{}')); }
    catch { return DEFAULT_CUSTOM_THEME; }
  });
  const [enabledAgents, setEnabledAgents] = useState(() => {
    // Pi ships with Wendaflow and is always on; the other agents are opt-in from Settings → Agents.
    try { const saved = JSON.parse(localStorage.getItem('wendaflow-enabled-agents')); return ['pi', ...(Array.isArray(saved) ? saved.filter((id) => AGENT_LABELS[id] && id !== 'pi') : [])]; } catch { return ['pi']; }
  });
  const [agentDetection, setAgentDetection] = useState(null);
  const [piInfo, setPiInfo] = useState(null);
  const [piLevels, setPiLevels] = useState(null);
  const [piResources, setPiResources] = useState(null);
  const [workspaceConfig, setWorkspaceConfig] = useState(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [actionRunner, setActionRunner] = useState(() => localStorage.getItem('wonderful-action-runner') || '');
  const [actionOptionsOpen, setActionOptionsOpen] = useState(false);
  const [popLeft, setPopLeft] = useState(0);
  // Side-by-side comparison: variant A is the normal composer state, variant B carries its own runner/settings.
  const [compareMode, setCompareMode] = useState(false);
  const [variantB, setVariantB] = useState(null);
  const [activeVariant, setActiveVariant] = useState('A');
  const [compareGroupOpen, setCompareGroupOpen] = useState(null);
  const followedJobsRef = useRef(new Set());
  // Optional desktop notifications for "needs your approval" and "finished" while the page is in the background.
  const [systemNotifications, setSystemNotifications] = useState(() => { try { return localStorage.getItem('wendaflow-system-notify') === '1'; } catch { return false; } });
  async function changeSystemNotifications(on) {
    if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission();
    const granted = typeof Notification !== 'undefined' && Notification.permission === 'granted';
    const value = on && granted;
    setSystemNotifications(value);
    try { localStorage.setItem('wendaflow-system-notify', value ? '1' : '0'); } catch { /* storage blocked */ }
    if (on && !granted) notify(tr('浏览器没有允许通知，请在站点设置里开启。', 'The browser has not allowed notifications; enable them in the site settings.'));
  }
  function desktopNotify(title, body, nodeId) {
    if (!systemNotifications || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (document.hasFocus() && !document.hidden) return;
    try {
      const popup = new Notification(title, { body: String(body).slice(0, 160), tag: nodeId });
      popup.onclick = () => { window.focus(); const node = currentNodes().find((item) => item.id === nodeId); if (node) focusSearchResult(node); popup.close(); };
    } catch { /* notifications unavailable */ }
  }
  const [folderSettings, setFolderSettings] = useState(() => { try { return JSON.parse(localStorage.getItem('wendaflow-folder-settings') || '{}') || {}; } catch { return {}; } });
  const [projectInstructions, setProjectInstructions] = useState([]);
  const [piImportOpen, setPiImportOpen] = useState(false);
  const [piLoginOpen, setPiLoginOpen] = useState(false);
  // Pi answered, but has no account, key or model connection to work with yet.
  const piSignedOut = !PUBLIC_WEB && Array.isArray(piInfo?.models) && piInfo.models.length === 0;
  const [planFirst, setPlanFirst] = useState(false);
  // Per-run Pi choices from the composer's "More" panel. Resources stick between runs; compacting is one-shot.
  const [piResources_run, setPiResourcesRun] = useState(() => { try { return { skills: true, extensions: true, mcp: true, contextFiles: true, ...JSON.parse(localStorage.getItem('wendaflow-pi-run-resources') || '{}') }; } catch { return { skills: true, extensions: true, mcp: true, contextFiles: true }; } });
  const [piCompactFirst, setPiCompactFirst] = useState(false);
  // Session history of a Pi card, and a branch that rewinds that session to just before one of its messages.
  const [piHistoryNode, setPiHistoryNode] = useState(null);
  const [pendingPiFork, setPendingPiFork] = useState(null);
  const [closingPop, setClosingPop] = useState(null);
  const lastPopRef = useRef(null);
  const [favoriteModels, setFavoriteModels] = useState(() => { try { const saved = JSON.parse(localStorage.getItem('wendaflow-favorite-models') || '[]'); return new Set(Array.isArray(saved) ? saved : []); } catch { return new Set(); } });
  const toggleFavoriteModel = (value) => setFavoriteModels((current) => { const next = new Set(current); if (next.has(value)) next.delete(value); else next.add(value); try { localStorage.setItem('wendaflow-favorite-models', JSON.stringify([...next])); } catch {} return next; });
  const [agentModels, setAgentModels] = useState({});
  const agentModelsLoadingRef = useRef({});
  const [isolateRun, setIsolateRun] = useState(false);
  function resetCompare() { setCompareMode(false); setVariantB(null); setActiveVariant('A'); setPlanFirst(false); }
  function toggleCompare() {
    if (compareMode) { resetCompare(); return; }
    setVariantB({ runner: actionRunner, settings: JSON.parse(JSON.stringify(taskAgentSettings)) });
    setCompareMode(true); setActiveVariant('B'); setActionOptionsOpen(false);
  }
  const [chatOptionsOpen, setChatOptionsOpen] = useState(false);
  useEffect(() => {
    if (!actionOptionsOpen && !chatOptionsOpen) return undefined;
    const close = (event) => {
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        setActionOptionsOpen(false);
        setChatOptionsOpen(false);
        return;
      }
      if (!event.target.closest?.('.inline-agent-config')) {
        setActionOptionsOpen(false);
        setChatOptionsOpen(false);
      }
    };
    document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', close); };
  }, [actionOptionsOpen, chatOptionsOpen]);
  const [actionWorkspace, setActionWorkspace] = useState('');
  const [recentWorkspaces, setRecentWorkspaces] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('wendaflow-recent-workspaces'));
      return Array.isArray(saved) ? saved.filter((item) => typeof item === 'string' && item.trim()).slice(0, 5) : [];
    } catch { return []; }
  });
  const rememberRecentWorkspace = (folder) => {
    const clean = String(folder || '').trim();
    if (!clean) return;
    setRecentWorkspaces((current) => {
      const next = [clean, ...current.filter((item) => item !== clean)].slice(0, 5);
      try { localStorage.setItem('wendaflow-recent-workspaces', JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const [workspaceDraft, setWorkspaceDraft] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');
  const [agentSettings, setAgentSettings] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('wonderful-agent-settings')) || {};
      const oldCodexMode = saved.codex?.accessMode || saved.codex?.sandbox || 'workspace-write';
      return {
        codex: { ...DEFAULT_AGENT_SETTINGS.codex, ...saved.codex, accessMode: oldCodexMode },
        claude: { ...DEFAULT_AGENT_SETTINGS.claude, ...saved.claude },
        deepseek: { ...DEFAULT_AGENT_SETTINGS.deepseek, ...saved.deepseek },
        pi: { ...DEFAULT_AGENT_SETTINGS.pi, ...saved.pi },
        antigravity: { ...DEFAULT_AGENT_SETTINGS.antigravity, ...saved.antigravity },
        cursor: { ...DEFAULT_AGENT_SETTINGS.cursor, ...saved.cursor },
      };
    } catch { return JSON.parse(JSON.stringify(DEFAULT_AGENT_SETTINGS)); }
  });
  const [taskAgentSettings, setTaskAgentSettings] = useState(() => JSON.parse(JSON.stringify(agentSettings)));
  const [rootComposerOpen, setRootComposerOpen] = useState(false);
  const [rootComposerClosing, setRootComposerClosing] = useState(false);
  const [rootPosition, setRootPosition] = useState({ x: 220, y: 220 });
  const initial = useMemo(() => loadState(canvasBoot.activeId), []);
  const {nodes,setNodes,setNodesBackground,replaceNodes,currentNodes,beginHistory,endHistory,undoNodes,redoNodes,canUndo,canRedo} = useCanvasNodes(initial.nodes,activeCanvasId);
  const [selectedId, setSelectedId] = useState(initial.selectedId);
  const [selectedIds, setSelectedIds] = useState(new Set(initial.selectedId ? [initial.selectedId] : []));
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsClosing, setSettingsClosing] = useState(false);
  const [settingsSection, setSettingsSection] = useState('models');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState(() => {
    try { return JSON.parse(localStorage.getItem('wendaflow-notifications') || '[]'); } catch { return []; }
  });
  const [notificationSettings, setNotificationSettings] = useState(() => {
    try { return { enabled: true, deviceId: crypto.randomUUID?.() || `device-${Date.now()}`, ...JSON.parse(localStorage.getItem('wendaflow-notification-settings') || '{}'), serverUrl: OFFICIAL_NOTIFICATION_SERVER }; }
    catch { return { enabled: true, deviceId: crypto.randomUUID?.() || `device-${Date.now()}`, serverUrl: OFFICIAL_NOTIFICATION_SERVER }; }
  });
  const [notificationToast, setNotificationToast] = useState(null);
  const [notificationDetail, setNotificationDetail] = useState(null);
  const [updateCheckState, setUpdateCheckState] = useState('idle');
  const notificationToastTimerRef = useRef(null);
  const [localProfiles, setLocalProfiles] = useState(() => loadLocalProfiles(localStorage));
  const [activeLocalId, setActiveLocalId] = useState(() => localProfiles[0]?.id || '');
  const [ollamaStatus, setOllamaStatus] = useState('');
  const [cloudProfiles, setCloudProfiles] = useState(() => loadCloudProfiles(localStorage, sessionStorage));
  const [activeCloudId, setActiveCloudId] = useState(() => cloudProfiles[0]?.id || '');
  const [projectStatus, setProjectStatus] = useState('');
  const [collapsedIds, setCollapsedIds] = useState(new Set(initial.collapsedIds || []));
  const [newNodeId, setNewNodeId] = useState(null);
  const [foldingId, setFoldingId] = useState(null);
  const [revealingId, setRevealingId] = useState(null);
  const [deletingIds, setDeletingIds] = useState(new Set());
  const [deleteUndo, setDeleteUndo] = useState(null);
  const [restoringIds, setRestoringIds] = useState(new Set());
  const [measuredNodeSizes, setNodeSizes] = useState(new Map());
  const nodeSizes = measuredNodeSizes;
  const [previewFullSizes, setPreviewFullSizes] = useState(new Map());
  const resizingRef = useRef(null);
  const nodeSizesRef = useRef(new Map());
  const [viewport, setViewport] = useState({ x: 20, y: 20, zoom: 0.82 });
  const [previewLayoutActive, setPreviewLayoutActive] = useState(false);
  const [previewContentPhase, setPreviewContentPhase] = useState('full');
  const [draft, setDraft] = useState('');
  const [canvasFileDragActive, setCanvasFileDragActive] = useState(false);
  const canvasFileDragDepthRef = useRef(0);
  const [composerFileDragActive, setComposerFileDragActive] = useState(false);
  const composerFileDragDepthRef = useRef(0);
  // The model conversations start with; any model can be made the default from the model menu.
  const [defaultChatModel, setDefaultChatModel] = useState(() => { try { return localStorage.getItem('wendaflow-default-chat-model') || ''; } catch { return ''; } });
  const [model, setModel] = useState(() => {
    const saved = (() => { try { return localStorage.getItem('wendaflow-default-chat-model') || ''; } catch { return ''; } })();
    return resolveInitialChatModel(saved, cloudProfiles, localProfiles);
  });
  const makeDefaultChatModel = (value) => { setDefaultChatModel(value); try { localStorage.setItem('wendaflow-default-chat-model', value); } catch {} };
  // Each Pi model keeps the thinking level last chosen with it.
  const [piThinkingByModel, setPiThinkingByModel] = useState(() => { try { return JSON.parse(localStorage.getItem('wendaflow-pi-thinking-by-model') || '{}') || {}; } catch { return {}; } });
  const rememberPiThinking = (modelValue, level) => { if (!modelValue) return; setPiThinkingByModel((current) => { const next = { ...current, [modelValue]: level }; try { localStorage.setItem('wendaflow-pi-thinking-by-model', JSON.stringify(next)); } catch {} return next; }); };
  const [nodeType, setNodeType] = useState(quickThought ? 'thought' : 'conversation');
  const [drawBusy, setDrawBusy] = useState(false);
  const drawAbortRef = useRef(null);
  const [focusMode, setFocusMode] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  // Once the user opens the card details, they follow the selection until closed.
  const inspectorPinnedRef = useRef((() => { try { return localStorage.getItem('wendaflow-inspector-pinned') === '1'; } catch { return false; } })());
  function pinInspector(pinned) {
    inspectorPinnedRef.current = pinned;
    try { localStorage.setItem('wendaflow-inspector-pinned', pinned ? '1' : '0'); } catch {}
  }
  function openInspector() { pinInspector(true); setInspectorClosing(false); setInspectorOpen(true); setThreadLeafId(null); }
  function closeInspector() { pinInspector(false); setInspectorOpen(false); }
  const [inspectorClosing, setInspectorClosing] = useState(false);
  // Thread view: the line from a root to `threadLeafId`, read as a conversation. Null when closed.
  const [threadLeafId, setThreadLeafId] = useState(null);
  const [threadFocusId, setThreadFocusId] = useState(null);
  const threadLeafIdRef = useRef(null);
  threadLeafIdRef.current = threadLeafId;
  const threadTrailRef = useRef([]);
  const inspectorOpenRef = useRef(false);
  inspectorOpenRef.current = inspectorOpen;
  const [inspectorTab, setInspectorTab] = useState('actions');
  const [inspectorTitleExpanded, setInspectorTitleExpanded] = useState(false);
  const [branchingFrom, setBranchingFrom] = useState(null);
  const [linkingFrom, setLinkingFrom] = useState(null);
  const [linkType, setLinkType] = useState('reference');
  const [relationDrag, setRelationDrag] = useState(null);
  const [relationMenu, setRelationMenu] = useState(null);
  const [editingRelation, setEditingRelation] = useState(null);
  const [relationEditorClosing, setRelationEditorClosing] = useState(false);
  const [removingRelation, setRemovingRelation] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [contextMenuClosing, setContextMenuClosing] = useState(false);
  const [mergeWorkbench, setMergeWorkbench] = useState(false);
  const [mergeGoal, setMergeGoal] = useState('综合结论');
  const [pendingContextRelations, setPendingContextRelations] = useState([]);
  const [mindMapState, setMindMapState] = useState({ nodeId: null, status: '', suggestions: [], selected: [], mode: 'questions' });
  const [contextInspectorOpen, setContextInspectorOpen] = useState(false);
  const [inspectorContextCollapsed, setInspectorContextCollapsed] = useState(true);
  const [excludedContextIds, setExcludedContextIds] = useState(new Set());
  const [composerClosing, setComposerClosing] = useState(false);
  const [dragging, setDragging] = useState(null);
  const [panning, setPanning] = useState(null);
  const [marquee, setMarquee] = useState(null);
  // The marquee rectangle and card highlights update straight on the DOM once per
  // animation frame; React selection state only commits once when the pointer releases.
  const marqueeRef = useRef(null);
  marqueeRef.current = marquee;
  const marqueeElRef = useRef(null);
  const marqueeLiveRef = useRef(null);
  const marqueeFrameRef = useRef(0);
  const marqueeHitsRef = useRef('');
  const marqueePreviewRef = useRef(null);
  const multiCountElRef = useRef(null);
  const lastMultiCountRef = useRef(2);
  if (selectedIds.size > 1) lastMultiCountRef.current = selectedIds.size;
  useEffect(() => {
    if (marquee) return;
    window.cancelAnimationFrame(marqueeFrameRef.current);
    marqueeFrameRef.current = 0; marqueeLiveRef.current = null; marqueeHitsRef.current = '';
    if (marqueePreviewRef.current) {
      applyMarqueeDomSelection(marqueePreviewRef.current, selectedIds, multiCountElRef.current);
      marqueePreviewRef.current = null;
    }
  }, [marquee]);
  const [selectedConnections, setSelectedConnections] = useState([]);
  const [lineSelectionMenu, setLineSelectionMenu] = useState(null);
  const [resizing, setResizing] = useState(null);
  const [editingNode, setEditingNode] = useState(null);
  const [inlineEditSize, setInlineEditSize] = useState(null);
  const [editDraft, setEditDraft] = useState({ title: '', prompt: '', content: '', type: 'conversation', tags: '', note: '' });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchScope, setSearchScope] = useState('all');
  const [globalCanvasNodes, setGlobalCanvasNodes] = useState(() => new Map());
  const [chatMode, setChatMode] = useState(false);
  const [chatLeafId, setChatLeafId] = useState(null);
  const [chatExternalForkNode, setChatExternalForkNode] = useState(null);
  const pendingFocusNodeRef = useRef(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [storageWarning, setStorageWarning] = useState('');
  const [feedback,setFeedback]=useState(null);
  const [shortcutHelp,setShortcutHelp]=useState(false);
  const [confirmDialog,setConfirmDialog]=useState(null);
  const [editorHints,setEditorHints]=useState(()=>localStorage.getItem('wendaflow-editor-hints')!=='0');
  useEffect(()=>localStorage.setItem('wendaflow-editor-hints',editorHints?'1':'0'),[editorHints]);
  const [canvasHints,setCanvasHints]=useState(()=>localStorage.getItem('wendaflow-canvas-hints')!=='0');
  useEffect(()=>localStorage.setItem('wendaflow-canvas-hints',canvasHints?'1':'0'),[canvasHints]);
  const [cacheWarning,setCacheWarning]=useState('');
  useEffect(()=>{if(!feedback)return;const timer=setTimeout(()=>setFeedback(null),2400);return()=>clearTimeout(timer);},[feedback]);
  function notify(message){setFeedback({message,key:Date.now()});}
  const [parallelMode, setParallelMode] = useState(false);
  const [parallelMenuOpen, setParallelMenuOpen] = useState(false);
  useEffect(() => {
    let frame = 0, last = null;
    const paint = () => { frame = 0; if (!last) return; const { el, x, y } = last; el.style.setProperty('--glow-x', `${x}px`); el.style.setProperty('--glow-y', `${y}px`); };
    const move = (event) => {
      if (event.pointerType === 'touch') return;
      const el = event.target instanceof Element ? event.target.closest('.composer') : null;
      document.querySelectorAll('.composer.glowing').forEach((item) => { if (item !== el) item.classList.remove('glowing'); });
      if (!el) { last = null; return; }
      const rect = el.getBoundingClientRect();
      el.classList.add('glowing');
      last = { el, x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (!frame) frame = requestAnimationFrame(paint);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => { window.removeEventListener('pointermove', move); if (frame) cancelAnimationFrame(frame); };
  }, []);
  const [parallelModels, setParallelModels] = useState(new Set());
  const [editingGroupId, setEditingGroupId] = useState(null);
  useEffect(() => {
    if (!parallelMenuOpen) return undefined;
    const close = (event) => {
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        setParallelMenuOpen(false);
        return;
      }
      if (!event.target.closest?.('.parallel-anchor')) setParallelMenuOpen(false);
    };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', close);
    };
  }, [parallelMenuOpen]);
  const [minimapOpen, setMinimapOpen] = useState(() => localStorage.getItem('branchspace-minimap') === 'true');
  const [kbInset, setKbInset] = useState(0);
  const [kbOpen, setKbOpen] = useState(false);
  const kbOpenRef = useRef(false);
  const [mobileSelectMode, setMobileSelectMode] = useState(false);
  const mobileSelectModeRef = useRef(false);
  mobileSelectModeRef.current = mobileSelectMode;
  const [mobileComposerToolsOpen, setMobileComposerToolsOpen] = useState(false);
  useEffect(() => { setMobileComposerToolsOpen(false); }, [branchingFrom, rootComposerOpen, activeCanvasId]);
  const longPressRef = useRef(null);
  const suppressCardClickUntilRef = useRef(0);
  const dragStartedRef = useRef(false);
  const canvasRef = useRef(null);
  const viewportRef = useRef(viewport);
  const targetViewportRef = useRef(viewport);
  const semanticPreviewRef = useRef(semanticPreview(viewport.zoom));
  const previewLayoutTimerRef = useRef(null);
  const previewContentTimerRef = useRef(null);
  const zoomFrameRef = useRef(null);
  const inertiaFrameRef = useRef(null);
  const inertiaTimeRef = useRef(null);
  const inertiaVelRef = useRef(null);
  const connectionFrameRef = useRef(null);
  const canvasTransitionTimerRef = useRef(null);
  const closeTimerRef = useRef(null);
  const inspectorTimerRef = useRef(null);
  const nodeAnimationTimerRef = useRef(null);
  const foldTimerRef = useRef(null);
  const generationRef = useRef(new Map());
  const settingsTimerRef = useRef(null);
  const importRef = useRef(null);
  const canvasImportRef = useRef(null);
  const deleteTimerRef = useRef(null);
  const undoTimerRef = useRef(null);
  const worldRef = useRef(null);
  const crispRef = useRef(null);
  const connectionsRef = useRef(null);
  const viewportSnapshotRef=useRef(viewport);
  const viewportSizeRef=useRef({width:window.innerWidth,height:window.innerHeight});
  const cameraGestureRef=useRef(false);
  const panInputRef=useRef(null);
  const panFramesRef=useRef(null);
  const panCommitRef=useRef(null);
  if(!panFramesRef.current)panFramesRef.current=new LatestFrame(next=>panCommitRef.current(next,false));
  const marqueeRectRef=useRef(null);
  const relationRectRef=useRef(null);
  const dragFramesRef=useRef(null);
  const dragCommitRef=useRef(null);
  if(!dragFramesRef.current)dragFramesRef.current=new LatestFrame(payload=>dragCommitRef.current(payload));
  const resizeFramesRef=useRef(null);
  const resizeCommitRef=useRef(null);
  if(!resizeFramesRef.current)resizeFramesRef.current=new LatestFrame(payload=>resizeCommitRef.current(payload));
  const relationFramesRef=useRef(null);
  const relationCommitRef=useRef(null);
  if(!relationFramesRef.current)relationFramesRef.current=new LatestFrame(payload=>relationCommitRef.current(payload));
  useLayoutEffect(()=>{
    panCommitRef.current=commitViewport;
    dragCommitRef.current=({positions,dx,dy,autoFitOwners})=>{
      setNodes((items)=>{
        const moved=items.map((node)=>{
          const origin=positions.get(node.id);
          return origin?{...node,x:origin.x+dx,y:origin.y+dy}:node;
        });
        return autoFitOwners?.length ? applyAutoFitToNodes(moved, nodeSizesRef.current, autoFitOwners) : moved;
      });
    };
    resizeCommitRef.current=({id,width,height,x,y,clearAutoFit})=>{
      setNodes((items)=>items.map((node)=>{
        if(node.id!==id)return node;
        const next={...node,...(x!=null?{x}:{}),...(y!=null?{y}:{}),manualWidth:Math.round(width),manualHeight:Math.round(height)};
        if(clearAutoFit)delete next.autoFit;
        return next;
      }));
    };
    relationCommitRef.current=({clientX,clientY,altKey})=>{
      const current=relationDragRef.current;
      if(!current)return;
      const target=document.elementsFromPoint(clientX,clientY).find((element)=>element instanceof HTMLElement&&element.dataset?.nodeId)?.dataset.nodeId||null;
      const next=updateRelationDragState(current,{clientX,clientY},target,currentNodes(),altKey);
      relationDragRef.current=next;
      setRelationDrag(next);
    };
  });
  const sizePublishTimerRef=useRef(null);
  const graphRef=useRef(null);
  const prevGeometryNodesRef=useRef(new Map());
  const geometryRef=useRef(null);
  const viewportAnimatingRef = useRef(false);
  const zoomTimeRef=useRef(null);
  const wheelRectRef=useRef(null);
  useLayoutEffect(()=>{
    viewportSnapshotRef.current=viewport;
    // A concurrent scene render can finish after the camera has moved on.
    // Keep the live transform authoritative before the browser paints.
    const transform=viewportTransform(viewportRef.current);
    if(worldRef.current){worldRef.current.style.transform=transform;worldRef.current.style.setProperty('--semantic',semanticPreviewRef.current);}
    if(connectionsRef.current)connectionsRef.current.style.transform=transform;
  },[viewport]);
  useCrispWorld({ worldRef, crispRef, connectionsRef, viewportRef, isMoving: () => viewportAnimatingRef.current || cameraGestureRef.current });
  const attachmentRef = useRef(null);
  const relationDragRef = useRef(null);
  const nodeClipboardRef = useRef([]);
  const suppressContextMenuUntilRef = useRef(0);
  const libraryUploadRef = useRef(null);
  const activeCanvasIdRef = useRef(activeCanvasId);
  const metadataCanvasRef = useRef(activeCanvasId);
  const canvasHydratedRef = useRef(false);
  const canvasWriteQueueRef = useRef(new Map());

  const graph=useMemo(()=>updateGraphIndex(graphRef.current,nodes),[nodes]);
  graphRef.current=graph;
  if(!geometryRef.current)geometryRef.current=new ConnectionGeometry({getNode:id=>graphRef.current.byId.get(id),getSize:id=>nodeSizesRef.current.get(id)});
  const selected = graph.byId.get(selectedId) || null;
  const branchSource = graph.byId.get(branchingFrom) || null;
  const {quickBlankClick,quickSliceTrailRef,beginQuickSlice,updateQuickSlice,clearQuickSlicePreview}=useQuickSlice({canvasRef,worldRef,connectionsRef,nodes});
  const activePath = useMemo(() => graph.ancestors(selected?.id), [graph, selected?.id]);
  const threadIdx = useMemo(() => threadLeafId ? threadIndex(nodes) : null, [Boolean(threadLeafId), nodes]);
  const chatIdx = useMemo(() => (chatMode ? threadIndex(nodes) : null), [chatMode, nodes]);
  // The thread follows the canvas: picking a card shows its line (or keeps the line it is already on).
  useEffect(() => {
    if (!threadIdx || !selected || selectedIds.size !== 1 || isGroupNode(selected)) return;
    setThreadLeafId((current) => resolveThreadLeaf(threadIdx, current, selected.id) || current);
    setThreadFocusId(selected.id);
  }, [selected?.id]);
  // A deleted card on the line: fall back to the nearest card of the line that is still there.
  useEffect(() => {
    if (!threadIdx) return;
    if (threadIdx.byId.has(threadLeafId)) { threadTrailRef.current = threadPath(threadIdx, threadLeafId).map((node) => node.id); return; }
    const survivor = [...threadTrailRef.current].reverse().find((id) => threadIdx.byId.has(id));
    const next = survivor ? newestLeaf(threadIdx, survivor) : newestCardId(threadIdx);
    setThreadLeafId(next);
    if (!threadIdx.byId.has(threadFocusId)) setThreadFocusId(next);
  }, [threadIdx, threadLeafId]);
  const branchPath = useMemo(() => branchSource ? graph.ancestors(branchSource.id) : [], [graph, branchSource]);
  const includedBranchPath = useMemo(() => branchPath.filter((node) => !excludedContextIds.has(node.id)), [branchPath, excludedContextIds]);
  const activeIds = useMemo(() => graph.ancestorIds(selectedIds), [graph, selectedIds]);
  const hiddenGroupChildIds = useMemo(() => hiddenByCollapsedGroups(nodes, nodeSizes), [nodes, nodeSizes]);
  const visibleNodes = useMemo(() => {
    const treeVisible = graph.visibleNodes(collapsedIds);
    return hiddenGroupChildIds.size ? treeVisible.filter((node) => !hiddenGroupChildIds.has(node.id)) : treeVisible;
  }, [graph, collapsedIds, hiddenGroupChildIds]);
  const renderedNodes = useMemo(() => sortNodesForRender(cardsInView(visibleNodes,nodeSizes,
    cameraBounds(viewport,viewportSizeRef.current),
    new Set([...selectedIds,selectedId,branchingFrom,editingNode,editingGroupId,quickEditor?.id,resizing?.id,newNodeId,foldingId,revealingId,mindMapState.nodeId,...restoringIds,...deletingIds,...(dragging?.ids||[]),relationDrag?.sourceId,relationDrag?.targetId,relationDrag?.invalidTargetId].filter(Boolean))),nodeSizes),
    [visibleNodes,nodeSizes,viewport,selectedIds,selectedId,branchingFrom,editingNode,editingGroupId,quickEditor?.id,resizing?.id,newNodeId,foldingId,revealingId,mindMapState.nodeId,restoringIds,deletingIds,dragging,relationDrag]);
  const renderedConnections=useMemo(()=>{
    const bounds=cameraBounds(viewport,viewportSizeRef.current),parents=[],relations=[];
    const visibleIdSet=new Set(visibleNodes.map((node)=>node.id));
    const size=node=>nodeSizes.get(node.id)||{width:node.manualWidth||224,height:node.manualHeight||110};
    for(const node of visibleNodes){
      const parent=graph.byId.get(node.parentId);
      if(parent&&visibleIdSet.has(parent.id)&&connectionInView('parent',parent,node,size(parent),size(node),bounds))parents.push({node,parent,extra:false});
      for(const extraId of node.extraParentIds||[]){const extra=graph.byId.get(extraId);if(extra&&visibleIdSet.has(extra.id)&&connectionInView('parent',extra,node,size(extra),size(node),bounds))parents.push({node,parent:extra,extra:true});}
      const links=[...(node.links||[]).map(targetId=>({targetId,type:'reference'})),...(node.relations||[])];
      links.forEach((link,index)=>{const target=graph.byId.get(link.targetId);if(target&&visibleIdSet.has(target.id)&&connectionInView('relation',node,target,size(node),size(target),bounds))relations.push({source:node,target,type:link.type||'reference',relationId:link.id,index});});
    }
    return {parents,relations};
  },[visibleNodes,graph,nodeSizes,viewport]);
  const renderedEdgeKey=renderedConnections.parents.map(e=>'p:'+e.parent.id+'>'+e.node.id).concat(renderedConnections.relations.map(e=>'r:'+e.source.id+':'+e.target.id+':'+e.type+':'+e.index)).join('|');
  const renderedNodeKey=renderedNodes.map(node=>node.id).join('|');
  const deletionIds = useMemo(() => {
    if(quickThought)return cardIds(nodes,selectedIds);
    return new Set(selectedIds);
  }, [nodes, selectedIds, quickThought]);
  const activeCloud = cloudProfiles.find((profile) => profile.id === activeCloudId) || cloudProfiles[0] || DEFAULT_CLOUD;
  const activeCanvas = canvases.find((canvas) => canvas.id === activeCanvasId) || canvases[0];
  const explicitNoWorkspace = actionWorkspace === NO_WORKSPACE;
  const effectiveFolder = explicitNoWorkspace ? '' : (actionWorkspace || activeCanvas?.workspace || workspaceConfig?.defaultWorkspace || '');
  const workspaceItems=useMemo(()=>listLibraryCanvases(canvases,workspaceMeta),[canvases,workspaceMeta]);
  const [cloudState,setCloudState]=useState({user:null,documents:[],status:'',autoSync:false});
  const cloudActionsRef=useRef(null);
  useEffect(()=>{
    if(!canvasMenuOpen)return;
    if(!PUBLIC_WEB)void refreshSavedCanvases();
    void cloudActionsRef.current?.refresh?.().catch(()=>{});
  },[canvasMenuOpen]);
  useEffect(()=>{if(cloudState.user&&!PUBLIC_WEB)void refreshSavedCanvases();},[cloudState.user?.id]);
  const pickerItems=useMemo(()=>{
    const known=new Set(canvases.map(canvas=>canvas.id));
    const fromBackend=savedCanvases.filter(canvas=>canvas.id&&!known.has(canvas.id)).map(canvas=>{
      const cardMeta=workspaceMeta.cards[canvas.id]||{};
      return {...cardMeta,id:canvas.id,name:canvas.name||'Untitled',createdAt:canvas.createdAt,updatedAt:canvas.updatedAt,lastOpenedAt:cardMeta.lastOpenedAt||canvas.updatedAt,fromBackend:true,cloud:canvas.cloud||null};
    });
    const localCombined=fromBackend.length?[...workspaceItems,...fromBackend]:workspaceItems;
    return mergeCloudIntoPickerItems(localCombined,cloudState.user,cloudState.documents).map(item=>{
      if(!item.fromCloud)return item;
      const cardMeta=workspaceMeta.cards[item.id];
      return cardMeta?{...item,groupId:cardMeta.groupId||'',starred:Boolean(cardMeta.starred)}:item;
    });
  },[workspaceItems,savedCanvases,canvases,workspaceMeta.cards,cloudState.user,cloudState.documents]);
  const localLinkedDocs=useMemo(()=>{
    const owner=cloudState.user?.id,map=new Map();
    if(!owner)return map;
    for(const c of canvases)if(c.cloud?.owner===owner&&c.cloud?.id)map.set(c.cloud.id,{localId:c.id,revision:Number(c.cloud.revision)||0});
    for(const a of savedCanvases)if(a.cloud?.owner===owner&&a.cloud?.id&&!map.has(a.cloud.id))map.set(a.cloud.id,{localId:a.id,revision:Number(a.cloud.revision)||0});
    return map;
  },[canvases,savedCanvases,cloudState.user?.id]);
  const localUploadCandidates=useMemo(()=>collectLocalCanvasesToUpload({canvases,savedCanvases,workspaceCards:workspaceMeta.cards,activeCanvasId,activeNodeCount:nodes.length,userId:cloudState.user?.id||null,publicWeb:PUBLIC_WEB}),[canvases,savedCanvases,workspaceMeta.cards,activeCanvasId,nodes.length,cloudState.user?.id]);
  const workspaceTabs=workspaceMeta.openTabs.map(id=>canvases.find(c=>c.id===id)).filter(c=>c&&!workspaceMeta.cards[c.id]?.trashedAt);
  const headerCanvases=workspaceTabs;
  useEffect(()=>{
    if(!canvasMenuOpen && activeCanvasId && !discardedCanvasIdsRef.current.has(activeCanvasId) && !workspaceMetaRef.current.cards[activeCanvasId]?.trashedAt){
      changeWorkspace(meta=>openLibraryTab(meta,activeCanvasId));
    }
  },[activeCanvasId,canvasMenuOpen]);
  useLayoutEffect(()=>{
    [...document.querySelectorAll('.canvas-tabs [data-canvas-tab-id]')].find(el=>el.dataset.canvasTabId===activeCanvasId)?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[activeCanvasId,workspaceMeta.openTabs]);
  useEffect(()=>{
    if(!canvasMenuOpen||!canvasManagementOpen)return;let cancelled=false;
    void (async()=>{
      for(const canvas of canvases){
        let unreadable=false;
        const state=canvas.id===activeCanvasId&&canvasHydratedRef.current?{nodes:currentNodes()}:(canvasDraftsRef.current.get(canvas.id)||await Promise.race([readCanvasState(canvas.id),new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),1500))]).catch(()=>{unreadable=true;return null;}))||(canvas.id===activeCanvasId?{nodes:currentNodes()}:null);
        const summary=!state&&!unreadable&&autosavePolicyRef.current[canvas.id]!==true?{...summarizeCanvas({nodes:[]}),unsaved:true}:summarizeCanvas(state);
        if(cancelled)return;setCanvasSummaries(prev=>({...prev,[canvas.id]:summary}));
      }
    })();return()=>{cancelled=true;};
  },[canvasMenuOpen,canvasManagementOpen,canvases,activeCanvasId]);
  useEffect(()=>{
    let cancelled=false;
    void (async()=>{
      for(const canvas of canvasBoot.canvases){
        if(canvas.temporary!=null||canvas.closedAt||autosavePolicyRef.current[canvas.id]===true||!/^(新画布|New canvas)\s+\d+$/.test(canvas.name||''))continue;
        await canvasSavesRef.current.get(canvas.id);
        const stored=await readCanvasState(canvas.id,true).catch(()=>null);
        if(cancelled)return;
        if(!isTemporaryCanvas(canvas,autosavePolicyRef.current,stored))continue;
        if(workspaceMetaRef.current.openTabs.includes(canvas.id)){
          const next=canvasesRef.current.map(item=>item.id===canvas.id?{...item,temporary:true}:item);
          try{localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(next,activeCanvasIdRef.current,autosavePolicyRef.current,discardedCanvasIdsRef.current)));canvasesRef.current=next;setCanvases(next);}catch(error){setStorageWarning(error.message);}
        }else await discardTemporaryCanvas(canvas.id);
      }
    })();return()=>{cancelled=true;};
  },[]);
  useLayoutEffect(()=>{canvasPickerOpenerRef.current=()=>showCanvasHome('all',true);});
  useEffect(()=>{
    const handler=event=>{
      const typing=event.target.closest?.('textarea,input,select,[contenteditable="true"]');
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='p'&&(!typing||event.target.closest?.('.canvas,.canvas-manager-detail'))){event.preventDefault();void canvasPickerOpenerRef.current?.();}
    };
    window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);
  },[]);

  const ollama = localProfiles.find((profile) => profile.id === activeLocalId) || localProfiles[0] || DEFAULT_OLLAMA;
  const { cloud: selectedCloud, local: selectedLocal } = resolveModelProfile(model, cloudProfiles, localProfiles);
  // Pi runs with the model connections set up here, so a new user's action cards work without
  // configuring Pi separately. The backend keeps them in memory only, so send them on every change.
  // Also sent with every Pi run, so a restarted backend has them again without a page reload.
  const piProviderPayload = useMemo(() => ({
    profiles: [...cloudProfiles, ...localProfiles.map((profile) => ({ ...profile, local: true }))].map(({ id, name, format, endpoint, model: modelId, apiKey, local }) => ({ id, name, format, endpoint, model: modelId, apiKey, local })),
    preferred: model.startsWith('cloud:') || model.startsWith('local:') ? model.slice(6) : '',
  }), [cloudProfiles, localProfiles, model]);
  const piProviderPayloadRef = useRef(piProviderPayload);
  piProviderPayloadRef.current = piProviderPayload;
  const syncPiProviders = () => PUBLIC_WEB ? Promise.resolve() : fetch(`${LOCAL_PROXY_URL}/agents/pi/providers`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(piProviderPayloadRef.current) }).catch(() => {});
  useEffect(() => { void syncPiProviders(); }, [piProviderPayload]);
  // The backend keeps them in memory only: send them again whenever the window comes back to the front,
  // so a restarted backend has them before the next model list or run.
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') void syncPiProviders(); };
    window.addEventListener('focus', again); document.addEventListener('visibilitychange', again);
    return () => { window.removeEventListener('focus', again); document.removeEventListener('visibilitychange', again); };
  }, []);
  const modelOptions = useMemo(() => [...cloudProfiles.map((profile) => ({ value: `cloud:${profile.id}`, label: `${profile.name} · ${profile.model}` })), ...localProfiles.map((profile) => ({ value: `local:${profile.id}`, label: `${profile.name} · ${profile.model}` }))], [cloudProfiles, localProfiles]);
  const parallelModelItems = useMemo(() => buildParallelModelItems(cloudProfiles, localProfiles, tr), [cloudProfiles, localProfiles, uiLanguage]);
  const activeParallelCount = useMemo(() => pruneParallelSelection(parallelModels, parallelModelItems).size, [parallelModels, parallelModelItems]);
  const unreadNotificationCount = useMemo(() => notifications.reduce((count, item) => count + (item.read ? 0 : 1), 0), [notifications]);
  const searchResults = useMemo(() => {
    if (!searchOpen) return EMPTY_LIST;
    const query = searchQuery.trim().toLocaleLowerCase();
    if (!query) return nodes.slice(0, 8);
    return nodes.filter((node) => [node.title, node.prompt, node.content, node.model].some((value) => value?.toLocaleLowerCase().includes(query))).slice(0, 20);
  }, [searchOpen, nodes, searchQuery]);
  useEffect(() => {
    if (!searchOpen || searchScope !== 'all') return undefined;
    let cancelled = false;
    const liveCanvases = canvases.filter((c) => c && c.id && !workspaceMeta.cards[c.id]?.trashedAt);
    void Promise.all(
      liveCanvases.map(async (canvas) => {
        if (canvas.id === activeCanvasId) return [canvas.id, nodes];
        const draftEntry = canvasDraftsRef.current.get(canvas.id);
        if (draftEntry && Array.isArray(draftEntry.nodes)) return [canvas.id, draftEntry.nodes];
        try {
          const stored = await readCanvasState(canvas.id);
          return [canvas.id, Array.isArray(stored?.nodes) ? stored.nodes : []];
        } catch {
          return [canvas.id, []];
        }
      }),
    ).then((pairs) => {
      if (cancelled) return;
      const next = new Map();
      for (const [id, list] of pairs) next.set(id, { nodes: list });
      setGlobalCanvasNodes(next);
    });
    return () => { cancelled = true; };
  }, [searchOpen, searchScope, canvases, activeCanvasId]);
  const globalSearchData = useMemo(() => {
    if (!searchOpen || searchScope !== 'all') return { hits: EMPTY_LIST, searchedCanvasCount: 1 };
    const liveCanvases = canvases.filter((c) => c && c.id && !workspaceMeta.cards[c.id]?.trashedAt);
    return searchAllCanvases({
      canvases: liveCanvases,
      activeCanvasId,
      activeNodes: nodes,
      draftsMap: globalCanvasNodes,
      query: searchQuery,
      limit: 60,
    });
  }, [searchOpen, searchScope, canvases, workspaceMeta, activeCanvasId, nodes, globalCanvasNodes, searchQuery]);
  useEffect(() => {
    const pending = pendingFocusNodeRef.current;
    if (!pending || pending.canvasId !== activeCanvasId || !nodes.length) return;
    const target = pending.nodeId
      ? nodes.find((item) => item.id === pending.nodeId)
      : resolveNodeInCanvas(nodes, pending.cardQuery);
    pendingFocusNodeRef.current = null;
    if (target) {
      if (chatMode) {
        const idx = threadIndex(nodes);
        setChatLeafId(newestLeaf(idx, target.id) || target.id);
      } else {
        window.requestAnimationFrame(() => focusSearchResult(target));
      }
    }
  }, [activeCanvasId, nodes, chatMode]);
  const libraryItems = useMemo(() => {
    if (!libraryOpen) return EMPTY_LIST;
    const items = [];
    const seen = new Set();
    for (const node of nodes) for (const attachment of node.attachments || []) {
      if (seen.has(attachment.id)) continue;
      seen.add(attachment.id); items.push({ ...attachment, nodeId: node.id, nodeTitle: node.title });
    }
    for (const attachment of attachments) if (!seen.has(attachment.id)) { seen.add(attachment.id); items.push({ ...attachment, nodeId: null, nodeTitle: tr('当前输入',"Current input") }); }
    return items;
  }, [libraryOpen, nodes, attachments, uiLanguage]);
  const miniBounds = useMemo(() => {
    if (!minimapOpen || !visibleNodes.length) return { minX: 0, minY: 0, width: 1, height: 1 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < visibleNodes.length; i++) {
      const node = visibleNodes[i];
      const box = visualGroupRect(node, nodeSizes);
      if (box.x < minX) minX = box.x;
      if (box.y < minY) minY = box.y;
      if (box.right > maxX) maxX = box.right;
      if (box.bottom > maxY) maxY = box.bottom;
    }
    return { minX, minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
  }, [minimapOpen, visibleNodes, nodeSizes]);

  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      if(!activeCanvasId){canvasHydratedRef.current=true;return;}
      try {
        const stored = await readCanvasState(activeCanvasId);
        if (cancelled) return;
        if (stored?.nodes) {
          replaceNodes(stored.nodes,activeCanvasId);
          setSelectedId(stored.selectedId || null);
          setSelectedIds(new Set(stored.selectedId ? [stored.selectedId] : []));
          setCollapsedIds(new Set(stored.collapsedIds || []));
          const nextViewport = stored.viewport || targetViewportRef.current;
          targetViewportRef.current = nextViewport;
          commitViewport(nextViewport);
        } else if(autosavePolicyRef.current[activeCanvasId]===true) {
          await writeCanvasState(activeCanvasId, { nodes, selectedId, collapsedIds: [...collapsedIds], viewport: targetViewportRef.current });
        }
        canvasHydratedRef.current = true;
        setCacheWarning('');
      } catch (error) {
        console.error('Wonderful IndexedDB hydration failed', error);
        canvasHydratedRef.current = true;
        setCacheWarning(tr('浏览器画布数据库不可用；仍可点击“保存”写入本地 WDF。',"Local cache unavailable. Use Save to write a WDF file."));
      }
    };
    hydrate();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!canvasHydratedRef.current||!activeCanvasId||discardedCanvasIdsRef.current.has(activeCanvasId)) return;
    setSaveStatus(current=>['保存失败','保存中…'].includes(current)?current:say('有未保存的更改','Unsaved changes'));
    canvasDraftsRef.current.set(activeCanvasId,{nodes,selectedId,collapsedIds:[...collapsedIds],viewport:{...targetViewportRef.current}});
    if(autosavePolicyRef.current[activeCanvasId]!==true)return;
    const timer = window.setTimeout(() => {
      writeCanvasState(activeCanvasId, { nodes, selectedId, collapsedIds: [...collapsedIds], viewport: targetViewportRef.current })
        .then(() => {setCacheWarning('');if(PUBLIC_WEB&&activeCanvasIdRef.current===activeCanvasId&&currentNodes()===nodes)setSaveStatus('已保存');})
        .catch((error) => {
          console.error('Wonderful IndexedDB persistence failed', error);
          setCacheWarning(tr('自动缓存失败；请点击“保存”写入本地 WDF。',"Local cache unavailable. Use Save to write a WDF file."));
        });
    }, 180);
    // Local mode also writes the WDF file shortly after the last change, so the
    // save indicator settles instead of waiting for the two-minute interval.
    const fileTimer = PUBLIC_WEB ? null : window.setTimeout(() => { void saveCanvasRef.current?.(true); }, 2000);
    return () => { window.clearTimeout(timer); if (fileTimer) window.clearTimeout(fileTimer); };
  }, [nodes, selectedId, collapsedIds, activeCanvasId,autosavePolicy]);
  useEffect(() => {
    if (!activeCanvasId || !nodes.length || discardedCanvasIdsRef.current.has(activeCanvasId)) return;
    const current = canvases.find((canvas) => canvas.id === activeCanvasId);
    if (!current || !isTemporaryCanvas(current, autosavePolicyRef.current)) return;
    enableCanvasAutosave(activeCanvasId);
    setCanvases((items) => items.map((canvas) => canvas.id === activeCanvasId ? { ...canvas, temporary: false } : canvas));
  }, [nodes.length, activeCanvasId, canvases]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (canvasHydratedRef.current) void saveCanvasRef.current?.(true);
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [activeCanvasId]);
  useEffect(() => {try{localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(canvases,activeCanvasId,autosavePolicyRef.current,discardedCanvasIdsRef.current)));}catch(error){setStorageWarning(error.message);}},[canvases,activeCanvasId]);
  useEffect(() => {
    if (metadataCanvasRef.current !== activeCanvasId) { metadataCanvasRef.current = activeCanvasId; return; }
    const canvasId = activeCanvasId;
    const timer = window.setTimeout(() => {
      setCanvases((items) => items.map((canvas) => canvas.id === canvasId ? { ...canvas, updatedAt: new Date().toISOString() } : canvas));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [nodes, activeCanvasId]);

  useEffect(() => localStorage.setItem('branchspace-local-profiles', JSON.stringify(localProfiles)), [localProfiles]);
  useEffect(() => localStorage.setItem('branchspace-minimap', String(minimapOpen)), [minimapOpen]);
  const themeAppliedRef = useRef(false);
  useEffect(() => {
    localStorage.setItem('wonderful-theme', theme);
    const root = document.documentElement;
    const { tone, themeKind } = resolveThemeAttributes(theme, customThemeVars(customTheme).tone);
    const apply = () => {
      root.dataset.theme = theme;
      root.dataset.tone = tone;
      root.dataset.themeKind = themeKind;
    };
    // A view transition cross-fades a snapshot of the page, so it stays cheap on
    // large canvases; browsers without it (or reduced motion) switch instantly.
    if (themeAppliedRef.current && document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply);
    else apply();
    themeAppliedRef.current = true;
  }, [theme]);
  useEffect(() => {
    localStorage.setItem('wendaflow-ui-language', uiLanguage);
    document.documentElement.lang = uiLanguage;
    document.documentElement.dir = uiLanguage === 'ar' ? 'rtl' : 'ltr';
  }, [uiLanguage]);
  useEffect(() => {
    localStorage.setItem('wonderful-preview-enabled', String(previewEnabled));
    // A preference change must not leave a canvas in the staged preview DOM.
    semanticPreviewRef.current = previewEnabled ? semanticPreview(viewportRef.current.zoom) : 0;
    setPreviewLayoutActive(false);
    setPreviewContentPhase('full');
    setPreviewFullSizes(new Map());
    if (worldRef.current) worldRef.current.style.setProperty('--semantic', semanticPreviewRef.current);
  }, [previewEnabled]);
  useEffect(() => {
    localStorage.setItem('wonderful-custom-theme', JSON.stringify(customTheme));
    const root = document.documentElement;
    const { vars, tone, grid } = customThemeVars(customTheme);
    Object.entries(vars).forEach(([key, value]) => root.style.setProperty(key, value));
    if (theme === 'custom') root.dataset.tone = tone;
    root.dataset.customGrid = grid;
  }, [customTheme, theme]);
  useEffect(() => localStorage.setItem('wonderful-action-runner', actionRunner), [actionRunner]);
  useEffect(() => localStorage.setItem('wendaflow-enabled-agents', JSON.stringify(enabledAgents)), [enabledAgents]);
  useEffect(() => { try { localStorage.setItem('wendaflow-pi-run-resources', JSON.stringify(piResources_run)); } catch {} }, [piResources_run]);
  useEffect(() => { void loadWorkspaceConfig(); }, []);
  useEffect(() => { if (settingsOpen && settingsSection === 'agents') { void detectAgents(); void loadWorkspaceConfig(); } }, [settingsOpen, settingsSection]);
  useEffect(() => { if (actionOptionsOpen === 'runner' && !agentDetection && !PUBLIC_WEB) void detectAgents(); }, [actionOptionsOpen, agentDetection]);
  const piPanelOpen = enabledAgents.includes('pi') && ((settingsOpen && settingsSection === 'agents') || (actionOptionsOpen && actionRunner === 'pi'));
  const piSelection = actionOptionsOpen ? taskAgentSettings.pi : agentSettings.pi;
  useEffect(() => { if (piPanelOpen) void loadPiInfo(); }, [piPanelOpen]);
  // The Pi bar names the model Pi will actually use, so load it once when the action composer first shows.
  useEffect(() => { if (nodeType === 'action' && actionRunner === 'pi' && !piInfo && !PUBLIC_WEB) void loadPiInfo(); }, [nodeType, actionRunner, piInfo]);
  const loadAgentModels = async (runner, force = false) => {
    if (PUBLIC_WEB || !['antigravity', 'cursor', 'codex', 'claude'].includes(runner)) return;
    if (!force && (agentModelsLoadingRef.current[runner] || agentModels[runner]?.loaded)) return;
    agentModelsLoadingRef.current[runner] = true;
    setAgentModels((cur) => ({ ...cur, [runner]: { ...(cur[runner] || {}), loading: true } }));
    try {
      const cfg = agentSettings[runner] || {};
      const response = await fetch(`${LOCAL_PROXY_URL}/agents/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runner, command: cfg.command || '', apiKey: cfg.apiKey || '', force }),
      });
      const result = await response.json();
      setAgentModels((cur) => ({
        ...cur,
        [runner]: { models: Array.isArray(result.models) ? result.models : [], source: result.source || 'fallback', error: result.error || '', loaded: true, loading: false },
      }));
    } catch (error) {
      setAgentModels((cur) => ({ ...cur, [runner]: { models: [], source: 'fallback', error: error.message, loaded: true, loading: false } }));
    } finally {
      agentModelsLoadingRef.current[runner] = false;
    }
  };
  useEffect(() => {
    if (PUBLIC_WEB) return;
    if ((nodeType === 'action' || actionOptionsOpen === 'model') && ['antigravity', 'cursor', 'codex', 'claude'].includes(actionRunner)) {
      void loadAgentModels(actionRunner);
    }
  }, [nodeType, actionRunner, actionOptionsOpen]);
  useEffect(() => {
    if (!PUBLIC_WEB && settingsOpen && settingsSection === 'agents') {
      void loadAgentModels('antigravity');
      void loadAgentModels('cursor');
      void loadAgentModels('codex');
      void loadAgentModels('claude');
    }
  }, [settingsOpen, settingsSection]);
  // Which thinking levels exist depends on the model, so ask Pi about the chosen one.
  useEffect(() => {
    if (!piPanelOpen || PUBLIC_WEB) return;
    let stale = false;
    setPiLevels(null);
    fetch(`${LOCAL_PROXY_URL}/agents/pi/thinking`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: agentSettings.pi?.command || '', provider: piSelection?.provider || '', model: piSelection?.model || '' }) })
      .then((response) => response.json()).then((result) => { if (!stale && Array.isArray(result.levels)) setPiLevels(result); }).catch(() => {});
    return () => { stale = true; };
  }, [piPanelOpen, piSelection?.provider, piSelection?.model]);
  // Pin the phone viewport directly to VisualViewport via rAF CSS vars (zero per-frame React churn)
  // so iOS Safari keyboard animations never fight `100dvh` / `offsetTop` and jump.
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const isPhone = window.innerWidth <= 700;
      if (!isPhone) {
        root.style.removeProperty('--vvw');
        root.style.removeProperty('--vvh');
        root.style.removeProperty('--vv-top');
        root.style.removeProperty('--vv-left');
        root.style.removeProperty('--kb-inset');
        if (kbOpenRef.current) {
          kbOpenRef.current = false;
          setKbOpen(false);
          setKbInset(0);
        }
        return;
      }
      const layout = computeVisualViewportLayout(window.innerWidth, window.innerHeight, vv, kbOpenRef.current);
      root.style.setProperty('--vvw', `${layout.width}px`);
      root.style.setProperty('--vvh', `${layout.height}px`);
      root.style.setProperty('--vv-top', `${layout.offsetTop}px`);
      root.style.setProperty('--vv-left', `${layout.offsetLeft}px`);
      root.style.setProperty('--kb-inset', `${layout.keyboardHeight}px`);
      if (layout.keyboardOpen !== kbOpenRef.current) {
        kbOpenRef.current = layout.keyboardOpen;
        setKbOpen(layout.keyboardOpen);
        setKbInset(layout.keyboardHeight);
      }
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
      if (canvasRef.current && (canvasRef.current.scrollTop !== 0 || canvasRef.current.scrollLeft !== 0)) {
        canvasRef.current.scrollTop = 0;
        canvasRef.current.scrollLeft = 0;
      }
    };
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(apply);
    };
    const onFocusShift = () => {
      schedule();
      window.setTimeout(schedule, 120);
      window.setTimeout(schedule, 320);
    };
    apply();
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('focusin', onFocusShift, true);
    window.addEventListener('focusout', onFocusShift, true);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('focusin', onFocusShift, true);
      window.removeEventListener('focusout', onFocusShift, true);
    };
  }, []);

  // On a phone, keep canvases readable: fit small canvases whole, or focus the active/newest
  // card at a comfortable reading scale instead of shrinking large graphs into tiny specks.
  function focusPhoneCanvas(preferredId = null) {
    if (!visibleNodes.length || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const liveSizes = nodeSizesRef.current.size ? nodeSizesRef.current : nodeSizes;
    const next = computeMobileFocusViewport(visibleNodes, liveSizes, rect, {
      preferredId: preferredId || selectedId,
      topInset: 64,
      bottomInset: 96,
    });
    if (!next) return;
    targetViewportRef.current = next;
    if (!zoomFrameRef.current) zoomFrameRef.current = requestAnimationFrame(animateViewport);
  }
  function closeTransientPopovers({ keep = '' } = {}) {
    if (keep !== 'tools') { setToolsOpen(false); setExportMenuOpen(false); }
    if (keep !== 'notifications') setNotificationsOpen(false);
    if (keep !== 'context') setContextMenu(null);
    setParallelMenuOpen(false);
    setChatOptionsOpen(false);
    setActionOptionsOpen(false);
  }
  const fitViewRef = useRef(null);
  fitViewRef.current = fitView;
  const focusPhoneRef = useRef(null);
  focusPhoneRef.current = focusPhoneCanvas;
  const lastFittedCountRef = useRef({ canvas: null, count: 0, ids: new Set() });
  useEffect(() => {
    if (!window.matchMedia?.('(max-width: 700px)').matches) return undefined;
    const last = lastFittedCountRef.current;
    const grew = last.canvas === activeCanvasId && nodes.length > last.count;
    const opened = last.canvas !== activeCanvasId && nodes.length > 0;
    let addedId = null;
    if (grew) {
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        if (!last.ids.has(nodes[i].id)) { addedId = nodes[i].id; break; }
      }
    }
    lastFittedCountRef.current = { canvas: activeCanvasId, count: nodes.length, ids: new Set(nodes.map((n) => n.id)) };
    if (!grew && !opened) return undefined;
    const timer = window.setTimeout(() => focusPhoneRef.current?.(addedId), 160);
    return () => window.clearTimeout(timer);
  }, [nodes.length, activeCanvasId]);
  const touchEngineRef = useRef(null);
  touchEngineRef.current = {
    commitViewport,
    stopZoomAnimation,
    cancelCanvasGesture,
    startPanInertia,
    clearLongPress,
    startTouchLongPress,
    selectNode,
    clearSelection,
    closeRootComposer,
    closeBranch,
    dismissContextMenu,
    closeRelationEditor,
    saveNodeEdit,
    saveQuickIdea,
    blurTopbarFocus,
    canTapNode: (id) => nodes.find((item) => item.id === id) || null,
    isNodeSelected: (id) => selectedIds.has(id),
    resolveLockedOwner: (id) => (typeof outermostLockedGroupFor === 'function' ? outermostLockedGroupFor(id, nodes, nodeSizes) : null),
    hasEditingNode: () => Boolean(editingNode),
    hasQuickEditor: () => Boolean(quickThought && quickEditor),
    hasContextMenu: () => Boolean(contextMenu),
    hasEditingRelation: () => Boolean(editingRelation),
    clearLineSelection: () => {
      if (lineSelectionMenu || selectedConnections.length) {
        setSelectedConnections([]);
        setLineSelectionMenu(null);
      }
    },
    isMobileSelectMode: () => mobileSelectModeRef.current,
    toggleSelectNode: (id) => {
      if (!id) return;
      selectNode(id, { additive: true });
      setInspectorOpen(false);
    },
    openBlankCanvasMenu: (clientX, clientY) => {
      closeTransientPopovers({ keep: 'context' });
      setContextMenuClosing(false);
      setContextMenu({
        kind: 'canvas',
        x: clientX,
        y: clientY,
        point: clientWorld({ clientX, clientY }),
        openedAt: Date.now(),
      });
    },
    beginTouchMarquee: (rect, x, y) => {
      marqueeRectRef.current = rect;
      marqueeLiveRef.current = { x, y };
      marqueeHitsRef.current = '';
      const nextMarquee = {
        startX: x,
        startY: y,
        x,
        y,
        bounds: quickThought ? marqueeBounds(worldRef.current, rect) : undefined,
        allCards: quickThought ? true : undefined,
        base: [...selectedIds],
        mode: 'replace',
      };
      marqueeRef.current = nextMarquee;
      startMarqueePreview(selectedIds);
      setMarquee(nextMarquee);
      setSelectedConnections([]);
      setLineSelectionMenu(null);
      setContextMenu(null);
    },
    updateTouchMarquee: (x, y) => {
      marqueeLiveRef.current = { x, y };
      if (!marqueeFrameRef.current) marqueeFrameRef.current = window.requestAnimationFrame(runMarqueeFrame);
    },
    cancelTouchMarquee: () => {
      if (marqueeFrameRef.current) {
        window.cancelAnimationFrame(marqueeFrameRef.current);
        marqueeFrameRef.current = 0;
      }
      marqueeRectRef.current = null;
      marqueeLiveRef.current = null;
      if (marqueePreviewRef.current) {
        applyMarqueeDomSelection(marqueePreviewRef.current, selectedIds, multiCountElRef.current);
        marqueePreviewRef.current = null;
      }
      marqueeRef.current = null;
      setMarquee(null);
    },
    finishTouchMarquee: (x, y) => {
      if (marqueeFrameRef.current) {
        window.cancelAnimationFrame(marqueeFrameRef.current);
        marqueeFrameRef.current = 0;
      }
      const active = marqueeRef.current;
      marqueeRectRef.current = null;
      marqueeLiveRef.current = null;
      marqueeRef.current = null;
      setMarquee(null);
      if (!active) return;
      const finalMarquee = { ...active, x, y };
      const syncPreview = (finalSet) => {
        if (marqueePreviewRef.current) {
          applyMarqueeDomSelection(marqueePreviewRef.current, finalSet, multiCountElRef.current);
          marqueePreviewRef.current = null;
        }
      };
      if (quickThought) {
        const hits = [...combineSelection(finalMarquee.base, completeThoughtMarquee(visibleNodes, nodeSizes, viewportRef.current, finalMarquee), finalMarquee.mode)];
        const finalSet = new Set(hits);
        syncPreview(finalSet);
        if (!hits.length) clearSelection();
        else { setSelectedIds(finalSet); setSelectedId(hits.at(-1)); setInspectorOpen(false); }
        return;
      }
      const left = Math.min(finalMarquee.startX, finalMarquee.x);
      const right = Math.max(finalMarquee.startX, finalMarquee.x);
      const top = Math.min(finalMarquee.startY, finalMarquee.y);
      const bottom = Math.max(finalMarquee.startY, finalMarquee.y);
      const nodeHits = visibleNodes.filter((node) => {
        const box = visualGroupRect(node, nodeSizes);
        const nodeLeft = viewportRef.current.x + box.x * viewportRef.current.zoom;
        const nodeTop = viewportRef.current.y + box.y * viewportRef.current.zoom;
        const rect = { left: nodeLeft, top: nodeTop, right: nodeLeft + box.width * viewportRef.current.zoom, bottom: nodeTop + box.height * viewportRef.current.zoom };
        return marqueeHitsScreenRect(node, rect, finalMarquee, viewportRef.current.zoom);
      });
      const hits = combineSelection(finalMarquee.base, nodeHits.map((n) => n.id), finalMarquee.mode);
      syncPreview(hits);
      setSelectedIds(hits);
      setSelectedId([...hits].at(-1) || null);
      setInspectorOpen(false);
    },
  };
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return undefined;
    const fingers = new Map();
    let pinch = null;
    let pan = null;
    let touchMarquee = null;
    let blankLongPress = null;

    const clearBlankLongPress = () => {
      if (blankLongPress?.timer) window.clearTimeout(blankLongPress.timer);
      blankLongPress = null;
    };

    const at = (event) => {
      const rect = el.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top, clientX: event.clientX, clientY: event.clientY };
    };

    const startNativeMarquee = (pointerId, clientX, clientY, { tapToggleId = null, fromLongPress = false } = {}) => {
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      touchEngineRef.current?.beginTouchMarquee?.(rect, x, y);
      touchMarquee = { pointerId, startX: clientX, startY: clientY, rect, moved: false, tapToggleId, fromLongPress };
    };

    const startNativePan = (pointerId, clientX, clientY, { tapNodeId = null, moved = false } = {}) => {
      const current = viewportRef.current;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      cameraGestureRef.current = true;
      if (moved) el.classList.add('panning');
      pan = {
        pointerId,
        startX: clientX,
        startY: clientY,
        x: current.x,
        y: current.y,
        moved,
        tapNodeId,
        lastX: clientX,
        lastY: clientY,
        lastT: now,
        vx: 0,
        vy: 0,
      };
    };

    const clearAllTouches = () => {
      fingers.clear();
      clearBlankLongPress();
      const api = touchEngineRef.current;
      api?.clearLongPress?.();
      if (touchMarquee) {
        touchMarquee = null;
        api?.cancelTouchMarquee?.();
      }
      if (pan) {
        panFramesRef.current?.flush();
        pan = null;
        cameraGestureRef.current = false;
        el.classList.remove('panning');
        targetViewportRef.current = viewportRef.current;
        api?.commitViewport?.(viewportRef.current, true);
      }
      if (pinch) {
        pinch = null;
        cameraGestureRef.current = false;
        el.classList.remove('panning');
        targetViewportRef.current = viewportRef.current;
        api?.commitViewport?.(viewportRef.current, true);
      }
    };

    const down = (event) => {
      if (event.pointerType !== 'touch') return;
      const target = event.target instanceof Element ? event.target : null;
      // Leave composers, editors, buttons, links, resize/fork handles, and group toolbars completely alone.
      if (target?.closest('.composer, .inline-node-editor, .quick-thought-editor, .group-toolbar, .group-resize-handle, .resize-handle, .fork-button, .relation-handle, .collapse-button, .multi-selection-bar, .line-selection-menu, .mobile-dock, .mobile-select-banner, button, a, input, textarea, select, label')) {
        return;
      }

      const api = touchEngineRef.current;
      // A primary touch pointerdown means no previous touch contact is still active;
      // wipe any stale entry that an OS gesture or overlay may have swallowed.
      if (event.isPrimary) {
        fingers.clear();
        clearBlankLongPress();
        pinch = null;
        if (touchMarquee) {
          touchMarquee = null;
          api.cancelTouchMarquee();
        }
        if (pan) {
          panFramesRef.current?.clear();
          pan = null;
          el.classList.remove('panning');
        }
      }

      fingers.set(event.pointerId, at(event));

      // 2+ fingers -> enter pinch-to-zoom immediately.
      if (fingers.size >= 2) {
        event.stopPropagation();
        clearBlankLongPress();
        if (pinch) return;
        api.clearLongPress();
        api.stopZoomAnimation();
        if (touchMarquee) {
          touchMarquee = null;
          api.cancelTouchMarquee();
        }
        if (pan) {
          panFramesRef.current?.flush();
          pan = null;
          el.classList.remove('panning');
        }
        api.cancelCanvasGesture();
        const ids = [...fingers.keys()].slice(0, 2);
        pinch = { ids, start: { a: fingers.get(ids[0]), b: fingers.get(ids[1]) }, base: { ...viewportRef.current } };
        cameraGestureRef.current = true;
        return;
      }

      // Single-finger touch in explicit mobile Box-Select mode: drag anywhere to marquee, tap card to toggle!
      const nodeEl = target?.closest('.node[data-node-id]');
      if (api.isMobileSelectMode()) {
        event.stopPropagation();
        api.stopZoomAnimation();
        if (api.hasContextMenu()) api.dismissContextMenu();
        api.blurTopbarFocus();
        let tapToggleId = null;
        if (nodeEl) {
          const rawId = nodeEl.dataset.nodeId;
          const lockedOwner = api.resolveLockedOwner(rawId);
          tapToggleId = lockedOwner ? lockedOwner.id : rawId;
        }
        startNativeMarquee(event.pointerId, event.clientX, event.clientY, { tapToggleId });
        return;
      }

      // Single-finger touch: decide whether to pan canvas or let an already-selected card drag.
      if (nodeEl) {
        const rawId = nodeEl.dataset.nodeId;
        const rawNode = api.canTapNode(rawId);
        if (!rawNode) return;
        const lockedOwner = api.resolveLockedOwner(rawNode.id);
        const targetNode = lockedOwner || rawNode;
        const panInsteadOfDrag = shouldTouchPanFromCard({
          isSelected: api.isNodeSelected(targetNode.id),
          isGroup: isGroupNode(targetNode),
          inMarkdown: Boolean(target?.closest('.markdown-content')),
          inGroupHeader: Boolean(target?.closest('.group-header')),
        });
        if (!panInsteadOfDrag) {
          // Selected card header/pill drag: let beginNodeDrag handle moving the card.
          return;
        }
        // Unselected card / markdown body / group interior: pan canvas smoothly on drag,
        // select on short tap, and open compact floating popover on 460ms hold.
        event.stopPropagation();
        api.stopZoomAnimation();
        if (api.hasContextMenu()) api.dismissContextMenu();
        if (api.hasEditingRelation()) api.closeRelationEditor();
        api.clearLineSelection();
        api.blurTopbarFocus();
        dragStartedRef.current = false;
        api.startTouchLongPress(event, targetNode);
        startNativePan(event.pointerId, event.clientX, event.clientY, { tapNodeId: targetNode.id });
        return;
      }

      // Blank canvas touch: pan smoothly immediately, AND holding still for 380ms morphs into
      // live box-selection (drag to marquee, or release for compact blank-canvas menu).
      if (api.hasEditingNode() && api.saveNodeEdit() === false) return;
      if (api.hasQuickEditor()) api.saveQuickIdea();
      event.stopPropagation();
      api.stopZoomAnimation();
      if (api.hasContextMenu()) api.dismissContextMenu();
      if (api.hasEditingRelation()) api.closeRelationEditor();
      api.clearLineSelection();
      api.blurTopbarFocus();
      startNativePan(event.pointerId, event.clientX, event.clientY, { tapNodeId: null });
      const lpPointerId = event.pointerId;
      const lpStartX = event.clientX;
      const lpStartY = event.clientY;
      blankLongPress = {
        pointerId: lpPointerId,
        startX: lpStartX,
        startY: lpStartY,
        timer: window.setTimeout(() => {
          if (!blankLongPress || blankLongPress.pointerId !== lpPointerId) return;
          blankLongPress = null;
          if (!pan || pan.pointerId !== lpPointerId || pan.moved) return;
          panFramesRef.current?.clear();
          pan = null;
          cameraGestureRef.current = false;
          el.classList.remove('panning');
          try { navigator.vibrate?.(14); } catch {}
          startNativeMarquee(lpPointerId, lpStartX, lpStartY, { fromLongPress: true });
        }, 380),
      };
    };

    const move = (event) => {
      if (event.pointerType !== 'touch') return;
      if (fingers.has(event.pointerId)) fingers.set(event.pointerId, at(event));

      if (blankLongPress && event.pointerId === blankLongPress.pointerId) {
        if (Math.hypot(event.clientX - blankLongPress.startX, event.clientY - blankLongPress.startY) > 8) {
          clearBlankLongPress();
        }
      }

      if (pinch) {
        if (!pinch.ids.includes(event.pointerId)) return;
        event.stopPropagation();
        const [a, b] = pinch.ids.map((id) => fingers.get(id));
        if (!a || !b) return;
        const next = pinchViewport(pinch.base, pinch.start, { a, b });
        targetViewportRef.current = next;
        touchEngineRef.current.commitViewport(next, false);
        return;
      }

      if (touchMarquee && event.pointerId === touchMarquee.pointerId) {
        event.stopPropagation();
        if (!touchMarquee.moved && Math.hypot(event.clientX - touchMarquee.startX, event.clientY - touchMarquee.startY) > 8) {
          touchMarquee.moved = true;
        }
        touchEngineRef.current?.updateTouchMarquee?.(
          event.clientX - touchMarquee.rect.left,
          event.clientY - touchMarquee.rect.top,
        );
        return;
      }

      if (pan && event.pointerId === pan.pointerId) {
        event.stopPropagation();
        const dx = event.clientX - pan.startX;
        const dy = event.clientY - pan.startY;
        if (!pan.moved && Math.hypot(dx, dy) > 6) {
          pan.moved = true;
          clearBlankLongPress();
          touchEngineRef.current.clearLongPress();
          el.classList.add('panning');
        }
        updatePanVelocity(pan, event.clientX, event.clientY, typeof performance !== 'undefined' ? performance.now() : Date.now());
        if (pan.moved) {
          const nextViewport = { ...viewportRef.current, x: pan.x + dx, y: pan.y + dy };
          targetViewportRef.current = nextViewport;
          panFramesRef.current.enqueue(nextViewport);
        }
      }
    };

    const up = (event) => {
      if (event.pointerType !== 'touch') return;
      const hadFinger = fingers.delete(event.pointerId);
      const api = touchEngineRef.current;
      if (blankLongPress && event.pointerId === blankLongPress.pointerId) clearBlankLongPress();

      if (touchMarquee && event.pointerId === touchMarquee.pointerId) {
        event.stopPropagation();
        const done = touchMarquee;
        touchMarquee = null;
        if (event.type === 'pointercancel') {
          api.cancelTouchMarquee();
          return;
        }
        if (!done.moved) {
          api.cancelTouchMarquee();
          if (done.fromLongPress) api.openBlankCanvasMenu(done.startX, done.startY);
          else if (done.tapToggleId) api.toggleSelectNode(done.tapToggleId);
          else api.clearSelection();
          return;
        }
        api.finishTouchMarquee(event.clientX - done.rect.left, event.clientY - done.rect.top);
        return;
      }

      if (pinch && pinch.ids.includes(event.pointerId)) {
        event.stopPropagation();
        pinch = null;
        cameraGestureRef.current = false;
        targetViewportRef.current = viewportRef.current;
        if (fingers.size === 1) {
          const [[remId, remPt]] = [...fingers.entries()];
          api.commitViewport(viewportRef.current, false);
          startNativePan(remId, remPt.clientX, remPt.clientY, { moved: true });
        } else {
          api.commitViewport(viewportRef.current, true);
        }
        return;
      }

      if (pan && event.pointerId === pan.pointerId) {
        event.stopPropagation();
        const finished = pan;
        pan = null;
        api.clearLongPress();
        if (event.type === 'pointerup' && finished.moved) {
          panFramesRef.current.enqueue({
            ...viewportRef.current,
            x: finished.x + (event.clientX - finished.startX),
            y: finished.y + (event.clientY - finished.startY),
          });
        }
        panFramesRef.current.flush();
        cameraGestureRef.current = false;
        el.classList.remove('panning');
        targetViewportRef.current = viewportRef.current;

        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const shouldGlide =
          event.type === 'pointerup' &&
          finished.moved &&
          (now - (finished.lastT || 0) < 95) &&
          Math.hypot(finished.vx || 0, finished.vy || 0) > 0.14;

        if (shouldGlide) {
          api.startPanInertia({ vx: finished.vx, vy: finished.vy });
        } else if (finished.moved) {
          api.commitViewport(viewportRef.current, true);
        } else if (event.type === 'pointerup') {
          if (finished.tapNodeId) {
            api.selectNode(finished.tapNodeId);
            api.closeBranch();
          } else {
            api.clearSelection();
            api.closeRootComposer();
          }
        }
        return;
      }

      if (!hadFinger) return;
    };

    const onLongPressFired = () => {
      if (pan) {
        panFramesRef.current?.clear();
        pan = null;
        cameraGestureRef.current = false;
        el.classList.remove('panning');
      }
    };
    const onVisChange = () => { if (document.hidden) clearAllTouches(); };
    // Prevent mobile Safari / WebView / Chrome pull-to-refresh or rubber-banding from
    // cancelling active touch pans anywhere over the canvas surface.
    const onTouchMove = (event) => {
      if (event.cancelable && !event.target?.closest?.('.composer, .inline-node-editor, .quick-thought-editor, input, textarea, select')) {
        event.preventDefault();
      }
    };
    const onGesture = (event) => {
      if (event.cancelable && !event.target?.closest?.('.composer, .inline-node-editor, .quick-thought-editor')) {
        event.preventDefault();
      }
    };

    el.addEventListener('pointerdown', down, true);
    el.addEventListener('wf-longpress-open', onLongPressFired);
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('gesturestart', onGesture, { passive: false });
    el.addEventListener('gesturechange', onGesture, { passive: false });
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('blur', clearAllTouches);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('wf-longpress-open', onLongPressFired);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('gesturestart', onGesture);
      el.removeEventListener('gesturechange', onGesture);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('blur', clearAllTouches);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [activeCanvasId]);
  // The phone's "more" menu closes when you tap anywhere else.
  useEffect(() => {
    if (!toolsOpen) return undefined;
    const outside = (event) => {
      if (!event.target.closest?.('.topbar-tools, .mobile-more-menu, .more-button')) {
        setToolsOpen(false);
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [toolsOpen]);
  // Action mode only offers enabled agents; keep the selection on one of them.
  useEffect(() => { if (enabledAgents.length && !enabledAgents.includes(actionRunner)) setActionRunner(enabledAgents[0]); }, [enabledAgents, actionRunner]);
  useEffect(() => localStorage.setItem('wonderful-agent-settings', JSON.stringify(agentSettings)), [agentSettings]);
  useEffect(() => localStorage.setItem('branchspace-cloud-profiles', JSON.stringify(cloudProfiles)), [cloudProfiles]);
  useEffect(() => localStorage.setItem('wendaflow-notifications', JSON.stringify(notifications.slice(0, 120))), [notifications]);
  useEffect(() => localStorage.setItem('wendaflow-notification-settings', JSON.stringify({ ...notificationSettings, serverUrl: OFFICIAL_NOTIFICATION_SERVER })), [notificationSettings]);
  useEffect(() => { try { localStorage.removeItem('wendaflow-license'); } catch {} }, []);
  useEffect(() => {
    if (PUBLIC_WEB || !notificationSettings.enabled) return undefined;
    const base = OFFICIAL_NOTIFICATION_SERVER;
    const socketUrl = base.replace(/^http/i, 'ws') + `/v1/realtime?deviceId=${encodeURIComponent(notificationSettings.deviceId)}&version=${encodeURIComponent(APP_VERSION)}&language=${encodeURIComponent(uiLanguage)}`;
    let socket;
    let retry;
    let disposed = false;
    const connect = () => {
      if (disposed) return;
      try {
        socket = new WebSocket(socketUrl);
        socket.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            if (message.type === 'connected' && message.deviceKey) setNotificationSettings((current) => current.deviceKey === message.deviceKey ? current : { ...current, deviceKey: message.deviceKey });
            if (message.type === 'notification-revoked' && message.id) { setNotifications((items) => items.filter((item) => item.id !== message.id)); setNotificationToast((current) => current?.id === message.id ? null : current); setNotificationDetail((current) => current?.id === message.id ? null : current); return; }
            const received = message.type === 'notification'
              ? [message.notification]
              : message.type === 'history' && Array.isArray(message.notifications)
                ? message.notifications
                : [];
            if (!received.length) return;
            if (message.type === 'notification' && message.notification) {
              const incoming = message.notification;
              window.clearTimeout(notificationToastTimerRef.current);
              setNotificationToast(incoming);
              if (!incoming.requiresAcknowledgement) notificationToastTimerRef.current = window.setTimeout(() => setNotificationToast(null), 7600);
            }
            setNotifications((items) => {
              const existing = new Map(items.map((item) => [item.id, item]));
              received.forEach((notice) => {
                if (!notice) return;
                const incoming = { id: notice.id || `notice-${Date.now()}`, createdAt: notice.createdAt || new Date().toISOString(), read: false, ...notice };
                const prev = existing.get(incoming.id);
                existing.set(incoming.id, { ...incoming, read: Boolean(prev?.read || incoming.read), acknowledged: Boolean(prev?.acknowledged || incoming.acknowledged) });
              });
              return [...existing.values()]
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
                .slice(0, 120);
            });
          } catch { /* Ignore malformed remote events. */ }
        };
        socket.onclose = () => {
          if (!disposed) retry = window.setTimeout(connect, 5000);
        };
      } catch {
        if (!disposed) retry = window.setTimeout(connect, 5000);
      }
    };
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      socket?.close();
    };
  }, [notificationSettings.enabled, notificationSettings.deviceId, uiLanguage]);
  const checkForUpdates = async (showResult = false) => {
    if(PUBLIC_WEB){setUpdateCheckState('current');return false;}
    setUpdateCheckState('checking');
    try {
      const response = await fetch(`${OFFICIAL_NOTIFICATION_SERVER}/v1/client/latest?version=${encodeURIComponent(APP_VERSION)}`);
      if (!response.ok) throw new Error('update-service-unavailable');
      const release = await response.json();
      if (!release?.latestVersion || !isNewerVersion(release.latestVersion, APP_VERSION)) {
        setUpdateCheckState('current');
        if (showResult) setNotificationToast({ id: `update-check-current-${Date.now()}`, title: tr('已是最新版本', 'You’re up to date'), body: `${tr('当前版本', 'Current version')} · ${APP_VERSION}`, kind: 'info', createdAt: new Date().toISOString(), read: false });
        return false;
      }
      const notice = { id: `update-${release.latestVersion}`, title: tr('发现新版本', 'New version available'), body: `${tr('Wendaflow', 'Wendaflow')} ${release.latestVersion}${release.releaseNotes ? ` · ${release.releaseNotes}` : ''}`, kind: 'update', createdAt: release.publishedAt || new Date().toISOString(), read: false, requiresAcknowledgement: true, downloadUrl: release.downloadUrl || '' };
      setNotifications((items) => items.some((item) => item.id === notice.id) ? items : [notice, ...items].slice(0, 120));
      setNotificationToast(notice);
      setUpdateCheckState('available');
      return true;
    } catch {
      setUpdateCheckState('failed');
      if (showResult) setNotificationToast({ id: `update-check-failed-${Date.now()}`, title: tr('检查更新失败', 'Update check failed'), body: tr('无法连接更新服务，请稍后重试。', 'Could not reach the update service. Please try again.'), kind: 'warning', createdAt: new Date().toISOString(), read: false });
      return false;
    }
  };
  useEffect(() => {
    void checkForUpdates();
    return () => window.clearTimeout(notificationToastTimerRef.current);
  }, []);
  useEffect(() => {
    const current = cloudProfiles.find((profile) => profile.id === activeCloudId);
    if (current?.format === 'gemini' && !current.endpoint) {
      setCloudProfiles((items) => items.map((profile) => profile.id === current.id ? { ...profile, endpoint: GEMINI_ENDPOINT } : profile));
    }
  }, [activeCloudId, cloudProfiles]);

  useEffect(() => {
    if (settingsOpen && importRef.current) importRef.current.accept = '.wdf,application/x-branchspace-wdf';
  }, [settingsOpen]);

  // A pinned inspector follows the selection, including cards created from the composer.
  useEffect(() => {
    if (selectedId && inspectorPinnedRef.current && !quickThought && selectedIds.size === 1) { setInspectorClosing(false); setInspectorOpen(true); }
  }, [selectedId]);
  const unsavedWorkRef = useRef(false);
  useEffect(() => {
    const active = canvases.find((canvas) => canvas.id === activeCanvasId);
    const activeUnsaved = nodes.length > 0 && isTemporaryCanvas(active, autosavePolicy);
    const draftUnsaved = [...canvasDraftsRef.current].some(([id, draft]) => id !== activeCanvasId && draft?.nodes?.length && isTemporaryCanvas(canvases.find((canvas) => canvas.id === id), autosavePolicy));
    unsavedWorkRef.current = activeUnsaved || draftUnsaved;
  }, [nodes, canvases, activeCanvasId, autosavePolicy]);
  useEffect(() => {
    const warn = (event) => { if (!unsavedWorkRef.current) return; event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  useEffect(() => {
    const handler = (event) => {
      const editing = event.target instanceof Element && event.target.closest('textarea, input, [contenteditable="true"]');
      // A field with text keeps the browser's own undo; an empty one hands Ctrl+Z to the canvas.
      const fieldHasText = Boolean(editing) && String(editing.value ?? editing.textContent ?? '').length > 0;
      if ((event.ctrlKey || event.metaKey) && ['z','y'].includes(event.key.toLowerCase()) && !fieldHasText) {
        event.preventDefault();
        if(event.shiftKey || event.key.toLowerCase()==='y')applyCanvasHistory(true);else undoDelete();
        setDeleteUndo(null);setSelectedId(null);setSelectedIds(new Set());
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [nodes,activeCanvasId]);

  useEffect(() => {
    const handler = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveCanvas(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen(true); setCanvasMenuOpen(false); setLibraryOpen(false); }
      if (event.key === 'Escape' && searchOpen) closeFloatingPanel('search', setSearchOpen);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [searchOpen, saveCanvas]);

  useLayoutEffect(()=>{
    if(!worldRef.current)return;
    const canvasId=activeCanvasId;
    const observer=new ResizeObserver(entries=>{
      if(activeCanvasIdRef.current!==canvasId)return;
      const changed=[];
      for(const entry of entries){const id=entry.target.dataset.nodeId;if(!id || !entry.target.isConnected || entry.target.dataset.nodeType==='group')continue;
        const width=entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
        const height=entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
        const old=nodeSizesRef.current.get(id);
        if(!old || Math.abs(old.width-width)>.5 || Math.abs(old.height-height)>.5){nodeSizesRef.current.set(id,{width,height});changed.push(id);}
      }
      if(changed.length){geometryRef.current.invalidate(changed);publishNodeSizes();}
    });
    worldRef.current.querySelectorAll('.node').forEach(node=>observer.observe(node));
    return()=>observer.disconnect();
  },[activeCanvasId,renderedNodeKey]);

  useLayoutEffect(()=>{
    prevGeometryNodesRef.current = graphRef.current?.byId || new Map();
    geometryRef.current.bind(connectionsRef.current);
    return()=>geometryRef.current.cancel();
  },[activeCanvasId,renderedEdgeKey]);

  useLayoutEffect(()=>{
    let pruned=false;
    for(const id of nodeSizesRef.current.keys())if(!graph.byId.has(id)){nodeSizesRef.current.delete(id);pruned=true;}
    const prev=prevGeometryNodesRef.current;
    const changed=[];
    for(const [id,node] of graph.byId){
      const old=prev.get(id);
      if(!old || (old!==node && (old.x!==node.x || old.y!==node.y || old.manualWidth!==node.manualWidth || old.manualHeight!==node.manualHeight))){
        changed.push(id);
      }
    }
    prevGeometryNodesRef.current=graph.byId;
    if(changed.length){geometryRef.current.invalidate(changed);geometryRef.current.flush();}
    if(pruned)publishNodeSizes();
  },[activeCanvasId,graph]);

  useEffect(()=>{
    const observer=new ResizeObserver(entries=>{const box=entries[0]?.contentRect;if(!box)return;
      const previous=viewportSizeRef.current;if(Math.abs(previous.width-box.width)<.5&&Math.abs(previous.height-box.height)<.5)return;
      wheelRectRef.current=null;marqueeRectRef.current=null;relationRectRef.current=null;viewportSizeRef.current={width:box.width,height:box.height};viewportSnapshotRef.current=viewportRef.current;setViewport({...viewportRef.current});
    });
    if(canvasRef.current)observer.observe(canvasRef.current);
    return()=>observer.disconnect();
  },[]);

  useEffect(() => {
    if (!branchingFrom) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') closeBranch();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [branchingFrom]);

  useEffect(() => () => {
    if(sizePublishTimerRef.current)clearTimeout(sizePublishTimerRef.current);
    geometryRef.current?.cancel();
    panFramesRef.current?.clear();
    dragFramesRef.current?.clear();
    resizeFramesRef.current?.clear();
    relationFramesRef.current?.clear();
    if (zoomFrameRef.current) cancelAnimationFrame(zoomFrameRef.current);
    if (inertiaFrameRef.current) cancelAnimationFrame(inertiaFrameRef.current);
    if (connectionFrameRef.current) cancelAnimationFrame(connectionFrameRef.current);
    if (canvasTransitionTimerRef.current) clearTimeout(canvasTransitionTimerRef.current);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    if (inspectorTimerRef.current) clearTimeout(inspectorTimerRef.current);
    if (nodeAnimationTimerRef.current) clearTimeout(nodeAnimationTimerRef.current);
    if (foldTimerRef.current) clearTimeout(foldTimerRef.current);
    if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
    if (previewLayoutTimerRef.current) clearTimeout(previewLayoutTimerRef.current);
    if (previewContentTimerRef.current) clearTimeout(previewContentTimerRef.current);
    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    clearQuickSlicePreview();
    generationRef.current.forEach((controller) => controller.abort());
  }, []);

  useEffect(() => {
    setDeleteUndo(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
  }, [activeCanvasId]);

  // Plain Tab switches between normal mode and quick thinking (or creates a child idea in quick thinking
  // when a thought card is selected), even if focus lingered on a topbar button or inside a composer.
  const tabContextRef = useRef(null);
  useLayoutEffect(() => {
    tabContextRef.current = {
      hasBlockingOverlay: Boolean(settingsOpen || canvasMenuOpen || shortcutHelp || contextMenu || piImportOpen || piLoginOpen || piHistoryNode || compareGroupOpen || canvasManagementOpen || exportMenuOpen || toolsOpen || notificationsOpen || actionOptionsOpen || chatOptionsOpen || parallelMenuOpen || searchOpen || libraryOpen || confirmDialog || editingGroupId),
      quickThought,
      selectedIsThought: selected?.type === 'thought',
      toggle: () => toggleQuickThought(),
      createChild: () => createRelativeIdea('child'),
    };
  });
  useEffect(() => {
    const onTab = (event) => {
      if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || event.isComposing) return;
      const ctx = tabContextRef.current;
      if (!ctx) return;
      const action = tabAction(event.target, ctx);
      if (!action) return;
      event.preventDefault();
      if (action === 'child') ctx.createChild();
      else ctx.toggle();
    };
    window.addEventListener('keydown', onTab);
    return () => window.removeEventListener('keydown', onTab);
  }, []);

  useEffect(() => {
    if (branchingFrom) return undefined;
    const clearOnEscape = (event) => {
      if (event.key === 'Escape') {
        if(editingGroupId){setEditingGroupId(null);return;}
        if(contextMenu){setContextMenu(null);return;}
        if(canvasMenuOpen){if(activeCanvasId&&!workspaceMetaRef.current.cards[activeCanvasId]?.trashedAt)setCanvasMenuOpen(false);else closeCanvasHome();return;}
        if(shortcutHelp){setShortcutHelp(false);return;}
        if(threadLeafIdRef.current){closeThread();return;}
        relationDragRef.current=null;quickBlankClick.current=null;clearQuickSlicePreview();
        setRelationDrag(null);setMarquee(null);clearSelection();
      }
      if(canvasMenuOpen)return;
      const isEditing = event.target instanceof Element && event.target.closest('textarea, input, select, [contenteditable="true"]');
      const onCanvas=!event.target.closest?.('button,a,.inspector,.ix,.settings-panel,.canvas-overview,.canvas-context-menu,[role="dialog"]');
      if(!isEditing && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase()==='g'){event.preventDefault();createGroupFrame();return;}
      if(!isEditing && (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase()==='g'){
        event.preventDefault();
        if(selected?.type==='group')deleteSelection(new Set([selected.id]));
        else if(selected)detachFromGroup(selected.id);
        return;
      }
      if(!isEditing && onCanvas && selected?.type==='group' && (event.key==='F2' || event.key==='Enter')){event.preventDefault();setEditingGroupId(selected.id);return;}
      if(!isEditing && event.key==='?'){event.preventDefault();setShortcutHelp(value=>!value);return;}
      if(!isEditing && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase()==='f' && onCanvas){event.preventDefault();fitView();return;}
      if(!isEditing && !event.ctrlKey && !event.metaKey && !event.altKey && event.shiftKey && event.key.toLowerCase()==='t' && !event.target.closest?.('.settings-panel,[role="dialog"]')){event.preventDefault();toggleChatMode();return;}
      if(!isEditing && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && event.key.toLowerCase()==='t' && !event.target.closest?.('.settings-panel,[role="dialog"]')){event.preventDefault();toggleThread();return;}
      if(!isEditing && !quickThought && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase()==='i' && selected && selectedIds.size===1){event.preventDefault();if(inspectorOpenRef.current)closeInspector();else openInspector();return;}
      if(!isEditing && quickThought && onCanvas && selected?.type==='thought') {
        if(event.key==='F2'){event.preventDefault();editQuickIdea(selected);return;}
        if(event.key==='Enter'){event.preventDefault();createRelativeIdea('sibling');return;}
        if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
          event.preventDefault();const next=directionalNeighbor(selected,event.key,visibleNodes.filter(n=>n.type==='thought'),nodeSizes);
          if(next){selectNode(next.id);setInspectorOpen(false);requestAnimationFrame(()=>worldRef.current?.querySelector(`[data-node-id="${CSS.escape(next.id)}"]`)?.focus({preventScroll:true}));}return;
        }
      }

      if(!isEditing && !quickThought && onCanvas && selected && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
        event.preventDefault();const next=directionalNeighbor(selected,event.key,visibleNodes,nodeSizes);
        if(next){selectNode(next.id);requestAnimationFrame(()=>worldRef.current?.querySelector(`[data-node-id="${CSS.escape(next.id)}"]`)?.focus({preventScroll:true}));}return;
      }
      if (!isEditing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
        // A selectable Markdown answer is real document text. Do not hijack
        // its native copy shortcut merely because its enclosing card is also
        // selected on the canvas.
        if (hasCopyableTextSelection()) return;
        event.preventDefault();
        copySelectedNodes();
      }
      // Clipboard paste is handled by the paste event so image payloads are not swallowed.
      if ((event.key === 'Delete' || event.key === 'Backspace') && !isEditing) {
        if (selectedConnections.length) removeConnections();
        else deleteSelection();
      }
    };
    window.addEventListener('keydown', clearOnEscape);
    return () => window.removeEventListener('keydown', clearOnEscape);
  }, [selectedId, branchingFrom, selectedConnections, nodes, selectedIds, quickThought,shortcutHelp,contextMenu,visibleNodes,nodeSizes,canvasMenuOpen,editingGroupId]);

  function selectNode(id, options = {}) {
    if (inspectorTimerRef.current) clearTimeout(inspectorTimerRef.current);
    setInspectorClosing(false);
    setInspectorOpen(inspectorPinnedRef.current);
    setDeleteConfirm(false);
    setSelectedConnections([]);
    setLineSelectionMenu(null);
    if (id !== selectedId) {
      setInspectorTab('actions');
      setInspectorTitleExpanded(false);
    }
    if (editingNode && editingNode !== id) {
      if(saveNodeEdit()===false)return;
      setEditingNode(null);
      setInlineEditSize(null);
    }
    if (linkingFrom && linkingFrom !== id && !options.additive) {
      commitRelation(linkingFrom, id, linkType);
      setLinkingFrom(null);
    }
    if (options.additive) {
      setSelectedIds((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        const remaining = [...next];
        setSelectedId(next.has(id) ? id : (remaining[remaining.length - 1] || null));
        return next;
      });
    } else {
      setSelectedIds(new Set([id]));
      setSelectedId(id);
    }
  }

  function clearSelection() {
    if (quickThought) {
      if (inspectorTimerRef.current) window.clearTimeout(inspectorTimerRef.current);
      inspectorTimerRef.current = null;
      closeBranch();
      setSelectedId(null); setSelectedIds(new Set());
      setSelectedConnections([]); setLineSelectionMenu(null); setLinkingFrom(null);
      setDeleteConfirm(false); setInspectorOpen(false); setInspectorClosing(false);
      return;
    }
    if (!selectedId || inspectorClosing) return;
    closeBranch();
    setSelectedConnections([]);
    setLineSelectionMenu(null);
    setLinkingFrom(null);
    setInspectorClosing(true);
    inspectorTimerRef.current = window.setTimeout(() => {
      setSelectedId(null);
      setSelectedIds(new Set());
      setDeleteConfirm(false);
      setInspectorClosing(false);
      inspectorTimerRef.current = null;
    }, 190);
  }

  function createGroupFrame({ explicitIds = null, point = null } = {}) {
    const pickSet = explicitIds instanceof Set ? explicitIds : selectedIds;
    const targets = pickSet?.size ? nodes.filter((node) => pickSet.has(node.id)) : [];
    const rect = canvasRef.current?.getBoundingClientRect();
    const view = viewportRef.current;
    const fallbackCenter = point || (rect
      ? { x: (rect.width * 0.5 - view.x) / view.zoom, y: (rect.height * 0.48 - view.y) / view.zoom }
      : { x: 280, y: 220 });
    const bounds = groupBoundsForNodes(targets, nodeSizes, { fallbackCenter });
    const title = targets.length
      ? smartGroupTitle(targets, nodes, tr('分组', 'Group'))
      : nextGroupTitle(nodes, tr('分组', 'Group'));
    const group = createGroupNode({
      id: `group-${crypto.randomUUID()}`,
      title,
      autoFit: targets.length > 0,
      ...bounds,
    });
    setNodes((items) => [...items, group]);
    setNewNodeId(group.id);
    if (nodeAnimationTimerRef.current) clearTimeout(nodeAnimationTimerRef.current);
    nodeAnimationTimerRef.current = window.setTimeout(() => setNewNodeId(null), 520);
    setSelectedIds(new Set([group.id]));
    setSelectedId(group.id);
    setInspectorOpen(false);
    setEditingGroupId(group.id);
    return group;
  }

  function fitGroupToCards(groupId) {
    const group = nodes.find((item) => item.id === groupId && isGroupNode(item));
    if (!group || group.collapsed) return;
    const insideIds = new Set(containedNodeIds(group, nodes, nodeSizes));
    const insideCards = nodes.filter((item) => insideIds.has(item.id) && !isGroupNode(item));
    if (!insideCards.length) return;
    const bounds = groupBoundsForNodes(insideCards, nodeSizes);
    setNodes((items) => items.map((item) => (item.id === groupId ? { ...item, ...bounds } : item)));
  }

  function selectGroupContents(groupId) {
    const group = nodes.find((item) => item.id === groupId && isGroupNode(item));
    if (!group || group.collapsed) return;
    const insideIds = containedNodeIds(group, nodes, nodeSizes);
    const cardOnly = insideIds.filter((id) => !isGroupNode(graph.byId.get(id)));
    if (!cardOnly.length) return;
    setSelectedIds(new Set(cardOnly));
    setSelectedId(cardOnly.at(-1) || null);
    setInspectorOpen(false);
  }

  function deleteGroupWithCards(groupId) {
    const group = nodes.find((item) => item.id === groupId && isGroupNode(item));
    if (!group) return;
    const allIds = new Set([groupId, ...containedNodeIds(group, nodes, nodeSizes)]);
    deleteSelection(allIds);
  }

  function commitGroupRename(groupId, nextTitle) {
    const trimmed = String(nextTitle || '').trim();
    setNodes((items) => items.map((item) => (
      item.id === groupId && isGroupNode(item)
        ? { ...item, title: trimmed || item.title || tr('未命名分组', 'Untitled group') }
        : item
    )));
    setEditingGroupId(null);
  }

  function recolorGroup(groupId, color) {
    setNodes((items) => items.map((item) => (item.id === groupId ? { ...item, color } : item)));
  }

  function toggleGroupCollapse(groupId) {
    const group = nodes.find((item) => item.id === groupId && isGroupNode(item));
    if (!group) return;
    const nextCollapsed = !group.collapsed;
    if (nextCollapsed) {
      const hidden = new Set(containedNodeIds(group, nodes, nodeSizes));
      if (branchingFrom && hidden.has(branchingFrom)) closeBranch();
      if (editingNode && hidden.has(editingNode)) setEditingNode(null);
      if (quickEditor && hidden.has(quickEditor.id)) setQuickEditor(null);
      setSelectedIds((current) => {
        const next = new Set([...current].filter((id) => !hidden.has(id)));
        next.add(groupId);
        return next;
      });
      setSelectedId(groupId);
    }
    setNodes((items) => items.map((item) => {
      if (item.id !== groupId) return item;
      const next = { ...item };
      if (nextCollapsed) next.collapsed = true;
      else delete next.collapsed;
      return next;
    }));
  }

  function toggleGroupLock(groupId) {
    const group = nodes.find((item) => item.id === groupId && isGroupNode(item));
    if (!group) return;
    const nextLocked = !group.locked;
    setNodes((items) => items.map((item) => {
      if (item.id !== groupId) return item;
      const next = { ...item };
      if (nextLocked) next.locked = true;
      else delete next.locked;
      return next;
    }));
    notify(nextLocked
      ? tr('分组框已锁定，内部卡片已受保护。', 'Group frame locked; contained cards are protected.')
      : tr('分组框已解锁。', 'Group frame unlocked.'));
  }

  function toggleGroupAutoFit(groupId) {
    const group = nodes.find((item) => item.id === groupId && isGroupNode(item));
    if (!group) return;
    const nextAutoFit = !group.autoFit;
    const inside = nextAutoFit && !group.collapsed
      ? containedNodeIds(group, nodes, nodeSizes).map((id) => graph.byId.get(id)).filter((item) => item && !isGroupNode(item))
      : [];
    const bounds = inside.length ? groupBoundsForNodes(inside, nodeSizes) : null;
    setNodes((items) => items.map((item) => {
      if (item.id !== groupId) return item;
      const next = { ...item, ...(bounds || {}) };
      if (nextAutoFit) next.autoFit = true;
      else delete next.autoFit;
      return next;
    }));
  }

  function cycleGroupBorderStyle(groupId) {
    setNodes((items) => items.map((item) => {
      if (item.id !== groupId || !isGroupNode(item)) return item;
      const style = nextBorderStyle(item.borderStyle || 'solid');
      const next = { ...item };
      if (style === 'solid') delete next.borderStyle;
      else next.borderStyle = style;
      return next;
    }));
  }

  function zoomToGroup(group) {
    if (!group || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const w = group.manualWidth || 360;
    const h = group.manualHeight || 240;
    const zoom = Math.min(1.05, Math.max(0.58, Math.min((rect.width - 140) / Math.max(1, w), (rect.height - 140) / Math.max(1, h))));
    const next = {
      x: rect.width / 2 - (group.x + w / 2) * zoom,
      y: rect.height / 2 - (group.y + h / 2) * zoom,
      zoom,
    };
    targetViewportRef.current = next;
    if (!zoomFrameRef.current) zoomFrameRef.current = requestAnimationFrame(animateViewport);
  }

  function detachFromGroup(cardIdOrIds) {
    const rawList = cardIdOrIds instanceof Set || Array.isArray(cardIdOrIds) ? [...cardIdOrIds] : [cardIdOrIds];
    const cards = rawList
      .map((id) => nodes.find((item) => item.id === id && !isGroupNode(item)))
      .filter(Boolean);
    if (!cards.length) return;
    const movable = [];
    let lockedSkipped = 0;
    for (const card of cards) {
      const owners = enclosingGroupsFor(card.id, nodes, nodeSizes);
      if (!owners.length) continue;
      const lockedOwner = outermostLockedGroupFor(card.id, nodes, nodeSizes);
      if (lockedOwner) { lockedSkipped += 1; continue; }
      movable.push({ card, group: owners[0] });
    }
    if (!movable.length) {
      if (lockedSkipped) notify(tr('请先解锁分组框，再移出内部卡片。', 'Unlock this group before removing cards from it.'));
      return;
    }
    const offsetByGroup = new Map();
    const moveMap = new Map();
    const affectedGroups = new Map();
    for (const { card, group } of movable) {
      const basePos = computeDetachPosition(card, group, nodeSizes);
      const stackIndex = offsetByGroup.get(group.id) || 0;
      offsetByGroup.set(group.id, stackIndex + 1);
      const size = nodeSizes.get(card.id) || { width: card.manualWidth || 224, height: card.manualHeight || 110 };
      moveMap.set(card.id, { x: basePos.x, y: basePos.y + stackIndex * (size.height + 18) });
      affectedGroups.set(group.id, group);
    }
    setNodes((items) => {
      let moved = items.map((item) => (moveMap.has(item.id) ? { ...item, ...moveMap.get(item.id) } : item));
      for (const group of affectedGroups.values()) {
        if (!group.autoFit) continue;
        const remaining = containedNodeIds(group, moved, nodeSizes)
          .map((id) => moved.find((node) => node.id === id))
          .filter(Boolean);
        if (!remaining.length) continue;
        const bounds = groupBoundsForNodes(remaining, nodeSizes);
        moved = moved.map((item) => (item.id === group.id ? { ...item, ...bounds } : item));
      }
      return moved;
    });
    if (lockedSkipped) notify(tr('请先解锁分组框，再移出内部卡片。', 'Unlock this group before removing cards from it.'));
  }

  function packSubtreeAsGroup(rootId) {
    const ids = collectSubtreeIds(rootId, nodes);
    if (!ids.length) return;
    createGroupFrame({ explicitIds: new Set(ids) });
  }

  function unpackGroupToCard(groupId) {
    const group = nodes.find((item) => item.id === groupId && isGroupNode(item));
    if (!group) return;
    const title = group.title || tr('未命名分组', 'Untitled group');
    const card = {
      ...newThought({ x: group.x + 26, y: group.y + 18 }, title, null, `node-${Date.now()}`),
      content: title,
      author: tr('你', 'You'),
      ...(group.color ? { color: group.color } : {}),
    };
    setNodes((items) => items.flatMap((item) => (item.id === groupId ? [card] : [item])));
    setSelectedIds(new Set([card.id]));
    setSelectedId(card.id);
    setEditingGroupId(null);
    setInspectorOpen(false);
  }

  async function copySelectedNodes(explicitIds) {
    const sourceIds = explicitIds instanceof Set ? explicitIds : selectedIds;
    const expanded = typeof expandDragIdsWithGroups === 'function'
      ? new Set(expandDragIdsWithGroups([...sourceIds], nodes, nodeSizes))
      : sourceIds;
    const copied = nodes.filter((node) => expanded.has(node.id)).map((node) => JSON.parse(JSON.stringify(node)));
    if (!copied.length) return;
    nodeClipboardRef.current = copied;
    const payload = JSON.stringify({ type: 'wonderful-nodes', nodes: copied });
    try { await navigator.clipboard?.writeText(payload); } catch {}
    notify(tr(`已复制 ${copied.length} 个卡片，可在画布空白处按 Ctrl+V 粘贴。`,`Copied ${copied.length} cards. Press Ctrl+V on the canvas to paste.`));
  }

  async function pasteCopiedNodes(pastedNodes) {
    let copied = pastedNodes || nodeClipboardRef.current;
    try {
      const parsed = pastedNodes ? null : JSON.parse(await navigator.clipboard?.readText());
      if (parsed?.type === 'wonderful-nodes' && Array.isArray(parsed.nodes)) copied = parsed.nodes;
    } catch {}
    if (!copied?.length) { setStorageWarning(tr('剪贴板中没有 Wendaflow 卡片。',"No Wendaflow cards in clipboard")); return; }
    const rect = canvasRef.current?.getBoundingClientRect();
    const base = targetViewportRef.current;
    const anchor = rect ? { x: (rect.width * .5 - base.x) / base.zoom, y: (rect.height * .5 - base.y) / base.zoom } : { x: 220, y: 220 };
    const minX = Math.min(...copied.map((node) => node.x));
    const minY = Math.min(...copied.map((node) => node.y));
    const idMap = new Map(copied.map((node, index) => [node.id, `node-${Date.now()}-${index}`]));
    const clones = remapNodes(copied,idMap).map(node=>({...node,x:Math.round(anchor.x+node.x-minX+24),y:Math.round(anchor.y+node.y-minY+24),status:node.type==='conversation'?'done':node.status}));
    setNodes((items) => [...items, ...clones]);
    setSelectedIds(new Set(clones.map((node) => node.id)));
    setSelectedId(clones[0].id);
    setInspectorOpen(false);
    notify(tr(`已粘贴 ${clones.length} 个卡片。`,`Pasted ${clones.length} cards`));
  }

  function deleteSelection(explicitIds) {
    const candidates=explicitIds instanceof Set?explicitIds:new Set(deletionIds);
    const rawIds=quickThought?cardIds(nodes,candidates):candidates;
    const ids=new Set([...rawIds].filter((id)=>{
      const lockedOwner=typeof outermostLockedGroupFor==='function'?outermostLockedGroupFor(id,nodes,nodeSizes):null;
      return !lockedOwner || rawIds.has(lockedOwner.id);
    }));
    if(!ids.size){
      if(rawIds.size)notify(tr('已锁定的分组框内容无法直接删除，请先解锁。','Locked group contents cannot be deleted. Unlock the group first.'));
      return;
    }
    const removed=nodes.filter(n=>ids.has(n.id));
    ids.forEach(id=>generationRef.current.get(id)?.abort());
    animateSlice(worldRef.current,connectionsRef.current,ids,[]);
    setNodes(items=>removeNodeRecords(items,ids));
    setCollapsedIds(current=>new Set([...current].filter(id=>!ids.has(id))));
    if(branchingFrom && ids.has(branchingFrom))closeBranch();
    setSelectedId(null);setSelectedIds(new Set());setInspectorOpen(false);setInspectorClosing(false);
    setDeleteUndo({nodes:removed,atNodes:currentNodes()});
  }

  function applyCanvasHistory(redo=false) {
    const before=currentNodes();
    if(redo)redoNodes();else undoNodes();
    const after=currentNodes(),retained=new Set(after.map(n=>n.id)),previous=new Set(before.map(n=>n.id));
    for(const node of before)if(!retained.has(node.id)){
      generationRef.current.get(node.id)?.abort();
      if(node.execution?.jobId && node.status==='running')void stopAgentJob(node).catch(error=>setStorageWarning(error.message));
    }
    const interrupted=new Set(after.filter(n=>!previous.has(n.id) && ['queued','thinking','streaming','running'].includes(n.status)).map(n=>n.id));
    if(interrupted.size)setNodesBackground(items=>items.map(n=>interrupted.has(n.id)?{...n,status:'stopped',generationPhase:null}:n));
    setDeleteUndo(null);setSelectedId(null);setSelectedIds(new Set());
  }

  useEffect(()=>{
    if(!deleteUndo)return;
    const timer=window.setTimeout(()=>setDeleteUndo(null),2800);
    return()=>window.clearTimeout(timer);
  },[deleteUndo]);

  function undoDelete() { applyCanvasHistory(); }

  function toggleCollapse(nodeId) {
    if (collapsedIds.has(nodeId)) {
      setCollapsedIds((current) => {
        const next = new Set(current);
        next.delete(nodeId);
        return next;
      });
      setRevealingId(nodeId);
      if (nodeAnimationTimerRef.current) clearTimeout(nodeAnimationTimerRef.current);
      nodeAnimationTimerRef.current = window.setTimeout(() => setRevealingId(null), 420);
      return;
    }
    const foldCanvasId=activeCanvasId;
    setFoldingId(nodeId);
    if (foldTimerRef.current) clearTimeout(foldTimerRef.current);
    foldTimerRef.current = window.setTimeout(() => {
      if(activeCanvasIdRef.current!==foldCanvasId)return;
      setCollapsedIds((current) => new Set(current).add(nodeId));
      setFoldingId(null);
      foldTimerRef.current = null;
    }, 210);
  }

  function dismissContextMenu(after) {
    if (!contextMenu) return;
    setContextMenu(null);
    setContextMenuClosing(false);
    after?.();
  }

  function syncConnectionGeometry() { geometryRef.current?.invalidate(resizingRef.current?[resizingRef.current]:undefined); }

  function publishNodeSizes() {
    if(sizePublishTimerRef.current)clearTimeout(sizePublishTimerRef.current);
    const canvasId=activeCanvasIdRef.current;
    const publish=()=>{
      if(canvasId!==activeCanvasIdRef.current)return;
      if(viewportAnimatingRef.current || cameraGestureRef.current){sizePublishTimerRef.current=setTimeout(publish,80);return;}
      sizePublishTimerRef.current=null;
      const next=nodeSizesRef.current;
      setNodeSizes(previous=>previous.size===next.size && [...next].every(([id,size])=>previous.get(id)?.width===size.width && previous.get(id)?.height===size.height)?previous:new Map(next));
    };
    sizePublishTimerRef.current=setTimeout(publish,70);
  }

  function commitViewport(next, forceRender = true) {
    viewportRef.current = next;
    const transform = viewportTransform(next);
    const semantic = previewEnabled ? semanticPreview(next.zoom) : 0;
    const semanticChanged=semanticPreviewRef.current!==semantic;
    semanticPreviewRef.current = semantic;
    if (worldRef.current) {worldRef.current.style.transform=transform;if(semanticChanged)worldRef.current.style.setProperty('--semantic',semantic);}
    if (connectionsRef.current) connectionsRef.current.style.transform=transform;
    // Camera motion changes transforms, not graph data. Publish only for an
    // explicit final snapshot or when the existing overscan/preview boundary needs it.
    if(forceRender || needsViewportSnapshot(viewportSnapshotRef.current,next,viewportSizeRef.current,previewEnabled)){
      const publish=()=>{
        setPreviewLayoutActive(false);setPreviewContentPhase('full');
        setPreviewFullSizes(previous=>previous.size?new Map():previous);
        setViewport(next);
      };
      if(forceRender){viewportSnapshotRef.current=next;publish();}
      else startTransition(publish);
    }
  }

  function stopPanInertia() {
    if (inertiaFrameRef.current) cancelAnimationFrame(inertiaFrameRef.current);
    inertiaFrameRef.current = null;
    inertiaTimeRef.current = null;
    inertiaVelRef.current = null;
  }

  function startPanInertia(velocity) {
    stopPanInertia();
    inertiaVelRef.current = { vx: velocity.vx, vy: velocity.vy };
    inertiaTimeRef.current = null;
    const tick = (timestamp) => {
      const vel = inertiaVelRef.current;
      if (!vel) return;
      const elapsed = inertiaTimeRef.current == null ? 1000 / 60 : timestamp - inertiaTimeRef.current;
      inertiaTimeRef.current = timestamp;
      const out = stepPanInertia(viewportRef.current, vel, elapsed);
      targetViewportRef.current = out.viewport;
      if (out.settled) {
        inertiaFrameRef.current = null;
        inertiaTimeRef.current = null;
        inertiaVelRef.current = null;
        commitViewport(out.viewport, true);
        return;
      }
      inertiaVelRef.current = out.velocity;
      commitViewport(out.viewport, false);
      inertiaFrameRef.current = requestAnimationFrame(tick);
    };
    inertiaFrameRef.current = requestAnimationFrame(tick);
  }

  function stopZoomAnimation() {
    stopPanInertia();
    if (zoomFrameRef.current) cancelAnimationFrame(zoomFrameRef.current);
    if (inertiaFrameRef.current) cancelAnimationFrame(inertiaFrameRef.current);
    zoomFrameRef.current = null;
    zoomTimeRef.current=null;wheelRectRef.current=null;
    viewportAnimatingRef.current = false;
    canvasRef.current?.classList.remove('viewport-animating');
    targetViewportRef.current = viewportRef.current;
  }

  function animateViewport(timestamp) {
    if(!viewportAnimatingRef.current){viewportAnimatingRef.current=true;canvasRef.current?.classList.add('viewport-animating');}
    const current = viewportRef.current;
    const target = targetViewportRef.current;
    const elapsed=zoomTimeRef.current==null||!Number.isFinite(timestamp)?1000/60:timestamp-zoomTimeRef.current;
    zoomTimeRef.current=Number.isFinite(timestamp)?timestamp:null;
    const next=advanceViewport(current,target,elapsed);
    const settled = Math.abs(next.x - target.x) < 0.12 && Math.abs(next.y - target.y) < 0.12 && Math.abs(next.zoom - target.zoom) < 0.001;
    if (settled) {
      commitViewport(target, true);
      zoomFrameRef.current = null;
      zoomTimeRef.current=null;wheelRectRef.current=null;
      viewportAnimatingRef.current = false;
      canvasRef.current?.classList.remove('viewport-animating');
      return;
    }
    commitViewport(next, false);
    zoomFrameRef.current = requestAnimationFrame(animateViewport);
  }

  function clientWorld(event) {
    const rect=canvasRef.current.getBoundingClientRect(),v=viewportRef.current;
    return {x:(event.clientX-rect.left-v.x)/v.zoom,y:(event.clientY-rect.top-v.y)/v.zoom};
  }
  function blurTopbarFocus() {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement && document.activeElement.closest('.topbar button, .node button')) {
      document.activeElement.blur();
    }
  }
  function toggleQuickThought() {
    if (typeof blurTopbarFocus === 'function') blurTopbarFocus();
    panFramesRef.current.flush();panInputRef.current=null;
    cameraGestureRef.current=false;
    if(editingNode && saveNodeEdit()===false)return;
    if(quickEditor){saveQuickIdea();}
    if(!quickThought){previousNodeType.current=nodeType;setNodeType('thought');}else setNodeType(previousNodeType.current);
    setQuickThought(!quickThought);setRootComposerOpen(false);setBranchingFrom(null);setComposerClosing(false);
    setSelectedId(null);setSelectedIds(new Set());setInspectorOpen(false);setContextMenu(null);setEditingNode(null);setEditingGroupId(null);
    setDragging(null);setPanning(null);setMarquee(null);relationDragRef.current=null;setRelationDrag(null);quickBlankClick.current=null;clearQuickSlicePreview();
  }
  function editQuickIdea(node,created=false) {
    if(node.type!=='thought')return;
    beginHistory();selectNode(node.id);setInspectorOpen(false);setQuickEditor({id:node.id,value:created?'':node.content||(node.attachments?.some(item=>item.name===node.title)?'':node.title)||'',created,preserveTitle:!!node.content && questionTitle(node.content)!==questionTitle(node.title)});
  }
  function createQuickIdea(point,sourceIds=[],skipCurrent=false) {
    if(!skipCurrent && quickEditor){saveQuickIdea();}
    beginHistory();
    const sources=[...cardIds(nodes,new Set(sourceIds))];
    const node={...newThought(point,quickCopy.newIdea,sources[0],`thought-${crypto.randomUUID()}`),author:tr('你','You')};
    setNodes(items=>[...items,node]);
    setCollapsedIds(current=>new Set([...current].filter(id=>!sources.includes(id))));
    setRootComposerOpen(false);setBranchingFrom(null);setInspectorOpen(false);setSelectedId(node.id);setSelectedIds(new Set([node.id]));setQuickEditor({id:node.id,value:'',created:true});
  }
  function saveQuickIdea(nextMode) {
    if(!quickEditor)return;
    const original=nodes.find(n=>n.id===quickEditor.id);
    const value=quickEditor.value.trim();
    if(!value && quickEditor.created && !original?.attachments?.length){cancelQuickIdea();return;}
    const updated={...original,title:quickEditor.preserveTitle?original.title:value,content:value};
    setNodes(items=>items.map(n=>n.id===quickEditor.id&&n.type==='thought'?updated:n));
    endHistory();setQuickEditor(null);pulseThought(worldRef.current,quickEditor.id);
    if(!value && !original?.attachments?.length)notify(say('文字已清空；卡片仍保留，选中后可按 Delete 删除。','Text cleared. Card kept; select it and press Delete to remove it.'));
    if(['sibling','child'].includes(nextMode))createRelativeIdea(nextMode,updated,true);
  }
  function createRelativeIdea(kind,node=selected,skipCurrent=false) {
    if(!node || node.type!=='thought')return;
    const sizes=new Map(nodeSizes);
    const editor=quickEditor?.id===node.id?worldRef.current?.querySelector('.quick-thought-editor'):null;
    const card=[...(worldRef.current?.querySelectorAll('.node')||[])].find(el=>el.dataset.nodeId===node.id);
    const measured=editor||card;
    if(measured)sizes.set(node.id,{width:measured.offsetWidth,height:measured.offsetHeight});
    const point=relativeIdeaPoint(node,kind,nodes,sizes);
    const parentId=kind==='child'?node.id:node.parentId;
    createQuickIdea(point,parentId?[parentId]:[],skipCurrent);
  }

  function cancelQuickIdea() {
    if(quickEditor?.created){const id=quickEditor.id;setNodes(items=>items.filter(n=>n.id!==id).map(n=>({...n,relations:(n.relations||[]).filter(r=>r.targetId!==id)})));setSelectedId(null);setSelectedIds(new Set());}
    endHistory();setQuickEditor(null);
  }
  function openQuickMenu(event,nodeId) {
    const ids=nodeId&&!selectedIds.has(nodeId)?cardIds(nodes,new Set([nodeId])):cardIds(nodes,selectedIds);
    if(nodeId&&!selectedIds.has(nodeId)){setSelectedIds(ids);setSelectedId([...ids][0]||null);}
    setContextMenuClosing(false);setContextMenu({kind:'quick',ids:[...ids],x:event.clientX,y:event.clientY,point:clientWorld(event),openedAt:Date.now()});
  }

  function clearLongPress() {
    if (longPressRef.current?.timer) window.clearTimeout(longPressRef.current.timer);
    longPressRef.current = null;
  }

  function startTouchLongPress(event, node) {
    if (event.pointerType !== 'touch') return;
    clearLongPress();
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const nodeId = node.id;
    const timer = window.setTimeout(() => {
      if (!longPressRef.current || longPressRef.current.pointerId !== pointerId || dragStartedRef.current) return;
      longPressRef.current = null;
      dragFramesRef.current?.clear();
      setDragging(null);
      canvasRef.current?.dispatchEvent(new CustomEvent('wf-longpress-open'));
      if (panInputRef.current) {
        panFramesRef.current?.clear();
        panInputRef.current = null;
        cameraGestureRef.current = false;
        canvasRef.current?.classList.remove('panning');
      }
      endHistory();
      suppressContextMenuUntilRef.current = Date.now() + 450;
      suppressCardClickUntilRef.current = Date.now() + 450;
      try { navigator.vibrate?.(12); } catch {}
      closeTransientPopovers({ keep: 'context' });
      if (quickThought) {
        openQuickMenu({ clientX: startX, clientY: startY }, nodeId);
        return;
      }
      const nextMenu = resolveContextMenuOpen(nodeId, selectedIds);
      if (nextMenu.keepSelection) {
        setSelectedId(nodeId);
        setSelectedConnections([]);
        setLineSelectionMenu(null);
      } else {
        selectNode(nodeId);
      }
      setContextMenuClosing(false);
      setContextMenu({ kind: 'node', nodeId, ids: nextMenu.ids, x: startX, y: startY, openedAt: Date.now() });
    }, LONG_PRESS_MS);
    longPressRef.current = { timer, pointerId, startX, startY, nodeId };
  }

  function beginNodeDrag(event, node) {
    if(zoomFrameRef.current){stopZoomAnimation();commitViewport(viewportRef.current,true);}
    if(quickThought && event.button===2 && !event.target.closest('input,textarea,select')) {
      if (node.type === 'group') return;
      event.preventDefault();event.stopPropagation();capturePointer(event.currentTarget,event.pointerId);
      relationRectRef.current=canvasRef.current?.getBoundingClientRect()||null;
      const ids=selectedIds.has(node.id)?[...cardIds(nodes,selectedIds)]:[node.id];
      const next={sourceId:node.id,sourceIds:ids,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,targetId:null,quick:true,reference:!!event.shiftKey,moved:false};
      relationDragRef.current=next;setRelationDrag(next);setContextMenu(null);return;
    }
    if(event.button===1 || (event.button===0&&quickSpace.current)) {beginPan(event,true);return;}
    if (event.button !== 0) return;
    if (event.target.closest('button, input, textarea, select, a')) return;
    const lockedOwner = typeof outermostLockedGroupFor === 'function' ? outermostLockedGroupFor(node.id, nodes, nodeSizes) : null;
    if (event.pointerType === 'touch') {
      const targetNode = lockedOwner || node;
      if (shouldTouchPanFromCard({
        isSelected: selectedIds.has(targetNode.id),
        isGroup: isGroupNode(targetNode),
        inMarkdown: Boolean(event.target.closest('.markdown-content')),
        inGroupHeader: Boolean(event.target.closest('.group-header')),
      })) {
        dragStartedRef.current = false;
        startTouchLongPress(event, targetNode);
        beginPan(event, true, { tapNodeId: targetNode.id });
        return;
      }
    } else if (event.target.closest('.markdown-content')) {
      return;
    }
    event.stopPropagation();
    if (lockedOwner) node = lockedOwner;
    setSelectedConnections([]);
    setLineSelectionMenu(null);
    let dragIds;
    if (event.altKey) {
      const roots = selectedIds.has(node.id) ? [...selectedIds] : [node.id];
      dragIds = node.type === 'group'
        ? roots
        : nodes.filter((item) => roots.includes(item.id) || roots.some((rootId) => isDescendant(nodes, item.id, rootId))).map((item) => item.id);
      if (!selectedIds.has(node.id)) selectNode(node.id);
    } else if (event.shiftKey || event.ctrlKey || event.metaKey) {
      const nextSelection = new Set(selectedIds);
      if (nextSelection.has(node.id)) nextSelection.delete(node.id);
      else nextSelection.add(node.id);
      dragIds = nextSelection.has(node.id) ? [...nextSelection] : [];
      selectNode(node.id, { additive: true });
    } else if (selectedIds.has(node.id)) {
      dragIds = [...selectedIds];
      setSelectedId(node.id);
    } else {
      dragIds = [node.id];
      selectNode(node.id);
    }
    if (typeof expandDragIdsWithGroups === 'function') {
      dragIds = expandDragIdsWithGroups(dragIds, nodes, nodeSizes, { moveFrameOnly: event.altKey });
    }
    const autoFitOwners = typeof captureAutoFitOwners === 'function' ? captureAutoFitOwners(dragIds, nodes, nodeSizes) : [];
    if(quickThought){setInspectorOpen(false);capturePointer(event.currentTarget,event.pointerId);}
    const positions = new Map(nodes.filter((item) => dragIds.includes(item.id)).map((item) => [item.id, { x: item.x, y: item.y }]));
    beginHistory();
    capturePointer(event.currentTarget,event.pointerId);
    dragStartedRef.current = false;
    startTouchLongPress(event, node);
    setDragging({ started:false, ids: dragIds, startX: event.clientX, startY: event.clientY, positions, autoFitOwners });
  }

  function beginRelationDrag(event, node) {
    if(zoomFrameRef.current){stopZoomAnimation();commitViewport(viewportRef.current,true);}
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    setRelationMenu(null);
    relationRectRef.current = canvasRef.current?.getBoundingClientRect() || null;
    const next = { sourceId: node.id, x: event.clientX, y: event.clientY, targetId: null };
    relationDragRef.current = next;
    setRelationDrag(next);
  }

  function commitRelation(sourceId, targetId, type) {
    if (!sourceId || !targetId || sourceId === targetId) return;
    if (type === 'inherit') {
      if (isDescendant(nodes, sourceId, targetId)) { setStorageWarning(tr('不能把节点继承到自己的后代。',"Cannot inherit from a descendant")); return; }
      setNodes((items) => items.map((node) => node.id === targetId ? { ...node, parentId: sourceId } : node));
      if(nodes.find(n=>n.id===targetId)?.parentId){notify(say('分支已移动到新的父节点，可按 Ctrl+Z 撤销。','Branch moved to a new parent. Press Ctrl+Z to undo.'));return;}
    } else setNodes((items) => items.map((node) => node.id === sourceId ? { ...node, relations: [...(node.relations || []).filter((relation) => relation.targetId !== targetId), { id: `relation-${Date.now()}`, targetId, type }] } : node));
    notify(type === 'merge' ? tr('已建立合并关系。',"Merge link created") : type === 'reference' ? tr('已建立引用关系。',"Reference link created") : tr('已建立继承关系。',"Inheritance link created"));
  }

  function handleContentWheel(event) {
    // A scrollable answer owns every wheel event.  At its top/bottom edge the
    // old implementation leaked it to the canvas and unexpectedly zoomed.
    event.stopPropagation();
    event.nativeEvent?.stopImmediatePropagation?.();
  }

  // Wheel over a card's text: only a card whose content actually scrolls keeps the wheel (so reading a long
  // answer never zooms by surprise); anywhere else, and with Ctrl / a pinch, the canvas zooms as usual.
  function handleCardWheel(event) {
    if (event.ctrlKey || event.metaKey) return;
    const el = event.currentTarget;
    if (el && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) handleContentWheel(event);
  }

  function beginResize(event, node, axis = 'both') {
    if(zoomFrameRef.current){stopZoomAnimation();commitViewport(viewportRef.current,true);}
    const isGroup = node.type === 'group';
    if (isGroup && (node.locked || node.collapsed)) return;
    if (!isGroup && typeof outermostLockedGroupFor === 'function' && outermostLockedGroupFor(node.id, nodes, nodeSizes)) return;
    beginHistory();
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const size = isGroup
      ? { width: node.manualWidth || 360, height: node.manualHeight || 240 }
      : (nodeSizes.get(node.id) || { width: node.manualWidth || 224, height: node.manualHeight || 110 });
    capturePointer(event.currentTarget,event.pointerId);
    resizingRef.current = node.id;
    setResizing({ axis, id: node.id, x: node.x, y: node.y, isGroup, startX: event.clientX, startY: event.clientY, width: size.width, height: size.height, compact:node.type==='thought'&&!node.attachments?.length });
  }

  function removeConnections(connections = selectedConnections) {
    if (!connections.length) return;
    setNodes((items) => items.map((node) => {
      let next = node;
      connections.filter((connection) => connection.kind === 'parent' && connection.childId === node.id)
        .forEach((connection) => { next = detachParent(next, connection.parentId || connection.sourceId || next.parentId); });
      const removing = connections.filter((connection) => connection.kind === 'relation' && connection.sourceId === node.id);
      if (removing.length) {
        const keys = new Set(removing.map((connection) => `${connection.targetId}:${connection.type || ''}`));
        next = { ...next, links: (next.links || []).filter(targetId => !keys.has(`${targetId}:reference`)), relations: (next.relations || []).filter((relation) => !keys.has(`${relation.targetId}:${relation.type || 'reference'}`)) };
      }
      return next;
    }));
    setSelectedConnections([]);
    setLineSelectionMenu(null);
    notify(tr(`已移除 ${connections.length} 条连线。`,`Removed ${connections.length} links`));
  }

  function closeRelationEditor(afterClose) {
    if (!editingRelation || relationEditorClosing) return;
    setRelationEditorClosing(true);
    window.setTimeout(() => {
      setEditingRelation(null);
      setRelationEditorClosing(false);
      afterClose?.();
    }, 170);
  }

  // A second finger turns whatever the first one started (pan, card drag, marquee) into a pinch.
  function cancelCanvasGesture() {
    clearLongPress();
    stopPanInertia();
    dragStartedRef.current = false;
    if (panInputRef.current) { panFramesRef.current.flush(); panInputRef.current = null; }
    canvasRef.current?.classList.remove('panning');
    dragFramesRef.current?.clear(); resizeFramesRef.current?.clear(); relationFramesRef.current?.clear();
    if (marqueeFrameRef.current) { window.cancelAnimationFrame(marqueeFrameRef.current); marqueeFrameRef.current = 0; }
    if (marqueePreviewRef.current) { applyMarqueeDomSelection(marqueePreviewRef.current, selectedIds, multiCountElRef.current); marqueePreviewRef.current = null; }
    marqueeRectRef.current = null; relationRectRef.current = null;
    setPanning(null); setDragging(null); setMarquee(null);
    marqueeLiveRef.current = null;
    endHistory();
  }

  function startMarqueePreview(baseIds) {
    const els = new Map();
    for (const card of worldRef.current?.querySelectorAll('.node[data-node-id]') || []) els.set(card.dataset.nodeId, card);
    marqueePreviewRef.current = {
      ids: new Set(baseIds),
      primary: baseIds.size > 1 ? selectedId : null,
      els,
      badge: multiCountElRef.current,
      formatCount: (count) => {
        lastMultiCountRef.current = count;
        return tr(`已选择 ${count} 个节点 · 可一起拖动或删除`, `${count} nodes selected · Drag or delete them together`);
      },
    };
  }

  function beginPan(event, fromNode = false, options = null) {
    if(zoomFrameRef.current || inertiaFrameRef.current){stopZoomAnimation();}
    if(editingNode && !event.target.closest('.inline-node-editor,.inspector,.ix') && saveNodeEdit()===false)return;
    if(quickThought&&quickEditor&&!event.target.closest('.quick-thought-editor')){saveQuickIdea();}
    if(!event.target.closest('button,textarea,input,select,.composer,.inspector,.ix,.inline-node-editor,.quick-thought-editor') && typeof blurTopbarFocus === 'function') blurTopbarFocus();
    if(quickThought && event.button===2 && !event.target.closest('.node,button,textarea,select,.composer')) {
      event.preventDefault();capturePointer(event.currentTarget,event.pointerId);
      stopZoomAnimation();
      beginQuickSlice(event);setContextMenu(null);return;
    }
    if(quickThought && event.button===0 && !quickSpace.current && event.pointerType!=='touch' && !event.target.closest('.node,button,textarea,input,select,.composer,.quick-thought-editor')) {
      event.preventDefault();capturePointer(event.currentTarget,event.pointerId);
      stopZoomAnimation();
      const rect=canvasRef.current.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
      marqueeRectRef.current=rect;
      marqueeLiveRef.current={x,y};marqueeHitsRef.current='';
      const nextMarquee={startX:x,startY:y,x,y,bounds:marqueeBounds(worldRef.current,rect),allCards:true,base:[...selectedIds],mode:event.altKey?'subtract':(event.shiftKey||event.ctrlKey||event.metaKey)?'add':'replace'};
      marqueeRef.current=nextMarquee;startMarqueePreview(selectedIds);setMarquee(nextMarquee);setSelectedConnections([]);setLineSelectionMenu(null);setContextMenu(null);return;
    }
    if (contextMenu) dismissContextMenu();
    if (editingRelation) closeRelationEditor();
    if (lineSelectionMenu || selectedConnections.length) {
      setSelectedConnections([]);
      setLineSelectionMenu(null);
    }
    if (!quickThought && event.button === 2 && !event.target.closest('.node, .connection, button, textarea, input, select, .composer')) {
      event.preventDefault();
      capturePointer(event.currentTarget, event.pointerId);
      const rect = canvasRef.current.getBoundingClientRect();
      marqueeRectRef.current = rect;
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      setSelectedConnections([]);
      setLineSelectionMenu(null);
      marqueeLiveRef.current={x,y};marqueeHitsRef.current='';
      const nextMarquee={startX:x,startY:y,x,y,base:[...selectedIds],mode:event.altKey?'subtract':(event.shiftKey||event.ctrlKey||event.metaKey)?'add':'replace',fromRightClick:true};
      marqueeRef.current=nextMarquee;startMarqueePreview(selectedIds);setMarquee(nextMarquee);
      return;
    }
    if (!(event.button===1 || (event.button===0 && (quickSpace.current || !quickThought || event.pointerType==='touch'))) || (!fromNode&&event.target.closest('.node, button, textarea, input, select, .composer'))) return;
    event.preventDefault();event.stopPropagation();
    capturePointer(canvasRef.current || event.currentTarget, event.pointerId);
    stopZoomAnimation();
    // The DOM transform can be ahead of React state during a wheel zoom.
    // Starting from the state snapshot made the first pan frame jump back,
    // then catch up. The ref is updated on every compositor commit.
    const current = viewportRef.current;
    const isTouch = event.pointerType === 'touch';
    cameraGestureRef.current=true;
    canvasRef.current?.classList.add('panning');
    panInputRef.current={
      startX:event.clientX,
      startY:event.clientY,
      x:current.x,
      y:current.y,
      moved:false,
      pointerId:event.pointerId,
      isTouch,
      tapNodeId:options?.tapNodeId || null,
      lastX:event.clientX,
      lastY:event.clientY,
      lastT:typeof performance !== 'undefined' ? performance.now() : Date.now(),
      vx:0,
      vy:0,
    };
  }

  function finishQuickSlice(stroke) {
    const ids=thoughtIds(nodes,stroke.ids),connections=[...stroke.connections.values()];
    if((!ids.size&&!connections.length)||deletingIds.size)return;
    animateSlice(worldRef.current,connectionsRef.current,ids,connections);
    const backups=sliceBackups(nodes,ids,connections);
    setDeleteUndo({nodes:nodes.filter(n=>ids.has(n.id)),collapsedIds:[...collapsedIds].filter(id=>ids.has(id)),relationBackups:backups,sliced:true});

    setNodes(current=>removeSliceRecords(current,ids,connections));
    const atNodes=currentNodes();setDeleteUndo(previous=>({...previous,atNodes}));
    setCollapsedIds(current=>new Set([...current].filter(id=>!ids.has(id))));
    setSelectedIds(new Set());setSelectedId(null);setInspectorOpen(false);setSelectedConnections([]);setLineSelectionMenu(null);
  }
  function runMarqueeFrame() {
    marqueeFrameRef.current = 0;
    const live = marqueeLiveRef.current, current = marqueeRef.current;
    if (!live || !current || !canvasRef.current) return;
    const next = { ...current, x: live.x, y: live.y };
    const left = Math.min(next.startX, next.x), right = Math.max(next.startX, next.x);
    const top = Math.min(next.startY, next.y), bottom = Math.max(next.startY, next.y);
    const box = marqueeElRef.current;
    if (box) { box.style.transform = `translate3d(${left}px, ${top}px, 0)`; box.style.width = `${right - left}px`; box.style.height = `${bottom - top}px`; }
    const hits = quickThought ? boxThoughtIds(visibleNodes,nodeSizes,viewportRef.current,next) : visibleNodes.filter((node) => {
      const box = typeof visualGroupRect === 'function'
        ? visualGroupRect(node, nodeSizes)
        : { x: node.x, y: node.y, width: (nodeSizes.get(node.id)?.width || node.manualWidth || 224), height: (nodeSizes.get(node.id)?.height || node.manualHeight || 110) };
      const nodeLeft = viewportRef.current.x + box.x * viewportRef.current.zoom, nodeTop = viewportRef.current.y + box.y * viewportRef.current.zoom;
      const rect = { left: nodeLeft, top: nodeTop, right: nodeLeft + box.width * viewportRef.current.zoom, bottom: nodeTop + box.height * viewportRef.current.zoom };
      if (typeof marqueeHitsScreenRect === 'function') return marqueeHitsScreenRect(node, rect, next, viewportRef.current.zoom);
      return rect.right >= left && rect.left <= right && rect.bottom >= top && rect.top <= bottom;
    }).map((node) => node.id);
    // Most frames hit the same cards as the last one; skip DOM updates then.
    const key = `${next.mode}|${[...hits].join(',')}`;
    if (key === marqueeHitsRef.current) return;
    marqueeHitsRef.current = key;
    const selection = combineSelection(next.base, hits, next.mode);
    // Mirror the live selection straight onto card classes so sweeping across dozens
    // of cards stays off React's render path until the pointer is released.
    if (typeof marqueePreviewRef !== 'undefined' && marqueePreviewRef.current) {
      applyMarqueeDomSelection(marqueePreviewRef.current, selection, typeof multiCountElRef !== 'undefined' ? multiCountElRef.current : null);
      return;
    }
    setSelectedIds(selection);
    setSelectedId([...selection].at(-1) || null);
    if (hits.length) { setSelectedConnections([]); setLineSelectionMenu(null); setInspectorOpen(!quickThought && inspectorPinnedRef.current); setInspectorClosing(false); }
  }
  function movePointer(event) {
    if (typeof longPressRef !== 'undefined' && longPressRef.current && typeof shouldCancelLongPress === 'function') {
      if (shouldCancelLongPress({ x: longPressRef.current.startX, y: longPressRef.current.startY }, { x: event.clientX, y: event.clientY })) {
        clearLongPress();
      }
    }
    if(quickBlankClick.current){updateQuickSlice(event);return;}
    const activeRelationDrag = typeof relationDragRef !== 'undefined' ? relationDragRef.current : relationDrag;
    if (activeRelationDrag) {
      if (typeof relationFramesRef !== 'undefined' && relationFramesRef.current) {
        relationFramesRef.current.enqueue({ clientX: event.clientX, clientY: event.clientY, altKey: event.altKey });
      } else {
        const target = document.elementsFromPoint(event.clientX, event.clientY).find((element) => element instanceof HTMLElement && element.dataset?.nodeId)?.dataset.nodeId || null;
        const next = updateRelationDragState(activeRelationDrag, event, target, nodes, event.altKey);
        if (typeof relationDragRef !== 'undefined') relationDragRef.current = next;
        setRelationDrag(next);
      }
    } else if (resizing) {
      if (resizing.isGroup && typeof resizeGroupRect === 'function') {
        const dx = (event.clientX - resizing.startX) / viewportRef.current.zoom;
        const dy = (event.clientY - resizing.startY) / viewportRef.current.zoom;
        const next = resizeGroupRect(resizing, resizing.axis, dx, dy);
        if (typeof resizeFramesRef !== 'undefined' && resizeFramesRef.current) {
          resizeFramesRef.current.enqueue({ id: resizing.id, x: next.x, y: next.y, width: next.manualWidth, height: next.manualHeight, clearAutoFit: true });
        } else {
          setNodes((items) => items.map((node) => {
            if (node.id !== resizing.id) return node;
            const updated = { ...node, ...next };
            delete updated.autoFit;
            return updated;
          }));
        }
      } else {
        const width = Math.max(resizing.compact?48:210, Math.min(720, resizing.width + (resizing.axis==='y'?0:event.clientX - resizing.startX) / viewportRef.current.zoom));
        const height = Math.max(resizing.compact?44:110, Math.min(720, resizing.height + (resizing.axis==='x'?0:event.clientY - resizing.startY) / viewportRef.current.zoom));
        if (typeof resizeFramesRef !== 'undefined' && resizeFramesRef.current) {
          resizeFramesRef.current.enqueue({ id: resizing.id, width, height });
        } else {
          setNodes((items) => items.map((node) => node.id === resizing.id ? { ...node, manualWidth: Math.round(width), manualHeight: Math.round(height) } : node));
          window.requestAnimationFrame(syncConnectionGeometry);
        }
      }
    } else if ((typeof marqueeRef !== 'undefined' && marqueeRef.current) || marquee) {
      const rect = (typeof marqueeRectRef !== 'undefined' && marqueeRectRef.current) || canvasRef.current.getBoundingClientRect();
      marqueeLiveRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (!marqueeFrameRef.current) marqueeFrameRef.current = window.requestAnimationFrame(runMarqueeFrame);
    } else if (dragging) {
      if(!crossedDragThreshold(dragging,event))return;
      if (typeof clearLongPress === 'function') clearLongPress();
      if (typeof dragStartedRef !== 'undefined') dragStartedRef.current = true;
      if(!dragging.started)setDragging({...dragging,started:true});
      const dx = (event.clientX - dragging.startX) / viewportRef.current.zoom;
      const dy = (event.clientY - dragging.startY) / viewportRef.current.zoom;
      if (typeof dragFramesRef !== 'undefined' && dragFramesRef.current) {
        dragFramesRef.current.enqueue({ positions: dragging.positions, dx, dy, autoFitOwners: dragging.autoFitOwners });
      } else {
        setNodes((items) => {
          const moved = items.map((node) => {
            const origin = dragging.positions.get(node.id);
            return origin ? { ...node, x: origin.x + dx, y: origin.y + dy } : node;
          });
          return dragging.autoFitOwners?.length && typeof applyAutoFitToNodes === 'function'
            ? applyAutoFitToNodes(moved, nodeSizesRef.current, dragging.autoFitOwners)
            : moved;
        });
      }
    } else if (panInputRef.current) {
      const pan=panInputRef.current;
      if (pan.pointerId != null && event.pointerId != null && event.pointerId !== pan.pointerId) return;
      const threshold = pan.isTouch ? 6 : 4;
      pan.moved ||= Math.hypot(event.clientX-pan.startX,event.clientY-pan.startY)>threshold;
      if (pan.moved && typeof clearLongPress === 'function') clearLongPress();
      if (pan.isTouch && typeof updatePanVelocity === 'function') {
        updatePanVelocity(pan, event.clientX, event.clientY, typeof performance !== 'undefined' ? performance.now() : Date.now());
      }
      const nextViewport={...viewportRef.current,x:pan.x+event.clientX-pan.startX,y:pan.y+event.clientY-pan.startY};
      targetViewportRef.current=nextViewport;
      panFramesRef.current.enqueue(nextViewport);
    }
  }

  function endPointer(event) {
    if (typeof clearLongPress === 'function') clearLongPress();
    if (typeof dragStartedRef !== 'undefined') dragStartedRef.current = false;
    if (typeof dragFramesRef !== 'undefined') { if (event.type === 'pointerup') dragFramesRef.current?.flush(); else dragFramesRef.current?.clear(); }
    if (event.type === 'pointerup' && typeof dragging !== 'undefined' && dragging?.started && typeof refitAutoFitGroupsForDrop === 'function' && typeof nodeSizesRef !== 'undefined') {
      const movedIds = dragging.ids;
      setNodes((items) => refitAutoFitGroupsForDrop(items, nodeSizesRef.current, movedIds));
    }
    if (typeof resizeFramesRef !== 'undefined') { if (event.type === 'pointerup') resizeFramesRef.current?.flush(); else resizeFramesRef.current?.clear(); }
    if (typeof relationFramesRef !== 'undefined') relationFramesRef.current?.clear();
    if (typeof relationRectRef !== 'undefined') relationRectRef.current = null;
    const cachedMarqueeRect = typeof marqueeRectRef !== 'undefined' ? marqueeRectRef.current : null;
    if (typeof marqueeRectRef !== 'undefined') marqueeRectRef.current = null;
    if (typeof marqueeFrameRef !== 'undefined' && marqueeFrameRef.current) { window.cancelAnimationFrame?.(marqueeFrameRef.current); marqueeFrameRef.current = 0; }
    endHistory();
    let finalRelationDrag = relationDragRef.current;
    if (quickBlankClick.current) {
      updateQuickSlice(event);
      const press=quickBlankClick.current;quickBlankClick.current=null;clearQuickSlicePreview();
      if(event.type==='pointerup'&&press.moved)finishQuickSlice(press);
      if(event.type==='pointerup'&&!press.moved)openQuickMenu(event);
      suppressContextMenuUntilRef.current=Date.now()+300;
    }
    if (finalRelationDrag) {
      relationDragRef.current=null;setRelationDrag(null);
      if(event.type==='pointerup'&&Number.isFinite(event.clientX)&&Number.isFinite(event.clientY)&&typeof document!=='undefined'){
        const target=document.elementsFromPoint(event.clientX,event.clientY).find((element)=>element instanceof HTMLElement&&element.dataset?.nodeId)?.dataset.nodeId||null;
        finalRelationDrag=updateRelationDragState(finalRelationDrag,event,target,nodes,event.altKey);
      }
      if(finalRelationDrag.quick){
        suppressContextMenuUntilRef.current=Date.now()+300;
        if(event.type==='pointerup') {
          if(!finalRelationDrag.moved)openQuickMenu(event,finalRelationDrag.sourceId);
          else if(finalRelationDrag.targetId && finalRelationDrag.reference)commitRelation(finalRelationDrag.sourceId,finalRelationDrag.targetId,'reference');
          else if(finalRelationDrag.targetId) {
            if(finalRelationDrag.intent==='connected'){notify(say('这两个想法已连接。','These ideas are already connected.'));return;}
            const next = attachThoughtChild(nodes, finalRelationDrag.sourceId, finalRelationDrag.targetId, !!finalRelationDrag.extra);
            if (next === nodes) setStorageWarning(tr('不能把节点继承到自己的后代。',"Cannot inherit from a descendant"));
            else { if(!finalRelationDrag.extra && nodes.find(n=>n.id===finalRelationDrag.targetId)?.parentId && nodes.find(n=>n.id===finalRelationDrag.targetId)?.parentId!==finalRelationDrag.sourceId)notify(say('分支已移动到新的父节点，可按 Ctrl+Z 撤销。','Branch moved to a new parent. Press Ctrl+Z to undo.'));setNodes(next); pulseThought(worldRef.current,finalRelationDrag.targetId); setCollapsedIds(current=>new Set([...current].filter(id=>id!==finalRelationDrag.sourceId))); }
          }
          else if(!document.elementsFromPoint(event.clientX,event.clientY).some(el=>el.closest?.('.node,.composer,.inspector,.ix,.quick-thought-editor')))createQuickIdea(clientWorld(event),[finalRelationDrag.sourceId]);
        }
      } else if(finalRelationDrag.targetId)setRelationMenu({sourceId:finalRelationDrag.sourceId,targetId:finalRelationDrag.targetId,x:finalRelationDrag.x,y:finalRelationDrag.y});
    }
    if (panInputRef.current) {
      const pan=panInputRef.current;
      if (pan.pointerId != null && event.pointerId != null && event.pointerId !== pan.pointerId) return;
      if(event.type==='pointerup'){
        const threshold = pan.isTouch ? 6 : 4;
        pan.moved ||= Math.hypot(event.clientX-pan.startX,event.clientY-pan.startY)>threshold;
        panFramesRef.current.enqueue({...viewportRef.current,x:pan.x+event.clientX-pan.startX,y:pan.y+event.clientY-pan.startY});
      }
      panFramesRef.current.flush();panInputRef.current=null;
      cameraGestureRef.current=false;
      if (typeof canvasRef !== 'undefined') canvasRef.current?.classList?.remove?.('panning');
      targetViewportRef.current = viewportRef.current;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const shouldGlide = event.type === 'pointerup' && pan.moved && pan.isTouch && typeof startPanInertia === 'function' && (now - (pan.lastT || 0) < 85) && Math.hypot(pan.vx || 0, pan.vy || 0) > 0.16;
      if (shouldGlide) {
        startPanInertia({ vx: pan.vx, vy: pan.vy });
      } else {
        commitViewport(viewportRef.current, true);
      }
      if (!pan.moved) {
        if (pan.tapNodeId && typeof selectNode === 'function') {
          selectNode(pan.tapNodeId);
          if (typeof closeBranch === 'function') closeBranch();
        } else {
          clearSelection();
          closeRootComposer();
        }
      }
    }
    const activeMarquee = (typeof marqueeRef !== 'undefined' && marqueeRef.current) || marquee;
    if (activeMarquee) {
      if (typeof marqueeRef !== 'undefined') marqueeRef.current = null;
      const selectionRect = cachedMarqueeRect || canvasRef.current.getBoundingClientRect();
      const finalMarquee = { ...activeMarquee, x: event.clientX - selectionRect.left, y: event.clientY - selectionRect.top };
      const dragDist = Math.hypot(finalMarquee.x - finalMarquee.startX, finalMarquee.y - finalMarquee.startY);
      suppressContextMenuUntilRef.current = Date.now() + 260;
      const syncPreview = (finalSet) => {
        if (typeof marqueePreviewRef !== 'undefined' && marqueePreviewRef.current && typeof applyMarqueeDomSelection !== 'undefined') {
          applyMarqueeDomSelection(marqueePreviewRef.current, finalSet, typeof multiCountElRef !== 'undefined' ? multiCountElRef.current : null);
          marqueePreviewRef.current = null;
        }
      };
      if (!quickThought && event.type === 'pointerup' && dragDist < 6) {
        syncPreview(selectedIds);
        setContextMenuClosing(false);
        setContextMenu({
          kind: 'canvas',
          x: event.clientX,
          y: event.clientY,
          point: clientWorld(event),
          openedAt: Date.now(),
        });
      } else if (quickThought) {
        const hits = event.type === 'pointerup' ? [...combineSelection(finalMarquee.base, completeThoughtMarquee(visibleNodes, nodeSizes, viewportRef.current, finalMarquee), finalMarquee.mode)] : [...(finalMarquee.base || [])];
        const finalSet = new Set(hits);
        syncPreview(finalSet);
        if (!hits.length) clearSelection();
        else { setSelectedIds(finalSet); setSelectedId(hits.at(-1)); setInspectorOpen(false); }
      } else {
        const left = Math.min(finalMarquee.startX, finalMarquee.x), right = Math.max(finalMarquee.startX, finalMarquee.x);
        const top = Math.min(finalMarquee.startY, finalMarquee.y), bottom = Math.max(finalMarquee.startY, finalMarquee.y);
        const nodeHits = visibleNodes.filter((node) => {
          const box = typeof visualGroupRect === 'function'
            ? visualGroupRect(node, nodeSizes)
            : { x: node.x, y: node.y, width: (nodeSizes.get(node.id)?.width || node.manualWidth || 224), height: (nodeSizes.get(node.id)?.height || node.manualHeight || 110) };
          const nodeLeft = viewportRef.current.x + box.x * viewportRef.current.zoom, nodeTop = viewportRef.current.y + box.y * viewportRef.current.zoom;
          const rect = { left: nodeLeft, top: nodeTop, right: nodeLeft + box.width * viewportRef.current.zoom, bottom: nodeTop + box.height * viewportRef.current.zoom };
          if (typeof marqueeHitsScreenRect === 'function') return marqueeHitsScreenRect(node, rect, finalMarquee, viewportRef.current.zoom);
          return rect.right >= left && rect.left <= right && rect.bottom >= top && rect.top <= bottom;
        });
        const hits = event.type === 'pointercancel' ? new Set(activeMarquee.base || []) : combineSelection(activeMarquee.base, nodeHits.map((n) => n.id), activeMarquee.mode);
        syncPreview(hits);
        setSelectedIds(hits);
        setSelectedId([...hits].at(-1) || null);
        if (hits.size) { setSelectedConnections([]); setLineSelectionMenu(null); setInspectorOpen(inspectorPinnedRef.current); setInspectorClosing(false); }
        if ((!activeMarquee.mode || activeMarquee.mode === 'replace') && !nodeHits.length && connectionsRef.current && canvasRef.current) {
          const picked = [...connectionsRef.current.querySelectorAll('.connection[data-connection-key]')].flatMap((path) => {
            const box = path.getBoundingClientRect();
            const intersects = box.right >= selectionRect.left + left && box.left <= selectionRect.left + right && box.bottom >= selectionRect.top + top && box.top <= selectionRect.top + bottom;
            if (!intersects) return [];
            const kind = path.dataset.connectionKind;
            return [{ key: path.dataset.connectionKey, kind, sourceId: path.dataset.sourceId, targetId: path.dataset.targetId, childId: path.dataset.childId, parentId: path.dataset.parentId, type: path.dataset.connectionType }];
          });
          setSelectedConnections(picked);
          if (picked.length) setLineSelectionMenu({ open: true });
        }
      }
    }
    setDragging(null);
    setPanning(null);
    setMarquee(null);
    resizingRef.current = null;
    setResizing(null);
  }

  function zoomCanvas(event) {
    event.preventDefault();
    if(quickBlankClick.current)return;
    const rect=wheelRectRef.current||(wheelRectRef.current=canvasRef.current.getBoundingClientRect());
    const pointerX = event.clientX - rect.left;
    const pointerY = event.clientY - rect.top;
    const base = targetViewportRef.current;
    const factor = Math.exp(-event.deltaY * 0.0012);
    const nextZoom = Math.min(2.4, Math.max(0.02, base.zoom * factor));
    const worldX = (pointerX - base.x) / base.zoom;
    const worldY = (pointerY - base.y) / base.zoom;
    targetViewportRef.current = { x: pointerX - worldX * nextZoom, y: pointerY - worldY * nextZoom, zoom: nextZoom };
    if (!zoomFrameRef.current) zoomFrameRef.current = requestAnimationFrame(animateViewport);
  }

  function fitView() {
    if (!visibleNodes.length || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const minX = Math.min(...visibleNodes.map((node) => node.x));
    const minY = Math.min(...visibleNodes.map((node) => node.y));
    const maxX = Math.max(...visibleNodes.map((node) => node.x + (nodeSizes.get(node.id)?.width || node.manualWidth || 224)));
    const maxY = Math.max(...visibleNodes.map((node) => node.y + (nodeSizes.get(node.id)?.height || node.manualHeight || 110)));
    const graphWidth = Math.max(224, maxX - minX);
    const graphHeight = Math.max(110, maxY - minY);
    // On a phone the navigation is a bar along the bottom, not a rail on the left.
    const compact = rect.width <= 700;
    const leftPadding = compact ? 20 : 86;
    const threadPanel = !compact && threadLeafIdRef.current ? document.querySelector('.app-shell .tv') : null;
    const rightPadding = compact ? 20 : threadPanel ? threadPanel.offsetWidth + 40 : selected && inspectorOpen && !quickThought ? 330 : 86;
    const topPadding = compact ? 72 : 92;
    const bottomPadding = compact ? 96 : 70;
    const availableWidth = Math.max(240, rect.width - leftPadding - rightPadding);
    const availableHeight = Math.max(180, rect.height - topPadding - bottomPadding);
    const zoom = Math.min(1, Math.max(0.02, Math.min(availableWidth / graphWidth, availableHeight / graphHeight)));
    const contentWidth = graphWidth * zoom;
    const contentHeight = graphHeight * zoom;
    targetViewportRef.current = {
      x: leftPadding + (availableWidth - contentWidth) / 2 - minX * zoom,
      y: topPadding + (availableHeight - contentHeight) / 2 - minY * zoom,
      zoom,
    };
    if (!zoomFrameRef.current) zoomFrameRef.current = requestAnimationFrame(animateViewport);
  }

  function autoLayout() {
    // A tidy tree: each card next to its own children, parents centred on them, trees stacked.
    // Group frames stay wrapped snugly around the cards they contained before arranging.
    const sizeFor = (node) => {
      const measured = nodeSizes.get(node.id);
      return { width: measured?.width || node.manualWidth || 224, height: measured?.height || node.manualHeight || 110 };
    };
    const groupMembers = captureGroupMembers(visibleNodes, nodeSizes);
    const regularNodes = visibleNodes.filter((node) => !isGroupNode(node));
    const visibleIds = new Set(regularNodes.map((node) => node.id));
    const positions = tidyLayout(regularNodes.map((node) => ({ ...node, parentId: visibleIds.has(node.parentId) ? node.parentId : null })), sizeFor);
    const groupUpdates = refitGroupsAfterLayout(visibleNodes, positions, sizeFor, groupMembers);
    setNodes((items) => items.map((node) => {
      if (positions.has(node.id)) return { ...node, ...positions.get(node.id) };
      if (groupUpdates.has(node.id)) return { ...node, ...groupUpdates.get(node.id) };
      return node;
    }));
    if (canvasRef.current && (positions.size || groupUpdates.size)) {
      const laidOut = visibleNodes.map((node) => (
        positions.has(node.id) ? { ...node, ...positions.get(node.id) }
          : groupUpdates.has(node.id) ? { ...node, ...groupUpdates.get(node.id) }
          : node
      ));
      const minX = Math.min(...laidOut.map((node) => node.x)), minY = Math.min(...laidOut.map((node) => node.y));
      const maxX = Math.max(...laidOut.map((node) => node.x + (groupUpdates.get(node.id)?.manualWidth || sizeFor(node).width)));
      const maxY = Math.max(...laidOut.map((node) => node.y + (groupUpdates.get(node.id)?.manualHeight || sizeFor(node).height)));
      const rect = canvasRef.current.getBoundingClientRect();
      const compact = rect.width <= 700;
      if (compact) {
        const next = computeMobileFocusViewport(laidOut, new Map(laidOut.map((node) => [node.id, { width: groupUpdates.get(node.id)?.manualWidth || sizeFor(node).width, height: groupUpdates.get(node.id)?.manualHeight || sizeFor(node).height }])), rect, { preferredId: selectedId, topInset: 64, bottomInset: 138 });
        if (next) targetViewportRef.current = next;
      } else {
        const zoom = Math.min(1.08, Math.max(.02, Math.min((rect.width - (selected && inspectorOpen && !quickThought ? 416 : 172)) / Math.max(1, maxX - minX), (rect.height - 160) / Math.max(1, maxY - minY))));
        targetViewportRef.current = { x: 76 + (rect.width - 370 - (maxX - minX) * zoom) / 2 - minX * zoom, y: 90 + (rect.height - 130 - (maxY - minY) * zoom) / 2 - minY * zoom, zoom };
      }
      if (!zoomFrameRef.current) zoomFrameRef.current = requestAnimationFrame(animateViewport);
    }
  }

  function navigateMiniMap(event) {
    if (!canvasRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const worldX = miniBounds.minX + ((event.clientX - rect.left) / rect.width) * miniBounds.width;
    const worldY = miniBounds.minY + ((event.clientY - rect.top) / rect.height) * miniBounds.height;
    const canvasRect = canvasRef.current.getBoundingClientRect();
    const zoom = targetViewportRef.current.zoom;
    targetViewportRef.current = { x: canvasRect.width / 2 - worldX * zoom, y: canvasRect.height / 2 - worldY * zoom, zoom };
    if (!zoomFrameRef.current) zoomFrameRef.current = requestAnimationFrame(animateViewport);
  }

  async function cloudSnapshot(id=activeCanvasId,commit=true) {
    if(id===activeCanvasIdRef.current){if(commit)await persistCurrentCanvas();return {nodes:currentNodes(),selectedId,collapsedIds:[...collapsedIds],viewport:{...targetViewportRef.current}};}
    return canvasDraftsRef.current.get(id)||await readCanvasState(id)||loadState(id);
  }
  function attachCloudCanvas(id,cloud,expectedId){
    if(expectedId&&canvasesRef.current.find(c=>c.id===id)?.cloud?.id!==expectedId)return;
    const next=canvasesRef.current.map(c=>c.id===id?{...c,cloud,temporary:false,savedAt:c.savedAt||new Date().toISOString()}:c);
    localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(next,activeCanvasIdRef.current,autosavePolicyRef.current,discardedCanvasIdsRef.current)));
    canvasesRef.current=next;setCanvases(next);enableCanvasAutosave(id);
    if(!PUBLIC_WEB&&id===activeCanvasIdRef.current)void saveCanvasRef.current?.(true);
  }
  function detachCloudCanvas(docId,owner){
    if(!docId||!owner)return;
    const matches=canvasesRef.current.filter(c=>c.cloud?.owner===owner&&c.cloud?.id===docId);
    if(!matches.length)return;
    const activeDetached=matches.some(c=>c.id===activeCanvasIdRef.current);
    const next=canvasesRef.current.map(c=>{
      if(c.cloud?.owner===owner&&c.cloud?.id===docId){const{cloud:_removed,...rest}=c;return rest;}
      return c;
    });
    localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(next,activeCanvasIdRef.current,autosavePolicyRef.current,discardedCanvasIdsRef.current)));
    canvasesRef.current=next;setCanvases(next);
    if(!PUBLIC_WEB&&activeDetached)void saveCanvasRef.current?.(true);
  }
  async function collectCloudBatchTargets(){
    const owner=cloudState.user?.id;
    if(!owner)return [];
    await persistCurrentCanvas().catch(()=>{});
    let freshArchives=savedCanvases;
    if(!PUBLIC_WEB){
      try{
        const response=await fetch(`${LOCAL_PROXY_URL}/canvases`);
        const result=await response.json();
        if(response.ok&&Array.isArray(result.canvases)){freshArchives=result.canvases;setSavedCanvases(result.canvases);}
      }catch{}
    }
    const candidates=collectLocalCanvasesToUpload({canvases:canvasesRef.current,savedCanvases:freshArchives,workspaceCards:workspaceMetaRef.current.cards,activeCanvasId:activeCanvasIdRef.current,activeNodeCount:currentNodes().length,userId:owner,publicWeb:PUBLIC_WEB});
    return candidates.map(item=>{
      if(item.source==='browser'){
        let cachedState=null;
        return {
          id:item.id,name:item.name,
          readState:async()=>{
            const state=await cloudSnapshot(item.id,false);
            cachedState=state;
            const live=canvasesRef.current.find(c=>c.id===item.id);
            return {name:live?.name||item.name,state};
          },
          onLinked:async(cloudMeta)=>{
            attachCloudCanvas(item.id,cloudMeta);
            if(!PUBLIC_WEB&&item.id!==activeCanvasIdRef.current&&cachedState){
              const live=canvasesRef.current.find(c=>c.id===item.id)||{id:item.id,name:item.name};
              await fetch(`${LOCAL_PROXY_URL}/canvases/save`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({format:'branchspace-wdf',version:1,canvas:{...live,cloud:cloudMeta,temporary:false},nodes:cachedState.nodes||[],selectedId:cachedState.selectedId||null,collapsedIds:cachedState.collapsedIds||[],viewport:cachedState.viewport||{x:20,y:20,zoom:.9}})}).catch(()=>{});
            }
          },
        };
      }
      let rawFile=null;
      return {
        id:item.id,name:item.name,
        readState:async()=>{
          const response=await fetch(`${LOCAL_PROXY_URL}/canvases/open?id=${encodeURIComponent(item.id)}`);
          const data=await response.json();
          if(!response.ok)throw new Error(data.error||say('无法读取本地存档','Could not read local archive'));
          if(data?.canvas?.cloud)return {name:data.canvas.name||item.name,state:{nodes:[]}};
          rawFile=data;
          const payload=normalizeWdf(data);
          return {name:payload.canvas?.name||item.name,state:{nodes:payload.nodes||[],selectedId:payload.selectedId||null,collapsedIds:payload.collapsedIds||[],viewport:payload.viewport||{x:20,y:20,zoom:.9}}};
        },
        onLinked:async(cloudMeta)=>{
          if(!rawFile)return;
          const payload={...rawFile,format:'branchspace-wdf',version:1,canvas:{...(rawFile.canvas||{}),id:item.id,name:rawFile.canvas?.name||item.name,cloud:cloudMeta,temporary:false},...(rawFile.agentRevision!=null?{agentRev:rawFile.agentRevision}:{})};
          await fetch(`${LOCAL_PROXY_URL}/canvases/save`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}).catch(()=>{});
        },
      };
    });
  }
  async function openCloudCanvas(document,owner){
    if(document.deleted)throw Error(say('请先从历史版本恢复此画布','Restore this canvas from version history first'));
    const state=normalizeWdf({...document.state,format:'branchspace-wdf'});
    await persistCurrentCanvas();
    const existing=canvasesRef.current.find(c=>c.cloud?.owner===owner&&c.cloud?.id===document.id);
    const id=existing?existing.id:`cloud-${owner}-${document.id}`,now=new Date().toISOString();
    const canvasRect=canvasRef.current?.getBoundingClientRect?.()||null;
    const framedViewport=computeCrossScreenViewport(state.nodes,new Map(),state.viewport,canvasRect,{preferredId:state.selectedId||state.nodes[0]?.id||null,topInset:64,bottomInset:96});
    const displayState=framedViewport?{...state,viewport:framedViewport}:state;
    await writeCanvasState(id,displayState);canvasDraftsRef.current.set(id,displayState);discardedCanvasIdsRef.current.delete(id);
    const canvas={...(existing||{}),id,name:document.name,createdAt:existing?.createdAt||now,updatedAt:document.updated,temporary:false,savedAt:now,cloud:{owner,id:document.id,revision:document.revision}};
    const next=[...canvasesRef.current.filter(c=>c.id!==id),canvas];
    localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(next,id,autosavePolicyRef.current,discardedCanvasIdsRef.current)));
    canvasesRef.current=next;setCanvases(next);enableCanvasAutosave(id);
    if(id===activeCanvasIdRef.current){replaceNodes(displayState.nodes,id);setSelectedId(displayState.selectedId||null);setSelectedIds(new Set(displayState.selectedId?[displayState.selectedId]:[]));setCollapsedIds(new Set(displayState.collapsedIds||[]));stopZoomAnimation();targetViewportRef.current=displayState.viewport;commitViewport(displayState.viewport);setQuickEditor(null);setEditingNode(null);setCanvasMenuOpen(false);}
    else await switchCanvas(id);
    if(framedViewport){
      const settlePreferred=displayState.selectedId||null;
      window.setTimeout(()=>{
        if(activeCanvasIdRef.current!==id)return;
        if(window.matchMedia?.('(max-width: 700px)').matches)focusPhoneRef.current?.(settlePreferred);
        else fitViewRef.current?.();
      },180);
    }
    return {state,localId:id};
  }
  async function openPickerCanvas(id,item){
    if(item?.fromCloud||item?.cloudSync?.hasUpdate){
      const doc=item.cloudDoc||(item.cloud?.id?{id:item.cloud.id,name:item.name,revision:item.cloudSync?.revision||item.cloud.revision}:null);
      if(doc&&cloudActionsRef.current?.openDocument){
        await cloudActionsRef.current.openDocument(doc);
        return true;
      }
    }
    if(canvasesRef.current.some(canvas=>canvas.id===id))return switchCanvas(id);
    return openSavedCanvas(id);
  }
  async function logoutCloud(owner){
    await persistCurrentCanvas();
    const ids=canvasesRef.current.filter(c=>c.cloud?.owner===owner).map(c=>c.id),removed=new Set(ids);
    const next=canvasesRef.current.filter(c=>!removed.has(c.id));
    const meta={...workspaceMetaRef.current,openTabs:workspaceMetaRef.current.openTabs.filter(id=>!removed.has(id)),cards:Object.fromEntries(Object.entries(workspaceMetaRef.current.cards).filter(([id])=>!removed.has(id)))};
    localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(next,null,autosavePolicyRef.current,discardedCanvasIdsRef.current)));writeLibrary(localStorage,meta);
    canvasesRef.current=next;setCanvases(next);workspaceMetaRef.current=meta;setWorkspaceMeta(meta);
    for(const id of ids){discardedCanvasIdsRef.current.add(id);canvasDraftsRef.current.delete(id);await deleteCanvasState(id);}
    if(removed.has(activeCanvasIdRef.current)){activeCanvasIdRef.current=null;setActiveCanvasId(null);replaceNodes([],null);setQuickEditor(null);setEditingNode(null);setSelectedId(null);setSelectedIds(new Set());setCanvasManagementOpen(true);setCanvasMenuOpen(true);}
  }

  async function persistCurrentCanvas() {
    if(!activeCanvasIdRef.current||discardedCanvasIdsRef.current.has(activeCanvasIdRef.current))return;
    if(editingNode && saveNodeEdit()===false)throw new Error(say("请先完成或取消当前编辑。","Finish or cancel the current edit first."));
    if(foldTimerRef.current)clearTimeout(foldTimerRef.current);
    if(closeTimerRef.current)clearTimeout(closeTimerRef.current);
    if(inspectorTimerRef.current)clearTimeout(inspectorTimerRef.current);
    if(quickEditor){saveQuickIdea();}
    endHistory();
    const id=activeCanvasIdRef.current, snapshot=currentNodes();
    await canvasWriteQueueRef.current.get(id);
    const state={nodes:snapshot,selectedId,collapsedIds:[...collapsedIds],viewport:{...targetViewportRef.current}};
    canvasDraftsRef.current.set(id,state);
    if(autosavePolicyRef.current[id]===true)await writeCanvasState(id,state);
  }

  async function switchCanvas(id) {
    if(workspaceBusyRef.current)return false;
    if (typeof blurTopbarFocus === 'function') blurTopbarFocus();
    if(window.innerWidth<700)changeWorkspace(meta=>({...meta,sidebar:false}));
    if (id === activeCanvasId) { if(!changeWorkspace(meta=>openLibraryTab(meta,id)))return false;setCanvasMenuOpen(false); return true; }
    const token=++transitionRequestRef.current;
    try { await persistCurrentCanvas(); } catch(error){setStorageWarning(error.message);return false;}
    await canvasWriteQueueRef.current.get(id);
    const state = canvasDraftsRef.current.get(id)||await readCanvasState(id).catch(() => null) || loadState(id);
    if(token!==transitionRequestRef.current)return;
    setCanvasTransition('leaving');
    if (previewLayoutTimerRef.current) clearTimeout(previewLayoutTimerRef.current);
    if (previewContentTimerRef.current) clearTimeout(previewContentTimerRef.current);
    if (connectionFrameRef.current) cancelAnimationFrame(connectionFrameRef.current);
    // Preview is canvas-local. Reset its semantic target before mounting the
    // next canvas so a pending transition from the previous one cannot force
    // this canvas through an unintended half-preview layout.
    const nextViewport = state.viewport || { x: 20, y: 20, zoom: .82 };
    semanticPreviewRef.current = previewEnabled ? semanticPreview(nextViewport.zoom) : 0;
    setPreviewLayoutActive(Boolean(semanticPreviewRef.current));
    setPreviewContentPhase(semanticPreviewRef.current ? 'hidden' : 'full');
    setPreviewFullSizes(new Map());
    nodeSizesRef.current = new Map();
    setNodeSizes(new Map());
    activeCanvasIdRef.current = id;
    setActiveCanvasId(id);
    replaceNodes(state.nodes,id);
    setCollapsedIds(new Set(state.collapsedIds || []));
    const nextSelected = state.selectedId || state.nodes[0]?.id || null;
    setSelectedId(nextSelected);
    setSelectedIds(new Set(nextSelected ? [nextSelected] : []));
    stopZoomAnimation(); targetViewportRef.current = nextViewport; commitViewport(nextViewport);
    setCanvasTransition('entering');
    if (canvasTransitionTimerRef.current) clearTimeout(canvasTransitionTimerRef.current);
    canvasTransitionTimerRef.current = window.setTimeout(() => { setCanvasTransition(''); canvasTransitionTimerRef.current = null; }, 260);
    setCanvasMenuOpen(false);
    setRootComposerOpen(false);return true;
  }

  async function createCanvas(explicitGroupId) {
    if(workspaceBusyRef.current)return;workspaceBusyRef.current=true;setWorkspaceBusy(true);
    try {
    const id = `canvas-${crypto.randomUUID()}`;
    const usedNumbers = new Set(canvases.map((canvas) => Number(canvas.name.match(/新画布\s+(\d+)/)?.[1])).filter(Number.isFinite));
    let nextNumber = 1;
    while (usedNumbers.has(nextNumber)) nextNumber += 1;
    const name = tr(`新画布 ${nextNumber}`,`New canvas ${nextNumber}`);
    const token=++transitionRequestRef.current;
    try { await persistCurrentCanvas();canvasDraftsRef.current.set(id,{nodes:[],selectedId:null,collapsedIds:[],viewport:{x:20,y:20,zoom:.9}}); }catch(error){setStorageWarning(error.message);return;}
    if(token!==transitionRequestRef.current)return;
    setCanvasTransition('leaving');
    const now = new Date().toISOString();
    const groupId=typeof explicitGroupId==='string'?explicitGroupId:(canvasMenuOpen&&canvasFilter.startsWith('group:')?canvasFilter.slice(6):'');
    if(!changeWorkspace(meta=>({...openLibraryTab(meta,id),cards:{...meta.cards,[id]:{groupId,lastOpenedAt:now}}})))return;
    setCanvases((items) => [...items, { id, name, createdAt: now, updatedAt: now, temporary:true }]);
    if (previewLayoutTimerRef.current) clearTimeout(previewLayoutTimerRef.current);
    if (previewContentTimerRef.current) clearTimeout(previewContentTimerRef.current);
    if (connectionFrameRef.current) cancelAnimationFrame(connectionFrameRef.current);
    semanticPreviewRef.current = 0; setPreviewLayoutActive(false); setPreviewContentPhase('full'); setPreviewFullSizes(new Map()); nodeSizesRef.current = new Map(); setNodeSizes(new Map());
    activeCanvasIdRef.current = id; setActiveCanvasId(id); replaceNodes([],id); setSelectedId(null); setSelectedIds(new Set()); setCollapsedIds(new Set());
    setRootPosition({ x: 220, y: 220 }); setRootComposerOpen(false); setDraft(''); setAttachments([]);
    const nextViewport = { x: 20, y: 20, zoom: .9 }; stopZoomAnimation(); targetViewportRef.current = nextViewport; commitViewport(nextViewport);
    setCanvasTransition('entering');
    if (canvasTransitionTimerRef.current) clearTimeout(canvasTransitionTimerRef.current);
    canvasTransitionTimerRef.current = window.setTimeout(() => { setCanvasTransition(''); canvasTransitionTimerRef.current = null; }, 260);
    setCanvasMenuOpen(false);
    } finally {workspaceBusyRef.current=false;setWorkspaceBusy(false);}
  }

  function changeWorkspace(update) {
    try {
      const next=update(workspaceMetaRef.current);writeLibrary(localStorage,next);workspaceMetaRef.current=next;setWorkspaceMeta(next);return true;
    }catch(error){setStorageWarning(say('画布管理信息保存失败：','Could not save canvas organization: ')+error.message);return false;}
  }
  function renameCanvas(id,name) {
    const nextName=name.replace(/[\r\n]/g,'').slice(0,80);
    const next=canvases.map(c=>c.id===id?{...c,name:nextName,updatedAt:new Date().toISOString()}:c);
    try {localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(next,activeCanvasId,autosavePolicyRef.current,discardedCanvasIdsRef.current)));setCanvases(next);setStorageWarning('');return true;}
    catch(error){setStorageWarning(say('重命名保存失败：','Could not save name: ')+error.message);return false;}
  }
  function setCanvasGroup(ids,groupId) {
    return changeWorkspace(meta=>({...meta,cards:{...meta.cards,...Object.fromEntries(ids.map(id=>[id,{...meta.cards[id],groupId}]))}}));
  }
  function createCanvasGroup(name,parentId='',color='') {
    const clean=String(name||'').trim().slice(0,60);
    if(!clean)return false;
    const parent=parentId&&workspaceMetaRef.current.groups.some(g=>g.id===parentId)?parentId:'';
    const existing=workspaceMetaRef.current.groups.find(g=>g.name===clean&&folderParentId(g)===parent);
    if(existing){setCanvasMenuOpen(true);return existing.id;}
    const id='group-'+crypto.randomUUID();
    const folder={id,name:clean,...(parent?{parentId:parent}:{}),...(color&&color!=='default'?{color}:{})};
    if(changeWorkspace(meta=>({...meta,groups:[...meta.groups,folder]}))){setCanvasMenuOpen(true);return id;}
    return false;
  }
  function moveCanvasGroup(id,targetParentId='') {
    return changeWorkspace(meta=>moveFolderInMeta(meta,id,targetParentId));
  }
  function updateCanvasGroupColor(id,color='') {
    return changeWorkspace(meta=>({...meta,groups:meta.groups.map(g=>{
      if(g.id!==id)return g;
      const {color:_old,...rest}=g;
      return color&&color!=='default'?{...rest,color}:rest;
    })}));
  }
  function removeCanvasGroup(id) {
    return changeWorkspace(meta=>deleteFolderFromMeta(meta,id));
  }
  // Leaving the canvas list goes back to the canvas on screen; if that one was trashed, to another open
  // canvas, or a fresh one, never to an empty view.
  function closeCanvasHome() {
    if(activeCanvasId&&!workspaceMetaRef.current.cards[activeCanvasId]?.trashedAt){void switchCanvas(activeCanvasId);return;}
    const next=workspaceMetaRef.current.openTabs.filter(id=>canvases.some(c=>c.id===id)&&!workspaceMetaRef.current.cards[id]?.trashedAt).at(-1);
    if(next)void switchCanvas(next);else void createCanvas();
  }
  async function moveCanvasesToTrash(ids) {
    try{await persistCurrentCanvas();}catch(error){setStorageWarning(error.message);return false;}
    const now=new Date().toISOString();
    if(!changeWorkspace(meta=>({...meta,openTabs:meta.openTabs.filter(id=>!ids.includes(id)),cards:{...meta.cards,...Object.fromEntries(ids.map(id=>[id,{...meta.cards[id],trashedAt:now}]))}})))return false;
    setCanvasMenuOpen(true);return true;
  }
  function restoreBrowserCanvases(ids) {
    return changeWorkspace(meta=>({...meta,cards:{...meta.cards,...Object.fromEntries(ids.map(id=>[id,{...meta.cards[id],trashedAt:null}]))}}));
  }
  function downloadWorkspaceFile(data,name,type) {
    const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download=name;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const close = (event) => { if (!event.target.closest?.('.export-wrap')) setExportMenuOpen(false); };
    const key = (event) => { if (event.key === 'Escape') setExportMenuOpen(false); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key); };
  }, [exportMenuOpen]);
  async function saveExport(data, name, type) {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    if (window.showSaveFilePicker) {
      try {
        const ext = name.slice(name.lastIndexOf('.'));
        const handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: name, accept: { [type.split(';')[0]]: [ext] } }] });
        const writable = await handle.createWritable(); await writable.write(blob); await writable.close();
        notify(tr(`已导出 ${handle.name}`, `Exported ${handle.name}`));
        return;
      } catch (error) { if (error?.name === 'AbortError') return; }
    }
    downloadWorkspaceFile(blob, name, type);
    notify(tr(`已导出 ${name}，在浏览器的下载文件夹里`, `Exported ${name} to your browser's downloads folder`));
  }
  async function exportShareable(kind) {
    setExportMenuOpen(false);
    try {
      if (kind === 'wdf') { if (await exportCanvases([activeCanvasId])) notify(tr('已导出 WDF 画布文件，在浏览器的下载文件夹里', "Exported WDF canvas file to your browser's downloads folder")); return; }
      if (quickEditor) saveQuickIdea();
      const list = currentNodes();
      if (!list.length) { setStorageWarning(say('画布是空的，没有可导出的内容。','The canvas is empty; nothing to export.')); return; }
      const name = (activeCanvas?.name || 'wendaflow').replace(/[\\/:*?"<>|]/g, '_');
      const bg = getComputedStyle(document.querySelector('.canvas') || document.body).backgroundColor.match(/\d+/g) || [255, 255, 255];
      const theme = (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]) < 128 ? 'dark' : 'light';
      const { toSVG, toMarkdown, toHTML } = await import('./canvas/export.mjs');
      if (kind === 'md') await saveExport(toMarkdown(list, { title: name }), `${name}.md`, 'text/markdown;charset=utf-8');
      else if (kind === 'html') await saveExport(toHTML(list, { theme, title: name }), `${name}.html`, 'text/html;charset=utf-8');
      else if (kind === 'svg') await saveExport(toSVG(list, { theme, title: name }).svg, `${name}.svg`, 'image/svg+xml;charset=utf-8');
      else if (kind === 'png') {
        const { svg, width, height } = toSVG(list, { theme, title: name });
        const scale = Math.max(0.25, Math.min(2, 8000 / Math.max(width, height)));
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
        try {
          const img = new Image(); img.decoding = 'sync';
          await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('render')); img.src = url; });
          const canvas = document.createElement('canvas'); canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          if (!blob) throw new Error(say('图片太大，请改用 SVG。','Image too large; use SVG instead.'));
          await saveExport(blob, `${name}.png`, 'image/png');
        } finally { URL.revokeObjectURL(url); }
      }
    } catch (error) { setStorageWarning(say('导出失败：','Export failed: ') + error.message); }
  }
  async function exportCanvases(ids) {
    try {
      if(quickEditor)saveQuickIdea();
      // Export the active in-memory canvas even when IndexedDB is unavailable.
      const live={nodes:currentNodes(),selectedId,collapsedIds:[...collapsedIds],viewport:{...targetViewportRef.current}};
      const entries=[];
      for(const id of ids){const state=id===activeCanvasId?live:canvasDraftsRef.current.get(id)||await readCanvasState(id);if(!state)throw new Error(say('画布内容无法读取，请重试。','Canvas content could not be read. Try again.'));
        const canvas=canvases.find(c=>c.id===id);entries.push({name:(canvas?.name||'canvas').replace(/[\\/:*?"<>|]/g,'_')+'-'+id.slice(-8)+'.wdf',data:JSON.stringify({format:'branchspace-wdf',version:1,canvas,...state},null,2)});
      }
      if(entries.length===1)downloadWorkspaceFile(entries[0].data,entries[0].name,'application/x-branchspace-wdf');
      else downloadWorkspaceFile(storedZip(entries),'wendaflow-canvases.zip','application/zip');return true;
    }catch(error){setStorageWarning(say('导出失败：','Export failed: ')+error.message);return false;}
  }

  async function duplicateBrowserCanvas(id) {
    try {
      await persistCurrentCanvas();const state=canvasDraftsRef.current.get(id)||await readCanvasState(id);if(!state)throw new Error('Canvas unavailable');
      const copyId='canvas-'+crypto.randomUUID(),now=new Date().toISOString(),original=canvases.find(c=>c.id===id);
      await writeCanvasState(copyId,duplicateCanvasState(state,()=>`node-${crypto.randomUUID()}`));
      const copy={id:copyId,name:(original?.name||'')+say(' · 副本',' · Copy'),createdAt:now,updatedAt:now,temporary:false};
      const next=[...canvases,copy];localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(next,activeCanvasId,autosavePolicyRef.current,discardedCanvasIdsRef.current)));setCanvases(next);
      changeWorkspace(meta=>({...meta,cards:{...meta.cards,[copyId]:{groupId:meta.cards[id]?.groupId||''}}}));return true;
    }catch(error){setStorageWarning(say('复制画布失败：','Could not duplicate canvas: ')+error.message);return false;}
  }
  async function showCanvasHome(filter='all',manage=true) {
    try {await persistCurrentCanvas();}catch(error){setStorageWarning(error.message);return;}
    closeTransientPopovers();
    if(window.innerWidth<700)changeWorkspace(meta=>({...meta,sidebar:false}));
    setCanvasManagementOpen(manage);setCanvasFilter(filter);setCanvasMenuOpen(true);setSearchOpen(false);setLibraryOpen(false);setInspectorOpen(false);
    if(manage&&!PUBLIC_WEB)void refreshSavedCanvases();
  }

  async function refreshSavedCanvases() {
    if(PUBLIC_WEB){setSavedCanvases([]);setTrashCanvases([]);setCanvasLibraryStatus(say('公开版使用浏览器保存；请导出 WDF 备份。','Public web: browser storage. Export WDF to back up.'));return;}
    try {
      setCanvasLibraryStatus(tr('正在读取本地存档…',"Loading local archives…"));
      const response = await fetch(`${LOCAL_PROXY_URL}/canvases`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSavedCanvases(result.canvases || []); setCanvasLibraryStatus('');
      const trashResponse=await fetch(`${LOCAL_PROXY_URL}/canvases/trash`);
      if(trashResponse.ok)setTrashCanvases((await trashResponse.json()).canvases||[]);
    } catch (error) { setCanvasLibraryStatus(tr(`无法读取本地存档：${error.message}`,`Operation failed: ${error.message}`)); }
  }

  async function saveCanvas(silent = false) {
    if(!activeCanvasId||discardedCanvasIdsRef.current.has(activeCanvasId))return;
    if(silent && autosavePolicyRef.current[activeCanvasId]!==true)return;
    // Autosave must never commit or close an editor the user is still typing in
    // (it used to end quick-thought editing mid-sentence); only an explicit save does.
    if(silent && imeComposingRef.current){imePendingSaveRef.current=true;return;}
    if(!silent && editingNode && saveNodeEdit()===false)return;
    if(!silent && quickEditor){saveQuickIdea();}
    const savingId=activeCanvasId, snapshot=currentNodes(), snapshotViewport={...targetViewportRef.current};
    if(canvasSavesRef.current.has(savingId)){await canvasSavesRef.current.get(savingId);return;}
    let releaseSave;const saveBarrier=new Promise(resolve=>releaseSave=resolve);canvasSavesRef.current.set(savingId,saveBarrier);
    if(silent && archiveTombstones.current.has(savingId)){releaseSave();canvasSavesRef.current.delete(savingId);return;}
    if (!silent) setSaveStatus('保存中…');
    try {
      const now = new Date().toISOString();
      const latestList = (typeof canvasesRef !== 'undefined' && canvasesRef?.current?.length) ? canvasesRef.current : canvases;
      const latestActive = latestList.find((item) => item.id === savingId) || activeCanvas;
      const canvas = { ...latestActive, updatedAt: now, temporary:false, savedAt:latestActive?.savedAt||now };
      let cacheError=null;
      try{await writeCanvasState(savingId, { nodes:snapshot, selectedId, collapsedIds: [...collapsedIds], viewport: snapshotViewport });setCacheWarning('');}catch(error){cacheError=error;}
      if(PUBLIC_WEB){
        if(cacheError)throw cacheError;
        localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(latestList.map(item=>item.id===savingId?canvas:item),savingId,{...autosavePolicyRef.current,[savingId]:true},discardedCanvasIdsRef.current)));
        if(!silent)enableCanvasAutosave(savingId);
        setCanvases(items=>items.map(item=>item.id===savingId?canvas:item));
        setStorageWarning('');setSaveStatus('已保存');return;
      }
      // agentRev: the newest external-agent edit this tab has applied, so the server can merge any it missed.
      const agentRev = typeof agentBridge === 'object' && agentBridge?.revisionOf ? agentBridge.revisionOf(savingId) : undefined;
      const response = await fetch(`${LOCAL_PROXY_URL}/canvases/save`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'branchspace-wdf', version: 1, canvas, nodes:snapshot, selectedId, collapsedIds: [...collapsedIds], viewport: snapshotViewport, ...(agentRev != null ? { agentRev } : {}) }) });
      const result = await response.json();
      if (response.status === 409 && result.conflict && typeof agentBridge === 'object') void agentBridge?.reconcile?.(savingId);
      if (!response.ok) throw new Error(result.error);
      localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(latestList.map(item=>item.id===savingId?canvas:item),savingId,{...autosavePolicyRef.current,[savingId]:true},discardedCanvasIdsRef.current)));
      if(!silent)enableCanvasAutosave(savingId);
      if(archiveTombstones.current.has(savingId) && silent)return;
      archiveTombstones.current.delete(savingId);localStorage.setItem('wendaflow-removed-archives',JSON.stringify([...archiveTombstones.current]));
      setCanvases((items) => items.map((item) => item.id === savingId ? canvas : item));
      await refreshSavedCanvases();
      setStorageWarning('');
      setCacheWarning(cacheError?say('本地文件已保存，但浏览器缓存失败；请保留 WDF 文件。','File saved, but browser cache failed. Keep your WDF file.'): '');
      if(activeCanvasIdRef.current===savingId && currentNodes()!==snapshot){setSaveStatus(say('有未保存的更改','Unsaved changes'));return;}
      if(activeCanvasIdRef.current===savingId)setSaveStatus('已保存');
    } catch (error) {setSaveStatus('保存失败');setStorageWarning(say('本地保存失败：','Local save failed: ')+error.message);setCanvasLibraryStatus(error.message);}
    finally{releaseSave();if(canvasSavesRef.current.get(savingId)===saveBarrier)canvasSavesRef.current.delete(savingId);}
  }
  saveCanvasRef.current = saveCanvas;

  // External agents (MCP / CLI) edit canvases through the local server; this tab
  // shows their edits live and lends them the model connections set up here.
  const agentHandlersRef = useRef(null);
  agentHandlersRef.current = {
    activeCanvasId: () => activeCanvasIdRef.current,
    activeCanvasName: () => canvasesRef.current.find((canvas) => canvas.id === activeCanvasIdRef.current)?.name || '',
    knownCanvasIds: () => canvasesRef.current.map((canvas) => canvas.id),
    models: () => ({
      defaultModel: model,
      profiles: [...cloudProfiles.map((p) => ({ value: `cloud:${p.id}`, kind: 'cloud', name: p.name, model: p.model, format: p.format, endpoint: p.endpoint, apiKey: p.apiKey, chatOptions: p.chatOptions })),
        ...localProfiles.map((p) => ({ value: `local:${p.id}`, kind: 'local', name: p.name, model: p.model, endpoint: p.endpoint, chatOptions: p.chatOptions }))],
    }),
    applyOps: applyAgentOps,
    open: async (id) => { await openSavedCanvas(id); if (activeCanvasIdRef.current === id) enableCanvasAutosave(id); },
    flush: async (id) => { if (id !== activeCanvasIdRef.current) return; if (autosavePolicyRef.current[id] !== true) enableCanvasAutosave(id); await saveCanvasRef.current?.(true); },
    arrange: async (id) => { if (id !== activeCanvasIdRef.current) return false; autoLayout(); await saveCanvasRef.current?.(true); return true; },
    reload: reloadCanvasFromFile,
  };
  const agentBridge = useAgentBridge({ enabled: !PUBLIC_WEB, baseUrl: LOCAL_PROXY_URL, handlersRef: agentHandlersRef, activeCanvasId, activeCanvasName: activeCanvas?.name || '', modelsKey: `${model}|${cloudProfiles.map((p) => `${p.id}:${p.model}:${p.apiKey ? 1 : 0}`).join(',')}|${localProfiles.map((p) => `${p.id}:${p.model}`).join(',')}` });

  function applyAgentOps(canvasId, ops, { transient = false } = {}) {
    const name = canvasMeta(ops).name;
    if (name && !transient) setCanvases((items) => items.map((canvas) => canvas.id === canvasId ? { ...canvas, name, updatedAt: new Date().toISOString() } : canvas));
    if (canvasId === activeCanvasIdRef.current) {
      if (!transient && autosavePolicyRef.current[canvasId] !== true) enableCanvasAutosave(canvasId);
      setNodesBackground((items) => applyNodeOps(items, ops));
      return true;
    }
    if (transient || !canvasesRef.current.some((canvas) => canvas.id === canvasId)) return false;
    const previous = canvasWriteQueueRef.current.get(canvasId) || Promise.resolve();
    const next = previous.then(async () => {
      const state = canvasDraftsRef.current.get(canvasId) || await readCanvasState(canvasId);
      if (!Array.isArray(state?.nodes)) return;
      const nextState = { ...state, nodes: applyNodeOps(state.nodes, ops) };
      canvasDraftsRef.current.set(canvasId, nextState);
      if (autosavePolicyRef.current[canvasId] === true) await writeCanvasState(canvasId, nextState);
    }).catch((error) => console.error('Agent edit persistence failed', error));
    canvasWriteQueueRef.current.set(canvasId, next);
    return true;
  }

  // Used when this tab missed agent edits that the server can no longer replay.
  async function reloadCanvasFromFile(id) {
    try {
      const response = await fetch(`${LOCAL_PROXY_URL}/canvases/open?id=${encodeURIComponent(id)}`);
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      const payload = normalizeWdf(data);
      const state = { nodes: payload.nodes || [], selectedId: payload.selectedId || null, collapsedIds: payload.collapsedIds || [], viewport: payload.viewport || { x: 20, y: 20, zoom: .9 } };
      canvasDraftsRef.current.set(id, state);
      await writeCanvasState(id, state).catch(() => {});
      if (activeCanvasIdRef.current === id) { replaceNodes(state.nodes, id); setCollapsedIds(new Set(state.collapsedIds)); }
      notify(tr('已载入外部 Agent 对画布的最新修改。','Loaded the latest changes an external agent made to this canvas.'));
      return true;
    } catch (error) { console.error('Agent reload failed', error); return false; }
  }

  async function openSavedCanvas(id) {
    if(canvases.some(canvas=>canvas.id===id)){await switchCanvas(id);closeFloatingPanel('canvas',setCanvasMenuOpen);return;}
    const token=++transitionRequestRef.current;
    try {
      await persistCurrentCanvas();
      const response = await fetch(`${LOCAL_PROXY_URL}/canvases/open?id=${encodeURIComponent(id)}`);
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      const payload=normalizeWdf(data);
      if(token!==transitionRequestRef.current)return;
      if(typeof agentBridge==='object'&&Number.isFinite(payload.agentRevision))agentBridge?.noteRevision?.(id,payload.agentRevision);
      const canvas = {...payload.canvas,temporary:false};
      setCanvases((items) => items.some((item) => item.id === id) ? items.map((item) => item.id === id ? canvas : item) : [...items, canvas]);
      await writeCanvasState(id, { nodes: payload.nodes || [], selectedId: payload.selectedId || null, collapsedIds: payload.collapsedIds || [], viewport: payload.viewport || { x: 20, y: 20, zoom: .9 } });
      activeCanvasIdRef.current = id; setActiveCanvasId(id); replaceNodes(payload.nodes || [],id); setCollapsedIds(new Set(payload.collapsedIds || []));
      setSelectedId(payload.selectedId || null); setSelectedIds(new Set(payload.selectedId ? [payload.selectedId] : []));
      const nextViewport = payload.viewport || { x: 20, y: 20, zoom: .9 }; stopZoomAnimation(); targetViewportRef.current = nextViewport; commitViewport(nextViewport);
      closeFloatingPanel('canvas', setCanvasMenuOpen);
    } catch (error) { setCanvasLibraryStatus(tr(`打开失败：${error.message}`,`Operation failed: ${error.message}`)); }
  }

  async function deleteSavedCanvas(id) {
    try {
      archiveTombstones.current.add(id);localStorage.setItem('wendaflow-removed-archives',JSON.stringify([...archiveTombstones.current]));
      const response = await fetch(`${LOCAL_PROXY_URL}/canvases/delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error);
      setSavedCanvases((items) => items.filter((canvas) => canvas.id !== id));
      await refreshSavedCanvases();
      setCanvasLibraryStatus('');notify(say('已移入回收区。打开的画布仍保留，手动保存会重新创建存档。','Moved to recovery. Open canvas kept; Save creates a new archive.'));
    } catch (error) { archiveTombstones.current.delete(id);localStorage.setItem('wendaflow-removed-archives',JSON.stringify([...archiveTombstones.current]));setCanvasLibraryStatus(tr(`删除失败：${error.message}`,`Operation failed: ${error.message}`)); }
  }

  async function restoreSavedCanvas(token) {
    try{const response=await fetch(`${LOCAL_PROXY_URL}/canvases/restore`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});const result=await response.json();if(!response.ok)throw new Error(result.error);await refreshSavedCanvases();setCanvasLibraryStatus('');notify(say('存档已恢复，可在本地存档中打开。','Archive restored. Open it from Local archives.'));}catch(error){setCanvasLibraryStatus(error.message);}
  }
  async function reopenClosedCanvas(canvas) {
    setCanvases(items=>items.some(c=>c.id===canvas.id)?items:[...items,canvas]);
    setClosedCanvases(items=>items.filter(c=>c.id!==canvas.id));
    await switchCanvas(canvas.id);
  }

  function closeFloatingPanel(name, setter) {
    setClosingPanels((current) => new Set(current).add(name));
    const selector = { canvas: '.canvas-overview', search: '.search-panel', library: '.library-panel' }[name];
    document.querySelector(selector)?.animate([
      { opacity: 1, transform: 'translate(0,0) scale(1)', filter: 'blur(0)' },
      { opacity: 0, transform: 'translate(-7px,-4px) scale(.98)', filter: 'blur(2px)' },
    ], { duration: 190, easing: 'cubic-bezier(.55,.05,.8,.45)', fill: 'forwards' });
    window.setTimeout(() => { setter(false); setClosingPanels((current) => { const next = new Set(current); next.delete(name); return next; }); }, 190);
  }

  function toggleFloatingPanel(name, open, setter) {
    if (open) closeFloatingPanel(name, setter);
    else { closeTransientPopovers(); setter(true); }
  }

  function closeRootComposer() {
    if (!rootComposerOpen || rootComposerClosing || !nodes.length) return;
    setRootComposerClosing(true);
    window.setTimeout(() => { setRootComposerOpen(false); setRootComposerClosing(false); }, 220);
  }

  function updateAgentSetting(runner, patch) {
    if (actionOptionsOpen) {
      setTaskAgentSettings((current) => ({ ...current, [runner]: { ...current[runner], ...patch } }));
      // Edits made while composing belong to the folder they were made for; Settings → Agents keeps the global defaults.
      if (effectiveFolder) rememberForFolder(effectiveFolder, (saved) => ({ ...saved, settings: { ...saved.settings, [runner]: { ...saved.settings?.[runner], ...patch } } }));
      else setAgentSettings((current) => ({ ...current, [runner]: { ...current[runner], ...patch } }));
      return;
    }
    setAgentSettings((current) => ({ ...current, [runner]: { ...current[runner], ...patch } }));
  }

  function updateTaskAgentSetting(runner, patch) {
    setTaskAgentSettings((current) => ({ ...current, [runner]: { ...current[runner], ...patch } }));
  }

  async function applyTypedWorkspace() {
    const typed = workspaceDraft.trim();
    if (!typed) return;
    try {
      const response = await fetch(`${LOCAL_PROXY_URL}/resolve-directory`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: typed }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setActionWorkspace(result.path); rememberRecentWorkspace(result.path); setWorkspaceDraft(''); setWorkspaceError(''); setActionOptionsOpen(false);
    } catch (error) { setWorkspaceError(systemText(error.message)); }
  }

  async function pickWorkspaceDirectory(forCurrentAction = false) {
    setWorkspaceError('');
    try {
      let path='';
      if(typeof window.wonderfulWindow?.pickDirectory==='function'){
        path=await window.wonderfulWindow.pickDirectory();
        if(!path)return;
      } else {
        const response = await fetch(`${LOCAL_PROXY_URL}/pick-directory`, { method: 'POST' });
        const result = await response.json(); if (!response.ok) throw new Error(result.error);
        path = result.path || '';
      }
      if (!path) return;
      rememberRecentWorkspace(path);
      if (forCurrentAction) { setActionWorkspace(path); setActionOptionsOpen(false); }
      else setCanvases((items) => items.map((canvas) => canvas.id === activeCanvasId ? { ...canvas, workspace: path } : canvas));
    } catch (error) { setWorkspaceError(systemText(error.message)); setProjectStatus(tr(`选择目录失败：${error.message}`,`Operation failed: ${error.message}`)); }
  }

  function updateConversationOptions(patch) {
    if (model.startsWith('cloud:')) {
      setCloudProfiles((items) => items.map((profile) => profile.id === model.slice(6) ? { ...profile, chatOptions: { ...DEFAULT_CHAT_OPTIONS, ...(profile.chatOptions || {}), ...patch } } : profile));
    } else {
      setLocalProfiles((items) => items.map((profile) => profile.id === model.slice(6) ? { ...profile, chatOptions: { ...DEFAULT_CHAT_OPTIONS, ...(profile.chatOptions || {}), ...patch } } : profile));
    }
  }

  function shouldShowNodeThinking(node) {
    if (!node.thinking) return false;
    // Prefer the exact options recorded when this card was generated. For old
    // cards without a record, fall back to the model's current setting.
    if (node.requestRecord?.options) return normalizeChatOptions(node.requestRecord.options).reasoning !== 'none';
    const nodeModelValue = String(node.modelValue || model || '');
    const { cloud: profile, local: localProfile } = resolveModelProfile(nodeModelValue, cloudProfiles, localProfiles);
    return normalizeChatOptions(profile?.chatOptions || localProfile?.chatOptions || {}).reasoning !== 'none';
  }

  // AI drawing: ask the selected model for a JSON graph and merge it into the canvas as one undoable step.
  async function drawWithAI() {
    const request = draft.trim();
    if (drawBusy) { drawAbortRef.current?.abort(); return; }
    if (!request) return;
    const { cloud: profile, local: localProfile } = resolveModelProfile(model, cloudProfiles, localProfiles);
    if (!profile && !localProfile) { notify(tr('请先在设置 → 模型连接中添加并选择一个模型','Add and select a model in Settings → Model connections first')); return; }
    if (profile && !profile.apiKey) { notify(tr(`尚未填写 ${profile.name} 的 API 密钥`,`Missing API key for ${profile.name}`)); return; }
    setDrawBusy(true);
    const controller = new AbortController(); drawAbortRef.current = controller;
    notify(tr('AI 正在绘图……','AI is drawing…'));
    try {
      const messages = contextMessages(nodes, null, diagramPrompt(request, nodes), [], []);
      const chatOptions = normalizeChatOptions(profile?.chatOptions || localProfile?.chatOptions || {});
      const maxX = nodes.length ? Math.max(...nodes.map((node) => node.x + (nodeSizes.get(node.id)?.width || 224))) : 0;
      const rect = canvasRef.current?.getBoundingClientRect();
      const view = viewportRef.current;
      const origin = nodes.length ? { x: maxX + 160, y: Math.min(...nodes.map((node) => node.y)) } : { x: rect ? (120 - view.x) / view.zoom : 120, y: rect ? (110 - view.y) / view.zoom : 110 };
      const baseNodes = nodes, baseIds = nodes.map((node) => node.id), stamp = Date.now();
      let buffer = '', shown = 0, fitTimer = 0, drawTimer = 0;
      // Cards appear while the model is still writing; one undo step covers the whole drawing.
      beginHistory();
      const show = (text, final) => {
        const partial = parseDiagram(text, baseIds, { partial: true });
        if (!partial || (!final && partial.nodes.length === shown)) return null;
        shown = partial.nodes.length;
        const result = applyDiagram(baseNodes, partial, { origin, stamp, author: 'AI' });
        setNodes(result.nodes);
        setSelectedIds(new Set(result.createdIds)); setSelectedId(result.createdIds[0] || null);
        setNewNodeId(result.createdIds.at(-1) || null);
        window.clearTimeout(fitTimer); fitTimer = window.setTimeout(() => { setNewNodeId(null); fitViewRef.current?.(); }, 260);
        return result;
      };
      const onToken = (text) => {
        buffer = text;
        if (!drawTimer) drawTimer = window.setTimeout(() => { drawTimer = 0; show(buffer, false); }, 60);
      };
      let result = null;
      try {
        const answer = profile
          ? await streamCloud({ ...profile, messages, chatOptions, signal: controller.signal, onToken })
          : await streamOllama({ endpoint: localProfile.endpoint, model: localProfile.model, messages, chatOptions, signal: controller.signal, onToken });
        window.clearTimeout(drawTimer); drawTimer = 0;
        result = show(answer || buffer, true);
        if (!result) parseDiagram(answer || buffer, baseIds);
      } finally { window.clearTimeout(drawTimer); endHistory(); }
      if (!result) throw new Error(tr('模型没有画出任何节点','The model drew no nodes'));
      setDraft('');
      if (branchingFrom) closeBranch();
      notify(tr(`AI 画出了 ${result.createdIds.length} 个节点、${result.edgeCount} 条线，可按 Ctrl+Z 撤销。`,`AI drew ${result.createdIds.length} nodes and ${result.edgeCount} lines. Press Ctrl+Z to undo.`));
    } catch (error) {
      if (error?.name === 'AbortError') notify(tr('已停止绘图，已画出的部分保留。','Drawing stopped; what was drawn is kept.'));
      else notify(tr(`绘图失败：${error.message}`,`Drawing failed: ${error.message}`));
    } finally { setDrawBusy(false); drawAbortRef.current = null; }
  }

  async function createFirstNode() {
    if (!quickThought && nodeType === 'draw') { drawWithAI(); return; }
    if (typeof comfyPlugin !== 'undefined' && comfyPlugin.active) { comfyPlugin.submit(); return; }
    if (typeof aiControlPlugin !== 'undefined' && aiControlPlugin.active) { aiControlPlugin.submit(); return; }
    if (typeof debatePlugin !== 'undefined' && debatePlugin.active) { debatePlugin.submit(); return; }
    const creationType=quickThought?'thought':nodeType;
    if(PUBLIC_WEB && creationType==='action'){notify(say('公开版不执行本地行动。','Local actions are unavailable on the public web.'));return;}
    if(creationType==='action' && !enabledAgents.includes(actionRunner)){notify(tr('请先在 设置 → 行动模式 里启用一个执行器。','Enable an agent in Settings → Action mode first.'));openAgentSettings();return;}
    const text = draft.trim();
    if (!text && !attachments.length) return;
    const requestText = text || tr('请理解并描述我上传的图片或文件。',"Please interpret the uploaded images or files.");
    const { cloud: profile, local: localProfile } = resolveModelProfile(model, cloudProfiles, localProfiles);
    const pos = rootPosition && Number.isFinite(rootPosition.x) && Number.isFinite(rootPosition.y)
      ? rootPosition
      : { x: 220, y: 220 };
    const root = {
      id: `root-${Date.now()}`, parentId: null, type: creationType,
      author: creationType === 'thought' ? tr('你',"You") : creationType === 'action' ? tr('执行代理',"Agent") : 'AI',
      model: creationType === 'thought' ? null : creationType === 'action' ? (AGENT_LABELS[actionRunner]) : profile?.model || localProfile?.model,
      title: creationType === 'thought' && !text && attachments.length ? '' : questionTitle(text, creationType === 'action' ? tr('新行动',"New action") : creationType === 'thought' ? tr('新想法',"New idea") : tr('图片问题',"Image question")),
      content: creationType === 'thought' ? text : requestText, prompt: creationType === 'conversation' ? requestText : null,
      x: pos.x, y: pos.y, attachments,
      status: creationType === 'action' ? 'running' : creationType === 'conversation' ? 'queued' : 'done', generationPhase: creationType === 'conversation' ? tr('请求已排队，正在准备上下文…',"Request queued…") : null, modelValue: model, actionRunner, actionPlanFirst: creationType === 'action' && planFirst && actionRunner !== 'deepseek', actionOptions: actionRunner === 'pi' ? { ...taskAgentSettings.pi, resources: { ...piResources_run }, compactFirst: piCompactFirst, ...(pendingPiFork && typeof selected !== 'undefined' && pendingPiFork.sourceId === selected?.id ? { forkEntryId: pendingPiFork.entryId } : {}) } : taskAgentSettings[actionRunner], actionIsolated: creationType === 'action' && isolateRun ? true : undefined, actionWorkspace: explicitNoWorkspace ? '' : (actionWorkspace || activeCanvas?.workspace || ''), actionNoWorkspace: creationType === 'action' && !effectiveFolder ? true : undefined, execution: creationType === 'action' ? { activityCollapsed: true, events: [] } : undefined,
    };
    const compareRoots = (() => {
      if (!(compareMode && variantB && creationType === 'action')) return [root];
      const group = `cmp-${Date.now()}`;
      return [
        { ...root, id: `${root.id}-a`, compareGroup: group, variant: 'A', actionIsolated: true },
        { ...root, id: `${root.id}-b`, x: root.x + 300, model: AGENT_LABELS[variantB.runner], actionRunner: variantB.runner, actionPlanFirst: planFirst && variantB.runner !== 'deepseek', actionOptions: variantB.settings[variantB.runner], compareGroup: group, variant: 'B', actionIsolated: true },
      ];
    })();
    if (compareRoots.length > 1) { root.id = compareRoots[0].id; }
    const sourceNodes = nodes;
    setNodes((items) => [...items, ...compareRoots]);
    setSelectedId(root.id);
    setSelectedIds(new Set([root.id]));
    setNewNodeId(root.id);
    setDraft(''); setPiCompactFirst(false); setPendingPiFork(null); setAttachments([]); setRootComposerOpen(false); setActionOptionsOpen(false); if (actionWorkspace !== NO_WORKSPACE) { setActionWorkspace(''); setTaskAgentSettings(settingsForFolder(activeCanvas?.workspace || workspaceConfig?.defaultWorkspace || '')); } resetCompare();
    if (nodeAnimationTimerRef.current) clearTimeout(nodeAnimationTimerRef.current);
    nodeAnimationTimerRef.current = window.setTimeout(() => setNewNodeId(null), 520);
    if (root.type === 'conversation') await generateResponse(root.id, model, sourceNodes, null, requestText, root.attachments);
    if (root.type === 'action') compareRoots.forEach((card) => void approveAction(card, [...sourceNodes, ...compareRoots], activeCanvas));
  }

  async function discardTemporaryCanvas(id) {
    if(autosavePolicyRef.current[id]===true)return false;
    const catalog=canvasesRef.current,nextCatalog=catalog.filter(canvas=>canvas.id!==id);
    const previousMeta=workspaceMetaRef.current;
    const nextMeta={...previousMeta,openTabs:previousMeta.openTabs.filter(tab=>tab!==id),cards:Object.fromEntries(Object.entries(previousMeta.cards).filter(([key])=>key!==id))};
    const nextDiscarded=new Set([...discardedCanvasIdsRef.current,id]);
    const oldIndex=localStorage.getItem(CANVAS_INDEX_KEY);
    try {
      localStorage.setItem(CANVAS_INDEX_KEY,JSON.stringify(durableCanvasIndex(nextCatalog,activeCanvasIdRef.current,autosavePolicyRef.current,nextDiscarded)));
      writeLibrary(localStorage,nextMeta);
    } catch(error) {
      try{if(oldIndex===null)localStorage.removeItem(CANVAS_INDEX_KEY);else localStorage.setItem(CANVAS_INDEX_KEY,oldIndex);}catch{}
      setStorageWarning(say('关闭临时画布失败：','Could not close draft canvas: ')+error.message);return false;
    }
    const draft=id===activeCanvasIdRef.current?{nodes:currentNodes()}:canvasDraftsRef.current.get(id);
    discardedCanvasIdsRef.current.add(id);
    for(const node of draft?.nodes||[]){generationRef.current.get(node.id)?.abort();if(node.execution?.jobId&&node.status==='running')void stopAgentJob(node).catch(error=>console.warn('Draft task cancellation failed',error));}
    canvasesRef.current=nextCatalog;setCanvases(nextCatalog);workspaceMetaRef.current=nextMeta;setWorkspaceMeta(nextMeta);
    canvasDraftsRef.current.delete(id);setCanvasSummaries(current=>{const next={...current};delete next[id];return next;});
    setClosedCanvases(current=>current.filter(canvas=>canvas.id!==id));
    await canvasWriteQueueRef.current.get(id)?.catch(()=>{});canvasWriteQueueRef.current.delete(id);canvasDraftsRef.current.delete(id);
    try{await deleteCanvasState(id);localStorage.removeItem(`branchspace-canvas-${id}`);}catch(error){console.warn('Draft cache cleanup failed',error);}
    return true;
  }

  function askConfirm(config) { return new Promise((resolve) => setConfirmDialog({ ...config, resolve })); }
  function answerConfirm(choice) { const dialog = confirmDialog; setConfirmDialog(null); dialog?.resolve(choice); }

  async function closeCanvas(id,event) {
    event?.stopPropagation();
    if(workspaceBusyRef.current)return;
    const previous=canvasCloseQueueRef.current;let releaseClose;
    canvasCloseQueueRef.current=new Promise(resolve=>releaseClose=resolve);
    await previous.catch(()=>{});
    try {
      await canvasSavesRef.current.get(id);
      const canvas=canvasesRef.current.find(item=>item.id===id);
      let stored;
      if(canvas&&canvas.temporary==null&&/^(新画布|New canvas)\s+\d+$/.test(canvas.name||'')&&autosavePolicyRef.current[id]!==true)stored=await readCanvasState(id,true).catch(()=>null);
      let temporary=isTemporaryCanvas(canvas,autosavePolicyRef.current,stored);
      if(temporary){
        const isActive=id===activeCanvasIdRef.current;
        const draftNodes=isActive?currentNodes():canvasDraftsRef.current.get(id)?.nodes||[];
        if(draftNodes.length){
          const choice=await askConfirm({
            title:tr('关闭未保存的画布？','Close unsaved canvas?'),
            message:tr('这个画布上有从未保存的卡片，关闭后将永久删除。','This canvas has cards that were never saved. Closing it permanently deletes them.'),
            actions:[
              {id:'cancel',label:tr('取消','Cancel')},
              {id:'discard',label:tr('不保存并关闭','Close without saving'),kind:'danger'},
              ...(isActive?[{id:'save',label:tr('保存并关闭','Save and close'),kind:'primary'}]:[]),
            ],
          });
          if(choice==='cancel')return;
          if(choice==='save'){await saveCanvasRef.current?.(false);temporary=false;}
        }
      }
      if(!temporary){try{await persistCurrentCanvas();}catch(error){setStorageWarning(error.message);return;}}
      const tabs=workspaceMetaRef.current.openTabs,closedIndex=tabs.indexOf(id),nextTabs=tabs.filter(tab=>tab!==id);
      const nextId=nextTabs[Math.min(Math.max(0,closedIndex),nextTabs.length-1)];
      if(temporary){if(!await discardTemporaryCanvas(id))return;}
      else if(!changeWorkspace(meta=>({...meta,openTabs:nextTabs})))return;
      if(id===activeCanvasIdRef.current){
        if(temporary){setQuickEditor(null);setEditingNode(null);setInlineEditSize(null);setDraft('');setAttachments([]);}
        if(nextId)await switchCanvas(nextId);
        else {
          if(temporary){activeCanvasIdRef.current=null;setActiveCanvasId(null);replaceNodes([],null);setSelectedId(null);setSelectedIds(new Set());setCollapsedIds(new Set());setRootComposerOpen(false);}
          setCanvasManagementOpen(true);setCanvasMenuOpen(true);
        }
      }
    } finally {releaseClose();}
  }

  function openThread(node = selected) {
    const index = threadIndex(nodes);
    const id = node && !isGroupNode(node) && index.byId.has(node.id) ? node.id : newestCardId(index);
    if (!id) { notify(tr('画布上还没有卡片。', 'There are no cards on the canvas yet.')); return; }
    closeTransientPopovers();
    setCanvasMenuOpen(false); setSearchOpen(false); setLibraryOpen(false);
    if (inspectorOpenRef.current || inspectorPinnedRef.current) closeInspector();
    setThreadLeafId(newestLeaf(index, id));
    setThreadFocusId(id);
  }
  function closeThread() { setThreadLeafId(null); setThreadFocusId(null); }
  function toggleThread(node) { if (threadLeafIdRef.current) closeThread(); else openThread(node); }
  function pickThreadLine(leafId, focusId) { setThreadLeafId(leafId); setThreadFocusId(focusId); selectNode(focusId); }
  function copyThreadText(value) {
    navigator.clipboard?.writeText(value).then(() => notify(tr('已复制。', 'Copied.')), () => notify(tr('复制失败。', 'Copy failed.')));
  }
  function stopThreadCard(node) { if (node.type === 'action') void stopAgentJob(node); else stopGeneration(node.id); }
  // Centres a card in the part of the canvas the thread panel leaves visible; on a phone the thread steps aside.
  function locateOnCanvas(node) {
    const phone = window.matchMedia?.('(max-width: 700px)').matches;
    if (phone) closeThread();
    const pathIds = new Set(ancestors(nodes, node.id).map((item) => item.id));
    setCollapsedIds((current) => new Set([...current].filter((id) => !pathIds.has(id))));
    selectNode(node.id);
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const panel = !phone ? document.querySelector('.app-shell .tv')?.getBoundingClientRect() : null;
    const visibleWidth = panel ? Math.max(240, panel.left - rect.left) : rect.width;
    const size = nodeSizes.get(node.id) || { width: 224, height: 110 };
    const zoom = Math.max(.72, Math.min(1.15, targetViewportRef.current.zoom));
    targetViewportRef.current = { x: visibleWidth / 2 - (node.x + size.width / 2) * zoom, y: rect.height / 2 - (node.y + size.height / 2) * zoom, zoom };
    if (!zoomFrameRef.current) zoomFrameRef.current = requestAnimationFrame(animateViewport);
  }

  function focusSearchResult(node) {
    const pathIds = new Set(ancestors(nodes, node.id).map((item) => item.id));
    setCollapsedIds((current) => new Set([...current].filter((id) => !pathIds.has(id))));
    selectNode(node.id);
    closeFloatingPanel('search', setSearchOpen);
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const size = nodeSizes.get(node.id) || { width: 224, height: 110 };
    const zoom = Math.max(.72, Math.min(1.15, targetViewportRef.current.zoom));
    targetViewportRef.current = { x: rect.width / 2 - (node.x + size.width / 2) * zoom, y: rect.height / 2 - (node.y + size.height / 2) * zoom, zoom };
    if (!zoomFrameRef.current) zoomFrameRef.current = requestAnimationFrame(animateViewport);
  }

  function openChatMode() {
    closeTransientPopovers();
    setCanvasMenuOpen(false);
    setSearchOpen(false);
    setLibraryOpen(false);
    closeThread();
    if (inspectorOpenRef.current || inspectorPinnedRef.current) closeInspector();
    const index = threadIndex(currentNodes());
    const anchor = selected && !isGroupNode(selected) && index.byId.has(selected.id)
      ? newestLeaf(index, selected.id)
      : newestCardId(index);
    setChatLeafId(anchor || NEW_CHAT_LEAF);
    setChatExternalForkNode(null);
    setChatMode(true);
  }
  function closeChatMode() {
    setChatMode(false);
    setChatExternalForkNode(null);
  }
  function toggleChatMode() {
    if (chatMode) closeChatMode();
    else openChatMode();
  }

  async function sendChatModeMessage({ parentNode, text, mode = 'conversation' }) {
    const clean = String(text || '').trim();
    if (!clean && !attachments.length) return;
    const isAction = mode === 'action';
    if (isAction) {
      if (PUBLIC_WEB) {
        notify(say('公开版不执行本地行动。', 'Local actions are unavailable on the public web.'));
        return;
      }
      if (!enabledAgents.includes(actionRunner)) {
        notify(tr('请先在 设置 → 行动模式 里启用一个执行器。', 'Enable an agent in Settings → Action mode first.'));
        openAgentSettings();
        return;
      }
    }
    const requestText = clean || tr('请理解并描述我上传的图片或文件。', 'Please interpret the uploaded images or files.');
    const { cloud: profile, local: localProfile } = resolveModelProfile(model, cloudProfiles, localProfiles);
    const liveNodes = currentNodes();
    const currentAttachments = attachments;
    const id = parentNode ? `node-${Date.now()}` : `root-${Date.now()}`;
    const pos = parentNode
      ? findBranchPosition(liveNodes, parentNode, nodeSizes)
      : (() => {
          const lowestY = liveNodes.length
            ? Math.max(...liveNodes.map((n) => (n.y || 0) + (nodeSizes.get(n.id)?.height || n.manualHeight || 120)))
            : null;
          return lowestY != null ? { x: Math.round(liveNodes[0]?.x ?? 220), y: Math.round(lowestY + 56) } : { x: 220, y: 220 };
        })();
    const maxOrder = liveNodes.reduce((acc, n) => Math.max(acc, Number(n.order || 0)), 0);
    const nextCard = isAction
      ? {
          id,
          parentId: parentNode?.id || null,
          type: 'action',
          author: tr('执行代理', 'Agent'),
          model: AGENT_LABELS[actionRunner],
          title: questionTitle(clean, tr('新行动', 'New action')),
          content: requestText,
          prompt: null,
          x: pos.x,
          y: pos.y,
          order: maxOrder + 1,
          attachments: currentAttachments,
          status: 'running',
          generationPhase: null,
          modelValue: null,
          actionRunner,
          actionPlanFirst: planFirst && actionRunner !== 'deepseek',
          actionOptions: actionRunner === 'pi'
            ? {
                ...taskAgentSettings.pi,
                resources: { ...piResources_run },
                compactFirst: piCompactFirst,
                ...(pendingPiFork && parentNode && pendingPiFork.sourceId === parentNode.id ? { forkEntryId: pendingPiFork.entryId } : {}),
              }
            : taskAgentSettings[actionRunner],
          actionIsolated: isolateRun ? true : undefined,
          actionWorkspace: explicitNoWorkspace ? '' : (actionWorkspace || activeCanvas?.workspace || ''),
          actionNoWorkspace: !effectiveFolder ? true : undefined,
          contextRelations: [],
          contextExclusions: [],
          execution: { activityCollapsed: true, events: [] },
        }
      : {
          id,
          parentId: parentNode?.id || null,
          type: 'conversation',
          author: 'AI',
          model: profile?.model || localProfile?.model,
          title: questionTitle(clean, tr('图片问题', 'Image question')),
          content: requestText,
          prompt: requestText,
          x: pos.x,
          y: pos.y,
          order: maxOrder + 1,
          attachments: currentAttachments,
          status: 'queued',
          generationPhase: tr('请求已排队，正在准备上下文…', 'Request queued…'),
          modelValue: model,
        };
    setNodes((items) => [...items, nextCard]);
    setSelectedId(id);
    setSelectedIds(new Set([id]));
    setChatLeafId(id);
    setDraft('');
    setAttachments([]);
    if (isAction) {
      setPiCompactFirst(false);
      setPendingPiFork(null);
      setActionOptionsOpen(false);
      if (actionWorkspace !== NO_WORKSPACE) {
        setActionWorkspace('');
        setTaskAgentSettings(settingsForFolder(activeCanvas?.workspace || workspaceConfig?.defaultWorkspace || ''));
      }
      void approveAction(nextCard, [...liveNodes, nextCard], activeCanvas);
      return;
    }
    await generateResponse(id, model, liveNodes, parentNode?.id || null, requestText, currentAttachments);
  }

  async function openGlobalSearchResult(hit) {
    if (!hit) return;
    closeFloatingPanel('search', setSearchOpen);
    if (hit.canvasId === activeCanvasIdRef.current) {
      const target = currentNodes().find((item) => item.id === hit.nodeId);
      if (target) {
        if (chatMode) {
          const idx = threadIndex(currentNodes());
          setChatLeafId(newestLeaf(idx, target.id) || target.id);
        } else {
          focusSearchResult(target);
        }
      }
      return;
    }
    pendingFocusNodeRef.current = { canvasId: hit.canvasId, nodeId: hit.nodeId };
    await switchCanvas(hit.canvasId);
  }

  async function openCanvasLink({ canvasName = '', cardQuery = '' } = {}) {
    const liveCanvases = canvasesRef.current.filter((c) => c && c.id && !workspaceMetaRef.current.cards[c.id]?.trashedAt);
    const targetCanvas = resolveCanvasLink(liveCanvases, canvasName, activeCanvasIdRef.current);
    if (!targetCanvas) {
      notify(tr('找不到画布「{0}」', 'Canvas "{0}" not found').replace('{0}', canvasName || cardQuery));
      return;
    }
    if (targetCanvas.id === activeCanvasIdRef.current) {
      if (cardQuery) {
        const targetNode = resolveNodeInCanvas(currentNodes(), cardQuery);
        if (targetNode) {
          if (chatMode) {
            const idx = threadIndex(currentNodes());
            setChatLeafId(newestLeaf(idx, targetNode.id) || targetNode.id);
          } else {
            focusSearchResult(targetNode);
          }
        } else {
          notify(tr('在当前画布中找不到卡片「{0}」', 'Card "{0}" not found in this canvas').replace('{0}', cardQuery));
        }
      } else {
        notify(tr('已在画布「{0}」中', 'Already on canvas "{0}"').replace('{0}', targetCanvas.name));
      }
      return;
    }
    if (cardQuery) {
      pendingFocusNodeRef.current = { canvasId: targetCanvas.id, cardQuery };
    }
    await switchCanvas(targetCanvas.id);
    notify(tr('已跳转到画布「{0}」', 'Switched to canvas "{0}"').replace('{0}', targetCanvas.name));
  }

  function copyCanvasLink(node) {
    const link = formatCanvasLink(activeCanvas?.name || tr('未命名画布', 'Untitled canvas'), node?.title || '');
    if (!link) return;
    navigator.clipboard?.writeText(link).then(
      () => notify(tr('已复制画布链接：{0}', 'Copied canvas link: {0}').replace('{0}', link)),
      () => notify(tr('复制失败。', 'Copy failed.')),
    );
  }

  function copyCanvasNameLink(name) {
    const link = formatCanvasLink(name || tr('未命名画布', 'Untitled canvas'));
    if (!link) return;
    navigator.clipboard?.writeText(link).then(
      () => notify(tr('已复制画布链接：{0}', 'Copied canvas link: {0}').replace('{0}', link)),
      () => notify(tr('复制失败。', 'Copy failed.')),
    );
  }

  function deleteThreadSubtree(rootId) {
    const liveNodes = currentNodes();
    const ids = new Set([rootId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const node of liveNodes) {
        if (!ids.has(node.id) && node.parentId && ids.has(node.parentId)) {
          ids.add(node.id);
          grew = true;
        }
      }
    }
    deleteSelection(ids);
  }

  function handleSelectionBranchQuote(sourceNode, quote) {
    if (!sourceNode || !quote) return;
    const quoted = `${quote.split('\n').map((line) => `> ${line}`).join('\n')}\n\n`;
    if (chatMode) {
      setChatExternalForkNode(sourceNode);
      setDraft(quoted);
      window.setTimeout(() => {
        const el = document.querySelector('.cm-composer-card textarea');
        if (el) { el.focus(); el.setSelectionRange(quoted.length, quoted.length); }
      }, 40);
      return;
    }
    setNodeType('conversation');
    setDraft(quoted);
    startBranch(sourceNode);
    window.setTimeout(() => {
      const el = document.querySelector('.composer.branching textarea');
      if (el) { el.focus(); el.setSelectionRange(quoted.length, quoted.length); }
    }, 50);
  }

  function handleSelectionExtractQuote(sourceNode, quote) {
    if (!sourceNode || !quote) return;
    const liveNodes = currentNodes();
    const pos = findBranchPosition(liveNodes, sourceNode, nodeSizes);
    const maxOrder = liveNodes.reduce((acc, n) => Math.max(acc, Number(n.order || 0)), 0);
    const id = `excerpt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const title = quote.length > 34 ? `${quote.slice(0, 34)}…` : quote;
    const card = {
      id,
      type: 'thought',
      parentId: sourceNode.id,
      title,
      content: quote,
      tags: [tr('摘录', 'Excerpt')],
      color: '#fff4dc',
      x: pos.x,
      y: pos.y,
      width: 320,
      order: maxOrder + 1,
      status: 'done',
    };
    beginHistory();
    setNodes((items) => [...items, card]);
    setSelectedId(id);
    setSelectedIds(new Set([id]));
    setNewNodeId(id);
    endHistory();
    if (!chatMode) window.requestAnimationFrame(() => focusSearchResult(card));
    notify(tr('已拆分为新想法卡片', 'Extracted into a new idea card'));
  }

  function handleCanvasDoubleClick(event) {
    if(quickThought){if(!event.target.closest('.node,button,input,textarea,select,.composer,.quick-thought-editor'))createQuickIdea(clientWorld(event));return;}
    if (event.target.closest('.node, button, textarea, select, .composer')) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const current = targetViewportRef.current;
    setRootPosition({
      x: (event.clientX - rect.left - current.x) / current.zoom - 112,
      y: (event.clientY - rect.top - current.y) / current.zoom - 55,
    });
    setSelectedId(null); setSelectedIds(new Set()); setInspectorOpen(false);
    setRootComposerOpen(true); setDraft(''); setAttachments([]);
    setExcludedContextIds(new Set()); setContextInspectorOpen(false);
    window.requestAnimationFrame(() => document.querySelector('.root-composer textarea')?.focus());
  }

  async function createBranch() {
    if (!quickThought && nodeType === 'draw') { drawWithAI(); return; }
    if (typeof comfyPlugin !== 'undefined' && comfyPlugin.active) { comfyPlugin.submit(); return; }
    if (typeof aiControlPlugin !== 'undefined' && aiControlPlugin.active) { aiControlPlugin.submit(); return; }
    if (typeof debatePlugin !== 'undefined' && debatePlugin.active) { debatePlugin.submit(); return; }
    const creationType=quickThought?'thought':nodeType;
    if(PUBLIC_WEB && creationType==='action'){notify(say('公开版不执行本地行动。','Local actions are unavailable on the public web.'));return;}
    if(creationType==='action' && !enabledAgents.includes(actionRunner)){notify(tr('请先在 设置 → 行动模式 里启用一个执行器。','Enable an agent in Settings → Action mode first.'));openAgentSettings();return;}
    const text = draft.trim();
    if ((!text && !attachments.length) || !selected) return;
    if (parallelMode && creationType === 'conversation') {
      const validIds = new Set(modelOptions.map((item) => item.value));
      const activeParallel = [...parallelModels].filter((id) => validIds.has(id));
      const choices = activeParallel.length ? activeParallel : [model];
      const extraRelations = [...pendingContextRelations];
      const baseId = Date.now();
      const parentSize = nodeSizes.get(selected.id) || { width: selected.manualWidth || 224, height: selected.manualHeight || 110 };
      const created = choices.map((modelValue, index) => {
        const { cloud: profile, local: localProfile } = resolveModelProfile(modelValue, cloudProfiles, localProfiles);
        return { id: `node-${baseId}-${index}`, parentId: selected.id, type: 'conversation', author: 'AI', model: profile?.model || localProfile?.model, title: questionTitle(text, tr('图片问题',"Image question")), content: text, prompt: text, attachments, x: selected.x + parentSize.width + 86, y: selected.y + (index - (choices.length - 1) / 2) * 190, status: 'queued', generationPhase: tr('请求已排队，正在准备上下文…',"Request queued…"), modelValue, contextExclusions: [...excludedContextIds], contextRelations: extraRelations };
      });
      setNodes((items) => [...items, ...created]);
      setCollapsedIds((current) => { const next = new Set(current); next.delete(selected.id); return next; });
      setNewNodeId(created[0].id);
      selectNode(created[0].id);
      closeBranch(); setDraft(''); setAttachments([]); setActionOptionsOpen(false); if (actionWorkspace !== NO_WORKSPACE) { setActionWorkspace(''); setTaskAgentSettings(settingsForFolder(activeCanvas?.workspace || workspaceConfig?.defaultWorkspace || '')); }
      created.forEach((node) => generateResponse(node.id, node.modelValue, nodes, selected.id, text, node.attachments, node.contextExclusions, activeCanvasIdRef.current, extraRelations));
      return;
    }
    const position = findBranchPosition(nodes, selected, nodeSizes);
    const id = `node-${Date.now()}`;
    const next = {
      id,
      parentId: selected.id,
      type: creationType,
      author: creationType === 'thought' ? tr('你',"You") : creationType === 'action' ? tr('执行代理',"Agent") : 'AI',
      model: creationType === 'thought' ? null : creationType === 'action' ? (AGENT_LABELS[actionRunner]) : selectedCloud?.model || selectedLocal?.model,
      title: creationType === 'thought' && !text && attachments.length ? '' : questionTitle(text, creationType === 'action' ? tr('新行动',"New action") : creationType === 'thought' ? tr('新想法',"New idea") : tr('图片问题',"Image question")),
      content: text,
      prompt: creationType === 'conversation' ? text : null,
      attachments,
      x: position.x,
      y: position.y,
      status: creationType === 'action' ? 'running' : creationType === 'conversation' ? 'queued' : 'done', generationPhase: creationType === 'conversation' ? tr('请求已排队，正在准备上下文…',"Request queued…") : null, actionRunner, actionPlanFirst: creationType === 'action' && planFirst && actionRunner !== 'deepseek', actionOptions: actionRunner === 'pi' ? { ...taskAgentSettings.pi, resources: { ...piResources_run }, compactFirst: piCompactFirst, ...(pendingPiFork && typeof selected !== 'undefined' && pendingPiFork.sourceId === selected?.id ? { forkEntryId: pendingPiFork.entryId } : {}) } : taskAgentSettings[actionRunner], actionIsolated: creationType === 'action' && isolateRun ? true : undefined, actionWorkspace: explicitNoWorkspace ? '' : (actionWorkspace || activeCanvas?.workspace || ''), actionNoWorkspace: creationType === 'action' && !effectiveFolder ? true : undefined, contextRelations: [...pendingContextRelations], execution: creationType === 'action' ? { activityCollapsed: true, events: [] } : undefined,
      modelValue: creationType === 'conversation' ? model : null,
      contextExclusions: [...excludedContextIds],
    };
    const compareCards = (() => {
      if (!(compareMode && variantB && creationType === 'action')) return [next];
      const group = `cmp-${Date.now()}`;
      return [
        { ...next, id: `${id}-a`, compareGroup: group, variant: 'A', actionIsolated: true },
        { ...next, id: `${id}-b`, y: next.y + 230, model: AGENT_LABELS[variantB.runner], actionRunner: variantB.runner, actionPlanFirst: planFirst && variantB.runner !== 'deepseek', actionOptions: variantB.settings[variantB.runner], compareGroup: group, variant: 'B', actionIsolated: true },
      ];
    })();
    setNodes((items) => [...items, ...compareCards]);
    setCollapsedIds((current) => {
      if (!current.has(selected.id)) return current;
      const expanded = new Set(current);
      expanded.delete(selected.id);
      return expanded;
    });
    setNewNodeId(compareCards[0].id);
    if (nodeAnimationTimerRef.current) clearTimeout(nodeAnimationTimerRef.current);
    nodeAnimationTimerRef.current = window.setTimeout(() => setNewNodeId(null), 520);
    selectNode(compareCards[0].id);
    resetCompare();
    const extraRelations = [...pendingContextRelations];
    closeBranch();
    setDraft(''); setPiCompactFirst(false); setPendingPiFork(null);
    setAttachments([]);
    // Conversation branches deliberately start in "thinking" so the card can
    // communicate the connection phase.  Do not use that display status as a
    // dispatch guard: doing so created the card but never sent its request.
    if (next.type === 'action') {
      compareCards.forEach((card) => void approveAction(card, [...nodes, ...compareCards], activeCanvas));
    } else if (next.type === 'conversation') {
      await generateResponse(id, model, nodes, selected.id, text, next.attachments, next.contextExclusions, activeCanvasIdRef.current, extraRelations);
    }
  }

  function updateTaskNode(canvasId, id, updater) {
    if(discardedCanvasIdsRef.current.has(canvasId))return;
    if (activeCanvasIdRef.current === canvasId) {
      setNodesBackground((items) => items.map((item) => item.id === id ? updater(item) : item));
      return;
    }
    const previous = canvasWriteQueueRef.current.get(canvasId) || Promise.resolve();
    const next = previous.then(async () => {
      if(discardedCanvasIdsRef.current.has(canvasId))return;
      const state = canvasDraftsRef.current.get(canvasId)||await readCanvasState(canvasId);
      if (discardedCanvasIdsRef.current.has(canvasId)||!Array.isArray(state?.nodes)) return;
      const nextState={...state,nodes:state.nodes.map(item=>item.id===id?updater(item):item)};canvasDraftsRef.current.set(canvasId,nextState);
      if(autosavePolicyRef.current[canvasId]===true)await writeCanvasState(canvasId,nextState);
    }).catch((error) => console.error('Wonderful background task persistence failed', error));
    canvasWriteQueueRef.current.set(canvasId, next);
  }

  async function generateResponse(id, modelValue, sourceNodes, parentId, text, requestAttachments = [], contextExclusions = [], taskCanvasId = activeCanvasIdRef.current, extraRelations = []) {
    const { cloud: profile, local: localProfile } = resolveModelProfile(modelValue, cloudProfiles, localProfiles);
    let heartbeat = null;
    let timeout = null;
    let timedOut = false;
    try {
      updateTaskNode(taskCanvasId, id, (item) => ({ ...item, status: 'queued', generationPhase: tr('请求已排队，正在准备上下文…',"Request queued…"), error: null }));
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      const live=activeCanvasIdRef.current===taskCanvasId?currentNodes():(canvasDraftsRef.current.get(taskCanvasId)||await readCanvasState(taskCanvasId))?.nodes;
      if(!live?.some(node=>node.id===id))return;
      const controller = new AbortController();
      generationRef.current.set(id, controller);
      const excluded = new Set(contextExclusions);
      const requestContext = contextPlan(sourceNodes, parentId, contextExclusions, extraRelations);
      const actualAttachments = contextAttachments(sourceNodes, parentId, requestAttachments, contextExclusions, extraRelations);
      const inheritedCount = requestContext.length;
      const startedAt = Date.now();
      const record = { id: `request-${startedAt}`, status: 'thinking', startedAt: new Date(startedAt).toISOString(), model: profile?.model || localProfile?.model || '', modelValue, provider: profile?.name || localProfile?.name || '', options: normalizeChatOptions(profile?.chatOptions || localProfile?.chatOptions || {}), prompt: text, attachments: actualAttachments.map((item) => ({ id: item.id, name: item.name, type: item.type, size: item.size })), context: requestContext.map(({ node, relation }) => ({ id: node.id, title: node.title, relation, type: node.type })), excludedIds: [...contextExclusions] };
      updateTaskNode(taskCanvasId, id, (item) => ({ ...item, status: 'thinking', generationPhase: tr(`正在整理 ${inheritedCount} 条上下文并连接模型…`,`Preparing ${inheritedCount} context nodes and connecting…`), error: null, requestRecord: record, requestHistory: [...(item.requestHistory?.length ? item.requestHistory : item.requestRecord ? [item.requestRecord] : []), record] }));
      heartbeat = window.setInterval(() => updateTaskNode(taskCanvasId, id, (item) => item.status === 'thinking' ? { ...item, generationPhase: tr(`模型正在思考，等待首个输出（${Math.max(1, Math.floor((Date.now() - startedAt) / 1000))} 秒）…`,`Waiting for first output (${Math.max(1, Math.floor((Date.now() - startedAt) / 1000))} seconds)…`) } : item), 1000);
      // Do not kill a model just because it is still reasoning. The visible
      // Stop button is the user's explicit cancellation control.
      let pendingToken = null, pendingThinking = '', streamRaf = null, streamTimer = null;
      const flushStream = () => {
        if (streamRaf !== null) { window.cancelAnimationFrame(streamRaf); streamRaf = null; }
        if (streamTimer !== null) { window.clearTimeout(streamTimer); streamTimer = null; }
        if (pendingToken === null && !pendingThinking) return;
        const nextContent = pendingToken, nextThinking = pendingThinking;
        pendingToken = null; pendingThinking = '';
        updateTaskNode(taskCanvasId, id, (item) => {
          const content = nextContent !== null ? nextContent : item.content;
          const thinking = nextThinking ? `${item.thinking || ''}${nextThinking}` : item.thinking;
          const streaming = Boolean(nextContent !== null || item.content);
          return {
            ...patchLatestRequest(item, {
              status: streaming ? 'streaming' : 'thinking',
              ...(nextContent !== null ? { firstTokenAt: item.requestRecord?.firstTokenAt || new Date().toISOString() } : {}),
            }),
            content,
            ...(nextThinking ? { thinking } : {}),
            status: streaming ? 'streaming' : 'thinking',
            generationPhase: streaming ? tr('模型正在逐字输出…',"Streaming response…") : tr('模型正在思考…',"Thinking…"),
          };
        });
      };
      const scheduleStream = () => {
        if (streamRaf !== null || streamTimer !== null) return;
        if (typeof document !== 'undefined' && document.hidden) streamTimer = window.setTimeout(flushStream, 60);
        else streamRaf = window.requestAnimationFrame(flushStream);
      };
      const onToken = (partial) => { pendingToken = partial; scheduleStream(); };
      const onThinking = (partial) => { pendingThinking += partial; scheduleStream(); };
      const messages = contextMessages(sourceNodes, parentId, text, requestAttachments, contextExclusions, extraRelations);
      if (!profile && !localProfile) throw new Error(tr('请先在设置 → 模型连接中添加并选择一个模型','Add and select a model in Settings → Model connections first'));
      if (profile && !profile.apiKey) throw new Error(tr(`尚未填写 ${profile.name} 的 API 密钥`,`Missing API key for ${profile.name}`));
      const chatOptions = normalizeChatOptions(profile?.chatOptions || localProfile?.chatOptions || {});
      let content;
      try {
        content = profile ? await streamCloud({ ...profile, messages, chatOptions, signal: controller.signal, onToken, onThinking }) : await streamOllama({ endpoint: localProfile.endpoint, model: localProfile.model, messages, chatOptions, signal: controller.signal, onToken, onThinking });
      } finally { flushStream(); }
      generationRef.current.delete(id);
      window.clearInterval(heartbeat); window.clearTimeout(timeout);
      updateTaskNode(taskCanvasId, id, (item) => ({ ...patchLatestRequest(item, { status: 'done', completedAt: new Date().toISOString(), durationMs: Date.now() - startedAt, outputChars: content.length }), content, status: 'done', generationPhase: null, model: profile?.model || localProfile?.model || '', error: null }));
    } catch (error) {
      generationRef.current.delete(id);
      window.clearInterval(heartbeat); window.clearTimeout(timeout);
      const message = timedOut ? tr('等待模型首个输出超过 90 秒；已保留上下文但主动停止。请检查模型负载或减少上下文。',"No output after 90 seconds. Request stopped; check model load or reduce context.") : error.name === 'AbortError' ? tr('生成已由你停止。',"Generation stopped by you.") : systemText(error.message);
      updateTaskNode(taskCanvasId, id, (item) => ({ ...patchLatestRequest(item, { status: error.name === 'AbortError' ? 'stopped' : 'failed', completedAt: new Date().toISOString(), durationMs: item.requestRecord?.startedAt ? Date.now() - new Date(item.requestRecord.startedAt).getTime() : undefined, error: message }), content: timedOut ? message : error.name === 'AbortError' ? (item.content || tr('生成已由你停止。',"Generation stopped by you.")) : tr(`${message}。请在设置中检查对应的模型连接。`,`${message}. Check the model connection in Settings.`), status: error.name === 'AbortError' && !timedOut ? 'stopped' : 'failed', generationPhase: null, error: error.name === 'AbortError' && !timedOut ? null : message }));
    }
  }

  async function testOllama() {
    setOllamaStatus(tr('正在连接…',"Connecting…"));
    try {
      const models = await listOllamaModels(ollama.endpoint);
      setOllamaStatus(models.length ? tr(`已连接 · 检测到 ${models.length} 个模型`,`Connected · ${models.length} models detected`) : tr('已连接 · 尚未安装模型',"Connected · No models installed"));
      if (models.length && !models.includes(ollama.model)) updateActiveLocal({ model: models[0] });
    } catch (error) { setOllamaStatus(error.message); }
  }

  async function addAttachmentFiles(fileList, { appendToComposer = true } = {}) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    const readAsDataUrl = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
    const compactImage = (file) => new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        const maxEdge = 1920;
        const scale = Math.min(1, maxEdge / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => {
          if (!blob) { reject(new Error(tr('图片处理失败',"Image processing failed"))); return; }
          const reader = new FileReader();
          reader.onload = () => resolve({ dataUrl: reader.result, size: blob.size, type: blob.type });
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        }, 'image/webp', .84);
      };
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error(tr(`无法读取图片 ${file.name}`,`Cannot read image ${file.name}`))); };
      image.src = url;
    });
    const next = [];
    for (const file of files) {
      const item = { id: `attachment-${Date.now()}-${next.length}`, name: file.name, type: file.type || 'application/octet-stream', size: file.size, sourcePath: window.wonderfulWindow?.filePath?.(file) || '' };
      if (file.type.startsWith('image/') && file.size <= 20 * 1024 * 1024) {
        const compacted = await compactImage(file);
        item.dataUrl = compacted.dataUrl; item.size = compacted.size; item.type = compacted.type;
      }
      else if ((file.type.startsWith('text/') || /\.(js|ts|jsx|tsx|py|java|c|cpp|css|html|json|md|yaml|yml|sh|sql)$/i.test(file.name)) && file.size <= 300 * 1024) item.text = await file.text();
      else if (file.size <= 30 * 1024 * 1024) item.dataUrl = await readAsDataUrl(file);
      next.push(item);
    }
    if (appendToComposer) setAttachments((current) => [...current, ...next]);
    return next;
  }

  function isFileDrag(event) {
    return Array.from(event.dataTransfer?.types || []).includes('Files');
  }

  function canvasPointFromEvent(event) {
    const rect = canvasRef.current?.getBoundingClientRect();
    const current = targetViewportRef.current;
    if (!rect) return { x: 220, y: 220 };
    return {
      x: Math.round((event.clientX - rect.left - current.x) / current.zoom - 150),
      y: Math.round((event.clientY - rect.top - current.y) / current.zoom - 72),
    };
  }

  function handleCanvasDragEnter(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    canvasFileDragDepthRef.current += 1;
    setCanvasFileDragActive(true);
  }

  function handleCanvasDragOver(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleCanvasDragLeave(event) {
    if (!isFileDrag(event)) return;
    canvasFileDragDepthRef.current = Math.max(0, canvasFileDragDepthRef.current - 1);
    if (!canvasFileDragDepthRef.current) setCanvasFileDragActive(false);
  }

  async function handleCanvasDrop(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    canvasFileDragDepthRef.current = 0;
    setCanvasFileDragActive(false);
    const files = [...(event.dataTransfer?.files || [])];
    if (!files.length) return;
    try {
      const attachmentsForNode = await addAttachmentFiles(files, { appendToComposer: false });
      if (!attachmentsForNode.length) return;
      const point = canvasPointFromEvent(event);
      const label = attachmentsForNode.length === 1 ? attachmentsForNode[0].name : tr(`已拖放 ${attachmentsForNode.length} 个文件`,`Dropped ${attachmentsForNode.length} files`);
      const created = {
        id: `drop-${Date.now()}`,
        parentId: null,
        type: 'thought',
        author: tr('你',"You"),
        model: tr('手动输入',"Manual input"),
        title: label,
        content: tr(`已拖放 ${attachmentsForNode.length} 个文件。可双击此卡片补充说明，或从加号继续向 AI 提问。`,`Dropped ${attachmentsForNode.length} files. Double-click to add details, or use + to ask AI.`),
        prompt: null,
        attachments: attachmentsForNode,
        x: Math.max(20, point.x),
        y: Math.max(20, point.y),
        status: 'done',
      };
      setNodes((items) => [...items, created]);
      setSelectedId(created.id);
      setSelectedIds(new Set([created.id]));
      setInspectorOpen(inspectorPinnedRef.current);
      setInspectorClosing(false);
      setNewNodeId(created.id);
      if (nodeAnimationTimerRef.current) clearTimeout(nodeAnimationTimerRef.current);
      nodeAnimationTimerRef.current = window.setTimeout(() => setNewNodeId(null), 520);
      notify(tr(`已在画布中添加 ${attachmentsForNode.length} 个文件。`,`Added ${attachmentsForNode.length} files to canvas`));
    } catch (error) {
      setStorageWarning(tr(`拖放文件失败：${error.message || '无法读取文件'}`,`Operation failed: ${error.message || '无法读取文件'}`));
    }
  }

  function handleComposerDragEnter(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    composerFileDragDepthRef.current += 1;
    setComposerFileDragActive(true);
  }

  function handleComposerDragOver(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  }

  function handleComposerDragLeave(event) {
    if (!isFileDrag(event)) return;
    event.stopPropagation();
    composerFileDragDepthRef.current = Math.max(0, composerFileDragDepthRef.current - 1);
    if (!composerFileDragDepthRef.current) setComposerFileDragActive(false);
  }

  async function handleComposerDrop(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    composerFileDragDepthRef.current = 0;
    setComposerFileDragActive(false);
    try {
      const next = await addAttachmentFiles(event.dataTransfer?.files || []);
      if (next?.length) notify(tr(`已添加 ${next.length} 个附件，发送后会一并交给 AI。`,`Added ${next.length} attachments. They will be sent with your message.`));
    } catch (error) {
      setStorageWarning(tr(`添加附件失败：${error.message || '无法读取文件'}`,`Operation failed: ${error.message || '无法读取文件'}`));
    }
  }

  async function addAttachments(event) {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    await addAttachmentFiles(files);
  }

  async function pasteQuickAttachments(files) {
    const canvasId=activeCanvasIdRef.current;
    const targetId=quickEditor?.id || editingNode || (selectedIds.size===1 && canEditCard(graph.byId.get(selectedId)) ? selectedId : null);
    const rect=canvasRef.current?.getBoundingClientRect(), v={...viewportRef.current};
    const point={x:((rect?.width||800)/2-v.x)/v.zoom,y:((rect?.height||600)/2-v.y)/v.zoom};
    try {
      const items=await addAttachmentFiles(files,{appendToComposer:false});
      if(!items?.length || activeCanvasIdRef.current!==canvasId)return;
      beginHistory();
      const target=currentNodes().find(n=>n.id===targetId && canEditCard(n));
      if(target){setNodes(current=>current.map(n=>n.id===targetId?{...n,manualHeight:undefined,attachments:[...(n.attachments||[]),...items]}:n));if(quickThought)setQuickEditor(current=>current?.id===target.id?{...current,created:false}:{id:target.id,value:target.content||(target.attachments?.some(item=>item.name===target.title)?'':target.title)||'',created:false,preserveTitle:!!target.content&&questionTitle(target.content)!==questionTitle(target.title)});}
      else {
        const node={...newThought(point,'',null,`paste-${crypto.randomUUID()}`),attachments:items,author:tr('你','You')};
        setNodes(current=>[...current,node]);setSelectedId(node.id);setSelectedIds(new Set([node.id]));setQuickEditor({id:node.id,value:'',created:false});
      }
      endHistory();setInspectorOpen(false);
    } catch(error){setStorageWarning(say('粘贴附件失败：','Could not paste attachments: ')+error.message);}
  }

  useEffect(() => {
    const onPaste = (event) => {
      if(canvasMenuOpen)return;
      const files = [...(event.clipboardData?.files || [])];
      if(files.length){
        if(event.target.closest?.('.settings-panel'))return;
        event.preventDefault();
        if(quickThought||editingNode){void pasteQuickAttachments(files);return;}
        if (!branchSource && !rootComposerOpen && nodes.length) setRootComposerOpen(true);
        void addAttachmentFiles(files);return;
      }
      if(event.target.closest?.('textarea,input,select,[contenteditable="true"]'))return;
      const copied=pastedCardNodes(event.clipboardData?.getData('text/plain')||'');
      if(copied){event.preventDefault();void pasteCopiedNodes(copied);}
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [quickThought,quickEditor,editingNode,selectedId,selectedIds,nodes,branchSource,rootComposerOpen,activeCanvasId,canvasMenuOpen]);

  useEffect(() => {
    // Dropping a file over a header, inspector, or other non-canvas area
    // must never navigate the Electron/web view away from the current canvas.
    const preventFileNavigation = (event) => {
      if (Array.from(event.dataTransfer?.types || []).includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', preventFileNavigation);
    window.addEventListener('drop', preventFileNavigation);
    return () => {
      window.removeEventListener('dragover', preventFileNavigation);
      window.removeEventListener('drop', preventFileNavigation);
    };
  }, []);

  function stopGeneration(id) {
    const local = generationRef.current.get(id);
    if (local) { local.abort(); return; }
    // Answers an external agent asked for are generated by the local server.
    if (typeof agentBridge === 'object' && agentBridge?.stop) void agentBridge.stop(id);
  }

  async function retryGeneration(node, overrideModel = node.modelValue || model) {
    if (!node?.prompt) return;
    setNodes((items) => items.map((item) => item.id === node.id ? { ...item, status: 'queued', generationPhase: tr('请求已排队，正在准备上下文…',"Request queued…"), error: null, content: node.prompt, modelValue: overrideModel } : item));
    await generateResponse(node.id, overrideModel, nodes.filter((item) => item.id !== node.id), node.parentId, node.prompt, node.attachments || [], node.contextExclusions || [], activeCanvasIdRef.current, node.contextRelations || []);
  }

  function addLibraryItemToInput(item) {
    setAttachments((current) => current.some((attachment) => attachment.id === item.id) ? current : [...current, { id: item.id, name: item.name, type: item.type, size: item.size, dataUrl: item.dataUrl, text: item.text }]);
    setLibraryOpen(false);
    setRootComposerClosing(false);
    setRootComposerOpen(true);
    notify(tr(`「${item.name}」已加入输入框，可直接继续提问。`,`“${item.name}” added to the composer`));
  }

  function removeLibraryItem(item) {
    setNodes((items) => items.map((node) => ({ ...node, attachments: (node.attachments || []).filter((attachment) => attachment.id !== item.id) })));
    setAttachments((items) => items.filter((attachment) => attachment.id !== item.id));
  }

  function openLibraryItem(item) {
    if (item.dataUrl) {
      if (window.wonderfulWindow?.openDataFile) {
        window.wonderfulWindow.openDataFile(item.name, item.dataUrl).catch(() => window.open(item.dataUrl, '_blank', 'noopener,noreferrer'));
      } else window.open(item.dataUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (item.text) {
      const url = URL.createObjectURL(new Blob([item.text], { type: item.type || 'text/plain' }));
      openExternalUrl(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  }

  function updateActiveCloud(patch) {
    setCloudProfiles((items) => items.map((profile) => profile.id === activeCloud.id ? { ...profile, ...patch } : profile));
  }

  function updateActiveLocal(patch) {
    setLocalProfiles((items) => items.map((profile) => profile.id === ollama.id ? { ...profile, ...patch } : profile));
  }

  function addLocalProfile() {
    const id = `local-${Date.now()}`;
    const profile = { ...DEFAULT_OLLAMA, id, name: tr(`本地模型 ${localProfiles.length + 1}`,`Local model ${localProfiles.length + 1}`), model: '' };
    setLocalProfiles((items) => [...items, profile]);
    setActiveLocalId(id);
    setModel(`local:${id}`);
    setOllamaStatus('');
  }

  function removeActiveLocal() {
    const remaining = localProfiles.filter((profile) => profile.id !== ollama.id);
    setLocalProfiles(remaining);
    setActiveLocalId(remaining[0]?.id || '');
    if (model === `local:${ollama.id}`) setModel(remaining[0] ? `local:${remaining[0].id}` : '');
    setOllamaStatus('');
  }

  function addCloudProfile() {
    const id = `cloud-${Date.now()}`;
    const profile = { ...DEFAULT_CLOUD, id, name: tr(`新模型 ${cloudProfiles.length + 1}`,`New model ${cloudProfiles.length + 1}`), model: '' };
    setCloudProfiles((items) => [...items, profile]);
    setActiveCloudId(id);
    setModel(`cloud:${id}`);
  }

  function removeActiveCloud() {
    const remaining = cloudProfiles.filter((profile) => profile.id !== activeCloud.id);
    setCloudProfiles(remaining);
    setActiveCloudId(remaining[0]?.id || '');
    if (model === `cloud:${activeCloud.id}`) setModel(remaining[0] ? `cloud:${remaining[0].id}` : '');
  }

  async function openWorkspaceDirectory(workspace = '') {
    try {
      const target = workspace || activeCanvas?.workspace || '';
      if (target && window.wonderfulWindow?.openPath) {
        await window.wonderfulWindow.openPath(target);
        return;
      }
      const response = await fetch(`${LOCAL_PROXY_URL}/open-directory`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || tr('无法打开工作目录',"Cannot open workspace"));
    } catch (error) { setStorageWarning(error.message); }
  }

  function startEditingNode(nodeToEdit = selected) {
    if (!nodeToEdit?.id) nodeToEdit = selected;
    if (!canEditCard(nodeToEdit)) return;
    if (nodeToEdit.id !== selectedId) { setSelectedId(nodeToEdit.id); setSelectedIds(new Set([nodeToEdit.id])); }
    const card = worldRef.current?.querySelector(`.node[data-node-id="${CSS.escape(nodeToEdit.id)}"]`);
    setInlineEditSize(card ? { width: Math.max(280,card.offsetWidth), height: Math.max(240,card.offsetHeight) } : {width:280,height:240});
    setEditDraft({ title: nodeToEdit.title || '', prompt: nodeToEdit.prompt || '', content: nodeToEdit.type === 'thought' && sameText(nodeToEdit.content, nodeToEdit.title) ? '' : nodeToEdit.content || '', type: nodeToEdit.type, tags: (nodeToEdit.tags || []).join('，'), note: nodeToEdit.note || '', color: nodeToEdit.color || '' });
    setEditingNode(nodeToEdit.id);
    setInspectorTab('actions');
  }

  // A quick idea stores its sentence as both title and content; that copy is not a body the user wrote.
  function sameText(a, b) { const norm = (value) => String(value || '').trim().replace(/\s+/g, ' '); return norm(a) === norm(b); }

  function saveNodeEdit() {
    if (!canEditCard(selected)) return false;
    if(!editDraft.title.trim() && !editDraft.content.trim() && !selected.attachments?.length){setStorageWarning(say('请填写文字或添加附件。','Add text or an attachment.'));return false;}
    setNodes((items) => items.map((node) => node.id === selected.id ? { ...node, title: editDraft.title.trim() || questionTitle(editDraft.content), prompt: editDraft.type === 'conversation' ? editDraft.prompt.trim() || null : null, content: editDraft.content.trim(), type: editDraft.type, author: editDraft.type === 'thought' ? tr('你',"You") : editDraft.type === 'action' ? tr('执行代理',"Agent") : 'AI', model: editDraft.type === 'thought' ? null : editDraft.type === 'action' ? tr('本地 Codex',"Local Codex") : node.model || selectedCloud?.model || selectedLocal?.model || '', status: editDraft.type === 'action' && node.type !== 'action' ? 'approval' : editDraft.type === 'thought' ? 'done' : node.status, tags: editDraft.tags.split(/[，,]/).map((tag) => tag.trim()).filter(Boolean), note: editDraft.note.trim(), color: editDraft.color || '' } : node));
    setEditingNode(null);
    setInlineEditSize(null);
    return true;
  }

  function toggleAgent(id, on) {
    if (id === 'pi') return;
    setEnabledAgents((current) => on ? (current.includes(id) ? current : [...current, id]) : current.filter((item) => item !== id));
    if (on && !actionRunner) setActionRunner(id);
  }

  async function detectAgents() {
    if (PUBLIC_WEB) return;
    try {
      const response = await fetch(`${LOCAL_PROXY_URL}/agents/detect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pi: agentSettings.pi?.command || '',
          antigravity: agentSettings.antigravity?.command || '',
          cursor: agentSettings.cursor?.command || '',
        }),
      });
      if (response.ok) setAgentDetection(await response.json());
    } catch { setAgentDetection({}); }
  }

  async function loadWorkspaceConfig() {
    if (PUBLIC_WEB) return;
    try {
      const response = await fetch(`${LOCAL_PROXY_URL}/agents/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (response.ok) setWorkspaceConfig(await response.json());
    } catch {}
  }

  // Returns an error message, or '' when the folder was saved.
  async function saveDefaultWorkspace(folder) {
    try {
      const response = await fetch(`${LOCAL_PROXY_URL}/agents/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ defaultWorkspace: folder }) });
      const result = await response.json();
      if (!response.ok) return systemText(result.error || String(response.status));
      setWorkspaceConfig(result);
      return '';
    } catch (error) { return error.message; }
  }

  async function pickDefaultWorkspace() {
    try {
      let folder = '';
      if (typeof window.wonderfulWindow?.pickDirectory === 'function') folder = await window.wonderfulWindow.pickDirectory();
      else {
        const response = await fetch(`${LOCAL_PROXY_URL}/pick-directory`, { method: 'POST' });
        const result = await response.json(); if (!response.ok) return systemText(result.error || '');
        folder = result.path || '';
      }
      return folder ? await saveDefaultWorkspace(folder) : '';
    } catch (error) { return error.message; }
  }

  async function loadPiInfo() {
    if (PUBLIC_WEB) return;
    await syncPiProviders();
    try {
      const response = await fetch(`${LOCAL_PROXY_URL}/agents/pi/models`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command: agentSettings.pi?.command || '' }) });
      const result = await response.json();
      setPiInfo(response.ok ? result : { error: result.error || String(response.status) });
    } catch (error) { setPiInfo({ error: error.message }); }
    try {
      const response = await fetch(`${LOCAL_PROXY_URL}/agents/pi/resources`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (response.ok) setPiResources(await response.json());
    } catch {}
  }

  function openAgentSettings() {
    setSettingsSection('agents');
    openSettings();
  }

  function openSettings() {
    closeTransientPopovers();
    setCanvasMenuOpen(false); setSearchOpen(false); setLibraryOpen(false);
    if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
    setSettingsClosing(false);
    setSettingsOpen(true);
  }

  function closeSettings() {
    if (!settingsOpen || settingsClosing) return;
    setSettingsClosing(true);
    settingsTimerRef.current = window.setTimeout(() => {
      setSettingsOpen(false);
      setSettingsClosing(false);
      settingsTimerRef.current = null;
    }, 220);
  }

  function exportProject() {
    const payload = { format: 'branchspace-wdf', version: 1, exportedAt: new Date().toISOString(), nodes, collapsedIds: [...collapsedIds], viewport: targetViewportRef.current };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/x-branchspace-wdf' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `wonderful-${new Date().toISOString().slice(0, 10)}.wdf`;
    anchor.click();
    URL.revokeObjectURL(url);
    setProjectStatus(tr('项目文件已导出',"Project exported"));
  }

  async function importProject(event) {
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    const originId=activeCanvasId, token=++transitionRequestRef.current;
    try {
      const payload=normalizeWdf(JSON.parse(await file.text()));
      if(token!==transitionRequestRef.current)return;
      await persistCurrentCanvas();
      const id=`canvas-${crypto.randomUUID()}`,now=new Date().toISOString();
      const canvas={id,name:file.name.replace(/\.wdf$/i,''),createdAt:now,updatedAt:now,temporary:false};
      await writeCanvasState(id,payload);
      if(token!==transitionRequestRef.current || activeCanvasIdRef.current!==originId)return;
      setCanvases(items=>[...items,canvas]);
      activeCanvasIdRef.current=id;setActiveCanvasId(id);replaceNodes(payload.nodes,id);
      setSelectedId(null);setSelectedIds(new Set());setCollapsedIds(new Set(payload.collapsedIds));
      stopZoomAnimation();targetViewportRef.current=payload.viewport;commitViewport(payload.viewport);
      setRootComposerOpen(false);setInspectorOpen(false);setCanvasMenuOpen(false);
      setProjectStatus(say(`已在新画布打开 ${payload.nodes.length} 个节点；原画布已保留。`,`Opened ${payload.nodes.length} nodes in a new canvas; original preserved.`));
    } catch(error){setProjectStatus(say('导入失败：','Import failed: ')+error.message);}
  }

  async function generateMindMapSuggestions(node = selected, mode = mindMapState.mode || 'questions') {
    if (!node) return;
    const { cloud: profile, local: localProfile } = resolveModelProfile(model, cloudProfiles, localProfiles);
    const modes = { questions: '值得继续追问的问题', ideas: '可行的新想法或发散方向', counterpoints: '需要反驳、验证或警惕的角度', actions: '下一步可执行的行动' };
    const prompt = `围绕节点「${node.title}」扩展思维导图，类型是「${modes[mode] || modes.questions}」。只返回 3 到 6 条简洁的子节点标题，每行一条，不要编号、解释或 Markdown。`;
    setMindMapState({ nodeId: node.id, status: tr('AI 正在生成候选分支…',"AI is generating candidate branches…"), suggestions: [], selected: [], mode });
    let buffer = '';
    try {
      if (!profile && !localProfile) throw new Error(tr('请先在设置 → 模型连接中添加并选择一个模型','Add and select a model in Settings → Model connections first'));
      if (profile && !profile.apiKey) throw new Error(tr(`尚未填写 ${profile.name} 的 API 密钥`,`Missing API key for ${profile.name}`));
      const messages = contextMessages(nodes, node.id, prompt, [], []);
      const chatOptions = normalizeChatOptions(profile?.chatOptions || localProfile?.chatOptions || {});
      const answer = profile
        ? await streamCloud({ ...profile, messages, chatOptions, onToken: (text) => { buffer = text; setMindMapState((current) => ({ ...current, status: tr('正在整理候选节点…',"Organizing candidate nodes…") })); } })
        : await streamOllama({ endpoint: localProfile.endpoint, model: localProfile.model, messages, chatOptions, onToken: (text) => { buffer = text; setMindMapState((current) => ({ ...current, status: tr('正在整理候选节点…',"Organizing candidate nodes…") })); } });
      const suggestions = (answer || buffer).split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.、)\s])\s*/, '').trim()).filter(Boolean).filter((line, index, lines) => lines.indexOf(line) === index).slice(0, 6);
      if (!suggestions.length) throw new Error(tr('模型没有返回可用的节点标题',"No usable node titles returned"));
      setMindMapState({ nodeId: node.id, status: tr('候选分支已生成：可保留、取消选择或全部丢弃',"Candidates ready: select, deselect, or discard them"), suggestions, selected: suggestions, mode });
    } catch (error) { setMindMapState({ nodeId: node.id, status: tr(`生成失败：${error.message}`,`Operation failed: ${error.message}`), suggestions: [], selected: [], mode }); }
  }

  function addMindMapSuggestions() {
    const parent = nodes.find((node) => node.id === mindMapState.nodeId);
    if (!parent || !mindMapState.selected.length) return;
    const parentSize = nodeSizes.get(parent.id) || { width: parent.manualWidth || 224, height: parent.manualHeight || 110 };
    const created = mindMapState.selected.map((title, index) => ({
      id: `map-${Date.now()}-${index}`, parentId: parent.id, type: 'thought', author: tr('你',"You"), model: null,
      title, content: title, prompt: null, attachments: [], status: 'done',
      x: parent.x + parentSize.width + 100, y: parent.y + (index - (mindMapState.suggestions.length - 1) / 2) * 142,
    }));
    setNodes((items) => [...items, ...created]);
    setCollapsedIds((current) => { const next = new Set(current); next.delete(parent.id); return next; });
    setNewNodeId(created[0]?.id || null);
    window.setTimeout(() => setNewNodeId(null), 520);
    setMindMapState({ nodeId: null, status: '', suggestions: [], selected: [], mode: 'questions' });
    notify(tr(`已加入 ${created.length} 个 AI 扩展节点。`,`Added ${created.length} AI nodes`));
  }

  function startBranch(node, options = {}) {
    if(quickThought){const size=nodeSizes.get(node.id)||{width:224,height:110};createQuickIdea({x:node.x+size.width+160,y:node.y+55},[node.id]);return;}
    if (branchingFrom === node.id) {
      closeBranch();
      return;
    }
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    setComposerClosing(false);
    selectNode(node.id);
    setBranchingFrom(node.id);
    setExcludedContextIds(new Set()); setContextInspectorOpen(false);
    if (!options.preservePendingContext) setPendingContextRelations([]);
    window.requestAnimationFrame(() => document.querySelector('.composer textarea')?.focus());
  }

  function closeBranch() {
    if (!branchingFrom || composerClosing) return;
    setPendingPiFork(null);
    setComposerClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setBranchingFrom(null);
      setExcludedContextIds(new Set()); setContextInspectorOpen(false); setPendingContextRelations([]);
      setComposerClosing(false);
      closeTimerRef.current = null;
    }, 230);
  }

  // Follows one agent job until it settles, mirroring its events/approvals/changes onto the card. Also used to
  // pick a run back up after the page was reloaded while it was still going.
  async function followAgentJob({ canvasId, actionId, jobId, runner, task, initial = null, inheritedIds = [], workspace = '', forkedFrom = '' }) {
    const runnerName = AGENT_LABELS[runner] || runner;
    followedJobsRef.current.add(jobId);
    try {
      let result = initial;
      if (!result) {
        const first = await fetch(`${LOCAL_PROXY_URL}/agent/status?id=${encodeURIComponent(jobId)}`);
        result = await first.json();
        if (!first.ok) throw new Error(result.error);
      }
      let announcedApproval = '', lastFingerprint = '';
      const stream = result.status === 'running' ? openJobStream(LOCAL_PROXY_URL, jobId) : null;
      try {
      while (result.status === 'running') {
        if (result.pending?.[0]?.id && result.pending[0].id !== announcedApproval) { announcedApproval = result.pending[0].id; notify(tr(`${runnerName} 正在等待你的批准。`, `${runnerName} is waiting for your approval.`)); desktopNotify(tr('需要你的批准', 'Approval needed'), `${runnerName} · ${result.pending[0].tool}`, actionId); }
        const lastEv = result.events?.[result.events.length - 1];
        const fingerprint = typeof result.rev === 'number'
          ? `${result.rev}:${result.status}`
          : JSON.stringify([
              result.status, result.canSteer === true,
              (result.pending || []).map((p) => p.id),
              result.events?.length || 0, lastEv?.id || '', lastEv?.text?.length || 0, lastEv?.output?.length || 0,
              result.terminal?.length || 0, result.artifacts?.length || 0,
              result.before?.status || '', result.after?.status || '',
              result.changes?.files?.length || 0, result.changes?.applied || false, result.changes?.rolledBack || false,
              result.usage?.input || 0, result.usage?.output || 0, result.usage?.cost || 0, result.usage?.context?.percent ?? '',
              JSON.stringify(result.extensionStatus || null), JSON.stringify(result.extensionWidgets || null),
            ]);
        if (fingerprint !== lastFingerprint) {
          lastFingerprint = fingerprint;
          updateTaskNode(canvasId, actionId, (node) => ({ ...node, execution: { ...(node.execution || {}), jobId, runner, pending: result.pending || [], extensionStatus: result.extensionStatus || null, extensionWidgets: result.extensionWidgets || null, canSteer: result.canSteer === true, events: result.events || [], terminal: result.terminal || '', before: result.before, after: result.after, artifacts: result.artifacts || [], changes: result.changes || null, usage: result.usage || null, startedAt: result.startedAt, inheritedNodeIds: inheritedIds, forkedFrom, workspace } }));
        }
        result = await stream.next();
      }
      } finally { stream?.close(); }
      const finalStatus = result.status === 'done' ? 'done' : result.status === 'stopped' ? 'stopped' : 'failed';
      if (finalStatus !== 'stopped') desktopNotify(finalStatus === 'done' ? tr('任务已完成', 'Task finished') : tr('任务失败', 'Task failed'), `${runnerName} · ${task.slice(0, 80)}`, actionId);
      updateTaskNode(canvasId, actionId, (node) => ({ ...node, status: finalStatus, content: result.output ? `${task}\n\n---\n\n**${tr(`${runnerName} 执行结果`,`${runnerName} execution results`)}**\n\n${result.output}` : node.content, error: result.error || null, execution: { ...(node.execution || {}), jobId, runner, pending: [], canSteer: false, sessionId: result.sessionId || '', forkedFrom, completedAt: result.completedAt, events: result.events || [], terminal: result.terminal || '', before: result.before, after: result.after, artifacts: result.artifacts || [], changes: result.changes || null, usage: result.usage || null, startedAt: result.startedAt, inheritedNodeIds: inheritedIds, workspace, output: result.output } }));
    } finally { followedJobsRef.current.delete(jobId); }
  }

  // A card still marked "running" after a reload has lost its poller: pick the job up again, or say it is gone.
  useEffect(() => {
    if (PUBLIC_WEB) return;
    const canvasId = activeCanvasIdRef.current;
    for (const node of nodes) {
      const jobId = node.execution?.jobId;
      if (node.type !== 'action' || node.status !== 'running' || !jobId || followedJobsRef.current.has(jobId)) continue;
      const task = node.content.split('\n\n---\n\n')[0];
      void followAgentJob({ canvasId, actionId: node.id, jobId, runner: node.actionRunner || node.execution.runner || 'codex', task, inheritedIds: node.execution.inheritedNodeIds || [], workspace: node.execution.workspace || '', forkedFrom: node.execution.forkedFrom || '' })
        .catch(() => updateTaskNode(canvasId, node.id, (item) => ({ ...item, status: 'failed', error: tr('找不到这次运行（后端可能已重启），无法继续跟踪。', 'This run could not be found (the backend may have restarted), so it can no longer be followed.'), execution: { ...(item.execution || {}), pending: [], canSteer: false } })));
    }
  }, [nodes]);

  async function approveAction(actionNode = selected, sourceNodes = nodes, canvasSnapshot = activeCanvas) {
    if(PUBLIC_WEB){notify(say('公开版不执行本地行动。','Local actions are unavailable on the public web.'));return;}
    if (actionNode?.type !== 'action') return;
    const actionId = actionNode.id;
    const task = actionNode.content.split('\n\n---\n\n')[0];
    const excluded = new Set(actionNode.contextExclusions || []);
    // Actions share the same explicit context plan as conversations, including
    // temporary merge/reference context without mutating source nodes.
    const inherited = contextPlan(sourceNodes, actionNode.id, [...excluded], actionNode.contextRelations || []).map(({ node }) => node);
    // A Pi card branched from another Pi card continues a fork of that card's Pi session, so the
    // cards already inside that session are not sent again as pasted context.
    const piFork = (() => {
      // Sessions are opened by file, so isolated runs continue a session like any other.
      if ((actionNode.actionRunner || 'codex') !== 'pi') return null;
      const isPiRun = (node) => node?.type === 'action' && node.actionRunner === 'pi' && node.execution?.sessionId;
      let parent = sourceNodes.find((node) => node.id === actionNode.parentId);
      if (!isPiRun(parent) || excluded.has(parent.id)) return null;
      const covered = new Set([parent.id]);
      const sessionId = parent.execution.sessionId;
      for (let current = parent; ;) {
        const above = sourceNodes.find((node) => node.id === current.parentId);
        if (!isPiRun(above) || current.execution.forkedFrom !== above.execution.sessionId) break;
        covered.add(above.id); current = above;
      }
      return { sessionId, covered };
    })();
    const context = inherited.filter((node) => !piFork?.covered.has(node.id)).map((node, index) => {
      const label = node.type === 'thought' ? '用户想法' : node.type === 'conversation' ? '对话节点' : '行动记录';
      const question = node.prompt ? `\n用户问题：${node.prompt}` : '';
      return `[${index + 1}] ${label}「${node.title}」${question}\n内容：${node.content}`;
    }).join('\n\n');
    const inheritedAttachments = inherited.flatMap((node) => node.attachments || []);
    const planning = actionNode.actionPlanFirst === true && !actionNode.planApproved;
    const slashCommand = (actionNode.actionRunner || 'codex') === 'pi' && /^\/[\w:.-]+/.test(task.trim());
    const planDirective = planning ? '\n\n【计划模式】这一轮只做只读分析：不要修改、创建或删除任何文件，也不要运行有副作用的命令。请先阅读相关文件，然后给出一份可执行的分步计划：每一步要做什么、会动哪些文件、有什么风险或需要确认的地方。用户确认后才会真正执行。' : '';
    const defaultPrompt = `${context ? `这是 Wendaflow 画布已经确认的上下文。必须先阅读并使用它；它不是可忽略的附注：\n\n${context}\n\n---\n\n` : ''}当前需要执行的任务：\n${task}${planDirective}\n\n请在最终答复中说明你实际使用了哪些上下文节点；如果上下文与任务冲突，优先说明冲突而不是静默忽略。`;
    // A Pi slash command (/skill:name …) only works at the very start of the message, so context follows it.
    const prompt = slashCommand ? `${task.trim()}${context ? `\n\n---\n以下是 Wendaflow 画布上的上下文，仅供参考：\n\n${context}` : ''}` : defaultPrompt;
    const runner = actionNode.actionRunner || 'codex';
    const runnerName = AGENT_LABELS[runner];
    const taskCanvasId = activeCanvasIdRef.current;
    setNodesBackground((items) => items.map((node) => node.id === actionId ? { ...node, status: 'running', model: runnerName, execution: { ...(node.execution || {}), activityCollapsed: node.execution?.activityCollapsed !== false, runner, events: [{ id: `context-${actionId}`, type: 'message', text: inherited.length ? tr(`已注入 ${inherited.length} 个上下文节点与 ${inheritedAttachments.length} 个附件。`,`Injected ${inherited.length} context nodes and ${inheritedAttachments.length} attachments.`) : tr('此任务从零开始，没有继承节点。',"Starting from scratch, without inherited nodes.") }], startedAt: new Date().toISOString() } } : node));
    try {
      const taskAttachments = [...inheritedAttachments, ...(actionNode.attachments || [])].filter((item) => item.dataUrl || item.sourcePath).map((item) => ({ name: item.name, type: item.type, dataUrl: item.dataUrl, sourcePath: item.sourcePath || '' }));
      const images = taskAttachments.filter((item) => item.dataUrl?.startsWith('data:image/'));
      const files = taskAttachments.filter((item) => !item.dataUrl?.startsWith('data:image/'));
      const actionHasNoWorkspace = actionNode.actionNoWorkspace === true;
      const runWorkspace = actionHasNoWorkspace ? '' : (actionNode.actionWorkspace || canvasSnapshot?.workspace || '');
      const response = await fetch(`${LOCAL_PROXY_URL}/agent/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ runner, prompt, images, files, workspace: runWorkspace, noWorkspace: actionHasNoWorkspace, isolate: actionNode.actionIsolated === true, ...(runner === 'pi' ? { piProviders: piProviderPayload } : {}), options: { ...(actionNode.actionOptions || agentSettings[runner]), ...(planning ? ({ pi: { permission: 'read', readOnly: true }, codex: { accessMode: 'read-only' }, claude: { permissionMode: 'plan' }, antigravity: { permissionMode: 'plan' }, cursor: { permissionMode: 'plan' } }[runner] || {}) : {}), ...(piFork ? { parentSession: piFork.sessionId } : {}), ...(runner === 'pi' && /^!\S/.test(task.trim()) ? { bashCommand: task.trim().slice(1) } : {}) } }) });
      let result = await response.json();
      if (!response.ok) throw new Error(result.error || tr(`Codex 返回 ${response.status}`,`Codex returned ${response.status}`));
      const jobId = result.id;
      const live=activeCanvasIdRef.current===taskCanvasId?currentNodes():(canvasDraftsRef.current.get(taskCanvasId)||await readCanvasState(taskCanvasId))?.nodes;
      if(!live?.some(node=>node.id===actionId && node.type==='action' && node.status==='running')){await stopAgentJob({execution:{jobId}});return;}
      await followAgentJob({ canvasId: taskCanvasId, actionId, jobId, runner, task, initial: result, inheritedIds: inherited.map((item) => item.id), workspace: runWorkspace, forkedFrom: piFork?.sessionId || '' });
    } catch (error) {
      updateTaskNode(taskCanvasId, actionId, (node) => ({ ...node, status: 'failed', content: `${task}\n\n---\n\n${tr(`${runnerName} 执行失败：${systemText(error.message)}`,`${runnerName} execution failed: ${systemText(error.message)}`)}`, error: error.message }));
    }
  }

  // A Pi session found on disk becomes a finished action card; branching from it then forks that very session.
  function importPiSession(detail) {
    const { session, events, output, prompt } = detail;
    const parent = selected && nodes.some((node) => node.id === selected.id) ? selected : null;
    const position = parent ? findBranchPosition(nodes, parent, nodeSizes) : rootPosition;
    const id = `import-${Date.now()}`;
    const runnerName = AGENT_LABELS.pi;
    const card = {
      id, parentId: parent?.id || null, type: 'action', author: tr('执行代理',"Agent"), model: runnerName,
      title: questionTitle(prompt, tr('新行动',"New action")),
      content: output ? `${prompt}\n\n---\n\n**${tr(`${runnerName} 执行结果`,`${runnerName} execution results`)}**\n\n${output}` : prompt,
      prompt: null, attachments: [], x: position.x, y: position.y, status: 'done',
      actionRunner: 'pi', actionOptions: JSON.parse(JSON.stringify(agentSettings.pi)), actionWorkspace: session.cwd || '', contextRelations: [], contextExclusions: [],
      execution: { activityCollapsed: true, runner: 'pi', imported: true, sessionId: session.id, forkedFrom: '', pending: [], canSteer: false, events, terminal: '', artifacts: [], inheritedNodeIds: [], workspace: session.cwd || '', output, completedAt: session.updatedAt },
    };
    setNodes((items) => [...items, card]);
    setNewNodeId(id); selectNode(id);
    if (nodeAnimationTimerRef.current) clearTimeout(nodeAnimationTimerRef.current);
    nodeAnimationTimerRef.current = window.setTimeout(() => setNewNodeId(null), 520);
    notify(tr('已导入 Pi 会话。从这张卡片分支，会接着这个会话继续。', 'Pi session imported. Branch from this card to continue that session.'));
  }

  // "Plan first" cards only analyse; this starts the real run as a branch that continues the same session.
  // steps: the plan steps the user kept on the card's checklist, or null to carry out the whole plan.
  function executePlan(node, steps = null) {
    const position = findBranchPosition(nodes, node, nodeSizes);
    const id = `node-${Date.now()}`;
    const text = steps?.length ? `${tr('只执行上面计划中的这些步骤，其余的不要做：', 'Carry out only these steps of the plan above, and skip the rest:')}\n${steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}` : tr('按上面的计划执行。', 'Carry out the plan above.');
    const child = { id, parentId: node.id, type: 'action', author: tr('执行代理', "Agent"), model: AGENT_LABELS[node.actionRunner], title: questionTitle(text, tr('新行动', "New action")), content: text, prompt: null, attachments: [], x: position.x, y: position.y, status: 'running', generationPhase: null, modelValue: null, actionRunner: node.actionRunner, actionOptions: node.actionOptions, actionWorkspace: node.actionNoWorkspace ? '' : (node.actionWorkspace || ''), actionNoWorkspace: node.actionNoWorkspace ? true : undefined, actionIsolated: node.actionIsolated === true, contextRelations: [], contextExclusions: [], execution: { activityCollapsed: true, events: [] } };
    setNodes((items) => [...items.map((item) => item.id === node.id ? { ...item, planApproved: true } : item), child]);
    setNewNodeId(id); selectNode(id);
    if (chatMode) setChatLeafId(id);
    if (nodeAnimationTimerRef.current) clearTimeout(nodeAnimationTimerRef.current);
    nodeAnimationTimerRef.current = window.setTimeout(() => setNewNodeId(null), 520);
    void approveAction(child, [...nodes, child], activeCanvas);
  }

  function applyAgentChanges(node, changes) {
    setNodes((items) => items.map((item) => item.id === node.id ? { ...item, execution: { ...(item.execution || {}), changes } } : item));
  }

  // answer: optional { value } or { cancelled: true } for a select, input or editor dialog from a Pi extension.
  async function respondAgentApproval(node, requestId, approved, always = false, answer = null) {
    const id = node.execution?.jobId;
    if (!id) return;
    await fetch(`${LOCAL_PROXY_URL}/agent/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, requestId, approved, always, ...(answer || {}) }) });
  }

  async function steerAgent(node, message, behavior) {
    const id = node.execution?.jobId;
    if (!id) throw new Error(tr('这个任务现在不能追加指令','This task cannot take an instruction right now'));
    const response = await fetch(`${LOCAL_PROXY_URL}/agent/steer`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, message, behavior }) });
    if (!response.ok) throw new Error(systemText((await response.json()).error || String(response.status)));
  }

  async function stopAgentJob(node) {
    const id = node.execution?.jobId;
    if (!id) return;
    await fetch(`${LOCAL_PROXY_URL}/agent/stop`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
  }

  async function openActionArtifact(artifact) {
    try {
      const localPath = localArtifactPath(artifact);
      if (localPath && window.wonderfulWindow?.openPath) {
        await window.wonderfulWindow.openPath(localPath);
        return;
      }
      if (artifact.jobId) {
        const result = await fetch(`${LOCAL_PROXY_URL}/agent/artifact/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ job: artifact.jobId, artifactId: artifact.id, path: artifact.localPath || '' }) });
        if (result.ok) return;
      }
      // Electron's shell.openPath is the reliable way to invoke the system
      // default program.  Download links alone merely open a browser tab.
      if (window.wonderfulWindow?.openDataFile && artifact.href) {
        const response = await fetch(artifact.href);
        if (!response.ok) throw new Error(tr('无法读取该产物文件',"Cannot read artifact file"));
        const blob = await response.blob();
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob);
        });
        await window.wonderfulWindow.openDataFile(artifact.name, dataUrl);
        return;
      }
      if (!artifact.href) throw new Error(tr('该产物没有可用的本地路径',"Artifact has no local path"));
      openExternalUrl(artifact.href);
    } catch (error) { setStorageWarning(error.message || tr('无法打开产物',"Cannot open artifact")); }
  }

  async function downloadActionArtifact(artifact) {
    try {
      const localPath = localArtifactPath(artifact);
      if (localPath && window.wonderfulWindow?.savePath) {
        await window.wonderfulWindow.savePath(localPath, artifact.name);
        return;
      }
      if (!artifact.href) throw new Error(tr('该产物没有可下载的数据',"Artifact has no downloadable data"));
      const response = await fetch(artifact.href);
      if (!response.ok) throw new Error(tr('无法读取该产物文件',"Cannot read artifact file"));
      const blob = await response.blob();
      if (window.wonderfulWindow?.saveDataFile) {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob);
        });
        await window.wonderfulWindow.saveDataFile(artifact.name, dataUrl);
        return;
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = artifact.name; anchor.click(); URL.revokeObjectURL(url);
    } catch (error) { setStorageWarning(error.message || tr('无法下载产物',"Cannot download artifact")); }
  }

  // Agent settings are remembered per working folder: the runner and any option changed in the composer for that folder.
  function settingsForFolder(folder) {
    const merged = JSON.parse(JSON.stringify(agentSettings));
    const saved = folderSettings[folder]?.settings || {};
    for (const id of Object.keys(saved)) merged[id] = { ...merged[id], ...saved[id] };
    return merged;
  }
  function rememberForFolder(folder, update) {
    setFolderSettings((current) => ({ ...current, [folder]: update(current[folder] || {}) }));
  }
  function forgetFolder(folder) {
    setFolderSettings((current) => { const next = { ...current }; delete next[folder]; return next; });
    setTaskAgentSettings(JSON.parse(JSON.stringify(agentSettings)));
  }
  useEffect(() => { try { localStorage.setItem('wendaflow-folder-settings', JSON.stringify(folderSettings)); } catch { /* storage blocked */ } }, [folderSettings]);
  useEffect(() => {
    if (!effectiveFolder) {
      setTaskAgentSettings(JSON.parse(JSON.stringify(agentSettings)));
      return;
    }
    setTaskAgentSettings(settingsForFolder(effectiveFolder));
    const savedRunner = folderSettings[effectiveFolder]?.runner;
    if (savedRunner && enabledAgents.includes(savedRunner)) setActionRunner(savedRunner);
  }, [effectiveFolder, folderSettings, agentSettings]);
  useEffect(() => {
    // Also loaded while the action composer is showing, so the folder chip can name the AGENTS.md Pi will read.
    if (nodeType !== 'action' || !effectiveFolder || PUBLIC_WEB) { setProjectInstructions([]); return undefined; }
    let cancelled = false;
    fetch(`${LOCAL_PROXY_URL}/agents/project-instructions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cwd: effectiveFolder }) })
      .then((response) => response.json()).then((result) => { if (!cancelled) setProjectInstructions(result.files || []); }).catch(() => { if (!cancelled) setProjectInstructions([]); });
    return () => { cancelled = true; };
  }, [nodeType, effectiveFolder]);

  const suggestProps = { enabled: nodeType === 'action' && !PUBLIC_WEB, commandsEnabled: actionRunner === 'pi', workspace: effectiveFolder, piCommand: agentSettings.pi?.command || '', tr };

  function renderModeSwitch() {
    const modes = [['conversation', copy.chat], ['thought', copy.idea], ['draw', tr('绘图','Draw')], ...(comfyPlugin.composerMode ? [comfyPlugin.composerMode] : []), ...(aiControlPlugin.composerMode ? [aiControlPlugin.composerMode] : []), ...(debatePlugin.composerMode ? [debatePlugin.composerMode] : []), ['action', copy.action]].filter(([value]) => !PUBLIC_WEB || value !== 'action');
    return <div className="segmented" data-seg style={{ '--seg-n': modes.length, '--seg-i': Math.max(0, modes.findIndex(([value]) => value === nodeType)) }}>{modes.map(([value, label]) => <button key={value} className={nodeType === value ? 'selected' : ''} onClick={() => setNodeType(value)}>{label}</button>)}</div>;
  }

  function placePanel(event, width) {
    const button = event.currentTarget; const host = button.closest('.inline-agent-config');
    const hostWidth = host?.offsetWidth || 0;
    const panelWidth = Math.min(width, hostWidth || width, Math.max(0, window.innerWidth - 24));
    let left = Math.max(0, Math.min(button.offsetLeft, Math.max(0, hostWidth - panelWidth)));
    if (host) {
      const rect = host.getBoundingClientRect();
      left = Math.max(12 - rect.left, Math.min(left, window.innerWidth - 12 - panelWidth - rect.left));
    }
    setPopLeft(Math.round(left));
  }

  function renderActionRunnerControls(contextSource = branchSource) {
    if (!enabledAgents.length) {
      return <button className="agent-setup-button" onClick={openAgentSettings}>{tr('配置执行器…','Set up an agent…')}</button>;
    }
    return <>
      {renderActionControls(contextSource)}
    </>;
  }

  // Pi-only header for the action composer: which Pi session this run continues and how full its context is.
  // branchSource is a snapshot from when the branch opened; read the card's current state instead.
  const liveCard = (source) => (source && nodes.find((node) => node.id === source.id)) || source;
  function renderPiSessionPills(snapshot) {
    if (nodeType !== 'action' || compareMode || PUBLIC_WEB) return null;
    const isPi = actionRunner === 'pi';
    const source = liveCard(snapshot);
    const continuing = isPi && source?.type === 'action' && source.actionRunner === 'pi' && source.execution?.sessionId;
    const folderName = effectiveFolder ? effectiveFolder.split(/[\\/]/).filter(Boolean).pop() || effectiveFolder : tr('无工作目录','No working folder');
    const instruction = isPi && effectiveFolder && piResources_run.contextFiles !== false ? projectInstructions.find((file) => file.scope !== 'global')?.name || '' : '';
    return <div className="pi-session-pills">
      <button type="button" className={`pi-pill folder${effectiveFolder ? '' : ' empty'}`} title={`${tr('工作目录','Working directory')}: ${effectiveFolder || tr('无工作目录 · 在独立空白空间运行','No working folder — runs in an isolated empty scratch space')}`} onClick={(event) => { event.stopPropagation(); setPopLeft(0); setActionOptionsOpen((value) => value === 'dir' ? false : 'dir'); }}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" /></svg>{folderName}{instruction && <em>· {instruction}</em>}</button>
      {isPi && pendingPiFork && source?.id === pendingPiFork.sourceId && <span className="pi-pill fork" title={pendingPiFork.text}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10M5 8c0-3 6-2 6-5M11 3v.01" /></svg>{tr('从会话中这句话之前分岔','Branching from before this message')}<button type="button" aria-label={tr('取消分岔点','Clear branch point')} onClick={() => setPendingPiFork(null)}>×</button></span>}
      {isPi && <span className="pi-pill" title={continuing ? tr('Pi 会从这张卡片的会话分岔继续，记得之前做过的事','Pi forks the session of this card and remembers what it did') : tr('Pi 会开一个新会话','Pi starts a new session')}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v6a3 3 0 0 0 3 3h3M5 3a1.5 1.5 0 1 0 0 .01M11 12a1.5 1.5 0 1 0 0 .01" /></svg>{continuing ? tr(`接着「${source.title}」的会话`, `Continues “${source.title}”`) : tr('新的 Pi 会话','New Pi session')}</span>}
    </div>;
  }

  // When the card being branched from is a Pi run still in progress, the composer steers it instead.
  function runningPiSource(snapshot) {
    const source = liveCard(snapshot);
    return nodeType === 'action' && source?.type === 'action' && source.actionRunner === 'pi' && source.status === 'running' && source.execution?.canSteer ? source : null;
  }
  async function sendToRunningPi(source, behavior) {
    const message = draft.trim();
    if (!message) return;
    try { await steerAgent(source, message, behavior); setDraft(''); notify(behavior === 'steer' ? tr('已送达，Pi 会在这一步之后看到','Sent; Pi sees it after the current step') : tr('已排队，Pi 做完当前任务后处理','Queued; Pi handles it after the current task')); }
    catch (error) { notify(error.message); }
  }
  function renderPiRunningStrip(source) {
    const running = runningPiSource(source);
    if (!running) return null;
    const steps = (running.execution?.events || []).filter((event) => event.type === 'command').length;
    const cost = running.execution?.usage?.cost;
    return <div className="pi-running-strip" role="status">
      <i aria-hidden="true" />
      <span>{tr(`Pi 正在运行「${running.title}」`, `Pi is running “${running.title}”`)}{steps ? ` · ${tr(`${steps} 次工具调用`, `${steps} tool calls`)}` : ''}{cost > 0 ? ` · $${cost.toFixed(cost >= 0.01 ? 3 : 4)}` : ''}</span>
      <button disabled={!draft.trim()} title={tr('在当前这一步的工具调用结束后、下一次思考前送达', "Delivered after the current step's tool calls, before the next thought")} onClick={() => void sendToRunningPi(running, 'steer')}>{tr('引导','Steer')} <kbd>⌘↵</kbd></button>
      <button disabled={!draft.trim()} title={tr('等任务做完之后再处理','Handled once the task is finished')} onClick={() => void sendToRunningPi(running, 'followUp')}>{tr('排队','Queue')} <kbd>↵</kbd></button>
      <button className="danger" onClick={() => void stopAgentJob(running)}>{tr('停止','Stop')}</button>
    </div>;
  }

  // The action composer's popover fades out instead of vanishing: remember which one was open for a moment.
  useEffect(() => {
    if (actionOptionsOpen) { lastPopRef.current = actionOptionsOpen; setClosingPop(null); return undefined; }
    if (!lastPopRef.current) return undefined;
    setClosingPop(lastPopRef.current); lastPopRef.current = null;
    const timer = window.setTimeout(() => setClosingPop(null), 150);
    return () => window.clearTimeout(timer);
  }, [actionOptionsOpen]);

  function renderActionControls(contextSource = branchSource) {
    // While comparing, the chips edit whichever variant (A = the normal composer state, B = its own copy) is selected.
    const onB = compareMode && activeVariant === 'B' && !!variantB;
    const runnerNow = onB ? variantB.runner : actionRunner;
    const settingsNow = onB ? variantB.settings : taskAgentSettings;
    const setRunnerNow = (value) => { if (onB) setVariantB((current) => ({ ...current, runner: value })); else { setActionRunner(value); if (effectiveFolder) rememberForFolder(effectiveFolder, (saved) => ({ ...saved, runner: value })); } };
    const updateVariantSetting = (runner, patch) => (onB ? setVariantB((current) => ({ ...current, settings: { ...current.settings, [runner]: { ...current.settings[runner], ...patch } } })) : updateAgentSetting(runner, patch));
    const options = settingsNow[runnerNow] || DEFAULT_AGENT_SETTINGS[runnerNow] || {};
    const runnerLabel = AGENT_LABELS[runnerNow] || runnerNow;
    const accessLabels = { 'read-only': tr('只读','Read only'), 'workspace-write': tr('工作区可写','Workspace write'), 'auto-review': tr('自动审查','Auto review'), 'full-access': tr('完全访问','Full access') };
    const reasoningLabels = { low:tr('低','Low'),medium:tr('中','Medium'),high:tr('高','High'),xhigh:tr('极高','XHigh'),max:tr('最高','Max') };
    const claudeModes = { default: tr('默认','Default'), plan: tr('计划模式','Plan mode'), acceptEdits: tr('自动接受编辑','Accept edits automatically'), bypassPermissions: tr('完全访问','Full access') };
    const agyModes = { auto: tr('自动','Auto'), 'accept-edits': tr('自动接受编辑','Accept edits'), plan: tr('规划（只读）','Plan (read-only)'), bypassPermissions: tr('完全访问','Full access') };
    const cursorModes = { default: tr('默认（完整工具）','Default (full tools)'), plan: tr('规划（只读）','Plan (read-only)'), ask: tr('问答（只读）','Ask (read-only)'), force: tr('强制允许命令','Force allow commands') };
    const cursorChipModes = { default: tr('默认','Default'), plan: tr('规划','Plan'), ask: tr('问答','Ask'), force: tr('强制','Force') };
    const agyChipModes = { auto: tr('自动','Auto'), 'accept-edits': tr('自动编辑','Accept edits'), plan: tr('规划','Plan'), bypassPermissions: tr('完全访问','Full access') };
    const piPermission = options.permission || (options.readOnly ? 'read' : 'full');
    const defaultModel = tr('默认模型','Default model');
    const chipPermission = runnerNow === 'codex' ? { label: accessLabels[options.accessMode] || accessLabels['workspace-write'], danger: options.accessMode === 'full-access' }
      : runnerNow === 'claude' ? { label: claudeModes[options.permissionMode] || options.permissionMode, danger: options.permissionMode === 'bypassPermissions' }
      : runnerNow === 'antigravity' ? { label: agyChipModes[options.permissionMode] || agyChipModes.auto, danger: options.permissionMode === 'bypassPermissions' }
      : runnerNow === 'cursor' ? { label: cursorChipModes[options.permissionMode] || cursorChipModes.default, danger: options.permissionMode === 'force' }
      : runnerNow === 'pi' ? { label: piPermission === 'read' ? tr('只读','Read only') : piPermission === 'ask' ? tr('执行前询问','Ask before acting') : tr('完全信任','Full trust'), danger: piPermission === 'full' }
      : { label: options.thinking ? tr('思考开启','Thinking on') : tr('直接执行','Direct execution'), danger: false };
    const chipModel = runnerNow === 'codex' ? `${options.model || defaultModel} · ${reasoningLabels[options.reasoning] || options.reasoning}`
      : runnerNow === 'antigravity' ? `${options.model || defaultModel}${options.effort ? ` · ${reasoningLabels[options.effort] || options.effort}` : ''}`
      : runnerNow === 'deepseek' ? (reasoningLabels[options.reasoning] || options.reasoning.toUpperCase())
      : runnerNow === 'pi' ? (() => { const level = options.thinking || (options.model ? '' : piInfo?.current?.thinkingLevel || ''); const label = level ? piEffortLevels(null, tr).find((item) => item.value === level)?.label : ''; return `${options.model || defaultModel}${label ? ` · ${tr('思考','Thinking')} ${label}` : ''}`; })()
      : (options.model || defaultModel);
    const effectiveDirectory = effectiveFolder;
    const chipDirectory = effectiveDirectory ? effectiveDirectory.split(/[\\/]/).filter(Boolean).pop() || effectiveDirectory : tr('无工作目录','No working folder');
    const popWidths = { runner: 312, dir: 340, perm: 300, model: 380, more: 340, add: 260 };
    const piLevel = runnerNow === 'pi' ? options.thinking || (options.model ? '' : piInfo?.current?.thinkingLevel || '') : '';
    const piEffort = piLevel ? piEffortLevels(null, tr).find((item) => item.value === piLevel)?.label || piLevel : '';
    const piModelName = runnerNow === 'pi' ? (options.model || (piInfo?.current?.id ? piInfo.current.id : defaultModel)) : '';
    const toggleOptions = (section, event) => {
      placePanel(event, popWidths[section]);
      setActionOptionsOpen((value) => value === section ? false : section);
    };
    const panel = actionOptionsOpen || closingPop;
    const panelTitle = panel === 'runner' ? runnerLabel : panel === 'dir' ? tr('工作目录','Working directory') : panel === 'perm' ? tr('权限','Permissions') : panel === 'more' ? tr('更多','More') : panel === 'add' ? tr('添加上下文','Add context') : tr('模型','Model');
    const instructionLabel = runnerNow === 'pi' && piResources_run.contextFiles !== false ? projectInstructions.find((file) => file.scope !== 'global')?.name || '' : '';
    const branchNow = liveCard(contextSource);
    const continuingPi = runnerNow === 'pi' && branchNow?.type === 'action' && branchNow.actionRunner === 'pi' && !!branchNow.execution?.sessionId;
    const permissionChoices = runnerNow === 'codex' ? [
        ['read-only', tr('只读分析','Read-only analysis'), false, tr('仅浏览和分析代码，不修改工作区文件','Inspect and analyze code without editing files')],
        ['workspace-write', tr('工作区可写','Workspace write'), false, tr('允许在当前工作区目录内修改文件','Allow file edits inside the active workspace folder')],
        ['auto-review', tr('自动审查并执行','Auto-review and execute'), false, tr('自动审查变更并在沙箱内直接执行','Automatically review changes and run inside sandbox')],
        ['full-access', tr('完全访问（跳过审批与沙箱）','Full access (skip approvals and sandbox)'), true, tr('跳过沙箱与单次审批，仅在信任目录使用','Skips sandbox and approvals; trusted folders only')],
      ]
      : runnerNow === 'claude' ? [
        ['default', claudeModes.default, false, tr('按 Claude Code 默认权限策略执行','Use Claude Code’s default permission policy')],
        ['plan', claudeModes.plan, false, tr('只读调研并给出修改计划，不直接写盘','Analyze read-only and propose a plan without writing files')],
        ['acceptEdits', claudeModes.acceptEdits, false, tr('自动应用文件编辑，减少重复确认','Apply file edits automatically with fewer prompts')],
        ['bypassPermissions', claudeModes.bypassPermissions, true, tr('跳过所有权限提示，直接运行工具与命令','Skip all permission prompts and run tools directly')],
      ]
      : runnerNow === 'antigravity' ? [
        ['auto', agyModes.auto, false, tr('自动判断何时直接执行或请求确认','Automatically decide when to run directly or ask')],
        ['accept-edits', agyModes['accept-edits'], false, tr('自动应用代码修改，高风险命令仍需确认','Apply code edits automatically while guarding risky commands')],
        ['plan', agyModes.plan, false, tr('只读分析并输出方案，不修改任何文件','Read-only analysis and planning without editing files')],
        ['bypassPermissions', tr('完全访问（跳过审批）','Full access (skip approvals)'), true, tr('跳过所有确认直接执行文件修改与命令','Skip all confirmations for edits and commands')],
      ]
      : runnerNow === 'cursor' ? [
        ['default', cursorModes.default, false, tr('允许读写工作区文件并按需调用开发工具','Read/write workspace files and run tools as needed')],
        ['plan', cursorModes.plan, false, tr('先分析与规划步骤，不改动磁盘文件','Plan steps first without modifying files on disk')],
        ['ask', cursorModes.ask, false, tr('仅读取代码并解答问题，不执行修改','Read code and answer questions without edits')],
        ['force', cursorModes.force, true, tr('自动批准终端命令，不再逐条询问','Auto-approve shell commands without asking')],
      ]
      : runnerNow === 'deepseek' ? [
        ['thinking', tr('思考开启','Thinking on'), false, tr('要求充分思考后再执行','Require extended thinking before execution')],
        ['direct', tr('直接执行','Direct execution'), false, tr('跳过额外思考步骤，更快直接执行','Skip extra thinking steps and execute directly')],
      ]
      : [
        ['ask', tr('执行前询问','Ask before acting'), false, tr('修改文件或运行命令前先征得你的同意','Asks you before editing files or running commands')],
        ['read', tr('只读（读取与搜索）','Read-only (read and search)'), false, tr('只能读取和搜索，不做任何修改','Can only read and search, never changes anything')],
        ['full', tr('完全信任','Full trust'), true, tr('不再询问，直接执行所有操作','Never asks, runs everything directly')],
      ];
    const permissionValue = runnerNow === 'codex' ? options.accessMode
      : (runnerNow === 'claude' || runnerNow === 'antigravity' || runnerNow === 'cursor') ? (options.permissionMode || (runnerNow === 'antigravity' ? 'auto' : 'default'))
      : runnerNow === 'deepseek' ? (options.thinking ? 'thinking' : 'direct')
      : piPermission;
    const choosePermission = (value) => {
      if (runnerNow === 'codex') updateVariantSetting('codex', { accessMode: value });
      else if (runnerNow === 'claude' || runnerNow === 'antigravity' || runnerNow === 'cursor') updateVariantSetting(runnerNow, { permissionMode: value });
      else if (runnerNow === 'deepseek') updateVariantSetting('deepseek', { thinking: value === 'thinking' });
      else updateVariantSetting('pi', { permission: value, readOnly: value === 'read' });
      setActionOptionsOpen(false);
    };
    const insertTrigger = (mark) => { setDraft((current) => `${current}${current && !/\s$/.test(current) ? ' ' : ''}${mark}`); setActionOptionsOpen(false); window.setTimeout(() => document.querySelector('.cm-composer-card textarea, .composer textarea')?.focus(), 0); };
    const contextPercent = continuingPi ? branchNow.execution?.usage?.context?.percent : null;
    const unifiedBar = !compareMode;
    const agyEffortLevels = runnerNow === 'antigravity' ? resolveRunnerEffortLevels('antigravity', agentModels.antigravity?.models, options.model) : [];
    const agyEffectiveEffort = agyEffortLevels.length ? (agyEffortLevels.includes(options.effort) ? options.effort : (agyEffortLevels.includes('high') ? 'high' : agyEffortLevels[agyEffortLevels.length - 1])) : '';
    const codexEffortLevels = runnerNow === 'codex' ? resolveRunnerEffortLevels('codex', agentModels.codex?.models, options.model) : [];
    const codexEffectiveEffort = codexEffortLevels.length ? (codexEffortLevels.includes(options.reasoning) ? options.reasoning : (codexEffortLevels.includes('high') ? 'high' : codexEffortLevels[codexEffortLevels.length - 1])) : '';
    const claudeEffort = runnerNow === 'claude' ? (options.effort || 'high') : '';
    const barModelName = runnerNow === 'pi' ? piModelName : runnerNow === 'deepseek' ? (reasoningLabels[options.reasoning] || options.reasoning.toUpperCase()) : (options.model || defaultModel);
    const barModelEffort = runnerNow === 'pi' ? piEffort
      : runnerNow === 'codex' ? (codexEffectiveEffort ? (reasoningLabels[codexEffectiveEffort] || codexEffectiveEffort) : '')
      : runnerNow === 'antigravity' ? (agyEffectiveEffort ? (reasoningLabels[agyEffectiveEffort] || agyEffectiveEffort) : '')
      : runnerNow === 'claude' ? (claudeEffort ? (reasoningLabels[claudeEffort] || claudeEffort) : '')
      : '';
    const formatRunnerItem = (id, isEnabled) => {
      const found = agentDetection?.[id];
      if (found?.installed) {
        if (id === 'pi' && piSignedOut) return { value: id, label: AGENT_LABELS[id], badge: tr('未登录', 'Not signed in'), tone: 'warn', version: found.version || '' };
        return {
          value: id,
          label: AGENT_LABELS[id],
          badge: isEnabled ? tr('已就绪', 'Ready') : tr('已检测', 'Detected'),
          tone: 'ok',
          version: found.version || '',
        };
      }
      if (agentDetection) {
        return { value: id, label: AGENT_LABELS[id], badge: agentDetection[id]?.appOnly ? tr('缺命令行版', 'CLI missing') : tr('未安装', 'Not installed'), tone: 'warn', version: '' };
      }
      return { value: id, label: AGENT_LABELS[id], badge: '', tone: '', version: '' };
    };
    const otherRunners = AGENT_IDS.filter((id) => !enabledAgents.includes(id));
    const runnerGroups = [
      { title: otherRunners.length ? tr('已启用', 'Enabled') : '', items: enabledAgents.map((id) => formatRunnerItem(id, true)) },
      ...(otherRunners.length ? [{ title: tr('更多可选执行器', 'More agents'), items: otherRunners.map((id) => formatRunnerItem(id, false)) }] : []),
    ];
    const favPrefix = `${runnerNow}::`;
    const runnerFavorites = new Set([...favoriteModels].filter((key) => key.startsWith(favPrefix)).map((key) => key.slice(favPrefix.length)));
    const toggleRunnerFavorite = (val) => toggleFavoriteModel(`${favPrefix}${val}`);
    const setRunnerDefaultModel = (runnerId, modelId) => {
      setAgentSettings((all) => ({ ...all, [runnerId]: { ...all[runnerId], model: modelId } }));
      notify(tr('已设为新任务的默认模型', 'Set as the default model for new tasks'));
    };
    return <div className={`inline-agent-config ${unifiedBar ? 'pi-bar' : ''}`}>
      {unifiedBar ? <div className="agent-chips">
        <button className={`agent-chip add ${panel === 'add' ? 'active' : ''}`} title={tr('添加上下文','Add context')} aria-label={tr('添加上下文','Add context')} onClick={(event) => toggleOptions('add', event)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg></button>
        <button className={`agent-chip quiet runner-switch ${panel === 'runner' ? 'active' : ''}`} title={tr('执行器','Agent')} onClick={(event) => toggleOptions('runner', event)}><RunnerMark id={runnerNow} size="xs" /><span>{runnerLabel}</span><i>⌄</i></button>
        {runnerNow === 'pi' && piSignedOut ? <button className="agent-chip pi-signin" onClick={() => { setActionOptionsOpen(false); setPiLoginOpen(true); }}>{tr('登录 Pi','Sign in to Pi')}</button> : <button className={`agent-chip model-pill ${panel === 'model' ? 'active' : ''}`} title={tr('模型与思考强度','Model and thinking level')} onClick={(event) => toggleOptions('model', event)}><span className="model-name">{barModelName}</span>{barModelEffort && <b className="model-effort">{barModelEffort}</b>}<i>⌄</i></button>}
        <span className="chip-spacer" />
        {Number.isFinite(contextPercent) && <span className={`context-ring ${contextPercent >= 80 ? 'warn' : ''}`} title={tr('这个会话已用的上下文窗口；快满时可在“更多”里先压缩','Context window used by this session; compact it from More when it gets full')} style={{ '--p': `${Math.min(100, Math.max(0, contextPercent))}%` }}><i aria-hidden="true" />{Math.round(contextPercent)}%</span>}
        <button className={`agent-chip quiet perm ${chipPermission.danger ? 'danger' : ''} ${panel === 'perm' ? 'active' : ''}`} title={tr('权限','Permissions')} onClick={(event) => toggleOptions('perm', event)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 13 3.6v3.7c0 3-2 5.3-5 6.9-3-1.6-5-3.9-5-6.9V3.6z" /></svg><span>{chipPermission.label}</span><i>⌄</i></button>
        {runnerNow !== 'deepseek' && <button className={`agent-chip quiet icon plan ${planFirst ? 'active' : ''}`} title={tr('先只读分析并给出计划，你确认后再执行','Analyze read-only and propose a plan first; run it only after you confirm')} aria-pressed={planFirst} aria-label={tr('先出计划','Plan first')} onClick={() => setPlanFirst((value) => !value)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4h10M3 8h10M3 12h6" /></svg></button>}
        <button className={`agent-chip quiet icon more ${panel === 'more' || isolateRun || (runnerNow === 'pi' && (piCompactFirst || Object.values(piResources_run).includes(false))) ? 'active' : ''}`} title={tr('更多','More')} aria-label={tr('更多','More')} onClick={(event) => toggleOptions('more', event)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h.01M8 8h.01M12.5 8h.01" /></svg></button>
      </div> : <div className="agent-chips">
        {compareMode && <div className="variant-tabs" role="tablist" aria-label={tr('对比方案','Variants')}>{['A', 'B'].map((key) => <button key={key} role="tab" aria-selected={activeVariant === key} className={activeVariant === key ? 'selected' : ''} onClick={() => { setActiveVariant(key); setActionOptionsOpen(false); }}>{key}</button>)}</div>}
        <button className={`agent-chip runner ${panel === 'runner' ? 'active' : ''}`} title={tr('执行器','Agent')} onClick={(event) => toggleOptions('runner', event)}><RunnerMark id={runnerNow} size="xs" /><span>{runnerLabel}</span><i>⌄</i></button>
        <button className={`agent-chip dir ${panel === 'dir' ? 'active' : ''}`} title={`${tr('工作目录','Working directory')}: ${effectiveDirectory || tr('无工作目录 · 在独立空白空间运行','No working folder — runs in an isolated empty scratch space')}`} onClick={(event) => toggleOptions('dir', event)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" /></svg><span>{chipDirectory}</span>{instructionLabel && <em className="chip-note">· {instructionLabel}</em>}</button>
        <button className={`agent-chip ${chipPermission.danger ? 'danger' : ''} ${panel === 'perm' ? 'active' : ''}`} title={tr('权限','Permissions')} onClick={(event) => toggleOptions('perm', event)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 13 3.6v3.7c0 3-2 5.3-5 6.9-3-1.6-5-3.9-5-6.9V3.6z" /></svg><span>{chipPermission.label}</span></button>
        <button className={`agent-chip model-chip ${panel === 'model' ? 'active' : ''}`} title={tr('模型','Model')} onClick={(event) => toggleOptions('model', event)}><span>{chipModel}</span><i>⌄</i></button>
        {runnerNow !== 'deepseek' && <button className={`agent-chip plan ${planFirst ? 'active' : ''}`} title={tr('先只读分析并给出计划，你确认后再执行','Analyze read-only and propose a plan first; run it only after you confirm')} aria-pressed={planFirst} aria-label={tr('先出计划','Plan first')} onClick={() => setPlanFirst((value) => !value)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4h10M3 8h10M3 12h6" /></svg><span>{tr('先出计划','Plan first')}</span></button>}
        {runnerNow === 'pi' && <button className={`agent-chip more ${panel === 'more' || compareMode || isolateRun || piCompactFirst || Object.values(piResources_run).includes(false) ? 'active' : ''}`} title={tr('更多','More')} aria-label={tr('更多','More')} onClick={(event) => toggleOptions('more', event)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h.01M8 8h.01M12.5 8h.01" /></svg>{(compareMode || isolateRun || piCompactFirst) && <span>{[compareMode && tr('并排对比','Compare'), isolateRun && tr('隔离副本','Isolated copy'), piCompactFirst && tr('先压缩','Compact first')].filter(Boolean).join(' · ')}</span>}</button>}
        {runnerNow !== 'pi' && <button className={`agent-chip compare ${compareMode ? 'active' : ''}`} title={tr('同一个任务用两种设置各跑一次，在隔离副本里比较结果','Run the task twice with different settings in isolated copies and compare')} aria-pressed={compareMode} aria-label={tr('并排对比','Compare')} onClick={toggleCompare}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5h9M9.5 2.5 12 5l-2.5 2.5M13 11H4M6.5 8.5 4 11l2.5 2.5" /></svg><span>{tr('并排对比','Compare')}</span></button>}
      </div>}

      {panel && <div key={panel} className={`chip-pop pop-${panel} ${actionOptionsOpen ? '' : 'closing'}`} style={{ left: popLeft }} onWheel={handleContentWheel} role="dialog" aria-label={panelTitle}>
        {panel === 'runner' && (
          <RunnerMenu
            groups={runnerGroups}
            value={runnerNow}
            onChange={(value) => { if (!enabledAgents.includes(value)) setEnabledAgents((cur) => cur.includes(value) ? cur : [...cur, value]); setRunnerNow(value); setActionOptionsOpen(false); }}
            tr={tr}
            footer={(
              <div className="mm-runner-footer">
                {enabledAgents.includes('pi') && !PUBLIC_WEB && <button className="pop-link" onClick={() => { setActionOptionsOpen(false); setPiLoginOpen(true); }}>{tr('登录 Pi 账号…','Sign in to a Pi account…')}</button>}
                {enabledAgents.includes('pi') && <button className="pop-link" onClick={() => { setActionOptionsOpen(false); setPiImportOpen(true); }}>{tr('导入 Pi 会话…','Import a Pi session…')}</button>}
                <button className="pop-link" onClick={() => { setActionOptionsOpen(false); openAgentSettings(); }}>{tr('配置执行器…','Set up an agent…')}</button>
              </div>
            )}
          />
        )}
        {panel === 'perm' && <div className="popover-choices" role="radiogroup" aria-label={panelTitle}>{permissionChoices.map(([value, label, risky, desc]) => <button key={value} role="radio" aria-checked={permissionValue === value} className={`${permissionValue === value ? 'selected' : ''} ${risky ? 'risky' : ''}`} onClick={() => choosePermission(value)}><span><b>{label}</b>{desc && <em>{desc}</em>}</span><i aria-hidden="true">✓</i></button>)}</div>}
        {panel === 'perm' && runnerNow === 'codex' && options.accessMode === 'full-access' && <p className="permission-warning">{tr('完全访问会跳过沙箱和单次审批，仅在你信任任务与工作目录时使用。','Full access skips the sandbox and per-action approvals. Use it only for trusted tasks and directories.')}</p>}
        {panel === 'model' && runnerNow === 'pi' && <>
          {(() => {
            const piDefault = piSelectionValue(agentSettings.pi) || (piInfo?.current ? `${piInfo.current.provider}::${piInfo.current.id}` : '');
            const current = piSelectionValue(options) || piDefault;
            return <ModelMenu favorites={favoriteModels} onToggleFavorite={toggleFavoriteModel} groups={piModelGroups(piInfo, piSelectionValue(options), tr)} value={piSelectionValue(options)} defaultValue={piDefault} selectedNote={piEffort} searchable={(piInfo?.models?.length || 0) > 8}
              onChange={(value) => updateVariantSetting('pi', { ...parsePiSelection(value), thinking: piThinkingByModel[value] || '' })}
              onSetDefault={(value) => { setAgentSettings((all) => ({ ...all, pi: { ...all.pi, ...parsePiSelection(value), thinking: piThinkingByModel[value] || all.pi?.thinking || '' } })); notify(tr('已设为新任务的默认模型','Set as the default model for new tasks')); }}
              tr={tr}
              effort={{ levels: piEffortLevels(piLevels, tr), value: options.thinking || (options.model ? '' : piInfo?.current?.thinkingLevel || ''), onChange: (value) => { updateVariantSetting('pi', { thinking: value }); rememberPiThinking(current, value); }, label: tr('思考强度','Thinking level'), defaultLabel: tr('默认','Default'), disabledNote: tr('此模型不能调节思考强度','This model has no adjustable thinking level') }} />;
          })()}
        </>}
        {panel === 'model' && runnerNow === 'antigravity' && (
          <ModelMenu
            favorites={runnerFavorites}
            onToggleFavorite={toggleRunnerFavorite}
            groups={buildRunnerModelGroups('antigravity', agentModels.antigravity?.models, options.model, defaultModel)}
            value={String(options.model || '').replace(/-(low|medium|high|xhigh|max)$/i, '')}
            defaultValue={String(agentSettings.antigravity?.model || '').replace(/-(low|medium|high|xhigh|max)$/i, '')}
            selectedNote={agyEffectiveEffort ? (reasoningLabels[agyEffectiveEffort] || agyEffectiveEffort) : ''}
            searchable={(agentModels.antigravity?.models?.length || 0) > 6}
            onChange={(value) => {
              const allowed = resolveRunnerEffortLevels('antigravity', agentModels.antigravity?.models, value);
              const nextEffort = !allowed.length ? '' : (allowed.includes(options.effort) ? options.effort : (allowed.includes('high') ? 'high' : allowed[allowed.length - 1]));
              updateVariantSetting('antigravity', { model: value, ...(nextEffort ? { effort: nextEffort } : {}) });
            }}
            onSetDefault={(value) => setRunnerDefaultModel('antigravity', value)}
            tr={tr}
            effort={{
              levels: agyEffortLevels.map((value) => ({ value, label: reasoningLabels[value] || value })),
              value: agyEffectiveEffort,
              onChange: (value) => updateVariantSetting('antigravity', { effort: value }),
              label: tr('推理强度','Reasoning effort'),
              defaultLabel: tr('默认','Default'),
              disabledNote: tr('此模型不能调节思考强度','This model has no adjustable thinking level'),
            }}
            footer={(
              <div className="mm-footer">
                <div className="mm-custom-row">
                  <input value={options.model || ''} onChange={(event) => updateVariantSetting('antigravity', { model: event.target.value })} placeholder={tr('自定义模型 ID（留空使用默认）','Custom model ID (leave empty for default)')} aria-label={tr('自定义模型','Custom model')} spellCheck={false} />
                </div>
                <label className="mm-toggle-row">
                  <span><b>{tr('沙箱隔离','Sandbox')}</b><em>{tr('限制终端命令的系统权限','Restrict terminal command permissions')}</em></span>
                  <input type="checkbox" checked={!!options.sandbox} onChange={(event) => updateVariantSetting('antigravity', { sandbox: event.target.checked })} />
                </label>
              </div>
            )}
          />
        )}
        {panel === 'model' && runnerNow === 'cursor' && (
          <ModelMenu
            favorites={runnerFavorites}
            onToggleFavorite={toggleRunnerFavorite}
            groups={buildRunnerModelGroups('cursor', agentModels.cursor?.models, options.model, defaultModel)}
            value={options.model || ''}
            defaultValue={agentSettings.cursor?.model || ''}
            searchable={(agentModels.cursor?.models?.length || 0) > 6}
            onChange={(value) => updateVariantSetting('cursor', { model: value })}
            onSetDefault={(value) => setRunnerDefaultModel('cursor', value)}
            tr={tr}
            footer={(
              <div className="mm-footer">
                <div className="mm-custom-row">
                  <input value={options.model || ''} onChange={(event) => updateVariantSetting('cursor', { model: event.target.value })} placeholder={tr('如 grok-4.7 或 sonnet-4-thinking','e.g. grok-4.7 or sonnet-4-thinking')} aria-label={tr('自定义模型','Custom model')} spellCheck={false} />
                </div>
                {agentModels.cursor?.source === 'fallback' && agentModels.cursor?.error && (
                  <p className="mm-status-note">{tr('使用内置预设列表（登录 CLI 或填写 API Key 后可读取实时模型）','Using preset models (sign in via CLI or add an API key to fetch live models)')}</p>
                )}
              </div>
            )}
          />
        )}
        {panel === 'model' && runnerNow === 'codex' && (
          <ModelMenu
            favorites={runnerFavorites}
            onToggleFavorite={toggleRunnerFavorite}
            groups={buildRunnerModelGroups('codex', agentModels.codex?.models, options.model, defaultModel)}
            value={options.model || ''}
            defaultValue={agentSettings.codex?.model || ''}
            selectedNote={codexEffectiveEffort ? (reasoningLabels[codexEffectiveEffort] || codexEffectiveEffort) : ''}
            searchable={(agentModels.codex?.models?.length || 0) > 6}
            onChange={(value) => updateVariantSetting('codex', { model: value })}
            onSetDefault={(value) => setRunnerDefaultModel('codex', value)}
            tr={tr}
            effort={{
              levels: codexEffortLevels.map((value) => ({ value, label: reasoningLabels[value] || value })),
              value: codexEffectiveEffort,
              onChange: (value) => updateVariantSetting('codex', { reasoning: value }),
              label: tr('推理强度','Reasoning effort'),
              defaultLabel: tr('默认','Default'),
            }}
            footer={(
              <div className="mm-footer">
                <div className="mm-custom-row">
                  <input value={options.model || ''} onChange={(event) => updateVariantSetting('codex', { model: event.target.value })} placeholder={tr('自定义模型 ID（留空使用默认）','Custom model ID (leave empty for default)')} aria-label={tr('自定义模型','Custom model')} spellCheck={false} />
                  <input className="mm-mini-input" value={options.profile || ''} onChange={(event) => updateVariantSetting('codex', { profile: event.target.value })} placeholder="Profile" aria-label={tr('配置 Profile','Configuration profile')} spellCheck={false} />
                </div>
                <label className="mm-toggle-row">
                  <span><b>{tr('临时会话','Ephemeral session')}</b><em>{tr('运行结束后不持久化 Codex 本地会话','Do not persist Codex session state after running')}</em></span>
                  <input type="checkbox" checked={options.ephemeral !== false} onChange={(event) => updateVariantSetting('codex', { ephemeral: event.target.checked })} />
                </label>
              </div>
            )}
          />
        )}
        {panel === 'model' && runnerNow === 'claude' && (
          <ModelMenu
            favorites={runnerFavorites}
            onToggleFavorite={toggleRunnerFavorite}
            groups={buildRunnerModelGroups('claude', agentModels.claude?.models, options.model, defaultModel)}
            value={options.model || ''}
            defaultValue={agentSettings.claude?.model || ''}
            selectedNote={claudeEffort ? (reasoningLabels[claudeEffort] || claudeEffort) : ''}
            searchable
            onChange={(value) => updateVariantSetting('claude', { model: value })}
            onSetDefault={(value) => setRunnerDefaultModel('claude', value)}
            tr={tr}
            effort={{
              levels: ['low', 'medium', 'high', 'xhigh', 'max'].map((value) => ({ value, label: reasoningLabels[value] })),
              value: claudeEffort,
              onChange: (value) => updateVariantSetting('claude', { effort: value }),
              label: tr('思考强度','Thinking level'),
              defaultLabel: tr('默认','Default'),
            }}
            footer={(
              <div className="mm-footer">
                <div className="mm-custom-row">
                  <input value={options.model || ''} onChange={(event) => updateVariantSetting('claude', { model: event.target.value })} placeholder={tr('自定义模型 ID（留空使用默认）','Custom model ID (leave empty for default)')} aria-label={tr('自定义模型','Custom model')} spellCheck={false} />
                  <input className="mm-mini-input" type="number" min="1" max="200" value={options.maxTurns || ''} onChange={(event) => updateVariantSetting('claude', { maxTurns: event.target.value })} placeholder={tr('最大轮数','Max turns')} aria-label={tr('最大轮数','Maximum turns')} />
                </div>
                <label className="mm-toggle-row">
                  <span><b>{tr('详细日志','Verbose logs')}</b><em>{tr('在行动卡片中记录更详细的工具输出','Record detailed tool output in the action card')}</em></span>
                  <input type="checkbox" checked={!!options.verbose} onChange={(event) => updateVariantSetting('claude', { verbose: event.target.checked })} />
                </label>
              </div>
            )}
          />
        )}
        {panel === 'model' && runnerNow === 'deepseek' && (
          <div className="mm">
            <div className="mm-head"><span>DeepSeek Harness</span></div>
            <EffortRail
              levels={['low', 'medium', 'high', 'max'].map((value) => ({ value, label: reasoningLabels[value] }))}
              value={options.reasoning || 'high'}
              onChange={(value) => updateVariantSetting('deepseek', { reasoning: value })}
              label={tr('推理策略','Reasoning strategy')}
              defaultLabel={tr('默认','Default')}
            />
            <div className="mm-footer">
              <label className="mm-toggle-row">
                <span><b>{tr('深度思考','Extended thinking')}</b><em>{tr('要求充分思考后再执行','Require extended thinking before execution')}</em></span>
                <input type="checkbox" checked={!!options.thinking} onChange={(event) => updateVariantSetting('deepseek', { thinking: event.target.checked })} />
              </label>
            </div>
          </div>
        )}
        {panel === 'add' && <div className="pop-menu" role="menu">
          <button role="menuitem" onClick={() => { setActionOptionsOpen(false); attachmentRef.current?.click(); }}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 7.4 8.2 12.2a3 3 0 0 1-4.3-4.2l5-5a2 2 0 0 1 2.8 2.9l-5 5a1 1 0 0 1-1.4-1.4L9.6 5" /></svg><span>{tr('文件和图片','Files and images')}</span></button>
          <button role="menuitem" onClick={(event) => { event.stopPropagation(); setPopLeft(0); setActionOptionsOpen('dir'); }}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" /></svg><span>{tr('工作目录','Working directory')}</span><em>{chipDirectory}</em></button>
          <button role="menuitem" onClick={(event) => { if (!effectiveDirectory) { event.stopPropagation(); setPopLeft(0); setActionOptionsOpen('dir'); return; } insertTrigger('@'); }}><b className="pop-glyph">@</b><span>{tr('引用文件','Mention a file')}</span>{!effectiveDirectory && <em>{tr('先选目录','Pick folder')}</em>}</button>
          {runnerNow === 'pi' && <>
            <button role="menuitem" onClick={() => insertTrigger('/')}><b className="pop-glyph">/</b><span>{tr('命令和技能','Commands and skills')}</span></button>
            <button role="menuitem" onClick={() => insertTrigger('!')}><b className="pop-glyph">!</b><span>{tr('直接运行命令','Run a command')}</span></button>
            <button role="menuitem" onClick={() => { setActionOptionsOpen(false); setPiImportOpen(true); }}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M5 7l3 3 3-3M3 12.5h10" /></svg><span>{tr('导入 Pi 会话…','Import a Pi session…')}</span></button>
          </>}
        </div>}
        {panel === 'more' && <div className="pop-more">
          <label className="pop-toggle"><input type="checkbox" checked={compareMode} onChange={toggleCompare} /><span><b>{tr('并排对比','Compare')}</b><em>{tr('同一个任务用两种设置各跑一次，在隔离副本里比较结果','Run the task twice with different settings in isolated copies and compare')}</em></span></label>
          <label className="pop-toggle"><input type="checkbox" checked={isolateRun} disabled={compareMode} onChange={(event) => setIsolateRun(event.target.checked)} /><span><b>{tr('在隔离副本里运行','Run in an isolated copy')}</b><em>{tr('先在文件夹副本里改，确认后再应用到真实目录','Changes go to a copy of the folder first; apply them when you are happy')}</em></span></label>
          {runnerNow === 'pi' && <>
            <label className={`pop-toggle ${continuingPi ? '' : 'muted'}`}><input type="checkbox" checked={piCompactFirst && continuingPi} disabled={!continuingPi} onChange={(event) => setPiCompactFirst(event.target.checked)} /><span><b>{tr('先压缩上下文','Compact context first')}</b><em>{continuingPi ? tr('接着之前的会话时，先把历史压缩成摘要，省 token','When continuing a session, summarize its history first to save tokens') : tr('从一张 Pi 卡片继续时可用','Available when continuing from a Pi card')}</em></span></label>
            <small className="pop-section">{tr('本次加载','Load for this run')}</small>
            <div className="pop-resources">{[['skills', tr('技能','Skills')], ['extensions', tr('扩展','Extensions')], ['mcp', 'MCP'], ['contextFiles', tr('项目说明','Project instructions')]].map(([key, label]) => <label key={key}><input type="checkbox" checked={piResources_run[key] !== false} onChange={(event) => setPiResourcesRun((current) => ({ ...current, [key]: event.target.checked }))} />{label}</label>)}</div>
            <button className="pop-link" onClick={() => { setActionOptionsOpen(false); setPiImportOpen(true); }}>{tr('导入 Pi 会话…','Import a Pi session…')}</button>
          </>}
          <button className="pop-link" onClick={() => { setActionOptionsOpen(false); openAgentSettings(); }}>{runnerNow === 'pi' ? tr('Pi 设置…','Pi settings…') : tr('配置执行器…','Set up an agent…')}</button>
        </div>}
        {panel === 'dir' && (() => {
          const recentList = [...new Set([
            ...recentWorkspaces,
            ...(workspaceConfig?.defaultWorkspace ? [workspaceConfig.defaultWorkspace] : []),
            ...Object.keys(folderSettings || {}),
          ])].filter((dir) => dir && dir !== effectiveDirectory).slice(0, 4);
          const shortFolderName = (dir) => dir.split(/[\\/]/).filter(Boolean).pop() || dir;
          const selectNoFolder = () => {
            setActionWorkspace(NO_WORKSPACE);
            setWorkspaceError('');
            if (activeCanvas?.workspace) setCanvases((items) => items.map((canvas) => canvas.id === activeCanvasId ? { ...canvas, workspace: '' } : canvas));
            setActionOptionsOpen(false);
          };
          return (
            <div className="dir-pop">
              <div className="dir-head">
                <small>{tr('工作目录','Working directory')}</small>
                {effectiveDirectory && (
                  <button type="button" className="dir-head-btn" title={tr('打开文件夹','Open folder')} aria-label={tr('打开文件夹','Open folder')} onClick={() => void openWorkspaceDirectory(effectiveDirectory)}>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 3.5H4a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 4 13.5h7a1.5 1.5 0 0 0 1.5-1.5V9.5M9.5 2.5h4v4M13.3 2.7 7.5 8.5" /></svg>
                  </button>
                )}
              </div>
              <div className="dir-list" role="radiogroup" aria-label={tr('工作目录','Working directory')}>
                <button type="button" role="radio" aria-checked={!effectiveDirectory} className={`dir-option ${!effectiveDirectory ? 'selected' : ''}`} onClick={selectNoFolder}>
                  <span className="dir-ico" aria-hidden="true">
                    <svg viewBox="0 0 16 16"><path d="M8 2.4c.45 2.85 1.75 4.15 4.6 4.6-2.85.45-4.15 1.75-4.6 4.6-.45-2.85-1.75-4.15-4.6-4.6 2.85-.45 4.15-1.75 4.6-4.6z" /></svg>
                  </span>
                  <span className="dir-copy">
                    <b>{tr('无工作目录','No working folder')}</b>
                    <em>{tr('独立空白空间，不触碰本地文件',"Isolated empty space, won't touch local files")}</em>
                  </span>
                  <i className="dir-check" aria-hidden="true">✓</i>
                </button>
                {effectiveDirectory ? (
                  <div role="radio" aria-checked="true" tabIndex={0} className="dir-option selected" onClick={() => pickWorkspaceDirectory(true)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); pickWorkspaceDirectory(true); } }}>
                    <span className="dir-ico" aria-hidden="true">
                      <svg viewBox="0 0 16 16"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" /></svg>
                    </span>
                    <span className="dir-copy">
                      <b>{shortFolderName(effectiveDirectory)}</b>
                      <em className="mono" title={effectiveDirectory}>{effectiveDirectory}</em>
                    </span>
                    <button type="button" className="dir-swap" onClick={(event) => { event.stopPropagation(); pickWorkspaceDirectory(true); }}>{tr('更换','Change')}</button>
                    <i className="dir-check" aria-hidden="true">✓</i>
                  </div>
                ) : (
                  <button type="button" role="radio" aria-checked="false" className="dir-option" onClick={() => pickWorkspaceDirectory(true)}>
                    <span className="dir-ico" aria-hidden="true">
                      <svg viewBox="0 0 16 16"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" /></svg>
                    </span>
                    <span className="dir-copy">
                      <b>{tr('选择本地文件夹…','Choose a local folder…')}</b>
                      <em>{tr('绑定项目目录以读写和 @ 引用文件','Bind a project folder to edit and @ mention files')}</em>
                    </span>
                    <i className="dir-chev" aria-hidden="true">›</i>
                  </button>
                )}
              </div>
              {recentList.length > 0 && (
                <div className="dir-recent">
                  <small>{tr('最近使用','Recent folders')}</small>
                  {recentList.map((dir) => (
                    <button key={dir} type="button" className="dir-recent-row" title={dir} onClick={() => { setActionWorkspace(dir); rememberRecentWorkspace(dir); setWorkspaceError(''); setActionOptionsOpen(false); }}>
                      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" /></svg>
                      <b>{shortFolderName(dir)}</b>
                      <span>{dir}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="dir-path-box">
                <div className={`dir-path-field ${workspaceError ? 'error' : ''}`}>
                  <svg className="dir-path-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 4.5 7 8l-3.5 3.5M8 11.5h4.5" /></svg>
                  <input value={workspaceDraft} onChange={(event) => { setWorkspaceDraft(event.target.value); setWorkspaceError(''); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void applyTypedWorkspace(); } }} placeholder={tr('输入路径，如 ~/Projects/…','Enter path, e.g. ~/Projects/…')} aria-label={tr('工作目录路径','Working directory path')} spellCheck={false} />
                  <button type="button" className={`dir-path-go ${workspaceDraft.trim() ? 'ready' : ''}`} disabled={!workspaceDraft.trim()} aria-label={tr('确认路径','Confirm folder path')} title={tr('确认路径','Confirm folder path')} onClick={() => void applyTypedWorkspace()}>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12.5 4v4a2 2 0 0 1-2 2H4M6.5 7.5 4 10l2.5 2.5" /></svg>
                  </button>
                </div>
                {workspaceError && <p className="dir-path-err" role="alert">{workspaceError}</p>}
              </div>
              {((effectiveDirectory && projectInstructions.length > 0) || workspaceConfig?.defaultWorkspace || (effectiveFolder && folderSettings[effectiveFolder])) && (
                <div className="dir-footer">
                  {effectiveDirectory && projectInstructions.length > 0 && (
                    <details className="dir-instructions">
                      <summary>{tr('智能体会读取的项目说明', 'Project instructions the agent reads')} · {projectInstructions.length}</summary>
                      {projectInstructions.map((file) => <div key={file.path} className="pop-instruction"><b title={file.path}>{file.name}</b><small>{file.scope === 'global' ? tr('Pi 全局', 'Pi global') : file.scope === 'folder' ? tr('此目录', 'This folder') : tr('上级目录', 'Parent folder')} · {(file.bytes / 1024).toFixed(1)} KB</small><pre>{file.head}</pre></div>)}
                    </details>
                  )}
                  {workspaceConfig?.defaultWorkspace && (
                    <button type="button" className="dir-foot-link" onClick={async () => { const err = await saveDefaultWorkspace(''); if (err) { setWorkspaceError(err); return; } setActionWorkspace(''); setWorkspaceError(''); notify(tr('已改为默认无工作目录','Default changed to no working folder')); }}>{tr('清除默认工作目录（以后默认不选）','Clear default folder (default to none)')}</button>
                  )}
                  {effectiveFolder && folderSettings[effectiveFolder] && (
                    <button type="button" className="dir-foot-link" onClick={() => forgetFolder(effectiveFolder)}>{tr('忘记这个目录的执行器设置', "Forget this folder's agent settings")}</button>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </div>}
    </div>;
  }

  const drawThinkingOn = (() => {
    const profile = model.startsWith('cloud:') ? cloudProfiles.find((item) => item.id === model.slice(6)) : localProfiles.find((item) => item.id === model.slice(6));
    return normalizeChatOptions(profile?.chatOptions || {}).reasoning !== 'none';
  })();

  function renderConversationControls() {
    const profile = model.startsWith('cloud:') ? cloudProfiles.find((item) => item.id === model.slice(6)) : localProfiles.find((item) => item.id === model.slice(6));
    const options = normalizeChatOptions(profile?.chatOptions || {});
    const support = chatOptionSupport(profile, { local: !model.startsWith('cloud:') });
    const reasoningDisabled = options.reasoning === 'none';
    const levelLabels = { none: tr('已关闭','Off'), low: tr('低','Low'), medium: tr('中','Medium'), high: tr('高','High') };
    const effortSummary = support.toggle ? `${reasoningDisabled || !options.thinking ? tr('直接回答','Direct answer') : tr('思考开启','Thinking on')}${support.levels ? ` · ${levelLabels[options.reasoning] || options.reasoning}` : ''}` : tr('创造性','Creativity');
    const hasEffort = support.toggle || support.temperature;
    const panel = chatOptionsOpen;
    const widths = { model: 380, effort: 300 };
    const toggle = (section, event) => { setParallelMenuOpen(false); placePanel(event, widths[section]); setChatOptionsOpen((value) => value === section ? false : section); };
    const cloudItems = cloudProfiles.map((item) => ({ value: `cloud:${item.id}`, label: item.name, hint: item.model }));
    const localItems = localProfiles.map((item) => ({ value: `local:${item.id}`, label: item.name, hint: item.model }));
    const groups = cloudItems.length && localItems.length ? [{ title: tr('云端模型','Cloud models'), items: cloudItems }, { title: tr('本地模型','Local models'), items: localItems }] : [{ title: '', items: [...cloudItems, ...localItems] }];
    const creativity = [[0.2, tr('精确','Precise')], [0.7, tr('平衡','Balanced')], [1, tr('发散','Creative')]];
    return <div className="inline-agent-config conversation-config">
      <div className="agent-chips">
        <button className={`agent-chip model-pill chat ${panel === 'model' ? 'active' : ''}`} title={modelOptions.find((item) => item.value === model)?.label || ''} onClick={(event) => toggle('model', event)}><span className="model-name">{profile?.model || tr('选择模型','Select model')}</span>{support.toggle && <b className="model-effort">{reasoningDisabled || !options.thinking ? tr('不思考','No thinking') : support.levels ? levelLabels[options.reasoning] || options.reasoning : tr('思考','Thinking')}</b>}<i>⌄</i></button>
      </div>
      {panel && <ExitAnimated as="div" exit={POP_EXIT} className={`chip-pop pop-${panel === 'model' ? 'model' : 'chat-effort'}`} style={{ left: popLeft }} onWheel={handleContentWheel} role="dialog">
        {panel === 'model' && <ModelMenu favorites={favoriteModels} onToggleFavorite={toggleFavoriteModel} groups={groups} value={model} defaultValue={defaultChatModel} onSetDefault={(value) => { makeDefaultChatModel(value); notify(tr('已设为对话的默认模型','Set as the default chat model')); }} searchable={cloudItems.length + localItems.length > 8} onChange={(value) => setModel(value)} tr={tr}
          effort={support.levels ? { levels: ['none', 'low', 'medium', 'high'].map((value) => ({ value, label: levelLabels[value] })), value: options.reasoning, onChange: (reasoning) => updateConversationOptions({ reasoning, thinking: reasoning !== 'none' }), label: tr('思考强度','Thinking level'), defaultLabel: tr('默认','Default') }
            : support.toggle ? { levels: [{ value: 'off', label: tr('不思考','No thinking') }, { value: 'on', label: tr('思考','Thinking') }], value: reasoningDisabled || !options.thinking ? 'off' : 'on', onChange: (value) => updateConversationOptions(value === 'on' ? { thinking: true, reasoning: options.reasoning === 'none' ? 'low' : options.reasoning } : { thinking: false, reasoning: 'none' }), label: tr('思考','Thinking'), defaultLabel: tr('默认','Default') } : null}
          footer={<>
            {nodeType === 'draw' && support.toggle && <p className="mm-note">{tr('绘图时开启思考会更慢：模型要先想完，节点才开始出现。想边写边画，请关闭思考。','Thinking makes drawing slower: cards only start appearing after the model finishes thinking. Turn it off to watch it draw live.')}</p>}
            {support.temperature && <div className="mm-seg"><small>{tr('创造性','Creativity')}</small><div role="radiogroup" aria-label={tr('创造性','Creativity')}>{creativity.map(([value, label]) => <button key={value} role="radio" aria-checked={options.temperature === value} className={options.temperature === value ? 'selected' : ''} onClick={() => updateConversationOptions({ temperature: value })}>{label}</button>)}</div></div>}
          </>} />}
        {panel === 'effort' && <>
          {nodeType === 'draw' && <p className="option-note draw-think-note">{tr('绘图时开启思考会更慢：模型要先想完，节点才开始出现。想边写边画，请关闭思考。','Thinking makes drawing slower: cards only start appearing after the model finishes thinking. Turn it off to watch it draw live.')}</p>}
          {support.levels && <EffortSlider levels={['none', 'low', 'medium', 'high'].map((value) => ({ value, label: levelLabels[value] }))} value={options.reasoning} onChange={(reasoning) => updateConversationOptions({ reasoning, thinking: reasoning !== 'none' })} label={tr('推理强度','Reasoning effort')} defaultLabel={tr('默认','Default')} tr={tr} />}
          {support.toggle && !support.levels && <label className="pop-switch"><input type="checkbox" checked={!reasoningDisabled && !!options.thinking} onChange={(event) => updateConversationOptions(event.target.checked ? { thinking: true, reasoning: options.reasoning === 'none' ? 'low' : options.reasoning } : { thinking: false, reasoning: 'none' })} /><span>{tr('开启模型的深度思考（若该模型支持）','Enable extended thinking when supported')}</span></label>}
          {support.toggle && !support.levels && <p className="option-note">{tr('此接口只能开关思考，不能调节强度。','This API can only turn thinking on or off, not set its level.')}</p>}
          {support.temperature && <div className="pop-seg"><small>{tr('创造性','Creativity')}</small><div role="radiogroup" aria-label={tr('创造性','Creativity')}>{creativity.map(([value, label]) => <button key={value} role="radio" aria-checked={options.temperature === value} className={options.temperature === value ? 'selected' : ''} onClick={() => updateConversationOptions({ temperature: value })}>{label}</button>)}</div></div>}
        </>}
      </ExitAnimated>}
    </div>;
  }

  const syncNotificationState = (ids, action = 'read') => { if (!notificationSettings.deviceKey) return; fetch(`${OFFICIAL_NOTIFICATION_SERVER}/v1/client/notifications/state`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceId: notificationSettings.deviceId, deviceKey: notificationSettings.deviceKey, ids, action }) }).catch(() => {}); };
  const markNotificationRead = (notice, action = 'read') => {
    setNotifications((items) => items.map((item) => item.id === notice.id ? { ...item, read: true, ...(action === 'acknowledge' ? { acknowledged: true } : {}) } : item));
    syncNotificationState([notice.id], action);
  };
  const openNotificationDetail = (notice) => {
    setNotificationsOpen(false);
    setNotificationToast(null);
    setNotificationDetail(notice);
    if (!notice.requiresAcknowledgement) markNotificationRead(notice, 'read');
    if (notice.canvasId && canvases.some((canvas) => canvas.id === notice.canvasId)) switchCanvas(notice.canvasId);
    if (notice.nodeId) setSelectedId(notice.nodeId);
  };
  const confirmNotification = (notice) => {
    markNotificationRead(notice, notice.requiresAcknowledgement ? 'acknowledge' : 'read');
    setNotificationToast(null);
    setNotificationDetail(null);
  };

  // Optional plugins (Settings → Plugins). Each returns only what it adds to the UI; off means nothing.
  const plugins = usePlugins();
  const comfyPlugin = useComfyPlugin({ enabled: plugins.isEnabled('comfyui'), nodeType, setNodeType, quickThought, draft, setDraft, attachments, setAttachments, rootPosition, rootComposerOpen, setRootComposerOpen, openSettingsSection: (section) => { setSettingsSection(section); openSettings(); }, notify, tr, nodes, nodeSizes, canvasRef, viewportRef, beginHistory, endHistory, setNodes, setSelectedIds, setSelectedId, setNewNodeId, branchingFrom, closeBranch, currentNodes, activeCanvasIdRef, updateTaskNode });
  const aiControlPlugin = useAiControlPlugin({
    enabled: plugins.isEnabled('ai-control'),
    enabledPluginState: plugins.state,
    settingsOpen,
    settingsSection,
    closeSettings,
    nodeType,
    setNodeType,
    quickThought,
    draft,
    setDraft,
    drawBusy,
    setDrawBusy,
    drawAbortRef,
    model,
    cloudProfiles,
    localProfiles,
    normalizeChatOptions,
    notify,
    tr,
    text,
    nodes,
    nodeSizes,
    selectedIds,
    canvasRef,
    viewportRef,
    fitViewRef,
    beginHistory,
    endHistory,
    setNodes,
    setSelectedIds,
    setSelectedId,
    setNewNodeId,
    branchingFrom,
    closeBranch,
    setRootComposerOpen,
    currentNodes,
    activeCanvasIdRef,
    activeCanvasName: activeCanvas?.name || '',
    folders: workspaceMeta?.groups || [],
    renameActiveCanvas: (name) => { if (activeCanvasIdRef.current) renameCanvas(activeCanvasIdRef.current, name); },
    moveActiveCanvasToFolder: (folderName) => {
      const clean = String(folderName || '').trim().slice(0, 60);
      const cid = activeCanvasIdRef.current;
      if (!clean || !cid) return;
      const existing = (workspaceMetaRef.current?.groups || []).find((g) => g.name === clean);
      let gid = existing?.id;
      if (!gid) {
        gid = `group-${crypto.randomUUID()}`;
        changeWorkspace((meta) => ({ ...meta, groups: [...meta.groups, { id: gid, name: clean }] }));
      }
      setCanvasGroup([cid], gid);
    },
    autoLayout,
    askConfirm,
    generateResponse,
    focusNodeById: (id) => {
      const target = (typeof currentNodes === 'function' ? currentNodes() : nodes).find((item) => item.id === id);
      if (target) focusSearchResult(target);
    },
  });
  const debatePlugin = useDebatePlugin({
    enabled: plugins.isEnabled('debate'),
    nodeType,
    setNodeType,
    openSettingsSection: (section) => { setSettingsSection(section); openSettings(); },
    quickThought,
    draft,
    setDraft,
    drawBusy,
    setDrawBusy,
    drawAbortRef,
    model,
    models: modelOptions,
    cloudProfiles,
    localProfiles,
    normalizeChatOptions,
    notify,
    tr,
    uiLanguage,
    nodes,
    nodeSizes,
    canvasRef,
    viewportRef,
    fitViewRef,
    beginHistory,
    endHistory,
    setNodes,
    setSelectedIds,
    setSelectedId,
    setNewNodeId,
    branchingFrom: branchSource,
    closeBranch,
    setRootComposerOpen,
    currentNodes,
    activeCanvasIdRef,
    updateTaskNode,
  });
  const vaultPlugin = useVaultBridgePlugin({
    enabled: plugins.isEnabled('vault-bridge'),
    enabledPluginState: plugins.state,
    settingsOpen,
    settingsSection,
    openSettingsSection: (section) => { setSettingsSection(section); openSettings(); },
    notify,
    tr,
    nodes,
    nodeSizes,
    selectedIds,
    selectedId,
    canvasRef,
    viewportRef,
    beginHistory,
    endHistory,
    setNodes,
    setSelectedIds,
    setSelectedId,
    setNewNodeId,
    activeCanvasIdRef,
    activeCanvasName: activeCanvas?.name || '',
    currentNodes,
    updateTaskNode,
    focusNodeById: (id) => {
      const target = (typeof currentNodes === 'function' ? currentNodes() : nodes).find((item) => item.id === id);
      if (target) focusSearchResult(target);
    },
  });

  const cardRuntime=useRef(null);
  const liveCardActions=useRef(null);
  function openPiHistory(node) { setPiHistoryNode(node); }
  const piCardWorkspace = (node) => node.actionNoWorkspace ? '' : (node.actionWorkspace || node.execution?.workspace || activeCanvas?.workspace || workspaceConfig?.defaultWorkspace || '');
  // Compact a finished Pi card's session in place, so the next card continuing it starts from a summary.
  async function compactPiSession(node) {
    notify(tr('正在压缩会话…','Compacting the session…'));
    try {
      const response = await fetch(`${LOCAL_PROXY_URL}/agents/pi/compact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: node.execution?.sessionId || '', cwd: piCardWorkspace(node), command: agentSettings.pi?.command || '' }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      notify(result.tokensBefore ? tr(`会话已压缩：约 ${result.tokensBefore} → ${result.tokensAfter} tokens`, `Session compacted: about ${result.tokensBefore} → ${result.tokensAfter} tokens`) : tr('会话已压缩','Session compacted'));
    } catch (error) { notify(tr(`压缩失败：${error.message}`, `Compaction failed: ${error.message}`)); }
  }
  // Switch the model or thinking level of a running Pi card; Pi uses it from its next model call.
  async function switchPiModel(node, { value = '', thinking = '' } = {}) {
    const id = node.execution?.jobId;
    if (!id) return;
    const [provider, model] = value ? value.split('::') : ['', ''];
    const response = await fetch(`${LOCAL_PROXY_URL}/agent/pi-model`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, provider, model, thinking }) });
    if (!response.ok) notify((await response.json()).error || tr('切换失败','Could not switch'));
  }
  function forkPiAt(node, entryId, text) {
    setPiHistoryNode(null);
    startBranch(node); setNodeType('action'); setActionRunner('pi'); setDraft(text);
    setPendingPiFork({ sourceId: node.id, entryId, text });
    window.setTimeout(() => document.querySelector('.composer textarea')?.focus(), 60);
  }
  const piModelChoices = useMemo(() => (piInfo?.models || []).map((m) => ({ value: `${m.provider}::${m.id}`, label: `${m.provider} / ${m.name || m.id}` })), [piInfo]);
  const cardActions={handleCardWheel,openPiHistory,compactPiSession,switchPiModel,...comfyPlugin.cardActions,...vaultPlugin.cardActions,openCanvasLink,executePlan,openCompare:setCompareGroupOpen,applyAgentChanges,respondAgentApproval,steerAgent,setEditDraft,setEditingNode,setInlineEditSize,saveNodeEdit,handleContentWheel,openActionArtifact,downloadActionArtifact,openLibraryItem,stopAgentJob,stopGeneration,beginResize,beginRelationDrag,toggleCollapse,startBranch,
    toggleActivity:node=>setNodes(items=>items.map(item=>item.id===node.id?{...item,execution:{...(item.execution||{}),activityCollapsed:!(item.execution?.activityCollapsed!==false)}}:item))};
  if(!liveCardActions.current)liveCardActions.current=Object.fromEntries(Object.keys(cardActions).map(key=>[key,(...args)=>cardRuntime.current.actions[key](...args)]));
  useLayoutEffect(()=>{cardRuntime.current={actions:cardActions,
    pointerDown:beginNodeDrag,click:event=>{event.stopPropagation();if(Date.now()<suppressCardClickUntilRef.current)return;closeBranch();},
    doubleClick:(event,node)=>{event.stopPropagation();const lockedOwner=outermostLockedGroupFor(node.id,nodes,nodeSizes);if(lockedOwner){selectNode(lockedOwner.id);notify(tr('此卡片位于已锁定的分组框中，请先解锁分组框。','This card is inside a locked group frame. Unlock the group first.'));return;}if(!canEditCard(node)){selectNode(node.id);setInspectorOpen(true);setInspectorTab('overview');return;}event.preventDefault();if(quickThought){editQuickIdea(node);return;}selectNode(node.id);startEditingNode(node);},
    contextMenu:(event,node)=>{if(event.shiftKey||event.target.closest('input, textarea, [contenteditable="true"]'))return;event.preventDefault();event.stopPropagation();if(Date.now()<suppressContextMenuUntilRef.current)return;if(quickThought){if(!relationDragRef.current)openQuickMenu(event,node.id);return;}const nextMenu=resolveContextMenuOpen(node.id,selectedIds);if(nextMenu.keepSelection){setSelectedId(node.id);setSelectedConnections([]);setLineSelectionMenu(null);}else{selectNode(node.id);}setContextMenuClosing(false);setContextMenu({kind:'node',nodeId:node.id,ids:nextMenu.ids,x:event.clientX,y:event.clientY,openedAt:Date.now()});}
  };});
  // Render-time data is read only when a card's explicit visual props change.
  const cardRenderData=useMemo(()=>({helpers:{statusLabel,outputAssets,actionArtifacts},copy,tr,systemText,actions:liveCardActions.current,piModelChoices}),[uiLanguage,piModelChoices]);

  const saveUi = (() => {
    const autosaveOn = autosavePolicy[activeCanvasId] === true;
    const state = saveStatus === '保存中…' ? 'saving' : saveStatus === '保存失败' ? 'failed' : saveStatus === '已保存' ? 'saved' : saveStatus ? 'dirty' : 'idle';
    const label = PUBLIC_WEB
      ? (state === 'saving' ? text('saving') : state === 'saved' ? say('已保存到浏览器','Saved in browser') : state === 'failed' ? text('saveFailed') : say('保存到浏览器','Save in browser'))
      : state === 'saving' ? text('saving')
      : state === 'failed' ? text('saveFailed')
      : autosaveOn ? (state === 'dirty' ? tr('自动保存中…','Autosaving…') : tr('已自动保存','Autosaved'))
      : text('save');
    const shortLabel = state === 'saving' ? text('saving') : (state === 'saved' || (autosaveOn && state === 'idle')) ? text('saved') : state === 'failed' ? text('saveFailed') : text('save');
    const hint = autosaveOn ? tr('修改会自动保存，也可按 Ctrl+S 立即保存。','Changes save automatically. Press Ctrl+S to save now.') : tr('尚未保存。保存一次后，之后的修改会自动保存（Ctrl+S）。','Not saved yet. Save once and later changes save automatically (Ctrl+S).');
    const settled = state === 'saved' || (autosaveOn && state === 'idle');
    const unsaved = !autosaveOn && state === 'dirty';
    const className = `quiet-button save-button ${state === 'saving' ? 'saving' : settled ? 'saved' : state === 'failed' ? 'failed' : ''} ${unsaved ? 'unsaved' : ''}`;
    return { state, label, shortLabel, hint, settled, unsaved, className };
  })();

  const exportFormats = [
    ['png', say('PNG 图片','PNG image'), say('适合发给别人看','Easy to send around')],
    ['html', say('网页文件','Web page'), say('浏览器直接打开，含文字大纲','Opens in any browser, with outline')],
    ['md', 'Markdown', say('按层级整理的文字大纲','Text outline by hierarchy')],
    ['svg', 'SVG', say('矢量图，可继续编辑','Vector, keeps editing sharp')],
    ['wdf', say('WDF 画布文件','WDF canvas file'), say('完整备份，可导入回软件','Full backup, importable')],
  ];


  return (
    <div
      className={`app-shell ${threadLeafId ? 'thread-open' : ''} ${chatMode ? 'in-chat-mode' : ''} ${kbOpen ? 'kb-open' : ''} ${mobileSelectMode ? 'mobile-select-mode' : ''}`}
      onContextMenu={(event) => {
        if (event.defaultPrevented || event.shiftKey) return;
        if (event.target.closest('input, textarea, [contenteditable="true"], a[href^="http"], a[href^="/"]')) return;
        event.preventDefault();
        if (event.target.closest('.topbar, .rail')) {
          setContextMenuClosing(false);
          setContextMenu({ kind: 'chrome', x: event.clientX, y: event.clientY, openedAt: Date.now() });
          return;
        }
        const selectedText = String(window.getSelection?.()?.toString?.() || '').trim();
        if (selectedText) {
          setContextMenuClosing(false);
          setContextMenu({ kind: 'selection', text: selectedText, x: event.clientX, y: event.clientY, openedAt: Date.now() });
        }
      }}
    >
      {shortcutHelp && <Suspense fallback={null}><ShortcutHelp quick={quickThought} say={say} hints={editorHints} onToggleHints={()=>setEditorHints(value=>!value)} onClose={()=>setShortcutHelp(false)} /></Suspense>}
      {feedback && <div className="interaction-feedback" role="status">{feedback.message}</div>}
      {agentBridge.editing && <div className="agent-live-badge" role="status">{tr('Agent 正在编辑','Agent editing')}</div>}
      {(storageWarning||cacheWarning) && <div className="storage-warning" role="alert">{systemText(storageWarning||cacheWarning)}{saveStatus==='保存失败' && <button className="warning-retry" onClick={()=>saveCanvas()}>{say('重试保存','Retry save')}</button>}<button onClick={() => {setStorageWarning('');setCacheWarning('');}} aria-label={tr('关闭提示','Dismiss message')}>×</button></div>}
      {notificationDetail && <div className="modal-backdrop notification-detail-backdrop" onPointerDown={(event) => { if (!notificationDetail.requiresAcknowledgement && event.target === event.currentTarget) setNotificationDetail(null); }}><section className="notification-detail-card" role="dialog" aria-modal="true" aria-label={notificationDetail.title}><header><div><small>{notificationDetail.kind === 'update' ? tr('版本更新','Version update') : tr('通知详情','Notification details')}</small><h2>{notificationDetail.title}</h2></div>{!notificationDetail.requiresAcknowledgement && <button onClick={() => setNotificationDetail(null)} aria-label={tr('关闭','Close')}>×</button>}</header><div className="notification-detail-content"><p>{notificationDetail.body}</p><time>{new Date(notificationDetail.createdAt).toLocaleString(uiLanguage)}</time></div><footer>{notificationDetail.downloadUrl && <button onClick={() => openExternalUrl(notificationDetail.downloadUrl)}>{tr('打开下载页','Open download page')}</button>}<button className="primary" onClick={() => confirmNotification(notificationDetail)}>{notificationDetail.requiresAcknowledgement ? tr('确认','Acknowledge') : tr('完成','Done')}</button></footer></section></div>}
      <header className="topbar" style={canvasMenuOpen || toolsOpen || notificationsOpen ? { zIndex: 80 } : undefined}>
        <BrandMark />
        <div className="project-block"><strong>Wendaflow</strong><span>{tr('让对话自由分岔','Let conversations branch freely')}</span></div>
        <button type="button" className={`mobile-canvas-trigger ${canvasMenuOpen ? 'active' : ''}`} aria-label={tr('切换画布','Switch canvas')} aria-expanded={canvasMenuOpen} onClick={() => { closeTransientPopovers(); setSearchOpen(false); setLibraryOpen(false); if (canvasMenuOpen) closeCanvasHome(); else void showCanvasHome('all'); }}>{saveUi.unsaved && <i className="mobile-unsaved-dot" aria-hidden="true" />}<span>{activeCanvas?.name || tr('未命名画布','Untitled canvas')}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></button>
        <QuickThoughtSwitch enabled={quickThought} onToggle={toggleQuickThought} labels={quickCopy} />
        <div className="canvas-tabs" aria-label={tr('画布标签栏','Canvas tabs')} onWheel={(event) => { const delta = event.deltaY || event.deltaX; if (!delta) return; event.preventDefault(); event.stopPropagation(); event.currentTarget.scrollLeft += delta; }}>{headerCanvases.map((canvas) => <button key={canvas.id} data-canvas-tab-id={canvas.id} draggable onDragStart={event=>event.dataTransfer.setData('application/x-wendaflow-tab',canvas.id)} onDragOver={event=>{if([...event.dataTransfer.types].includes('application/x-wendaflow-tab'))event.preventDefault();}} onDrop={event=>{const source=event.dataTransfer.getData('application/x-wendaflow-tab');if(source){event.preventDefault();changeWorkspace(meta=>reorderLibraryTabs(meta,source,canvas.id));}}} className={canvas.id === activeCanvasId ? 'active' : ''} onClick={() => switchCanvas(canvas.id)} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setContextMenuClosing(false); setContextMenu({ kind: 'tab', canvasId: canvas.id, x: event.clientX, y: event.clientY, openedAt: Date.now() }); }} onDoubleClick={(event) => { event.stopPropagation(); setEditingCanvasId(canvas.id); }}>{editingCanvasId === canvas.id ? <input autoFocus value={canvas.name} onClick={(event) => event.stopPropagation()} onChange={(event) => renameCanvas(canvas.id, event.target.value)} onBlur={() => { if (!canvas.name.trim()) renameCanvas(canvas.id, tr('未命名画布','Untitled canvas')); setEditingCanvasId(null); }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} /> : <span title={tr('双击重命名','Double-click to rename')}>{canvas.name}</span>}<i onClick={(event) => closeCanvas(canvas.id, event)}>×</i></button>)}<button className="new-tab" aria-label={tr('新建画布','New canvas')} title={tr('新建画布','New canvas')} onClick={createCanvas}>＋</button></div>
        <div className="window-drag-strip" style={!window.wonderfulWindow?{display:'none'}:undefined} aria-label={tr('拖动窗口','Drag window')} title={tr('拖动窗口','Drag window')} onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); window.wonderfulWindow?.beginDrag?.(event.screenX, event.screenY); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) window.wonderfulWindow?.moveDrag?.(event.screenX, event.screenY); }} onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); window.wonderfulWindow?.endDrag?.(); }} onPointerCancel={() => window.wonderfulWindow?.endDrag?.()} />
        <div className={`topbar-actions ${canvasMenuOpen?'workspace-at-home':''}`} onPointerDown={(event) => { if (event.target.closest('.cloud-account-button')) { closeTransientPopovers(); setCanvasMenuOpen(false); setSearchOpen(false); setLibraryOpen(false); } }}>
          {<PersonalCloud showTrigger={false} base={LOCAL_PROXY_URL} current={canvases.find(c=>c.id===activeCanvasId)} changeToken={nodes} activeNodeCount={nodes.length} activeTrashed={Boolean(workspaceMeta.cards[activeCanvasId]?.trashedAt)} getSnapshot={(commit=true,id=activeCanvasId)=>cloudSnapshot(id,commit)} canReceive={!quickEditor&&!editingNode&&!dragging&&!marquee&&!relationDrag} onOpen={openCloudCanvas} onAttach={attachCloudCanvas} onDetach={detachCloudCanvas} onLogout={logoutCloud} onNew={createCanvas} onStateChange={setCloudState} actionsRef={cloudActionsRef} localCanvases={canvases} localUploadCount={localUploadCandidates.length} localLinkedDocs={localLinkedDocs} collectBatchTargets={collectCloudBatchTargets} onAfterBatchUpload={!PUBLIC_WEB?refreshSavedCanvases:null}/>}
          {!PUBLIC_WEB && <TaskOverview nodes={nodes} tr={tr} runnerLabels={AGENT_LABELS} onFocus={focusSearchResult} onRespond={respondAgentApproval} />}
          <span className="topbar-switch-spacer" aria-hidden="true" />
          <div className="notification-anchor">
            <button className={`quiet-button notification-button ${notificationsOpen ? 'active' : ''}`} aria-label={tr('通知','Notifications')} onClick={() => setNotificationsOpen((value) => { if (!value) { closeTransientPopovers({ keep: 'notifications' }); setCanvasMenuOpen(false); setSearchOpen(false); setLibraryOpen(false); } return !value; })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>{unreadNotificationCount > 0 && <b>{Math.min(99, unreadNotificationCount)}</b>}</button>
            {notificationToast && <section className={`notification-toast ${notificationToast.requiresAcknowledgement ? 'requires-confirmation' : ''}`} role="status" onClick={() => openNotificationDetail(notificationToast)}><i>{notificationToast.kind === 'update' ? '↑' : '●'}</i><div><strong>{notificationToast.title}</strong><p>{notificationToast.body}</p></div>{!notificationToast.requiresAcknowledgement && <button aria-label={tr('关闭','Close')} onClick={(event) => { event.stopPropagation(); setNotificationToast(null); }}>×</button>}</section>}
            {notificationsOpen && <section className="notification-center" onPointerDown={(event) => event.stopPropagation()}>
              <header><div><small>{tr('通知中心','Notification center')}</small><strong>{tr('应用内通知','In-app notifications')}</strong></div><button onClick={() => setNotificationsOpen(false)} aria-label={text('close')}>×</button></header>
              <div className="notification-list">{notifications.length ? notifications.map((notice) => <button key={notice.id} className={notice.read ? 'read' : ''} onClick={() => openNotificationDetail(notice)}><i>{notice.kind === 'error' ? '!' : notice.kind === 'action' ? '↗' : notice.requiresAcknowledgement ? '✓' : '•'}</i><span><strong>{notice.title}</strong><small>{notice.body}</small><em>{new Date(notice.createdAt).toLocaleString(uiLanguage)}</em></span></button>) : <p>{tr('目前没有通知。软件运行时会在这里接收任务结果、公告和异常提醒。','No notifications yet. While the app is running, task results, announcements, and alerts will appear here.')}</p>}</div>
              {!!notifications.length && <footer><button onClick={() => { setNotifications((items) => items.map((item) => ({ ...item, read: true }))); syncNotificationState([], 'read'); }}>{tr('全部标为已读','Mark all as read')}</button><button onClick={() => { syncNotificationState([], 'dismiss'); setNotifications([]); }}>{tr('清除全部','Clear all')}</button></footer>}
            </section>}
          </div>
          <button className={`${saveUi.className} ${saveUi.settled ? 'compact' : ''}`} disabled={saveUi.state === 'saving'} title={saveUi.settled ? `${saveUi.label} · ${saveUi.hint}` : saveUi.hint} aria-label={saveUi.label} onClick={() => saveCanvas()}>{saveUi.settled ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg> : <><span className="save-label-desktop">{saveUi.label}</span><span className="save-icon-mobile" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 4h11l3 3v13H5zM8 4v5h8V4M8 20v-6h8v6" /></svg></span></>}</button>
          <button className={`quiet-button icon-only more-button ${toolsOpen ? 'active' : ''}`} aria-label={tr('更多','More')} aria-expanded={toolsOpen} onClick={() => setToolsOpen((value) => { if (!value) { closeTransientPopovers({ keep: 'tools' }); setCanvasMenuOpen(false); setSearchOpen(false); setLibraryOpen(false); } else setExportMenuOpen(false); return !value; })}><svg className="app-icon ellipsis-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="18" cy="12" r="1.5" /></svg>{unreadNotificationCount > 0 && <i className="more-unread-dot" aria-hidden="true" />}</button>
          <div className={`topbar-tools ${toolsOpen ? 'open' : ''}`} onClick={() => { setToolsOpen(false); setExportMenuOpen(false); }}><span className="export-wrap" onClick={(event) => event.stopPropagation()}><button className={`quiet-button icon-only ${exportMenuOpen ? 'active' : ''}`} aria-label={say('导出与分享','Export and share')} title={say('导出与分享','Export and share')} aria-haspopup="menu" aria-expanded={exportMenuOpen} onClick={()=>setExportMenuOpen((open) => !open)}><AppIcon name="export" /><span className="tool-label">{tr('导出','Export')}</span></button>
            {exportMenuOpen && <div className="export-menu" role="menu">
              {exportFormats.map(([kind, label, hint]) => <button key={kind} role="menuitem" onClick={() => { setToolsOpen(false); void exportShareable(kind); }}><strong>{label}</strong><small>{hint}</small></button>)}
            </div>}</span>
          <button className="quiet-button history-button" disabled={!canUndo} onClick={undoDelete} aria-label={say('撤销','Undo')} title="Ctrl+Z"><AppIcon name="undo" /><span className="tool-label">{say('撤销','Undo')}</span></button>
        <button className="quiet-button history-button" disabled={!canRedo} onClick={()=>applyCanvasHistory(true)} aria-label={say('重做','Redo')} title="Ctrl+Shift+Z"><AppIcon name="redo" /><span className="tool-label">{say('重做','Redo')}</span></button>
        <button className="quiet-button icon-only" aria-label={text('fitCanvas')} title={text('fitCanvas')} onClick={fitView}><AppIcon name="fit" /><span className="tool-label">{tr('全览','Fit all')}</span></button>
          <button className="quiet-button icon-only" aria-label={text('autoLayout')} title={text('autoLayout')} onClick={autoLayout}><AppIcon name="arrange" /><span className="tool-label">{tr('整理','Arrange')}</span></button>
          <button className={minimapOpen ? 'quiet-button icon-only active' : 'quiet-button icon-only'} aria-label={text('minimap')} aria-pressed={minimapOpen} title={text('minimap')} onClick={() => setMinimapOpen((value) => !value)}><AppIcon name="map" /><span className="tool-label">{text('minimap')}</span></button>
          <button className={focusMode ? 'quiet-button icon-only active' : 'quiet-button icon-only'} aria-label={text('focusPath')} aria-pressed={focusMode} title={text('focusPath')} onClick={() => setFocusMode((value) => !value)}><AppIcon name="focus" /><span className="tool-label">{tr('聚焦','Focus')}</span></button>
          <div className="mobile-quick-row" onClick={(event) => event.stopPropagation()}><QuickThoughtSwitch enabled={quickThought} onToggle={() => { toggleQuickThought(); setToolsOpen(false); }} labels={quickCopy} /></div></div>
          {toolsOpen && (
            <MobileMoreMenu
              saveUi={saveUi}
              exportMenuOpen={exportMenuOpen}
              setExportMenuOpen={setExportMenuOpen}
              exportFormats={exportFormats}
              exportShareable={exportShareable}
              canUndo={canUndo}
              canRedo={canRedo}
              undoDelete={undoDelete}
              applyCanvasHistory={applyCanvasHistory}
              fitView={fitView}
              focusPhoneCanvas={focusPhoneCanvas}
              nodesCount={nodes.length}
              createGroupFrame={createGroupFrame}
              minimapOpen={minimapOpen}
              setMinimapOpen={setMinimapOpen}
              focusMode={focusMode}
              setFocusMode={setFocusMode}
              quickThought={quickThought}
              toggleQuickThought={toggleQuickThought}
              quickCopy={quickCopy}
              libraryOpen={libraryOpen}
              setLibraryOpen={setLibraryOpen}
              libraryCount={libraryItems.length}
              toggleFloatingPanel={toggleFloatingPanel}
              setSearchOpen={setSearchOpen}
              setCanvasMenuOpen={setCanvasMenuOpen}
              notificationsOpen={notificationsOpen}
              setNotificationsOpen={setNotificationsOpen}
              unreadNotificationCount={unreadNotificationCount}
              closeTransientPopovers={closeTransientPopovers}
              openSettings={openSettings}
              onOpenCloud={() => cloudActionsRef.current?.openPanel?.()}
              saveCanvas={saveCanvas}
              autoLayout={autoLayout}
              mobileSelectMode={mobileSelectMode}
              onToggleSelectMode={() => {
                setMobileSelectMode((on) => {
                  if (on) clearSelection();
                  return !on;
                });
              }}
              onClose={() => setToolsOpen(false)}
              tr={tr}
              say={say}
              text={text}
            />
          )}
          {window.wonderfulWindow&&<div className="window-controls"><button aria-label={tr('最小化','Minimize')} onClick={() => window.wonderfulWindow?.minimize?.()}>—</button><button aria-label={tr('切换窗口大小','Toggle window size')} onClick={() => window.wonderfulWindow?.maximize?.()}>□</button><button className="window-close" aria-label={tr('关闭 Wendaflow','Close Wendaflow')} onClick={() => persistCurrentCanvas().then(()=>window.wonderfulWindow?.close?.()).catch(error=>setStorageWarning(error.message))}>×</button></div>}
        </div>
      </header>

      <nav className="rail" aria-label={tr('主导航','Main navigation')}>
        <button className={`rail-button ${canvasMenuOpen ? 'active' : ''}`} aria-label={text('allCanvases')} title={`${text('allCanvases')} (Ctrl P)`} onClick={()=>{if(canvasMenuOpen&&canvasManagementOpen)closeCanvasHome();else void showCanvasHome('all',true);}}><AppIcon name="canvases" /><span className="rail-label">{tr('画布','Canvas')}</span></button>
        <button className={`rail-button search-rail ${searchOpen ? 'active' : ''}`} aria-label={text('search')} title={`${text('search')} (Ctrl K)`} onClick={() => { toggleFloatingPanel('search', searchOpen, setSearchOpen); setCanvasMenuOpen(false); setLibraryOpen(false); }}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></svg><span className="rail-label">{text('search')}</span></button>
        <button className={`rail-button ${libraryOpen ? 'active' : ''}`} aria-label={text('library')} title={text('library')} onClick={() => { toggleFloatingPanel('library', libraryOpen, setLibraryOpen); setSearchOpen(false); setCanvasMenuOpen(false); }}><AppIcon name="library" /><span className="rail-label">{text('library')}</span></button>
        <button className={`rail-button ${threadLeafId ? 'active' : ''}`} aria-label={tr('线程视图','Thread view')} title={`${tr('线程视图','Thread view')} (T)`} onClick={() => toggleThread()}><AppIcon name="thread" /><span className="rail-label">{tr('线程','Thread')}</span></button>
        {vaultPlugin.enabled && !PUBLIC_WEB && (
          <button className={`rail-button ${vaultPlugin.drawerOpen ? 'active' : ''}`} aria-label={tr('知识库','Vault Bridge')} title={tr('Obsidian / 本地知识库','Obsidian / Local Vault')} onClick={vaultPlugin.toggleDrawer}><AppIcon name="vault" /><span className="rail-label">{tr('知识库','Vault')}</span></button>
        )}
        <button className="rail-button rail-help" aria-label={say('快捷键帮助','Keyboard shortcuts')} title={`${say('快捷键帮助','Keyboard shortcuts')} (?)`} onClick={()=>setShortcutHelp(true)}><AppIcon name="help" /></button>
        <div className="rail-spacer" />
        <button className="rail-button" aria-label={text('settings')} title={text('settings')} onPointerDown={(event) => { event.stopPropagation(); openSettings(); }} onClick={openSettings}><AppIcon name="settings" /><span className="rail-label">{text('settings')}</span></button>
      </nav>

      {canvasMenuOpen&&<CanvasHome managementOpen={canvasManagementOpen} onManagementChange={open=>{setCanvasManagementOpen(open);if(open&&!PUBLIC_WEB)void refreshSavedCanvases();}} items={pickerItems} meta={workspaceMeta} summaries={canvasSummaries} filter={canvasFilter} setFilter={setCanvasFilter} cloudUser={cloudState.user} onOpenCloud={()=>{setCanvasMenuOpen(false);cloudActionsRef.current?.openPanel?.();}} onOpen={openPickerCanvas} onCreate={createCanvas} onImport={()=>canvasImportRef.current?.click()} onStar={id=>changeWorkspace(meta=>({...meta,cards:{...meta.cards,[id]:{...meta.cards[id],starred:!meta.cards[id]?.starred}}}))} onRename={renameCanvas} onMove={setCanvasGroup} onTrash={moveCanvasesToTrash} onRestore={restoreBrowserCanvases} onDuplicate={duplicateBrowserCanvas} onExport={exportCanvases} canReturn={Boolean(activeCanvasId)&&!workspaceMeta.cards[activeCanvasId]?.trashedAt} onClose={closeCanvasHome} onGroupRename={(id,name)=>changeWorkspace(meta=>({...meta,groups:meta.groups.map(g=>g.id===id?{...g,name:name.trim().slice(0,60)}:g)}))} onGroupDelete={removeCanvasGroup} onGroupCreate={createCanvasGroup} onGroupMove={moveCanvasGroup} onGroupColor={updateCanvasGroupColor} activeId={activeCanvasId} autosaveEnabled={autosavePolicy[activeCanvasId]===true} publicWeb={PUBLIC_WEB} archives={PUBLIC_WEB?[]:savedCanvases} archiveTrash={PUBLIC_WEB?[]:trashCanvases} onArchiveOpen={openSavedCanvas} onArchiveTrash={deleteSavedCanvas} onArchiveRestore={restoreSavedCanvas} say={say} time={value=>formatCanvasTime(value,uiLanguage)}/>}
      {workspaceBusy&&<div className="workspace-loading" role="status">{say('正在打开画布…','Opening canvas…')}</div>}
      <input ref={canvasImportRef} type="file" accept=".wdf,application/x-branchspace-wdf" hidden onChange={importProject}/>

      <main
        ref={canvasRef} inert={workspaceBusy||canvasMenuOpen?true:undefined} style={workspaceMeta.cards[activeCanvasId]?.trashedAt?{visibility:'hidden'}:undefined} aria-hidden={canvasMenuOpen} data-drop-label={tr("松开以添加文件","Release to add files")} data-drop-hint={tr("支持图片、文档、代码与其他附件","Images, documents, code, and other attachments")}
        className={`canvas ${quickThought ? 'quick-thinking' : ''} ${panning ? 'panning' : ''} ${dragging?.started ? 'dragging-cards' : ''} ${marquee ? 'marquee-active' : ''} ${canvasFileDragActive ? 'file-drag-active' : ''} ${canvasTransition ? `canvas-${canvasTransition}` : ''}`}
        onPointerDown={beginPan}
        onPointerMove={movePointer}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={(event) => { if (event.pointerType === 'touch') return; endPointer(event); }}
        onWheel={zoomCanvas}
        onDoubleClick={handleCanvasDoubleClick}
        onContextMenu={event=>{if(marqueeRef.current){event.preventDefault();return;}if(event.shiftKey||event.target.closest('input, textarea, [contenteditable="true"]'))return;event.preventDefault();if(Date.now()<suppressContextMenuUntilRef.current)return;if(quickThought){if(!quickBlankClick.current&&!relationDragRef.current)openQuickMenu(event);return;}if(!event.target.closest('.node,button,textarea,input,select,.composer')){setContextMenuClosing(false);setContextMenu({kind:'canvas',x:event.clientX,y:event.clientY,point:clientWorld(event),openedAt:Date.now()});}}}
        onDragEnter={handleCanvasDragEnter}
        onDragOver={handleCanvasDragOver}
        onDragLeave={handleCanvasDragLeave}
        onDrop={handleCanvasDrop}
      >
        {PUBLIC_WEB && <aside className="public-web-note">{say('本地画布保存在此浏览器 · 登录后可主动上传并同步 · AI 需自备密钥。','Local canvases stay in this browser · Sign in to upload and sync · Bring your own API key.')} <a href="source.tar.gz">{say('源码','Source')}</a></aside>}
        {canvasHints && <div className="canvas-hint">{quickThought ? quickCopy.sliceHint + say(' · Shift+右键拖动引用',' · Shift+right-drag to reference') : copy.canvasHint}</div>}
        {(() => {
          const liveMultiCount = marquee && marqueePreviewRef.current ? marqueePreviewRef.current.ids.size : selectedIds.size;
          const showMultiCount = liveMultiCount > 1;
          const showMultiActions = selectedIds.size > 1 && !marquee;
          const displayMultiCount = showMultiCount ? liveMultiCount : lastMultiCountRef.current;
          return (
            <div className={`multi-selection-bar${showMultiCount || showMultiActions ? ' is-active' : ''}`} onPointerDown={(event) => event.stopPropagation()}>
              <div ref={multiCountElRef} className="multi-selection-count" hidden={!showMultiCount}>{tr(`已选择 ${displayMultiCount} 个节点 · 可一起拖动或删除`,`${displayMultiCount} nodes selected · Drag or delete them together`)}</div>
              <button
                type="button"
                className={`multi-selection-action${showMultiActions ? ' is-visible' : ''}`}
                title="Ctrl+G"
                tabIndex={showMultiActions ? 0 : -1}
                aria-hidden={!showMultiActions}
                onClick={() => { if (showMultiActions) createGroupFrame(); }}
              >
                <AppIcon name="group" />
                <span>{tr('建分组框','Create group frame')}</span>
              </button>
              <button
                type="button"
                className={`multi-selection-action danger${showMultiActions ? ' is-visible' : ''}`}
                title="Delete"
                tabIndex={showMultiActions ? 0 : -1}
                aria-hidden={!showMultiActions}
                onClick={() => { if (showMultiActions) deleteSelection(); }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6 4.5V3.2a.7.7 0 0 1 .7-.7h2.6a.7.7 0 0 1 .7.7v1.3M4.5 4.5l.6 8.1a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.1M6.8 7.2v3.6M9.2 7.2v3.6" /></svg>
                <span>{tr('删除','Delete')}</span>
              </button>
            </div>
          );
        })()}
        {!nodes.length && <div className="empty-welcome"><strong>{quickThought?quickCopy.newIdea:copy.empty}</strong><span>{quickThought?quickCopy.sliceHint:copy.emptyHint}</span>
          {!quickThought && <div className="empty-starters">{[
            ['conversation', tr('拆解一个目标','Break down a goal'), tr('帮我把这个目标拆成几个可执行的阶段：','Help me break this goal into a few doable stages:')],
            ['thought', tr('先写下想法','Jot down ideas'), ''],
            ['draw', tr('画一张流程图','Draw a flowchart'), tr('画出这个流程：','Draw this process:')],
            ...(PUBLIC_WEB ? [] : [['action', tr('让 Pi 整理文件夹','Have Pi tidy a folder'), tr('看看工作目录里有什么，给出整理建议，先不要改动文件。','Look through the working folder and suggest how to organize it; do not change any files yet.')]]),
          ].map(([type, label, prompt]) => <button key={type} onClick={() => { setNodeType(type); setDraft(prompt); setRootComposerOpen(true); window.setTimeout(() => document.querySelector('.composer textarea')?.focus(), 0); }}>{label}</button>)}</div>}
        </div>}
        {marquee && (() => { const m = marqueeLiveRef.current ? { ...marquee, ...marqueeLiveRef.current } : marquee; return <div ref={marqueeElRef} className="selection-marquee" style={{ transform: `translate3d(${Math.min(m.startX, m.x)}px, ${Math.min(m.startY, m.y)}px, 0)`, width: Math.abs(m.x - m.startX), height: Math.abs(m.y - m.startY) }} />; })()}
        <svg ref={quickSliceTrailRef} className="quick-slice-trail" style={{display:'none'}} aria-hidden="true"><polyline /></svg>
        <svg ref={connectionsRef} className="connections" style={{ transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})` }}>
          <defs>
            <marker id="connection-arrow" viewBox="0 0 12 12" refX="10.8" refY="6" markerWidth="11.5" markerHeight="11.5" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M 0.6 1.5 L 11.2 6 L 0.6 10.5 L 3 6 z" className="connection-arrowhead" />
            </marker>
          </defs>
          {relationDrag?.quick && (() => {
            const source = graph.byId.get(relationDrag.sourceId);
            if (!source) return null;
            const size = nodeSizes.get(source.id) || {width: 95, height: 47};
            const rect = relationRectRef.current || canvasRef.current.getBoundingClientRect();
            const x1 = source.x + size.width, y1 = source.y + size.height / 2;
            const x2 = (relationDrag.x - rect.left - viewport.x) / viewport.zoom;
            const y2 = (relationDrag.y - rect.top - viewport.y) / viewport.zoom;
            const bend = Math.max(32, Math.abs(x2 - x1) * .45);
            return <path className={`thought-drag-line ${relationDrag.invalidTargetId ? 'invalid' : ''}`} d={`M ${x1} ${y1} C ${x1+bend} ${y1}, ${x2-bend} ${y2}, ${x2} ${y2}`} />;
          })()}
          {renderedConnections.relations.map(({source,target,type,relationId,index}) => {
            if (!target) return null;
            const sourceSize = nodeSizesRef.current.get(source.id) || nodeSizes.get(source.id) || { width: source.manualWidth || 224, height: source.manualHeight || 110 };
            const targetSize = nodeSizesRef.current.get(target.id) || nodeSizes.get(target.id) || { width: target.manualWidth || 224, height: target.manualHeight || 110 };
            const deletingRelation = removingRelation && removingRelation.sourceId === source.id && removingRelation.targetId === target.id;
            const connectionKey = `relation:${source.id}:${target.id}:${type}`;
            return <path key={relationId || `link-${source.id}-${target.id}-${type}-${index}`} data-connection-key={connectionKey} data-connection-kind="relation" data-source-id={source.id} data-target-id={target.id} data-connection-type={type} markerEnd="url(#connection-arrow)" className={`connection relation-connection ${type} ${selectedConnections.some((item) => item.key === connectionKey) ? 'line-selected' : ''} ${deletingRelation ? 'deleting' : ''}`} d={connectionPath('relation', source, target, sourceSize, targetSize)} onClick={(event) => { event.stopPropagation(); setRelationEditorClosing(false); setEditingRelation({ sourceId: source.id, targetId: target.id, type }); }} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); if(quickThought&&(quickBlankClick.current||Date.now()<suppressContextMenuUntilRef.current))return; setContextMenu({ kind: 'relation', sourceId: source.id, targetId: target.id, type, x: event.clientX, y: event.clientY, openedAt: Date.now() }); }} />;
          })}
          {renderedConnections.parents.map(({node,parent,extra}) => {
            const parentSize = nodeSizesRef.current.get(parent.id) || nodeSizes.get(parent.id) || { width: parent.manualWidth || 224, height: parent.manualHeight || 110 };
            const nodeSize = nodeSizesRef.current.get(node.id) || nodeSizes.get(node.id) || { width: node.manualWidth || 224, height: node.manualHeight || 110 };
            const active = activeIds.has(parent.id) && activeIds.has(node.id);
            const folding = foldingId && graph.isDescendant(node.id,foldingId);
            const revealing = (revealingId && graph.isDescendant(node.id,revealingId)) || restoringIds.has(node.id);
            const deleting = deletingIds.has(node.id) || deletingIds.has(parent.id);
            const connectionKey = `parent:${parent.id}:${node.id}`;
            // A Pi card that is still running gets a light travelling along the line into it.
            const flowing = node.type === 'action' && node.status === 'running';
            const line = <path key={extra ? `${parent.id}>${node.id}` : node.id} data-parent-id={parent.id} data-child-id={node.id} data-connection-key={connectionKey} data-connection-kind="parent" pathLength="1" markerEnd="url(#connection-arrow)" className={`${active ? 'connection active' : 'connection'} ${extra ? 'extra-parent' : ''} ${selectedConnections.some((item) => item.key === connectionKey) ? 'line-selected' : ''} ${relationDrag?.intent==='reparent' && !relationDrag.extra && !extra && relationDrag.targetId===node.id ? 'reparent-preview' : ''} ${node.id === newNodeId ? 'newborn' : ''} ${folding ? 'folding' : ''} ${revealing ? 'revealing' : ''} ${deleting ? 'deleting' : ''}`} d={connectionPath('parent', parent, node, parentSize, nodeSize)} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); if(quickThought&&(quickBlankClick.current||Date.now()<suppressContextMenuUntilRef.current))return; setContextMenu({ kind: 'parent', childId: node.id, parentId: parent.id, x: event.clientX, y: event.clientY, openedAt: Date.now() }); }} />;
            return flowing ? <React.Fragment key={extra ? `${parent.id}>${node.id}` : node.id}>{line}<path className="connection-flow" data-parent-id={parent.id} data-child-id={node.id} data-connection-key={connectionKey} data-connection-kind="parent" pathLength="1" aria-hidden="true" d={connectionPath('parent', parent, node, parentSize, nodeSize)} /></React.Fragment> : line;
          })}
        </svg>
        {lineSelectionMenu && selectedConnections.length > 0 && <ExitAnimated as="section" exit={BOTTOM_TOAST_EXIT} className="line-selection-menu" onPointerDown={(event) => event.stopPropagation()}><span>{tr(`已选 ${selectedConnections.length} 条连线`,`${selectedConnections.length} connections selected`)}</span><small>{selectedConnections.some((item) => item.kind === 'parent') ? tr('包含继承关系；删除会解除父子继承。','Includes inheritance links; deleting removes the parent-child relationship.') : tr('可批量移除引用或合并关系。','Remove reference or merge links in a batch.')}</small><div><button onClick={() => { setSelectedConnections([]); setLineSelectionMenu(null); }}>{tr('取消','Cancel')}</button><button className="danger" onClick={() => removeConnections()}>{tr('删除连线','Delete links')}</button></div></ExitAnimated>}
        <div ref={worldRef} className="world" style={{ transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`, '--semantic': previewEnabled ? semanticPreview(viewport.zoom) : 0 }}><div ref={crispRef} className="world-scale">
          {quickThought && quickEditor && graph.byId.get(quickEditor.id) && <ThoughtEditor hints={editorHints} say={say} editor={quickEditor} node={graph.byId.get(quickEditor.id)} labels={quickCopy} onChange={value=>setQuickEditor(e=>({...e,value}))} onDone={saveQuickIdea} onCancel={cancelQuickIdea} />}
          {renderedNodes.map((node) => {
            const selectedNode = selectedIds.has(node.id) && !inspectorClosing;
            if (isGroupNode(node)) {
              const insideIds = containedNodeIds(node, nodes, nodeSizes);
              const cardCount = insideIds.filter((id) => !isGroupNode(graph.byId.get(id))).length;
              const groupMuted = focusMode && !selectedNode && !insideIds.some((id) => activeIds.has(id));
              const bigTitle = isBigTitleActive(node, viewport, viewportSizeRef.current);
              return (
                <GroupFrame
                  key={node.id}
                  node={node}
                  selected={selectedNode}
                  soleSelected={selectedNode && selectedIds.size === 1}
                  dragging={Boolean(dragging?.started && dragging.ids.includes(node.id))}
                  resizing={resizing?.id === node.id}
                  muted={groupMuted}
                  newborn={node.id === newNodeId}
                  deleting={deletingIds.has(node.id)}
                  editing={editingGroupId === node.id}
                  bigTitle={bigTitle}
                  cardCount={cardCount}
                  colors={NODE_COLORS}
                  colorLabel={colorLabel}
                  onDragStart={beginNodeDrag}
                  onResizeStart={beginResize}
                  onContextMenu={(event, target) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const nextMenu = resolveContextMenuOpen(target.id, selectedIds);
                    if (nextMenu.keepSelection) {
                      setSelectedId(target.id);
                      setSelectedConnections([]);
                      setLineSelectionMenu(null);
                    } else {
                      selectNode(target.id);
                    }
                    setContextMenuClosing(false);
                    setContextMenu({ kind: 'node', nodeId: target.id, ids: nextMenu.ids, x: event.clientX, y: event.clientY, openedAt: Date.now() });
                  }}
                  onStartRename={(target) => { selectNode(target.id); setInspectorOpen(false); setEditingGroupId(target.id); }}
                  onCommitRename={commitGroupRename}
                  onCancelRename={() => setEditingGroupId(null)}
                  onRecolor={recolorGroup}
                  onToggleCollapse={toggleGroupCollapse}
                  onToggleLock={toggleGroupLock}
                  onToggleAutoFit={toggleGroupAutoFit}
                  onCycleBorderStyle={cycleGroupBorderStyle}
                  onZoomToGroup={zoomToGroup}
                  onFit={fitGroupToCards}
                  onSelectInside={selectGroupContents}
                  onUngroup={(id) => deleteSelection(new Set([id]))}
                  tr={tr}
                />
              );
            }
            const muted = focusMode && !activeIds.has(node.id);
            // There is one semantic preview layout. Going further out scales
            // the canvas itself, but never switches cards into a second,
            // differently shaped compact preview.
            const textThought = node.type === 'thought' && !node.attachments?.length;
            const detailLevel = !textThought && previewEnabled && viewport.zoom < 0.54 ? 'summary' : 'full';
            const readingSize = node.manualWidth && !(node.type==='thought'&&node.attachments?.length&&!node.manualHeight) ? 'manual-size' : node.content.length > 650 ? 'long-answer' : node.content.length > 220 ? 'medium-answer' : 'short-answer';
            const mediaTitle=node.type==='thought'&&node.attachments?.some(item=>item.name===node.title)&&!node.content?'':node.title;
            const displayTitle = mediaTitle || node.prompt || node.content || (node.type==='thought'?say('空想法','Empty idea'):tr('未命名节点', 'Untitled node'));
            const longPreviewTitle = [...(displayTitle || '')].length > 13;
            // Let CSS interpolate these dimensions from --semantic. Updating
            // a CSS variable on the world every animation frame is smoother
            // than waiting for React's deliberately throttled viewport render.
            const fullWidth = node.manualWidth || (node.type==='thought'&&node.attachments?.length?320:node.type==='action'&&node.content.length > 400 ? 540 : node.type==='action'&&(node.status==='running'||node.content.length > 120) ? 440 : node.content.length > 650 ? 380 : node.content.length > 220 ? 290 : longPreviewTitle ? 292 : 224);
            const previewWidth = Math.min(fullWidth, longPreviewTitle ? fullWidth : 184);
            // Preview cards are title-first.  Work out the space the actual
            // preview title needs instead of relying on a fixed two-line box:
            // action titles are commonly long and were being clipped by that
            // old constraint.
            const previewTitleLines = Math.min(4, Math.max(1, Math.ceil([...displayTitle].length / Math.max(7, Math.floor((previewWidth - 30) / 22)))));
            const previewHeight = longPreviewTitle ? Math.min(224, 84 + previewTitleLines * 32) : 110;
            const previewFullHeight = previewFullSizes.get(node.id)?.height || (node.content.length > 650 ? 390 : node.content.length > 220 ? 285 : 180);
            const childCount = graph.children.get(node.id)?.length || 0;
            const hiddenCount = graph.descendantCount.get(node.id) || 0;
            const folding = foldingId && graph.isDescendant(node.id,foldingId);
            const revealing = (revealingId && graph.isDescendant(node.id,revealingId)) || restoringIds.has(node.id);
            return (
              <SurfaceErrorBoundary
                key={node.id}
                variant="card"
                resetKey={`${node.id}:${node.content?.length || 0}:${node.status || ''}:${editingNode === node.id}`}
                title={node.title || undefined}
                style={{ transform: `translate(${node.x}px, ${node.y}px)` }}
                tr={tr}
              >
                <CanvasCard node={node} runtime={cardRuntime} renderData={cardRenderData} uiLanguage={uiLanguage}
                  showThinking={shouldShowNodeThinking(node)} tabIndex={node.id===selectedId?0:-1}
                  className={`node ${node.type} ${readingSize} ${textThought ? 'text-thought' : ''} ${quickThought && quickEditor?.id === node.id ? 'quick-editing' : ''} ${relationDrag?.targetId === node.id ? 'connection-target' : ''} ${relationDrag?.invalidTargetId === node.id ? 'connection-invalid' : ''} ${previewLayoutActive && !node.manualWidth && !textThought ? 'preview-reserve' : ''} ${node.color ? 'colored' : ''} ${longPreviewTitle ? 'preview-long-title' : ''} ${selectedNode ? 'selected' : ''} ${node.id === selectedId && selectedIds.size > 1 ? 'primary-selected' : ''} ${muted ? 'muted' : ''} ${dragging?.started && dragging.ids.includes(node.id) ? 'dragging' : ''} ${resizing?.id === node.id ? 'resizing' : ''} ${editingNode === node.id ? 'inline-editing' : ''} ${node.id === newNodeId ? 'newborn' : ''} ${folding ? 'folding' : ''} ${revealing ? 'revealing' : ''} ${deletingIds.has(node.id) ? 'deleting' : ''} ${detailLevel}`}
                  style={{ transform: `translate(${node.x}px, ${node.y}px)`, '--full-width': `${fullWidth}px`, '--preview-width': `${previewWidth}px`, '--preview-height': `${previewHeight}px`, '--preview-title-height': `${previewTitleLines * 1.2}em`, '--full-card-height': `${Math.max(previewHeight, previewFullHeight)}px`, '--preview-content-top': `${longPreviewTitle ? 96 : 69}px`, ...(node.color ? { '--node-tint': node.color, '--node-accent': groupAccentColor(node.color) } : {}), ...(node.manualWidth ? { '--full-height': `${node.manualHeight || 110}px`, '--full-read-height': `${Math.max(0, (node.manualHeight || 110) - 82)}px` } : {}), ...(editingNode === node.id && inlineEditSize ? { '--edit-width': `${inlineEditSize.width}px`, '--edit-height': `${inlineEditSize.height}px` } : {}) }}
                  view={{comfyTools:comfyPlugin.enabled,vaultTools:vaultPlugin.enabled,dragHint:say('拖动标题或边框移动；空格拖动平移画布','Drag title or border to move; Space-drag to pan'),captionless:node.type==='thought'&&!!node.attachments?.length&&!mediaTitle&&!node.content,editing:editingNode===node.id,editDraft:editingNode===node.id?editDraft:null,previewContentPhase,displayTitle,childCount,hiddenCount,collapsed:collapsedIds.has(node.id),branching:branchingFrom===node.id}}
                />
              </SurfaceErrorBoundary>
            );
          })}
          {mindMapState.nodeId && mindMapState.suggestions.map((title, index) => {
            const parent = nodes.find((node) => node.id === mindMapState.nodeId);
            if (!parent) return null;
            const parentSize = nodeSizes.get(parent.id) || { width: parent.manualWidth || 224, height: parent.manualHeight || 110 };
            const kept = mindMapState.selected.includes(title);
            const kind = {ideas:copy.idea,counterpoints:tr('反驳','Counterpoint'),actions:copy.action,questions:tr('问题','Question')}[mindMapState.mode] || tr('问题','Question');
            return <article key={`candidate-${title}-${index}`} className={`mindmap-candidate ${kept ? 'kept' : 'excluded'}`} style={{ transform: `translate(${parent.x + parentSize.width + 96}px, ${parent.y + (index - (mindMapState.suggestions.length - 1) / 2) * 126}px)` }}><small>{tr("AI 候选 ·","AI candidate · ")}{kind}</small><strong>{title}</strong></article>;
          })}
        </div></div>

        {!quickThought && branchSource && (
          <section className={`composer ${composerClosing ? 'closing' : 'branching'} ${composerFileDragActive ? 'file-drag-active' : ''} ${mobileComposerToolsOpen ? 'mobile-tools-open' : ''}`} data-drop-label={copy.dropChat} aria-label={tr("创建分支","Create branch")} onDragEnter={handleComposerDragEnter} onDragOver={handleComposerDragOver} onDragLeave={handleComposerDragLeave} onDrop={handleComposerDrop}>
            <div className="mobile-composer-bar">
              <span className="mobile-composer-context">↳ {branchSource.title || say('追问','Branch')}</span>
              {(nodeType !== 'conversation' || comfyPlugin.active || aiControlPlugin.active || debatePlugin.active) && (
                <button type="button" className="mobile-composer-mode-chip" onClick={() => setMobileComposerToolsOpen((v) => !v)}>
                  {comfyPlugin.active ? 'ComfyUI' : aiControlPlugin.active ? tr('AI 操控','AI Control') : debatePlugin.active ? tr('辩论','Debate') : nodeType === 'thought' ? copy.idea : nodeType === 'draw' ? tr('绘图','Draw') : copy.action}
                </button>
              )}
              <button type="button" className="mobile-composer-dismiss" aria-label={tr('取消创建分支','Cancel branch')} onClick={closeBranch}>×</button>
            </div>
            <div className="composer-context-row">{renderModeSwitch()}
              <div className="composer-context">{tr(`新分支 · 从「${branchSource.title}」开始`,`New branch · from “${branchSource.title}”`)}</div>
              {renderPiSessionPills(branchSource)}
              <button className={`context-toggle ${contextInspectorOpen ? 'active' : ''}`} onClick={() => setContextInspectorOpen((value) => !value)}>{text('context')} {contextPlan(nodes, branchSource.id, [...excludedContextIds], pendingContextRelations).length} · {tr('附件','Attachments')} {contextAttachments(nodes, branchSource.id, attachments, [...excludedContextIds], pendingContextRelations).length}</button>
              <button className="composer-close" aria-label={tr('取消创建分支','Cancel branch')} onClick={closeBranch}>×</button>
            </div>
            {contextInspectorOpen && <div className="context-inspector"><header><strong>{tr("发送前上下文检查器","Pre-send context inspector")}</strong><span>{tr("点击节点可临时排除","Click a node to exclude it temporarily")}</span></header><p className="context-summary">{tr(`当前将发送 ${contextPlan(nodes, branchSource.id, [...excludedContextIds], pendingContextRelations).length} 条上下文；已排除 ${excludedContextIds.size} 条。排除节点会同时移除它携带的附件，但不会删除画布上的关系。`,`Sending ${contextPlan(nodes, branchSource.id, [...excludedContextIds], pendingContextRelations).length} context nodes; ${excludedContextIds.size} excluded. Excluding a node also excludes its attachments, without deleting any links.`)}</p><div>{contextPlan(nodes, branchSource.id, [], pendingContextRelations).map(({ node, relation }, index) => { const excluded = excludedContextIds.has(node.id); const fileCount = (node.attachments || []).length; return <button key={node.id} className={excluded ? 'excluded' : ''} onClick={() => setExcludedContextIds((current) => { const next = new Set(current); if (next.has(node.id)) next.delete(node.id); else next.add(node.id); return next; })}><i>{excluded ? '−' : index + 1}</i><span><strong>{node.title}</strong><small>{relation === 'merge' ? tr('合并上下文',"Merged context") : relation === 'reference' ? tr('引用上下文',"Referenced context") : node.type === 'thought' ? tr('想法背景',"Idea background") : tr('继承上下文',"Inherited context")}</small></span>{fileCount > 0 && <em>{tr(`${fileCount} 个附件`,`${fileCount} attachments`)}</em>}</button>; })}</div></div>}
            {renderPiRunningStrip(branchSource)}
            <button type="button" className={`mobile-composer-plus ${mobileComposerToolsOpen ? 'open' : ''}`} aria-label={say('更多输入选项','More composer options')} aria-expanded={mobileComposerToolsOpen} onClick={() => setMobileComposerToolsOpen((v) => !v)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
            <SuggestTextarea value={draft} onChange={setDraft} onSubmit={runningPiSource(branchSource) ? () => void sendToRunningPi(branchSource, 'followUp') : createBranch} onModSubmit={runningPiSource(branchSource) ? () => void sendToRunningPi(branchSource, 'steer') : undefined} placeholder={comfyPlugin.active ? comfyPlugin.placeholder : aiControlPlugin.active ? aiControlPlugin.placeholder : debatePlugin.active ? debatePlugin.placeholder : nodeType === 'draw' ? tr('描述要画的图，新节点会接在画布右侧……','Describe the diagram; new cards are added to the right…') + (drawThinkingOn ? tr('（思考已开启，会更慢）','(thinking is on, so it is slower)') : '') : nodeType === 'action' && actionRunner === 'pi' ? (runningPiSource(branchSource) ? tr('给正在运行的 Pi 补充指令：回车排队，⌘/Ctrl+回车立即引导','Tell the running Pi more: Enter queues, Cmd/Ctrl+Enter steers now') : tr('让 Pi 接着做什么……','What should Pi do next…') + '  ' + (effectiveFolder ? tr('@ 引用文件 · / 命令和技能 · ! 直接运行命令', '@ files · / commands and skills · ! run a command') : tr('/ 命令和技能 · ! 直接运行命令', '/ commands and skills · ! run a command'))) : tr('沿着这个节点继续思考，或交给 AI 执行……','Continue from this node, or ask AI to act…')} {...suggestProps} />
            {!!attachments.length && <div className="attachment-chips">{attachments.map((item) => <button key={item.id} onClick={() => setAttachments((current) => current.filter((attachment) => attachment.id !== item.id))}>{item.name}<span>×</span></button>)}</div>}
            <div className="composer-bottom"><button className="attach-button" aria-label={copy.attach} title={copy.attach} onClick={() => attachmentRef.current?.click()}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 7.4 8.2 12.2a3 3 0 0 1-4.3-4.2l5-5a2 2 0 0 1 2.8 2.9l-5 5a1 1 0 0 1-1.4-1.4L9.6 5" /></svg></button><input ref={attachmentRef} type="file" multiple hidden onChange={addAttachments} />
              {(nodeType === 'conversation' || nodeType === 'draw' || aiControlPlugin.active || debatePlugin.active) && renderConversationControls()}
              {debatePlugin.active && debatePlugin.renderComposerControls()}
              {comfyPlugin.active && comfyPlugin.renderComposerControls()}
              {nodeType === 'action' && renderActionRunnerControls()}
              {nodeType === 'conversation' && <span className="parallel-anchor">
                <button
                  type="button"
                  className={`parallel-toggle ${parallelMode ? 'active' : ''} ${parallelMenuOpen ? 'open' : ''}`}
                  aria-expanded={parallelMenuOpen}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setChatOptionsOpen(false);
                    setActionOptionsOpen(false);
                    if (!parallelMode) {
                      setParallelMode(true);
                      setParallelModels((current) => {
                        const valid = pruneParallelSelection(current, parallelModelItems);
                        if (valid.size === 0 && model && parallelModelItems.some((item) => item.value === model)) valid.add(model);
                        return valid;
                      });
                      setParallelMenuOpen(true);
                      return;
                    }
                    setParallelMenuOpen((value) => !value);
                  }}
                >
                  <svg className="parallel-icon" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M2.5 8h3M5.5 8c1.5 0 1.5-3.5 3.5-3.5h4.5M5.5 8c1.5 0 1.5 3.5 3.5 3.5h4.5M11.5 2.5 13.5 4.5 11.5 6.5M11.5 9.5 13.5 11.5 11.5 13.5" />
                  </svg>
                  <span>{tr('并行','Parallel')}</span>
                  {parallelMode && <b className={`parallel-count ${activeParallelCount >= 2 ? 'ready' : ''}`}>{activeParallelCount}</b>}
                  <i className="parallel-caret" aria-hidden="true">⌄</i>
                </button>
                {parallelMenuOpen && <ExitAnimated as="div" exit={POP_EXIT} className="parallel-pop" role="dialog" aria-label={tr('同时问几个模型','Ask several models at once')} onWheel={handleContentWheel}>
                  <ParallelModelPicker
                    items={parallelModelItems}
                    selected={parallelModels}
                    currentModel={model}
                    onToggle={(value) => setParallelModels((current) => {
                      const next = pruneParallelSelection(current, parallelModelItems);
                      if (next.has(value)) next.delete(value);
                      else next.add(value);
                      return next;
                    })}
                    onReplaceSelection={(nextSet) => setParallelModels(nextSet)}
                    onTurnOff={() => { setParallelMode(false); setParallelMenuOpen(false); }}
                    onDone={() => setParallelMenuOpen(false)}
                    tr={tr}
                  />
                </ExitAnimated>}
              </span>}
              
              <span className="shortcut">{copy.shortcut}</span>
              <button className="send-button" onClick={runningPiSource(branchSource) ? () => void sendToRunningPi(branchSource, 'followUp') : createBranch}>{drawBusy && (nodeType === 'draw' || aiControlPlugin.active || debatePlugin.active) ? '■' : '↑'}</button>
            </div>
          </section>
        )}
        {!quickThought && (!nodes.length || rootComposerOpen) && <section className={`composer branching empty-composer root-composer ${rootComposerClosing ? 'closing' : ''} ${composerFileDragActive ? 'file-drag-active' : ''} ${mobileComposerToolsOpen ? 'mobile-tools-open' : ''}`} data-drop-label={copy.dropChat} aria-label={tr("创建新的起点","Create a starting point")} onDragEnter={handleComposerDragEnter} onDragOver={handleComposerDragOver} onDragLeave={handleComposerDragLeave} onDrop={handleComposerDrop}>{(nodes.length > 0 || nodeType !== 'conversation' || comfyPlugin.active || aiControlPlugin.active || debatePlugin.active) && <div className="mobile-composer-bar"><span className="mobile-composer-context">{comfyPlugin.active ? 'ComfyUI' : aiControlPlugin.active ? tr('AI 操控','AI Control') : debatePlugin.active ? tr('辩论','Debate') : nodeType === 'thought' ? copy.idea : nodeType === 'draw' ? tr('绘图','Draw') : nodeType === 'action' ? copy.action : say('新起点','New start')}</span>{!!nodes.length && <button type="button" className="mobile-composer-dismiss" aria-label={tr("取消创建新起点","Cancel new starting point")} onClick={closeRootComposer}>×</button>}</div>}<div className="composer-context-row">{renderModeSwitch()}<div className="composer-context">{nodes.length ? (tr('新起点 · 不继承任何上下文','New starting point · No inherited context')) : copy.newCanvas}</div>{renderPiSessionPills(null)}{!!nodes.length && <button className="composer-close" aria-label={tr("取消创建新起点","Cancel new starting point")} onClick={closeRootComposer}>×</button>}</div><button type="button" className={`mobile-composer-plus ${mobileComposerToolsOpen ? 'open' : ''}`} aria-label={say('更多输入选项','More composer options')} aria-expanded={mobileComposerToolsOpen} onClick={() => setMobileComposerToolsOpen((v) => !v)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button><SuggestTextarea autoFocus={typeof window === 'undefined' || window.innerWidth > 700} value={draft} onChange={setDraft} onSubmit={createFirstNode} placeholder={comfyPlugin.active ? comfyPlugin.placeholder : aiControlPlugin.active ? aiControlPlugin.placeholder : debatePlugin.active ? debatePlugin.placeholder : nodeType === 'draw' ? tr('描述要画的图，例如：画出这个程序的原理图……','Describe the diagram, e.g. the architecture of this app…') + (drawThinkingOn ? tr('（思考已开启，会更慢）','(thinking is on, so it is slower)') : '') : nodeType === 'action' ? (enabledAgents.length ? tr(`描述要交给${AGENT_LABELS[actionRunner] || actionRunner}的任务……`,`Describe the task for ${AGENT_LABELS[actionRunner] || actionRunner}…`) + (actionRunner === 'pi' ? '  ' + (effectiveFolder ? tr('@ 引用文件 · / 命令和技能 · ! 直接运行命令', '@ files · / commands and skills · ! run a command') : tr('/ 命令和技能 · ! 直接运行命令', '/ commands and skills · ! run a command')) : '') : tr('先在 设置 → 行动模式 里启用一个执行器','Enable an agent in Settings → Action mode first')) : nodeType === 'thought' ? copy.ideaHint : copy.rootHint} {...suggestProps} />{!!attachments.length && <div className="attachment-chips">{attachments.map((item) => <button key={item.id} onClick={() => setAttachments((current) => current.filter((attachment) => attachment.id !== item.id))}>{item.name}<span>×</span></button>)}</div>}<div className="composer-bottom"><button className="attach-button" aria-label={copy.attach} title={copy.attach} onClick={() => attachmentRef.current?.click()}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 7.4 8.2 12.2a3 3 0 0 1-4.3-4.2l5-5a2 2 0 0 1 2.8 2.9l-5 5a1 1 0 0 1-1.4-1.4L9.6 5" /></svg></button><input ref={attachmentRef} type="file" multiple hidden onChange={addAttachments} />{(nodeType === 'conversation' || nodeType === 'draw' || aiControlPlugin.active || debatePlugin.active) && renderConversationControls()}{debatePlugin.active && debatePlugin.renderComposerControls()}{comfyPlugin.active && comfyPlugin.renderComposerControls()}{nodeType === 'action' && renderActionRunnerControls()}<span className="shortcut">{copy.shortcut}</span><button className="send-button" aria-label={tr("发送","Send")} disabled={!(drawBusy && (nodeType === 'draw' || aiControlPlugin.active || debatePlugin.active)) && !draft.trim() && !attachments.length} onClick={createFirstNode}>{drawBusy && (nodeType === 'draw' || aiControlPlugin.active || debatePlugin.active) ? '■' : '↑'}</button></div></section>}
      </main>

      {relationDrag && <div className="relation-drag-tip" style={{ left: relationDrag.x + 14, top: relationDrag.y + 14 }}>{relationDrag.quick ? (relationDrag.intent==='cycle'?say('会形成循环，不能连接','Would create a cycle'):relationDrag.intent==='self'?say('不能连接到自己','Cannot connect to itself'):relationDrag.intent==='invalid'?say('请选择想法卡片','Choose an idea card'):relationDrag.intent==='reparent'?(relationDrag.extra?say('松开添加为另一个父节点（原父节点保留；按住 Alt 改为移动分支）','Release to add another parent (keeps current; hold Alt to move branch)'):say('松开将移动分支（替换原父节点）','Release to move branch (replaces current parent)')):relationDrag.intent==='connected'?say('这两个想法已连接','Already connected'):relationDrag.targetId?say('松开建立母子关系','Release to connect parent and child'):quickCopy.connect) : relationDrag.targetId ? tr('松开以选择关系','Release to choose relation') : tr('拖到另一个节点','Drag to another node')}</div>}
      {relationMenu && <div className="relation-popover" style={{ left: relationMenu.x + 12, top: relationMenu.y + 12 }}><small>{tr('建立到目标节点的关系','Create a relation to the target node')}</small><div>{[['inherit',tr('继承','Inherit')],['reference',tr('引用','Reference')],['merge',tr('合并','Merge')]].map(([type,label]) => <button key={type} onClick={() => { commitRelation(relationMenu.sourceId, relationMenu.targetId, type); setRelationMenu(null); }}>{label}</button>)}</div><button className="relation-cancel" onClick={() => setRelationMenu(null)}>{tr('取消','Cancel')}</button></div>}
      <CanvasContextMenus ctx={{
        contextMenu, closeMenu: () => setContextMenu(null),
        nodes, nodeSizes, graph, selectedIds, collapsedIds, quickCopy,
        NODE_COLORS, colorLabel, copy, tr, say,
        setNodes, setSelectedId, setSelectedIds, setInspectorOpen, setEditingGroupId,
        setMergeWorkbench, setRemovingRelation, selectNode, createQuickIdea,
        createGroupFrame, detachFromGroup, deleteSelection, commitRelation,
        copySelectedNodes, recolorGroup, toggleGroupCollapse, toggleGroupLock,
        toggleGroupAutoFit, cycleGroupBorderStyle, fitGroupToCards, selectGroupContents,
        openInspector, openThread, unpackGroupToCard, deleteGroupWithCards,
        startBranch, startEditingNode, packSubtreeAsGroup, toggleCollapse, copyCanvasLink,
        copyCanvasNameLink, fitView, autoLayout, openChatMode, canvases, setEditingCanvasId, duplicateBrowserCanvas, closeCanvas, switchCanvas,
        createCanvas, openSearch: () => setSearchOpen(true), openSettings: () => setSettingsOpen(true), notify,
        enterMobileSelectMode: () => setMobileSelectMode(true),
        startNewAtPoint: (point) => {
          if (quickThought) { createQuickIdea(point); return; }
          const rect = canvasRef.current?.getBoundingClientRect();
          const vp = targetViewportRef.current;
          const fallbackPt = rect
            ? { x: Math.round((rect.width / 2 - vp.x) / vp.zoom - 110), y: Math.round((rect.height * 0.4 - vp.y) / vp.zoom - 45) }
            : { x: 220, y: 220 };
          setRootPosition(point || fallbackPt);
          setSelectedId(null); setSelectedIds(new Set()); setInspectorOpen(false);
          setRootComposerOpen(true); setDraft(''); setAttachments([]);
          setExcludedContextIds(new Set()); setContextInspectorOpen(false);
          window.requestAnimationFrame(() => document.querySelector('.root-composer textarea')?.focus({ preventScroll: true }));
        },
      }} />
      {piHistoryNode && <PiHistory node={piHistoryNode} workspace={piCardWorkspace(piHistoryNode)} command={agentSettings.pi?.command || ''} tr={tr} onFork={(entryId, text) => forkPiAt(piHistoryNode, entryId, text)} onClose={() => setPiHistoryNode(null)} />}
      {piLoginOpen && <Suspense fallback={null}><PiLogin tr={tr} onSignedIn={loadPiInfo} onClose={() => setPiLoginOpen(false)} /></Suspense>}
      {piImportOpen && <Suspense fallback={null}><PiSessionImport tr={tr} workspace={effectiveFolder} onImport={importPiSession} onClose={() => setPiImportOpen(false)} /></Suspense>}
      {compareGroupOpen && <Suspense fallback={null}><CompareView cards={nodes.filter((node) => node.compareGroup === compareGroupOpen).sort((x, y) => String(x.variant).localeCompare(String(y.variant)))} tr={tr} runnerLabels={AGENT_LABELS} applyAgentChanges={applyAgentChanges} onClose={() => setCompareGroupOpen(null)} notify={notify} /></Suspense>}
      {editingRelation && (
        <RelationEditorPopover
          editingRelation={editingRelation}
          closing={relationEditorClosing}
          onChangeType={(type) => {
            commitRelation(editingRelation.sourceId, editingRelation.targetId, type);
            setEditingRelation({ ...editingRelation, type });
          }}
          onRemove={() => {
            const relation = { ...editingRelation };
            closeRelationEditor(() => {
              setRemovingRelation(relation);
              window.setTimeout(() => {
                setNodes((items) => items.map((node) => node.id === relation.sourceId ? { ...node, relations: (node.relations || []).filter((item) => item.targetId !== relation.targetId) } : node));
                setRemovingRelation(null);
              }, 210);
            });
          }}
          onDone={() => closeRelationEditor()}
          tr={tr}
        />
      )}
      {mergeWorkbench && selectedIds.size > 1 && (
        <MergeWorkbench
          selectedIds={selectedIds}
          selectedId={selectedId}
          nodes={nodes}
          mergeGoal={mergeGoal}
          setMergeGoal={setMergeGoal}
          mergeGoalLabel={mergeGoalLabel}
          onClose={() => setMergeWorkbench(false)}
          onCreateMergedBranch={(primaryId) => {
            const ids = [...selectedIds];
            const sourceId = primaryId && ids.includes(primaryId) ? primaryId : ids[0];
            const source = nodes.find((node) => node.id === sourceId);
            const mergeRelations = ids.filter((id) => id !== sourceId).map((targetId, index) => ({ id: `merge-${Date.now()}-${index}`, targetId, type: 'merge' }));
            setPendingContextRelations(mergeRelations);
            setMergeWorkbench(false);
            setNodeType('conversation');
            setDraft(tr(`请基于已合并的 ${ids.length} 个节点，${mergeGoal}。`, `Based on the ${ids.length} merged nodes: ${mergeGoalLabel(mergeGoal)}.`));
            if (source) startBranch(source, { preservePendingContext: true });
          }}
          tr={tr}
        />
      )}

      {threadLeafId && threadIdx && (
        <SurfaceErrorBoundary variant="panel" resetKey={threadLeafId} tr={tr} onClose={closeThread}>
          <ThreadView index={threadIdx} leafId={threadLeafId} focusId={threadFocusId} composerFrom={branchingFrom && !composerClosing ? branchingFrom : null} canAsk={!quickThought} tr={tr} statusLabel={statusLabel} language={uiLanguage} onSelect={pickThreadLine} onBranch={(node) => startBranch(node)} onLocate={locateOnCanvas} onCopy={copyThreadText} onStop={stopThreadCard} onOpenCanvasLink={openCanvasLink} onCopyCanvasLink={copyCanvasLink} onDeleteNode={(id) => deleteSelection(new Set([id]))} onClose={closeThread} />
        </SurfaceErrorBoundary>
      )}
      {inspectorOpen && selected && selectedIds.size === 1 ? (
        <SurfaceErrorBoundary variant="panel" resetKey={selected.id} tr={tr} onClose={closeInspector}>
          <Inspector ctx={{
            selected, nodes, activePath, activeCanvas, closing: inspectorClosing, uiLanguage,
            tr, say, text, copy, statusLabel, systemText, canEditCard, NODE_COLORS, colorLabel,
            model, setModel, modelOptions, retryGeneration, stopGeneration, stopAgentJob, approveAction: () => approveAction(), openWorkspaceDirectory,
            editingNode, editDraft, setEditDraft, startEditingNode: () => startEditingNode(), saveNodeEdit, cancelEdit: () => setEditingNode(false),
            setNodes, selectNode, startBranch,
            askAnotherAngle: () => { setNodeType('conversation'); setDraft(tr(`请使用另一个角度重新回答：${selected?.content || ''}`,`Answer from another angle: ${selected?.content || ''}`)); startBranch(selected); },
            continueAction: () => { setNodeType('action'); setActionRunner(selected.actionRunner || 'codex'); setDraft(tr('继续这个任务：','Continue this task:')); startBranch(selected); },
            linkType, setLinkType, linkingFrom, setLinkingFrom,
            mindMapState, setMindMapState, generateMindMapSuggestions, addMindMapSuggestions,
            deletionIds, deletingIds, deleteSelection: () => deleteSelection(), onClose: closeInspector,
            onOpenSettings: () => { setSettingsSection('models'); openSettings(); },
            titleExpanded: inspectorTitleExpanded, setTitleExpanded: setInspectorTitleExpanded, applyAgentChanges,
            groupCardCount: isGroupNode(selected) ? containedCardCount(selected, nodes, nodeSizes) : 0,
            fitGroupToCards, selectGroupContents, deleteGroupWithCards,
            toggleGroupCollapse, toggleGroupLock, toggleGroupAutoFit, unpackGroupToCard,
          }} />
        </SurfaceErrorBoundary>
      ) : selected && selectedIds.size === 1 ? <button className="open-inspector" aria-label={tr('打开卡片详情','Open card details')} title={`${tr('打开卡片详情','Open card details')} (I)`} onClick={openInspector}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></button> : null}
      {!inspectorOpen && !threadLeafId && !branchSource && !rootComposerOpen && !editingNode && !quickEditor && !canvasMenuOpen && !searchOpen && !libraryOpen && !settingsOpen && !contextMenu && !toolsOpen && !notificationsOpen && !kbOpen && (
        <MobileDock
          selected={selected}
          selectedIds={selectedIds}
          selectedCount={selectedIds.size}
          nodesCount={nodes.length}
          quickThought={quickThought}
          quickCopy={quickCopy}
          mobileSelectMode={mobileSelectMode}
          onToggleSelectMode={() => setMobileSelectMode((on) => !on)}
          onExitSelectMode={() => { setMobileSelectMode(false); clearSelection(); }}
          onGroupSelection={() => { createGroupFrame({ explicitIds: new Set(selectedIds) }); setMobileSelectMode(false); }}
          onMergeSelection={() => { setMobileSelectMode(false); setMergeWorkbench(true); }}
          toggleGroupCollapse={toggleGroupCollapse}
          zoomToGroup={zoomToGroup}
          openInspector={openInspector}
          openThread={openThread}
          toggleThread={toggleThread}
          createRelativeIdea={createRelativeIdea}
          startBranch={startBranch}
          openQuickMenu={openQuickMenu}
          setContextMenu={setContextMenu}
          onStartNew={() => {
            const rect = canvasRef.current?.getBoundingClientRect();
            const vp = targetViewportRef.current;
            const cx = rect ? (rect.width / 2 - vp.x) / vp.zoom - 70 : 120;
            const cy = rect ? (rect.height * 0.42 - vp.y) / vp.zoom - 24 : 120;
            if (quickThought) {
              createQuickIdea({ x: cx, y: cy });
              return;
            }
            const lowestY = nodes.length ? Math.max(...nodes.map((n) => n.y + (nodeSizes.get(n.id)?.height || n.manualHeight || 96))) : null;
            const nextPos = lowestY != null
              ? { x: Math.round(nodes[0]?.x ?? cx), y: Math.round(lowestY + 28) }
              : { x: Math.round(cx), y: Math.round(cy) };
            setRootPosition(nextPos);
            setSelectedId(null); setSelectedIds(new Set()); setInspectorOpen(false);
            setRootComposerOpen(true); setDraft(''); setAttachments([]);
            setExcludedContextIds(new Set()); setContextInspectorOpen(false);
            window.requestAnimationFrame(() => document.querySelector('.root-composer textarea')?.focus({ preventScroll: true }));
          }}
          onToggleSearch={() => {
            toggleFloatingPanel('search', searchOpen, setSearchOpen);
            setCanvasMenuOpen(false);
            setLibraryOpen(false);
          }}
          tr={tr}
          say={say}
          text={text}
        />
      )}
      {deleteUndo && deleteUndo.atNodes===nodes && <ExitAnimated as="div" exit={BOTTOM_TOAST_EXIT} className="undo-toast"><span>{deleteUndo.sliced?quickCopy.sliced:tr(`已删除 ${deleteUndo.nodes.length} 个节点`,`${deleteUndo.nodes.length} nodes deleted`)}</span><button onClick={undoDelete}>{tr('撤销','Undo')} <small>Ctrl Z</small></button></ExitAnimated>}
      {searchOpen && (
        <SearchPanel
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          searchScope={searchScope}
          setSearchScope={setSearchScope}
          searchResults={searchResults}
          globalSearchResults={globalSearchData.hits}
          searchedCanvasCount={globalSearchData.searchedCanvasCount}
          focusSearchResult={focusSearchResult}
          onOpenGlobalResult={openGlobalSearchResult}
          onCopyText={copyThreadText}
          activeCanvasName={activeCanvas?.name || ''}
          onClose={() => closeFloatingPanel('search', setSearchOpen)}
          copy={copy}
          tr={tr}
          text={text}
        />
      )}
      {libraryOpen && <LibraryPanel libraryItems={libraryItems} libraryUploadRef={libraryUploadRef} nodes={nodes} branchSource={branchSource} addAttachments={addAttachments} setRootComposerOpen={setRootComposerOpen} openLibraryItem={openLibraryItem} focusSearchResult={focusSearchResult} addLibraryItemToInput={addLibraryItemToInput} removeLibraryItem={removeLibraryItem} onClose={() => closeFloatingPanel('library', setLibraryOpen)} tr={tr} text={text} />}
      {minimapOpen && <CanvasMiniMap visibleNodes={visibleNodes} nodeSizes={nodeSizes} selectedIds={selectedIds} miniBounds={miniBounds} withInspector={Boolean(inspectorOpen && selected)} onNavigate={navigateMiniMap} text={text} />}
      {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} actions={confirmDialog.actions} onAnswer={answerConfirm} />}
      {settingsOpen && (
        <SettingsDialog
          closing={settingsClosing}
          onClose={closeSettings}
          title={text('settings')}
          closeLabel={text('close')}
          active={settingsSection}
          onSelect={setSettingsSection}
          sections={[
            { id: 'models', label: text('modelConnections') },
            { id: 'appearance', label: text('appearance') },
            ...(PUBLIC_WEB ? [] : [{ id: 'agents', label: tr('行动模式','Action mode') }]),
            { id: 'notifications', label: tr('通知','Notifications') },
            { id: 'plugins', label: tr('插件','Plugins') },
            ...(comfyPlugin.settingsSection ? [comfyPlugin.settingsSection] : []),
            ...(aiControlPlugin.settingsSection ? [aiControlPlugin.settingsSection] : []),
            ...(debatePlugin.settingsSection ? [debatePlugin.settingsSection] : []),
            ...(vaultPlugin.settingsSection ? [vaultPlugin.settingsSection] : []),
            { id: 'cloud', label: say('个人云端','Personal Cloud') },
            { id: 'project', label: text('projectData') },
            { id: 'about', label: tr('关于','About') },
          ]}
        >
          {settingsSection === 'models' && <ModelConnectionsPanel cloudProfiles={cloudProfiles} setCloudProfiles={setCloudProfiles} localProfiles={localProfiles} setLocalProfiles={setLocalProfiles} chatModel={model} setChatModel={setModel} defaultChatModel={defaultChatModel} makeDefaultChatModel={makeDefaultChatModel} tr={tr}
            testLocal={async (endpoint) => { try { const found = await listOllamaModels(endpoint); return found.length ? tr(`已连接 · 检测到 ${found.length} 个模型`,`Connected · ${found.length} models detected`) : tr('已连接 · 尚未安装模型',"Connected · No models installed"); } catch (error) { return tr(`连接失败：${error.message}`,`Could not connect: ${error.message}`); } }} />}
          {settingsSection === 'appearance' && <Suspense fallback={null}><AppearancePanel theme={theme} onThemeChange={setTheme} language={uiLanguage} onLanguageChange={selectUiLanguage} languages={UI_LANGUAGES} previewEnabled={previewEnabled} onPreviewChange={setPreviewEnabled} canvasHints={canvasHints} onCanvasHintsChange={setCanvasHints} customTheme={customTheme} onCustomThemeChange={setCustomTheme} text={text} copy={copy} tr={tr} /></Suspense>}
          {settingsSection === 'agents' && <Suspense fallback={null}><AgentsPanel initialRunner={actionRunner} enabled={enabledAgents} onToggle={toggleAgent} settings={agentSettings} onSettingChange={(runner, patch) => setAgentSettings((current) => ({ ...current, [runner]: { ...current[runner], ...patch } }))} detection={agentDetection} onRedetect={detectAgents} piInfo={piInfo} piLevels={piLevels} piResources={piResources} onReloadPi={loadPiInfo} agentModels={agentModels} onReloadAgentModels={loadAgentModels} systemNotifications={systemNotifications} onSystemNotificationsChange={changeSystemNotifications} workspaceConfig={workspaceConfig} onSaveWorkspace={saveDefaultWorkspace} onPickWorkspace={pickDefaultWorkspace} tr={tr} /></Suspense>}
          {settingsSection === 'comfyui' && comfyPlugin.renderSettings()}
          {settingsSection === 'ai-control' && aiControlPlugin.renderSettings()}
          {settingsSection === 'debate' && debatePlugin.renderSettings()}
          {settingsSection === 'vault-bridge' && vaultPlugin.renderSettings()}
          {settingsSection === 'notifications' && (
            <Page
              title={tr('应用内通知','In-app notifications')}
              description={PUBLIC_WEB
                ? tr('公开网页版不可用，请使用本机版本。','Not available on the public web version. Use the local version.')
                : tr('仅当 Wendaflow 正在运行时接收通知；关闭软件后不会保留后台连接。','Receive notifications only while Wendaflow is running. No background connection is kept after you close the app.')}
            >
              <Group>
                <Row
                  title={tr('接收通知','Receive notifications')}
                  hint={PUBLIC_WEB
                    ? tr('公开网页版不可用，请使用本机版本。','Not available on the public web version. Use the local version.')
                    : tr('开启后，新消息会以右上角弹窗显示，并保留在通知中心。','When enabled, new messages appear as a pop-up and remain in Notification Center.')}
                >
                  <Switch
                    checked={!PUBLIC_WEB && notificationSettings.enabled}
                    onChange={(enabled) => { if (!PUBLIC_WEB) setNotificationSettings((value) => ({ ...value, enabled })); }}
                    label={tr('接收通知','Receive notifications')}
                    onLabel={text('enabled')}
                    offLabel={text('disabled')}
                  />
                </Row>
              </Group>
              {!PUBLIC_WEB && (
                <Group title={tr('通知中心','Notification center')} hint={tr('通知服务会自动同步，无需设置地址。需要确认的通知会在详情窗口中保留，直到你手动确认。','Notifications sync automatically. Address setup is not required, and confirmation-required notices remain until acknowledged.')}>
                  <Fields>
                    <Field label={tr('本机设备 ID','This device ID')} span><Input readOnly value={notificationSettings.deviceId} /></Field>
                  </Fields>
                </Group>
              )}
            </Page>
          )}
          {settingsSection === 'plugins' && (
            <Page title={tr('插件','Plugins')} description={tr('可选功能默认关闭，打开后才会出现在界面里。开关保存在当前浏览器。','Optional features are off by default and appear only after you turn them on. Switches are saved in this browser.')}>
              <Group>
                {PLUGINS.map(({ id, localOnly }) => {
                  const unavailable = localOnly && PUBLIC_WEB;
                  const info = {
                    comfyui: ['ComfyUI', tr('输入框多出“ComfyUI”模式：直接输入提示词或从任意卡片分岔，调用本机 ComfyUI 生成图片卡片，支持内置模板与导入自定义 API 工作流。需要本机运行 ComfyUI。','Adds a “ComfyUI” composer mode: type a prompt or branch from any card to generate image cards with your local ComfyUI, using built-in templates or custom API workflows. Requires ComfyUI running on this computer.')],
                    'ai-control': [tr('AI 操控（内置助手与外部 MCP）','AI Control (Built-in & MCP)'), tr('输入框多出“AI 操控”模式，让当前模型直接编辑、分组、配色、排版与整理画布（支持 Ctrl+Z 撤销）；本机版同时提供 Claude Code、Codex、Cursor、Antigravity 等外部 AI 一键接入 MCP。','Adds an “AI Control” composer mode so your model can edit, group, color, arrange, and organize the canvas directly (undoable with Ctrl+Z); on desktop, also enables one-click MCP setup for Claude Code, Codex, Cursor, Antigravity, and more.')],
                    debate: [tr('多模型辩论与裁决擂台','Multi-model Debate & Verdict Arena'), tr('输入框多出“辩论”模式：让多个立场或模型围绕同一议题并行交锋（支持 2 轮交叉反驳），并自动汇合生成裁决卡。','Adds a "Debate" mode in the composer: pits multiple stances or models in parallel (with optional Round 2 cross-rebuttal) and merges them into a Judge verdict card.')],
                    'vault-bridge': [tr('Obsidian / 本地知识库桥接','Obsidian / Markdown Vault Bridge'), tr('双向连接本机 Obsidian 知识库或 Markdown 文件夹：把笔记拉进画布、卡片一键刷新与写回，并将画布导出为 Obsidian Markdown。','Two-way bridge to a local Obsidian Vault or Markdown folder: pull notes onto the canvas, refresh/write-back cards, and export canvases as Markdown.')],
                  }[id];
                  return <Row key={id} title={info[0]} hint={unavailable ? tr('公开网页版不可用，请使用本机版本。','Not available on the public web version. Use the local version.') : info[1]}>
                    {!unavailable && plugins.isEnabled(id) && <Button className="small" onClick={() => setSettingsSection(id)}>{tr('配置','Configure')}</Button>}
                    <Switch checked={!unavailable && plugins.isEnabled(id)} onChange={(value) => { if (!unavailable) plugins.setEnabled(id, value); }} label={info[0]} onLabel={text('enabled')} offLabel={text('disabled')} />
                  </Row>;
                })}
              </Group>
            </Page>
          )}
          {settingsSection === 'cloud' && (
            <Page
              title={say('个人云端','Personal Cloud')}
              description={say('在不同设备间同步你的画布、查看历史版本或导出完整云端备份。','Sync canvases across devices, browse version history, or download full cloud backups.')}
            >
              <Group>
                <Row
                  title={cloudState.user ? `${say('当前账号：','Signed in as ')}${cloudState.user.username}` : say('未登录云端账号','Not signed in')}
                  hint={
                    cloudState.user
                      ? `${cloudState.status || say('已登录','Signed in')} · ${say(`共 ${(cloudState.documents || []).filter((d) => !d.deleted).length} 张云端画布`, `${(cloudState.documents || []).filter((d) => !d.deleted).length} cloud canvases`)}`
                      : say('登录后可跨设备同步画布、一键上传本地画布并保留历史版本。','Sign in to sync canvases across devices with version history.')
                  }
                >
                  {cloudState.user && (
                    <Status tone={/冲突|失败|过期|不可用|Conflict|failed|expired|unavailable/i.test(cloudState.status || '') ? 'error' : 'ok'}>
                      {cloudState.status || say('已登录','Signed in')}
                    </Status>
                  )}
                  <Button
                    kind="primary"
                    onClick={() => {
                      closeSettings();
                      cloudActionsRef.current?.openPanel?.();
                    }}
                  >
                    {cloudState.user ? say('打开个人云空间','Open Personal Cloud') : say('登录 / 注册','Sign in')}
                  </Button>
                </Row>
                {cloudState.user && (
                  <Row
                    title={say('自动同步本地画布','Auto-sync local canvases')}
                    hint={say('开启后，新建或编辑本地画布会自动上传到个人云空间。','Automatically upload new or edited local canvases to Personal Cloud.')}
                  >
                    <Switch
                      checked={Boolean(cloudState.autoSync)}
                      onChange={() => cloudActionsRef.current?.toggleAutoSync?.()}
                      label={say('自动同步本地画布','Auto-sync local canvases')}
                      onLabel={text('enabled')}
                      offLabel={text('disabled')}
                    />
                  </Row>
                )}
                {cloudState.user && localUploadCandidates.length > 0 && (
                  <Row
                    title={say('上传本地画布','Upload local canvases')}
                    hint={say(`检测到 ${localUploadCandidates.length} 张尚未关联云端的本地画布。`, `${localUploadCandidates.length} unlinked local canvases ready to upload.`)}
                  >
                    <Button
                      onClick={() => {
                        closeSettings();
                        cloudActionsRef.current?.openPanel?.();
                        cloudActionsRef.current?.uploadAllLocal?.();
                      }}
                    >
                      {say(`上传全部本地画布 (${localUploadCandidates.length})`, `Upload all local (${localUploadCandidates.length})`)}
                    </Button>
                  </Row>
                )}
              </Group>
            </Page>
          )}
          {settingsSection === 'project' && (
            <Page title={text('projectData')} description={tr('备份或恢复完整画布，包括节点、附件和布局。','Back up or restore complete canvases, including nodes, attachments, and layout.')}>
              <Group>
                <Row title={tr('Wendaflow 画布文件','Wendaflow canvas file')} hint={systemText(projectStatus) || tr('使用 .wdf 格式保存完整项目','Save the complete project in .wdf format')}>
                  <Button onClick={exportProject}>{tr('导出 WDF','Export WDF')}</Button>
                  <Button onClick={() => importRef.current?.click()}>{text('importWdf')}</Button>
                  <input ref={importRef} type="file" accept=".wdf,application/x-branchspace-wdf" hidden onChange={importProject} />
                </Row>
              </Group>
            </Page>
          )}
          {settingsSection === 'about' && (
            <Page title={tr('关于 Wendaflow','About Wendaflow')} description={tr('让思考不再被单一线性对话束缚。','A spatial workspace for conversations, context, and execution.')}>
              <Group>
                <div className="sx-hero"><BrandMark size={56} /><div><strong>Wendaflow</strong><span>{tr('让对话自由分岔','Let conversations branch freely')}</span></div><em>v{APP_VERSION}</em></div>
                <Row title={tr('官方网站','Official website')}><a href="https://wendaflow.qnjyxh.xyz" target="_blank" rel="noreferrer">wendaflow.qnjyxh.xyz</a></Row>
                <Row title={tr('通知服务','Notification service')} hint={PUBLIC_WEB ? tr('公开网页版不可用，请使用本机版本。','Not available on the public web version. Use the local version.') : undefined}><span className="sx-value">{!PUBLIC_WEB && notificationSettings.enabled ? tr('已开启','Enabled') : tr('已关闭','Disabled')}</span></Row>
              </Group>
              {!PUBLIC_WEB && (
                <Group>
                  <Row title={tr('软件更新','Software updates')} hint={updateCheckState === 'checking' ? tr('正在检查更新…','Checking for updates…') : updateCheckState === 'available' ? tr('发现可用更新，已显示在通知中心。','An update is available in Notification Center.') : updateCheckState === 'current' ? tr('当前已是最新版本。','You are up to date.') : updateCheckState === 'failed' ? tr('无法连接更新服务，请稍后重试。','Could not reach the update service. Please try again.') : tr('启动时会自动检查；也可以随时手动检查。','Checked at startup; you can also check manually.')}>
                    <Button disabled={updateCheckState === 'checking'} onClick={() => { void checkForUpdates(true); }}>{updateCheckState === 'checking' ? tr('正在检查…','Checking…') : tr('检查更新','Check for updates')}</Button>
                  </Row>
                </Group>
              )}
              <p className="sx-note">{tr('Wendaflow 仅在你选择的模型连接中处理请求；模型密钥与画布数据由当前设备管理。','Wendaflow sends requests only through the model connections you configure. Model keys and canvas data stay managed by this device.')}</p>
            </Page>
          )}
        </SettingsDialog>
      )}
      {vaultPlugin.renderDrawer()}
      <ViewModeSwitch
        mode={chatMode ? 'chat' : 'canvas'}
        onSelectCanvas={closeChatMode}
        onSelectChat={openChatMode}
        hidden={Boolean((canvasMenuOpen && canvasManagementOpen) || settingsOpen || notificationDetail)}
        hasWindowControls={Boolean(window.wonderfulWindow)}
        tr={tr}
      />
      {chatMode && chatIdx && (
        <SurfaceErrorBoundary variant="panel" resetKey={activeCanvasId || 'chat'} tr={tr} onClose={closeChatMode}>
          <ChatModeView
            index={chatIdx}
            leafId={chatLeafId}
            canvasName={activeCanvas?.name || ''}
            canvases={canvases.filter((c) => c && c.id && !workspaceMeta.cards[c.id]?.trashedAt)}
            activeCanvasId={activeCanvasId}
            onSwitchCanvas={(id) => void switchCanvas(id)}
            onOpenSearch={() => { setSearchOpen(true); }}
            model={model}
            setModel={setModel}
            modelOptions={modelOptions}
            draft={draft}
            setDraft={setDraft}
            attachments={attachments}
            setAttachments={setAttachments}
            externalForkNode={chatExternalForkNode}
            onClearExternalFork={() => setChatExternalForkNode(null)}
            onAddAttachments={addAttachments}
            onSendMessage={(payload) => void sendChatModeMessage(payload)}
            onNewChat={() => { setChatLeafId(NEW_CHAT_LEAF); setChatExternalForkNode(null); }}
            onSelectThread={(nextLeaf) => { setChatLeafId(nextLeaf); setChatExternalForkNode(null); }}
            onLocateOnCanvas={focusSearchResult}
            onCopy={copyThreadText}
            onStop={stopThreadCard}
            onRetry={(node) => void retryGeneration(node)}
            onDeleteNode={(id) => deleteSelection(new Set([id]))}
            onDeleteThread={deleteThreadSubtree}
            onRenameNode={(id, title) => {
              beginHistory();
              setNodes((items) => items.map((item) => (item.id === id ? { ...item, title } : item)));
              endHistory();
            }}
            onCopyCanvasLink={copyCanvasLink}
            onCopyCanvasNameLink={copyCanvasNameLink}
            onBranchQuote={handleSelectionBranchQuote}
            onExtractQuote={handleSelectionExtractQuote}
            onExitChatMode={closeChatMode}
            onOpenSettings={openSettings}
            onOpenCanvasLink={openCanvasLink}
            statusLabel={statusLabel}
            systemText={systemText}
            language={uiLanguage}
            tr={tr}
            actionAvailable={!PUBLIC_WEB}
            composerMode={nodeType === 'action' ? 'action' : 'conversation'}
            onChangeComposerMode={(next) => setNodeType(next)}
            actionRunner={actionRunner}
            actionRunnerLabel={AGENT_LABELS[actionRunner] || actionRunner}
            enabledAgentsCount={enabledAgents.length}
            suggestProps={suggestProps}
            renderActionRunnerControls={renderActionRunnerControls}
            renderPiSessionPills={renderPiSessionPills}
            renderPiRunningStrip={renderPiRunningStrip}
            runningPiSource={runningPiSource}
            onSteerRunningPi={(node, behavior) => void sendToRunningPi(node, behavior)}
            actionActions={liveCardActions.current}
            actionArtifacts={actionArtifacts}
            piModelChoices={piModelChoices}
          />
        </SurfaceErrorBoundary>
      )}
      <SelectionBranchPopover
        disabled={quickThought || Boolean(editingNode) || Boolean(quickEditor) || settingsOpen || canvasMenuOpen}
        nodes={nodes}
        onBranchQuote={handleSelectionBranchQuote}
        onExtractQuote={handleSelectionExtractQuote}
        onCopyQuote={copyThreadText}
        tr={tr}
      />
    </div>
  );
}

const appRoot = createRoot(document.getElementById('root'));
const bootLocale = readUiLanguage();
const renderApp = () => appRoot.render(<AppErrorBoundary><App /></AppErrorBoundary>);
if (bootLocale !== 'zh-CN' && bootLocale !== 'en') {
  void loadLocalePack(getTranslations(), bootLocale).finally(renderApp);
} else {
  renderApp();
}
if (import.meta.hot) import.meta.hot.dispose(() => appRoot.unmount());
if (!import.meta.env.DEV && !window.wonderfulWindow && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}
