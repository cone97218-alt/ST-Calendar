// 宿主窗口桥接、生命周期清理与工具函数
const host = (window.parent && window.parent !== window) ? window.parent : window;
const doc = host.document;

function createHostAbortController() {
  const Ctor = host.AbortController || AbortController;
  return new Ctor();
}

function getStContext() {
  try {
    if (host.SillyTavern && typeof host.SillyTavern.getContext === 'function') {
      return host.SillyTavern.getContext();
    }
  } catch {}
  return null;
}

function getChatMessages() {
  const ctx = getStContext();
  return Array.isArray(ctx?.chat) ? ctx.chat : [];
}

function getCurrentCharKey() {
  const ctx = getStContext();
  if (!ctx) return 'default';
  if (ctx.groupId) return `group:${ctx.groupId}`;
  const chId = ctx.characterId;
  if (chId != null && Array.isArray(ctx.characters) && ctx.characters[chId]) {
    const ch = ctx.characters[chId];
    return `char:${ch.avatar || ch.name || chId}`;
  }
  if (ctx.name2) return `name:${ctx.name2}`;
  return 'default';
}

function getCurrentChatKey() {
  const ctx = getStContext();
  if (!ctx) return 'default';
  if (typeof ctx.getCurrentChatId === 'function') {
    const cid = ctx.getCurrentChatId();
    if (cid) return String(cid);
  }
  if (ctx.chatId) return String(ctx.chatId);
  return `${getCurrentCharKey()}:main`;
}

function notify(type, msg, title = '剧情日历') {
  try {
    if (host.toastr && typeof host.toastr[type] === 'function') {
      host.toastr[type](String(msg || ''), title);
      return;
    }
  } catch {}
  console.log(`[ST-Calendar:${type}] ${msg}`);
}

function hostFetch(url, opts) {
  const fn = typeof host.fetch === 'function' ? host.fetch.bind(host) : fetch;
  return fn(url, opts);
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function deepClone(obj) {
  try {
    if (typeof structuredClone === 'function') return structuredClone(obj);
  } catch {}
  return JSON.parse(JSON.stringify(obj));
}

// 幂等运行时清理管理器
const runtimeDisposers = [];
let rootAbort = createHostAbortController();

function onDispose(fn) {
  if (typeof fn === 'function') runtimeDisposers.push(fn);
}

function cleanupRuntime() {
  try { rootAbort.abort(); } catch {}
  while (runtimeDisposers.length) {
    const fn = runtimeDisposers.pop();
    try { fn(); } catch {}
  }
  try { doc.getElementById(ROOT_ID)?.remove(); } catch {}
  try { doc.getElementById(STYLE_ID)?.remove(); } catch {}
  try { doc.getElementById(MENU_ITEM_ID)?.remove(); } catch {}
  try {
    const ctx = getStContext();
    if (ctx && typeof ctx.setExtensionPrompt === 'function') {
      ctx.setExtensionPrompt(PROMPT_KEY_CALENDAR, '', 1, 0);
      ctx.setExtensionPrompt(PROMPT_KEY_WORKDAY, '', 1, 0);
      ctx.setExtensionPrompt(PROMPT_KEY_WEATHER, '', 1, 0);
    }
  } catch {}
}

// 启动前先清理旧实例（热重载必备）
if (typeof host[RUNTIME_SYMBOL] === 'function') {
  try { host[RUNTIME_SYMBOL](); } catch {}
}
host[RUNTIME_SYMBOL] = cleanupRuntime;
try {
  window.addEventListener('unload', cleanupRuntime, { once: true });
} catch {}
