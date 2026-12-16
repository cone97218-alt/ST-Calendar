// ST-Calendar Bundle | build 687223b2 | 2026-12-16T00:55:28.423Z
(function () {
  'use strict';
  const BUILD_HASH = '687223b2';

// === src/constants.js ===
// ST-Calendar 常量与配置键
const SCRIPT_ID = 'st-calendar';
const RUNTIME_SYMBOL = Symbol.for('st-calendar-runtime');
const STYLE_ID = 'st-calendar-style';
const ROOT_ID = 'st-calendar-root';
const MENU_ITEM_ID = 'st-calendar-magic-wand-entry';

const IDB_NAME = 'st_calendar_db';
const IDB_STORE = 'kv';
const STORE_KEY_GLOBAL = 'global_state_v1';
const STORE_KEY_CHAR_PREFIX = 'char_cal_v1:';
const STORE_KEY_CHAT_PREFIX = 'chat_cal_v1:';

const PROMPT_KEY_CALENDAR = 'st_calendar_events';
const PROMPT_KEY_WORKDAY = 'st_calendar_workday';
const PROMPT_KEY_WEATHER = 'st_calendar_weather';

const REPO_OWNER = 'cone97218-alt';
const REPO_NAME = 'ST-Calendar';
const REPO_BRANCH = 'main';
const BUNDLE_PATH = 'dist/st-calendar.bundle.js';
const VERSION_PATH = 'dist/version.json';

// === src/host.js ===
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

// === src/core/time.js ===
const stamp = /<!--\s*(?:QQJ|SDC|myknots)-(start|end)\b([\s\S]*?)-->|<bbs_(start|end)\b[^>]*>([\s\S]*?)<\/bbs_\3\s*>/giu;
const known = value => /^(?:未知|未明确|未明|不详|unknown)$/iu.test(value || '') ? '' : value || '';
const field = (raw, name) => new RegExp(`(?:^|[|｜])\\s*${name}\\s*[=＝:]\\s*([^|｜]+)`, 'iu').exec(raw)?.[1]?.trim() || '';
const pad = value => String(value).padStart(2, '0');

function clockTime(raw) {
  const match = /^(?:(上午|下午|中午|凌晨|清晨|早晨|早上|晚上|夜间|AM|PM)\s*)?(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*(\d{2}))?(?:\s*(AM|PM))?$/iu.exec(raw.normalize('NFKC'));
  if (!match) return null;
  let hour = Number(match[2]);
  const minute = Number(match[3]), period = match[1] || match[5];
  if (hour > 23 || minute > 59 || Number(match[4] || 0) > 59 || period && hour > 12) return null;
  if (period) hour = hour % 12 + (/下午|中午|晚上|夜间|PM/iu.test(period) ? 12 : 0);
  return `${pad(hour)}:${pad(minute)}`;
}

function stampFields(tag) {
  if (tag[1]) return { kind: tag[1].toLowerCase(), date: known(field(tag[2], 'date')), weekday: known(field(tag[2], 'weekday')), time: clockTime(field(tag[2], 'time')) };
  const match = /^([\s\S]*?)\s+((?:(?:上午|下午|中午|凌晨|清晨|早晨|早上|晚上|夜间|AM|PM)\s*)?[\d０-９]{1,2}\s*[:：]\s*[\d０-９]{2}(?:\s*[:：]\s*[\d０-９]{2})?(?:\s*(?:AM|PM))?)$/iu.exec(tag[4].trim());
  return { kind: tag[3].toLowerCase(), date: known(match?.[1]?.trim()), weekday: '', time: match ? clockTime(match[2]) : null };
}

const SHICHEN_HOURS = {
  子: 0, 丑: 2, 寅: 4, 卯: 6, 辰: 8, 巳: 10,
  午: 12, 未: 14, 申: 16, 酉: 18, 戌: 20, 亥: 22,
};

const PERIOD_TIMES = {
  破晓: '05:30', 黎明: '06:00', 拂晓: '06:00', 清晨: '06:30', 早晨: '07:30', 早上: '08:00',
  上午: '09:30', 正午: '12:00', 中午: '12:00', 午间: '12:30', 午后: '14:00', 下午: '15:00',
  傍晚: '17:30', 黄昏: '18:00', 暮色: '18:30', 入夜: '19:30', 夜晚: '20:30', 晚上: '21:00',
  夜里: '22:00', 深夜: '23:00', 子夜: '00:00', 午夜: '00:00', 半夜: '01:00', 凌晨: '03:00',
};

function parseAncientClock(raw) {
  const shichenMatch = /([子丑寅卯辰巳午未申酉戌亥])时(初|正)?(?:([一二三四1234])刻)?/u.exec(raw);
  if (shichenMatch) {
    let hour = SHICHEN_HOURS[shichenMatch[1]];
    if (shichenMatch[2] === '初') hour = (hour + 23) % 24;
    const keMap = { 一: 15, 二: 30, 三: 45, 四: 0, '1': 15, '2': 30, '3': 45, '4': 0 };
    const minute = shichenMatch[3] ? (keMap[shichenMatch[3]] ?? 0) : 0;
    return { token: shichenMatch[0], time: `${pad(hour)}:${pad(minute)}` };
  }
  const gengMatch = /([一二三四五12345])更/u.exec(raw);
  if (gengMatch) {
    const gengMap = { 一: '19:00', 二: '21:00', 三: '23:00', 四: '01:00', 五: '03:00', '1': '19:00', '2': '21:00', '3': '23:00', '4': '01:00', '5': '03:00' };
    return { token: gengMatch[0], time: gengMap[gengMatch[1]] || '00:00' };
  }
  for (const [label, time] of Object.entries(PERIOD_TIMES)) {
    if (raw.endsWith(label) || new RegExp(`(?:^|[\\s·•])${label}(?:$|[\\s·•])`, 'u').test(raw)) {
      return { token: label, time };
    }
  }
  return null;
}

function looksLikeDateText(text) {
  if (!text || typeof text !== 'string') return false;
  return /(?:\d{2,4}\s*[-/.年]\s*\d{1,2}(?:\s*[-/.月]\s*\d{1,2}日?)?)|(?:\d{1,2}\s*月\s*\d{1,2}\s*[日号])|(?:[一二三四五六七八九十冬腊臘正元]{1,3}月\s*[初十廿卅一二三四五六七八九\d]{1,3})|(?:第\s*[零〇一二两三四五六七八九十百千\d]{1,4}\s*[天日])|(?:\bDay\s*\d{1,4}\b)|(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]年)/iu.test(text);
}

function parseBbsTime(raw, { allowAncient = true, allowDateOnly = true } = {}) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let text = raw.trim();
  let weekday = '';
  const wkMatch = /(?:^|[\s,，·•])(星期[一二三四五六日天]|(?:周|週|礼拜|禮拜)[一二三四五六日天]|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)(?=$|[\s,，·•])/iu.exec(text);
  if (wkMatch) {
    weekday = wkMatch[1].trim();
    text = (text.slice(0, wkMatch.index) + ' ' + text.slice(wkMatch.index + wkMatch[0].length)).replace(/\s+/g, ' ').trim();
  }
  const match = /^([\s\S]*?)\s+((?:(?:上午|下午|中午|凌晨|清晨|早晨|早上|晚上|夜间|AM|PM)\s*)?[\d０-９]{1,2}\s*[:：]\s*[\d０-９]{2}(?:\s*[:：]\s*[\d０-９]{2})?(?:\s*(?:AM|PM))?)$/iu.exec(text);
  if (match) {
    const time = clockTime(match[2]);
    if (!time) return null;
    const datePart = match[1].trim();
    return { source: 'story', date: known(datePart), weekday: known(weekday), time };
  }
  const timeOnly = clockTime(text);
  if (timeOnly) return { source: 'story', date: '', weekday: known(weekday), time: timeOnly };
  if (allowAncient) {
    const ancient = parseAncientClock(text);
    if (ancient) {
      const datePart = text.replace(ancient.token, '').replace(/[·•\s]+$/u, '').replace(/\s+/g, ' ').trim();
      return {
        source: 'story',
        date: known(datePart || ''),
        weekday: known(weekday || ''),
        time: ancient.time,
      };
    }
  }
  if (allowDateOnly && looksLikeDateText(text)) {
    return {
      source: 'story',
      date: known(text),
      weekday: known(weekday),
      time: '',
    };
  }
  return null;
}

function parseTopFormatTime(body) {
  if (typeof body !== 'string' || !body.includes('✧')) return null;
  const bars = [...body.matchAll(/✧([^✧\r\n]+?[|｜][^✧\r\n]+?)✧/gu)];
  for (let i = bars.length - 1; i >= 0; i--) {
    const parts = bars[i][1].split(/[|｜]/).map(s => s.trim()).filter(Boolean);
    let foundDate = '';
    let foundWeekday = '';
    let foundTime = '';
    for (const seg of parts) {
      const parsed = parseBbsTime(seg, { allowAncient: true, allowDateOnly: true });
      if (!parsed) continue;
      if (parsed.date && !foundDate) foundDate = parsed.date;
      if (parsed.weekday && !foundWeekday) foundWeekday = parsed.weekday;
      if (parsed.time && !foundTime) foundTime = parsed.time;
    }
    if (foundDate || foundTime) {
      return { source: 'story', sourceLabel: '剧情顶栏', date: foundDate, weekday: foundWeekday, time: foundTime };
    }
  }
  return null;
}

function parseStoryBodyTime(body) {
  if (typeof body !== 'string' || !body.trim()) return null;
  const labeled = [...body.matchAll(/(?:【|\(|\[|`|\b)(?:时间|日期|剧情时间|当前时间|Time|Date)\s*[:：=＝]\s*([^】\)\]`\r\n]{2,48})(?:】|\)|\]|`|$|\r|\n)/giu)];
  for (let i = labeled.length - 1; i >= 0; i--) {
    const parsed = parseBbsTime(labeled[i][1].trim(), { allowAncient: true, allowDateOnly: true });
    if (parsed) return { ...parsed, sourceLabel: '剧情正文' };
  }
  const fullDate = [...body.matchAll(/((?:1\d{3}|2\d{3})\s*[年\-/.]\s*\d{1,2}\s*[月\-/.]\s*\d{1,2}\s*日?(?:\s*(?:星期[一二三四五六日天]|周[一二三四五六日天]))?(?:\s*(?:上午|下午|中午|凌晨|清晨|早晨|早上|晚上|夜间)?\s*\d{1,2}\s*[:：]\s*\d{2})?)/gu)];
  if (fullDate.length) {
    const parsed = parseBbsTime(fullDate[fullDate.length - 1][1].trim(), { allowAncient: true, allowDateOnly: true });
    if (parsed) return { ...parsed, sourceLabel: '剧情正文' };
  }
  // 匹配末日/副本天数格式（如 新手期第一天 / 末日第12天 / Day 5）
  const dayMatch = [...body.matchAll(/([^\s|｜【】\[\]()（）,，。！？]{0,12}(?:第\s*[零〇一二两三四五六七八九十百千\d]{1,4}\s*[天日]|Day\s*\d{1,4})(?:\s*(?:[子丑寅卯辰巳午未申酉戌亥]时(?:初|正)?(?:[一二三四1234]刻)?|[一二三四五12345]更|破晓|黎明|清晨|早晨|早上|上午|正午|中午|午后|下午|傍晚|黄昏|入夜|夜晚|晚上|深夜|午夜|凌晨|\d{1,2}\s*[:：]\s*\d{2}))?)/giu)];
  if (dayMatch.length) {
    const parsed = parseBbsTime(dayMatch[dayMatch.length - 1][1].trim(), { allowAncient: true, allowDateOnly: true });
    if (parsed) return { ...parsed, sourceLabel: '剧情正文' };
  }
  return null;
}

function readLeafClock(leaf) {
  if (!leaf || typeof leaf !== 'object') return null;
  for (const candidate of [leaf.timeEnd, leaf.delta?.time, leaf.timeStart, leaf.timeLabel, leaf.time, leaf.date]) {
    const parsed = parseBbsTime(candidate, { allowAncient: true, allowDateOnly: true });
    if (parsed) return { ...parsed, sourceLabel: '柏宝书' };
  }
  return null;
}

function readBaiBaiBookClock(messages = []) {
  const latest = latestAiFloor(messages)?.message;
  const directLeaf = readLeafClock(latest?.extra?.bbs_leaf);
  if (directLeaf) return directLeaf;

  const api = (typeof host !== 'undefined' && host?.STBaiBaiBook) || globalThis.STBaiBaiBook || (typeof window !== 'undefined' ? window.STBaiBaiBook : null);
  if (api) {
    try {
      const snap = api.getSnapshot?.();
      const candidates = [
        api.getVar?.('state.time'),
        api.getVar?.('state.date'),
        snap?.state?.time,
        snap?.state?.date,
        snap?.time,
        snap?.date,
      ];
      for (const c of candidates) {
        const parsedState = parseBbsTime(c, { allowAncient: true, allowDateOnly: true });
        if (parsedState) return { ...parsedState, sourceLabel: '柏宝书' };
      }
    } catch {}
    try {
      const history = api.getInjectedHistory?.() || api.getHistory?.();
      const nodes = Array.isArray(history?.nodes) ? history.nodes : [];
      for (let i = nodes.length - 1; i >= 0; i--) {
        const parsedNode = readLeafClock(nodes[i]);
        if (parsedNode) return parsedNode;
      }
    } catch {}
  }

  for (let i = messages.length - 1; i >= 0; i--) {
    const parsed = readLeafClock(messages[i]?.extra?.bbs_leaf);
    if (parsed) return parsed;
  }
  return null;
}

function latestAiFloor(messages, beforeIndex = messages.length) {
  for (let i = beforeIndex - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || message.is_user || message.is_system || ['user', 'system'].includes(message.role) || typeof message.mes !== 'string' || !message.mes) continue;
    return { index: i, message };
  }
  for (let i = beforeIndex - 1; i >= 0; i--) {
    const message = messages[i];
    if (!message || message.is_user || ['user'].includes(message.role) || !message?.extra?.bbs_hidden || typeof message.mes !== 'string' || !message.mes) continue;
    return { index: i, message };
  }
  return null;
}

function readPhoneTime(messages, now = new Date()) {
  const floor = latestAiFloor(messages);
  const body = floor?.message.mes || '';
  const tags = [...body.matchAll(stamp)].map(stampFields);
  const current = tags.filter(tag => tag.kind === 'end').at(-1) || tags.at(-1);
  if (current && (current.time || current.date)) {
    return { source: 'story', sourceLabel: '剧情戳', date: current.date, weekday: current.weekday, time: current.time || '' };
  }
  if (floor) {
    const topFormatClock = parseTopFormatTime(body);
    if (topFormatClock) return topFormatClock;
  }
  const bbsClock = readBaiBaiBookClock(messages);
  if (bbsClock) return bbsClock;
  if (floor) {
    const bodyClock = parseStoryBodyTime(body);
    if (bodyClock) return bodyClock;
  }
  return {
    source: 'real',
    sourceLabel: '现实兜底',
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    weekday: now.toLocaleDateString('zh-CN', { weekday: 'long' }),
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

// === src/core/macros.js ===
// 随机宏解析器：完整兼容 SillyTavern {{random:...}} / {{random::...}} / {{pick:...}} / {{pick::...}}（含嵌套与转义）

function splitMacroTopLevel(str, sep) {
  const parts = [];
  let cur = '';
  let depth = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '{' && str[i + 1] === '{') {
      depth++;
      cur += '{{';
      i++;
      continue;
    }
    if (str[i] === '}' && str[i + 1] === '}' && depth > 0) {
      depth--;
      cur += '}}';
      i++;
      continue;
    }
    if (depth === 0 && sep === ',' && str[i] === '\\' && str[i + 1] === ',') {
      cur += ',';
      i++;
      continue;
    }
    if (depth === 0 && str.slice(i, i + sep.length) === sep) {
      parts.push(cur);
      cur = '';
      i += sep.length - 1;
      continue;
    }
    cur += str[i];
  }
  parts.push(cur);
  return parts;
}

function hashSeedString(seed) {
  let h = 2166136261;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function resolveRandomMacros(input, { seed = '' } = {}) {
  let text = String(input == null ? '' : input);
  if (!text || !/\{\{\s*(?:random|pick)\s*:/i.test(text)) return text;

  let callIndex = 0;
  for (let pass = 0; pass < 8; pass++) {
    const startIdx = text.search(/\{\{\s*(?:random|pick)\s*:/i);
    if (startIdx < 0) break;

    let depth = 0;
    let endIdx = -1;
    for (let i = startIdx; i < text.length - 1; i++) {
      if (text[i] === '{' && text[i + 1] === '{') {
        depth++;
        i++;
      } else if (text[i] === '}' && text[i + 1] === '}') {
        depth--;
        i++;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }
    if (endIdx < 0) break;

    const inner = text.slice(startIdx + 2, endIdx - 1).trim();
    const isPick = /^pick\s*:/i.test(inner);
    const afterName = inner.replace(/^(?:random|pick)\s*:/i, '');
    const isDoubleColon = afterName.startsWith(':');
    const body = isDoubleColon ? afterName.slice(1) : afterName;
    const sep = isDoubleColon ? '::' : ',';
    const rawOptions = splitMacroTopLevel(body, sep).map(s => s.trim()).filter(Boolean);

    let chosen = '';
    if (rawOptions.length) {
      let r = Math.random();
      if (isPick && seed) {
        r = hashSeedString(`${seed}#${callIndex}`);
      }
      callIndex++;
      chosen = rawOptions[Math.min(rawOptions.length - 1, Math.floor(r * rawOptions.length))];
    }
    text = text.slice(0, startIdx) + chosen + text.slice(endIdx + 1);
  }
  return text;
}

function renderWeatherCustomTemplate(template, weather, { seed = '' } = {}) {
  const tpl = String(template || '').trim();
  if (!tpl) return '';
  const isAncient = weather?.worldEra === 'ancient';
  const weatherWord = isAncient
    ? (ANCIENT_WEATHER_TEXT[weather?.type] || weather?.cn || '晴')
    : (weather?.cn || '晴朗');
  const replaced = tpl
    .replace(/\{\{\s*weather\s*\}\}/gi, weatherWord)
    .replace(/\{\{\s*temp\s*\}\}/gi, weather?.temp != null ? `${weather.temp}°C` : '')
    .replace(/\{\{\s*location\s*\}\}/gi, weather?.location || '')
    .replace(/\{\{\s*solarTerm\s*\}\}/gi, weather?.solarTerm?.term || '');
  return resolveRandomMacros(replaced, { seed }).trim();
}

// === src/core/weather.js ===
// 剧情与装饰天气；优先联动日历系统的剧情天气，接口暂缺时提供随季节变化的装饰天气，不联网、不反向写入剧情。
function readLockWeather(api = globalThis.STSevenDaysCal, now = new Date(), calendar = null) {
  let cal = calendar;
  let targetApi = api;
  if (api && typeof api.month === 'function' && !calendar) {
    cal = api;
    targetApi = globalThis.STSevenDaysCal;
  }

  // 1. 优先联动日历模块的天气系统
  if (cal) {
    try {
      const calWeather = cal.weatherInfo?.() || cal.month?.(0)?.weather;
      if (calWeather) {
        const isAncient = calWeather.worldEra === 'ancient';
        const text = (isAncient ? (ANCIENT_WEATHER_TEXT[calWeather.type] || calWeather.cn) : calWeather.cn) || '晴';
        const tempText = isAncient
          ? (ANCIENT_TEMP_WORDS.find(w => calWeather.temp <= w.max)?.word || '')
          : (calWeather.temp != null ? `${calWeather.temp}°C` : '');
        const title = `地点：${calWeather.location || '默认'}${calWeather.locationSourceLabel ? ` · 来源：${calWeather.locationSourceLabel}` : ''} · ${text}${tempText ? ` ${tempText}` : ''}`;
        return {
          type: calWeather.type || 'sunny',
          text,
          temperature: tempText,
          source: calWeather.isManual ? 'manual' : 'calendar',
          location: calWeather.location || '',
          title,
        };
      }
    } catch {}
  }

  // 2. 外部构画天气 api
  if (targetApi?.apiVersion === 1 && typeof targetApi.getPhoneSnapshot === 'function') {
    const snapshot = targetApi.getPhoneSnapshot();
    if (snapshot?.weather?.text) return { text: String(snapshot.weather.text), temperature: String(snapshot.weather.temperature || ''), source: 'gouhua', ...(snapshot.weather.type ? { type: snapshot.weather.type } : {}) };
  }

  // 3. 装饰天气回退
  const month = (now instanceof Date && !isNaN(now)) ? now.getMonth() + 1 : 10;
  const seasonal = month >= 3 && month <= 5 ? { text: '晴', temperature: '18°C', type: 'sunny' }
    : month >= 6 && month <= 8 ? { text: '晴朗', temperature: '28°C', type: 'sunny' }
    : month >= 9 && month <= 11 ? { text: '晴', temperature: '22°C', type: 'sunny' }
    : { text: '晴冷', temperature: '6°C', type: 'sunny_cold' };
  return { ...seasonal, source: 'decoration' };
}

// 天气系统核心引擎：基于 Open-Meteo 开源气象 API、四季加权概率表、古今地名映射及古风辞藻渲染

const WEATHER_TABLE = {
  spring: [
    { type: 'sunny', weight: 25, cn: '晴朗', en: 'Sunny', tempRange: [15, 25], icon: '☀️' },
    { type: 'partly_cloudy', weight: 20, cn: '晴间多云', en: 'Partly Cloudy', tempRange: [14, 23], icon: '⛅' },
    { type: 'cloudy', weight: 20, cn: '多云', en: 'Cloudy', tempRange: [12, 22], icon: '⛅' },
    { type: 'overcast', weight: 10, cn: '阴天', en: 'Overcast', tempRange: [10, 18], icon: '☁️' },
    { type: 'light_rain', weight: 15, cn: '小雨', en: 'Light Rain', tempRange: [10, 18], icon: '🌧️' },
    { type: 'moderate_rain', weight: 8, cn: '中雨', en: 'Moderate Rain', tempRange: [8, 16], icon: '🌧️' },
    { type: 'windy', weight: 8, cn: '大风', en: 'Windy', tempRange: [10, 20], icon: '🍃' },
    { type: 'foggy', weight: 5, cn: '雾', en: 'Foggy', tempRange: [8, 15], icon: '🌫️' },
    { type: 'thunderstorm', weight: 3, cn: '雷暴', en: 'Thunderstorm', tempRange: [12, 20], icon: '⛈️', extreme: true },
    { type: 'hail', weight: 1, cn: '冰雹', en: 'Hail', tempRange: [5, 15], icon: '🌨️', extreme: true },
  ],
  summer: [
    { type: 'sunny_hot', weight: 20, cn: '晴热', en: 'Sunny & Hot', tempRange: [30, 38], icon: '☀️' },
    { type: 'partly_cloudy', weight: 15, cn: '晴间多云', en: 'Partly Cloudy', tempRange: [28, 35], icon: '⛅' },
    { type: 'cloudy', weight: 10, cn: '多云', en: 'Cloudy', tempRange: [26, 32], icon: '⛅' },
    { type: 'humid', weight: 10, cn: '闷热潮湿', en: 'Humid', tempRange: [28, 36], icon: '💧' },
    { type: 'shower', weight: 12, cn: '阵雨', en: 'Shower', tempRange: [24, 30], icon: '🌦️' },
    { type: 'moderate_rain', weight: 8, cn: '中雨', en: 'Moderate Rain', tempRange: [22, 28], icon: '🌧️' },
    { type: 'heavy_rain', weight: 8, cn: '大雨', en: 'Heavy Rain', tempRange: [20, 26], icon: '🌧️' },
    { type: 'thunderstorm', weight: 10, cn: '雷阵雨', en: 'Thunderstorm', tempRange: [22, 30], icon: '⛈️' },
    { type: 'typhoon', weight: 2, cn: '台风', en: 'Typhoon', tempRange: [22, 28], icon: '🌀', extreme: true },
    { type: 'heatwave', weight: 5, cn: '高温热浪', en: 'Heatwave', tempRange: [36, 42], icon: '🔥', extreme: true },
  ],
  autumn: [
    { type: 'sunny', weight: 30, cn: '秋高气爽', en: 'Clear Autumn', tempRange: [12, 22], icon: '🌤️' },
    { type: 'partly_cloudy', weight: 15, cn: '晴间多云', en: 'Partly Cloudy', tempRange: [11, 21], icon: '⛅' },
    { type: 'cloudy', weight: 15, cn: '多云', en: 'Cloudy', tempRange: [10, 20], icon: '⛅' },
    { type: 'overcast', weight: 10, cn: '阴天', en: 'Overcast', tempRange: [8, 16], icon: '☁️' },
    { type: 'light_rain', weight: 12, cn: '秋雨', en: 'Autumn Rain', tempRange: [8, 16], icon: '🌧️' },
    { type: 'windy', weight: 13, cn: '秋风', en: 'Autumn Wind', tempRange: [8, 18], icon: '🍂' },
    { type: 'foggy', weight: 8, cn: '晨雾', en: 'Foggy', tempRange: [5, 14], icon: '🌫️' },
    { type: 'frost', weight: 4, cn: '霜降', en: 'Frost', tempRange: [0, 8], icon: '❄️' },
    { type: 'heavy_rain', weight: 3, cn: '暴雨', en: 'Heavy Rain', tempRange: [8, 14], icon: '🌧️', extreme: true },
  ],
  winter: [
    { type: 'sunny_cold', weight: 20, cn: '晴冷', en: 'Sunny & Cold', tempRange: [-5, 5], icon: '☀️' },
    { type: 'cloudy', weight: 20, cn: '多云', en: 'Cloudy', tempRange: [-3, 5], icon: '⛅' },
    { type: 'overcast', weight: 15, cn: '阴天', en: 'Overcast', tempRange: [-5, 3], icon: '☁️' },
    { type: 'light_snow', weight: 12, cn: '小雪', en: 'Light Snow', tempRange: [-8, 0], icon: '🌨️' },
    { type: 'moderate_snow', weight: 7, cn: '中雪', en: 'Moderate Snow', tempRange: [-10, -2], icon: '🌨️' },
    { type: 'sleet', weight: 5, cn: '雨夹雪', en: 'Sleet', tempRange: [-2, 3], icon: '🌨️' },
    { type: 'windy_cold', weight: 10, cn: '寒风刺骨', en: 'Biting Wind', tempRange: [-10, 0], icon: '🌬️' },
    { type: 'foggy', weight: 5, cn: '大雾', en: 'Dense Fog', tempRange: [-3, 3], icon: '🌫️' },
    { type: 'heavy_snow', weight: 5, cn: '大雪', en: 'Heavy Snow', tempRange: [-15, -5], icon: '❄️', extreme: true },
    { type: 'blizzard', weight: 2, cn: '暴风雪', en: 'Blizzard', tempRange: [-20, -8], icon: '🌨️', extreme: true },
    { type: 'ice_storm', weight: 1, cn: '冰暴', en: 'Ice Storm', tempRange: [-10, -2], icon: '🧊', extreme: true },
  ],
};

const WMO_MAP = {
  0: { type: 'sunny', cn: '晴朗', en: 'Clear', icon: '☀️', extreme: false },
  1: { type: 'partly_cloudy', cn: '晴间多云', en: 'Mainly Clear', icon: '⛅', extreme: false },
  2: { type: 'cloudy', cn: '多云', en: 'Partly Cloudy', icon: '⛅', extreme: false },
  3: { type: 'overcast', cn: '阴天', en: 'Overcast', icon: '☁️', extreme: false },
  45: { type: 'foggy', cn: '雾', en: 'Fog', icon: '🌫️', extreme: false },
  48: { type: 'foggy', cn: '雾凇', en: 'Rime Fog', icon: '🌫️', extreme: false },
  51: { type: 'light_rain', cn: '小雨', en: 'Light Drizzle', icon: '🌧️', extreme: false },
  53: { type: 'light_rain', cn: '小雨', en: 'Moderate Drizzle', icon: '🌧️', extreme: false },
  55: { type: 'moderate_rain', cn: '中雨', en: 'Dense Drizzle', icon: '🌧️', extreme: false },
  56: { type: 'sleet', cn: '雨夹雪', en: 'Freezing Drizzle', icon: '🌨️', extreme: false },
  57: { type: 'sleet', cn: '雨夹雪', en: 'Dense Freezing Drizzle', icon: '🌨️', extreme: false },
  61: { type: 'light_rain', cn: '小雨', en: 'Slight Rain', icon: '🌧️', extreme: false },
  63: { type: 'moderate_rain', cn: '中雨', en: 'Rain', icon: '🌧️', extreme: false },
  65: { type: 'heavy_rain', cn: '大雨', en: 'Heavy Rain', icon: '🌧️', extreme: true },
  66: { type: 'sleet', cn: '冻雨', en: 'Freezing Rain', icon: '🌨️', extreme: true },
  67: { type: 'sleet', cn: '冻雨', en: 'Heavy Freezing Rain', icon: '🌨️', extreme: true },
  71: { type: 'light_snow', cn: '小雪', en: 'Slight Snow', icon: '🌨️', extreme: false },
  73: { type: 'moderate_snow', cn: '中雪', en: 'Snow', icon: '🌨️', extreme: false },
  75: { type: 'heavy_snow', cn: '大雪', en: 'Heavy Snow', icon: '❄️', extreme: true },
  77: { type: 'snow', cn: '雪粒', en: 'Snow Grains', icon: '❄️', extreme: false },
  80: { type: 'shower', cn: '阵雨', en: 'Rain Showers', icon: '🌦️', extreme: false },
  81: { type: 'shower', cn: '阵雨', en: 'Moderate Showers', icon: '🌦️', extreme: false },
  82: { type: 'heavy_rain', cn: '暴雨', en: 'Violent Showers', icon: '🌧️', extreme: true },
  85: { type: 'light_snow', cn: '阵雪', en: 'Snow Showers', icon: '🌨️', extreme: false },
  86: { type: 'heavy_snow', cn: '暴雪', en: 'Heavy Snow Showers', icon: '❄️', extreme: true },
  95: { type: 'thunderstorm', cn: '雷暴', en: 'Thunderstorm', icon: '⛈️', extreme: true },
  96: { type: 'thunderstorm', cn: '雷暴夹冰雹', en: 'Thunderstorm with Hail', icon: '⛈️', extreme: true },
  99: { type: 'thunderstorm', cn: '强雷暴夹冰雹', en: 'Heavy Thunderstorm with Hail', icon: '⛈️', extreme: true },
};

const ANCIENT_TO_MODERN = {
  长安: '西安',
  洛阳: '洛阳',
  建康: '南京',
  金陵: '南京',
  江宁: '南京',
  临安: '杭州',
  钱塘: '杭州',
  燕京: '北京',
  大都: '北京',
  幽州: '北京',
  襄阳: '襄阳',
  开封: '开封',
  汴梁: '开封',
  汴京: '开封',
  姑苏: '苏州',
  吴中: '苏州',
  成都府: '成都',
  蜀都: '成都',
  广陵: '扬州',
  江都: '扬州',
  江陵: '荆州',
  渤海: '天津',
  平城: '大同',
  咸阳: '咸阳',
  许昌: '许昌',
  邺城: '邯郸',
  寿春: '淮南',
  襄平: '辽阳',
};

const ANCIENT_WEATHER_TEXT = {
  light_rain: '微雨如丝',
  moderate_rain: '细雨绵绵',
  heavy_rain: '大雨倾盆',
  shower: '骤雨时落',
  thunderstorm: '雷电交作',
  foggy: '雾气弥漫',
  windy: '风势渐紧',
  windy_cold: '朔风凛冽',
  humid: '暑热潮闷',
  sunny_hot: '烈日当空',
  heatwave: '酷热难当',
  light_snow: '小雪初降',
  moderate_snow: '雪花纷飞',
  heavy_snow: '大雪封途',
  sleet: '雨雪交加',
  frost: '霜露凝寒',
  hail: '冰雹骤落',
  typhoon: '狂风卷地',
  blizzard: '风雪暴烈',
  ice_storm: '冰雨如刀',
  sunny: '晴朗无云',
  cloudy: '云开半掩',
  overcast: '天色阴沉',
  partly_cloudy: '晴间多云',
  sunny_cold: '天晴而寒',
};

const ANCIENT_TEMP_WORDS = [
  { max: 0, word: '寒气逼人' },
  { max: 8, word: '微寒' },
  { max: 16, word: '略凉' },
  { max: 24, word: '温润宜人' },
  { max: 30, word: '微热' },
  { max: 36, word: '暑气渐盛' },
  { max: 99, word: '酷热难耐' },
];

const ANCIENT_IMPACTS = {
  light_rain: '行路宜携伞，衣衫勿湿',
  moderate_rain: '道路泥泞，舟车稍缓',
  heavy_rain: '沟渠暴涨，宜避外行',
  shower: '雨来忽至，宜备蓑笠',
  thunderstorm: '雷鸣电闪，不可空旷久立',
  foggy: '雾深路迷，行路须谨慎',
  windy: '风劲尘起，行路需防坠物',
  windy_cold: '寒风侵骨，当添衣保暖',
  humid: '暑湿相蒸，易生倦怠',
  sunny_hot: '烈日曝身，当避炎暑',
  heatwave: '酷暑难耐，少出为宜',
  light_snow: '薄雪初覆，道路湿滑',
  moderate_snow: '积雪渐厚，行路不便',
  heavy_snow: '风雪封途，出行暂停',
  sleet: '冰滑难行，当缓步谨慎',
  frost: '晨寒地滑，注意防寒',
  hail: '冰雹伤物，当避檐下',
  typhoon: '狂风大作，闭户避风',
  blizzard: '暴雪狂风，不可远行',
  ice_storm: '冰雨骤急，树木易折',
};

const MODERN_IMPACTS = {
  light_rain: '可能需要撑伞，出行稍受影响',
  moderate_rain: '户外活动受限，路面湿滑',
  heavy_rain: '不宜外出，注意低洼积水',
  shower: '短时降雨，可能突然开始又突然停止',
  thunderstorm: '电闪雷鸣，不宜在空旷处停留',
  foggy: '能见度低，出行驾车需小心',
  windy: '风力较大，注意防风保暖',
  windy_cold: '寒风凛冽，需要厚衣防寒',
  humid: '空气闷热潮湿，体感偏黏腻',
  sunny_hot: '烈日当空，注意防晒和补水',
  heatwave: '极端高温，尽量减少户外活动',
  light_snow: '薄雪覆盖，路面微滑',
  moderate_snow: '积雪明显，路滑减速',
  heavy_snow: '大雪封路，交通易受阻',
  sleet: '雨雪混杂，地面湿冷难行',
  frost: '地面结霜，清晨微寒',
  hail: '冰雹突降，注意寻找庇护',
  typhoon: '强台风影响，避免非必要外出',
  blizzard: '暴风雪天气，严禁远行',
  ice_storm: '冰冻严重，小心滑倒',
};

const GEO_CACHE = new Map();
const WEATHER_CACHE = new Map();

const SOLAR_TERMS = [
  '小寒', '大寒', '立春', '雨水', '惊蛰', '春分',
  '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分',
  '寒露', '霜降', '立冬', '小雪', '大雪', '冬至',
];

const SOLAR_TERM_C_21 = [
  5.4055, 20.12, 3.87, 18.73, 5.63, 20.646, 4.81, 20.1, 5.52, 21.04, 5.678, 21.37,
  7.108, 22.83, 7.5, 23.13, 7.646, 23.042, 8.318, 23.438, 7.438, 22.36, 7.18, 21.94,
];

function getSolarTerm(year, month, day) {
  const y = Number(year) || new Date().getFullYear();
  const m = Number(month) || 1;
  const d = Number(day) || 1;
  const y2 = y % 100;
  const D = 0.2422;
  const termIdx1 = (m - 1) * 2;
  const termIdx2 = termIdx1 + 1;
  const L = Math.floor((y2 - 1) / 4);
  const day1 = Math.floor(y2 * D + SOLAR_TERM_C_21[termIdx1]) - L;
  const day2 = Math.floor(y2 * D + SOLAR_TERM_C_21[termIdx2]) - L;

  if (d === day1) return { term: SOLAR_TERMS[termIdx1], isExactDay: true };
  if (d === day2) return { term: SOLAR_TERMS[termIdx2], isExactDay: true };
  if (d < day1) {
    const prevIdx = (termIdx1 + 23) % 24;
    return { term: SOLAR_TERMS[prevIdx], isExactDay: false };
  }
  if (d < day2) {
    return { term: SOLAR_TERMS[termIdx1], isExactDay: false };
  }
  return { term: SOLAR_TERMS[termIdx2], isExactDay: false };
}

function getHourlyTemperature(baseTemp, timeStr = '', { season = 'spring', isRainy = false, diurnalRange = null, seed = '' } = {}) {
  const temp = typeof baseTemp === 'number' ? baseTemp : 20;
  if (!timeStr || typeof timeStr !== 'string') return temp;
  const match = /^(\d{1,2})(?::(\d{2}))?/.exec(timeStr.trim());
  if (!match) return temp;
  const hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const timeFraction = hour + minute / 60;

  let diurnal = typeof diurnalRange === 'number'
    ? diurnalRange
    : (season === 'summer' ? 6 : season === 'winter' ? 4 : 5);
  if (isRainy) {
    diurnal = Math.max(1.5, diurnal * 0.7);
  }

  const amplitude = Math.max(1, diurnal / 2);
  const curve = Math.cos(((timeFraction - 15) / 12) * Math.PI);
  const offset = curve * amplitude;

  let jitter = 0;
  if (seed) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    jitter = (((h >>> 0) % 1000) / 1000 * 2 - 1) * 0.4;
  }
  return Math.round(temp + offset + jitter);
}

function defaultWeatherConfig() {
  return {
    enabled: false,
    worldEra: 'auto', // 'auto' | 'modern' | 'ancient'
    defaultCity: '北京',
    ancientLocationMap: [],
    weatherOverrides: {},
    solarTermsEnabled: true,
    injectPrompt: true,
    continuity: 80,
    jitter: 2,
    seedSalt: 0,
  };
}

function getSeason(month) {
  const m = Number(month) || 1;
  if ([3, 4, 5].includes(m)) return 'spring';
  if ([6, 7, 8, 9].includes(m)) return 'summer';
  if ([10, 11].includes(m)) return 'autumn';
  return 'winter';
}

function seededRandom(seed = '') {
  let h = 2166136261 >>> 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return function() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedRandom(items, rng = Math.random) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const total = items.reduce((s, i) => s + (Number(i.weight) || 1), 0);
  let r = rng() * total;
  for (const item of items) {
    r -= (Number(item.weight) || 1);
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function rollWeather(month, { seed = '' } = {}) {
  const rng = seed ? seededRandom(seed) : Math.random;
  const season = getSeason(month);
  const table = WEATHER_TABLE[season] || WEATHER_TABLE.spring;
  const picked = weightedRandom(table, rng) || table[0];
  const minTemp = picked.tempRange[0];
  const maxTemp = picked.tempRange[1];
  const ratio = seed ? (0.3 + rng() * 0.4) : 0.618;
  const temp = Math.round(minTemp + (maxTemp - minTemp) * ratio);
  return {
    type: picked.type,
    cn: picked.cn,
    en: picked.en,
    temp,
    minTemp,
    maxTemp,
    extreme: Boolean(picked.extreme),
    icon: picked.icon || '⛅',
    season,
    source: 'procedural',
    isRainy: isRainyType(picked.type),
  };
}

function isRainyType(type) {
  return ['light_rain', 'moderate_rain', 'heavy_rain', 'shower', 'thunderstorm', 'sleet'].includes(type);
}

function normalizeLocation(raw) {
  if (!raw) return '';
  let s = String(raw).trim();
  s = s.replace(/[·•|]/g, ' ');
  s = s.split(/[\s,，、/]/)[0];
  s = s.replace(/(市|省|自治区|特别行政区|县|区|府|城|郡|道)$/g, '');
  return s;
}

function mapAncientLocation(raw, ancientMap = []) {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  const base = normalizeLocation(raw);
  if (Array.isArray(ancientMap)) {
    const hit = ancientMap.find(x => x && (x.from === trimmed || normalizeLocation(x.from) === base));
    if (hit && hit.to) return normalizeLocation(hit.to);
  }
  return ANCIENT_TO_MODERN[trimmed] || ANCIENT_TO_MODERN[base] || trimmed;
}

async function geocodeLocation(name) {
  const cleanName = normalizeLocation(name);
  if (!cleanName) return null;
  if (GEO_CACHE.has(cleanName)) return GEO_CACHE.get(cleanName);

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanName)}&count=1&language=zh&format=json`;
    const resp = await hostFetch(url);
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data?.results?.length) {
      const r = data.results[0];
      const info = {
        name: r.name,
        latitude: r.latitude,
        longitude: r.longitude,
        country: r.country,
      };
      GEO_CACHE.set(cleanName, info);
      return info;
    }
  } catch {}
  return null;
}

async function fetchOpenMeteoWeather(geo, dateStr) {
  if (!geo?.latitude || !geo?.longitude || !dateStr) return null;
  const todayStr = new Date().toISOString().slice(0, 10);
  const isArchive = dateStr <= todayStr;
  const baseUrl = isArchive ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast';
  const url = `${baseUrl}?latitude=${geo.latitude}&longitude=${geo.longitude}&start_date=${dateStr}&end_date=${dateStr}&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto`;

  try {
    const resp = await hostFetch(url);
    if (!resp.ok) return null;
    const data = await resp.json();
    const idx = data?.daily?.time?.indexOf(dateStr) ?? -1;
    if (idx < 0) return null;

    const maxTemp = data.daily.temperature_2m_max?.[idx];
    const minTemp = data.daily.temperature_2m_min?.[idx];
    const wmoCode = data.daily.weather_code?.[idx];
    if (maxTemp == null || minTemp == null) return null;

    const range = Math.max(0, maxTemp - minTemp);
    const temp = Math.round(minTemp + range * 0.618);
    const info = WMO_MAP[wmoCode] || { type: 'cloudy', cn: '多云', en: 'Cloudy', icon: '⛅', extreme: false };

    return {
      type: info.type,
      cn: info.cn,
      en: info.en,
      temp,
      minTemp: Math.round(minTemp),
      maxTemp: Math.round(maxTemp),
      extreme: info.extreme,
      icon: info.icon,
      source: isArchive ? 'archive' : 'forecast',
      isRainy: isRainyType(info.type),
      wmoCode,
    };
  } catch {}
  return null;
}

function applyContinuity(baseWeather, prevWeather, { continuity = 80, jitter = 2 } = {}) {
  if (!prevWeather) return baseWeather;
  if (Math.random() * 100 > continuity) return baseWeather;

  let temp = baseWeather.temp;
  const prevTemp = typeof prevWeather.temp === 'number' ? prevWeather.temp : temp;
  const diff = prevTemp - temp;
  const clamped = Math.max(-2, Math.min(2, diff)) * 0.5;
  const randomJitter = (Math.random() * 2 - 1) * jitter;
  temp = Math.round(temp + clamped + randomJitter);

  let type = baseWeather.type;
  let cn = baseWeather.cn;
  let icon = baseWeather.icon;
  if (baseWeather.isRainy && prevWeather.isRainy) {
    if (Math.random() < 0.2 && prevWeather.type) {
      type = prevWeather.type;
      cn = prevWeather.cn;
      icon = prevWeather.icon;
    }
  } else if (!baseWeather.isRainy && !prevWeather.isRainy) {
    if (Math.random() < 0.2 && prevWeather.type) {
      type = prevWeather.type;
      cn = prevWeather.cn;
      icon = prevWeather.icon;
    }
  }

  return {
    ...baseWeather,
    type,
    cn,
    icon,
    temp,
    isRainy: isRainyType(type),
  };
}

async function resolveWeatherForDate({
  dateStr = '',
  month = 1,
  location = '',
  worldEra = 'auto',
  weatherConfig = defaultWeatherConfig(),
  previousWeather = null,
} = {}) {
  const m = Number(month) || 1;
  const era = worldEra === 'auto' ? (weatherConfig.worldEra || 'auto') : worldEra;
  const rawLoc = String(location || weatherConfig.defaultCity || '').trim();
  const isAncient = era === 'ancient';
  const targetLoc = isAncient ? mapAncientLocation(rawLoc, weatherConfig.ancientLocationMap) : normalizeLocation(rawLoc);

  const dateKey = dateStr || (month ? `m${month}` : '');
  const overrides = weatherConfig?.weatherOverrides || {};
  const manual = overrides[dateKey] || overrides[`${dateKey}|${targetLoc}`] || (rawLoc ? overrides[`${dateKey}|${rawLoc}`] : null);
  if (manual) {
    const minTemp = typeof manual.minTemp === 'number' ? manual.minTemp : (typeof manual.temp === 'number' ? manual.temp - 3 : 15);
    const maxTemp = typeof manual.maxTemp === 'number' ? manual.maxTemp : (typeof manual.temp === 'number' ? manual.temp + 4 : 25);
    return {
      type: manual.type || 'cloudy',
      cn: manual.cn || '多云',
      en: manual.en || 'Cloudy',
      temp: typeof manual.temp === 'number' ? manual.temp : 20,
      minTemp,
      maxTemp,
      extreme: Boolean(manual.extreme),
      icon: manual.icon || '⛅',
      season: getSeason(m),
      source: 'manual',
      isRainy: isRainyType(manual.type || 'cloudy'),
      isManual: true,
      note: manual.note || '剧情锁定',
      location: rawLoc,
      mappedLocation: targetLoc,
    };
  }

  const cacheKey = `${targetLoc || 'none'}_${dateStr || `m${m}`}`;
  if (WEATHER_CACHE.has(cacheKey)) {
    const cached = WEATHER_CACHE.get(cacheKey);
    return applyContinuity(cached, previousWeather, weatherConfig);
  }

  let result = null;
  if (targetLoc && dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const geo = await geocodeLocation(targetLoc);
    if (geo) {
      const fetched = await fetchOpenMeteoWeather(geo, dateStr);
      if (fetched) {
        result = {
          ...fetched,
          location: rawLoc,
          mappedLocation: targetLoc,
          season: getSeason(m),
        };
      }
    }
  }

  if (!result) {
    const seed = `${dateKey}_${targetLoc || rawLoc}_${weatherConfig?.seedSalt || ''}`;
    result = rollWeather(m, { seed });
    result.location = rawLoc;
    result.mappedLocation = targetLoc;
  }

  WEATHER_CACHE.set(cacheKey, result);
  return applyContinuity(result, previousWeather, weatherConfig);
}

function formatWeatherPrompt(weather, { worldEra = 'modern', includeImpact = false, timeStr = '', solarTerm = null } = {}) {
  if (!weather) return '';
  const isAncient = worldEra === 'ancient';
  const displayTemp = timeStr
    ? getHourlyTemperature(weather.temp, timeStr, { season: weather.season, isRainy: weather.isRainy })
    : weather.temp;

  if (isAncient) {
    const text = ANCIENT_WEATHER_TEXT[weather.type] || weather.cn || '天朗气清';
    const tempWordEntry = ANCIENT_TEMP_WORDS.find(w => displayTemp <= w.max) || ANCIENT_TEMP_WORDS.at(-1);
    const tempWord = tempWordEntry?.word || '温润';
    return `当前天气：${text}，${tempWord}`;
  }

  return `当前天气：${weather.cn}，气温约 ${displayTemp}°C`;
}

// === src/core/calendar-engine.js ===
// 纯日历与历法计算引擎，自包含、无外部依赖。
// 移植自构画 (ST-SevenDaysCal) 核心日历算法。
function isGregorian(calendar) {
  return calendar == null || calendar.kind === 'gregorian' || calendar.id === 'default-gregorian';
}

function daysInMonth(calendar, month, year = null) {
  if (isGregorian(calendar)) {
    if (month === 2 && Number.isInteger(year)) {
      return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
    }
    return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] || 0;
  }
  return Number(calendar?.months?.[month - 1]?.days || 0);
}

function defaultGregorianCalendar() {
  return {
    kind: 'gregorian',
    id: 'default-gregorian',
    title: '',
    era: '',
    months: [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31].map((days, i) => ({ name: `${i + 1}月`, days })),
    weekdayCycle: 7,
  };
}

function weekdayFor(date, calendar = null, reference = null) {
  if (isGregorian(calendar) && Number.isInteger(date?.year)) {
    const d = new Date(0);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCFullYear(date.year, date.month - 1, date.day);
    return d.getUTCDay();
  }
  if (!reference || !Number.isInteger(reference.weekday)) return null;
  const cycle = Number(calendar?.weekdayCycle || 7);
  const delta = daysBetweenCalendarDates(reference, date, calendar);
  if (delta == null) return null;
  return ((reference.weekday + delta) % cycle + cycle) % cycle;
}

function ordinalOf(date, calendar) {
  if (!date || !Number.isInteger(date.month) || !Number.isInteger(date.day)) return null;
  let n = date.day;
  for (let m = 1; m < date.month; m++) n += daysInMonth(calendar, m, date.year);
  return n;
}

function gregorianOrdinal(date) {
  const year = +date.year, month = +date.month, day = +date.day;
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1) return null;
  const value = new Date(0);
  value.setUTCHours(0, 0, 0, 0);
  value.setUTCFullYear(year, month - 1, day);
  if (value.getUTCFullYear() !== year || value.getUTCMonth() !== month - 1 || value.getUTCDate() !== day) return null;
  return Math.floor(value.getTime() / 86400000);
}

function calendarDayOrdinal(date, cal) {
  if (!date || !cal || !Number.isFinite(+date.year) || !Number.isFinite(+date.month) || !Number.isFinite(+date.day)) return null;
  if (isGregorian(cal)) return gregorianOrdinal(date);
  const months = Array.isArray(cal.months) ? cal.months : [];
  if (!months.length || date.month < 1 || date.month > months.length) return null;
  const days = Number(months[date.month - 1]?.days);
  if (!Number.isFinite(days) || date.day < 1 || date.day > days) return null;
  const before = months.slice(0, date.month - 1).reduce((sum, month) => sum + Number(month.days || 0), 0);
  const yearLen = months.reduce((sum, month) => sum + Number(month.days || 0), 0);
  return (+date.year * yearLen) + before + (+date.day - 1);
}

function daysBetweenCalendarDates(from, to, cal) {
  if (from.year != null && to.year != null) {
    const a = calendarDayOrdinal(from, cal), b = calendarDayOrdinal(to, cal);
    return a == null || b == null ? null : b - a;
  }
  const a = ordinalOf(from, cal), b = ordinalOf(to, cal);
  return a == null || b == null ? null : b - a;
}

function parseWeekdayString(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const match = /(?:周|週|星期|礼拜|禮拜)\s*([一二三四五六日天])|\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.exec(raw);
  if (!match) return null;
  if (match[1]) return { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 }[match[1]];
  return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(match[2].toLowerCase());
}

function parseChineseInt(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d+$/.test(s)) return Number(s);
  if (s === '元' || s === '正') return 1;
  if (s === '冬') return 11;
  if (s === '腊' || s === '臘') return 12;
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  if (/^[零〇一二三四五六七八九]{2,4}$/.test(s)) {
    return Number([...s].map(c => digits[c]).join(''));
  }
  const clean = s.replace(/^初/, '');
  if (clean === '十') return 10;
  if (clean === '二十' || clean === '廿') return 20;
  if (clean === '三十' || clean === '卅') return 30;
  if (clean.startsWith('廿') && digits[clean[1]] != null) return 20 + digits[clean[1]];
  if (clean.startsWith('卅') && digits[clean[1]] != null) return 30 + digits[clean[1]];
  const m = /^(?:([一二三四五六七八九])?十)?([一二三四五六七八九])?$/.exec(clean);
  if (m && (m[1] || m[2] || clean.includes('十'))) {
    const tens = clean.includes('十') ? (m[1] ? digits[m[1]] : 1) : 0;
    const ones = m[2] ? digits[m[2]] : 0;
    return tens * 10 + ones;
  }
  return null;
}

function parseDateString(rawDate, rawWeekday = '', calendar = null) {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const str = rawDate.trim();
  const weekday = parseWeekdayString(rawWeekday) ?? parseWeekdayString(str);
  const defaultYear = Number(calendar?.currentYear) || (calendar?.kind === 'custom' ? 1 : null);

  // 1. 若提供了自定义历法，优先匹配自定义历法的具体月份/阶段名称（如 春之月、新手期第一天、第一天灾第15天）
  if (calendar && Array.isArray(calendar.months)) {
    for (let i = 0; i < calendar.months.length; i++) {
      const monthName = String(calendar.months[i]?.name || '').trim();
      if (!monthName) continue;
      const escapedMonth = monthName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // 匹配：[纪年] [第?YYYY年] 月份/阶段名 [第?]DD[天|日?]（支持中文数字和阿拉伯数字）
      const regex = new RegExp(`^(?:([^\\d\\s年|｜]+?)\\s*)?(?:第\\s*)?(?:(\\d{1,4})\\s*年\\s*)?${escapedMonth}\\s*(?:第\\s*)?([零〇一二两三四五六七八九十百千\\d]{1,4})\\s*[天日号號]?(?:[\\s,，·•].*)?$`, 'iu');
      const m = str.match(regex);
      if (m) {
        const dayVal = /^\d+$/.test(m[3]) ? Number(m[3]) : parseChineseInt(m[3]);
        if (dayVal != null && dayVal >= 1) {
          const era = m[1]?.trim() === '第' ? '' : (m[1]?.trim() || calendar.era || '');
          return {
            eraLabel: era,
            year: m[2] ? Number(m[2]) : defaultYear,
            month: i + 1,
            day: dayVal,
            ...(weekday != null ? { weekday } : {}),
          };
        }
      }
    }
    // 匹配 "第1季 15日" 或 "第2月 10日"
    const ordinalMatch = str.match(/^(?:([^\d\s年|｜]+?)\s*)?(?:第\s*)?(?:(\d{1,4})\s*年\s*)?第\s*(\d{1,2})\s*[季月期]\s*(\d{1,3})\s*日?(?:[\s,，·•].*)?$/i);
    if (ordinalMatch) {
      const mIdx = Number(ordinalMatch[3]);
      if (mIdx >= 1 && mIdx <= calendar.months.length) {
        const era = ordinalMatch[1]?.trim() === '第' ? '' : (ordinalMatch[1]?.trim() || calendar.era || '');
        return {
          eraLabel: era,
          year: ordinalMatch[2] ? Number(ordinalMatch[2]) : defaultYear,
          month: mIdx,
          day: Number(ordinalMatch[4]),
          ...(weekday != null ? { weekday } : {}),
        };
      }
    }
  }

  // 1b. 四季历法格式（如 "第1年 春 1日" / "第2年 秋季 15日"）
  const seasonMatch = str.match(/^(?:([^\d\s年|｜]+?)\s*)?(?:第\s*)?(?:(\d{1,4})\s*年\s*)?(春|夏|秋|冬)(?:季|之月)?\s*(\d{1,3})\s*日?(?:[\s,，·•].*)?$/u);
  if (seasonMatch) {
    const seasonMap = { 春: 1, 夏: 2, 秋: 3, 冬: 4 };
    const era = seasonMatch[1]?.trim() === '第' ? '第' : (seasonMatch[1]?.trim() || calendar?.era || '');
    return {
      eraLabel: era === '第' ? '' : era,
      year: seasonMatch[2] ? Number(seasonMatch[2]) : (defaultYear ?? 1),
      month: seasonMap[seasonMatch[3]],
      day: Number(seasonMatch[4]),
      ...(weekday != null ? { weekday } : {}),
    };
  }

  // 2. YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD (可带纪年前缀及后续时间/周几文本)
  let match = str.match(/^(?:([^\d\s年|｜]+)\s*)?(\d{1,4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})(?:[T\s,，].*)?$/);
  if (match) {
    return {
      year: Number(match[2]),
      month: Number(match[3]),
      day: Number(match[4]),
      eraLabel: match[1]?.trim() || calendar?.era || '',
      ...(weekday != null ? { weekday } : {}),
    };
  }
  // 3. 中文纪年与 YYYY年MM月DD日 (可带后续时间/周几文本)
  match = str.match(/^(?:([^\d\s年|｜]+?)\s*)?(?:第\s*)?(\d{1,4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?(?:[T\s,，·•].*)?$/);
  if (match) {
    const era = match[1]?.trim() === '第' ? '' : (match[1]?.trim() || calendar?.era || '');
    return {
      year: Number(match[2]),
      month: Number(match[3]),
      day: Number(match[4]),
      eraLabel: era,
      ...(weekday != null ? { weekday } : {}),
    };
  }
  // 3b. 中国古风汉字年月日（如 "永昭三年五月廿二日 小满" / "贞观元年正月初五"）
  match = str.match(/^(?:([^\d\s年|｜]+?)\s*)?(?:([元零〇一二两三四五六七八九十\d]{1,4})\s*年\s*[·•\s]*)?([正元冬腊臘一二三四五六七八九十\d]{1,2})\s*月\s*([初十廿卅一二三四五六七八九\d]{1,3})\s*[日号號]?(?:[\s,，·•].*)?$/u);
  if (match) {
    const y = match[2] ? parseChineseInt(match[2]) : defaultYear;
    const m = parseChineseInt(match[3]);
    const d = parseChineseInt(match[4]);
    if (m != null && d != null) {
      return {
        year: y,
        month: m,
        day: d,
        eraLabel: match[1]?.trim() || calendar?.era || '',
        ...(weekday != null ? { weekday } : {}),
      };
    }
  }
  // 4. MM-DD or MM月DD日 (可带后续时间/周几文本)
  match = str.match(/^(\d{1,2})\s*[-/月]\s*(\d{1,2})\s*日?(?:[T\s,，].*)?$/);
  if (match) {
    return {
      year: defaultYear,
      month: Number(match[1]),
      day: Number(match[2]),
      eraLabel: calendar?.era || '',
      ...(weekday != null ? { weekday } : {}),
    };
  }
  // 5. 末日/求生/副本天数格式（如 "新手期第一天" / "末日第12天" / "Day 5"）
  match = str.match(/^(?:([^\d\s|｜]+?)\s*)?(?:第\s*([零〇一二两三四五六七八九十百千\d]{1,4})\s*[天日]|Day\s*(\d{1,4}))(?:[\s,，·•].*)?$/iu);
  if (match) {
    const totalDay = match[2] ? parseChineseInt(match[2]) : Number(match[3]);
    if (Number.isInteger(totalDay) && totalDay >= 1) {
      const cal = calendar || defaultGregorianCalendar();
      const monthCount = Array.isArray(cal.months) && cal.months.length ? cal.months.length : 12;
      let rem = totalDay;
      let yearOffset = 0;
      let monthIdx = 1;
      let guard = 0;
      while (guard++ < 500) {
        const len = daysInMonth(cal, monthIdx, (defaultYear ?? 1) + yearOffset) || 30;
        if (rem <= len) break;
        rem -= len;
        monthIdx += 1;
        if (monthIdx > monthCount) {
          monthIdx = 1;
          yearOffset += 1;
        }
      }
      return {
        year: (defaultYear ?? 1) + yearOffset,
        month: monthIdx,
        day: rem,
        eraLabel: match[1]?.trim() || calendar?.era || '',
        ...(weekday != null ? { weekday } : {}),
      };
    }
  }
  return null;
}

const BUILTIN_FESTIVALS = [
  { id: 'builtin:new-year', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '新年第一天' },
  { id: 'builtin:laba', name: '腊八节', type: 'festival', month: 1, day: 18, days: 1, note: '腊八粥暖冬' },
  { id: 'builtin:little-new-year', name: '小年', type: 'festival', month: 2, day: 2, days: 1, note: '祭灶扫尘迎新春' },
  { id: 'builtin:spring-eve', name: '除夕', type: 'festival', month: 2, day: 9, days: 1, note: '年夜饭与守岁' },
  { id: 'builtin:spring-festival', name: '春节', type: 'festival', month: 2, day: 10, days: 3, note: '农历新年团圆拜年' },
  { id: 'builtin:valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '玫瑰与巧克力' },
  { id: 'builtin:lantern', name: '元宵节', type: 'festival', month: 2, day: 24, days: 1, note: '赏花灯、猜灯谜、吃汤圆' },
  { id: 'builtin:womens-day', name: '妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '' },
  { id: 'builtin:arbor-day', name: '植树节', type: 'festival', month: 3, day: 12, days: 1, note: '' },
  { id: 'builtin:white-day', name: '白色情人节', type: 'festival', month: 3, day: 14, days: 1, note: '回礼与心意' },
  { id: 'builtin:april-fools', name: '愚人节', type: 'festival', month: 4, day: 1, days: 1, note: '善意玩笑' },
  { id: 'builtin:qingming', name: '清明节', type: 'festival', month: 4, day: 4, days: 1, note: '踏青扫墓、柳色新青' },
  { id: 'builtin:labor-day', name: '劳动节', type: 'festival', month: 5, day: 1, days: 3, note: '五一假期' },
  { id: 'builtin:youth-day', name: '青年节', type: 'festival', month: 5, day: 4, days: 1, note: '' },
  { id: 'builtin:mothers-day', name: '母亲节', type: 'festival', month: 5, day: 11, days: 1, note: '康乃馨与感恩' },
  { id: 'builtin:520', name: '520网络情人节', type: 'festival', month: 5, day: 20, days: 1, note: '告白日' },
  { id: 'builtin:childrens-day', name: '儿童节', type: 'festival', month: 6, day: 1, days: 1, note: '童心未泯' },
  { id: 'builtin:dragon-boat', name: '端午节', type: 'festival', month: 6, day: 10, days: 1, note: '赛龙舟、食粽子、悬艾草' },
  { id: 'builtin:fathers-day', name: '父亲节', type: 'festival', month: 6, day: 15, days: 1, note: '' },
  { id: 'builtin:army-day', name: '建军节', type: 'festival', month: 8, day: 1, days: 1, note: '' },
  { id: 'builtin:qixi', name: '七夕节', type: 'festival', month: 8, day: 10, days: 1, note: '乞巧望星、鹊桥佳期' },
  { id: 'builtin:ghost-festival', name: '中元节', type: 'festival', month: 8, day: 18, days: 1, note: '河灯寄思' },
  { id: 'builtin:teachers-day', name: '教师节', type: 'festival', month: 9, day: 10, days: 1, note: '' },
  { id: 'builtin:mid-autumn', name: '中秋节', type: 'festival', month: 9, day: 17, days: 1, note: '赏月食月饼、团圆佳节' },
  { id: 'builtin:national-day', name: '国庆节', type: 'festival', month: 10, day: 1, days: 3, note: '国庆长假' },
  { id: 'builtin:chongyang', name: '重阳节', type: 'festival', month: 10, day: 11, days: 1, note: '登高望远、赏菊插茱萸' },
  { id: 'builtin:halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '南瓜灯与变装派对' },
  { id: 'builtin:singles-day', name: '双十一', type: 'festival', month: 11, day: 11, days: 1, note: '购物节 / 光棍节' },
  { id: 'builtin:thanksgiving', name: '感恩节', type: 'festival', month: 11, day: 27, days: 1, note: '' },
  { id: 'builtin:winter-solstice', name: '冬至', type: 'festival', month: 12, day: 21, days: 1, note: '饺子与汤圆，数九寒天起' },
  { id: 'builtin:christmas-eve', name: '平安夜', type: 'festival', month: 12, day: 24, days: 1, note: '苹果与雪夜钟声' },
  { id: 'builtin:christmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '圣诞树与礼物' },
  { id: 'builtin:nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '零点倒数迎新年' },
];

function isValidDay(date, cal) {
  if (!date || !cal || !Array.isArray(cal.months)) return false;
  const maxDays = date.year != null ? daysInMonth(cal, date.month, date.year) : Number(cal.months[date.month - 1]?.days || 0);
  return Number.isInteger(date.month) && Number.isInteger(date.day) && date.month > 0 && date.month <= cal.months.length && date.day > 0 && date.day <= maxDays;
}

function createPhoneCalendarApi({ read, formatDate } = {}) {
  const monthDays = (cal, month, year) => year == null ? Number(cal.months[month - 1]?.days || 0) : daysInMonth(cal, month, year);
  const ordinal = (date, cal) => cal.months.slice(0, date.month - 1).reduce((sum, _, i) => sum + monthDays(cal, i + 1, date.year), date.day);
  const yearLength = (cal, year) => cal.months.reduce((sum, _, i) => sum + monthDays(cal, i + 1, year), 0);
  const difference = (from, to, cal) => from.year != null && to.year != null ? daysBetweenCalendarDates(from, to, cal) : ordinal(to, cal) - ordinal(from, cal);
  const validDay = (date, cal) => isValidDay(date, cal);
  const label = (date, cal, part = 'full') => {
    if (formatDate) return formatDate(date, cal, part);
    const year = `${date.eraLabel || cal.era || ''}${date.year != null ? `${date.year}年` : ''}`;
    return part === 'year' ? year : `${part === 'monthDay' ? '' : year}${cal.months[date.month - 1].name}${date.day}日`;
  };
  function source() {
    const state = read?.();
    if (!state || !Array.isArray(state.items)) return null;
    let cal = state.calendar;
    if (!cal?.months?.length) {
      cal = { ...defaultGregorianCalendar(), ...(cal || {}) };
    }
    const items = state.items.filter(item => ['festival', 'anniversary', 'todo', 'schedule', 'birthday', 'custom'].includes(item?.type) && String(item.name || '').trim() && validDay({ month: item.month, day: item.day, year: null }, cal));
    return { ...state, calendar: cal, items, today: state.today && validDay(state.today, cal) ? state.today : null };
  }
  const itemView = (item, cal) => ({
    id: String(item.id || `${item.type}:${item.month}:${item.day}:${item.name}`),
    name: String(item.name),
    type: item.type === 'festival' ? 'festival' : (item.type === 'todo' || item.type === 'schedule') ? 'todo' : 'anniversary',
    month: item.month,
    day: item.day,
    date: String(item.displayDate || label({ month: item.month, day: item.day }, cal, 'monthDay')),
    days: Math.max(1, Number(item.days) || 1),
    note: String(item.note || ''),
    isBuiltin: Boolean(item.id?.startsWith('builtin:')),
    ...(item.done !== undefined ? { done: Boolean(item.done) } : {}),
    ...(item.status ? { status: String(item.status) } : {}),
    ...(item.todoId ? { todoId: String(item.todoId) } : {}),
  });
  function elapsed(item, date, cal) {
    const start = { year: date.year ?? null, month: item.month, day: item.day };
    if (!validDay(start, cal)) return null;
    let delta = difference(start, date, cal);
    if (delta < 0) {
      if (date.year != null) delta = difference({ ...start, year: date.year - 1 }, date, cal);
      else delta += yearLength(cal, null);
    }
    return delta;
  }
  const covers = (item, date, cal) => { const delta = elapsed(item, date, cal); return delta != null && delta >= 0 && delta < Math.max(1, Number(item.days) || 1); };
  function until(item, date, cal) {
    if (covers(item, date, cal)) return 0;
    let start = { year: date.year ?? null, month: item.month, day: item.day };
    if (!validDay(start, cal)) return null;
    let delta = difference(date, start, cal);
    if (delta < 0) {
      if (date.year != null) { start = { ...start, year: date.year + 1 }; delta = validDay(start, cal) ? difference(date, start, cal) : null; }
      else delta += yearLength(cal, null);
    }
    return delta;
  }
  return Object.freeze({
    apiVersion: 1,
    getPhoneCalendar({ monthOffset = 0 } = {}) {
      const state = source(); if (!state) return null;
      const { calendar: cal, today, items } = state;
      const offset = Number.isInteger(monthOffset) ? monthOffset : 0, count = cal.months.length;
      const absolute = (today?.month || 1) - 1 + offset, turn = Math.floor(absolute / count);
      const month = (absolute % count + count) % count + 1, year = today?.year == null ? null : today.year + turn;
      const first = { year, month, day: 1 }, cycle = Number(cal.weekdayCycle || 7);
      const reference = state.weekdayReference || (Number.isInteger(today?.weekday) ? today : null);
      let weekday = null;
      if (reference && Number.isInteger(reference.weekday)) {
        const delta = difference(reference, first, cal) + (year == null ? turn * yearLength(cal, null) : 0);
        if (delta != null) weekday = ((reference.weekday + delta) % cycle + cycle) % cycle;
      } else if (isGregorian(cal) && year != null) weekday = weekdayFor(first, cal);
      return {
        year, month, monthName: cal.months[month - 1].name, title: String(cal.title || ''), eraLabel: String(today?.eraLabel || cal.era || ''), yearLabel: label({ ...today, year }, cal, 'year'),
        today: today ? label(today, cal) : '',
        totalMonths: cal.months.length,
        daysInMonth: monthDays(cal, month, year),
        weekdays: weekday == null ? [] : (Array.isArray(cal.weekdays) && cal.weekdays.length === cycle) ? cal.weekdays : cycle === 7 ? ['一', '二', '三', '四', '五', '六', '日'] : Array.from({ length: cycle }, (_, i) => String(i + 1)),
        columns: cycle, leading: weekday == null ? 0 : cycle === 7 ? (weekday + 6) % 7 : weekday,
        days: Array.from({ length: monthDays(cal, month, year) }, (_, i) => {
          const date = { year, month, day: i + 1, ...(today?.eraLabel ? { eraLabel: today.eraLabel } : {}) };
          return {
            day: date.day,
            label: label(date, cal),
            isToday: offset === 0 && today?.day === date.day,
            items: items.filter(item => covers(item, date, cal)).map(item => {
              const view = itemView(item, cal);
              if (view.days > 1) {
                const dayOffset = elapsed(item, date, cal);
                if (dayOffset != null && dayOffset >= 0) view.currentDay = dayOffset + 1;
              }
              return view;
            }),
          };
        }),
        weather: state.weather || null,
      };
    },
    getPhoneCalendarContext({ query = '' } = {}) {
      const state = source(); if (!state) return null;
      const { calendar: cal, today } = state;
      const weather = state.weather || null;
      const events = state.items.flatMap(item => {
        const d = today ? until(item, today, cal) : null;
        const mentioned = item.name.length >= 2 && String(query).includes(item.name);
        if (!(d != null && d >= 0 && d <= 7) && !mentioned) return [];
        const totalDays = Math.max(1, Number(item.days) || 1);
        const ongoing = d === 0 && totalDays > 1;
        const dayOffset = ongoing && today ? elapsed(item, today, cal) : null;
        const currentDay = ongoing ? ((dayOffset != null && dayOffset >= 0) ? dayOffset + 1 : 1) : null;
        const when = d == null
          ? ''
          : ongoing
            ? `进行中（共${totalDays}天，当前为第${currentDay}天）`
            : d === 0
              ? '今天'
              : totalDays > 1
                ? `${d}天后（共${totalDays}天）`
                : `${d}天后`;
        return [{
          ...itemView(item, cal),
          ...(currentDay != null ? { currentDay } : {}),
          when,
          order: ongoing ? -1 : d ?? Infinity,
        }];
      }).sort((a, b) => a.order - b.order).map(({ order, ...item }) => item);
      const seenEventKeys = new Set();
      const uniqueEvents = [];
      for (const event of events) {
        const key = `${event.name}|${event.when}`;
        if (!seenEventKeys.has(key)) {
          seenEventKeys.add(key);
          uniqueEvents.push(event);
        }
      }
      return uniqueEvents.length ? { today: today ? label(today, cal) : '', events: uniqueEvents, weather } : (weather ? { today: today ? label(today, cal) : '', events: [], weather } : null);
    },
  });
}

function formatCalendarEventPromptLine(e) {
  if (!e || !e.name) return '';
  const totalDays = Math.max(1, Number(e.days) || 1);
  let whenStr = String(e.when || '').trim();
  if (totalDays > 1 && !whenStr.includes('共')) {
    if (Number.isInteger(e.currentDay) && e.currentDay >= 1) {
      const base = (!whenStr || whenStr === '今天') ? '进行中' : whenStr;
      whenStr = `${base}（共${totalDays}天，当前为第${e.currentDay}天）`;
    } else if (whenStr === '进行中' || whenStr === '今天') {
      whenStr = `进行中（共${totalDays}天，当前为第1天）`;
    } else if (whenStr) {
      whenStr = `${whenStr}（共${totalDays}天）`;
    } else {
      whenStr = `共${totalDays}天`;
    }
  }
  const prefix = whenStr ? `${whenStr} ` : '';
  const note = e.note ? `（${e.note}）` : '';
  return `- ${prefix}${e.name}${note}`;
}

function defaultWorkdayConfig() {
  return {
    enabled: false,
    injectStory: true,
    workdays: [1, 2, 3, 4, 5],
    holidayOverlapStrategy: 'festival_overrides',
    workdayPrompt: '【工作日状态】当前为工作日，角色处于日常工作/上学作息状态，精力集中，言谈举止贴合平日生活节奏。',
    holidayPrompt: '【节假日状态】当前为休息日/节假日，角色处于闲暇放松状态，时间自由，可尽情享受休闲、娱乐或私人活动。',
    timeSlots: [],
  };
}

function timeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function matchesTimeSlot(currentMinutes, slot) {
  if (currentMinutes == null || !slot) return false;
  const start = timeToMinutes(slot.startTime);
  const end = timeToMinutes(slot.endTime);
  if (start == null || end == null) return false;
  if (start <= end) {
    return currentMinutes >= start && currentMinutes < end;
  }
  return currentMinutes >= start || currentMinutes < end;
}

function evaluateDayType(date, calendar, workdayConfig, festivals = []) {
  if (!date || !workdayConfig) return { isWorkday: false, isHoliday: false, isFestival: false, weekday: null };
  const weekday = Number.isInteger(date.weekday)
    ? date.weekday
    : weekdayFor(date, calendar);

  const configuredWorkdays = Array.isArray(workdayConfig.workdays)
    ? workdayConfig.workdays
    : [1, 2, 3, 4, 5];

  const isBaseWorkday = weekday != null && configuredWorkdays.includes(weekday);
  const isBaseWeekend = weekday != null && !configuredWorkdays.includes(weekday);

  const hasFestival = Array.isArray(festivals) && festivals.some(f => {
    if (f.type !== 'festival') return false;
    const days = Math.max(1, Number(f.days) || 1);
    if (date.month === f.month && date.day >= f.day && date.day < f.day + days) {
      return true;
    }
    if (calendar && Array.isArray(calendar.months)) {
      const start = { year: date.year ?? null, month: f.month, day: f.day };
      let delta = daysBetweenCalendarDates(start, date, calendar);
      if (delta != null && delta < 0 && date.year != null) {
        delta = daysBetweenCalendarDates({ ...start, year: date.year - 1 }, date, calendar);
      }
      if (delta != null && delta >= 0 && delta < days) return true;
    }
    return false;
  });

  if (hasFestival) {
    if (workdayConfig.holidayOverlapStrategy === 'overlap') {
      return {
        isWorkday: isBaseWorkday,
        isHoliday: true,
        isFestival: true,
        weekday,
      };
    }
    return {
      isWorkday: false,
      isHoliday: true,
      isFestival: true,
      weekday,
    };
  }

  return {
    isWorkday: isBaseWorkday,
    isHoliday: isBaseWeekend,
    isFestival: false,
    weekday,
  };
}

function resolveWorkdayHolidayPrompt(timeInfo, calendar, workdayConfig, festivals = []) {
  if (!workdayConfig?.enabled) return null;
  const date = timeInfo?.date
    ? parseDateString(timeInfo.date, timeInfo.weekday, calendar)
    : (calendar?.currentYear ? { year: calendar.currentYear, month: 1, day: 1, weekday: 1 } : null);
  if (!date) return null;
  if (timeInfo?.weekday && date.weekday == null) {
    date.weekday = parseWeekdayString(timeInfo.weekday);
  }

  const dayType = evaluateDayType(date, calendar, workdayConfig, festivals);
  const currentMinutes = timeInfo?.time ? timeToMinutes(timeInfo.time) : null;
  const timeSlots = Array.isArray(workdayConfig.timeSlots) ? workdayConfig.timeSlots.filter(s => s && s.enabled !== false) : [];

  const matchedSlots = [];
  if (currentMinutes != null) {
    for (const slot of timeSlots) {
      if (!matchesTimeSlot(currentMinutes, slot)) continue;
      const slotDayType = slot.dayType || 'all';
      let dayMatch = false;
      if (slotDayType === 'all') dayMatch = true;
      else if (slotDayType === 'workday' && dayType.isWorkday) dayMatch = true;
      else if (slotDayType === 'holiday' && dayType.isHoliday) dayMatch = true;
      else if (Number.isInteger(Number(slotDayType)) && dayType.weekday === Number(slotDayType)) dayMatch = true;

      if (dayMatch && slot.prompt?.trim()) {
        matchedSlots.push(slot);
      }
    }
  }

  if (matchedSlots.length > 0) {
    const slotTexts = matchedSlots.map(s => s.prompt.trim()).join('\n');
    return {
      ...dayType,
      time: timeInfo?.time || '',
      slotMatched: true,
      prompt: slotTexts,
    };
  }

  const prompts = [];
  if (dayType.isWorkday && workdayConfig.workdayPrompt?.trim()) {
    prompts.push(workdayConfig.workdayPrompt.trim());
  }
  if (dayType.isHoliday && workdayConfig.holidayPrompt?.trim()) {
    prompts.push(workdayConfig.holidayPrompt.trim());
  }

  if (!prompts.length) return null;

  return {
    ...dayType,
    time: timeInfo?.time || '',
    slotMatched: false,
    prompt: prompts.join('\n'),
  };
}

function resolveCalendarWeatherPrompt(timeInfo, calendar, weatherConfig = defaultWeatherConfig(), location = '') {
  if (!weatherConfig?.enabled) return null;
  const isAncient = weatherConfig.worldEra === 'ancient' || (weatherConfig.worldEra === 'auto' && Boolean(calendar?.era));
  const era = isAncient ? 'ancient' : 'modern';
  let month = 1;
  let dateStr = '';
  if (timeInfo?.date) {
    const parsed = parseDateString(timeInfo.date, timeInfo.weekday, calendar);
    if (parsed) {
      month = parsed.month || 1;
      if (parsed.year && parsed.month && parsed.day) {
        dateStr = `${String(parsed.year).padStart(4, '0')}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
      }
    }
  }
  const seed = `${dateStr || month}_${location || weatherConfig.defaultCity || ''}_${weatherConfig.seedSalt || ''}`;
  const weather = rollWeather(month, { seed });
  const prompt = formatWeatherPrompt(weather, { worldEra: era });
  return {
    weather,
    worldEra: era,
    prompt,
  };
}

// === src/core/world-holidays-data.js ===
// 全球 226 个国家/地区三库融合离线节假日数据包（共 5073 条，融合 date-holidays + Nager.Date + lunar-javascript）
// 紧凑元组格式：[month, day, name, note?]
const WORLD_HOLIDAYS_COMPACT = {"AD":[[1,1,"Any nou"],[1,6,"Día de los Reyes Magos"],[1,6,"Reis","Epiphany"],[2,16,"Carnaval"],[3,14,"Dia de la Constitució"],[4,2,"Jueves Santo","银行假日"],[4,3,"Viernes Santo"],[4,3,"Divendres Sant","Good Friday"],[4,5,"Pascua","民俗/纪念"],[4,6,"Lunes de Pascua"],[4,6,"Dilluns de Pasqua","Easter Monday"],[5,1,"Día del Trabajador"],[5,1,"Festa del Treball","Labour Day"],[5,24,"Pentecostés","民俗/纪念"],[5,25,"Lunes de Pentecostés"],[5,25,"Dilluns de Pentecosta","Whit Monday"],[8,15,"Asunción"],[8,15,"Assumpció","Assumption Day"],[9,8,"Mare de Déu de Meritxell"],[11,1,"Todos los Santos"],[11,1,"Tots Sants","All Saints' Day"],[12,8,"La inmaculada concepción"],[12,8,"Immaculada Concepció","Immaculate Conception"],[12,24,"Nochebuena","银行假日"],[12,25,"Nadal"],[12,26,"San Esteban"],[12,26,"Sant Esteve","St. Stephen's Day"]],"AE":[[1,1,"رأس السنة الميلادية"],[1,16,"الإسراء والمعراج"],[2,18,"اليوم الأول من رمضان"],[3,20,"عيد الفطر"],[5,27,"عيد الأضحى"],[6,16,"رأس السنة الهجرية"],[8,25,"المولد النبويّ"],[12,2,"اليوم الوطني"]],"AG":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,4,"Labour Day"],[5,24,"Pentecost","民俗/纪念"],[5,25,"Whit Monday"],[8,1,"J’Ouvert Morning"],[8,2,"Last Lap"],[8,3,"Carnival Monday"],[8,4,"Carnival Tuesday"],[9,10,"National Day of Prayer"],[11,2,"Independence Day"],[12,9,"V.C Bird Day"],[12,9,"National Heroes' Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"AI":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,2,"James Ronald Webster Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,24,"Pentecost","民俗/纪念"],[5,25,"Whit Monday"],[5,30,"Anguilla Day"],[6,1,"Anguilla Day"],[6,8,"Celebration of the Birthday of Her Majesty the Queen"],[6,15,"Sovereignty Day"],[8,3,"August Monday"],[8,6,"August Thursday"],[8,7,"Constitution Day"],[12,19,"National Heroes and Heroines Day"],[12,21,"National Heroes' Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day","St. Stephen's Day"]],"AL":[[1,1,"Viti i Ri"],[1,2,"Festa e Vitit të Ri"],[1,2,"Viti i Ri","New Year's Day"],[3,2,"Dita e Besëlidhjes së Lezhës","民俗/纪念"],[3,7,"Dita e Mësuesit","民俗/纪念"],[3,8,"Dita e Nënës","民俗/纪念"],[3,14,"Dita e Verës"],[3,16,"Dita e Verës (ditë zëvendësuese)"],[3,16,"Dita e Verës","Summer Day"],[3,20,"Fitër Bajrami"],[3,22,"Dita e Sulltan Nevruzit"],[3,23,"Dita e Sulltan Nevruzit (ditë zëvendësuese)"],[3,23,"Dita e Sulltan Nevruzit","Nowruz"],[4,1,"Dita e Gënjeshtrave","民俗/纪念"],[4,5,"Pashkët Katolike"],[4,6,"Pashkët Katolike"],[4,6,"E hëna e Pashkëve Katolike","Easter Monday"],[4,12,"Pashkët Ortodokse"],[4,13,"Pashkët Ortodokse"],[4,13,"E hëna e Pashkëve Ortodokse","Easter Monday"],[5,1,"Dita Ndërkombëtare e Punonjësve"],[5,27,"Kurban Bajrami"],[6,1,"Dita Ndërkombëtare e Fëmijëve","民俗/纪念"],[9,7,"Dita e Nënë Terezës","Mother Teresa Day"],[10,19,"Dita e Nënë Terezës"],[11,22,"Dita e Alfabetit","民俗/纪念"],[11,28,"Dita e Pavarësisë"],[11,29,"Dita e Çlirimit"],[11,30,"Dita e Pavarësisë (ditë zëvendësuese)"],[11,30,"Dita e Çlirimit (ditë zëvendësuese)"],[11,30,"Dita e Pavarësisë","Independence Day"],[11,30,"Dita e Çlirimit","Liberation Day"],[12,8,"Dita Kombëtare e Rinisë"],[12,24,"Nata e Krishtlindjes","银行假日"],[12,25,"Krishtlindja"],[12,25,"Krishtlindjet","Christmas Day"]],"AM":[[1,1,"Ամանոր"],[1,2,"Ամանոր","New Year's Day"],[1,3,"Նախածննդյան տոներ"],[1,5,"Սուրբ Ծնունդ","Christmas Day"],[1,6,"Սուրբ Ծնունդ"],[1,28,"Բանակի օր"],[2,12,"Սուրբ Վարդանանց տոն՝ բարի գործի եւ ազգային տուրքի օր","民俗/纪念"],[2,21,"Մայրենի լեզվի օր","民俗/纪念"],[3,8,"Կանանց տոն"],[4,5,"Ամանոր","Easter Sunday"],[4,7,"Մայրության, գեղեցկության եւ սիրո տոն","民俗/纪念"],[4,24,"Ցեղասպանության զոհերի հիշատակի օր"],[4,24,"Եղեռնի զոհերի հիշատակի օր","Armenian Genocide Remembrance Day"],[5,1,"Աշխատանքի օր"],[5,8,"Երկրապահի օր","民俗/纪念"],[5,9,"Հաղթանակի եւ Խաղաղության տոն"],[5,9,"Հաղթանակի և Խաղաղության տոն","Victory and Peace Day"],[5,28,"Հանրապետության օր"],[6,1,"Երեխաների իրավունքների պաշտպանության օր","民俗/纪念"],[7,5,"Սահմանադրության օր"],[9,1,"Գիտելիքի, գրի եւ դպրության օր","民俗/纪念"],[9,21,"Անկախության օր"],[10,10,"Թարգմանչաց տոն","民俗/纪念"],[12,7,"Երկրաշարժի զոհերի հիշատակի օր","民俗/纪念"],[12,31,"Նոր տարվա գիշեր"],[12,31,"Ամանոր","New Year's Eve"]],"AO":[[1,1,"Ano Novo"],[1,1,"Dia de Ano Novo","New Year's Day"],[1,2,"Dia de Ano Novo (Ponte)","New Year's Day (Ponte)"],[2,4,"Dia do Início da Luta Armada de Libertação Nacional"],[2,4,"Dia da Libertação","Liberation Day"],[2,16,"Carnaval","Carnival"],[2,17,"Carnaval"],[3,8,"Dia Internacional da Mulher"],[3,23,"Dia da Libertação da África Austral","Day of the Liberation of Southern Africa"],[4,3,"Sexta-Feira Santa"],[4,3,"Sexta Feira Santa","Good Friday"],[4,4,"Dia da Paz"],[4,5,"Páscoa","民俗/纪念"],[5,1,"Dia do trabalhador"],[5,3,"Dia das Mães","民俗/纪念"],[9,17,"Fundador da Nação e Dia dos Heróis Nacionais"],[9,17,"Dia do Fundador da Nação e do Herói Nacional","National Heroes' Day"],[9,18,"Dia do Fundador da Nação e do Herói Nacional (Ponte)","National Heroes' Day (Ponte)"],[11,2,"Dia de Finados"],[11,11,"Dia da Independência"],[12,25,"Natal"],[12,25,"Dia de Natal","Christmas Day"]],"AR":[[1,1,"Año Nuevo"],[2,16,"Carnaval"],[2,17,"Carnaval"],[3,23,"Día no laborable con fines turísticos","地区/宗教"],[3,24,"Día Nacional de la Memoria por la Verdad y la Justicia"],[4,2,"Día del Veterano y de los Caídos en la Guerra de Malvinas"],[4,2,"Jueves Santo","银行假日"],[4,3,"Viernes Santo"],[5,1,"Día del Trabajador"],[5,25,"Día de la Revolución de Mayo"],[6,15,"Paso a la Inmortalidad del General Don Martín Miguel de Güemes"],[6,15,"Paso a la Inmortalidad del General Martín Miguel de Güemes","Anniversary of the Passing of General Martín Miguel de Güemes"],[6,20,"Paso a la Inmortalidad del General D. Manuel Belgrano"],[6,20,"Paso a la Inmortalidad del General Manuel Belgrano","General Manuel Belgrano Memorial Day"],[7,9,"Día de la Independencia"],[7,10,"Día no laborable con fines turísticos","地区/宗教"],[8,17,"Paso a la Inmortalidad del General José de San Martín"],[10,12,"Día del Respeto a la Diversidad Cultural"],[11,23,"Día de la Soberanía Nacional"],[12,7,"Día no laborable con fines turísticos","地区/宗教"],[12,8,"Inmaculada Concepción de María"],[12,8,"Día de la Inmaculada Concepción de María","Immaculate Conception Day"],[12,24,"Nochebuena","地区/宗教"],[12,25,"Navidad"],[12,31,"Fin del Año","地区/宗教"]],"AS":[[1,1,"New Year’s Day"],[1,19,"Martin Luther King Jr. Day"],[2,14,"Valentine’s Day","民俗/纪念"],[2,16,"Washington’s Birthday"],[4,5,"Easter Sunday","民俗/纪念"],[4,17,"American Samoa Flag Day"],[4,22,"Administrative Professionals Day","民俗/纪念"],[5,10,"Mother’s Day","民俗/纪念"],[5,25,"Memorial Day"],[6,19,"Juneteenth"],[6,21,"Father’s Day","民俗/纪念"],[7,3,"Independence Day (substitute day)"],[7,4,"Independence Day"],[7,16,"Manu’a Cession Day","地区/宗教"],[9,7,"Labour Day"],[10,11,"White Sunday","民俗/纪念"],[10,12,"Columbus Day"],[10,31,"Halloween","民俗/纪念"],[11,11,"Veterans Day"],[11,26,"Thanksgiving Day"],[11,27,"Day after Thanksgiving Day","民俗/纪念"],[12,24,"Christmas Eve","地区/宗教"],[12,25,"Christmas Day"],[12,31,"New Year’s Eve","民俗/纪念"]],"AT":[[1,1,"Neujahr"],[1,6,"Heilige Drei Könige"],[3,19,"Josefstag","Saint Joseph's Day"],[4,4,"Karsamstag","民俗/纪念"],[4,5,"Ostersonntag","民俗/纪念"],[4,6,"Ostermontag"],[5,1,"Staatsfeiertag"],[5,4,"Florianitag","Saint Florian's Day"],[5,10,"Muttertag","民俗/纪念"],[5,14,"Christi Himmelfahrt"],[5,24,"Pfingstsonntag","民俗/纪念"],[5,25,"Pfingstmontag"],[6,4,"Fronleichnam"],[8,15,"Mariä Himmelfahrt"],[8,15,"Maria Himmelfahrt","Assumption Day"],[9,24,"Rupertitag","Saint Rupert's Day"],[10,26,"Nationalfeiertag"],[11,1,"Allerheiligen"],[11,11,"Martinstag","Saint Martin's Day"],[11,15,"Leopolditag","Saint Leopold's Day"],[12,8,"Mariä Empfängnis"],[12,24,"Heiliger Abend","银行假日"],[12,25,"Christtag"],[12,25,"Weihnachten","Christmas Day"],[12,26,"Stefanitag"],[12,31,"Silvester","银行假日"]],"AU":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,26,"Australia Day"],[3,2,"Labour Day"],[3,9,"Canberra Day"],[3,9,"Adelaide Cup Day"],[3,9,"Eight Hours Day"],[3,9,"Labour Day"],[4,3,"Good Friday"],[4,4,"Easter Saturday"],[4,4,"Easter Eve","Holy Saturday"],[4,5,"Easter Sunday"],[4,6,"Easter Monday"],[4,25,"Anzac Day"],[4,27,"Anzac Day"],[5,4,"May Day"],[5,4,"Labour Day"],[5,10,"Mother’s Day","民俗/纪念"],[6,1,"Reconciliation Day"],[6,1,"Western Australia Day"],[6,8,"King's Birthday"],[8,3,"Picnic Day"],[9,6,"Father’s Day","民俗/纪念"],[9,25,"Friday before AFL Grand Final"],[9,28,"King's Birthday"],[10,5,"Labour Day"],[10,5,"King's Birthday"],[11,3,"Melbourne Cup"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"],[12,28,"Boxing Day","St. Stephen's Day"]],"AW":[[1,1,"Aña Nobo"],[1,1,"Nieuwjaarsdag","New Year's Day"],[1,25,"Dia di Betico"],[1,25,"Dag van Betico Croes","Betico Croes Day"],[2,16,"Dialuna di Carnaval"],[2,16,"Carnaval Maandag","Carnival Monday"],[3,18,"Dia di Himno y Bandera"],[3,18,"Dag van het Volkslied en de Vlag","National Anthem and Flag Day"],[4,3,"Diabierna Santo"],[4,3,"Goede Vrijdag","Good Friday"],[4,5,"Dia Pasco di Resureccion","民俗/纪念"],[4,5,"Eerste Paasdag","Easter Sunday"],[4,6,"Di dos Dia Pasco di Resureccion"],[4,6,"Tweede Paasedag","Easter Monday"],[4,27,"Aña di Rey"],[4,27,"Koningsdag","King's Day"],[5,1,"Dia di Obrero"],[5,1,"Dag van de Arbeid","Labour Day"],[5,14,"Dia di Asuncion"],[5,14,"Hemelvaartsdag","Ascension Day"],[6,24,"Dera Gai","民俗/纪念"],[12,5,"Sinterklaasavond","民俗/纪念"],[12,25,"Dia Pasco di Nascimento"],[12,25,"Eerste Kerstdag","Christmas Day"],[12,26,"Di dos Dia Pasco di Nascimento"],[12,26,"Tweede Kerstdag","St. Stephen's Day"]],"AX":[[1,1,"nyårsdagen"],[1,6,"trettondedag jul"],[1,6,"Trettondagen","Epiphany"],[3,30,"Ålands demilitariseringsdag","民俗/纪念"],[4,3,"långfredagen"],[4,3,"Långfredag","Good Friday"],[4,5,"påskdagen","民俗/纪念"],[4,6,"annandag påsk"],[4,26,"Ålands flaggas dag","民俗/纪念"],[5,1,"första maj"],[5,14,"Kristi himmelsfärdsdag"],[5,14,"Kristi himmelsfärdsdagn","Ascension Day"],[5,24,"pingstdagen","民俗/纪念"],[6,9,"Ålands självstyrelsedag","民俗/纪念"],[6,9,"Självstyrelsedagen","Autonomy Day"],[6,19,"midsommarafton","银行假日"],[6,20,"midsommardagen"],[10,31,"Alla helgons dag","All Saints Day"],[12,6,"självständighetsdagen"],[12,24,"julafton","银行假日"],[12,25,"juldagen"],[12,26,"annandag jul"],[12,31,"nyårsafton","银行假日"]],"AZ":[[1,1,"Yeni il"],[1,2,"Yeni il"],[1,20,"Qara Yanvar","民俗/纪念"],[3,8,"Qadınlar günü"],[3,9,"Qadınlar günü (əvəz gün)"],[3,20,"Ramazan Bayramı"],[3,20,"Novruz"],[3,21,"Ramazan Bayramı"],[3,23,"Ramazan Bayramı (əvəz gün)"],[5,9,"Faşizm üzərində qələbə günü"],[5,11,"Faşizm üzərində qələbə günü (əvəz gün)"],[5,27,"Qurban Bayramı"],[5,28,"Qurban Bayramı"],[5,28,"Respublika günü"],[6,15,"Azərbaycan xalqının Milli Qurtuluş günü"],[6,26,"Azərbaycan Respublikasının Silahlı Qüvvələri günü"],[10,18,"Dövlət Müstəqilliyi günü"],[10,19,"Dövlət Müstəqilliyi günü (əvəz gün)"],[11,9,"Dövlət Bayrağı günü"],[11,12,"Konstitusiya günü"],[11,17,"Milli Dirçəliş günü"],[12,31,"Dünya azərbaycanlıların həmrəyliyi günü"]],"BA":[[1,1,"Novogodisnji dan"],[1,1,"Nova Godina","New Year's Day"],[1,2,"Drugi dan Nove Godine"],[1,2,"Nova Godina","New Year's Day"],[1,6,"Bogojavljenje ili Sveta tri kralja"],[1,6,"Božić (za pravoslavce)","Christmas Eve (Orthodox)"],[1,7,"Pravoslavni Božić"],[1,7,"Božić (za pravoslavce)","Christmas Day (Orthodox)"],[1,14,"Pravoslavni novogodišnji dan"],[3,1,"Dan nezavisnosti Bosne i Hercegovine","Independence day"],[3,20,"Ramazanski bajram"],[4,5,"Vaskrs"],[4,6,"Uskrsni ponedjeljak"],[4,10,"Veliki petak","Good Friday"],[4,12,"Pravoslavni Vaskrs"],[4,12,"Vaskrs (Uskrs)","Easter Sunday"],[4,13,"Vaskrsni (Uskrsni) ponedeljak","Easter Monday"],[5,1,"Radni dan"],[5,1,"Praznik rada","May Day / International Workers' Day"],[5,2,"Drugi dan Dana rada"],[5,2,"Praznik rada","May Day / International Workers' Day"],[5,9,"Dan pobjede nad fašizmom","Victory Day over fascism"],[5,27,"Kurbanski bajram"],[6,4,"Tijelovo"],[6,16,"Nova hidžretska godina"],[8,15,"Velika Gospa"],[8,25,"Mevlud"],[8,28,"Velika Gospa"],[11,1,"Dita e të gjithë Shenjtorëve"],[11,2,"Dušni dan"],[11,21,"Dan uspostavljanja Opšteg okvirnog sporazuma za mir u BiH","Day of the establishment of the General Framework Agreement for Peace in BiH"],[11,25,"Dan državnosti Bosne i Hercegovine","Statehood Day"],[12,24,"Božić (za rimokatolike)","Christmas Eve (Roman Catholic)"],[12,25,"Božić"],[12,25,"Božić (za rimokatolike)","Christmas Day (Roman Catholic)"],[12,26,"Sveti Stjepan"]],"BB":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,21,"Errol Barrow Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,28,"National Heroes Day"],[4,28,"National Heroes' Day"],[5,1,"May Day"],[5,1,"Labour Day"],[5,24,"Pentecost"],[5,25,"Whit Monday"],[8,1,"Emancipation Day"],[8,3,"Kadooment Day"],[11,30,"Independence Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"BD":[[2,21,"শহীদ দিবস"],[2,21,"শহিদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস","International Mother Language Day"],[3,17,"মুজিব জয়ন"],[3,20,"ঈদুল ফিতর"],[3,25,"Genocide Remembrance Day","民俗/纪念"],[3,26,"স্বাধীনতা দিবস"],[3,26,"স্বাধীনতা ও জাতীয় দিবস","Independence and National Day"],[4,14,"পহেলা বৈশাখ"],[4,14,"নববর্ষ","Bengali New Year"],[5,1,"মে দিবস"],[5,19,"বুদ্ধ পূর্ণিমা"],[5,27,"ঈদুল আযহা"],[6,25,"আশুরা"],[8,5,"জুলাই গণঅভ্যুত্থান দিবস","July Mass Uprising Day"],[8,15,"জাতীয় শোক দিবস"],[8,24,"জন্মাষ্টমী"],[8,25,"ঈদে মিলাদুন্নবী"],[10,8,"দুর্গা পূজা"],[11,21,"Armed Forces Day","民俗/纪念"],[12,14,"Martyred Intellectuals Day","民俗/纪念"],[12,16,"বিজয় দিবস"],[12,25,"বড়দিন"]],"BE":[[1,1,"Nouvel An"],[1,1,"Nieuwjaar","New Year's Day"],[1,6,"l’Épiphanie","民俗/纪念"],[2,14,"Saint-Valentin","民俗/纪念"],[4,3,"Goede Vrijdag","Good Friday"],[4,5,"Pâques","民俗/纪念"],[4,5,"Pasen","Easter Sunday"],[4,6,"Lundi de Pâques"],[4,6,"Paasmaandag","Easter Monday"],[5,1,"Fête du travail"],[5,1,"Dag van de arbeid","Labour Day"],[5,10,"Fête des Mères","民俗/纪念"],[5,14,"Ascension"],[5,14,"Onze Lieve Heer hemel","Ascension Day"],[5,15,"Day after Ascension Day"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,25,"Pinkstermaandag","Whit Monday"],[7,21,"Fête nationale"],[7,21,"Nationale feestdag","Belgian National Day"],[8,15,"Assomption"],[8,15,"Onze Lieve Vrouw hemelvaart","Assumption Day"],[11,1,"Toussaint"],[11,1,"Allerheiligen","All Saints' Day"],[11,2,"Fête des morts","民俗/纪念"],[11,11,"Armistice"],[11,11,"Wapenstilstand","Armistice Day"],[11,15,"Fête du Roi","民俗/纪念"],[12,6,"Saint-Nicolas","民俗/纪念"],[12,25,"Noël"],[12,25,"Kerstdag","Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"BF":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[1,3,"Soulèvement populaire"],[1,3,"Revolution Day"],[3,8,"Journée internationale des femmes"],[3,8,"International Women’s Day"],[3,20,"Fête de fin du Ramadan"],[4,5,"Pâques"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,15,"Day of Customs and Traditions"],[5,24,"Pentecôte"],[5,27,"Fête du mouton"],[8,5,"Jour de l’Indépendance"],[8,5,"Independence Day"],[8,15,"Assomption"],[8,15,"Assumption Day"],[8,25,"Mawlid"],[10,31,"Martyrs' Day"],[11,1,"Toussaint"],[11,1,"All Saints' Day"],[12,11,"Fête nationale"],[12,11,"Proclamation of Independence Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"BG":[[1,1,"Нова Година"],[1,2,"Ден на валутната смяна","Currency change day"],[3,1,"Баба Марта","民俗/纪念"],[3,3,"Ден на Освобождението на България от Османската Империя"],[3,3,"Ден на oсвобождението на България от Oсманско робство","Liberation Day"],[3,8,"Ден на жената","民俗/纪念"],[4,10,"Разпети петък"],[4,11,"Велика събота","Holy Saturday"],[4,12,"Великден"],[4,13,"Велики понеделник"],[5,1,"Ден на труда"],[5,1,"Ден на труда и на международната работническа солидарност","International Workers' Day"],[5,6,"Гергьовден"],[5,6,"Гергьовден, ден на храбростта и Българската армия","Saint George's Day"],[5,7,"Ден на радиото и телевизията","民俗/纪念"],[5,24,"Ден на азбуката, културата и просветата"],[5,25,"Ден на Българската просвета и култура и на славянската писменост","Saints Cyril and Methodius Day"],[9,6,"Ден на съединението"],[9,7,"Ден на съединението","Unification Day"],[9,22,"Ден на независимостта"],[9,22,"Ден на независимостта на България","Independence Day"],[11,1,"Ден на народните будители"],[12,24,"Бъдни вечер"],[12,25,"Коледа"],[12,25,"Рождество Христово","Christmas Day"],[12,26,"2-ри ден на Коледа","民俗/纪念"],[12,26,"Рождество Христово","Second day of Christmas"]],"BH":[[1,1,"عيد رأس السنة"],[1,1,"رأس السنة الميلادية","New Year's Day"],[2,22,"اليوم الرياضي","Sports Day"],[3,20,"عيد الفطر"],[5,1,"يوم العمال"],[5,26,"يوم عرفة"],[5,27,"عيد الأضحى"],[6,16,"رأس السنة الهجرية"],[6,25,"عاشوراء"],[8,25,"المولد النبويّ"],[12,16,"اليوم الوطني"],[12,17,"يوم الجلوس"],[12,17,"اليوم الوطني","National Day"]],"BI":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[2,5,"Jour de l'Unité"],[2,5,"Unity Day"],[3,20,"Fête de fin du Ramadan"],[4,6,"Jour de Ntaryamira"],[4,6,"Ntaryamira Day"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,27,"Fête du mouton"],[6,8,"National Patriotism Day"],[7,1,"Jour de l’Indépendance"],[7,1,"Independence Day"],[8,15,"Assomption"],[8,15,"Assumption Day"],[10,13,"Jour de Rwagasore"],[10,13,"Rwagasore Day"],[10,21,"Jour de Ndadaye"],[10,21,"Ndadaye Day"],[11,1,"Toussaint"],[11,1,"All Saints' Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"BJ":[[1,1,"Fête du Nouvel An"],[1,8,"Fête annuelle des religions traditionnelles"],[1,9,"Fête annuelle des religions traditionnelles"],[1,16,"Journée de Souvenir","民俗/纪念"],[2,28,"Journée de la Souveraineté du Peuple","民俗/纪念"],[3,8,"Journée de la Femme","民俗/纪念"],[3,20,"Jour du Ramadan"],[4,5,"Pâques","民俗/纪念"],[4,6,"Lundi de Pâques"],[5,1,"Fête du Travail"],[5,14,"Jour de l’Ascension"],[5,14,"Jour de l'Ascension","Ascension Day"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,27,"Jour de la Tabaski"],[8,1,"Fête Nationale"],[8,15,"Jour de l’Assomption"],[8,15,"Jour de l'Assomption","Assumption Day"],[8,25,"Journée Maouloud"],[11,1,"Jour de la Toussaint"],[12,25,"Jour de la Noël"]],"BL":[[1,1,"Nouvel An"],[1,1,"Jour de l'An","New Year's Day"],[2,16,"Lundi de Carnaval","民俗/纪念"],[2,18,"Mercredi des Cendres","民俗/纪念"],[3,15,"Mi-Carême","民俗/纪念"],[4,3,"Vendredi saint","银行假日"],[4,5,"Pâques","民俗/纪念"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,14,"Ascension"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[7,14,"Fête Nationale","National Day"],[8,15,"Assomption"],[8,24,"Fête de Saint Barthélemy","民俗/纪念"],[10,9,"Abolition de l’esclavage"],[10,9,"Abolition de l'Esclavage","Abolition Day"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[11,11,"Armistice","Armistice Day"],[12,25,"Noël"]],"BM":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[4,3,"Good Friday"],[5,22,"Bermuda Day"],[5,29,"Bermuda Day"],[6,15,"National Heroes Day"],[7,30,"Emancipation Day"],[7,31,"Somers’ Day"],[7,31,"Mary Prince Day"],[9,7,"Labour Day"],[11,11,"Remembrance Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)","银行假日"],[12,28,"Boxing Day","St. Stephen's Day"]],"BN":[[1,1,"Awal Tahun Masihi"],[1,16,"Israk dan Mikraj"],[2,17,"Tahun Baru Cina"],[2,18,"Awal Ramadan"],[2,23,"Hari Kebangsaan"],[3,6,"Hari Nuzul Al-Quran"],[3,20,"Hari Raya Aidil Fitri"],[3,31,"Hari Angkatan Bersenjata Diraja Brunei"],[5,27,"Hari Raya Haji"],[6,16,"Awal Muharram"],[7,15,"Hari Keputeraan KDYMM Sultan Brunei"],[8,25,"Hari Keputeraan Nabi Muhammad S.A.W."],[12,25,"Hari Krismas"]],"BO":[[1,1,"Año Nuevo"],[1,22,"Día de la Creación del Estado Plurinacional de Bolivia"],[2,2,"Fiesta de la Virgen de Candelaria","民俗/纪念"],[2,16,"Lunes de Carnaval"],[2,16,"Feriado por Carnaval","Carnival"],[2,17,"Martes de Carnaval"],[2,17,"Feriado por Carnaval","Carnival"],[3,19,"Día del Padre","民俗/纪念"],[3,23,"Día del Mar","民俗/纪念"],[4,2,"Jueves Santo","民俗/纪念"],[4,3,"Viernes Santo"],[4,12,"Día del Niño","民俗/纪念"],[5,1,"Día del Trabajador"],[5,1,"Dia del trabajo","Labour Day"],[5,27,"Día de la Madre","民俗/纪念"],[6,4,"Corpus Christi"],[6,6,"Día del Maestro","民俗/纪念"],[6,21,"Año Nuevo Andino Amazónico Chaqueño"],[6,21,"Año Nuevo Andino","Andean New Year"],[6,22,"Año Nuevo Andino Amazónico Chaqueño (substituto)"],[8,2,"Día de la Revolución Agraria","Agrarian Reform Day"],[8,6,"Día de la Independencia"],[8,6,"Dia de la Patria","Independence Day"],[8,17,"Día de la Bandera","民俗/纪念"],[9,21,"Día del Estudiante","民俗/纪念"],[10,11,"Día de la Mujer Boliviana","民俗/纪念"],[11,1,"Todos Santos","民俗/纪念"],[11,2,"Todos Santos"],[12,25,"Navidad"]],"BQ":[[1,1,"Nieuwjaar"],[1,1,"Nieuwjaarsdag","New Year's Day"],[4,3,"Goede Vrijdag"],[4,5,"Pasen","民俗/纪念"],[4,6,"Tweede paasdag"],[4,6,"Paasmaandag","Easter Monday"],[4,27,"Koningsdag"],[4,27,"King's Birthday"],[4,30,"Rincon Day"],[5,1,"Dag van de Arbeid"],[5,10,"Moederdag","民俗/纪念"],[5,14,"O.L.H. Hemelvaart"],[5,14,"Hemelvaartsdag","Ascension Day"],[5,24,"Pinksteren","Pentecost"],[6,21,"Vaderdag","民俗/纪念"],[7,1,"Emancipation Day"],[8,3,"Carnival Monday"],[9,6,"Vlagdag bonaire","Bonaire Flag Day"],[11,16,"Statia Day"],[12,4,"Saba Day"],[12,5,"Sinterklaasavond","民俗/纪念"],[12,15,"Koninkrijksdag"],[12,25,"Kerstmis"],[12,26,"Tweede kerstdag"],[12,26,"Second Day of Christmas","St. Stephen's Day"]],"BR":[[1,1,"Ano Novo"],[1,1,"Confraternização Universal","New Year's Day"],[2,14,"Carnaval","地区/宗教"],[2,16,"Carnaval","银行假日"],[2,17,"Carnaval","银行假日"],[2,18,"Carnaval","地区/宗教"],[4,3,"Sexta-Feira Santa"],[4,5,"Páscoa","民俗/纪念"],[4,5,"Domingo de Páscoa","Easter Sunday"],[4,21,"Dia de Tiradentes"],[5,1,"Dia do trabalhador"],[5,10,"Dia das Mães","民俗/纪念"],[6,4,"Corpo de Deus","银行假日"],[6,4,"Corpus Christi"],[6,12,"Dia dos Namorados","民俗/纪念"],[7,9,"Revolução Constitucionalista de 1932","Constitutionalist Revolution of 1932"],[8,9,"Dia dos Pais","民俗/纪念"],[9,7,"Dia da Independência"],[10,4,"Dia de Eleição"],[10,12,"Nossa Senhora Aparecida"],[10,25,"Dia de Eleição"],[11,2,"Dia de Finados"],[11,15,"Proclamação da República"],[11,20,"Dia da Consciência Negra"],[12,24,"Noite de Natal","地区/宗教"],[12,25,"Natal"],[12,31,"Véspera de Ano Novo","地区/宗教"]],"BS":[[1,1,"New Year’s Day"],[1,2,"New Year's Day"],[1,10,"Majority Rule Day"],[1,12,"Majority Rule Day (substitute day)"],[1,12,"Majority Rule Day"],[4,3,"Good Friday"],[4,3,"Perry Christie Day"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,10,"Mother’s Day","民俗/纪念"],[5,24,"Pentecost","民俗/纪念"],[5,25,"Whit Monday"],[6,5,"Randol Fawkes Labour Day"],[7,10,"Independence Day"],[8,3,"Emancipation Day"],[8,7,"Emancipation Day"],[10,12,"National Heroes’ Day"],[10,12,"National Heroes' Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"BW":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,2,"New Year’s Holiday"],[4,3,"Good Friday"],[4,4,"Easter Saturday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,10,"Mother’s Day","民俗/纪念"],[5,14,"Ascension Day"],[7,1,"Sir Seretse Khama Day"],[7,20,"President’s Day"],[7,20,"Presidents' Day"],[7,21,"President’s Day Holiday"],[9,30,"Botswana Day"],[9,30,"Independence Day"],[10,1,"Botswana Day holiday"],[12,25,"Christmas Day"],[12,26,"Family Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"BY":[[1,1,"Новы год"],[1,2,"Новы год","New Year's Day"],[1,7,"Каляды праваслаўныя"],[3,8,"Міжнародны жаночы дзень"],[3,8,"Мiжнародны жаночы дзень","International Women's Day"],[4,5,"Вялікдзень каталіцкі","民俗/纪念"],[4,12,"Вялікдзень праваслаўны","民俗/纪念"],[4,21,"Радуніца"],[4,21,"Радунiца","Commemoration Day"],[5,1,"Дзень працы"],[5,9,"Дзень Перамогі"],[5,9,"Дзень Перамогi","Victory Day"],[7,3,"Дзень Незалежнасці"],[7,3,"Дзень Незалежнасцi","Independence Day"],[11,7,"Дзень Кастрычніцкай рэвалюцыі"],[12,25,"Каляды каталіцкія"],[12,25,"Каляды каталiцкiя","Catholic Christmas Day"]],"BZ":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,15,"George Price Day"],[3,9,"National Heroes and Benefactor Day"],[3,9,"National Heroes and Benefactors Day"],[4,3,"Good Friday"],[4,4,"Easter Saturday"],[4,4,"Holy Saturday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[8,1,"Emancipation Day"],[9,10,"St. George’s Caye Day"],[9,10,"Saint George's Caye Day"],[9,21,"Independence Day"],[10,12,"Indigenous People’s Resistance Day"],[10,12,"Indigenous Peoples' Resistance Day"],[11,19,"Garifuna Settlement Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"CA":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,2,"Groundhog Day","民俗/纪念"],[2,14,"Valentine’s Day","民俗/纪念"],[2,16,"Louis Riel Day"],[2,16,"Islander Day"],[2,16,"Heritage Day"],[2,16,"Family Day"],[3,17,"St. Patrick’s Day","民俗/纪念"],[3,17,"Saint Patrick's Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,23,"Saint George's Day"],[5,10,"Mother’s Day","民俗/纪念"],[5,18,"National Patriots' Day"],[5,18,"Victoria Day"],[6,21,"Father’s Day","民俗/纪念"],[6,21,"National Aboriginal Day"],[6,24,"Discovery Day"],[6,24,"Fête nationale du Québec","National Holiday"],[7,1,"Canada Day"],[7,12,"Orangemen's Day"],[8,3,"Civic Holiday"],[8,3,"British Columbia Day"],[8,3,"Heritage Day"],[8,3,"New Brunswick Day"],[8,3,"Natal Day"],[8,3,"Saskatchewan Day"],[8,17,"Gold Cup Parade Day"],[8,17,"Discovery Day"],[9,7,"Labour Day"],[9,30,"National Day for Truth and Reconciliation","民俗/纪念"],[10,12,"Thanksgiving"],[10,31,"Halloween","民俗/纪念"],[11,11,"Armistice Day"],[11,11,"Remembrance Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"CC":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,26,"Australia Day"],[2,17,"Chinese New Year"],[2,18,"Chinese New Year (2nd Day)"],[3,20,"Hari Raya Puasa"],[3,20,"Labour Day"],[4,3,"Good Friday"],[4,6,"Self Determination Day"],[4,6,"Easter Monday"],[4,7,"Self Determination Day"],[4,25,"Anzac Day"],[4,27,"Anzac Day"],[5,27,"Hari Raya Haji"],[6,8,"King's Birthday"],[6,16,"Islamic New Year"],[8,25,"Hari Maulaud Nabi"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day","St. Stephen's Day"]],"CD":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[1,4,"Martyrs de l'Indépendance"],[1,4,"Martyrs Day"],[1,5,"Martyrs de l'Indépendance (jour substitut)"],[1,16,"Journée du Héro National Laurent Désiré Kabila"],[1,16,"Laurent-Désiré Kabila Assassination"],[1,17,"Journée du Héro National Patrice Emery Lumumba"],[1,17,"Patrice Lumumba Assassination"],[4,6,"Kimbangu's Day"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,17,"Journée de la Révolution et des Forces Armées"],[5,17,"Liberation Day"],[5,18,"Journée de la Révolution et des Forces Armées (jour substitut)"],[6,30,"Anniversaire de Indépendance"],[6,30,"Independence Day"],[8,1,"Fête des parents"],[8,1,"Parents' Day"],[8,2,"Congolese Genocide Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"CF":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[3,20,"Fête de fin du Ramadan"],[3,29,"Décès du Fondateur Barthélémy Boganda"],[3,29,"Barthelemy Boganda Day"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,25,"Lundi de Pentecôte"],[5,25,"Whit Monday"],[5,27,"Fête du mouton"],[6,30,"Journée de prière"],[6,30,"General Prayer Day"],[8,13,"Jour de l’Indépendance"],[8,13,"Independence Day"],[8,15,"Assomption"],[8,15,"Assumption Day"],[11,1,"Toussaint"],[11,1,"All Saints Day"],[12,1,"Jour de la République"],[12,1,"National Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"CG":[[1,1,"Nouvel An"],[1,1,"Jour de l'An","New Year's Day"],[4,5,"Dimanche de Pâques","Easter Sunday"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,14,"Ascension"],[5,24,"Pentecôte"],[5,25,"Lundi de Pentecôte"],[6,10,"Fête de la commémoration de la conférence nationale souveraine"],[6,10,"Fête de la Réconciliation","Reconciliation Day"],[8,15,"Assomption"],[8,15,"Fête Nationale","National Day"],[11,1,"Toussaint"],[11,28,"Journée nationale de la République"],[11,28,"Jour de la République","Republic Day"],[12,25,"Noël"]],"CH":[[1,1,"Neujahr"],[1,2,"Berchtoldstag","St. Berchtold's Day"],[1,6,"Heilige Drei Könige","Epiphany"],[3,1,"Jahrestag der Ausrufung der Republik","Republic Day"],[3,19,"Josefstag","Saint Joseph's Day"],[4,2,"Gründonnerstag","民俗/纪念"],[4,3,"Karfreitag"],[4,4,"Näfelser Fahrt","Näfels procession"],[4,5,"Ostersonntag"],[4,6,"Ostermontag"],[5,1,"Tag der Arbeit","Labour Day"],[5,10,"Muttertag","民俗/纪念"],[5,14,"Auffahrt"],[5,24,"Pfingstsonntag"],[5,25,"Pfingstmontag"],[6,4,"Fronleichnam","Corpus Christi"],[6,7,"Vätertag","民俗/纪念"],[6,29,"Peter und Paul","Saint Peter and Saint Paul"],[8,1,"Bundesfeiertag"],[8,1,"Bundesfeier","Swiss National Day"],[8,15,"Maria Himmelfahrt","Assumption of the Virgin Mary"],[9,10,"Jeûne genevois","Geneva Prayday"],[9,20,"Eidg. Dank-, Buss- und Bettag"],[9,20,"Eidgenössischer Dank-, Buss- und Bettag","Federal Day of Thanksgiving"],[9,21,"Bettagsmontag","Federal Fast Monday"],[11,1,"Allerheiligen","All Saints' Day"],[12,8,"Mariä Empfängnis","Immaculate Conception"],[12,25,"Weihnachtstag"],[12,25,"Weihnachten","Christmas Day"],[12,26,"Stephanstag"],[12,31,"Restauration de la République","Restoration Day"]],"CI":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[3,16,"Laylat al-Qadr"],[3,20,"Fête de fin du Ramadan"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,25,"Lundi de Pentecôte"],[5,25,"Whit Monday"],[5,27,"Fête du mouton"],[8,7,"Jour de l’Indépendance"],[8,7,"Independence Day"],[8,15,"Assomption"],[8,15,"Assumption Day"],[8,25,"Mawlid"],[11,1,"Toussaint"],[11,1,"All Saints Day"],[11,15,"National Peace Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"CK":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,2,"Day after New Year’s Day"],[1,2,"New Year's Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,25,"Anzac Day"],[6,1,"Queen’s Birthday"],[6,1,"King's Birthday"],[7,3,"Ra o te Ui Ariki (House of Ariki)"],[7,3,"Ra o te Ui Ariki"],[8,4,"Constitution Day"],[10,26,"National Gospel Day"],[10,26,"Gospel Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"]],"CL":[[1,1,"Año Nuevo"],[4,3,"Viernes Santo"],[4,4,"Sábado Santo","Holy Saturday"],[4,5,"Pascua"],[5,1,"Día del Trabajador"],[5,1,"Día Nacional del Trabajo","Labour Day"],[5,21,"Día de las Glorias Navales"],[6,7,"Asalto y Toma del Morro de Arica","Battle of Arica"],[6,21,"Día de los Pueblos Indígenas"],[6,21,"Día Nacional de los Pueblos Indígenas","National Day of Indigenous Peoples"],[6,29,"San Pedro y San Pablo"],[7,16,"Virgen del Carmen"],[7,16,"Día de la Virgen del Carmen","Our Lady of Mount Carmel"],[8,15,"Asunción"],[8,15,"Asunción de la Virgen","Assumption of Mary"],[8,20,"Nacimiento del Prócer de la Independencia","Birth of Bernardo O'Higgins"],[9,18,"Fiestas Patrias"],[9,18,"Independencia Nacional","National holiday"],[9,19,"Día de las Glorias del Ejército"],[10,12,"Encuentro de Dos Mundos"],[10,31,"Día Nacional de las Iglesias Evangélicas y Protestantes"],[11,1,"Todos los Santos"],[11,1,"Día de Todos los Santos","All Saints Day"],[12,8,"La inmaculada concepción"],[12,8,"Inmaculada Concepción","Immaculate Conception"],[12,25,"Navidad"],[12,25,"Navidad / Natividad del Señor","Christmas Day"],[12,31,"Fin del Año","银行假日"]],"CM":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[2,11,"Fête de la Jeunesse"],[2,11,"Youth Day"],[3,20,"Fête de fin du Ramadan"],[4,3,"Vendredi saint"],[4,3,"Good Friday"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,20,"Fête nationale ou de l'unité"],[5,20,"National Day"],[5,27,"Fête du mouton"],[8,15,"Assomption"],[8,15,"Assumption Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"CN":[[1,1,"元旦"],[1,5,"小寒","民俗/纪念"],[1,10,"中国人民警察节","民俗/纪念"],[1,20,"大寒","民俗/纪念"],[1,26,"腊八节","民俗/纪念"],[2,4,"立春","民俗/纪念"],[2,7,"二七纪念日","民俗/纪念"],[2,10,"小年","民俗/纪念"],[2,16,"除夕"],[2,17,"春节"],[2,18,"春节"],[2,18,"雨水","民俗/纪念"],[2,19,"春节"],[3,3,"元宵节","民俗/纪念"],[3,5,"惊蛰","民俗/纪念"],[3,8,"国际妇女节"],[3,12,"植树节","民俗/纪念"],[3,20,"龙抬头","民俗/纪念"],[3,20,"春分","民俗/纪念"],[4,5,"清明节"],[4,15,"全民国家安全教育日","民俗/纪念"],[4,19,"上巳节","民俗/纪念"],[4,20,"谷雨","民俗/纪念"],[4,24,"中国航天日","民俗/纪念"],[5,1,"劳动节"],[5,2,"劳动节"],[5,4,"青年节"],[5,5,"立夏","民俗/纪念"],[5,10,"中国品牌日","民俗/纪念"],[5,12,"护士节","民俗/纪念"],[5,12,"全国防灾减灾日","民俗/纪念"],[5,17,"全国助残日","民俗/纪念"],[5,19,"中国旅游日","民俗/纪念"],[5,21,"小满","民俗/纪念"],[5,30,"五卅纪念日","民俗/纪念"],[5,30,"全国科技工作者日","民俗/纪念"],[6,1,"儿童节"],[6,5,"芒种","民俗/纪念"],[6,13,"文化和自然遗产日","民俗/纪念"],[6,19,"端午节"],[6,21,"夏至","民俗/纪念"],[6,25,"全国土地日","民俗/纪念"],[7,1,"建党纪念日","民俗/纪念"],[7,7,"七七抗战纪念日","民俗/纪念"],[7,7,"小暑","民俗/纪念"],[7,11,"中国航海日","民俗/纪念"],[7,23,"大暑","民俗/纪念"],[8,1,"建军节"],[8,7,"立秋","民俗/纪念"],[8,8,"全民健身日","民俗/纪念"],[8,15,"全国生态日","民俗/纪念"],[8,19,"中国医师节","民俗/纪念"],[8,19,"七夕节","民俗/纪念"],[8,23,"处暑","民俗/纪念"],[8,27,"中元节","民俗/纪念"],[9,3,"中国人民抗日战争胜利纪念日","民俗/纪念"],[9,5,"中华慈善日","民俗/纪念"],[9,7,"白露","民俗/纪念"],[9,10,"教师节","民俗/纪念"],[9,18,"九一八纪念日","民俗/纪念"],[9,19,"全民国防教育日","民俗/纪念"],[9,23,"秋分","民俗/纪念"],[9,23,"中国农民丰收节","民俗/纪念"],[9,25,"中秋节"],[9,30,"烈士纪念日","民俗/纪念"],[10,1,"国庆节"],[10,2,"国庆节"],[10,3,"国庆节"],[10,8,"寒露","民俗/纪念"],[10,17,"国家扶贫日","民俗/纪念"],[10,18,"重阳节","民俗/纪念"],[10,23,"霜降","民俗/纪念"],[11,7,"立冬","民俗/纪念"],[11,8,"记者节","民俗/纪念"],[11,9,"寒衣节","民俗/纪念"],[11,22,"小雪","民俗/纪念"],[11,23,"下元节","民俗/纪念"],[12,2,"全国交通安全日","民俗/纪念"],[12,4,"国家宪法日","民俗/纪念"],[12,7,"大雪","民俗/纪念"],[12,13,"南京大屠杀死难者国家公祭日","民俗/纪念"],[12,22,"冬至","民俗/纪念"]],"CO":[[1,1,"Año Nuevo"],[1,12,"Día de los Reyes Magos"],[3,23,"San José"],[3,23,"Día de San José","Saint Joseph's Day"],[3,29,"Domingo de Ramos","民俗/纪念"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[4,5,"Pascua"],[5,1,"Día del Trabajador"],[5,1,"Primero de Mayo","Labour Day"],[5,18,"Ascensión del Señor"],[6,8,"Corpus Christi"],[6,15,"Sagrado Corazón de Jesús"],[6,15,"Sagrado Corazón","Sacred Heart"],[6,29,"San Pedro y San Pablo"],[7,13,"La virgen de Chiquinquirá"],[7,13,"Día de la Virgen de Chiquinquirá","Our Lady of Chiquinquirá Day"],[7,20,"Día de la Independencia"],[7,20,"Declaracion de la Independencia de Colombia","Declaration of Independence"],[8,7,"Batalla de Boyacá"],[8,17,"Asunción"],[8,17,"La Asunción","Assumption of Mary"],[10,12,"Día de la Raza"],[11,2,"Todos los Santos"],[11,2,"Dia de los Santos","All Saints’ Day"],[11,16,"Independencia de Cartagena"],[12,8,"La inmaculada concepción"],[12,25,"Navidad"]],"CR":[[1,1,"Año Nuevo"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[4,5,"Pascua","民俗/纪念"],[4,11,"Gesta Heroica de Juan Santamaría"],[4,11,"Día de Juan Santamaría","Juan Santamaría Day"],[5,1,"Día del Trabajador"],[5,1,"Día Internacional del Trabajo","Labour Day"],[7,25,"Anexión del Partido de Nicoya"],[7,25,"Anexión del Partido de Nicoya a Costa Rica","Annexation of the Party of Nicoya to Costa Rica"],[8,2,"Día de la Virgen de los Ángeles"],[8,2,"Fiesta de Nuestra Señora de los Ángeles","Feast of Our Lady of the Angels"],[8,15,"Día de la Madre"],[9,15,"Día de la Independencia"],[10,9,"Día de la Raza"],[12,1,"Día de la Abolición del Ejército","Army Abolition Day"],[12,25,"Navidad"]],"CU":[[1,1,"Triunfo de la Revolución"],[1,2,"Día de Victoria de las Fuerzas Armadas"],[4,3,"Viernes Santo"],[4,3,"Good Friday"],[5,1,"Día del Trabajador"],[5,1,"Día de los trabajadores","Labour Day"],[7,25,"Conmemoración del asalto a Moncada"],[7,26,"Día de la Rebeldía Nacional"],[7,27,"Conmemoración del asalto a Moncada"],[10,10,"Día de la Independencia"],[12,25,"Navidad"]],"CV":[[1,1,"Ano Novo"],[1,13,"Dia da Democracia"],[1,20,"Dia dos Heróis Nacionais"],[1,20,"Dia da Heróis Nacional","Heroes' Day"],[2,17,"Carnaval"],[2,18,"Quarta-feira de Cinzas"],[4,3,"Sexta-Feira Santa"],[4,5,"Páscoa","民俗/纪念"],[5,1,"Dia do trabalhador"],[6,1,"Dia das Crianças"],[6,1,"Dia Mundial da Criança","Youth Day"],[7,5,"Dia da Independência"],[7,5,"Dia da Independência Nacional","Independence Day"],[8,15,"Dia da Padroeira Nacional"],[8,15,"Dia da Assunção","Assumption Day"],[9,12,"Dia Nacional"],[11,1,"Todos os santos"],[11,1,"Dia de Todos os Santos","All Saints' Day"],[12,25,"Natal"]],"CW":[[1,1,"Nieuwjaar"],[1,1,"Nieuwjaarsdag","New Year's Day"],[2,16,"Carnavalsmaandag"],[2,16,"Carnaval Maandag","Carnival Monday"],[4,3,"Goede Vrijdag"],[4,5,"Pasen","民俗/纪念"],[4,6,"Tweede paasdag"],[4,6,"Pasenmaandag","Easter Monday"],[4,27,"Koningsdag"],[5,1,"Dag van de Arbeid"],[5,1,"Labour Day"],[5,10,"Moederdag","民俗/纪念"],[5,14,"Hemelvaartsdag"],[5,24,"Pinksteren","Pentecost"],[6,7,"Vaderdag","民俗/纪念"],[7,2,"Dag van het volkslied en de Vlag"],[7,2,"Curaçao Nationale Vlag en Volkslied Dag","Curaçao National Flag and Anthem Day"],[10,10,"Dag van het land Curaçao"],[10,10,"Dag van Curaçao","Curaçao Day"],[12,25,"Kerstmis"],[12,26,"Tweede kerstdag"],[12,31,"Oudejaarsavond"]],"CX":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,26,"Australia Day"],[2,17,"Chinese New Year"],[3,20,"End of Ramadan (Eid al-Fitr)"],[3,23,"Labour Day"],[4,3,"Good Friday"],[4,25,"Anzac Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[10,5,"Territory Day"],[10,6,"Territory Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"CY":[[1,1,"Πρωτοχρονιά"],[1,6,"Θεοφάνεια"],[2,23,"Καθαρά Δευτέρα"],[2,23,"Καθαρή Δευτέρα","Green Monday"],[3,25,"Ευαγγελισμός, Εθνική Εορτή"],[3,25,"Επέτειος Ελληνικής Ανεξαρτησίας","Greek Independence Day"],[4,1,"Κύπρος Εθνική Εορτή"],[4,1,"Κυπριακή Εθνική Επέτειος","Cyprus National Day"],[4,10,"Μεγάλη Παρασκευή"],[4,12,"Πάσχα"],[4,13,"Δευτέρα του Πάσχα"],[4,13,"Δευτέρα της Διακαινησίμου","Easter Monday"],[4,14,"Τρίτη της Διακαινησίμου","Easter Tuesday"],[5,1,"Εργατική Πρωτομαγιά"],[5,1,"Πρωτομαγιά","Labour Day"],[5,10,"Γιορτή της μητέρας","民俗/纪念"],[5,31,"Πεντηκοστή"],[5,31,"Αγίου Πνεύματος","Pentecost"],[6,1,"Αγίου Πνεύματος"],[6,1,"Δευτέρα Πεντηκοστής","Whit Monday"],[8,15,"Κοίμηση της Θεοτόκου"],[8,15,"Η Κοίμησις της Θεοτόκου","Assumption of the Virgin Mary"],[10,1,"Ημέρα της Ανεξαρτησίας Κύπρος"],[10,1,"Επέτειος Κυπριακής Ανεξαρτησίας","Cyprus Independence Day"],[10,28,"Επέτειος του Όχι"],[10,28,"Το Όχι","Ohi Day"],[12,24,"Παραμονή Χριστουγέννων","Christmas Eve"],[12,25,"Χριστούγεννα"],[12,26,"Δεύτερη μέρα των Χριστουγέννων"]],"CZ":[[1,1,"Nový rok a Den obnovy samostatného českého státu"],[1,1,"Den obnovy samostatného českého státu; Nový rok","New Year's Day"],[4,1,"Škaredá středa","民俗/纪念"],[4,2,"Zelený čtvrtek","民俗/纪念"],[4,3,"Velký pátek"],[4,4,"Bílá sobota","民俗/纪念"],[4,5,"Velikonoční neděle","民俗/纪念"],[4,6,"Velikonoční pondělí"],[5,1,"Svátek práce"],[5,8,"Den vítězství"],[5,10,"Den matek","民俗/纪念"],[7,5,"Den slovanských věrozvěstů Cyrila a Metoděje"],[7,6,"Den upálení mistra Jana Husa"],[9,28,"Den české státnosti"],[10,28,"Den vzniku samostatného československého státu"],[11,17,"Den boje za svobodu a demokracii"],[11,17,"Den boje za svobodu a demokracii a Mezinárodní den studentstva","Struggle for Freedom and Democracy Day"],[12,24,"Štědrý den"],[12,25,"1. svátek vánoční"],[12,26,"2. svátek vánoční"]],"DE":[[1,1,"Neujahr"],[1,6,"Heilige Drei Könige","Epiphany"],[2,12,"Weiberfastnacht","民俗/纪念"],[2,14,"Valentinstag","民俗/纪念"],[2,16,"Rosenmontag","民俗/纪念"],[2,17,"Faschingsdienstag","民俗/纪念"],[2,18,"Aschermittwoch","民俗/纪念"],[3,8,"Internationaler Frauentag","International Women's Day"],[4,2,"Gründonnerstag","民俗/纪念"],[4,3,"Karfreitag"],[4,5,"Ostersonntag","民俗/纪念"],[4,6,"Ostermontag"],[5,1,"Maifeiertag"],[5,1,"Tag der Arbeit","Labour Day"],[5,10,"Muttertag","民俗/纪念"],[5,14,"Christi Himmelfahrt"],[5,24,"Pfingstsonntag","民俗/纪念"],[5,25,"Pfingstmontag"],[6,4,"Fronleichnam","Corpus Christi"],[8,15,"Mariä Himmelfahrt","Assumption Day"],[9,20,"Weltkindertag","World Children's Day"],[10,3,"Tag der Deutschen Einheit"],[10,31,"Reformationstag","Reformation Day"],[11,1,"Allerheiligen","民俗/纪念"],[11,2,"Allerseelen","民俗/纪念"],[11,11,"Sankt Martin (Faschingsbeginn)","民俗/纪念"],[11,15,"Volkstrauertag","民俗/纪念"],[11,18,"Buß- und Bettag","民俗/纪念"],[11,22,"Totensonntag","民俗/纪念"],[11,29,"1. Advent","民俗/纪念"],[12,6,"2. Advent","民俗/纪念"],[12,13,"3. Advent","民俗/纪念"],[12,20,"4. Advent","民俗/纪念"],[12,24,"Heiliger Abend","银行假日"],[12,25,"1. Weihnachtstag"],[12,25,"Erster Weihnachtstag","Christmas Day"],[12,26,"2. Weihnachtstag"],[12,26,"Zweiter Weihnachtstag","St. Stephen's Day"],[12,31,"Silvester","银行假日"]],"DJ":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[1,16,"الإسراء والمعراج"],[3,20,"Fête de fin du Ramadan"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,26,"يوم عرفة"],[5,27,"Fête du mouton"],[6,16,"Nouvel an islamique"],[6,27,"Jour de l’Indépendance"],[6,27,"Independence Day"],[8,25,"Mawlid"],[12,25,"Noël"]],"DK":[[1,1,"Nytårsdag"],[2,16,"Fastelavn","民俗/纪念"],[4,2,"Skærtorsdag"],[4,3,"Langfredag"],[4,5,"Påskedag"],[4,6,"Anden påskedag"],[4,6,"2. Påskedag","Easter Monday"],[5,1,"1. maj","民俗/纪念"],[5,10,"Mors Dag","民俗/纪念"],[5,14,"Kristi Himmelfartsdag"],[5,15,"Banklukkedag","Bank closing day"],[5,24,"Pinsedag"],[5,25,"Anden Pinsedag"],[5,25,"2. Pinsedag","Whit Monday"],[6,5,"Grundlovsdag","民俗/纪念"],[12,24,"Juleaftensdag","民俗/纪念"],[12,25,"Juledag"],[12,25,"Juledag / 1. juledag","Christmas Day"],[12,26,"Anden Juledag"],[12,26,"2. juledag","St. Stephen's Day"],[12,31,"Nytårsaftensdag","New Year's Eve"]],"DM":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,16,"Carnival Monday"],[2,17,"Carnival Tuesday"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,4,"Labour Day"],[5,24,"Pentecost","民俗/纪念"],[5,25,"Whit Monday"],[8,3,"Emancipation Day"],[11,3,"Independence Day"],[11,4,"National Day of Community Service"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"DO":[[1,1,"Año Nuevo"],[1,1,"Día de Año Nuevo","New Year's Day"],[1,5,"Día de los Reyes Magos"],[1,5,"Día de Reyes","Day of Kings"],[1,21,"Nuestra Señora de la Altagracia"],[1,21,"Día de Nuestra Señora de la Altagracia","Our Lady of Altagracia"],[1,26,"Día de Duarte"],[1,26,"Día del Natalicio de Juan Pablo Duarte","Duarte's Birthday"],[2,27,"Día de la Independencia"],[2,27,"Día de la Independencia de la República Dominicana","Independence Day"],[4,3,"Viernes Santo"],[5,4,"Día del Trabajador"],[6,4,"Corpus Christi"],[8,16,"Día de la Restauración"],[8,16,"Día de la Restauración Dominicana","Restoration Day"],[9,24,"Nuestra Señora de las Mercedes"],[9,24,"Día de Nuestra Señora de las Mercedes","Our Lady of Mercy"],[11,9,"Día de la Constitución"],[12,25,"Navidad"]],"DZ":[[1,1,"عيد رأس السنة"],[1,1,"New Year's Day"],[1,12,"رأس السنة الأمازيغية"],[1,12,"Amazigh New Year"],[3,20,"عيد الفطر"],[5,1,"يوم العمال"],[5,1,"Labour Day"],[5,27,"عيد الأضحى"],[6,16,"رأس السنة الهجرية"],[6,25,"عاشوراء"],[7,5,"عيد الاستقلال"],[7,5,"Independence Day"],[8,25,"المولد النبويّ"],[11,1,"يوم الثورة"],[11,1,"Revolution Day"]],"EC":[[1,1,"Año Nuevo"],[2,16,"Carnaval"],[2,17,"Carnaval"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[4,5,"Pascua","民俗/纪念"],[5,1,"Día del Trabajador"],[5,1,"Día del Trabajo","International Workers' Day"],[5,25,"Batalla del Pichincha"],[5,25,"Batalla de Pichincha","The Battle of Pichincha"],[7,24,"El Natalicio de Simón Bolívar","民俗/纪念"],[8,10,"Día del Primer Grito de Independencia de Quito"],[8,10,"Primer Grito de Independencia","Declaration of Independence of Quito"],[10,9,"Independencia de Guayaquil"],[10,31,"Dia de La Bandera","民俗/纪念"],[11,2,"Día de los Difuntos"],[11,2,"Día de los Difuntos, Día de Muertos","All Souls' Day"],[11,2,"Independencia de Cuenca","Independence of Cuenca"],[11,3,"Independencia de Cuenca"],[12,25,"Navidad"],[12,25,"Día de Navidad","Christmas Day"],[12,31,"Fin del Año","民俗/纪念"]],"EE":[[1,1,"uusaasta"],[1,6,"kolmekuningapäev","民俗/纪念"],[2,2,"Tartu rahulepingu aastapäev","民俗/纪念"],[2,24,"iseseisvuspäev"],[3,14,"emakeelepäev","民俗/纪念"],[4,3,"suur reede"],[4,5,"lihavõtted"],[4,5,"ülestõusmispühade 1. püha","Easter Sunday"],[5,1,"kevadpüha"],[5,10,"emadepäev","民俗/纪念"],[5,24,"nelipühade 1. püha"],[6,4,"Eesti lipu päev","民俗/纪念"],[6,14,"leinapäev","民俗/纪念"],[6,23,"võidupüha"],[6,23,"võidupüha and jaanilaupäev","Victory Day"],[6,24,"jaanipäev"],[8,20,"taasiseseisvumispäev"],[8,23,"kommunismi ja natsismi ohvrite mälestuspäev","民俗/纪念"],[9,13,"vanavanemate päev","民俗/纪念"],[9,22,"vastupanuvõitluse päev","民俗/纪念"],[11,2,"hingedepäev","民俗/纪念"],[11,8,"isadepäev","民俗/纪念"],[11,16,"taassünni päev","民俗/纪念"],[12,24,"jõululaupäev"],[12,25,"esimene jõulupüha"],[12,26,"teine jõulupüha"]],"EG":[[1,7,"عيد الميلاد المجيد"],[1,25,"عيد الشرطة"],[1,25,"عيد ثورة 25 يناير"],[1,29,"عيد الثورة 25 يناير","Revolution Day 2011 / National Police Day"],[3,20,"عيد الفطر"],[4,13,"شم النسيم"],[4,13,"Sham El-Nessim","Easter Monday"],[4,25,"عيد تحرير سيناء"],[5,1,"يوم العمال"],[5,7,"عيد العمال","Labour Day"],[5,27,"عيد الأضحى"],[5,27,"Eid Al-Adha"],[5,28,"Eid Al-Adha"],[5,29,"Eid Al-Adha"],[5,30,"Eid Al-Adha"],[5,31,"Eid Al-Adha"],[6,16,"رأس السنة الهجرية"],[6,18,"Islamic New Year"],[6,30,"عيد ثورة 30 يونيو"],[7,2,"ثورة 30 يونيو","June 30 Revolution"],[7,23,"يوم الثورة"],[7,23,"عيد ثورة 23 يوليو","Revolution Day"],[8,25,"المولد النبويّ"],[8,26,"Prophet Muhammad's Birthday"],[10,6,"عيد القوات المسلحة"]],"EH":[[2,27,"Independence Day"],[3,8,"First Martyr"],[3,20,"End of Ramadan (Eid al-Fitr)"],[5,10,"May 20 Revolution"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[6,9,"Day of the Martyrs"],[6,16,"Islamic New Year"],[6,17,"Day of National Unity"],[8,25,"Birthday of Muhammad (Mawlid)"]],"ER":[[1,1,"ሓዲሽ ዓመት"],[1,1,"Amet ሓዲሽ ዓመት","New Year's Day"],[1,7,"Orthodox Christmas"],[1,7,"Lidet ልደት","Orthodox Christmas"],[1,19,"ጥምቀት"],[1,19,"Timket ጥምቀት","Orthodox Epiphany"],[2,10,"ፈንቅል"],[3,8,"መዓልቲ ኣነስቲ"],[3,8,"Maelti Anesti መዓልቲ ኣነስቲ","Women's Day"],[3,20,"End of Ramadan (Eid al-Fitr)"],[4,3,"Arbi Siklet ዓርቢ ስቅለት","Good Friday"],[4,5,"Fasika ፋሲካ","Easter Sunday"],[4,10,"ዓርቢ ስቅለት"],[4,12,"ፋሲካ"],[5,1,"የላብ አደሮች ቀን"],[5,1,"May Day"],[5,24,"መዓልቲ ናጽነት"],[5,24,"Maelti Natsinet መዓልቲ ናጽነት","Independence Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[6,20,"መዓልቲ ስውኣት"],[6,20,"Maelti Siwuat መዓልቲ ስውኣት","Martyrs' Day"],[8,25,"Birthday of Muhammad (Mawlid)"],[9,1,"ባሕቲ መስከረም"],[9,1,"Bahti Meskerem ባሕቲ መስከረም","Revolution Day"],[9,11,"ግዕዝ አዲስ ዓመት"],[9,27,"Meskel"],[12,25,"ልደት"]],"ES":[[1,1,"Año Nuevo"],[1,6,"Día de los Reyes Magos"],[1,6,"Día de Reyes / Epifanía del Señor","Epiphany"],[2,28,"Día de Andalucía","Day of Andalucía"],[3,2,"Dia de les Illes Balears","Day of the Balearic Islands"],[3,19,"San José","民俗/纪念"],[4,2,"Jueves Santo","Maundy Thursday"],[4,3,"Viernes Santo"],[4,5,"Pascua","民俗/纪念"],[4,6,"Lunes de Pascua","Easter Monday"],[4,23,"Día de Castilla y León","Castile and León Day"],[4,23,"San Jorge (Día de Aragón)","Day of Aragón"],[5,1,"Día del Trabajador"],[5,1,"Fiesta del trabajo","Labour Day"],[5,2,"Fiesta de la Comunidad de Madrid","Day of Madrid"],[5,3,"Día de la Madre","民俗/纪念"],[5,17,"Día das Letras Galegas","Galician Literature Day"],[5,24,"Pentecostés","民俗/纪念"],[5,30,"Día de Canarias","Day of the Canary Islands"],[5,31,"Día de la Región Castilla-La Mancha","Day of Castilla-La Mancha"],[6,4,"Corpus Christi"],[6,9,"Día de La Rioja","Day of La Rioja"],[6,9,"Día de la Región de Murcia","Day of Murcia"],[6,24,"Sant Joan","St. John's Day"],[7,25,"Santiago Apóstol"],[7,28,"Día de las Instituciones de Cantabria","Day of the Cantabrian Institutions"],[8,15,"Asunción"],[9,8,"Día de Asturias","Day of Asturias"],[9,8,"Día de Extremadura","Day of Extremadura"],[9,11,"Diada Nacional de Catalunya","National Day of Catalonia"],[9,15,"Festividad de la Bien Aparecida","Feast of Our Lady of Bien Aparecida"],[10,9,"Dia de la Comunitat Valenciana","Day of the Valencian Community"],[10,12,"Fiesta Nacional de España"],[11,1,"Todos los Santos"],[11,1,"Día de todos los Santos","All Saints Day"],[11,2,"Día siguiente a Todos los Santos","All Saints Day"],[12,6,"Día de la Constitución Española"],[12,6,"Día de la Constitución","Constitution Day"],[12,7,"Lunes siguiente al Día de la Constitución Española","Constitution Day"],[12,8,"La inmaculada concepción"],[12,8,"Inmaculada Concepción","Immaculate Conception"],[12,25,"Navidad"],[12,26,"Feast of Saint Stephen","St. Stephen's Day"]],"ET":[[1,7,"ልደተ-ለእግዚእነ/ ገና"],[1,19,"ብርሐነ ጥምቀት"],[1,19,"ጥምቀት","Epiphany (Orthodox)"],[2,18,"ረመዳን"],[3,2,"የዓድዋ ድል በዓል"],[3,20,"ዒድ አል ፈጥር"],[3,28,"የቀይ ሽብር መታሰቢያ ቀን"],[4,10,"ስቅለት"],[4,12,"ፋሲካ"],[4,12,"ብርሃነ-ትንሣኤ/ፋሲካ","Easter Sunday"],[5,1,"ዓለም አቀፍ የሠራተኞች ቀን","International Workers' Day"],[5,5,"የአርበኞች ቀን","Ethiopian Patriots' Victory Day"],[5,27,"ዒድ አል አድሐ"],[5,28,"ደርግ የወደቀበት ቀን"],[8,25,"መውሊድ"],[9,11,"እንቁጣጣሽ"],[9,11,"እንቁጣጣሽ/የዘመን መለወጫ/አዲስ አመት","Enkutatash"],[9,27,"ብርሐነ-መስቀል"],[9,27,"መስቀል","Meskel (Orthodox)"]],"FI":[[1,1,"uudenvuodenpäivä"],[1,6,"loppiainen"],[4,3,"pitkäperjantai"],[4,5,"pääsiäispäivä"],[4,6,"toinen pääsiäispäivä"],[5,1,"vappu"],[5,10,"Äitienpäivä","民俗/纪念"],[5,14,"helatorstai"],[5,24,"helluntaipäivä"],[6,19,"juhannusaatto","银行假日"],[6,20,"juhannuspäivä"],[10,31,"pyhäinpäivä"],[11,8,"Isänpäivä","民俗/纪念"],[12,6,"itsenäisyyspäivä"],[12,24,"jouluaatto","银行假日"],[12,25,"joulupäivä"],[12,26,"tapaninpäivä"],[12,31,"Uudenvuodenaatto","银行假日"]],"FJ":[[1,1,"New Year’s Day"],[4,3,"Good Friday"],[4,4,"Easter Saturday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[8,25,"Birthday of Muhammad (Mawlid)"],[9,7,"Constitution Day"],[10,10,"Fiji Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"FK":[[1,1,"New Year's Day"],[4,3,"Good Friday"],[6,15,"Liberation Day"],[10,5,"Peat Cutting Day"],[11,16,"King's Birthday"],[12,8,"Battle Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"],[12,27,"Christmas Holiday"],[12,30,"Government Holiday"],[12,31,"Government Holiday"]],"FM":[[1,1,"New Year's Day"],[1,11,"Constitution Day"],[3,1,"Yap Day"],[3,2,"Yap Day"],[3,31,"Culture Day"],[4,3,"Good Friday"],[5,11,"Constitution Day"],[8,21,"Gospel Day"],[9,8,"Liberation Day"],[9,11,"Liberation Day"],[10,1,"Constitution Day"],[10,9,"Teachers' Appreciation Day"],[10,23,"United Nations Day"],[11,1,"Satowan Day"],[11,3,"Independence Day"],[11,8,"Constitution Day"],[11,11,"Veterans Day"],[11,23,"Presidents Day"],[11,26,"Thanksgiving"],[12,24,"Constitution Day"],[12,25,"Christmas Day"]],"FO":[[1,1,"Nýggjársdagur"],[4,2,"Skírhósdagur"],[4,3,"Langafríggjadagur"],[4,3,"Langifríggjadagur","Good Friday"],[4,5,"Páskadagur"],[4,6,"Annar páskadagur"],[4,6,"2. Páskadagur","Easter Monday"],[4,24,"Flaggdagur"],[4,25,"Flaggdagur","National Flag Day"],[5,1,"Dýri biðidagur"],[5,14,"Kristi Himmalsferðardagur"],[5,14,"Kristi himmalsferðar dagur","Ascension Day"],[5,24,"Hvítusunnudagur"],[5,24,"Hvítasunnudagur","Pentecost"],[5,25,"Annar hvítusunnudagur"],[5,25,"2. Hvítasunnudagur","Whit Monday"],[6,5,"Grundlógardagur"],[6,5,"Grundlógardagur Danmarkar","Constitution Day"],[7,28,"Sankt Olavsaften","民俗/纪念"],[7,28,"Ólavsøkuaftan","Saint Olav's Eve"],[7,29,"Ólavsøka","民俗/纪念"],[7,29,"Ólavsøkudagur","Saint Olav's Day"],[12,24,"Jólaaftan"],[12,24,"Jólaaftanskvøld","Christmas Eve"],[12,25,"Fyrsti jóladagur"],[12,25,"Jóladagur","Christmas Day"],[12,26,"Fyrsti gerandisdagur eftir jóladag"],[12,26,"2. Jóladagur","St. Stephen's Day"],[12,31,"Nýggjársaftan"]],"FR":[[1,1,"Nouvel An"],[1,1,"Jour de l'an","New Year's Day"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,8,"Victoire 1945","Victory in Europe Day"],[5,14,"Ascension"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[7,14,"Fête nationale","Bastille Day"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[12,25,"Noël"]],"GA":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[3,12,"Renovation Day"],[3,20,"Fête de fin du Ramadan"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[4,17,"Journée des droits de la femme"],[4,17,"Women's Day"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,6,"Martyrs' Day"],[5,25,"Lundi de Pentecôte"],[5,25,"Whit Monday"],[5,27,"Fête du mouton"],[8,15,"Assomption"],[8,15,"Assumption Day"],[8,16,"Jour de l’Indépendance"],[8,17,"Independence Day"],[11,1,"Toussaint"],[11,1,"All Saints' Day"],[12,25,"Noël"],[12,25,"Božić","Christmas Day"]],"GB":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,2,"2 January"],[3,15,"Mother’s Day","民俗/纪念"],[3,17,"Saint Patrick's Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,4,"Early May bank holiday"],[5,25,"Spring bank holiday"],[6,15,"World Cup Bank Holiday"],[6,21,"Father’s Day","民俗/纪念"],[7,13,"Battle of the Boyne"],[8,3,"Summer Bank Holiday"],[8,31,"Summer Bank Holiday"],[11,30,"Saint Andrew's Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"],[12,28,"Boxing Day","St. Stephen's Day"]],"GD":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,7,"Independence Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,24,"Carriacou Maroon and String Band Music Festival","民俗/纪念"],[5,1,"Labour Day"],[5,24,"Pentecost","民俗/纪念"],[5,25,"Whit Monday"],[6,4,"Corpus Christi"],[8,1,"Emancipation Day"],[8,3,"Emancipation Day"],[8,10,"Carnival Monday"],[8,11,"Carnival Tuesday"],[9,1,"Kirani Day","民俗/纪念"],[10,15,"Aunty Tek Spice Word Festival","民俗/纪念"],[10,19,"National Heroes' Day"],[10,25,"Thanksgiving Day"],[10,26,"Thanksgiving Day"],[12,4,"Camerhogne Folk Festival","民俗/纪念"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"GE":[[1,1,"ახალი წელი"],[1,2,"ბედობა"],[1,2,"ახალი წელი","New Year's Day"],[1,7,"შობა"],[1,7,"ქრისტეშობა","Christmas Day (Orthodox)"],[1,19,"ნათლისღება"],[3,3,"დედის დღე"],[3,8,"ქალთა საერთაშორისო დღე"],[4,9,"ეროვნული ერთიანობის დღე"],[4,10,"წითელი პარასკევი"],[4,10,"ძველი პარასკევი","Good Friday"],[4,11,"დიდი შაბათი"],[4,12,"აღდგომა"],[4,12,"აღდგომის კვირა","Easter Sunday"],[4,13,"აღდგომის ორშაბათი"],[5,9,"ფაშიზმზე გამარჯვების დღე"],[5,12,"წმინდა ანდრია პირველწოდებულის ხსენების დღე"],[5,12,"წმინდა მოციქულის ანდრია პირველწოდებულის საქართველოში შემოსვლის დღე","Saint Andrew the First-Called Day"],[5,17,"ოჯახის სიწმინდისა და მშობლების პატივისცემის დღე","Day of Family Sanctity and Respect for Parents"],[5,26,"დამოუკიდებლობის დღე"],[8,28,"მარიამობა"],[10,14,"სვეტიცხოვლობა"],[11,23,"გიორგობა"]],"GF":[[1,1,"Nouvel An"],[1,1,"Jour de l'An","New Year's Day"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,14,"Ascension"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,31,"Fête des Mères","民俗/纪念"],[6,10,"Abolition de l’esclavage"],[6,10,"Abolition de l'Esclavage","Emancipation Day"],[7,14,"Fête Nationale de la France"],[7,14,"Fête Nationale","National Day"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[11,11,"Armistice de 1918","Armistice Day"],[12,25,"Noël"]],"GG":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,15,"Mother’s Day","民俗/纪念"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,4,"Early May bank holiday"],[5,9,"Liberation Day"],[5,25,"Spring bank holiday"],[6,21,"Father’s Day","民俗/纪念"],[8,31,"Summer Bank Holiday"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"],[12,28,"St. Stephen's Day","Boxing Day"]],"GH":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,7,"Constitution Day"],[3,6,"Independence Day"],[3,20,"End of Ramadan (Eid al-Fitr)"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,1,"May Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[7,1,"Republic Day"],[8,4,"Founders Day"],[9,21,"Kwame Nkrumah Memorial Day"],[9,21,"Founders Day"],[12,4,"Farmers Day"],[12,4,"Farmers' Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"]],"GI":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,16,"Winter Midterm Bank Holiday"],[3,9,"Commonwealth Day"],[3,15,"Mother’s Day","民俗/纪念"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,28,"Workers Memorial Day"],[4,28,"Workers' Memorial Day"],[5,1,"May Day"],[5,25,"Spring bank holiday"],[6,15,"Queen’s Birthday"],[6,15,"King's Birthday"],[6,21,"Father’s Day","民俗/纪念"],[8,31,"Late Summer Bank Holiday"],[9,10,"Gibraltar National Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"],[12,28,"Boxing Day"]],"GL":[[1,1,"ukiortaaq"],[1,6,"Åbenbaring"],[1,6,"Kunngit pingasut ulluat","Epiphany"],[4,2,"sisamanngortoq illernartoq"],[4,3,"tallimanngornersuaq"],[4,3,"Tallimanngorneq tannaartoq","Good Friday"],[4,5,"poorskip-ullua"],[4,5,"Poorskip ullua","Easter Sunday"],[4,6,"poorskip-aappaa"],[5,1,"tussiarfissuaq"],[5,1,"Tussiarfik","General Prayer Day"],[5,14,"qilaliarfik"],[5,15,"Atuanngiffik","Bank closing day"],[5,24,"piinsip ullua"],[5,24,"Piinsi","Pentecost"],[5,25,"piinsip aappaa"],[5,25,"Piinsip-aappaa","Whit Monday"],[6,21,"ullortuneq"],[12,24,"juulliaraq"],[12,25,"juullerujussuaq"],[12,25,"Juullip ullua","Christmas Day"],[12,26,"juullip aappaa"],[12,26,"Juullip-aappaa","St. Stephen's Day"],[12,31,"Ukiutoqaq","New Year's Eve"]],"GM":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,18,"Independence Day"],[3,12,"Lailat al-Qadr"],[3,20,"Korité"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,25,"Africa Day"],[5,27,"Tabaski"],[6,25,"Day of Ashura"],[7,22,"Revolution Day"],[8,15,"Assumption"],[8,15,"Assumption Day"],[8,25,"Birthday of Muhammad (Mawlid)"],[12,25,"Christmas Day"]],"GN":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[3,16,"Laylat al-Qadr"],[3,20,"Fête de fin du Ramadan"],[4,3,"Fête Nationale de la deuxième République"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,25,"Anniversaire de l'Organisation de l'unité africaine (OUA)"],[5,25,"Africa Day"],[5,27,"Fête du mouton"],[8,15,"Assomption"],[8,15,"Assumption Day"],[8,25,"Mawlid"],[10,2,"Jour de l’Indépendance"],[10,2,"Independence Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"GP":[[1,1,"Nouvel An"],[1,1,"Jour de l'An","New Year's Day"],[4,3,"Vendredi saint"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,14,"Ascension"],[5,25,"Lundi de Pentecôte"],[5,27,"Abolition de l’esclavage"],[5,27,"Abolition de l'Esclavage","Abolition Day"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[7,14,"Fête Nationale","National Day"],[7,21,"Jour de Victor Schoelcher","地区/宗教"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[11,11,"Armistice","Armistice Day"],[12,25,"Noël"]],"GQ":[[1,1,"Año Nuevo"],[1,1,"New Year's Day"],[4,3,"Viernes Santo"],[4,3,"Good Friday"],[5,1,"Día del Trabajador"],[5,1,"Labour Day"],[6,4,"Corpus Christi"],[6,5,"Natalicio de Teodoro Obiang"],[6,5,"President's Day"],[8,3,"Día del Golpe de Libertad"],[8,3,"Freedom Day"],[8,15,"Día de la Constitución"],[8,15,"Constitution Day"],[10,12,"Día de la Independencia"],[10,12,"Independence Day"],[12,8,"La inmaculada concepción"],[12,8,"Immaculate Conception"],[12,25,"Navidad"],[12,25,"Christmas Day"]],"GR":[[1,1,"Πρωτοχρονιά"],[1,6,"Θεοφάνεια"],[2,23,"Καθαρά Δευτέρα"],[3,25,"Ευαγγελισμός, Εθνική Εορτή"],[3,25,"Ευαγγελισμός της Θεοτόκου","Annunciation"],[3,25,"Εικοστή Πέμπτη Μαρτίου","Independence Day"],[4,10,"Μεγάλη Παρασκευή"],[4,12,"Πάσχα"],[4,12,"Κυριακή του Πάσχα","Easter Sunday"],[4,13,"Δευτέρα του Πάσχα"],[5,1,"Εργατική Πρωτομαγιά"],[5,10,"Γιορτή της μητέρας","民俗/纪念"],[5,31,"Πεντηκοστή"],[6,1,"Αγίου Πνεύματος"],[6,1,"Δευτέρα Πεντηκοστής","Whit Monday"],[8,15,"Κοίμηση της Θεοτόκου"],[10,28,"Επέτειος του Όχι"],[10,28,"Το Όχι","Ochi Day"],[12,25,"Χριστούγεννα"],[12,26,"Δεύτερη μέρα των Χριστουγέννων"],[12,26,"Σύναξις Υπεραγίας Θεοτόκου Μαρίας","St. Stephen's Day"]],"GT":[[1,1,"Año Nuevo"],[1,1,"New Year's Day"],[2,11,"Día de la Monja Blanca","民俗/纪念"],[2,20,"Día de la Marimba","民俗/纪念"],[3,8,"Día de la Mujer","民俗/纪念"],[4,2,"Jueves Santo"],[4,2,"Maundy Thursday"],[4,3,"Viernes Santo"],[4,3,"Good Friday"],[4,4,"Sabado Santo"],[4,4,"Holy Saturday"],[4,5,"Pascua","民俗/纪念"],[4,5,"Easter Sunday"],[5,1,"Día del Trabajador"],[5,1,"International Workers' Day"],[5,10,"Día de la Madre","地区/宗教"],[5,30,"Día Nacional del Popol Vuh","民俗/纪念"],[6,17,"Día del Padre","地区/宗教"],[6,25,"Día del Maestro","民俗/纪念"],[6,29,"Día de las Fuerzas Armadas"],[6,30,"Army Day"],[7,1,"Día del Empleado Bancario","银行假日"],[9,15,"Día de la Independencia"],[9,15,"Independence Day"],[10,12,"Día de la Raza","银行假日"],[10,20,"Día de la Revolución"],[10,20,"Revolution Day"],[11,1,"Todos los Santos"],[11,1,"All Saints' Day"],[11,2,"Día de los Difuntos","民俗/纪念"],[12,24,"Nochebuena"],[12,24,"Christmas Eve"],[12,25,"Navidad"],[12,25,"Christmas Day"],[12,31,"Fin del Año"],[12,31,"New Year's Eve"]],"GU":[[1,1,"New Year’s Day"],[1,19,"Martin Luther King Jr. Day"],[2,14,"Valentine’s Day","民俗/纪念"],[3,2,"Guam History and Chamorro Heritage Day"],[4,3,"Good Friday","民俗/纪念"],[4,5,"Easter Sunday","民俗/纪念"],[4,15,"Tax Day","民俗/纪念"],[4,22,"Administrative Professionals Day","民俗/纪念"],[5,10,"Mother’s Day","民俗/纪念"],[5,25,"Memorial Day"],[6,19,"Juneteenth"],[6,21,"Father’s Day","民俗/纪念"],[7,3,"Independence Day (substitute day)"],[7,4,"Independence Day"],[7,21,"Liberation Day"],[9,7,"Labor Day"],[10,12,"Columbus Day"],[10,31,"Halloween","民俗/纪念"],[11,2,"All Souls’ Day"],[11,11,"Veterans Day"],[11,26,"Thanksgiving Day"],[11,27,"Day after Thanksgiving Day","民俗/纪念"],[12,8,"Our Lady of Camarin Day"],[12,24,"Christmas Eve","地区/宗教"],[12,25,"Christmas Day"],[12,31,"New Year’s Eve","民俗/纪念"]],"GW":[[1,1,"Ano Novo"],[1,1,"New Year's Day"],[1,20,"Dia dos heróis"],[1,20,"National Heroes' Day"],[3,8,"Dia Internacional da Mulher"],[3,8,"International Women's Day"],[3,20,"End of Ramadan (Eid al-Fitr)"],[4,3,"Good Friday"],[4,5,"Easter Sunday"],[5,1,"Dia do trabalhador"],[5,1,"International Workers' Day","Labour Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[8,3,"Pidjiguiti Day"],[9,24,"Dia da Independência"],[9,24,"Independence Day"],[11,2,"All Souls' Day"],[11,14,"Dia do Movimento de Reajustamento"],[12,24,"Christmas Eve"],[12,25,"Natal"],[12,25,"Christmas Day"],[12,31,"New Year's Eve","New Year's Evey"]],"GY":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,23,"Republic Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,5,"Arrival Day"],[5,26,"Independence Day"],[5,27,"Eid Ul Adha"],[7,6,"CARICOM Day"],[8,1,"Emancipation Day"],[8,25,"Youman Nabi"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"HK":[[1,1,"一月一日"],[1,1,"元旦新年","New Year's Day"],[2,17,"農曆年初一"],[2,18,"農曆年初二"],[2,19,"農曆年初三"],[4,3,"耶穌受難節"],[4,4,"耶穌受難節翌日"],[4,6,"清明節翌日"],[4,6,"清明節","Ching Ming Festival"],[4,7,"復活節星期一翌日"],[4,7,"復活節星期一","Easter Monday"],[5,1,"勞動節"],[5,25,"佛誕翌日"],[5,25,"佛誕","Buddha's Birthday"],[6,19,"端午節"],[7,1,"香港特別行政區成立紀念日"],[9,26,"中秋節翌日"],[10,1,"國慶日"],[10,1,"中華人民共和國國慶日","National Day"],[10,19,"重陽節翌日"],[10,19,"重陽節","Chung Yeung Festival"],[12,25,"聖誕節"],[12,26,"聖誕節後第一個周日"],[12,26,"聖誕節翌日","Boxing Day"]],"HN":[[1,1,"Año Nuevo"],[1,1,"New Year's Day"],[3,19,"Día del Padre","民俗/纪念"],[4,2,"Jueves Santo"],[4,2,"Holy Thursday","Maundy Thursday"],[4,3,"Viernes Santo"],[4,3,"Good Friday"],[4,4,"Holy Saturday"],[4,5,"Pascua","民俗/纪念"],[4,14,"Día de las Américas"],[4,14,"America's Day"],[5,1,"Día del Trabajador"],[5,1,"Labour Day"],[5,11,"Día de la Madre","民俗/纪念"],[6,11,"Día del Estudiante","民俗/纪念"],[9,10,"Día del Niño","民俗/纪念"],[9,15,"Día de la Independencia"],[9,15,"Independence Day"],[9,17,"Día del Maestro","民俗/纪念"],[10,3,"Día del Soldado"],[10,3,"Francisco Morazán's Day/Soldier's Day"],[10,12,"Día de la Raza"],[10,12,"Columbus Day"],[10,21,"Día de las Fuerzas Armadas"],[10,21,"Army Day"],[12,25,"Navidad"]],"HR":[[1,1,"Nova godina"],[1,6,"Bogojavljenje ili Sveta tri kralja"],[1,6,"Bogojavljenje, Sveta tri kralja","Epiphany"],[1,7,"Pravoslavni Božić","地区/宗教"],[2,17,"Pokladni utorak","民俗/纪念"],[3,8,"International Women’s Day","民俗/纪念"],[3,20,"Ramazanski bajram","地区/宗教"],[4,5,"Uskrs"],[4,5,"Uskrs i uskrsni ponedjeljak","Easter Sunday"],[4,6,"Uskršnji ponedjeljak"],[4,6,"Uskrs i uskrsni ponedjeljak","Easter Monday"],[4,12,"Pravoslavni Uskrs","地区/宗教"],[4,13,"Orthodox Easter Monday","地区/宗教"],[5,1,"Praznik rada"],[5,1,"Međunarodni praznik rada","International Workers' Day"],[5,10,"Majčin dan","民俗/纪念"],[5,27,"Kurban-bajram","地区/宗教"],[5,30,"Dan državnosti"],[6,4,"Tijelovo"],[6,22,"Dan antifašističke borbe"],[6,25,"Dan neovisnosti","民俗/纪念"],[8,5,"Dan pobjede i domovinske zahvalnosti i Dan hrvatskih branitelja"],[8,15,"Velika Gospa"],[9,12,"Jom Kipur","地区/宗教"],[9,21,"Jom Kipur","地区/宗教"],[11,1,"Svi sveti"],[11,1,"Dan svih svetih","All Saints' Day"],[11,18,"Dan sjećanja na žrtve Domovinskog rata i Dan sjećanja na žrtvu Vukovara i Škabrnje"],[11,18,"Dan sjećanja na žrtve Domovinskog rata","Remembrance Day"],[12,25,"Božić"],[12,26,"Sveti Stjepan"],[12,26,"Prvi dan po Božiću, Sveti Stjepan, Štefanje, Stipanje","St. Stephen's Day"]],"HT":[[1,1,"Jour de l’Indépendance"],[1,1,"Jour de l'an","New Year's Day"],[1,2,"Jour des Aieux"],[1,6,"Le Jour des Rois","民俗/纪念"],[2,16,"Lundi Gras"],[2,16,"Carnaval","Carnival"],[2,17,"Mardi Gras"],[2,17,"Carnaval","Carnival"],[2,18,"Mercredi des Cendres","民俗/纪念"],[4,2,"Jeudi saint","Maundy Thursday"],[4,3,"Vendredi saint"],[4,5,"Pâques"],[5,1,"Fête du travail"],[5,1,"Fête du Travail / Fête des Travailleurs","Labour and Agriculture Day"],[5,14,"Ascension"],[5,18,"Jour du Drapeau et de l'Université"],[6,4,"la Fête-Dieu"],[6,4,"Fête-Dieu","Corpus Christi"],[8,15,"Assomption"],[8,15,"L'Assomption de Marie","Assumption of Mary"],[10,17,"Anniversaire de la mort de Dessalines"],[11,1,"Toussaint"],[11,1,"La Toussaint","All Saints Day"],[11,2,"Fête des morts"],[11,2,"Jour des Morts","All Souls' Day"],[11,18,"Vertières"],[12,5,"Découverte d'Haïti","民俗/纪念"],[12,25,"Noël"]],"HU":[[1,1,"újév"],[1,2,"Pihenőnap","银行假日"],[2,1,"a köztársaság emléknapja","民俗/纪念"],[2,25,"a kommunista diktatúrák áldozatainak emléknapja","民俗/纪念"],[3,8,"nemzetközi nőnap","民俗/纪念"],[3,15,"1848-as forradalom"],[3,15,"Nemzeti ünnep","1848 Revolution Memorial Day"],[4,3,"nagypéntek"],[4,5,"húsvétvasárnap"],[4,6,"húsvéthétfő"],[4,16,"a holokauszt áldozatainak emléknapja","民俗/纪念"],[5,1,"a munka ünnepe"],[5,3,"anyák napja","民俗/纪念"],[5,21,"honvédelmi nap","民俗/纪念"],[5,24,"pünkösdvasárnap"],[5,25,"pünkösdhétfő"],[6,4,"a nemzeti összetartozás napja","民俗/纪念"],[6,19,"a független Magyarország napja","民俗/纪念"],[8,20,"Szent István ünnepe"],[8,20,"Az államalapítás ünnepe","State Foundation Day"],[8,21,"Pihenőnap","银行假日"],[10,6,"az aradi vértanúk emléknapja","民俗/纪念"],[10,23,"1956-os forradalom"],[10,23,"Nemzeti ünnep","1956 Revolution Memorial Day"],[11,1,"mindenszentek"],[12,6,"Mikulás","民俗/纪念"],[12,24,"szenteste"],[12,25,"karácsony"],[12,26,"karácsony másnapja"],[12,31,"Szilveszter","民俗/纪念"]],"IC":[[1,1,"Año Nuevo"],[1,6,"Día de los Reyes Magos"],[3,19,"San José","民俗/纪念"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[4,5,"Pascua","民俗/纪念"],[5,1,"Día del Trabajador"],[5,3,"Día de la Madre","民俗/纪念"],[5,24,"Pentecostés","民俗/纪念"],[5,30,"Día de Canarias"],[8,15,"Asunción"],[10,12,"Fiesta Nacional de España"],[11,1,"Todos los Santos"],[11,2,"Todos los Santos (día sustituto)"],[12,6,"Día de la Constitución Española"],[12,8,"La inmaculada concepción"],[12,25,"Navidad"]],"ID":[[1,1,"Hari tahun baru"],[1,1,"Tahun Baru Masehi","New Year's Day"],[1,16,"Isra Mikraj Nabi Muhammad"],[2,17,"Tahun Baru Imlek"],[3,19,"Hari Raya Nyepi"],[3,21,"Hari Raya Idul Fitri"],[3,22,"Hari Raya Idul Fitri"],[4,3,"Wafat Yesus Kristus"],[4,3,"Wafat Isa Almasih","Good Friday"],[4,5,"Kebangkitan Yesus Kristus"],[4,5,"Paskah","Easter Sunday"],[5,1,"Hari Buruh Internasional"],[5,14,"Kenaikan Yesus Kristus"],[5,14,"Kenaikan Isa Almasih","Ascension Day"],[5,27,"Hari Raya Idul Adha"],[5,31,"Hari Raya Waisak"],[6,1,"Hari Lahir Pancasila"],[6,16,"Tahun Baru Islam"],[8,17,"Hari Ulang Tahun Kemerdekaan Republik Indonesia"],[8,25,"Maulid Nabi Muhammad"],[12,25,"Hari Raya Natal"]],"IE":[[1,1,"New Year’s Day"],[1,1,"Lá Caille","New Year's Day"],[2,2,"St. Brigid’s Day"],[2,2,"Lá Fhéile Bríde","Saint Brigid's Day"],[3,15,"Mother’s Day","民俗/纪念"],[3,17,"St. Patrick’s Day"],[3,17,"Lá Fhéile Pádraig","Saint Patrick's Day"],[4,3,"Good Friday","银行假日"],[4,3,"Aoine an Chéasta","Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,6,"Luan Cásca","Easter Monday"],[5,4,"First Monday in May"],[5,4,"Lá Bealtaine","May Day"],[6,1,"First Monday in June"],[6,1,"Lá Saoire i mí an Mheithimh","June Holiday"],[6,21,"Father’s Day","民俗/纪念"],[8,3,"First Monday in August"],[8,3,"Lá Saoire i mí Lúnasa","August Holiday"],[10,26,"Last Monday in October"],[10,26,"Lá Saoire i mí Dheireadh Fómhair","October Holiday"],[12,25,"Christmas Day"],[12,25,"Lá Nollag","Christmas Day"],[12,26,"St. Stephen’s Day"],[12,26,"Lá Fhéile Stiofáin","St. Stephen's Day"],[12,28,"St. Stephen’s Day (substitute day)","银行假日"]],"IL":[[2,2,"ט\"ו בשבט","民俗/纪念"],[3,2,"תענית אסתר"],[3,3,"פורים"],[3,28,"יום העלייה","民俗/纪念"],[4,2,"פסח"],[4,3,"חול המועד פסח"],[4,8,"מימונה, שביעי של פסח"],[4,14,"יום הזיכרון לשואה ולגבורה","民俗/纪念"],[4,21,"יום הזיכרון לחללי מערכות ישראל ונפגעי פעולות האיבה","民俗/纪念"],[4,22,"יום העצמאות"],[4,27,"יום הרצל","民俗/纪念"],[5,5,"ל\"ג בעומר"],[5,9,"יום הניצחון על גרמניה הנאצית","民俗/纪念"],[5,15,"יום ירושלים","民俗/纪念"],[5,22,"שבועות"],[7,2,"שבעה עשר בתמוז","民俗/纪念"],[7,14,"יום ז'בוטינסקי","民俗/纪念"],[7,23,"תשעה באב","民俗/纪念"],[7,29,"ט\"ו באב","民俗/纪念"],[9,12,"ראש השנה"],[9,13,"ראש השנה יום 2"],[9,14,"צום גדליה","民俗/纪念"],[9,21,"יום כיפור"],[9,26,"סוכות"],[9,27,"חול המועד סוכות"],[10,3,"שמחת תורה/שמיני עצרת"],[10,22,"יום רבין","民俗/纪念"],[11,9,"סיגד","民俗/纪念"],[11,16,"יום בן-גוריון","民俗/纪念"],[12,5,"חנוכה"],[12,20,"צום עשרה בטבת","民俗/纪念"]],"IM":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,15,"Mother’s Day","民俗/纪念"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,4,"Early May bank holiday"],[5,25,"Spring bank holiday"],[6,12,"Tourist Trophy, Senior Race Day"],[6,12,"Senior Race Day"],[6,21,"Father’s Day","民俗/纪念"],[7,5,"Tynwald Day"],[7,6,"Tynwald Day"],[8,31,"Late Summer Bank Holiday"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"],[12,28,"St. Stephen's Day","Boxing Day"]],"IN":[[1,26,"Republic Day"],[4,3,"Good Friday"],[4,14,"Ambedkar Jayanti"],[8,15,"Independence Day"],[10,2,"Gandhi Jayanti"],[12,25,"Christmas Day"]],"IQ":[[1,1,"New Year's Day"],[1,6,"Army Day"],[3,21,"Nowruz"],[5,1,"Labour Day"],[10,3,"National Day"],[12,10,"Victory Day"],[12,25,"Christmas Day"]],"IR":[[1,2,"وﻻدت ﺣﻀﺮت اﻣﺎم ﻋﻠﯽ ﻋﻠﯿﻪ اﻟﺴﻼم"],[1,16,"ﻣﺒﻌﺚ ﺣﻀﺮت رﺳﻮل اﮐﺮم ﺻﻠﯽ اﷲ ﻋﻠﯿﻪ و آﻟﻪ"],[2,3,"وﻻدت ﺣﻀﺮت ﻗﺎﺋﻢ ﻋﺠﻞاﷲ ﺗﻌﺎﻟﯽ ﻓﺮﺟﻪ شریف"],[2,11,"انقلاب اسلامی پنجاه و هفت"],[3,10,"ﺷﻬﺎدت ﺣﻀﺮت ﻋﻠﯽ ﻋﻠﯿﻪاﻟﺴﻼم"],[3,20,"ﻋﯿﺪ ﺳﻌﯿﺪ ﻓﻄﺮ"],[3,20,"ملی شدن صنعت نفت"],[3,21,"ﺑﻪ ﻣﻨﺎﺳﺒﺖ ﻋﯿﺪ ﺳﻌﯿﺪ ﻓﻄﺮ"],[3,21,"نوروز"],[3,22,"نوروز"],[3,23,"نوروز"],[3,24,"نوروز"],[4,1,"روز جمهوری اسلامی"],[4,2,"سیزده بدر"],[4,13,"ﺷﻬﺎدت ﺣﻀﺮت اﻣﺎم ﺟﻌﻔﺮ ﺻﺎدق ﻋﻠﯿﻪاﻟﺴﻼم"],[5,27,"ﻋﯿﺪ ﺳﻌﯿﺪ ﻗﺮﺑﺎن"],[6,4,"ﻋﯿﺪ ﺳﻌﯿﺪ ﻏﺪﯾﺮ ﺧﻢ"],[6,4,"رﺣﻠﺖ اﻣﺎم ﺧﻤﯿﻨﯽ"],[6,5,"قیام ۱۵ خرداد"],[6,24,"ﺗﺎﺳﻮﻋﺎی ﺣﺴﯿﻨﯽ"],[6,25,"ﻋﺎﺷﻮرای ﺣﺴﯿﻨﯽ"],[8,3,"اربعین حسینی"],[8,11,"رﺣﻠﺖ ﺣﻀﺮت رﺳﻮل اﮐﺮم صلّی الله علیه وآله و سلّم"],[8,13,"ﺷﻬﺎدت ﺣﻀﺮت اﻣﺎم رﺿﺎ ﻋﻠﯿﻪاﻟﺴﻼم"],[8,21,"شهادت امام حسن عسكری علیه‌السلام"],[8,30,"ولادت حضرت رسول اکرم صلّی الله علیه وآله و سلّم"],[11,13,"ﺷﻬﺎدت ﺣﻀﺮت ﻓﺎﻃﻤﻪ زﻫﺮا ﺳﻼم اﷲ ﻋﻠﯿﻬﺎ"],[12,22,"وﻻدت ﺣﻀﺮت اﻣﺎم ﻋﻠﯽ ﻋﻠﯿﻪ اﻟﺴﻼم"]],"IS":[[1,1,"Nýársdagur"],[1,6,"Þrettándinn","民俗/纪念"],[1,23,"Bóndadagur","民俗/纪念"],[2,16,"Bolludagur","民俗/纪念"],[2,17,"Sprengidagur","民俗/纪念"],[2,18,"Konudagur","民俗/纪念"],[2,18,"Öskudagur","民俗/纪念"],[3,29,"Pálmasunnudagur","民俗/纪念"],[4,2,"Skírdagur"],[4,3,"Föstudagurinn langi"],[4,5,"Páskadagur"],[4,6,"Annar í páskum"],[4,23,"Sumardagurinn fyrsti"],[5,1,"Hátíðisdagur Verkamanna"],[5,1,"Verkalýðsdagurinn","May Day"],[5,10,"Mæðradagurinn","民俗/纪念"],[5,14,"Uppstigningardagur"],[5,24,"Hvítasunnudagur"],[5,25,"Annar í hvítasunnu"],[6,7,"Sjómannadagurinn","民俗/纪念"],[6,17,"Íslenski þjóðhátíðardagurinn"],[6,17,"Þjóðhátíðardagurinn","Icelandic National Day"],[8,3,"Frídagur verslunarmanna"],[10,24,"Fyrsti vetrardagur","民俗/纪念"],[11,16,"Dagur íslenskrar tungu","民俗/纪念"],[12,23,"Þorláksmessa","民俗/纪念"],[12,24,"Aðfangadagur"],[12,25,"Jóladagur"],[12,26,"Annar í jólum"],[12,31,"Gamlársdagur"]],"IT":[[1,1,"Capodanno"],[1,6,"Epifania"],[4,5,"Domenica di Pasqua"],[4,5,"Pasqua","Easter Sunday"],[4,6,"Lunedì dell’Angelo"],[4,6,"Lunedì dell'Angelo","Easter Monday"],[4,25,"Liberazione dal nazifascismo (1945)"],[4,25,"Festa della Liberazione","Liberation Day"],[5,1,"Festa del lavoro"],[5,10,"Festa della mamma","民俗/纪念"],[5,25,"Lunedì di Pentecoste","Whit Monday"],[6,2,"Festa della Repubblica"],[8,15,"Assunzione di Maria"],[8,15,"Ferragosto o Assunzione","Assumption Day"],[10,4,"Festa nazionale di San Francesco d'Assisi"],[10,4,"San Francesco d'Assisi","St. Francis of Assisi's Day"],[11,1,"Ognissanti"],[11,1,"Tutti i Santi","All Saints Day"],[12,8,"Immacolata Concezione"],[12,25,"Natale di Gesù"],[12,25,"Natale","Christmas Day"],[12,26,"Santo Stefano"]],"JE":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,15,"Mother’s Day","民俗/纪念"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,4,"Early May bank holiday"],[5,9,"Liberation Day"],[5,25,"Spring Bank Holiday"],[6,21,"Father’s Day","民俗/纪念"],[8,31,"Summer Bank Holiday"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,26,"St. Stephen's Day","Boxing Day"],[12,28,"Boxing Day (substitute day)"]],"JM":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,18,"Ash Wednesday"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,25,"Labour Day"],[8,1,"Emancipation Day"],[8,6,"Independence Day"],[10,19,"National Heroes Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"JP":[[1,1,"元日"],[1,2,"銀行休業日","银行假日"],[1,3,"銀行休業日","银行假日"],[1,12,"成人の日"],[2,11,"建国記念の日"],[2,23,"天皇誕生日"],[3,20,"春分の日"],[4,29,"昭和の日"],[5,3,"憲法記念日"],[5,4,"みどりの日"],[5,5,"こどもの日"],[5,6,"憲法記念日 (振替休日)"],[5,6,"憲法記念日","Constitution Memorial Day"],[7,20,"海の日"],[8,11,"山の日"],[9,21,"敬老の日"],[9,22,"国民の休日"],[9,23,"秋分の日"],[10,12,"スポーツの日"],[11,3,"文化の日"],[11,15,"七五三","民俗/纪念"],[11,23,"勤労感謝の日"],[12,25,"クリスマス","民俗/纪念"],[12,29,"年末休暇","地区/宗教"],[12,30,"年末休暇","地区/宗教"],[12,31,"大晦日","银行假日"]],"KE":[[1,1,"Mwaka mpya"],[1,1,"New Year's Day"],[3,20,"Idd-ul-Fitr"],[4,3,"Ijumaa Kuu"],[4,3,"Good Friday"],[4,5,"Pasaka"],[4,6,"Jumatatu ya Pasaka"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,27,"Idd-ul-Azha"],[6,1,"Siku ya Madaraka"],[6,1,"Madaraka Day"],[10,10,"Siku ya Mazingira"],[10,10,"Mazingira Day"],[10,20,"Siku ya Mashujaa"],[10,20,"Mashujaa Day"],[12,12,"Siku ya Jamhuri"],[12,12,"Jamhuri Day"],[12,25,"Krismasi"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"KH":[[1,1,"ទិវាបុណ្យចូលឆ្នាំសកល","New Year's Day"],[1,7,"ទិវាជ័យជម្នះលើរបបប្រល័យពូជសាសន៍","Victory over Genocide Day"],[3,8,"ទិវានារីអន្តរជាតិ","International Women's Day"],[4,14,"ពិធីបុណ្យចូលឆ្នាំថ្មី ប្រពៃណីជាតិ","Khmer New Year"],[4,15,"ពិធីបុណ្យចូលឆ្នាំថ្មី ប្រពៃណីជាតិ","Khmer New Year"],[4,16,"ពិធីបុណ្យចូលឆ្នាំថ្មី ប្រពៃណីជាតិ","Khmer New Year"],[5,1,"ទិវាពលកម្មអន្តរជាតិ","Labour Day"],[5,5,"ព្រះរាជពិធីច្រត់ព្រះនង្គ័ល","Royal Ploughing Ceremony"],[5,14,"ព្រះរាជពិធីបុណ្យចម្រើនព្រះជន្ម ព្រះករុណា នរោត្តម សីហមុនី","King Sihamoni's Birthday"],[6,18,"ព្រះរាជពិធីបុណ្យចម្រើនព្រះជន្ម សម្តេចព្រះមហាក្សត្រី នរោត្តម មុនិនាថ សីហនុ","Queen Mother's Birthday"],[9,24,"ទិវាប្រកាសរដ្ឋធម្មនុញ្ញ","Constitution Day"],[10,10,"ពិធីបុណ្យភ្ផុំបិណ្ឌ","Pchum Ben"],[10,11,"ពិធីបុណ្យភ្ផុំបិណ្ឌ","Pchum Ben"],[10,12,"ពិធីបុណ្យភ្ផុំបិណ្ឌ","Pchum Ben"],[10,15,"ព្រះរាជពិធីគោរពព្រះវិញ្ញាណក្ខន្ធព្រះករុណាព្រះបាទសម្ដេចព្រះ នរោត្ដម សីហនុ","Commemoration Day of the King's Father"],[10,29,"ព្រះរាជពិធីគ្រងព្រះបរមរាជសម្បត្តិរបស់ព្រះករុណាព្រះបាទសម្ដេចព្រះបរមនាថ នរោត្ដម សីហមុនី","Coronation Day of King Sihamoni"],[11,9,"ទិវាបុណ្យឯករាជ្យជាតិ","National Independence Day"],[11,23,"ពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប អកអំបុក និងសំពះព្រះខែ","Water Festival"],[11,24,"ពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប អកអំបុក និងសំពះព្រះខែ","Water Festival"],[11,25,"ពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប អកអំបុក និងសំពះព្រះខែ","Water Festival"],[12,29,"ទិវាសន្តិភាពនៅកម្ពុជា","Cambodia Peace Day"]],"KI":[[1,1,"New Year's Day"],[3,8,"International Women's Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,7,"Health Day"],[5,1,"Labour Day"],[6,20,"Police Day"],[7,10,"Gospel Day"],[7,11,"National Culture and Senior Citizens Day"],[7,12,"National Day"],[7,13,"Special Day"],[8,7,"National Youth Dayy","National Youth Day"],[10,5,"World Teachers' Day"],[12,10,"Human Rights and Peace Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"KM":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[1,16,"الإسراء والمعراج"],[3,18,"Journée de Cheikh Al Maarouf"],[3,18,"Cheikh Al Maarouf Day"],[3,20,"Fête de fin du Ramadan"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,27,"Fête du mouton"],[6,16,"Nouvel an islamique"],[7,6,"Jour de l’Indépendance"],[7,6,"National Day"],[8,25,"Mawlid"],[11,12,"Journée Maoré"],[11,12,"Maore Day"]],"KN":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,2,"Carnival Day"],[1,28,"Buckley's Uprising Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,4,"Labour Day"],[5,24,"Pentecost","民俗/纪念"],[5,25,"Whit Monday"],[8,3,"Emancipation Day"],[8,4,"Culturama Day"],[9,16,"National Heroes’ Day"],[9,16,"National Heroes' Day"],[9,19,"Independence Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"KR":[[1,1,"신정"],[1,1,"새해","New Year's Day"],[2,16,"설날"],[2,17,"설날","Lunar New Year"],[2,18,"설날","Lunar New Year"],[3,1,"3·1절"],[3,2,"3·1절 (대체공휴일)"],[3,2,"3·1절","Independence Movement Day"],[5,1,"노동절"],[5,5,"어린이날"],[5,24,"부처님오신날"],[5,25,"부처님오신날 (대체공휴일)"],[5,25,"부처님 오신 날","Buddha's Birthday"],[6,3,"지방 선거일","Local Election Day"],[6,6,"현충일"],[7,17,"제헌절"],[8,15,"광복절"],[8,17,"광복절 (대체공휴일)"],[8,17,"광복절","Liberation Day"],[9,24,"추석"],[9,25,"추석","Chuseok"],[9,26,"추석","Chuseok"],[10,3,"개천절"],[10,5,"개천절 (대체공휴일)"],[10,5,"개천절","National Foundation Day"],[10,9,"한글날"],[12,25,"기독탄신일"],[12,25,"크리스마스","Christmas Day"]],"KY":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,26,"National Heroes Day"],[2,18,"Ash Wednesday"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,4,"Emancipation Day"],[5,18,"Discovery Day"],[6,15,"Queen’s Birthday"],[6,15,"King's Birthday"],[7,6,"Constitution Day"],[11,9,"Remembrance Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day","St. Stephen's Day"]],"KZ":[[1,1,"Жаңа жыл"],[1,2,"Жаңа жыл"],[1,7,"Рождество Христово"],[3,8,"Халықаралық әйелдер күні"],[3,9,"Халықаралық әйелдер күні (substitute day)"],[3,15,"Конституция күні"],[3,16,"Конституция күні (substitute day)"],[3,21,"Наурыз мейрамы"],[3,22,"Наурыз мейрамы"],[3,23,"Наурыз мейрамы (substitute day)"],[3,23,"Наурыз мейрамы"],[3,24,"Наурыз мейрамы (substitute day)"],[5,1,"Қазақстан халқының бірлігі күні"],[5,1,"Қазақстан халқының","Kazakhstan People's Unity Day"],[5,7,"Отан Қорғаушы күні"],[5,9,"Жеңіс күні"],[5,11,"Жеңіс күні (substitute day)"],[5,27,"Құрбан айт"],[7,6,"Астана күні"],[8,30,"Конституция күні","Constitution Day"],[10,25,"Республика күні"],[10,26,"Республика күні (substitute day)"],[12,16,"Тәуелсіздік күні"]],"LC":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,2,"Second New Year’s Day"],[2,22,"Independence Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,1,"May Day"],[5,25,"Whit Monday"],[6,4,"Corpus Christi"],[7,10,"Carnival"],[8,1,"Emancipation Day"],[10,5,"Thanksgiving"],[12,13,"National Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"LI":[[1,1,"Neujahr"],[1,2,"Berchtoldstag","银行假日"],[1,6,"Heilige Drei Könige"],[2,2,"Lichtmess","民俗/纪念"],[2,2,"Mariä Lichtmess","Candlemas"],[2,17,"Faschingsdienstag","银行假日"],[2,17,"Fasnachtsdienstag","Shrove Tuesday"],[3,19,"Josefstag","民俗/纪念"],[4,3,"Karfreitag"],[4,5,"Ostersonntag","民俗/纪念"],[4,6,"Ostermontag"],[5,1,"Tag der Arbeit"],[5,10,"Muttertag","民俗/纪念"],[5,14,"Auffahrt"],[5,15,"Feiertagsbrücke"],[5,24,"Pfingstsonntag","民俗/纪念"],[5,25,"Pfingstmontag"],[6,4,"Fronleichnam"],[6,5,"Feiertagsbrücke"],[8,15,"Staatsfeiertag","民俗/纪念"],[9,8,"Mariä Geburt"],[9,8,"Maria Geburt","Nativity of Our Lady"],[11,1,"Allerheiligen","民俗/纪念"],[12,8,"Mariä Empfängnis"],[12,24,"Heiliger Abend","银行假日"],[12,25,"Weihnachten"],[12,26,"Stephanstag"],[12,31,"Silvester","银行假日"]],"LK":[[1,1,"නව වසර"],[1,3,"දුරුතු පුර පසළොස්වක පෝය දිනය"],[1,15,"දෙමළ තෛ පොංගල් දිනය"],[2,1,"නවම් පුර පසළොස්වක පෝය දිනය"],[2,4,"ජාතික දිනය"],[2,15,"මහා ශිවරාත්‍රී දිනය"],[3,2,"මැදින් පුර පසළොස්වක පෝය දිනය"],[3,21,"ඊදුල් ෆිතර් (රාමසාන් උත්සව දිනය)"],[4,1,"බක් පුර පසළොස්වක පෝය දිනය"],[4,3,"මහ සිකුරාදා"],[4,13,"සිංහල හා දෙමළ අලුත් අවුරුදු පූර්ව දිනය"],[4,14,"සිංහල හා දෙමළ අලුත් අවුරුද්ද"],[5,1,"කම්කරු දිනය සහ වෙසක් පුර පසළොස්වක පෝය දිනය"],[5,2,"වෙසක් පෝය දිනට පසු දිනය"],[5,28,"ඊදුල් අල්හා (හජ්ජි උත්සව දිනය)"],[5,30,"අධි පොසොන් පුර පසළොස්වක පෝය දිනය"],[6,29,"පොසොන් පුර පසළොස්වක පෝය දිනය"],[7,29,"ඇසළ පුර පසළොස්වක පෝය දිනය"],[8,26,"මිලාද්-උන්-නබි (නබි නායකතුමාගේ උපන් දිනය)"],[8,27,"නිකිණි පුර පසළොස්වක පෝය දිනය"],[9,26,"බිනර පුර පසළොස්වක පෝය දිනය"],[10,25,"වප් පුර පසළොස්වක පෝය දිනය"],[11,8,"දීපවාලි උත්සව දිනය"],[11,24,"ඉල් පුර පසළොස්වක පෝය දිනය"],[12,23,"උඳුවප් පුර පසළොස්වක පෝය දිනය"],[12,25,"නත්තල් දිනය"]],"LR":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,11,"Armed Forces Day"],[3,11,"Decoration Day"],[3,11,"National Decoration Day"],[3,15,"J. J. Robert’s Day"],[3,15,"Joseph Jenkins Roberts Birthday"],[4,10,"Fast and Prayer Day"],[5,14,"National Unification Day"],[7,26,"Independence Day"],[8,24,"Flag Day"],[8,24,"National Flag Day"],[11,5,"Thanksgiving"],[11,5,"Thanksgiving Day"],[11,29,"William Tubman’s Birthday"],[11,29,"William V. S. Tubman's Birthday"],[12,25,"Christmas Day"]],"LS":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,11,"Moshoeshoe Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[5,1,"Workers’ Day"],[5,1,"Workers' Day"],[5,14,"Ascension Day"],[5,25,"Africa Day/ Heroes’ Day"],[5,25,"Africa Day/ Heroes' Day"],[7,17,"King Letsie III’s Birthday"],[7,17,"King Letsie III's Birthday"],[10,4,"Independence Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,26,"St. Stephen's Day","Boxing Day"]],"LT":[[1,1,"Naujieji metai"],[2,16,"Lietuvos valstybės atkūrimo diena"],[3,11,"Lietuvos nepriklausomybės atkūrimo diena"],[4,5,"Velykos"],[4,6,"Velykų pirmadienis"],[4,6,"Antroji Velykų diena","Easter Monday"],[5,1,"Tarptautinė darbo diena"],[5,3,"Motinos diena","民俗/纪念"],[6,7,"Tėvo diena","民俗/纪念"],[6,24,"Joninės, Rasos"],[7,6,"Valstybės diena"],[8,15,"Žolinė"],[11,1,"Visų šventųjų diena"],[11,2,"Vėlinės"],[12,24,"Šv. Kūčios"],[12,25,"Šv. Kalėdos"],[12,26,"2. Kalėdų diena"],[12,26,"Šv. Kalėdos","St. Stephen's Day"]],"LU":[[1,1,"Nouvel An"],[1,1,"Neijoerschdag","New Year's Day"],[4,3,"Vendredi saint","民俗/纪念"],[4,3,"Karfreideg","Good Friday"],[4,5,"Pâques","民俗/纪念"],[4,6,"Lundi de Pâques"],[4,6,"Ouschterméindeg","Easter Monday"],[5,1,"1er mai"],[5,1,"Dag vun der Aarbecht","Labour Day"],[5,9,"Journée de l’Europe"],[5,9,"Europadag","Europe Day"],[5,14,"Ascension"],[5,14,"Christi Himmelfaart","Ascension Day"],[5,25,"Lundi de Pentecôte"],[5,25,"Péngschtméindeg","Whit Monday"],[6,23,"Fête nationale"],[6,23,"Groussherzogsgebuertsdag","Sovereign's birthday"],[8,15,"Assomption"],[8,15,"Léiffrawëschdag","Assumption Day"],[11,1,"Toussaint"],[11,1,"Allerhellgen","All Saints' Day"],[12,25,"Noël"],[12,25,"Chrëschtdag","Christmas Day"],[12,26,"Lendemain de Noël"],[12,26,"Stiefesdag","St. Stephen's Day"]],"LV":[[1,1,"Jaunais Gads"],[1,1,"Jaungada diena","New Year's Day"],[1,20,"1991. gada barikāžu aizstāvju atceres diena","Commemoration Day of Defenders of the Barricades in 1991"],[1,26,"Latvijas Republikas starptautiskās (de jure) atzīšanas diena","Day of the International (de jure) Recognition of the Republic of Latvia"],[2,27,"Starptautisko nevalstisko organizāciju diena","World Non-Governmental Organization Day"],[3,2,"Nacionālo partizānu bruņotās pretošanās atceres diena","National Partisan Armed Resistance Remembrance Day"],[3,8,"Starptautiskā sieviešu diena","International Women's Day"],[3,17,"Nacionālās pretošanās kustības piemiņas diena","National Resistance Movement Remembrance Day"],[3,25,"Komunistiskā genocīda upuru piemiņas diena","Commemoration Day of Victims of Communist Terror"],[4,3,"Lielā Piektdiena"],[4,5,"Lieldienas"],[4,5,"Pirmās Lieldienas","Easter Sunday"],[4,6,"Otrās Lieldienas"],[4,27,"Latgales kongresa diena","Latgale Congress Day"],[5,1,"Darba svētki"],[5,1,"Latvijas Republikas Satversmes sapulces sasaukšanas diena","Day of the Convocation of the Constitutional Assembly of the Republic of Latvia"],[5,4,"Latvijas Republikas Neatkarības atjaunošanas diena"],[5,8,"Nacisma sagrāves diena un Otrā pasaules kara upuru piemiņas diena","Day of the Defeat of Nazism and Commemoration Day of Victims of World War II"],[5,9,"Eiropas diena","Europe Day"],[5,10,"Mātes diena","民俗/纪念"],[5,15,"Starptautiskā ģimenes diena","International Day of the Family"],[5,17,"Ugunsdzēsēju un glābēju diena","Firefighter and Rescuer Day"],[5,24,"Vasarsvētki","Pentecost"],[6,1,"Starptautiskā bērnu aizsardzības diena","International Day for Protection of Children"],[6,14,"Komunistiskā genocīda upuru piemiņas diena","Commemoration Day of Victims of Communist Terror"],[6,17,"Latvijas Republikas okupācijas diena","Day of the Occupation of the Republic of Latvia"],[6,21,"Medicīnas darbinieku diena","Medical Worker Day"],[6,22,"Varoņu piemiņas diena (Cēsu kaujas atceres diena)","Heroes' Commemoration Day (Anniversary of the Battle of Cēsis)"],[6,23,"Līgo Diena"],[6,24,"Jāņi"],[6,24,"Jāņu diena","Jāņi Day"],[7,4,"Ebreju tautas genocīda upuru piemiņas diena","Commemoration Day of Genocide Against the Jews"],[7,11,"Jūras svētku diena","Day of the Sea Festival"],[8,11,"Latvijas brīvības cīnītāju piemiņas diena","Latvian Freedom Fighters' Remembrance Day"],[8,21,"Konstitucionālā likuma “Par Latvijas Republikas valstisko statusu” pieņemšanas diena","Day of the Passing of the Constitutional Law on the Status of the Republic of Latvia as a State"],[8,23,"Staļinisma un nacisma upuru atceres diena","Day of Remembrance for Victims of Stalinism and Nazism"],[9,1,"Zinību diena","Knowledge Day"],[9,13,"Tēva diena","Father's Day"],[9,22,"Baltu vienības diena","Baltic Unity Day"],[10,1,"Starptautiskā senioru diena","International Day of Older Persons"],[10,5,"Skolotāju diena","Teachers' Day"],[10,15,"Valsts valodas diena","Official Language Day"],[11,7,"Robežsargu diena","Border Guards Day"],[11,11,"Lāčplēša diena","Lāčplēsis Day"],[11,18,"Latvijas Republikas proklamēšanas diena"],[11,21,"2013. gada 21. novembra traģēdijas atceres diena","Remembrance Day of the Tragedy of 21 November 2013"],[12,5,"Policijas darbinieku diena","Police Day"],[12,6,"Pret latviešu tautu vērstā totalitārā komunistiskā režīma genocīda upuru piemiņas diena","Commemoration Day of Victims of Genocide Against the Latvian People By the Totalitarian Communist Regime"],[12,24,"Ziemassvētku vakars"],[12,25,"Ziemassvētki"],[12,25,"Pirmie Ziemassvētki","Christmas Day"],[12,26,"Otrie Ziemassvētki"],[12,31,"Vecgada vakars"],[12,31,"Vecgada diena","New Year's Eve"]],"LY":[[2,17,"يوم الثورة"],[2,17,"يوم ثورة 17 فبراير","Revolution Day"],[3,20,"عيد الفطر"],[5,1,"يوم العمال"],[5,1,"عيد العمال","Labour Day"],[5,26,"يوم عرفة"],[5,27,"عيد الأضحى"],[6,16,"رأس السنة الهجرية"],[8,25,"المولد النبويّ"],[9,16,"يوم الشهداء"],[9,16,"يوم الشهيد","Martyrs' Day"],[10,23,"يوم التحرير"],[12,24,"عيد الاستقلال"]],"MA":[[1,1,"رأس السنة الميلادية"],[1,1,"Ras l' âm","New Year's Day"],[1,11,"ذكرى تقديم وثيقة الاستقلال"],[1,11,"Takdim watikat al-istiqlal","Proclamation of Independence"],[1,14,"رأس السنة الأمازيغية"],[1,14,"Id Yennayer","Amazigh New Year"],[3,20,"عيد الفطر"],[5,1,"عيد الشغل"],[5,1,"Eid Ash-Shughl","Labour Day"],[5,27,"عيد الأضحى"],[6,17,"فاتح محرم"],[7,30,"عيد العرش"],[7,30,"Eid Al-Ârch","Enthronement"],[8,14,"ذكرى استرجاع إقليم وادي الذهب"],[8,14,"Oued Ed-Dahab Day","Zikra Oued Ed-Dahab"],[8,20,"ذكرى ثورة الملك والشعب"],[8,20,"Thawrat al malik wa shâab","Revolution of the King and the People"],[8,21,"عيد الشباب"],[8,21,"Eid Al Chabab","Youth Day"],[8,25,"عيد المولد النبوي"],[10,31,"عيد الوحدة"],[10,31,"Aid Al Wahda","Unity Day"],[11,6,"ذكرى المسيرة الخضراء"],[11,6,"Eid Al Massira Al Khadra","Green March"],[11,18,"عيد الاستقلال"],[11,18,"Eid Al Istiqulal","Independence Day"]],"MC":[[1,1,"Nouvel An"],[1,1,"Le jour de l’An","New Year's Day"],[1,27,"Sainte Dévote"],[1,27,"La Sainte Dévote","Saint Devota's Day"],[4,3,"Vendredi saint","民俗/纪念"],[4,5,"Pâques","民俗/纪念"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"1er mai"],[5,1,"Le 1er mai","May Day"],[5,14,"Ascension"],[5,14,"L’Ascension","Ascension Day"],[5,25,"Lundi de Pentecôte"],[5,25,"Le lundi de Pentecôte","Whit Monday"],[6,4,"la Fête-Dieu"],[6,4,"La Fête Dieu","Corpus Christi"],[8,15,"Assomption"],[8,15,"L'Assomption de Marie","Assumption Day"],[11,1,"Toussaint"],[11,2,"La Toussaint","All Saints Day"],[11,19,"La Fête du Prince"],[12,8,"Immaculée Conception"],[12,8,"L’Immaculée Conception","The Immaculate Conception"],[12,25,"Noël"]],"MD":[[1,1,"Anul nou"],[1,1,"New Year's Day"],[1,7,"Craciun pe Rit Vechi"],[1,7,"Craciun pe stil Vechi (Orthodox Christmas)","Christmas Day (Orthodox)"],[1,8,"Craciun pe stil Vechi (Orthodox Christmas)","Christmas Day (Orthodox)"],[2,23,"Day of Veterans of the Armed Forces and Law Enforcement Agencies"],[3,8,"Ziua Internationala a Femeii"],[3,8,"International Women's Day"],[4,12,"Paștele"],[4,12,"Orthodox Easter","Easter Sunday"],[4,13,"A doua zi de Paști"],[4,20,"Paştele Blăjinilor"],[5,1,"Ziua muncii"],[5,1,"Labour Day (Moldova)"],[5,9,"Ziua Victoriei"],[5,9,"Victory and Commemoration Day"],[5,22,"Bălţi Day"],[8,27,"Ziua Independentei"],[8,27,"Independence Day","Independence Day (Moldova)"],[8,31,"Limba noastră"],[8,31,"Memorial Day"],[8,31,"Limba Noastra","Limba Noastra (National Language Day)"],[9,3,"Day of the Moldovan National Army"],[10,3,"Ziua vinului","民俗/纪念"],[10,14,"Capital's Day"],[11,21,"South Capital's Day Cahul"],[12,25,"Craciun pe stil Nou"],[12,25,"Craciun pe stil Nou (Western Christmas)","Christmas Day"]],"ME":[[1,1,"Nova godina"],[1,2,"Nova godina"],[1,6,"Badnji dan"],[1,7,"Božić"],[1,8,"Sveti Stjepan"],[1,8,"Božić","Christmas Day (Orthodox)"],[1,14,"Pravoslavna Nova Godina","民俗/纪念"],[1,16,"Lejletul Mi'radž","民俗/纪念"],[2,3,"Lejletul berat","民俗/纪念"],[2,18,"Prvi dan posta","民俗/纪念"],[3,16,"Lejletul kadr","民俗/纪念"],[3,20,"Ramazanski bajram"],[4,2,"Pesač"],[4,3,"Veliki petak"],[4,5,"Uskrs"],[4,6,"Uskrs"],[4,10,"Veliki petak"],[4,10,"Vaskrs","Good Friday"],[4,12,"Uskrs"],[4,13,"Vaskrs","Easter Monday"],[5,1,"Praznik rada"],[5,2,"Praznik rada"],[5,21,"Dan neovisnosti"],[5,21,"Dan nezavisnosti","Independence Day"],[5,22,"Dan neovisnosti"],[5,22,"Dan nezavisnosti","Independence Day"],[5,27,"Kurban-bajram"],[6,16,"Nova hidžretska godina","民俗/纪念"],[7,13,"Dan državnosti"],[7,14,"Dan državnosti"],[8,15,"Velika Gospa","民俗/纪念"],[8,25,"Mevlud","民俗/纪念"],[9,12,"Roš Hašane","民俗/纪念"],[9,21,"Jom Kipur"],[11,1,"Svi sveti"],[12,24,"Badnji dan"],[12,25,"Božić"],[12,26,"Božić"]],"MF":[[1,1,"Nouvel An"],[1,1,"Jour de l'An","New Year's Day"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,14,"Ascension"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,27,"Abolition de l’esclavage"],[5,28,"Abolition de l'Esclavage","Abolition Day"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[7,14,"Fête Nationale","National Day"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[11,11,"Armistice","Armistice Day"],[12,25,"Noël"]],"MG":[[1,1,"Taom-baovao"],[1,1,"New Year's Day"],[3,8,"Andro iraisam-pirenena ho an'ny vehivavy"],[3,20,"Fête de fin du Ramadan"],[3,29,"Martioran'ny tolona tamin'ny 1947"],[3,29,"Martyrs' Day"],[4,5,"Pâques"],[4,6,"Alatsinain'ny Paska"],[4,6,"Easter Monday"],[5,1,"Fetin'ny asa"],[5,1,"Labour Day"],[5,14,"Andro niakarana"],[5,14,"Ascension Day"],[5,25,"Andron'i Afrika"],[5,25,"Alatsinain'ny Pentekosta"],[5,25,"Whit Monday"],[5,27,"Fête du mouton"],[6,26,"Fetim-pirenena"],[6,26,"Independence Day"],[8,15,"Asompsiona"],[8,15,"Assumption Day"],[11,1,"Fetin'ny olo-masina"],[11,1,"All Saints' Day"],[12,25,"Krismasy"],[12,25,"Christmas Day"]],"MH":[[1,1,"New Year's Day"],[3,1,"Remembrance Day"],[4,3,"Good Friday"],[5,1,"Constitution Day"],[7,3,"Fishermen's Day"],[9,4,"Labor Day","Labour Day"],[9,25,"Manit Day"],[11,17,"Presidents' Day"],[12,4,"Gospel Day"],[12,25,"Christmas Day"],[12,31,"New Year's Eve"]],"MK":[[1,1,"Нова Година"],[1,1,"Нова Година, Nova Godina","New Year's Day"],[1,6,"Бадник","地区/宗教"],[1,7,"Прв ден Божик"],[1,7,"Прв ден Божик, Prv den Božik","Christmas Day (Orthodox)"],[1,19,"Богојавление","地区/宗教"],[1,27,"Свети Сава","地区/宗教"],[3,20,"Рамазан Бајрам"],[4,6,"вториот ден на Велигден","地区/宗教"],[4,8,"Меѓународен ден на Ромите","地区/宗教"],[4,10,"Велики Петок","地区/宗教"],[4,10,"Велики Петок, Veliki Petok","Good Friday"],[4,12,"Прв ден Велигден"],[4,12,"Прв ден Велигден, Prv den Veligden","Easter Sunday"],[4,13,"Втор ден Велигден"],[4,13,"Втор ден Велигден, Vtor den Veligden","Easter Monday"],[5,1,"Ден на трудот"],[5,1,"Ден на трудот, Den na trudot","Labour Day"],[5,23,"Национален ден на Властите","地区/宗教"],[5,24,"Св. Кирил и Методиј"],[5,24,"Св. Кирил и Методиј, Ден на сèсловенските просветители","Saints Cyril and Methodius Day"],[5,25,"Св. Кирил и Методиј (заменет ден)"],[5,27,"Курбан Бајрам","地区/宗教"],[5,29,"петок пред Духовден","地区/宗教"],[5,31,"Духовден","地区/宗教"],[8,2,"Ден на Републиката"],[8,2,"Ден на Републиката, Den na Republikata","Day of the Republic"],[8,3,"Ден на Републиката (заменет ден)"],[8,28,"Успение на Пресвета Богородица","地区/宗教"],[9,8,"Ден на независноста"],[9,8,"Ден на независноста, Den na nezavisnosta","Independence Day"],[9,21,"Јом Кипур","地区/宗教"],[9,28,"Меѓународен ден на Бошњаците","地区/宗教"],[10,11,"Ден на востанието"],[10,11,"Ден на востанието, Den na vostanieto","Revolution Day"],[10,12,"Ден на востанието (заменет ден)"],[10,23,"Ден на македонската револуционерна борба"],[10,23,"Ден на македонската револуционерна борба,Den na makedonskata revolucionarna borba","Day of the Macedonian Revolutionary Struggle"],[11,1,"Празникот на сите светци","地区/宗教"],[11,22,"Ден на Албанската азбука","地区/宗教"],[12,8,"Св. Климент Охридски"],[12,8,"Св. Климент Охридски, Sv. Kliment Ohridski","Saint Clement of Ohrid Day"],[12,21,"Ден на настава на турски јазик","地区/宗教"],[12,25,"Католички Божиќ","地区/宗教"]],"ML":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[1,20,"Fête de l'armée"],[1,20,"Armed Forces Day"],[3,15,"Leylatoul Qadr (Roughly Date)"],[3,19,"Korité (Roughly Date)"],[3,20,"Fête de fin du Ramadan"],[3,25,"Martyrs' Day"],[3,26,"Journée des Martyrs"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"Fête du travail"],[5,1,"Workers' Day"],[5,25,"Jour de l'Afrique"],[5,25,"Africa Day"],[5,26,"Tabaski (Roughly Date)"],[5,27,"Fête du mouton"],[6,25,"Ashura (Roughly Date)"],[8,25,"Mawlid"],[8,25,"Mawloud (Roughly Date)"],[9,1,"Baptism of the Prophet (Roughly Date)"],[9,22,"Fête nationale de l'indépendance"],[9,22,"Independence Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"MN":[[1,1,"Шинэ жил (Shine jil)","New Year's Day"],[2,18,"Цагаан сар","Lunar New Year (Tsagaan Sar)"],[2,19,"Цагаан сар","Lunar New Year (Tsagaan Sar)"],[2,20,"Цагаан сар","Lunar New Year (Tsagaan Sar)"],[3,8,"Олон Улсын Эмэгтэйчүүдийн Баяр","International Women's Day"],[5,31,"Бурхан багшийн Их дүйчин өдөр","Buddha Day"],[6,1,"хүүхдийн баяр","Children’s Day"],[7,10,"Наадам","Naadam Holiday"],[7,11,"Наадам","Naadam Holiday"],[7,12,"Наадам","Naadam Holiday"],[7,13,"Наадам","Naadam Holiday"],[7,14,"Наадам","Naadam Holiday"],[7,15,"Наадам","Naadam Holiday"],[11,10,"Их эзэн Чингис хааны өдөр","Chinggis Khaan's Birthday"],[11,26,"Улс тунхагласны өдөр","Republic Day"],[12,29,"Тусгаар Тогтнолын Өдөр","Independence Day"]],"MP":[[1,1,"New Year's Day"],[1,19,"Martin Luther King Jr. Day"],[2,16,"Presidents' Day"],[3,24,"Commonwealth Covenant Day"],[4,3,"Good Friday"],[5,25,"Memorial Day"],[6,19,"Juneteenth"],[7,3,"Independence Day"],[9,7,"Labor Day","Labour Day"],[10,12,"Commonwealth Cultural Day"],[11,4,"Citizenship Day"],[11,11,"Veterans Day"],[11,26,"Thanksgiving"],[12,8,"Constitution Day"],[12,25,"Christmas Day"]],"MQ":[[1,1,"Nouvel An"],[1,1,"Jour de l'An","New Year's Day"],[4,3,"Vendredi saint"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,14,"Ascension"],[5,22,"Abolition de l’esclavage"],[5,22,"Abolition de l'Esclavage","Abolition Day"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[7,14,"Fête Nationale","National Day"],[7,21,"Jour de Victor Schoelcher","地区/宗教"],[7,21,"Fête Victor Schœlcher","Schoelcher Day"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[11,11,"Armistice","Armistice Day"],[12,25,"Noël"]],"MR":[[1,1,"عيد رأس السنة"],[1,1,"New Year's Day"],[3,20,"عيد الفطر"],[5,1,"يوم العمال"],[5,1,"Labour Day"],[5,25,"يوم افريقيا"],[5,25,"Africa Day"],[5,27,"عيد الأضحى"],[6,16,"رأس السنة الهجرية"],[8,25,"المولد النبويّ"],[11,28,"عيد الاستقلال"],[11,28,"Independence Day"]],"MS":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,17,"Saint Patrick’s Day"],[3,17,"Saint Patrick's Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[5,4,"Labour Day"],[5,25,"Whit Monday"],[6,15,"Queen’s Birthday Celebration"],[6,15,"King's Birthday"],[7,8,"Day of Prayer and Thanksgiving"],[8,3,"Emancipation Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"],[12,28,"St. Stephen's Day","Boxing Day"],[12,31,"Festival Day"]],"MT":[[1,1,"L-Ewwel tas-Sena"],[2,10,"Nawfraġju ta' San Pawl"],[2,10,"In-Nawfraġju ta’ San Pawl","Feast of St. Paul's Shipwreck"],[3,19,"San Ġużepp"],[3,31,"Jum il-Ħelsien"],[4,3,"Il-Ġimgħa l-Kbira"],[5,1,"Jum il-Ħaddiem"],[6,7,"Sette Giugno"],[6,29,"L-Imnarja"],[8,15,"Santa Marija"],[9,8,"Jum il-Vitorja"],[9,8,"Il-Vittorja","Feast of Our Lady of Victories"],[9,21,"Jum l-Indipendenza"],[9,21,"L-Indipendenza","Independence Day"],[12,8,"Il-Kunċizzjoni"],[12,8,"L-Immakulata Kunċizzjoni","Feast of the Immaculate Conception"],[12,13,"Jum ir-Repubblika"],[12,25,"Il-Milied"]],"MU":[[1,1,"New Year’s Day"],[1,2,"New Year Holiday"],[2,1,"Abolition of Slavery"],[2,1,"Thaipoosam Cavadee"],[2,15,"Maha Shivaratree"],[2,17,"Chinese Spring Festival"],[3,12,"National Day"],[3,19,"Ugadi"],[3,21,"Eid-Ul-Fitr"],[5,1,"Labour Day"],[9,16,"Ganesh Chaturthi"],[11,1,"All Saints’ Day"],[11,2,"Arrival of Indentured Labourers"],[11,8,"Divali"],[12,25,"Christmas Day"]],"MW":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,15,"John Chilembwe Day"],[3,3,"Martyrs’ Day"],[3,3,"Martyrs' Day"],[3,20,"Eid al Fitri"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,14,"Kamuzu Day"],[5,14,"President Kamuzu Banda's Birthday"],[7,6,"Independence Day"],[10,15,"Mother’s Day"],[10,15,"Mother's Day"],[12,25,"Christmas Day"],[12,28,"Boxing Day","St. Stephen's Day"]],"MX":[[1,1,"Año Nuevo"],[2,2,"Día de la Constitución"],[3,16,"Natalicio de Benito Juárez"],[4,2,"Jueves Santo","银行假日"],[4,3,"Viernes Santo","银行假日"],[5,1,"Día del Trabajador"],[5,1,"Día del Trabajo","Labour Day"],[5,10,"Día de la Madre","民俗/纪念"],[9,16,"Día de la Independencia"],[11,2,"Día de los Difuntos","银行假日"],[11,16,"Día de la Revolución"],[12,12,"Día de la Virgen de Guadalupe","银行假日"],[12,25,"Navidad"]],"MY":[[1,1,"Hari Tahun Baru"],[2,17,"Tahun Baru Cina"],[2,18,"Tahun Baru Cina"],[3,7,"Hari Nuzul Al-Quran"],[3,21,"Hari Raya Aidil Fitri"],[3,22,"Hari Raya Aidil Fitri"],[5,1,"Hari Pekerja"],[5,27,"Hari Raya Haji"],[5,31,"Vesak Day"],[6,1,"Hari Keputeraan Yang di-Pertuan Agong"],[6,17,"Awal Muharram"],[8,25,"Hari Keputeraan Nabi Muhammad S.A.W."],[8,31,"Hari Kebangsaan"],[9,16,"Hari Malaysia"],[11,8,"Deepavali"],[11,9,"Deepavali"],[12,25,"Hari Krismas"]],"MZ":[[1,1,"Dia da Fraternidade universal"],[1,1,"Dia de Ano Novo","New Year's Day"],[2,3,"Dia dos heróis moçambicanos"],[2,3,"Dia do Heroi Nacional","Heroes's Day"],[4,7,"Dia da Mulher Moçambicana"],[4,7,"Dia da Mulher","Women's Day"],[5,1,"Dia Internacional dos Trabalhadores"],[5,1,"Dia do Trabalhador","Worker's Day"],[5,3,"Dia das Mães","民俗/纪念"],[6,25,"Dia da Independência Nacional"],[6,25,"Dia da Independência","Independence Day"],[9,7,"Dia da Vitória"],[9,7,"Dia da Victória","Victory Day"],[9,25,"Dia das Forças Armadas de Libertação Nacional"],[9,25,"Dia da Revolução","Revolution Day"],[10,4,"Dia da Paz e Reconciliação"],[10,4,"Dia da Paz e da Reconcialição","Day of Peace and Reconciliation"],[10,5,"Feriado Obrigatório"],[12,25,"Dia da Família"],[12,25,"Natal","Christmas Day"]],"NA":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,21,"Independence Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Workers Day"],[5,1,"Workers' Day"],[5,4,"Cassinga Day"],[5,14,"Ascension Day"],[5,25,"Africa Day"],[5,28,"Genocide Remembrance Day"],[8,26,"Heroes Day"],[8,26,"Heroes' Day"],[12,10,"Day of the Namibian Women and International Human Rights Day"],[12,10,"Human Rights Day"],[12,25,"Christmas Day"],[12,26,"Family Day"],[12,26,"St. Stephen's Day","Day of Goodwill"]],"NC":[[1,1,"Jour de l'an"],[1,1,"New Year's Day"],[4,3,"Good Friday"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,8,"Fête de la Victoire 1945"],[5,8,"Victory Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,25,"Whit Monday"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[7,14,"French National Day"],[8,15,"Assomption"],[8,15,"Assumption Day"],[9,24,"Fête de la Citoyenneté"],[9,24,"New Caledonia Day"],[11,1,"Toussaint"],[11,1,"All Saints' Day"],[11,11,"Armistice 1918"],[11,11,"Armistice Day"],[12,25,"Noël"],[12,25,"Christmas Day"],[12,31,"New Year's Eve"]],"NE":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[3,16,"Laylat al-Qadr"],[3,20,"Fête de fin du Ramadan"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[4,24,"Journée Nationale de la Concorde"],[4,24,"Concord Day"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,27,"Fête du mouton"],[6,16,"Nouvel an islamique"],[8,3,"Proclamation de l'indépendance"],[8,3,"Nigerien Independence Day"],[8,25,"Mawlid"],[12,18,"Proclamation de la République"],[12,18,"Nigerien Republic Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"NF":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,26,"Australia Day"],[3,6,"Foundation Day"],[3,6,"Norfolk Island Foundation Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,25,"Anzac Day"],[5,10,"Mother’s Day","民俗/纪念"],[6,8,"Anniversary (Bounty) Day"],[6,8,"Bounty Day"],[6,8,"King's Birthday"],[6,15,"King’s Birthday"],[9,6,"Father’s Day","民俗/纪念"],[10,12,"Norfolk Island Agricultural Show"],[10,12,"KNorfolk Island Agricultural Show","Norfolk Island Agricultural Show"],[11,25,"Thanksgiving Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"]],"NG":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,20,"Id el Fitr"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Worker’s Day"],[5,1,"Workers' Day"],[5,27,"Id el Kabir"],[5,27,"Children’s Day"],[5,27,"Children's Day"],[6,12,"Democracy Day"],[6,16,"Islamic New Year"],[8,25,"Birthday of Muhammad (Mawlid)"],[10,1,"Independence Day"],[10,1,"National Day"],[11,1,"National Youth Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day"],[12,31,"New Year’s Eve","民俗/纪念"]],"NI":[[1,1,"Año Nuevo"],[1,18,"Natalicio de Rubén Darío","民俗/纪念"],[2,1,"Día de la Fuerza Aérea","Air Force Day"],[2,2,"Día Nacional de la Reconciliación y la Paz","National Day of Reconciliation and Peace"],[2,21,"Paso a la Inmortalidad del General Augusto C. Sandino","Anniversary of the Death of Augusto C. Sandino"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[5,1,"Día del Trabajador"],[5,1,"Día Internacional de los Trabajadores","Labour Day"],[5,27,"Día del Ejército","Army Day"],[5,30,"Día de la madre nicaragüense","民俗/纪念"],[5,30,"Día de las Madres","Mother's Day"],[6,1,"Día del niño"],[6,23,"Día del padre nicaragüense","民俗/纪念"],[7,19,"Triunfo de la Revolución Popular"],[7,19,"Día de la Revolución Popular Sandinista","Liberation Day"],[9,14,"Batalla de San Jacinto"],[9,15,"Día de la Independencia"],[10,12,"Día de la resistencia indígena"],[11,8,"Paso a la Inmortalidad del Comandante Carlos Fonseca Amador","Anniversary of the Death of Carlos Fonseca"],[12,8,"La inmaculada concepción"],[12,8,"Día de la Purísima Concepción","Immaculate Conception"],[12,24,"Nochebuena","民俗/纪念"],[12,25,"Navidad"],[12,31,"Fin del Año","民俗/纪念"],[12,31,"Fin de Año","New Year's Eve"]],"NL":[[1,1,"Nieuwjaar"],[1,1,"Nieuwjaarsdag","New Year's Day"],[2,14,"Valentijnsdag","民俗/纪念"],[2,18,"Aswoensdag","民俗/纪念"],[3,8,"Internationale Vrouwendag","民俗/纪念"],[4,2,"Witte Donderdag","民俗/纪念"],[4,3,"Goede Vrijdag"],[4,5,"Pasen"],[4,5,"Eerste Paasdag","Easter Sunday"],[4,6,"Tweede paasdag"],[4,27,"Koningsdag"],[5,1,"Dag van de Arbeid","民俗/纪念"],[5,4,"Nationale Dodenherdenking","民俗/纪念"],[5,5,"Bevrijdingsdag"],[5,10,"Moederdag","民俗/纪念"],[5,14,"Hemelvaartsdag"],[5,24,"Pinksteren"],[5,24,"Eerste Pinksterdag","Pentecost"],[5,25,"Tweede pinksterdag"],[6,21,"Vaderdag","民俗/纪念"],[6,27,"Veteranendag","民俗/纪念"],[7,1,"Ketikoti","民俗/纪念"],[9,15,"Prinsjesdag","民俗/纪念"],[10,4,"Dierendag","民俗/纪念"],[10,31,"Halloween","民俗/纪念"],[11,1,"Allerheiligen","民俗/纪念"],[11,2,"Allerzielen","民俗/纪念"],[11,11,"Sint-Maarten","民俗/纪念"],[12,5,"Sinterklaasavond","民俗/纪念"],[12,15,"Koninkrijksdag","民俗/纪念"],[12,15,"Naturalisatiedag","民俗/纪念"],[12,25,"Kerstmis"],[12,25,"Eerste Kerstdag","Christmas Day"],[12,26,"Tweede kerstdag"],[12,31,"Oudejaarsavond","银行假日"]],"NO":[[1,1,"Første nyttårsdag"],[1,21,"H.K.H. prinsesse Ingrid Alexandra","民俗/纪念"],[2,6,"Samefolkets dag","民俗/纪念"],[2,8,"Morsdag","民俗/纪念"],[2,14,"Valentinsdag","民俗/纪念"],[2,15,"Fastelavn","民俗/纪念"],[2,18,"Askeonsdag","民俗/纪念"],[2,21,"H.M. kong Harald V","民俗/纪念"],[3,8,"Kvinnedagen","民俗/纪念"],[3,29,"Palmesøndag","民俗/纪念"],[4,1,"Aprilsnarr","民俗/纪念"],[4,2,"Skjærtorsdag"],[4,3,"Langfredag"],[4,5,"Første påskedag"],[4,6,"Andre påskedag"],[5,1,"Arbeidernes dag"],[5,1,"Første mai","Labour Day"],[5,8,"Frigjøringsdagen","民俗/纪念"],[5,14,"Kristi himmelfartsdag"],[5,17,"Grunnlovsdagen"],[5,17,"Syttende mai","Constitution Day"],[5,24,"Første pinsedag"],[5,25,"Andre pinsedag"],[6,7,"Unionsoppløsningen","民俗/纪念"],[6,23,"Sankthansaften","民俗/纪念"],[7,4,"H.M. dronning Sonja","民俗/纪念"],[7,20,"H.K.H. kronprins Haakon Magnus","民俗/纪念"],[7,29,"Olsok","地区/宗教"],[8,19,"H.K.H. kronprinsesse Mette-Marit","民俗/纪念"],[11,1,"Allehelgensaften","民俗/纪念"],[11,8,"Farsdag","民俗/纪念"],[11,29,"Første søndag i advent","民俗/纪念"],[12,6,"Andre søndag i advent","民俗/纪念"],[12,13,"Tredje søndag i advent","民俗/纪念"],[12,20,"Fjerde søndag i advent","民俗/纪念"],[12,24,"Julaften","银行假日"],[12,25,"Første juledag"],[12,26,"Andre juledag"],[12,31,"Nyttårsaften","银行假日"]],"NR":[[1,1,"New Year's Day"],[1,31,"Independence Day"],[3,8,"International Women's Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,7,"Easter Tuesday"],[5,17,"Constitution Day"],[7,1,"RONPhos Handover Day"],[8,19,"Ibumin Earoeni Day"],[9,25,"Sir Hammer DeRoburt Day"],[10,26,"Angam Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"NU":[[1,1,"New Year's Day"],[1,2,"Takai Commission Holiday"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[6,1,"King's Official Birthday"],[10,19,"Constitution Day"],[10,26,"Peniamina Gospel Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"NZ":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,2,"Day after New Year’s Day"],[1,2,"Day after New Year's Day"],[1,19,"Wellington Anniversary Day"],[1,26,"Auckland/Northland Anniversary Day","Auckland Anniversary Day"],[2,2,"Nelson Anniversary Day"],[2,6,"Waitangi Day"],[3,9,"Taranaki Anniversary Day"],[3,23,"Otago Anniversary Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,7,"Southland Anniversary Day"],[4,25,"ANZAC Day"],[4,27,"ANZAC Day (substitute day)"],[4,27,"Anzac Day"],[6,1,"King’s Birthday"],[6,1,"King's Birthday"],[7,10,"Matariki"],[9,28,"Dominion Day","Canterbury (South) Anniversary Day"],[10,23,"Hawke's Bay Anniversary Day"],[10,26,"Labour Day"],[11,2,"Marlborough Anniversary Day"],[11,13,"Canterbury (North & Central) Anniversary Day","Canterbury Anniversary Day"],[11,30,"Chatham Islands Anniversary Day"],[11,30,"Westland Anniversary Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"],[12,28,"Boxing Day"]],"PA":[[1,1,"Año Nuevo"],[1,9,"Día de los Mártires Caídos en la Gesta Patriótica"],[1,9,"Día de los Mártires","Martyrs' Day"],[2,16,"Carnaval","民俗/纪念"],[2,16,"Lunes de Carnaval","Carnival Monday"],[2,17,"Carnaval"],[2,17,"Martes de Carnaval","Carnival Tuesday"],[4,3,"Viernes Santo"],[5,1,"Día del Trabajador"],[5,1,"Día del Trabajo","Labour Day"],[11,3,"Día de la Separación (de Colombia)"],[11,3,"Separación de Panamá de Colombia","Separation Day"],[11,4,"Día de la Bandera","民俗/纪念"],[11,4,"Día de los Símbolos Patrios","Flag Day"],[11,5,"Día de Colón"],[11,5,"Consolidación de la Separación de Panamá de Colombia","Consolidation of the Separation Day"],[11,10,"Primer Grito de Independencia"],[11,10,"Primer Grito de Independencia de la Villa de Los Santos","Shout in Villa de los Santos"],[11,28,"Día de la Independencia"],[11,28,"Independencia de Panamá de España","Independence Day"],[12,8,"Día de la Madre"],[12,8,"Día de las Madres","Mother's Day"],[12,20,"Día de Duelo Nacional"],[12,21,"Día de Duelo Nacional (día sustituto)"],[12,21,"Día de Duelo Nacional","National Day of Mourning"],[12,25,"Navidad"]],"PE":[[1,1,"Año Nuevo"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[4,5,"Pascua"],[4,5,"Domingo Santo","Easter Sunday"],[5,1,"Día del Trabajador"],[5,1,"Día del Trabajo","Labour Day"],[6,7,"Batalla de Arica y Día de la Bandera"],[6,29,"San Pedro y San Pablo"],[6,29,"Día de San Pedro y San Pablo","Saint Peter and Saint Paul"],[7,23,"Día de la Fuerza Aérea del Perú"],[7,23,"Día de la Fuerza Aérea","Air Force Day"],[7,28,"Día de la Independencia"],[7,28,"Fiestas Patrias","Independence Day"],[7,29,"Día de la Independencia"],[7,29,"Fiestas Patrias","Independence Day"],[8,6,"Batalla de Junín"],[8,6,"Batalla de Junin","Battle of Junin"],[8,30,"Día de Santa Rosa de Lima"],[8,30,"Santa Rosa de Lima"],[10,8,"Combate de Angamos"],[11,1,"Todos los Santos"],[11,1,"Día de Todos los Santos","All Saints Day"],[12,8,"La inmaculada concepción"],[12,8,"Inmaculada Concepción","Immaculate Conception"],[12,9,"Batalla de Ayacucho"],[12,25,"Navidad"]],"PF":[[1,1,"Nouvel An"],[1,1,"Jour de l'An","New Year's Day"],[3,5,"Arrivée de l’Évangile"],[3,5,"Arrivée de l'Evangile","Missionary Day"],[4,3,"Vendredi saint"],[4,5,"Pâques","Easter Sunday"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,8,"Fête de la Victoire","Victory Day"],[5,14,"Ascension"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[7,14,"National Day"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[11,11,"Armistice","Armistice Day"],[11,20,"Matari’i"],[11,20,"Matari'i"],[12,25,"Noël"]],"PG":[[1,1,"New Year's Day"],[4,3,"Good Friday"],[4,4,"Easter Saturday","Holy Saturday"],[4,5,"Easter Sunday"],[4,6,"Easter Monday"],[6,17,"King's Birthday"],[7,23,"National Remembrance Day"],[8,26,"National Day of Repentance"],[9,16,"Independence Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"PH":[[1,1,"New Year’s Day"],[1,1,"Bagong Taon","New Year's Day"],[1,23,"First Philippine Republic Day","民俗/纪念"],[2,2,"Constitution Day","民俗/纪念"],[2,17,"Chinese New Year","地区/宗教"],[2,25,"EDSA Revolution Anniversary","民俗/纪念"],[3,3,"Lantern Festival","民俗/纪念"],[3,20,"End of Ramadan (Eid al-Fitr)"],[4,2,"Maundy Thursday"],[4,2,"Huwebes Santo","Maundy Thursday"],[4,3,"Good Friday"],[4,3,"Biyernes Santo","Good Friday"],[4,4,"Easter Saturday","地区/宗教"],[4,4,"Sabado de Gloria","Holy Saturday"],[4,5,"Easter Sunday"],[4,9,"Day of Valor"],[4,9,"Araw ng Kagitingan","Day of Valor"],[4,27,"Lapu-Lapu Day","民俗/纪念"],[5,1,"Labour Day"],[5,1,"Araw ng Paggawa","Labour Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[6,12,"Independence Day"],[6,12,"Araw ng Kalayaan","Independence Day"],[6,16,"Islamic New Year","民俗/纪念"],[6,19,"José Rizal’s birthday","民俗/纪念"],[7,27,"Iglesia ni Cristo Day","民俗/纪念"],[8,21,"Ninoy Aquino Day","地区/宗教"],[8,21,"Araw ng Kamatayan ni Senador Benigno Simeon \"Ninoy\" Aquino Jr.","Ninoy Aquino Day"],[8,25,"Birthday of Muhammad (Mawlid)","民俗/纪念"],[8,31,"National Heroes’ Day"],[8,31,"Araw ng mga Bayani","National Heroes Day"],[9,25,"Mid-Autumn Festival","民俗/纪念"],[10,31,"All Saints' Day Eve"],[11,1,"All Saints’ Day","地区/宗教"],[11,1,"Araw ng mga Santo","All Saints' Day"],[11,2,"All Souls’ Day","地区/宗教"],[11,30,"Bonifacio Day"],[11,30,"Araw ni Gat Andres Bonifacio","Bonifacio Day"],[12,8,"Feast of the Immaculate Conception of the Blessed Virgin Mary","地区/宗教"],[12,8,"Kapistahan ng Immaculada Concepcion","Feast of the Immaculate Conception of Mary"],[12,24,"Christmas Eve","地区/宗教"],[12,25,"Christmas Day"],[12,25,"Araw ng Pasko","Christmas Day"],[12,30,"Rizal Day"],[12,30,"Araw ng Kamatayan ni Dr. Jose Rizal","Rizal Day"],[12,31,"New Year’s Eve","地区/宗教"],[12,31,"Huling Araw ng Taon","Last Day of The Year"]],"PK":[[2,5,"یومِ یکجہتیِ کشمیر"],[3,20,"End of Ramadan (Eid al-Fitr)"],[3,23,"یومِ پاکستان"],[5,1,"Labour Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[5,28,"یومِ تکبیر"],[6,24,"عاشورہ"],[8,14,"یومِ آزادی"],[8,25,"Birthday of Muhammad (Mawlid)"],[11,9,"یومِ اقبال"],[12,25,"یومِ قائدِاعظم"]],"PL":[[1,1,"Nowy Rok"],[1,6,"Święto Trzech Króli"],[1,21,"Dzień Babci","民俗/纪念"],[1,22,"Dzień Dziadka","民俗/纪念"],[2,12,"Tłusty Czwartek","民俗/纪念"],[2,14,"Walentynki","民俗/纪念"],[2,17,"Ostatki","民俗/纪念"],[2,18,"Środa Popielcowa","民俗/纪念"],[2,19,"Dzień Nauki Polskiej","民俗/纪念"],[3,1,"Narodowy Dzień Pamięci „Żołnierzy Wyklętych”","民俗/纪念"],[3,8,"Dzień Kobiet","民俗/纪念"],[3,10,"Dzień Mężczyzny","民俗/纪念"],[3,21,"pierwszy dzień wiosny / Dzień Wagarowicza","民俗/纪念"],[3,24,"Narodowy Dzień Pamięci Polaków ratujących Żydów pod okupacją niemiecką","民俗/纪念"],[3,29,"Niedziela Palmowa","民俗/纪念"],[4,2,"Wielki Czwartek"],[4,3,"Wielki Piątek"],[4,4,"Wielka Sobota","民俗/纪念"],[4,5,"pierwszy dzień Wielkiej Nocy"],[4,5,"Wielkanoc","Easter Sunday"],[4,6,"drugi dzień Wielkiej Nocy"],[4,6,"Drugi Dzień Wielkanocy","Easter Monday"],[4,14,"Święto Chrztu Polski","民俗/纪念"],[4,19,"Dzień Pamięci Ofiar Holocaustu i Powstania w Getcie Warszawskim","民俗/纪念"],[4,22,"Dzień Ziemi","民俗/纪念"],[5,1,"Święto Państwowe"],[5,1,"Święto Pracy","May Day"],[5,2,"Dzień Flagi Rzeczypospolitej Polskiej","地区/宗教"],[5,3,"Święto Narodowe Trzeciego Maja"],[5,3,"Święto Konstytucji 3 Maja","Constitution Day"],[5,8,"Narodowy Dzień Zwycięstwa","民俗/纪念"],[5,9,"Dzień Europy","民俗/纪念"],[5,24,"pierwszy dzień Zielonych Świątek"],[5,24,"Zielone Świątki","Pentecost"],[5,26,"Dzień Matki","民俗/纪念"],[6,1,"Dzień Dziecka","民俗/纪念"],[6,4,"dzień Bożego Ciała"],[6,4,"Boże Ciało","Corpus Christi"],[6,12,"Dzień Walki i Męczeństwa Wsi Polskiej","民俗/纪念"],[6,23,"Dzień Ojca","民俗/纪念"],[8,1,"Narodowy Dzień Pamięci Powstania Warszawskiego","民俗/纪念"],[8,15,"Wniebowzięcie Najświętszej Maryi Panny"],[8,31,"Dzień Solidarności i Wolności","民俗/纪念"],[9,1,"Rocznica wybuchu II wojny światowej","民俗/纪念"],[9,17,"Rocznica agresji ZSRR na Polskę","民俗/纪念"],[9,30,"Dzień Chłopaka","民俗/纪念"],[10,19,"Narodowy Dzień Pamięci Duchownych Niezłomnych","民俗/纪念"],[11,1,"Wszystkich Świętych"],[11,11,"Narodowe Święto Niepodległości"],[12,6,"Mikołajki","民俗/纪念"],[12,24,"Wigilia Bożego Narodzenia"],[12,25,"pierwszy dzień Bożego Narodzenia"],[12,25,"Boże Narodzenie","Christmas Day"],[12,26,"drugi dzień Bożego Narodzenia"],[12,27,"Narodowy Dzień Pamięci Zwycięskiego Powstania Wielkopolskiego","民俗/纪念"],[12,31,"Sylwester","民俗/纪念"]],"PM":[[1,1,"Nouvel An"],[1,1,"Jour de l'An","New Year's Day"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,14,"Ascension"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[7,14,"National Day"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[11,11,"Armistice","Armistice Day"],[12,25,"Noël"]],"PN":[[1,1,"New Year's Day"],[1,23,"Bounty Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[5,11,"King's Official Birthday"],[12,25,"Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"PR":[[1,1,"Año Nuevo"],[1,1,"Día de Año Nuevo","New Year's Day"],[1,6,"Día de los Reyes Magos"],[1,6,"Día de Reyes","Three Kings Day / Epiphany"],[1,12,"Natalicio de Eugenio María de Hostos"],[1,19,"Natalicio de Martin Luther King, Jr."],[2,14,"Valentine’s Day","民俗/纪念"],[2,16,"Día de los Presidentes"],[2,18,"Natalicio de Luis Muñoz Marín"],[3,2,"Día de la Ciudadanía Americana"],[3,22,"Día de la Abolición de Esclavitud"],[4,3,"Viernes Santo","Good Friday"],[4,5,"Pascua","民俗/纪念"],[4,15,"Tax Day","民俗/纪念"],[4,16,"Natalicio de José de Diego"],[4,20,"Natalicio de José de Diego","Birthday of José de Diego"],[4,22,"Administrative Professionals Day","民俗/纪念"],[5,10,"Día de la Madre","民俗/纪念"],[5,25,"Recordación de los Muertos de la Guerra"],[6,19,"Juneteenth"],[6,21,"Día del Padre","民俗/纪念"],[7,3,"Día de la Independencia (día sustituto)"],[7,3,"Día de la Independencia de los Estados Unidos","Independence Day"],[7,4,"Día de la Independencia"],[7,20,"Natalicio de Don Luis Muñoz Rivera"],[7,25,"Constitución de Puerto Rico"],[7,27,"Natalicio de Dr. José Celso Barbosa"],[9,7,"Día del Trabajador"],[9,7,"Día del Trabajo","Labour Day"],[10,12,"Descubrimiento de América"],[10,12,"Día de la Raza / Descubrimiento de América","Columbus Day"],[10,31,"Halloween","民俗/纪念"],[11,11,"Día del Veterano"],[11,11,"Día del Veterano / Día del Armisticio","Veterans Day"],[11,19,"Día del Descubrimiento de Puerto Rico"],[11,26,"Acción de Gracias"],[11,26,"Día de Acción de Gracias","Thanksgiving Day"],[11,27,"Dia despues Acción de Gracias","民俗/纪念"],[12,24,"Nochebuena","地区/宗教"],[12,24,"Noche Buena","Christmas Eve"],[12,25,"Navidad"],[12,31,"Fin del Año","民俗/纪念"]],"PT":[[1,1,"Ano Novo"],[2,17,"Carnaval","民俗/纪念"],[4,3,"Sexta-Feira Santa"],[4,5,"Páscoa"],[4,5,"Domingo de Páscoa","Easter Sunday"],[4,25,"Dia da Liberdade"],[5,1,"Dia do trabalhador"],[5,3,"Dia das Mães","民俗/纪念"],[6,1,"Dia dos Açores","Azores Day"],[6,4,"Corpo de Deus"],[6,10,"Dia de Portugal"],[6,10,"Dia de Portugal, de Camões e das Comunidades Portuguesas","National Day"],[7,1,"Dia da Madeira","Madeira Day"],[8,15,"Assunção de Maria"],[8,15,"Assunção de Nossa Senhora","Assumption Day"],[10,5,"Implantação da República"],[11,1,"Todos os santos"],[11,1,"Dia de Todos-os-Santos","All Saints Day"],[12,1,"Restauração da Independência"],[12,8,"Imaculada Conceição"],[12,24,"Noite de Natal","民俗/纪念"],[12,25,"Natal"],[12,26,"Primeira Oitava","St. Stephen's Day"],[12,31,"Véspera de Ano Novo","民俗/纪念"]],"PW":[[1,1,"New Year's Day"],[3,15,"Youth Day"],[5,5,"Senior Citizens Day"],[6,1,"President's Day"],[7,9,"Constitution Day"],[9,7,"Labour Day"],[10,1,"Independence Day"],[10,24,"United Nations Day"],[11,26,"Thanksgiving Day"],[11,27,"Family Day"],[12,25,"Christmas Day"]],"PY":[[1,1,"Año Nuevo"],[1,1,"New Year's Day"],[3,1,"Dia de los héroes"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[4,30,"Día del Maestro","地区/宗教"],[5,1,"Día del Trabajador"],[5,1,"Día de los Trabajadores","Labour Day"],[5,14,"Día de la Independencia"],[5,14,"Independencia","Paraguayan Independence"],[5,15,"Día de la Independencia"],[5,15,"Independencia","Paraguayan Independence"],[6,12,"Día de la Paz del Chaco"],[6,12,"Dia de la Paz del Chaco","Chaco Armistice"],[6,30,"Reconocimiento al histórico triunfo de la Selección Paraguaya de Fútbol frente a Alemania"],[8,15,"Asunción"],[8,15,"Fundación de Asunción","Founding of Asunción"],[9,29,"Victoria de Boquerón"],[12,8,"Virgen de Caacupé"],[12,25,"Navidad"],[12,25,"Día de Navidad","Christmas Day"],[12,31,"Fin del Año","银行假日"]],"RE":[[1,1,"Nouvel An"],[4,6,"Lundi de Pâques"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,14,"Ascension"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[12,20,"Abolition de l’esclavage"],[12,25,"Noël"]],"RO":[[1,1,"Anul nou"],[1,2,"Anul Nou","Day after New Year's Day"],[1,6,"Bobotează"],[1,7,"Sfântul Ioan Botezătorul"],[1,7,"Sfântul Ion","Saint John the Baptist"],[1,24,"Ziua Unirii Principatelor Române"],[1,24,"Unirea Principatelor Române/Mica Unire","Union Day/Small Union"],[3,8,"Ziua Mamei","民俗/纪念"],[4,10,"Vinerea Mare"],[4,12,"Paștele"],[4,13,"A doua zi de Paști"],[4,13,"Paștele","Easter Monday"],[5,1,"Ziua muncii"],[5,21,"Ziua Eroilor","民俗/纪念"],[5,31,"Rusaliile"],[5,31,"Ziua Românilor de Pretutindeni, Ziua Românului de Pretutindeni","民俗/纪念"],[6,1,"Ziua Copilului"],[6,1,"A doua zi de Rusalii"],[6,1,"Rusaliile","Whit Monday"],[6,26,"Ziua drapelului national","民俗/纪念"],[7,29,"Ziua Imnului național","民俗/纪念"],[8,15,"Adormirea Maicii Domnului"],[8,15,"Adormirea Maicii Domnului/Sfânta Maria Mare","Dormition of the Theotokos"],[11,30,"Sfântul Andrei"],[12,1,"Ziua națională, Ziua Marii Uniri"],[12,1,"Ziua Națională/Marea Unire","National Day/Great Union"],[12,8,"Ziua Constituției","民俗/纪念"],[12,25,"Crăciunul"],[12,26,"A doua zi de Crăciun"],[12,26,"Crăciunul","St. Stephen's Day"]],"RS":[[1,1,"Нова година"],[1,1,"Nova Godina","New Year's Day"],[1,2,"Нова година"],[1,2,"Nova Godina","New Year's Day"],[1,7,"Божић"],[1,7,"Božić","Christmas Day"],[1,27,"Свети Сава","民俗/纪念"],[2,16,"Дан државности Србије"],[2,16,"Dan državnosti Srbije","Statehood Day"],[2,17,"Дан државности Србије"],[2,17,"Dan državnosti Srbije","Statehood Day"],[3,20,"Рамазански Бајрам","地区/宗教"],[4,3,"Католички Велики петак","地区/宗教"],[4,5,"Католички Васкрс","地区/宗教"],[4,6,"Католички Васкрсни понедељак","地区/宗教"],[4,10,"Велики петак"],[4,10,"Veliki petak","Good Friday"],[4,12,"Васкрс"],[4,12,"Vaskrs (Uskrs)","Easter Sunday"],[4,13,"Васкрсни понедељак"],[4,13,"Vaskrsni (Uskrsni) ponedeljak","Easter Monday"],[4,22,"Дан сећања на жртве холокауста","民俗/纪念"],[5,1,"Празник рада"],[5,1,"Praznik rada","Labour Day"],[5,2,"Празник рада"],[5,2,"Praznik rada","Labour Day"],[5,9,"Дан победе","民俗/纪念"],[5,27,"Курбански Бајрам","地区/宗教"],[6,28,"Видовдан","民俗/纪念"],[9,21,"Јом Кипур","地区/宗教"],[10,21,"Дан сећања на српске жртве у Другом светском рату","民俗/纪念"],[11,11,"Дан примирја"],[11,11,"Dan primirja","Armistice Day"],[12,25,"Католички Божић","地区/宗教"]],"RU":[[1,1,"Новый год"],[1,2,"Новогодние каникулы"],[1,3,"Новогодние каникулы","New Year holiday"],[1,4,"Новогодние каникулы","New Year holiday"],[1,5,"Новогодние каникулы","New Year holiday"],[1,6,"Новогодние каникулы","New Year holiday"],[1,7,"Рождество Христово"],[1,8,"Новогодние каникулы"],[2,23,"День защитника Отечества"],[3,8,"Международный женский день"],[3,9,"Международный женский день"],[5,1,"День весны и труда"],[5,1,"День труда","Labour Day"],[5,9,"День Победы"],[6,12,"День России"],[11,4,"День народного единства"]],"RW":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,2,"Public Holiday"],[1,2,"New Year's Day"],[2,1,"Heroes Day"],[2,1,"National Heroes' Day"],[3,20,"End of Ramadan (Eid al-Fitr)"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,7,"Genocide Memorial Day"],[4,7,"Tutsi Genocide Memorial Day"],[5,1,"Labour Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[7,1,"Independence Day"],[7,4,"Liberation Day"],[8,7,"National Harvest Day"],[8,7,"Umuganura Day"],[8,15,"Assumption"],[8,15,"Assumption Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"SA":[[2,22,"يوم التأسيس"],[3,19,"عيد الفطر"],[5,26,"عيد الأضحى"],[9,23,"اليوم الوطني"]],"SB":[[1,1,"New Year's Day"],[4,3,"Good Friday"],[4,4,"Holy Saturday"],[4,6,"Easter Monday"],[5,25,"Whit Monday"],[6,12,"King's Birthday"],[7,7,"Independence Day"],[12,25,"Christmas Day"],[12,26,"National Day of Thanksgiving"]],"SC":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,2,"New Year Holiday"],[4,3,"Good Friday"],[4,4,"Easter Saturday"],[4,5,"Easter Sunday"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[6,4,"Corpus Christi"],[6,4,"The Fete Dieu","Corpus Christi"],[6,18,"National Holiday"],[6,18,"National Day","Constitution Day"],[6,29,"Independence Day"],[8,15,"Assumption"],[8,15,"Assumption of Mary","Assumption Day"],[11,1,"All Saints’ Day"],[11,1,"All Saints' Day"],[12,8,"Immaculate Conception"],[12,8,"The Feast of the Immaculate Conception"],[12,25,"Christmas Day"]],"SD":[[1,1,"Independence Day"],[1,7,"Coptic Christmas"],[3,20,"End of Ramadan (Eid al-Fitr)"],[4,12,"Coptic Easter"],[4,12,"Coptic Easter Sunday","Easter Sunday"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[6,16,"Islamic New Year"],[8,25,"Birthday of Muhammad (Mawlid)"],[12,19,"Revolution Day"],[12,25,"Christmas Day"]],"SE":[[1,1,"nyårsdagen"],[1,5,"trettondagsafton","地区/宗教"],[1,6,"trettondedag jul"],[1,13,"tjugondag Knut","民俗/纪念"],[3,1,"Vasaloppet","民俗/纪念"],[4,2,"skärtorsdagen","民俗/纪念"],[4,3,"långfredagen"],[4,4,"påskafton","民俗/纪念"],[4,5,"påskdagen"],[4,6,"annandag påsk"],[4,30,"valborgsmässoafton","地区/宗教"],[5,1,"första maj"],[5,14,"Kristi himmelsfärdsdag"],[5,23,"pingstafton","民俗/纪念"],[5,24,"pingstdagen"],[5,25,"annandag pingst","民俗/纪念"],[5,31,"Mors dag","民俗/纪念"],[6,6,"nationaldagen"],[6,6,"Sveriges nationaldag","National Day of Sweden"],[6,19,"midsommarafton","银行假日"],[6,20,"midsommardagen"],[10,30,"allhelgonaafton","地区/宗教"],[10,31,"alla helgons dag"],[11,6,"Gustav-Adolf-dagen","民俗/纪念"],[11,11,"Mårtensgås","民俗/纪念"],[12,10,"Nobeldagen","民俗/纪念"],[12,13,"Luciadagen","民俗/纪念"],[12,24,"julafton","银行假日"],[12,25,"juldagen"],[12,26,"annandag jul"],[12,31,"nyårsafton","银行假日"]],"SG":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,17,"Chinese New Year"],[2,18,"Chinese New Year"],[3,21,"Hari Raya Puasa"],[4,3,"Good Friday"],[5,1,"Labour Day"],[5,27,"Hari Raya Haji"],[5,31,"Vesak Day"],[6,1,"Vesak Day"],[8,9,"National Day"],[8,10,"National Day (substitute day)"],[8,10,"National Day"],[11,8,"Deepavali"],[11,9,"Deepavali"],[12,25,"Christmas Day"]],"SH":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,20,"Queen’s Birthday"],[5,14,"Ascension Day"],[5,21,"Saint Helena Day"],[5,25,"Whit Monday"],[8,14,"Anniversary Day"],[8,31,"August Bank Holiday"],[11,20,"King's Birthday"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"]],"SI":[[1,1,"novo leto"],[1,2,"novo leto"],[2,8,"Prešernov dan, slovenski kulturni praznik"],[2,8,"Prešernov dan","Prešeren Day"],[2,15,"Pust","民俗/纪念"],[3,8,"Mednarodni dan žena","民俗/纪念"],[4,5,"velikonočna nedelja"],[4,5,"velikonočna nedelja in ponedeljek","Easter Sunday"],[4,6,"velikonočni ponedeljek"],[4,6,"velikonočna nedelja in ponedeljek","Easter Monday"],[4,23,"Jurjevanje","民俗/纪念"],[4,27,"dan upora proti okupatorju"],[5,1,"praznik dela"],[5,2,"praznik dela"],[5,2,"dan Primoža Trubarja","Primož Trubar Day"],[5,24,"binkošti"],[5,24,"binkoštna nedelja","Pentecost"],[6,8,"dan Primoža Trubarja","民俗/纪念"],[6,25,"dan državnosti"],[8,14,"dan suverenosti","Sovereignty Day"],[8,15,"Marijino vnebovzetje"],[8,15,"združitev prekmurskih Slovencev z matičnim narodom","Unification of Prekmurje Slovenes with the Mother Nation"],[8,17,"združitev prekmurskih Slovencev z matičnim narodom","民俗/纪念"],[9,15,"priključitev Primorske k matični domovini","民俗/纪念"],[9,23,"dan slovenskega športa","民俗/纪念"],[10,25,"dan suverenosti","民俗/纪念"],[10,31,"dan reformacije"],[11,1,"dan spomina na mrtve"],[11,11,"Martinovanje","民俗/纪念"],[11,23,"dan Rudolfa Maistra","民俗/纪念"],[12,6,"Miklavž","民俗/纪念"],[12,25,"božič"],[12,26,"dan samostojnosti in enotnosti"]],"SJ":[[1,1,"Første nyttårsdag"],[1,21,"H.K.H. prinsesse Ingrid Alexandra","民俗/纪念"],[2,6,"Samefolkets dag","民俗/纪念"],[2,8,"Morsdag","民俗/纪念"],[2,14,"Valentinsdag","民俗/纪念"],[2,15,"Fastelavn","民俗/纪念"],[2,18,"Askeonsdag","民俗/纪念"],[2,21,"H.M. kong Harald V","民俗/纪念"],[3,8,"Kvinnedagen","民俗/纪念"],[3,29,"Palmesøndag","民俗/纪念"],[4,1,"Aprilsnarr","民俗/纪念"],[4,2,"Skjærtorsdag"],[4,3,"Langfredag"],[4,5,"Første påskedag"],[4,6,"Andre påskedag"],[5,1,"Arbeidernes dag"],[5,1,"Første mai","May Day"],[5,8,"Frigjøringsdagen","民俗/纪念"],[5,14,"Kristi himmelfartsdag"],[5,17,"Grunnlovsdagen"],[5,17,"Syttende mai","Constitution Day"],[5,24,"Første pinsedag"],[5,25,"Andre pinsedag"],[6,7,"Unionsoppløsningen","民俗/纪念"],[6,23,"Sankthansaften","民俗/纪念"],[7,4,"H.M. dronning Sonja","民俗/纪念"],[7,20,"H.K.H. kronprins Haakon Magnus","民俗/纪念"],[7,29,"Olsok","地区/宗教"],[8,19,"H.K.H. kronprinsesse Mette-Marit","民俗/纪念"],[11,1,"Allehelgensaften","民俗/纪念"],[11,8,"Farsdag","民俗/纪念"],[11,29,"Første søndag i advent","民俗/纪念"],[12,6,"Andre søndag i advent","民俗/纪念"],[12,13,"Tredje søndag i advent","民俗/纪念"],[12,20,"Fjerde søndag i advent","民俗/纪念"],[12,24,"Julaften","银行假日"],[12,25,"Første juledag"],[12,26,"Andre juledag"],[12,31,"Nyttårsaften","银行假日"]],"SK":[[1,1,"Deň vzniku Slovenskej republiky"],[1,6,"Zjavenie Pána"],[4,3,"Veľký piatok"],[4,3,"Veľkonočný piatok","Good Friday"],[4,5,"Veľká noc","民俗/纪念"],[4,6,"Veľkonočný pondelok"],[5,1,"Sviatok práce"],[5,8,"Deň víťazstva nad fašizmom","民俗/纪念"],[5,10,"Mother’s Day","民俗/纪念"],[7,5,"Sviatok svätého Cyrila a Metoda"],[7,5,"Sviatok svätého Cyrila a svätého Metoda","St. Cyril and Methodius Day"],[8,29,"Výročie Slovenského národného povstania"],[9,1,"Deň Ústavy","民俗/纪念"],[9,1,"Deň Ústavy Slovenskej republiky","Day of the Constitution of the Slovak Republic"],[9,15,"Sviatok Panny Márie Sedembolestnej","民俗/纪念"],[9,15,"Sedembolestná Panna Mária","Day of Our Lady of the Seven Sorrows"],[11,1,"Sviatok všetkých svätých"],[11,17,"Deň boja za slobodu a demokraciu","民俗/纪念"],[12,24,"Štedrý deň"],[12,25,"Prvý sviatok vianočný"],[12,26,"Druhý sviatok vianočný"]],"SL":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,18,"Armed Forces Day"],[3,8,"International Women’s Day"],[3,8,"International Women's Day"],[3,9,"International Women’s Day (substitute day)"],[3,20,"Korité"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,27,"Independence Day"],[5,1,"Labour Day"],[5,27,"Tabaski"],[8,25,"Mawlid"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"SM":[[1,1,"Capodanno"],[1,1,"New Year's Day"],[1,6,"Epifania"],[1,6,"Epiphany"],[2,5,"Festa di Sant’Agata"],[2,5,"Feast of Saint Agatha"],[3,25,"Anniversario dell'Arengo"],[3,25,"Anniversary of the Arengo"],[4,1,"Cerimonia di investitura dei Capitani Reggenti"],[4,5,"Domenica di Pasqua"],[4,5,"Easter Sunday"],[4,6,"Lunedì dell’Angelo"],[4,6,"Easter Monday"],[5,1,"Festa del lavoro"],[5,1,"Labour Day"],[5,10,"Festa della mamma","民俗/纪念"],[6,4,"Corpus Domini"],[6,4,"Corpus Christi"],[7,28,"Anniversario della caduta del Fascismo e Festa della Libertà"],[7,28,"Liberation from Fascism"],[8,15,"Assunzione di Maria"],[8,15,"Ferragosto (Assumption)"],[9,3,"Festa di San Marino e di Fondazione della Repubblica"],[9,3,"The Feast of San Marino and the Republic"],[10,1,"Cerimonia di investitura dei Capitani Reggenti"],[11,1,"Tutti i Santi"],[11,1,"All Saints' Day"],[11,2,"Commemorazione dei defunti"],[11,2,"Commemoration of all those who died at war"],[12,8,"Immacolata Concezione"],[12,8,"Immaculate Conception"],[12,24,"Christmas Eve"],[12,25,"Natale di Gesù"],[12,25,"Christmas Day"],[12,26,"Santo Stefano"],[12,26,"St. Stephen's Day"],[12,31,"Ultimo dell’anno","地区/宗教"],[12,31,"New Year's Eve"]],"SN":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[3,20,"Fête de fin du Ramadan"],[4,4,"Fête nationale"],[4,4,"Independence Day"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,25,"Lundi de Pentecôte"],[5,25,"Whit Monday"],[5,27,"Fête du mouton"],[6,25,"Day of Ashura"],[8,1,"Magal de Touba"],[8,15,"Assomption"],[8,15,"Assumption Day"],[8,25,"Mawlid"],[11,1,"Toussaint"],[11,1,"All Saints' Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"SO":[[1,1,"عيد رأس السنة"],[1,1,"New Year's Day"],[3,20,"عيد الفطر"],[5,1,"يوم العمال"],[5,1,"Labour Day"],[5,27,"عيد الأضحى"],[6,25,"عاشوراء"],[6,26,"استقلال الصومال البريطاني"],[6,26,"Independence Day"],[7,1,"عيد الاستقلال"],[7,1,"Republic Day"],[8,25,"المولد النبويّ"]],"SR":[[1,1,"Nieuwjaar"],[1,1,"New Year's Day"],[1,6,"Three Kings Day"],[1,18,"World Religion Day"],[2,17,"Chinees Nieuwjaar"],[2,17,"Chinese New Year"],[2,25,"Dag van Bevrijding en Vernieuwing"],[2,25,"Day of the Revolution"],[3,3,"Holifeest"],[3,20,"Suikerfeest (Eid al-Fitr)"],[4,3,"Goede Vrijdag"],[4,3,"Good Friday"],[4,5,"Pasen","民俗/纪念"],[4,5,"Easter Sunday"],[4,6,"Tweede paasdag"],[4,6,"Easter Monday"],[5,1,"Dag van de Arbeid"],[5,1,"Labour Day"],[5,14,"Ascension Day"],[5,27,"Offerfeest (Eid Al-Adha)"],[6,5,"Indian Arrival Day"],[7,1,"Dag der Vrijheden (Keti koti)"],[7,1,"Keti Koti"],[8,8,"Javanese Arrival Day"],[8,9,"Dag der Inheemsen"],[8,9,"Indigenous People's Day"],[10,10,"Dag van de Marrons"],[10,10,"Day of the Maroons"],[10,20,"Chinese Arrival day"],[11,8,"Divali"],[11,25,"Onafhankelijkheidsdag"],[11,25,"Independence Day"],[12,25,"Kerstmis"],[12,25,"Christmas Day"],[12,26,"Tweede kerstdag"],[12,26,"Boxing Day"]],"SS":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,9,"Peace Agreement Day"],[3,8,"International Women’s Day"],[3,21,"End of Ramadan (Eid al-Fitr)"],[4,3,"Good Friday"],[4,4,"Holy Saturday"],[4,5,"Easter Sunday"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,16,"SPLA Day"],[5,29,"Feast of the Sacrifice (Eid al-Adha)"],[7,6,"Mother’s Day","民俗/纪念"],[7,9,"Independence Day"],[7,30,"Martyrs Day"],[7,30,"Martyrs' Day"],[12,24,"Christmas Eve"],[12,25,"Christmas Day"],[12,26,"Second Day of Christmas","St. Stephen's Day"],[12,28,"Republic Day"],[12,31,"New Year’s Eve"]],"ST":[[1,1,"Ano Novo"],[2,3,"Dia dos Mártires"],[5,1,"Dia do trabalhador"],[7,12,"Dia da Independência"],[7,13,"Dia da Independência (substitute day)"],[9,6,"Dia das Forças Armadas"],[9,7,"Dia das Forças Armadas (substitute day)"],[9,30,"Dia da Reforma Agrária"],[12,21,"Dia de São Tomé"],[12,25,"Natal"]],"SV":[[1,1,"Año Nuevo","民俗/纪念"],[1,16,"Firma de los Acuerdos de Paz","民俗/纪念"],[3,8,"Día de la Mujer","民俗/纪念"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[4,4,"Sabado Santo"],[4,4,"Sábado Santo","Holy Saturday"],[4,5,"Pascua","民俗/纪念"],[5,1,"Día del Trabajador"],[5,1,"Día del Trabajo","Labour Day"],[5,7,"Día del Soldado","民俗/纪念"],[5,10,"Día de la Madre","地区/宗教"],[5,10,"Día de las Madres","Mother's Day"],[6,17,"Día del Padre","民俗/纪念"],[6,22,"Día del Maestro","地区/宗教"],[8,3,"Fiestas Agostinas","August Festivals"],[8,5,"Fiestas Agostinas","August Festivals"],[8,6,"Celebración del Divino Salvador del Mundo"],[8,6,"Fiesta del Divino Salvador del Mundo","Feast of the Divine Saviour of the World"],[9,15,"Día de la Independencia"],[11,2,"Día de los Difuntos"],[12,25,"Navidad"]],"SX":[[1,1,"Nieuwjaar"],[1,1,"Nieuwjaarsdag","New Year's Day"],[4,3,"Goede Vrijdag"],[4,5,"Pasen"],[4,6,"Tweede paasdag"],[4,6,"Easter Monday"],[4,27,"Koningsdag"],[4,30,"Carnaval"],[4,30,"Karnaval","Carnival Day"],[5,1,"Dag van de Arbeid"],[5,14,"O.L.H. Hemelvaart"],[5,14,"Hemelvaartsdag","Ascension Day"],[5,24,"Pinksteren"],[7,1,"Emancipatiedag"],[7,1,"Emancipation Day"],[10,9,"Dag van de Grondwet"],[10,12,"Constitution Day"],[11,11,"Sint Maarten Day"],[12,25,"Kerstmis"],[12,26,"Tweede kerstdag"]],"SY":[[1,1,"عيد رأس السنة الميلادية","New Year's Day"],[3,18,"عيد الثورة السورية","Syrian Revolution Day"],[3,21,"عيد النوروز","Newroz"],[3,21,"عيد الأم","Mother's Day"],[4,5,"عيد الفصح غريغوري","Easter Sunday"],[4,12,"عيد الفصح اليوليوسي","Easter Sunday"],[4,17,"عيد الجلاء","Independence Day"],[5,1,"عيد العمال","Labour Day"],[12,8,"يوم التحرير","Liberation Day"],[12,25,"عيد الميلاد المجيد","Christmas Day"]],"SZ":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,19,"Birthday of King Mswati III"],[4,20,"Birthday of King Mswati III (substitute day)"],[4,20,"King's Birthday"],[4,25,"National Flag Day"],[4,27,"National Flag Day (substitute day)"],[5,1,"Labour Day"],[5,1,"Workers' Day"],[5,14,"Ascension Day"],[7,22,"Birthday of the late King Sobhuza"],[9,6,"Somhlolo Day"],[9,7,"Umhlanga Reed Dance"],[9,7,"Somhlolo Day (substitute day)"],[9,7,"Independence Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Incwala"]],"TC":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,9,"Commonwealth Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,25,"National Heroes’ Day"],[5,25,"JAGS McCartney Day"],[5,25,"King's Birthday"],[6,15,"Queen’s Birthday"],[8,1,"Emancipation Day"],[8,3,"Emancipation Day"],[8,31,"Constitution Day"],[9,25,"National Youth Day"],[10,12,"National Heritage Day"],[11,27,"National Day of Thanksgiving"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"]],"TD":[[1,1,"عيد رأس السنة"],[1,1,"New Year's Day"],[3,8,"International Women's Day"],[3,20,"عيد الفطر"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"يوم العمال"],[5,1,"Labour Day"],[5,27,"عيد الأضحى"],[8,11,"Fête Nationale (Indépendance)"],[8,11,"Independence Day"],[8,25,"المولد النبويّ"],[11,1,"Toussaint"],[11,1,"All Saints' Day"],[11,28,"Anniversaire de la Proclamation de la République"],[11,28,"Republic Day"],[12,1,"Journée de la libération et de la démocratie"],[12,1,"Freedom and Democracy Day"],[12,25,"عيد الميلاد المجيد"],[12,25,"Christmas Day"]],"TG":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[1,13,"Jour de la libération"],[1,13,"Liberation Day"],[3,21,"Fête de fin du Ramadan"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[4,27,"Jour de l’Indépendance"],[4,27,"Independence Day"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,25,"Lundi de Pentecôte"],[5,25,"Whit Monday"],[5,28,"Fête du mouton"],[6,21,"Journée des Martyrs"],[6,21,"Martyrs' Day"],[8,15,"Assomption"],[8,15,"Assumption Day"],[8,26,"Mawlid"],[11,1,"Toussaint"],[11,1,"All Saints' Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"TH":[[1,1,"New Year’s Day"],[3,3,"Makha Bucha"],[4,6,"Chakri Memorial Day"],[4,13,"Songkran Festival"],[4,14,"Songkran Festival"],[4,15,"Songkran Festival"],[5,4,"Coronation Day"],[5,31,"Vesak Day"],[6,3,"Queen Suthida’s Birthday"],[7,28,"King’s Birthday"],[7,29,"Asalha Puja"],[7,30,"Buddhist Lent"],[8,12,"The Queen Mother’s Birthday"],[10,13,"King Bhumibol Adulyadej Memorial Day"],[10,23,"King Chulalongkorn Day"],[12,5,"King Bhumibol Adulyadej’s Birthday"],[12,10,"Constitution Day"],[12,31,"New Year’s Eve"]],"TK":[[1,1,"New Year's Day"],[2,6,"Waitangi Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,25,"Anzac Day"],[5,1,"Labour Day"],[5,10,"Mother's Day"],[8,10,"Father's Day"],[9,3,"Tokehega Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"TN":[[1,1,"عيد رأس السنة"],[1,1,"رأس السنة الميلادية","New Year's Day"],[1,14,"عيد الثورة و الشباب"],[3,20,"عيد الفطر"],[3,20,"عيد الإستقلال"],[3,20,"عيد الاستقلال","Independence Day"],[4,9,"عيد الشهداء"],[5,1,"يوم العمال"],[5,1,"عيد الشغل","Labour Day"],[5,27,"عيد الأضحى"],[6,16,"رأس السنة الهجرية"],[7,25,"عيد الجمهورية"],[8,13,"عيد المرأة"],[8,25,"المولد النبويّ"],[10,15,"عيد الجلاء"],[12,17,"عيد الثورة","Revolution Day"]],"TO":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[4,25,"ANZAC Day"],[6,4,"Emancipation Day"],[6,8,"Emancipation Day"],[7,4,"Official Birthday of His Majesty King Tupou VI"],[7,4,"Birthday of the reigning Sovereign of Tonga"],[9,17,"Birthday of His Royal Highness The Crown Prince Tupotoʻa-ʻUlukalala"],[9,17,"Birthday of the Heir to the Crown of Tonga"],[11,2,"Constitutional Day"],[11,4,"Constitution Day"],[12,4,"Anniversary of the Coronation of H.M. King George Tubou I"],[12,7,"Anniversary of the Coronation of H.M. King George Tupou I"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"TR":[[1,1,"Yılbaşı"],[3,20,"Ramazan Bayramı"],[3,20,"Ramazan Bayramı 1. Gün","Eid al-Fitr First Day"],[3,21,"Ramazan Bayramı 2. Gün","Eid al-Fitr Second Day"],[3,22,"Ramazan Bayramı 3. Gün","Eid al-Fitr Third Day"],[4,23,"Ulusal Egemenlik ve Çocuk Bayramı"],[5,1,"Emek ve Dayanışma Günü"],[5,1,"İşçi Bayramı","Labour Day"],[5,19,"Atatürk'ü Anma Gençlik ve Spor Bayramı"],[5,19,"Atatürk'ü Anma, Gençlik ve Spor Bayramı","Atatürk Commemoration & Youth Day"],[5,27,"Kurban Bayramı"],[5,27,"Kurban Bayramı 1. Gün","Eid al-Adha First Day"],[5,28,"Kurban Bayramı 2. Gün","Eid al-Adha Second Day"],[5,29,"Kurban Bayramı 3. Gün","Eid al-Adha Third Day"],[5,30,"Kurban Bayramı 4. Gün","Eid al-Adha Fourth Day"],[7,15,"Demokrasi ve Millî Birlik Günü"],[8,30,"Zafer Bayramı"],[10,28,"Cumhuriyet Bayramı"],[10,29,"Cumhuriyet Bayramı"]],"TT":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,20,"End of Ramadan (Eid al-Fitr)"],[3,30,"Spiritual Baptist Liberation Day"],[3,30,"Spiritual Baptist Shouter Liberation Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday"],[4,6,"Easter Monday","民俗/纪念"],[5,30,"Indian Arrival Day"],[6,4,"Corpus Christi"],[6,19,"Labour Day"],[8,1,"Emancipation Day"],[8,31,"Independence Day"],[9,24,"Republic Day"],[11,8,"Deepavali"],[11,9,"Deepavali"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"TV":[[1,1,"Tausaga Fou","New Year's Day"],[3,9,"Commonwealth Day"],[4,3,"Good Friday"],[4,6,"Easter Monday"],[5,11,"Te Aso o te Tala Lei","Gospel Day"],[5,11,"King's Official Birthday"],[8,3,"Aso Tamaliki","National Children's Day"],[10,1,"Tuvalu Day"],[10,2,"Tuvalu Day Holiday"],[12,25,"Kilisimasi","Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"TW":[[1,1,"中華民國開國紀念日 / 元旦"],[2,4,"農民節","民俗/纪念"],[2,15,"小年夜"],[2,16,"農曆除夕"],[2,17,"農曆年初一"],[2,18,"農曆年初二"],[2,19,"農曆年初三"],[2,20,"春節 (更换日)"],[2,27,"228和平紀念日 (更换日)"],[2,28,"228和平紀念日"],[3,3,"元宵節","民俗/纪念"],[3,3,"觀光節","民俗/纪念"],[3,8,"国际妇女节","民俗/纪念"],[3,12,"國父逝世紀念日","民俗/纪念"],[3,20,"土地公誕辰","民俗/纪念"],[3,29,"靑年節","民俗/纪念"],[4,3,"兒童節 (更换日)"],[4,4,"兒童節"],[4,5,"民族掃墓節 / 清明節"],[4,6,"民族掃墓節 / 清明節 (更换日)"],[4,6,"觀音誕辰","民俗/纪念"],[5,1,"勞動節"],[5,1,"保生大帝誕辰","民俗/纪念"],[5,4,"文藝節","民俗/纪念"],[5,9,"媽祖誕辰","民俗/纪念"],[5,10,"母親節","民俗/纪念"],[5,24,"佛誕日","民俗/纪念"],[6,3,"禁菸節","民俗/纪念"],[6,19,"端午節"],[6,27,"關公誕辰","民俗/纪念"],[6,27,"城隍爺誕辰","民俗/纪念"],[8,8,"父親節","民俗/纪念"],[8,19,"七夕","民俗/纪念"],[8,27,"中元節","民俗/纪念"],[9,1,"記者節","民俗/纪念"],[9,3,"軍人節","民俗/纪念"],[9,25,"中秋節"],[9,28,"孔子誕辰紀念日 / 教師節"],[10,9,"國慶日 / 雙十節 (更换日)"],[10,10,"國慶日 / 雙十節"],[10,18,"重陽節","民俗/纪念"],[10,21,"華僑節","民俗/纪念"],[10,25,"臺灣光復暨金門古寧頭大捷紀念日"],[10,26,"臺灣光復暨金門古寧頭大捷紀念日 (更换日)"],[11,12,"國父誕辰紀念日","民俗/纪念"],[11,23,"賽夏節","民俗/纪念"],[12,21,"冬至","民俗/纪念"],[12,25,"行憲紀念日"]],"TZ":[[1,1,"New Year’s Day"],[1,1,"Mwaka mpya","New Year's Day"],[1,12,"Zanzibar Revolution Day"],[1,12,"Sikukuu ya Mapinduzi ya Zanzibar","Zanzibar Revolution Day"],[3,20,"End of Ramadan (Eid al-Fitr)"],[4,3,"Good Friday"],[4,3,"Ijumaa Kuu","Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,6,"Jumatatu ya Pasaka","Easter Monday"],[4,7,"Karume Day"],[4,7,"Siku ya Karume","Karume Day"],[4,26,"Union Day"],[4,26,"Sikukuu ya Muungano","Union Day"],[5,1,"Labour Day"],[5,1,"Sikukuu ya Wafanyakazi","International Workers' Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[7,7,"Saba Saba Day"],[7,7,"Saba Saba","Saba Saba Day"],[8,8,"Nane Nane Day"],[8,8,"Nane Nane","Nane Nane Day"],[8,25,"Maulid Day"],[10,14,"Nyerere Day"],[10,14,"Siku ya Nyerere","Nyerere Day"],[12,9,"Independence Day"],[12,9,"Siku ya Uhuru","Independence Day"],[12,25,"Christmas Day"],[12,25,"Krismasi","Christmas Day"],[12,26,"Boxing Day"],[12,26,"Siku ya kufungua Zawadi","St. Stephen's Day"]],"UA":[[1,1,"Новий Рік"],[1,2,"Новий Рік"],[3,8,"Міжнародний жіночий день"],[3,9,"Міжнародний жіночий день"],[4,12,"Великдень"],[4,13,"Великдень (замінити день)"],[5,1,"День міжнародної солідарності трудящих"],[5,1,"День праці","International Workers' Day"],[5,8,"День перемоги над нацизмом у Другій світовій війні","Victory day over Nazism in World War II"],[5,9,"День перемоги над нацизмом у Другій світовій війні"],[5,11,"День перемоги над нацизмом у Другій світовій війні (замінити день)"],[5,31,"Трійця"],[6,1,"Трійця (замінити день)"],[6,28,"День Конституції"],[6,29,"День Конституції (замінити день)"],[7,15,"День Української Державності"],[8,24,"День Незалежності"],[10,1,"День захисників і захисниць України"],[12,25,"Різдво Христове"]],"UG":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,26,"Liberation Day"],[2,16,"Archbishop Janan Luwum Day"],[2,16,"Archbishop Janani Luwum Day"],[2,18,"Ash Wednesday","民俗/纪念"],[3,8,"International Women’s Day"],[3,8,"International Women's Day"],[3,20,"End of Ramadan (Eid al-Fitr)"],[4,3,"Good Friday"],[4,5,"Easter Sunday"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,27,"Feast of the Sacrifice (Eid al-Adha)"],[6,3,"Martyr’s Day"],[6,3,"Martyrs' Day"],[6,9,"National Heroes Day"],[6,9,"National Heroes' Day"],[10,9,"Independence Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"US":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,19,"Martin Luther King Jr. Day"],[1,19,"Martin Luther King, Jr. Day"],[2,12,"Lincoln's Birthday"],[2,14,"Valentine’s Day","民俗/纪念"],[2,16,"Washington’s Birthday"],[2,16,"Washington's Birthday","Presidents Day"],[3,17,"St. Patrick’s Day","民俗/纪念"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,15,"Tax Day","民俗/纪念"],[4,22,"Administrative Professionals Day","民俗/纪念"],[5,8,"Truman Day"],[5,10,"Mother’s Day","民俗/纪念"],[5,25,"Memorial Day"],[6,19,"Juneteenth"],[6,19,"Juneteenth National Independence Day"],[6,21,"Father’s Day","民俗/纪念"],[7,3,"Independence Day (substitute day)"],[7,3,"Independence Day"],[7,4,"Independence Day"],[9,7,"Labor Day"],[10,12,"Columbus Day"],[10,12,"Indigenous Peoples' Day"],[10,31,"Halloween","民俗/纪念"],[11,11,"Veterans Day"],[11,26,"Thanksgiving Day"],[11,27,"Day after Thanksgiving Day","民俗/纪念"],[12,24,"Christmas Eve","地区/宗教"],[12,25,"Christmas Day"],[12,31,"New Year’s Eve","民俗/纪念"]],"UY":[[1,1,"Año Nuevo"],[1,6,"Día de los Reyes Magos","民俗/纪念"],[1,6,"Día de los Niños","Children's Day"],[2,16,"Carnaval","民俗/纪念"],[2,17,"Carnaval","民俗/纪念"],[3,30,"Semana de Turismo","民俗/纪念"],[4,2,"Jueves Santo"],[4,2,"Semana de Turismo","Maundy Thursday"],[4,3,"Viernes Santo"],[4,3,"Semana de Turismo","Good Friday"],[4,5,"Pascua","民俗/纪念"],[4,19,"Desembarco de los 33 Orientales","民俗/纪念"],[5,1,"Día del Trabajador"],[5,1,"Día de los Trabajadores","International Workers' Day"],[5,18,"Batalla de las Piedras","民俗/纪念"],[6,19,"Natalicio de Artigas y Día del Nunca Más","民俗/纪念"],[7,18,"Día de la Constitución"],[7,18,"Jura de la Constitución","Constitution Day"],[8,25,"Día de la Independencia"],[10,12,"Día de la Raza","民俗/纪念"],[11,2,"Día de los Difuntos","民俗/纪念"],[12,24,"Nochebuena","民俗/纪念"],[12,25,"Navidad"],[12,25,"Día de la Familia","Christmas Day"],[12,31,"Fin del Año","民俗/纪念"]],"UZ":[[1,1,"Yangi yil bayrami"],[3,8,"Xalqaro xotin-qizlar kuni"],[3,9,"Xalqaro xotin-qizlar kuni (koʻchirilgan kun)"],[3,20,"Roʻza hayiti"],[3,21,"Navroʻz bayrami"],[3,23,"Navroʻz bayrami (koʻchirilgan kun)"],[5,9,"Xotira va qadrlash kuni"],[5,11,"Xotira va qadrlash kuni (koʻchirilgan kun)"],[5,27,"Qurbon hayiti"],[9,1,"Mustaqillik kuni"],[10,1,"Oʻqituvchi va murabbiylar kuni"],[12,8,"Konstitutsiya kuni"]],"VA":[[1,1,"Maria Santissima Madre di Dio"],[1,6,"Epifania del Signore"],[2,11,"Anniversario della istituzione dello Stato della Città del Vaticano"],[3,13,"Anniversario dell'Elezione del Santo Padre","Anniversary of the election of Pope Francis"],[3,19,"San Giuseppe"],[4,2,"Giovedì santo"],[4,3,"Venerdì santo"],[4,4,"Sabato santo"],[4,5,"Domenica di Pasqua"],[4,6,"Lunedì dell’Angelo"],[4,6,"Lunedì dell'Angelo","Easter Monday"],[4,7,"Martedì in Albis"],[4,23,"Onomastico del Santo Padre","Saint George"],[5,1,"San Giuseppe lavoratore"],[5,8,"Anniversario dell'Elezione del Santo Padre"],[5,14,"Ascensione"],[5,24,"Pentecoste"],[6,4,"Corpus Domini"],[6,29,"Santi Pietro e Paolo"],[8,14,"Pausa estiva"],[8,15,"Assunzione di Maria in Cielo"],[8,16,"Pausa estiva"],[9,8,"Festa della natività della madonna","Nativity of Mary"],[9,17,"San Roberto Bellarmino - Onomastico del Santo Padre"],[11,1,"Ognissanti"],[11,1,"Tutti i Santi, Ognissanti","All Saints Day"],[11,2,"Commemorazione dei fedeli defunti"],[12,8,"Immacolata Concezione"],[12,25,"Natale di Gesù"],[12,25,"Natale","Christmas Day"],[12,26,"Santo Stefano"],[12,27,"San Giovanni"],[12,31,"Ultimo dell’anno"]],"VC":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,16,"Carnival Monday"],[2,17,"Carnival Tuesday"],[3,14,"National Hero′s Day"],[3,14,"National Heroes Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,1,"Labour Day"],[5,25,"Whit Monday"],[7,6,"Carnival Monday"],[7,7,"Carnival Tuesday"],[8,1,"Emancipation Day"],[8,5,"Emancipation Day"],[10,27,"Independence Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]],"VE":[[1,1,"Año Nuevo"],[1,1,"Día de Año Nuevo","New Year's Day"],[1,6,"Día de los Reyes Magos","民俗/纪念"],[1,6,"Día de Reyes","Epiphany"],[1,14,"Día de la Divina Pastora","Feast of the Divina Pastora"],[1,15,"Día del Maestro","地区/宗教"],[2,12,"Día de la Juventud","Youth Day"],[2,16,"Carnaval"],[2,17,"Carnaval"],[3,8,"Dia Internacional de la Mujer","International Women's Day"],[3,19,"San José","民俗/纪念"],[3,19,"Día de San José","Saint Joseph's Day"],[3,21,"Día del abolición de la esclavitud","Slavery Abolition Anniversary"],[3,30,"Semana Santa","民俗/纪念"],[3,31,"Aniversario del fundacion del San Cristóbal","Foundation anniversary Day of San Cristóbal, Táchira"],[4,2,"Jueves Santo"],[4,3,"Viernes Santo"],[4,5,"Pascua"],[4,19,"Declaración de la Independencia"],[4,19,"Proclamación de la Independencia","Beginning of the Independence Movement"],[5,1,"Día del Trabajador"],[5,3,"Día del Cruz del Mayo","Festival of the Crosses"],[5,10,"Día de las Madres","Mother's Day"],[5,14,"Día de la Ascención","Ascension Day"],[6,4,"Corpus Christi"],[6,21,"Día de los Padres","Father's Day"],[6,24,"Aniversario de la Batalla de Carabobo"],[6,27,"Día del Periodista y aniversario de la instauración del Decreto de Instrucción pública gratuita y obligatoria","Journalists' Day"],[7,5,"Día de la Independencia"],[7,5,"Cinco de julio","Independence Day"],[7,19,"Dia del niño","Children's Day"],[7,24,"Natalicio de Simón Bolívar"],[7,24,"Natalicio del Libertador Simón Bolívar","Simón Bolívar's Birthday"],[7,25,"Aniversario del fundacion del Caracas","Caracas City Foundation Day"],[8,3,"Día de la Bandera","民俗/纪念"],[9,8,"Día del Virgen del Valle","Birth of the Blessed Virgin Mary"],[9,11,"Día de Nuestra Señora de Coromoto","民俗/纪念"],[9,24,"Día del Virgen de las Mercedes","Feast of the Our Lady of Mercy"],[10,12,"Día de la resistencia indígena"],[11,1,"Todos los Santos","民俗/纪念"],[11,1,"Día de Todos los Santos","All Saints' Day"],[11,2,"Día de los Difuntos","民俗/纪念"],[11,2,"Día de los fieles difuntos","All Souls' Day"],[12,8,"La inmaculada concepción","民俗/纪念"],[12,10,"Día de la Aviación Nacional","民俗/纪念"],[12,24,"Nochebuena"],[12,25,"Navidad"],[12,31,"Fin del Año"],[12,31,"Nochevieja","New Year's Eve"]],"VG":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,2,"The Anniversary of the Birth of Hamilton Lavity Stoutt"],[3,9,"Commonwealth Day"],[3,9,"Lavity Stoutt's Birthday"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[5,24,"Pentecost","民俗/纪念"],[5,25,"Whit Monday"],[6,12,"Sovereign’s Birthday"],[6,12,"Sovereign's Birthday"],[6,29,"Virgin Islands Day"],[7,1,"Virgin Islands Day"],[8,3,"Emancipation Monday"],[8,4,"Emancipation Tuesday"],[8,5,"Emancipation Wednesday"],[10,19,"St. Ursula’s Day"],[10,19,"Heroes and Foreparents Day"],[11,23,"The 1949 Great March and Restoration Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"],[12,28,"Boxing Day (substitute day)"],[12,28,"Boxing Day","St. Stephen's Day"]],"VI":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[1,6,"Three Kings Day"],[1,19,"Martin Luther King Jr. Day"],[1,19,"Martin Luther King, Jr. Day"],[2,14,"Valentine’s Day","民俗/纪念"],[2,16,"President’s Day"],[2,16,"President's Day","Presidents Day"],[3,31,"Transfer Day"],[4,2,"Maundy Thursday"],[4,2,"Holy Thursday","Maundy Thursday"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,15,"Tax Day","民俗/纪念"],[4,22,"Administrative Professionals Day","民俗/纪念"],[5,10,"Mother’s Day","民俗/纪念"],[5,25,"Memorial Day"],[6,19,"Juneteenth"],[6,19,"Juneteenth National Independence Day"],[6,21,"Father’s Day","民俗/纪念"],[7,3,"Emancipation Day"],[7,3,"Independence Day (substitute day)"],[7,3,"Independence Day"],[7,4,"Independence Day"],[7,27,"Hurricane Supplication Day"],[9,7,"Labour Day"],[9,7,"Labor Day","Labour Day"],[10,12,"Virgin Islands–Puerto Rico Friendship Day"],[10,12,"Virgin Islands–Puerto Rico Friendship Day & Columbus Day","Columbus Day"],[10,25,"Hurricane Thanksgiving","民俗/纪念"],[10,31,"Halloween","民俗/纪念"],[11,11,"Veterans Day"],[11,26,"Thanksgiving Day"],[11,27,"Day after Thanksgiving Day"],[12,24,"Christmas Eve","地区/宗教"],[12,25,"Christmas Day"],[12,26,"Second Day of Christmas","St. Stephen's Day"],[12,31,"New Year’s Eve","民俗/纪念"]],"VN":[[1,1,"Tết Dương lịch"],[1,9,"Ngày truyền thống học sinh, sinh viên Việt Nam","民俗/纪念"],[2,3,"Ngày thành lập Đảng Cộng sản Việt Nam","民俗/纪念"],[2,10,"Tết ông Công, ông Táo","民俗/纪念"],[2,16,"Kỳ nghỉ tết Nguyên đán"],[2,16,"Giao thừa tết Nguyên đán","民俗/纪念"],[2,17,"Tết Nguyên đán"],[2,21,"Chiến thắng Ngọc Hồi – Đống Đa","民俗/纪念"],[2,27,"Ngày Thầy thuốc Việt Nam","民俗/纪念"],[3,3,"Tết Nguyên tiêu","民俗/纪念"],[3,8,"Ngày Quốc tế Phụ nữ","民俗/纪念"],[3,26,"Ngày thành lập Đoàn TNCS Hồ Chí Minh","民俗/纪念"],[3,27,"Ngày Thể thao Việt Nam","民俗/纪念"],[4,5,"Ngày bắt đầu tiết Thanh minh","民俗/纪念"],[4,19,"Tết Hàn thực","民俗/纪念"],[4,21,"Ngày Sách và Văn hóa đọc Việt Nam","民俗/纪念"],[4,26,"Giỗ Tổ Hùng Vương"],[4,30,"Ngày Giải phóng miền Nam, thống nhất đất nước"],[5,1,"Ngày Quốc tế Lao động"],[5,7,"Ngày Chiến thắng Điện Biên Phủ","民俗/纪念"],[5,19,"Ngày sinh Chủ tịch Hồ Chí Minh","民俗/纪念"],[5,31,"Đại lễ Phật đản","民俗/纪念"],[6,1,"Ngày Quốc tế Thiếu nhi","民俗/纪念"],[6,19,"Tết Đoan ngọ","民俗/纪念"],[6,21,"Ngày Báo chí cách mạng Việt Nam","民俗/纪念"],[6,28,"Ngày Gia đình Việt Nam","民俗/纪念"],[7,27,"Ngày Thương binh – Liệt sĩ","民俗/纪念"],[7,28,"Ngày thành lập Công đoàn Việt Nam","民俗/纪念"],[8,19,"Ngày Cách mạng tháng Tám","民俗/纪念"],[8,27,"Rằm tháng Bảy – Lễ Vu lan","民俗/纪念"],[9,2,"Ngày Quốc khánh"],[9,2,"Quốc khánh","National Day"],[9,25,"Tết Trung thu","民俗/纪念"],[10,2,"Ngày Khuyến học Việt Nam","民俗/纪念"],[10,10,"Ngày Giải phóng Thủ đô","民俗/纪念"],[10,13,"Ngày Doanh nhân Việt Nam","民俗/纪念"],[10,20,"Ngày Phụ nữ Việt Nam","民俗/纪念"],[11,9,"Ngày Pháp luật Việt Nam","民俗/纪念"],[11,18,"Ngày hội Đại đoàn kết toàn dân tộc","民俗/纪念"],[11,20,"Ngày Nhà giáo Việt Nam","民俗/纪念"],[11,23,"Ngày Di sản văn hóa Việt Nam","民俗/纪念"],[11,24,"Ngày Văn hóa Việt Nam"],[12,22,"Ngày thành lập Quân đội nhân dân Việt Nam / Ngày hội Quốc phòng toàn dân","民俗/纪念"],[12,26,"Ngày Dân số Việt Nam","民俗/纪念"]],"VU":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[2,21,"Mémoire du père de l'indépendance Rév. Dr. W.H. Lini"],[2,21,"Father Walter Lini Day"],[2,22,"Jour férié légaux"],[3,5,"Fête des chefs coutumiers"],[3,5,"Custom Chief's Day"],[4,3,"Vendredi saint"],[4,3,"Good Friday"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[7,24,"Journée Mondiale des Enfants"],[7,24,"Children's Day"],[7,30,"Jour de l’Indépendance"],[7,30,"Independence Day"],[8,15,"Assomption"],[8,15,"Assumption Day"],[8,16,"Jour férié légaux"],[10,5,"Constitution Day"],[10,29,"Jour de l'Unité"],[11,29,"National Unity Day"],[12,25,"Noël"],[12,25,"Christmas Day"],[12,26,"Fête de Famille"],[12,26,"Family Day"],[12,27,"Jour férié légaux"]],"WF":[[1,1,"Nouvel An"],[1,1,"New Year's Day"],[4,6,"Lundi de Pâques"],[4,6,"Easter Monday"],[4,28,"Fête de Saint Pierre-Chanel"],[4,28,"Saint Pierre-Chanel Day"],[5,1,"Fête du travail"],[5,1,"Labour Day"],[5,8,"Fête de la Victoire 1945"],[5,8,"Victory Day"],[5,14,"Ascension"],[5,14,"Ascension Day"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,25,"Whit Monday"],[5,31,"Fête des Mères","民俗/纪念"],[6,29,"Saint Pierre et Paul"],[6,29,"Saints Peter and Paul"],[7,14,"Fête Nationale de la France"],[7,14,"Bastille Day"],[7,29,"Fête du Territoire"],[7,29,"Territory Day"],[8,15,"Assomption"],[8,15,"Assumption Day"],[11,1,"Toussaint"],[11,1,"All Saints' Day"],[11,11,"Armistice 1918"],[11,11,"Armistice Day"],[12,25,"Noël"],[12,25,"Christmas Day"]],"WS":[[1,1,"New Year's Day"],[1,2,"New Year's Day"],[4,3,"Good Friday"],[4,4,"Holy Saturday"],[4,6,"Easter Monday"],[5,11,"Mother's Day"],[6,1,"Independence Day"],[8,10,"Father's Day"],[10,12,"Lotu a Tamaiti"],[12,25,"Christmas Day"],[12,26,"Boxing Day","St. Stephen's Day"]],"XK":[[1,1,"Viti i Ri"],[1,7,"Krishtlindjet Ortodokse"],[2,17,"Dita e Pavarësisë"],[3,20,"Fitër Bajrami"],[4,5,"Pashkët Katolike"],[4,9,"Dita e Kushtetutës"],[4,12,"Pashkët Ortodokse"],[5,1,"Dita Ndërkombëtare e Punonjësve"],[5,9,"Dita e Evropës"],[5,27,"Kurban Bajrami"],[12,25,"Krishtlindja"]],"YE":[[2,5,"اليوم الوطني للجمهورية اليمنية","Unity Day"],[5,1,"عيد العمال","Labour Day"],[9,26,"ثورة 26 سبتمبر المجيدة","Revolution Day"],[10,14,"ثورة 14 أكتوبر المجيدة","Liberation Day"],[11,30,"عيد الجلاء","Independence Day"]],"YT":[[1,1,"Nouvel An"],[4,6,"Lundi de Pâques"],[4,27,"Abolition de l’esclavage"],[5,1,"Fête du travail"],[5,8,"Fête de la Victoire 1945"],[5,14,"Ascension"],[5,24,"Pentecôte","民俗/纪念"],[5,25,"Lundi de Pentecôte"],[5,31,"Fête des Mères","民俗/纪念"],[7,14,"Fête Nationale de la France"],[8,15,"Assomption"],[11,1,"Toussaint"],[11,11,"Armistice 1918"],[12,25,"Noël"]],"ZA":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,21,"Human Rights Day"],[4,3,"Good Friday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Family Day"],[4,27,"Freedom Day"],[5,1,"Workers’ Day"],[5,1,"Workers' Day"],[5,10,"Mother’s Day","民俗/纪念"],[6,16,"Youth Day"],[6,21,"Father’s Day","民俗/纪念"],[7,18,"Nelson Mandela Day","民俗/纪念"],[8,9,"National Women’s Day"],[8,10,"Public Holiday"],[8,10,"National Women's Day"],[9,24,"Heritage Day"],[11,4,"Election Day"],[12,16,"Day of Reconciliation"],[12,25,"Christmas Day"],[12,26,"Day of Goodwill"],[12,26,"St. Stephen's Day","Day of Goodwill"]],"ZM":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[3,9,"Women’s Day"],[3,9,"International Women's Day"],[3,12,"Youth Day"],[4,3,"Good Friday"],[4,4,"Easter Saturday","Holy Saturday"],[4,5,"Easter Sunday"],[4,6,"Easter Monday"],[4,28,"Kenneth Kaunda Day"],[4,28,"Kenneth Kaunda's Birthday"],[5,1,"Labour Day"],[5,25,"African Freedom Day"],[5,25,"Africa Freedom Day","African Freedom Day"],[7,6,"Heroes’ Day"],[7,6,"Heroes' Day"],[7,7,"Unity Day"],[8,3,"Farmers’ Day"],[8,3,"Farmers' Day"],[10,18,"National Day of Prayers"],[10,19,"National Day of Prayers (substitute day)"],[10,19,"National Day of Prayer"],[10,24,"Independence Day"],[10,26,"Independence Day"],[12,25,"Christmas Day"]],"ZW":[[1,1,"New Year’s Day"],[1,1,"New Year's Day"],[2,21,"Robert Mugabe National Youth Day"],[4,3,"Good Friday"],[4,4,"Easter Saturday","Holy Saturday"],[4,5,"Easter Sunday","民俗/纪念"],[4,6,"Easter Monday"],[4,18,"Independence Day"],[5,1,"Labour Day"],[5,1,"Worker's Day"],[5,10,"Mother’s Day","民俗/纪念"],[5,25,"Africa Day"],[6,21,"Father’s Day","民俗/纪念"],[8,10,"Heroes’ Day"],[8,10,"Heroes' Day"],[8,11,"Defence Forces Day"],[12,22,"Unity Day"],[12,25,"Christmas Day"],[12,26,"Boxing Day"]]};
// 全量国家/地区元数据：[code, zhName, enName]
const WORLD_COUNTRIES_META = [["AD","安道尔","Andorra"],["AE","阿拉伯联合酋长国","United Arab Emirates"],["AG","安提瓜和巴布达","Antigua & Barbuda"],["AI","安圭拉","Anguilla"],["AL","阿尔巴尼亚","Albania"],["AM","亚美尼亚","Armenia"],["AO","安哥拉","Angola"],["AR","阿根廷","Argentina"],["AS","美属萨摩亚","American Samoa"],["AT","奥地利","Austria"],["AU","澳大利亚","Australia"],["AW","阿鲁巴","Aruba"],["AX","奥兰群岛","Åland Islands"],["AZ","阿塞拜疆","Azerbaijan"],["BA","波斯尼亚和黑塞哥维那","Bosnia & Herzegovina"],["BB","巴巴多斯","Barbados"],["BD","孟加拉国","Bangladesh"],["BE","比利时","Belgium"],["BF","布基纳法索","Burkina Faso"],["BG","保加利亚","Bulgaria"],["BH","巴林","Bahrain"],["BI","布隆迪","Burundi"],["BJ","贝宁","Benin"],["BL","圣巴泰勒米","St. Barthélemy"],["BM","百慕大","Bermuda"],["BN","文莱","Brunei"],["BO","玻利维亚","Bolivia"],["BQ","荷属加勒比区","Caribbean Netherlands"],["BR","巴西","Brazil"],["BS","巴哈马","Bahamas"],["BW","博茨瓦纳","Botswana"],["BY","白俄罗斯","Belarus"],["BZ","伯利兹","Belize"],["CA","加拿大","Canada"],["CC","科科斯（基林）群岛","Cocos (Keeling) Islands"],["CD","刚果（金）","Congo - Kinshasa"],["CF","中非共和国","Central African Republic"],["CG","刚果（布）","Congo - Brazzaville"],["CH","瑞士","Switzerland"],["CI","科特迪瓦","Côte d’Ivoire"],["CK","库克群岛","Cook Islands"],["CL","智利","Chile"],["CM","喀麦隆","Cameroon"],["CN","中国","China"],["CO","哥伦比亚","Colombia"],["CR","哥斯达黎加","Costa Rica"],["CU","古巴","Cuba"],["CV","佛得角","Cape Verde"],["CW","库拉索","Curaçao"],["CX","圣诞岛","Christmas Island"],["CY","塞浦路斯","Cyprus"],["CZ","捷克","Czechia"],["DE","德国","Germany"],["DJ","吉布提","Djibouti"],["DK","丹麦","Denmark"],["DM","多米尼克","Dominica"],["DO","多米尼加共和国","Dominican Republic"],["DZ","阿尔及利亚","Algeria"],["EC","厄瓜多尔","Ecuador"],["EE","爱沙尼亚","Estonia"],["EG","埃及","Egypt"],["EH","西撒哈拉","Western Sahara"],["ER","厄立特里亚","Eritrea"],["ES","西班牙","Spain"],["ET","埃塞俄比亚","Ethiopia"],["FI","芬兰","Finland"],["FJ","斐济","Fiji"],["FK","福克兰群岛","Falkland Islands"],["FM","密克罗尼西亚","Micronesia"],["FO","法罗群岛","Faroe Islands"],["FR","法国","France"],["GA","加蓬","Gabon"],["GB","英国","United Kingdom"],["GD","格林纳达","Grenada"],["GE","格鲁吉亚","Georgia"],["GF","法属圭亚那","French Guiana"],["GG","根西岛","Guernsey"],["GH","加纳","Ghana"],["GI","直布罗陀","Gibraltar"],["GL","格陵兰","Greenland"],["GM","冈比亚","Gambia"],["GN","几内亚","Guinea"],["GP","瓜德罗普","Guadeloupe"],["GQ","赤道几内亚","Equatorial Guinea"],["GR","希腊","Greece"],["GT","危地马拉","Guatemala"],["GU","关岛","Guam"],["GW","几内亚比绍","Guinea-Bissau"],["GY","圭亚那","Guyana"],["HK","中国香港特别行政区","Hong Kong SAR China"],["HN","洪都拉斯","Honduras"],["HR","克罗地亚","Croatia"],["HT","海地","Haiti"],["HU","匈牙利","Hungary"],["IC","加纳利群岛","Canary Islands"],["ID","印度尼西亚","Indonesia"],["IE","爱尔兰","Ireland"],["IL","以色列","Israel"],["IM","马恩岛","Isle of Man"],["IN","印度","India"],["IQ","伊拉克","Iraq"],["IR","伊朗","Iran"],["IS","冰岛","Iceland"],["IT","意大利","Italy"],["JE","泽西岛","Jersey"],["JM","牙买加","Jamaica"],["JP","日本","Japan"],["KE","肯尼亚","Kenya"],["KH","柬埔寨","Cambodia"],["KI","基里巴斯","Kiribati"],["KM","科摩罗","Comoros"],["KN","圣基茨和尼维斯","St. Kitts & Nevis"],["KR","韩国","South Korea"],["KY","开曼群岛","Cayman Islands"],["KZ","哈萨克斯坦","Kazakhstan"],["LC","圣卢西亚","St. Lucia"],["LI","列支敦士登","Liechtenstein"],["LK","斯里兰卡","Sri Lanka"],["LR","利比里亚","Liberia"],["LS","莱索托","Lesotho"],["LT","立陶宛","Lithuania"],["LU","卢森堡","Luxembourg"],["LV","拉脱维亚","Latvia"],["LY","利比亚","Libya"],["MA","摩洛哥","Morocco"],["MC","摩纳哥","Monaco"],["MD","摩尔多瓦","Moldova"],["ME","黑山","Montenegro"],["MF","法属圣马丁","St. Martin"],["MG","马达加斯加","Madagascar"],["MH","马绍尔群岛","Marshall Islands"],["MK","北马其顿","North Macedonia"],["ML","马里","Mali"],["MN","蒙古","Mongolia"],["MP","北马里亚纳群岛","Northern Mariana Islands"],["MQ","马提尼克","Martinique"],["MR","毛里塔尼亚","Mauritania"],["MS","蒙特塞拉特","Montserrat"],["MT","马耳他","Malta"],["MU","毛里求斯","Mauritius"],["MW","马拉维","Malawi"],["MX","墨西哥","Mexico"],["MY","马来西亚","Malaysia"],["MZ","莫桑比克","Mozambique"],["NA","纳米比亚","Namibia"],["NC","新喀里多尼亚","New Caledonia"],["NE","尼日尔","Niger"],["NF","诺福克岛","Norfolk Island"],["NG","尼日利亚","Nigeria"],["NI","尼加拉瓜","Nicaragua"],["NL","荷兰","Netherlands"],["NO","挪威","Norway"],["NR","瑙鲁","Nauru"],["NU","纽埃","Niue"],["NZ","新西兰","New Zealand"],["PA","巴拿马","Panama"],["PE","秘鲁","Peru"],["PF","法属波利尼西亚","French Polynesia"],["PG","巴布亚新几内亚","Papua New Guinea"],["PH","菲律宾","Philippines"],["PK","巴基斯坦","Pakistan"],["PL","波兰","Poland"],["PM","圣皮埃尔和密克隆群岛","St. Pierre & Miquelon"],["PN","皮特凯恩群岛","Pitcairn Islands"],["PR","波多黎各","Puerto Rico"],["PT","葡萄牙","Portugal"],["PW","帕劳","Palau"],["PY","巴拉圭","Paraguay"],["RE","留尼汪","Réunion"],["RO","罗马尼亚","Romania"],["RS","塞尔维亚","Serbia"],["RU","俄罗斯","Russia"],["RW","卢旺达","Rwanda"],["SA","沙特阿拉伯","Saudi Arabia"],["SB","所罗门群岛","Solomon Islands"],["SC","塞舌尔","Seychelles"],["SD","苏丹","Sudan"],["SE","瑞典","Sweden"],["SG","新加坡","Singapore"],["SH","圣赫勒拿","St. Helena"],["SI","斯洛文尼亚","Slovenia"],["SJ","斯瓦尔巴和扬马延","Svalbard & Jan Mayen"],["SK","斯洛伐克","Slovakia"],["SL","塞拉利昂","Sierra Leone"],["SM","圣马力诺","San Marino"],["SN","塞内加尔","Senegal"],["SO","索马里","Somalia"],["SR","苏里南","Suriname"],["SS","南苏丹","South Sudan"],["ST","圣多美和普林西比","São Tomé & Príncipe"],["SV","萨尔瓦多","El Salvador"],["SX","荷属圣马丁","Sint Maarten"],["SY","叙利亚","Syria"],["SZ","斯威士兰","Eswatini"],["TC","特克斯和凯科斯群岛","Turks & Caicos Islands"],["TD","乍得","Chad"],["TG","多哥","Togo"],["TH","泰国","Thailand"],["TK","托克劳","Tokelau"],["TN","突尼斯","Tunisia"],["TO","汤加","Tonga"],["TR","土耳其","Türkiye"],["TT","特立尼达和多巴哥","Trinidad & Tobago"],["TV","图瓦卢","Tuvalu"],["TW","台湾","Taiwan"],["TZ","坦桑尼亚","Tanzania"],["UA","乌克兰","Ukraine"],["UG","乌干达","Uganda"],["US","美国","United States"],["UY","乌拉圭","Uruguay"],["UZ","乌兹别克斯坦","Uzbekistan"],["VA","梵蒂冈","Vatican City"],["VC","圣文森特和格林纳丁斯","St. Vincent & Grenadines"],["VE","委内瑞拉","Venezuela"],["VG","英属维尔京群岛","British Virgin Islands"],["VI","美属维尔京群岛","U.S. Virgin Islands"],["VN","越南","Vietnam"],["VU","瓦努阿图","Vanuatu"],["WF","瓦利斯和富图纳","Wallis & Futuna"],["WS","萨摩亚","Samoa"],["XK","科索沃","Kosovo"],["YE","也门","Yemen"],["YT","马约特","Mayotte"],["ZA","南非","South Africa"],["ZM","赞比亚","Zambia"],["ZW","津巴布韦","Zimbabwe"]];
// 中国 2020-2035 精确动态农历传统节日表（由 lunar-javascript 精确推算）：[month, day, name, days, note]
const CN_LUNAR_BY_YEAR = {"2020":[[1,2,"腊八节",1,"腊月初八腊八粥暖冬"],[1,17,"小年",1,"腊月廿三祭灶扫尘"],[1,24,"除夕",1,"年夜饭与守岁"],[1,25,"春节",3,"农历正月初一，新春团圆"],[2,8,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[2,24,"龙抬头",1,"二月二春耕启幕"],[3,8,"花朝节",1,"百花生日、踏青赏红"],[3,26,"上巳节",1,"三月三踏青祓禊"],[4,4,"清明节",1,"春祭踏青、柳色新青"],[6,25,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,25,"七夕节",1,"七月初七乞巧望星"],[9,2,"中元节",1,"七月十五河灯寄思"],[10,1,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,25,"重阳节",1,"九月初九登高赏菊"],[11,15,"寒衣节",1,"十月初一送寒衣"],[11,29,"下元节",1,"十月十五水官解厄"],[12,21,"冬至",1,"冬至大如年，数九寒天起"]],"2021":[[1,20,"腊八节",1,"腊月初八腊八粥暖冬"],[2,4,"小年",1,"腊月廿三祭灶扫尘"],[2,11,"除夕",1,"年夜饭与守岁"],[2,12,"春节",3,"农历正月初一，新春团圆"],[2,26,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,14,"龙抬头",1,"二月二春耕启幕"],[3,27,"花朝节",1,"百花生日、踏青赏红"],[4,4,"清明节",1,"春祭踏青、柳色新青"],[4,14,"上巳节",1,"三月三踏青祓禊"],[6,14,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,14,"七夕节",1,"七月初七乞巧望星"],[8,22,"中元节",1,"七月十五河灯寄思"],[9,21,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,14,"重阳节",1,"九月初九登高赏菊"],[11,5,"寒衣节",1,"十月初一送寒衣"],[11,19,"下元节",1,"十月十五水官解厄"],[12,21,"冬至",1,"冬至大如年，数九寒天起"]],"2022":[[1,10,"腊八节",1,"腊月初八腊八粥暖冬"],[1,25,"小年",1,"腊月廿三祭灶扫尘"],[1,31,"除夕",1,"年夜饭与守岁"],[2,1,"春节",3,"农历正月初一，新春团圆"],[2,15,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,4,"龙抬头",1,"二月二春耕启幕"],[3,17,"花朝节",1,"百花生日、踏青赏红"],[4,3,"上巳节",1,"三月三踏青祓禊"],[4,5,"清明节",1,"春祭踏青、柳色新青"],[6,3,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,4,"七夕节",1,"七月初七乞巧望星"],[8,12,"中元节",1,"七月十五河灯寄思"],[9,10,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,4,"重阳节",1,"九月初九登高赏菊"],[10,25,"寒衣节",1,"十月初一送寒衣"],[11,8,"下元节",1,"十月十五水官解厄"],[12,22,"冬至",1,"冬至大如年，数九寒天起"],[12,30,"腊八节",1,"腊月初八腊八粥暖冬"]],"2023":[[1,14,"小年",1,"腊月廿三祭灶扫尘"],[1,21,"除夕",1,"年夜饭与守岁"],[1,22,"春节",3,"农历正月初一，新春团圆"],[2,5,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[2,21,"龙抬头",1,"二月二春耕启幕"],[3,6,"花朝节",1,"百花生日、踏青赏红"],[4,5,"清明节",1,"春祭踏青、柳色新青"],[4,22,"上巳节",1,"三月三踏青祓禊"],[6,22,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,22,"七夕节",1,"七月初七乞巧望星"],[8,30,"中元节",1,"七月十五河灯寄思"],[9,29,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,23,"重阳节",1,"九月初九登高赏菊"],[11,13,"寒衣节",1,"十月初一送寒衣"],[11,27,"下元节",1,"十月十五水官解厄"],[12,22,"冬至",1,"冬至大如年，数九寒天起"]],"2024":[[1,18,"腊八节",1,"腊月初八腊八粥暖冬"],[2,2,"小年",1,"腊月廿三祭灶扫尘"],[2,9,"除夕",1,"年夜饭与守岁"],[2,10,"春节",3,"农历正月初一，新春团圆"],[2,24,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,11,"龙抬头",1,"二月二春耕启幕"],[3,24,"花朝节",1,"百花生日、踏青赏红"],[4,4,"清明节",1,"春祭踏青、柳色新青"],[4,11,"上巳节",1,"三月三踏青祓禊"],[6,10,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,10,"七夕节",1,"七月初七乞巧望星"],[8,18,"中元节",1,"七月十五河灯寄思"],[9,17,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,11,"重阳节",1,"九月初九登高赏菊"],[11,1,"寒衣节",1,"十月初一送寒衣"],[11,15,"下元节",1,"十月十五水官解厄"],[12,21,"冬至",1,"冬至大如年，数九寒天起"]],"2025":[[1,7,"腊八节",1,"腊月初八腊八粥暖冬"],[1,22,"小年",1,"腊月廿三祭灶扫尘"],[1,28,"除夕",1,"年夜饭与守岁"],[1,29,"春节",3,"农历正月初一，新春团圆"],[2,12,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,1,"龙抬头",1,"二月二春耕启幕"],[3,14,"花朝节",1,"百花生日、踏青赏红"],[3,31,"上巳节",1,"三月三踏青祓禊"],[4,4,"清明节",1,"春祭踏青、柳色新青"],[5,31,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,29,"七夕节",1,"七月初七乞巧望星"],[9,6,"中元节",1,"七月十五河灯寄思"],[10,6,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,29,"重阳节",1,"九月初九登高赏菊"],[11,20,"寒衣节",1,"十月初一送寒衣"],[12,4,"下元节",1,"十月十五水官解厄"],[12,21,"冬至",1,"冬至大如年，数九寒天起"]],"2026":[[1,26,"腊八节",1,"腊月初八腊八粥暖冬"],[2,10,"小年",1,"腊月廿三祭灶扫尘"],[2,16,"除夕",1,"年夜饭与守岁"],[2,17,"春节",3,"农历正月初一，新春团圆"],[3,3,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,20,"龙抬头",1,"二月二春耕启幕"],[4,2,"花朝节",1,"百花生日、踏青赏红"],[4,5,"清明节",1,"春祭踏青、柳色新青"],[4,19,"上巳节",1,"三月三踏青祓禊"],[6,19,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,19,"七夕节",1,"七月初七乞巧望星"],[8,27,"中元节",1,"七月十五河灯寄思"],[9,25,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,18,"重阳节",1,"九月初九登高赏菊"],[11,9,"寒衣节",1,"十月初一送寒衣"],[11,23,"下元节",1,"十月十五水官解厄"],[12,22,"冬至",1,"冬至大如年，数九寒天起"]],"2027":[[1,15,"腊八节",1,"腊月初八腊八粥暖冬"],[1,30,"小年",1,"腊月廿三祭灶扫尘"],[2,5,"除夕",1,"年夜饭与守岁"],[2,6,"春节",3,"农历正月初一，新春团圆"],[2,20,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,9,"龙抬头",1,"二月二春耕启幕"],[3,22,"花朝节",1,"百花生日、踏青赏红"],[4,5,"清明节",1,"春祭踏青、柳色新青"],[4,9,"上巳节",1,"三月三踏青祓禊"],[6,9,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,8,"七夕节",1,"七月初七乞巧望星"],[8,16,"中元节",1,"七月十五河灯寄思"],[9,15,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,8,"重阳节",1,"九月初九登高赏菊"],[10,29,"寒衣节",1,"十月初一送寒衣"],[11,12,"下元节",1,"十月十五水官解厄"],[12,22,"冬至",1,"冬至大如年，数九寒天起"]],"2028":[[1,4,"腊八节",1,"腊月初八腊八粥暖冬"],[1,19,"小年",1,"腊月廿三祭灶扫尘"],[1,25,"除夕",1,"年夜饭与守岁"],[1,26,"春节",3,"农历正月初一，新春团圆"],[2,9,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[2,26,"龙抬头",1,"二月二春耕启幕"],[3,10,"花朝节",1,"百花生日、踏青赏红"],[3,28,"上巳节",1,"三月三踏青祓禊"],[4,4,"清明节",1,"春祭踏青、柳色新青"],[5,28,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,26,"七夕节",1,"七月初七乞巧望星"],[9,3,"中元节",1,"七月十五河灯寄思"],[10,3,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,26,"重阳节",1,"九月初九登高赏菊"],[11,16,"寒衣节",1,"十月初一送寒衣"],[11,30,"下元节",1,"十月十五水官解厄"],[12,21,"冬至",1,"冬至大如年，数九寒天起"]],"2029":[[1,22,"腊八节",1,"腊月初八腊八粥暖冬"],[2,6,"小年",1,"腊月廿三祭灶扫尘"],[2,12,"除夕",1,"年夜饭与守岁"],[2,13,"春节",3,"农历正月初一，新春团圆"],[2,27,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,16,"龙抬头",1,"二月二春耕启幕"],[3,29,"花朝节",1,"百花生日、踏青赏红"],[4,4,"清明节",1,"春祭踏青、柳色新青"],[4,16,"上巳节",1,"三月三踏青祓禊"],[6,16,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,16,"七夕节",1,"七月初七乞巧望星"],[8,24,"中元节",1,"七月十五河灯寄思"],[9,22,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,16,"重阳节",1,"九月初九登高赏菊"],[11,6,"寒衣节",1,"十月初一送寒衣"],[11,20,"下元节",1,"十月十五水官解厄"],[12,21,"冬至",1,"冬至大如年，数九寒天起"]],"2030":[[1,11,"腊八节",1,"腊月初八腊八粥暖冬"],[1,26,"小年",1,"腊月廿三祭灶扫尘"],[2,2,"除夕",1,"年夜饭与守岁"],[2,3,"春节",3,"农历正月初一，新春团圆"],[2,17,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,5,"龙抬头",1,"二月二春耕启幕"],[3,18,"花朝节",1,"百花生日、踏青赏红"],[4,5,"清明节",1,"春祭踏青、柳色新青"],[4,5,"上巳节",1,"三月三踏青祓禊"],[6,5,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,5,"七夕节",1,"七月初七乞巧望星"],[8,13,"中元节",1,"七月十五河灯寄思"],[9,12,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,5,"重阳节",1,"九月初九登高赏菊"],[10,27,"寒衣节",1,"十月初一送寒衣"],[11,10,"下元节",1,"十月十五水官解厄"],[12,22,"冬至",1,"冬至大如年，数九寒天起"]],"2031":[[1,1,"腊八节",1,"腊月初八腊八粥暖冬"],[1,16,"小年",1,"腊月廿三祭灶扫尘"],[1,22,"除夕",1,"年夜饭与守岁"],[1,23,"春节",3,"农历正月初一，新春团圆"],[2,6,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[2,22,"龙抬头",1,"二月二春耕启幕"],[3,7,"花朝节",1,"百花生日、踏青赏红"],[3,25,"上巳节",1,"三月三踏青祓禊"],[4,5,"清明节",1,"春祭踏青、柳色新青"],[6,24,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,24,"七夕节",1,"七月初七乞巧望星"],[9,1,"中元节",1,"七月十五河灯寄思"],[10,1,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,24,"重阳节",1,"九月初九登高赏菊"],[11,15,"寒衣节",1,"十月初一送寒衣"],[11,29,"下元节",1,"十月十五水官解厄"],[12,22,"冬至",1,"冬至大如年，数九寒天起"]],"2032":[[1,20,"腊八节",1,"腊月初八腊八粥暖冬"],[2,4,"小年",1,"腊月廿三祭灶扫尘"],[2,10,"除夕",1,"年夜饭与守岁"],[2,11,"春节",3,"农历正月初一，新春团圆"],[2,25,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,13,"龙抬头",1,"二月二春耕启幕"],[3,26,"花朝节",1,"百花生日、踏青赏红"],[4,4,"清明节",1,"春祭踏青、柳色新青"],[4,12,"上巳节",1,"三月三踏青祓禊"],[6,12,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,12,"七夕节",1,"七月初七乞巧望星"],[8,20,"中元节",1,"七月十五河灯寄思"],[9,19,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,12,"重阳节",1,"九月初九登高赏菊"],[11,3,"寒衣节",1,"十月初一送寒衣"],[11,17,"下元节",1,"十月十五水官解厄"],[12,21,"冬至",1,"冬至大如年，数九寒天起"]],"2033":[[1,8,"腊八节",1,"腊月初八腊八粥暖冬"],[1,23,"小年",1,"腊月廿三祭灶扫尘"],[1,30,"除夕",1,"年夜饭与守岁"],[1,31,"春节",3,"农历正月初一，新春团圆"],[2,14,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,2,"龙抬头",1,"二月二春耕启幕"],[3,15,"花朝节",1,"百花生日、踏青赏红"],[4,2,"上巳节",1,"三月三踏青祓禊"],[4,4,"清明节",1,"春祭踏青、柳色新青"],[6,1,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,1,"七夕节",1,"七月初七乞巧望星"],[8,9,"中元节",1,"七月十五河灯寄思"],[9,8,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,1,"重阳节",1,"九月初九登高赏菊"],[10,23,"寒衣节",1,"十月初一送寒衣"],[11,6,"下元节",1,"十月十五水官解厄"],[12,21,"冬至",1,"冬至大如年，数九寒天起"]],"2034":[[1,27,"腊八节",1,"腊月初八腊八粥暖冬"],[2,11,"小年",1,"腊月廿三祭灶扫尘"],[2,18,"除夕",1,"年夜饭与守岁"],[2,19,"春节",3,"农历正月初一，新春团圆"],[3,5,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,21,"龙抬头",1,"二月二春耕启幕"],[4,3,"花朝节",1,"百花生日、踏青赏红"],[4,5,"清明节",1,"春祭踏青、柳色新青"],[4,21,"上巳节",1,"三月三踏青祓禊"],[6,20,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,20,"七夕节",1,"七月初七乞巧望星"],[8,28,"中元节",1,"七月十五河灯寄思"],[9,27,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,20,"重阳节",1,"九月初九登高赏菊"],[11,11,"寒衣节",1,"十月初一送寒衣"],[11,25,"下元节",1,"十月十五水官解厄"],[12,22,"冬至",1,"冬至大如年，数九寒天起"]],"2035":[[1,16,"腊八节",1,"腊月初八腊八粥暖冬"],[1,31,"小年",1,"腊月廿三祭灶扫尘"],[2,7,"除夕",1,"年夜饭与守岁"],[2,8,"春节",3,"农历正月初一，新春团圆"],[2,22,"元宵节",1,"上元赏花灯、猜灯谜、食汤圆"],[3,11,"龙抬头",1,"二月二春耕启幕"],[3,24,"花朝节",1,"百花生日、踏青赏红"],[4,5,"清明节",1,"春祭踏青、柳色新青"],[4,10,"上巳节",1,"三月三踏青祓禊"],[6,10,"端午节",1,"五月初五赛龙舟、食粽子、悬艾草"],[8,10,"七夕节",1,"七月初七乞巧望星"],[8,18,"中元节",1,"七月十五河灯寄思"],[9,16,"中秋节",1,"八月十五团圆赏月、食月饼"],[10,9,"重阳节",1,"九月初九登高赏菊"],[10,31,"寒衣节",1,"十月初一送寒衣"],[11,14,"下元节",1,"十月十五水官解厄"],[12,22,"冬至",1,"冬至大如年，数九寒天起"]]};

// === src/core/calendar-presets.js ===
// 全球现代国家日历与节假日数据库 (基于 Nager.Date 开源 API 及内置离线预设)

const POPULAR_COUNTRIES = [
  { code: 'CN', name: '中国', en: 'China', era: '', weekdays: ['一', '二', '三', '四', '五', '六', '日'] },
  { code: 'JP', name: '日本', en: 'Japan', era: '令和', weekdays: ['月', '火', '水', '木', '金', '土', '日'] },
  { code: 'US', name: '美国', en: 'United States', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'GB', name: '英国', en: 'United Kingdom', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'KR', name: '韩国', en: 'South Korea', era: '', weekdays: ['월', '화', '수', '목', '금', '토', '일'] },
  { code: 'FR', name: '法国', en: 'France', era: '', weekdays: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] },
  { code: 'DE', name: '德国', en: 'Germany', era: '', weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] },
  { code: 'RU', name: '俄罗斯', en: 'Russia', era: '', weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] },
  { code: 'IT', name: '意大利', en: 'Italy', era: '', weekdays: ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'] },
  { code: 'CA', name: '加拿大', en: 'Canada', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'AU', name: '澳大利亚', en: 'Australia', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'ES', name: '西班牙', en: 'Spain', era: '', weekdays: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] },
  { code: 'BR', name: '巴西', en: 'Brazil', era: '', weekdays: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'] },
  { code: 'NL', name: '荷兰', en: 'Netherlands', era: '', weekdays: ['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'] },
  { code: 'CH', name: '瑞士', en: 'Switzerland', era: '', weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] },
  { code: 'SE', name: '瑞典', en: 'Sweden', era: '', weekdays: ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'] },
  { code: 'SG', name: '新加坡', en: 'Singapore', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'HK', name: '中国香港', en: 'Hong Kong', era: '', weekdays: ['一', '二', '三', '四', '五', '六', '日'] },
  { code: 'TW', name: '中国台湾', en: 'Taiwan', era: '', weekdays: ['一', '二', '三', '四', '五', '六', '日'] },
  { code: 'TH', name: '泰国', en: 'Thailand', era: '佛历', weekdays: ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'] },
  { code: 'VN', name: '越南', en: 'Vietnam', era: '', weekdays: ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] },
  { code: 'EG', name: '埃及', en: 'Egypt', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'GR', name: '希腊', en: 'Greece', era: '', weekdays: ['Δευ', 'Τρί', 'Τετ', 'Πέμ', 'Παρ', 'Σάβ', 'Κυρ'] },
  { code: 'IE', name: '爱尔兰', en: 'Ireland', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'NZ', name: '新西兰', en: 'New Zealand', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'IN', name: '印度', en: 'India', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'MY', name: '马来西亚', en: 'Malaysia', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'AE', name: '阿联酋', en: 'United Arab Emirates', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'SA', name: '沙特阿拉伯', en: 'Saudi Arabia', era: '', weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  { code: 'IL', name: '以色列', en: 'Israel', era: '', weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
];

const ALL_NAGER_COUNTRIES = (() => {
  const list = [...POPULAR_COUNTRIES];
  const seen = new Set(list.map(c => c.code));
  const extraMeta = (typeof WORLD_COUNTRIES_META !== 'undefined' && Array.isArray(WORLD_COUNTRIES_META))
    ? WORLD_COUNTRIES_META
    : [];
  for (const [code, name, en] of extraMeta) {
    if (!code || seen.has(code)) continue;
    seen.add(code);
    list.push({ code, name: name || code, en: en || code });
  }
  return list;
})();

const GLOBAL_OBSERVANCES = [
  { id: 'global-valentine', name: '情人节 (Valentine\'s Day)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
  { id: 'global-womens', name: '国际妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '' },
  { id: 'global-april-fools', name: '愚人节', type: 'festival', month: 4, day: 1, days: 1, note: '' },
  { id: 'global-earth-day', name: '世界地球日', type: 'festival', month: 4, day: 22, days: 1, note: '' },
  { id: 'global-mothers', name: '母亲节', type: 'festival', month: 5, day: 10, days: 1, note: '' },
  { id: 'global-children', name: '国际儿童节', type: 'festival', month: 6, day: 1, days: 1, note: '' },
  { id: 'global-fathers', name: '父亲节', type: 'festival', month: 6, day: 21, days: 1, note: '' },
  { id: 'global-halloween', name: '万圣夜 (Halloween)', type: 'festival', month: 10, day: 31, days: 1, note: '' },
  { id: 'global-xmas-eve', name: '平安夜', type: 'festival', month: 12, day: 24, days: 1, note: '' },
  { id: 'global-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
];

const BUILTIN_COUNTRY_HOLIDAYS = {
  CN: [
    { id: 'cn-new-year', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '新年第一天' },
    { id: 'cn-laba', name: '腊八节', type: 'festival', month: 1, day: 18, days: 1, note: '腊八粥' },
    { id: 'cn-little-ny', name: '小年', type: 'festival', month: 2, day: 2, days: 1, note: '祭灶扫尘' },
    { id: 'cn-spring-eve', name: '除夕', type: 'festival', month: 2, day: 9, days: 1, note: '年夜饭与守岁' },
    { id: 'cn-spring-festival', name: '春节', type: 'festival', month: 2, day: 10, days: 3, note: '农历新年' },
    { id: 'cn-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '玫瑰与约会' },
    { id: 'cn-lantern', name: '元宵节', type: 'festival', month: 2, day: 24, days: 1, note: '上元赏灯、猜灯谜' },
    { id: 'cn-womens-day', name: '妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '' },
    { id: 'cn-arbor', name: '植树节', type: 'festival', month: 3, day: 12, days: 1, note: '' },
    { id: 'cn-white-day', name: '白色情人节', type: 'festival', month: 3, day: 14, days: 1, note: '回礼之日' },
    { id: 'cn-april-fools', name: '愚人节', type: 'festival', month: 4, day: 1, days: 1, note: '善意玩笑' },
    { id: 'cn-qingming', name: '清明节', type: 'festival', month: 4, day: 4, days: 1, note: '春祭踏青' },
    { id: 'cn-labor-day', name: '劳动节', type: 'festival', month: 5, day: 1, days: 3, note: '五一假期' },
    { id: 'cn-youth-day', name: '青年节', type: 'festival', month: 5, day: 4, days: 1, note: '' },
    { id: 'cn-mothers-day', name: '母亲节', type: 'festival', month: 5, day: 11, days: 1, note: '' },
    { id: 'cn-520', name: '520网络情人节', type: 'festival', month: 5, day: 20, days: 1, note: '表白日' },
    { id: 'cn-childrens-day', name: '儿童节', type: 'festival', month: 6, day: 1, days: 1, note: '' },
    { id: 'cn-dragon-boat', name: '端午节', type: 'festival', month: 6, day: 10, days: 1, note: '龙舟与粽子' },
    { id: 'cn-fathers-day', name: '父亲节', type: 'festival', month: 6, day: 15, days: 1, note: '' },
    { id: 'cn-army-day', name: '建军节', type: 'festival', month: 8, day: 1, days: 1, note: '' },
    { id: 'cn-qixi', name: '七夕节', type: 'festival', month: 8, day: 10, days: 1, note: '乞巧祈愿' },
    { id: 'cn-zhongyuan', name: '中元节', type: 'festival', month: 8, day: 18, days: 1, note: '河灯寄思' },
    { id: 'cn-teachers-day', name: '教师节', type: 'festival', month: 9, day: 10, days: 1, note: '' },
    { id: 'cn-mid-autumn', name: '中秋节', type: 'festival', month: 9, day: 17, days: 1, note: '团圆望月、食月饼' },
    { id: 'cn-national-day', name: '国庆节', type: 'festival', month: 10, day: 1, days: 3, note: '国庆长假' },
    { id: 'cn-chongyang', name: '重阳节', type: 'festival', month: 10, day: 11, days: 1, note: '登高赏菊' },
    { id: 'cn-halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '南瓜灯与变装' },
    { id: 'cn-1111', name: '双十一', type: 'festival', month: 11, day: 11, days: 1, note: '购物节' },
    { id: 'cn-thanksgiving', name: '感恩节', type: 'festival', month: 11, day: 27, days: 1, note: '' },
    { id: 'cn-dongzhi', name: '冬至', type: 'festival', month: 12, day: 21, days: 1, note: '冬至大如年' },
    { id: 'cn-xmas-eve', name: '平安夜', type: 'festival', month: 12, day: 24, days: 1, note: '' },
    { id: 'cn-xmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'cn-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '零点倒数' },
  ],
  HK: [
    { id: 'hk-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'hk-cny', name: '农历新年', type: 'festival', month: 2, day: 10, days: 3, note: '花市与逗利是' },
    { id: 'hk-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'hk-lantern', name: '元宵节', type: 'festival', month: 2, day: 24, days: 1, note: '彩灯会' },
    { id: 'hk-easter', name: '复活节连假', type: 'festival', month: 4, day: 3, days: 4, note: '耶稣受难节至复活节星期一' },
    { id: 'hk-qingming', name: '清明节', type: 'festival', month: 4, day: 4, days: 1, note: '' },
    { id: 'hk-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'hk-buddha', name: '佛诞', type: 'festival', month: 5, day: 15, days: 1, note: '浴佛与长洲太平清醮' },
    { id: 'hk-dragon', name: '端午节', type: 'festival', month: 6, day: 10, days: 1, note: '国际龙舟赛' },
    { id: 'hk-hksar', name: '香港特别行政区成立纪念日', type: 'festival', month: 7, day: 1, days: 1, note: '' },
    { id: 'hk-mid-autumn', name: '中秋节', type: 'festival', month: 9, day: 17, days: 2, note: '大坑舞火龙、维园彩灯' },
    { id: 'hk-national', name: '国庆节', type: 'festival', month: 10, day: 1, days: 1, note: '维港烟花' },
    { id: 'hk-chongyang', name: '重阳节', type: 'festival', month: 10, day: 11, days: 1, note: '' },
    { id: 'hk-halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '兰桂坊狂欢' },
    { id: 'hk-dongzhi', name: '冬至', type: 'festival', month: 12, day: 21, days: 1, note: '做冬团圆' },
    { id: 'hk-xmas', name: '圣诞节与节礼日', type: 'festival', month: 12, day: 25, days: 2, note: '维港灯饰' },
    { id: 'hk-nye', name: '跨年倒数', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  TW: [
    { id: 'tw-ny', name: '元旦 / 开国纪念日', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'tw-cny', name: '农历春节', type: 'festival', month: 2, day: 9, days: 5, note: '除夕围炉至初四' },
    { id: 'tw-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'tw-lantern', name: '元宵节', type: 'festival', month: 2, day: 24, days: 1, note: '平溪天灯与灯会' },
    { id: 'tw-228', name: '和平纪念日', type: 'festival', month: 2, day: 28, days: 1, note: '' },
    { id: 'tw-children', name: '儿童节', type: 'festival', month: 4, day: 4, days: 1, note: '' },
    { id: 'tw-qingming', name: '清明节', type: 'festival', month: 4, day: 5, days: 1, note: '' },
    { id: 'tw-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'tw-mothers', name: '母亲节', type: 'festival', month: 5, day: 11, days: 1, note: '' },
    { id: 'tw-dragon', name: '端午节', type: 'festival', month: 6, day: 10, days: 1, note: '划龙舟、立蛋' },
    { id: 'tw-fathers', name: '父亲节', type: 'festival', month: 8, day: 8, days: 1, note: '八八节' },
    { id: 'tw-qixi', name: '七夕情人节', type: 'festival', month: 8, day: 10, days: 1, note: '' },
    { id: 'tw-mid-autumn', name: '中秋节', type: 'festival', month: 9, day: 17, days: 1, note: '赏月烤肉吃柚子' },
    { id: 'tw-teachers', name: '教师节', type: 'festival', month: 9, day: 28, days: 1, note: '' },
    { id: 'tw-double10', name: '双十节', type: 'festival', month: 10, day: 10, days: 1, note: '' },
    { id: 'tw-xmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'tw-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '101跨年烟火' },
  ],
  JP: [
    { id: 'jp-new-year', name: '元日', type: 'festival', month: 1, day: 1, days: 3, note: '新年初詣、おせち料理' },
    { id: 'jp-coming-of-age', name: '成人の日', type: 'festival', month: 1, day: 12, days: 1, note: '振袖成年礼' },
    { id: 'jp-setsubun', name: '節分', type: 'festival', month: 2, day: 3, days: 1, note: '撒豆驱邪、惠方卷' },
    { id: 'jp-national-founding', name: '建国記念の日', type: 'festival', month: 2, day: 11, days: 1, note: '' },
    { id: 'jp-valentine', name: 'バレンタインデー', type: 'festival', month: 2, day: 14, days: 1, note: '本命/义理巧克力' },
    { id: 'jp-emperors-birthday', name: '天皇誕生日', type: 'festival', month: 2, day: 23, days: 1, note: '' },
    { id: 'jp-hinamatsuri', name: 'ひな祭り', type: 'festival', month: 3, day: 3, days: 1, note: '桃花雏祭、女儿节' },
    { id: 'jp-white-day', name: 'ホワイトデー', type: 'festival', month: 3, day: 14, days: 1, note: '白色情人节回礼' },
    { id: 'jp-spring-equinox', name: '春分の日', type: 'festival', month: 3, day: 20, days: 1, note: '' },
    { id: 'jp-hanami', name: '花見', type: 'festival', month: 4, day: 1, days: 7, note: '春季赏樱野餐' },
    { id: 'jp-showa', name: '昭和の日', type: 'festival', month: 4, day: 29, days: 1, note: '黄金周起' },
    { id: 'jp-constitution', name: '憲法記念日', type: 'festival', month: 5, day: 3, days: 1, note: '黄金周连假' },
    { id: 'jp-greenery', name: 'みどりの日', type: 'festival', month: 5, day: 4, days: 1, note: '黄金周连假' },
    { id: 'jp-children', name: 'こどもの日', type: 'festival', month: 5, day: 5, days: 1, note: '鲤鱼旗、柏饼、菖蒲汤' },
    { id: 'jp-mothers', name: '母の日', type: 'festival', month: 5, day: 11, days: 1, note: '' },
    { id: 'jp-fathers', name: '父の日', type: 'festival', month: 6, day: 15, days: 1, note: '' },
    { id: 'jp-tanabata', name: '七夕祭', type: 'festival', month: 7, day: 7, days: 1, note: '竹枝挂短册祈愿' },
    { id: 'jp-marine-day', name: '海の日', type: 'festival', month: 7, day: 20, days: 1, note: '盛夏海滩季' },
    { id: 'jp-hanabi', name: '花火大会', type: 'festival', month: 8, day: 8, days: 1, note: '浴衣与夏夜花火' },
    { id: 'jp-mountain-day', name: '山の日', type: 'festival', month: 8, day: 11, days: 1, note: '' },
    { id: 'jp-obon', name: 'お盆', type: 'festival', month: 8, day: 13, days: 4, note: '盂兰盆连假、盆踊り' },
    { id: 'jp-tsukimi', name: '十五夜 / お月見', type: 'festival', month: 9, day: 17, days: 1, note: '赏月团子与芒草' },
    { id: 'jp-respect-aged', name: '敬老の日', type: 'festival', month: 9, day: 21, days: 1, note: '' },
    { id: 'jp-autumn-equinox', name: '秋分の日', type: 'festival', month: 9, day: 23, days: 1, note: '' },
    { id: 'jp-sports-day', name: 'スポーツの日', type: 'festival', month: 10, day: 12, days: 1, note: '运动会' },
    { id: 'jp-halloween', name: 'ハロウィン', type: 'festival', month: 10, day: 31, days: 1, note: '万圣夜变装' },
    { id: 'jp-culture-day', name: '文化の日', type: 'festival', month: 11, day: 3, days: 1, note: '学园祭与文化祭' },
    { id: 'jp-pocky', name: 'ポッキーの日', type: 'festival', month: 11, day: 11, days: 1, note: '百奇日' },
    { id: 'jp-shichigosan', name: '七五三', type: 'festival', month: 11, day: 15, days: 1, note: '神社少儿祈福' },
    { id: 'jp-labor-thanks', name: '勤労感謝の日', type: 'festival', month: 11, day: 23, days: 1, note: '' },
    { id: 'jp-toji', name: '冬至', type: 'festival', month: 12, day: 21, days: 1, note: '柚子汤与南瓜' },
    { id: 'jp-xmas-eve', name: 'クリスマスイブ', type: 'festival', month: 12, day: 24, days: 1, note: '恋人约会与圣诞蛋糕' },
    { id: 'jp-christmas', name: 'クリスマス', type: 'festival', month: 12, day: 25, days: 1, note: '圣诞节' },
    { id: 'jp-omisoka', name: '大晦日', type: 'festival', month: 12, day: 31, days: 1, note: '跨年荞麦面、除夜之钟' },
  ],
  KR: [
    { id: 'kr-ny', name: '元旦 (신정)', type: 'festival', month: 1, day: 1, days: 1, note: '新年看日出、喝年糕汤' },
    { id: 'kr-seollal', name: '春节 (설날)', type: 'festival', month: 2, day: 9, days: 3, note: '岁拜、韩服与祭祖' },
    { id: 'kr-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'kr-samil', name: '三一节 (삼일절)', type: 'festival', month: 3, day: 1, days: 1, note: '' },
    { id: 'kr-white', name: '白色情人节', type: 'festival', month: 3, day: 14, days: 1, note: '糖果回礼' },
    { id: 'kr-black', name: '黑色情人节', type: 'festival', month: 4, day: 14, days: 1, note: '单身吃炸酱面' },
    { id: 'kr-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'kr-children', name: '儿童节 (어린이날)', type: 'festival', month: 5, day: 5, days: 1, note: '' },
    { id: 'kr-parents', name: '父母节 (어버이날)', type: 'festival', month: 5, day: 8, days: 1, note: '送康乃馨' },
    { id: 'kr-rose', name: '玫瑰节', type: 'festival', month: 5, day: 14, days: 1, note: '' },
    { id: 'kr-teachers', name: '师恩日 (스승의 날)', type: 'festival', month: 5, day: 15, days: 1, note: '' },
    { id: 'kr-buddha', name: '释迦诞辰日 (부처님 오신 날)', type: 'festival', month: 5, day: 15, days: 1, note: '燃灯会' },
    { id: 'kr-memorial', name: '显忠日 (현충일)', type: 'festival', month: 6, day: 6, days: 1, note: '' },
    { id: 'kr-liberation', name: '光复节 (광복절)', type: 'festival', month: 8, day: 15, days: 1, note: '' },
    { id: 'kr-chuseok', name: '中秋节 (추석)', type: 'festival', month: 9, day: 16, days: 3, note: '松糕、返乡团圆' },
    { id: 'kr-foundation', name: '开天节 (개천절)', type: 'festival', month: 10, day: 3, days: 1, note: '' },
    { id: 'kr-hangul', name: '韩文日 (한글날)', type: 'festival', month: 10, day: 9, days: 1, note: '' },
    { id: 'kr-halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'kr-pepero', name: 'Pepero Day (빼빼로데이)', type: 'festival', month: 11, day: 11, days: 1, note: '互赠巧克力棒' },
    { id: 'kr-csat', name: '修能高考日 (수능)', type: 'festival', month: 11, day: 14, days: 1, note: '全国高考' },
    { id: 'kr-xmas', name: '圣诞节 (크리스마스)', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'kr-nye', name: '跨年夜 (제야의 종)', type: 'festival', month: 12, day: 31, days: 1, note: '普信阁敲钟' },
  ],
  FR: [
    { id: 'fr-ny', name: '元旦 (Jour de l\'An)', type: 'festival', month: 1, day: 1, days: 1, note: '香槟迎新' },
    { id: 'fr-epiphany', name: '主显节 (Épiphanie)', type: 'festival', month: 1, day: 6, days: 1, note: '分食国王饼寻瓷偶' },
    { id: 'fr-chandeleur', name: '圣烛节 (La Chandeleur)', type: 'festival', month: 2, day: 2, days: 1, note: '抛煎可丽饼' },
    { id: 'fr-valentine', name: '情人节 (Saint-Valentin)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'fr-mardi-gras', name: '忏悔星期二狂欢节 (Mardi Gras)', type: 'festival', month: 2, day: 17, days: 1, note: '尼斯狂欢与面具游行' },
    { id: 'fr-april', name: '四月鱼愚人节 (Poisson d\'Avril)', type: 'festival', month: 4, day: 1, days: 1, note: '背后贴纸鱼' },
    { id: 'fr-easter', name: '复活节 (Pâques)', type: 'festival', month: 4, day: 5, days: 2, note: '复活节钟声与巧克力彩蛋' },
    { id: 'fr-labor', name: '铃兰劳动节 (Fête du Travail)', type: 'festival', month: 5, day: 1, days: 1, note: '互赠铃兰花祈福' },
    { id: 'fr-victory', name: '二战胜利日 (Victoire 1945)', type: 'festival', month: 5, day: 8, days: 1, note: '' },
    { id: 'fr-ascension', name: '耶稣升天节 (Ascension)', type: 'festival', month: 5, day: 14, days: 1, note: '' },
    { id: 'fr-pentecost', name: '圣灵降临节 (Pentecôte)', type: 'festival', month: 5, day: 25, days: 1, note: '' },
    { id: 'fr-music', name: '夏至音乐节 (Fête de la Musique)', type: 'festival', month: 6, day: 21, days: 1, note: '全城街头免费音乐会' },
    { id: 'fr-bastille', name: '法国国庆日 (14 Juillet)', type: 'festival', month: 7, day: 14, days: 1, note: '香榭丽舍阅兵与铁塔烟火' },
    { id: 'fr-assumption', name: '圣母升天节 (Assomption)', type: 'festival', month: 8, day: 15, days: 1, note: '' },
    { id: 'fr-toussaint', name: '诸圣节 (Toussaint)', type: 'festival', month: 11, day: 1, days: 1, note: '献菊花追思' },
    { id: 'fr-armistice', name: '一战停战日 (Armistice 1918)', type: 'festival', month: 11, day: 11, days: 1, note: '' },
    { id: 'fr-beaujolais', name: '博若莱新酒节 (Beaujolais Nouveau)', type: 'festival', month: 11, day: 19, days: 1, note: '品尝当年新酿红酒' },
    { id: 'fr-st-nicolas', name: '圣尼古拉节 (Saint-Nicolas)', type: 'festival', month: 12, day: 6, days: 1, note: '法东姜饼与巡游' },
    { id: 'fr-xmas-eve', name: '圣诞夜 (Réveillon de Noël)', type: 'festival', month: 12, day: 24, days: 1, note: '圣诞大餐与树干蛋糕' },
    { id: 'fr-xmas', name: '圣诞节 (Noël)', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'fr-nye', name: '圣西尔维斯特跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  GB: [
    { id: 'gb-ny', name: '元旦 (New Year\'s Day)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'gb-burns', name: '彭斯之夜 (Burns Night)', type: 'festival', month: 1, day: 25, days: 1, note: '苏格兰诗歌与哈吉斯' },
    { id: 'gb-valentine', name: '情人节 (Valentine\'s Day)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'gb-pancake', name: '煎饼日 (Pancake Day)', type: 'festival', month: 2, day: 17, days: 1, note: '煎饼赛跑' },
    { id: 'gb-st-patrick', name: '圣帕特里克节', type: 'festival', month: 3, day: 17, days: 1, note: '三叶草与绿色庆典' },
    { id: 'gb-mothers', name: '英国母亲节 (Mothering Sunday)', type: 'festival', month: 3, day: 15, days: 1, note: '' },
    { id: 'gb-april', name: '愚人节 (April Fools\' Day)', type: 'festival', month: 4, day: 1, days: 1, note: '' },
    { id: 'gb-easter', name: '复活节连假 (Easter)', type: 'festival', month: 4, day: 3, days: 4, note: '耶稣受难日至复活节周一' },
    { id: 'gb-st-george', name: '圣乔治日 (St. George\'s Day)', type: 'festival', month: 4, day: 23, days: 1, note: '英格兰守护神日' },
    { id: 'gb-may-day', name: '五朔节银行假日 (Early May Bank Holiday)', type: 'festival', month: 5, day: 4, days: 1, note: '' },
    { id: 'gb-spring-bh', name: '春季银行假日', type: 'festival', month: 5, day: 25, days: 1, note: '' },
    { id: 'gb-trooping', name: '国王官方寿辰阅兵 (Trooping the Colour)', type: 'festival', month: 6, day: 13, days: 1, note: '' },
    { id: 'gb-midsummer', name: '夏至 (Summer Solstice)', type: 'festival', month: 6, day: 21, days: 1, note: '巨石阵日出' },
    { id: 'gb-summer-bh', name: '夏季银行假日', type: 'festival', month: 8, day: 31, days: 1, note: '诺丁山狂欢节' },
    { id: 'gb-halloween', name: '万圣夜 (Halloween)', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'gb-bonfire', name: '篝火之夜 (Guy Fawkes Night)', type: 'festival', month: 11, day: 5, days: 1, note: '烟火与篝火晚会' },
    { id: 'gb-remembrance', name: '国殇日 (Remembrance Day)', type: 'festival', month: 11, day: 11, days: 1, note: '佩戴虞美人花' },
    { id: 'gb-st-andrew', name: '圣安德鲁日', type: 'festival', month: 11, day: 30, days: 1, note: '苏格兰国庆' },
    { id: 'gb-xmas-eve', name: '平安夜', type: 'festival', month: 12, day: 24, days: 1, note: '' },
    { id: 'gb-xmas', name: '圣诞节 (Christmas Day)', type: 'festival', month: 12, day: 25, days: 1, note: '圣诞布丁与烤火鸡' },
    { id: 'gb-boxing', name: '节礼日 (Boxing Day)', type: 'festival', month: 12, day: 26, days: 1, note: '大促与足球赛' },
    { id: 'gb-nye', name: '跨年夜 (Hogmanay / NYE)', type: 'festival', month: 12, day: 31, days: 1, note: '泰晤士河烟花' },
  ],
  DE: [
    { id: 'de-ny', name: '元旦 (Neujahr)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'de-epiphany', name: '三王节 (Heilige Drei Könige)', type: 'festival', month: 1, day: 6, days: 1, note: '' },
    { id: 'de-valentine', name: '情人节 (Valentinstag)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'de-rosenmontag', name: '玫瑰星期一狂欢节 (Rosenmontag)', type: 'festival', month: 2, day: 16, days: 1, note: '科隆花车大游行' },
    { id: 'de-womens', name: '国际妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '' },
    { id: 'de-easter', name: '复活节 (Ostern)', type: 'festival', month: 4, day: 3, days: 4, note: '彩蛋树与复活节篝火' },
    { id: 'de-walpurgis', name: '沃普尔吉斯之夜 (Walpurgisnacht)', type: 'festival', month: 4, day: 30, days: 1, note: '女巫之夜与迎春舞会' },
    { id: 'de-labor', name: '劳动节 (Tag der Arbeit)', type: 'festival', month: 5, day: 1, days: 1, note: '立五月柱' },
    { id: 'de-ascension', name: '耶稣升天节 / 德国父亲节', type: 'festival', month: 5, day: 14, days: 1, note: '' },
    { id: 'de-pentecost', name: '圣灵降临节 (Pfingsten)', type: 'festival', month: 5, day: 25, days: 1, note: '' },
    { id: 'de-oktoberfest', name: '慕尼黑啤酒节 (Oktoberfest)', type: 'festival', month: 9, day: 19, days: 16, note: '啤酒大棚与巴伐利亚传统服饰' },
    { id: 'de-unity', name: '德国统一日 (Tag der Deutschen Einheit)', type: 'festival', month: 10, day: 3, days: 1, note: '德国国庆' },
    { id: 'de-reformation', name: '宗教改革日 (Reformationstag)', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'de-all-saints', name: '诸圣节 (Allerheiligen)', type: 'festival', month: 11, day: 1, days: 1, note: '' },
    { id: 'de-st-martin', name: '圣马丁节 (Martinstag)', type: 'festival', month: 11, day: 11, days: 1, note: '提灯笼游行与烤鹅' },
    { id: 'de-nikolaus', name: '圣尼古拉日 (Nikolaustag)', type: 'festival', month: 12, day: 6, days: 1, note: '长靴里放糖果与圣诞集市' },
    { id: 'de-xmas-eve', name: '平安夜 (Heiligabend)', type: 'festival', month: 12, day: 24, days: 1, note: '热红酒与圣诞树' },
    { id: 'de-xmas', name: '圣诞节 (Weihnachten)', type: 'festival', month: 12, day: 25, days: 2, note: '圣诞两日连假' },
    { id: 'de-silvester', name: '跨年夜 (Silvester)', type: 'festival', month: 12, day: 31, days: 1, note: '全城烟火' },
  ],
  IT: [
    { id: 'it-ny', name: '元旦 (Capodanno)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'it-befana', name: '主显节 / 贝法娜女巫节 (Epifania)', type: 'festival', month: 1, day: 6, days: 1, note: '糖果与长筒袜' },
    { id: 'it-carnevale', name: '威尼斯狂欢节 (Carnevale)', type: 'festival', month: 2, day: 12, days: 6, note: '华丽面具与盛装巡游' },
    { id: 'it-valentine', name: '情人节 (San Valentino)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'it-womens', name: '含羞草妇女节 (Festa della Donna)', type: 'festival', month: 3, day: 8, days: 1, note: '赠送金黄色含羞草' },
    { id: 'it-easter', name: '复活节与小复活节 (Pasqua)', type: 'festival', month: 4, day: 5, days: 2, note: '鸽子面包与郊游野餐' },
    { id: 'it-liberation', name: '解放日 (Festa della Liberazione)', type: 'festival', month: 4, day: 25, days: 1, note: '' },
    { id: 'it-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'it-republic', name: '意大利共和国日 (Festa della Repubblica)', type: 'festival', month: 6, day: 2, days: 1, note: '国庆三色箭飞行表演' },
    { id: 'it-san-lorenzo', name: '圣洛伦佐流星夜 (Notte di San Lorenzo)', type: 'festival', month: 8, day: 10, days: 1, note: '仲夏夜观流星许愿' },
    { id: 'it-ferragosto', name: '八月节 (Ferragosto)', type: 'festival', month: 8, day: 15, days: 1, note: '盛夏海滨度假' },
    { id: 'it-all-saints', name: '诸圣节 (Ognissanti)', type: 'festival', month: 11, day: 1, days: 1, note: '' },
    { id: 'it-immaculate', name: '圣母无染原罪节', type: 'festival', month: 12, day: 8, days: 1, note: '开始布置圣诞树' },
    { id: 'it-xmas-eve', name: '平安夜 (Vigilia di Natale)', type: 'festival', month: 12, day: 24, days: 1, note: '海鲜大餐与潘娜托尼蛋糕' },
    { id: 'it-xmas', name: '圣诞节与圣斯德望日', type: 'festival', month: 12, day: 25, days: 2, note: '' },
    { id: 'it-nye', name: '跨年夜 (San Silvestro)', type: 'festival', month: 12, day: 31, days: 1, note: '扁豆招财跨年' },
  ],
  ES: [
    { id: 'es-ny', name: '元旦 (Año Nuevo)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'es-reyes', name: '三王节 (Día de Reyes)', type: 'festival', month: 1, day: 6, days: 1, note: '花车抛糖果、三王环饼' },
    { id: 'es-valentine', name: '情人节 (San Valentín)', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'es-fallas', name: '瓦伦西亚法雅节 (Las Fallas)', type: 'festival', month: 3, day: 15, days: 5, note: '巨型雕塑与篝火烟花' },
    { id: 'es-semana-santa', name: '圣周 (Semana Santa)', type: 'festival', month: 4, day: 2, days: 4, note: '宗教巡游' },
    { id: 'es-sant-jordi', name: '圣乔治玫瑰与书节 (Sant Jordi)', type: 'festival', month: 4, day: 23, days: 1, note: '互赠玫瑰与书籍' },
    { id: 'es-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'es-san-juan', name: '圣胡安仲夏夜 (Noche de San Juan)', type: 'festival', month: 6, day: 23, days: 1, note: '海滩篝火与许愿' },
    { id: 'es-san-fermin', name: '奔牛节 (San Fermín)', type: 'festival', month: 7, day: 6, days: 9, note: '潘普洛纳红领巾狂欢' },
    { id: 'es-assumption', name: '圣母升天节', type: 'festival', month: 8, day: 15, days: 1, note: '' },
    { id: 'es-tomatina', name: '西红柿节 (La Tomatina)', type: 'festival', month: 8, day: 26, days: 1, note: '布尼奥尔番茄大战' },
    { id: 'es-hispanidad', name: '西班牙国庆日 (Fiesta Nacional)', type: 'festival', month: 10, day: 12, days: 1, note: '' },
    { id: 'es-all-saints', name: '诸圣节', type: 'festival', month: 11, day: 1, days: 1, note: '' },
    { id: 'es-constitution', name: '宪法日', type: 'festival', month: 12, day: 6, days: 1, note: '' },
    { id: 'es-xmas-eve', name: '平安夜 (Nochebuena)', type: 'festival', month: 12, day: 24, days: 1, note: '' },
    { id: 'es-xmas', name: '圣诞节 (Navidad)', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'es-nye', name: '跨年夜 (Nochevieja)', type: 'festival', month: 12, day: 31, days: 1, note: '钟声敲响吃12颗葡萄' },
  ],
  RU: [
    { id: 'ru-ny', name: '新年长假 (Новый год)', type: 'festival', month: 1, day: 1, days: 6, note: '严寒老人、雪姑娘与新年枞树' },
    { id: 'ru-xmas', name: '东正教圣诞节 (Рождество)', type: 'festival', month: 1, day: 7, days: 1, note: '' },
    { id: 'ru-old-ny', name: '旧历新年 (Старый Новый год)', type: 'festival', month: 1, day: 14, days: 1, note: '' },
    { id: 'ru-tatiana', name: '塔季扬娜大学生节', type: 'festival', month: 1, day: 25, days: 1, note: '' },
    { id: 'ru-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'ru-defender', name: '祖国保卫者日 (День защитника)', type: 'festival', month: 2, day: 23, days: 1, note: '男士节' },
    { id: 'ru-maslenitsa', name: '谢肉节 / 送冬节 (Масленица)', type: 'festival', month: 2, day: 22, days: 7, note: '薄煎饼与焚烧稻草人迎春' },
    { id: 'ru-womens', name: '国际妇女节', type: 'festival', month: 3, day: 8, days: 1, note: '鲜花与郁金香' },
    { id: 'ru-cosmonautics', name: '宇航员节 (День космонавтики)', type: 'festival', month: 4, day: 12, days: 1, note: '' },
    { id: 'ru-spring', name: '春与劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'ru-victory', name: '卫国战争胜利日 (День Победы)', type: 'festival', month: 5, day: 9, days: 1, note: '红场阅兵与礼花' },
    { id: 'ru-russia-day', name: '俄罗斯日 (День России)', type: 'festival', month: 6, day: 12, days: 1, note: '国庆' },
    { id: 'ru-scarlet-sails', name: '圣彼得堡红帆节 (Алые паруса)', type: 'festival', month: 6, day: 24, days: 1, note: '白夜毕业庆典与红帆船' },
    { id: 'ru-knowledge', name: '知识日 / 开学日', type: 'festival', month: 9, day: 1, days: 1, note: '' },
    { id: 'ru-unity', name: '民族团结日', type: 'festival', month: 11, day: 4, days: 1, note: '' },
    { id: 'ru-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '奥利维耶沙拉与钟声香槟' },
  ],
  US: [
    { id: 'us-new-year', name: "元旦 (New Year's Day)", type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'us-mlk', name: '马丁·路德·金日 (MLK Jr. Day)', type: 'festival', month: 1, day: 19, days: 1, note: '' },
    { id: 'us-groundhog', name: '土拨鼠日 (Groundhog Day)', type: 'festival', month: 2, day: 2, days: 1, note: '预测早春' },
    { id: 'us-superbowl', name: '超级碗周日 (Super Bowl Sunday)', type: 'festival', month: 2, day: 8, days: 1, note: '派对与中场秀' },
    { id: 'us-valentine', name: "情人节 (Valentine's Day)", type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'us-presidents', name: "总统日 (Presidents' Day)", type: 'festival', month: 2, day: 16, days: 1, note: '' },
    { id: 'us-st-patrick', name: "圣帕特里克节 (St. Patrick's Day)", type: 'festival', month: 3, day: 17, days: 1, note: '绿色游行' },
    { id: 'us-april-fools', name: '愚人节 (April Fools\' Day)', type: 'festival', month: 4, day: 1, days: 1, note: '' },
    { id: 'us-easter', name: '复活节 (Easter)', type: 'festival', month: 4, day: 5, days: 1, note: '寻彩蛋' },
    { id: 'us-mothers', name: "母亲节 (Mother's Day)", type: 'festival', month: 5, day: 10, days: 1, note: '' },
    { id: 'us-memorial', name: '阵亡将士纪念日 (Memorial Day)', type: 'festival', month: 5, day: 25, days: 1, note: '夏季假期开端' },
    { id: 'us-juneteenth', name: '六月节 (Juneteenth)', type: 'festival', month: 6, day: 19, days: 1, note: '' },
    { id: 'us-fathers', name: "父亲节 (Father's Day)", type: 'festival', month: 6, day: 21, days: 1, note: '' },
    { id: 'us-independence', name: '独立日 (Independence Day)', type: 'festival', month: 7, day: 4, days: 1, note: '烟花与烧烤' },
    { id: 'us-labor', name: '劳工节 (Labor Day)', type: 'festival', month: 9, day: 7, days: 1, note: '' },
    { id: 'us-columbus', name: '哥伦布日 (Columbus Day)', type: 'festival', month: 10, day: 12, days: 1, note: '' },
    { id: 'us-halloween', name: '万圣节 (Halloween)', type: 'festival', month: 10, day: 31, days: 1, note: 'Trick or Treat' },
    { id: 'us-veterans', name: '退伍军人节 (Veterans Day)', type: 'festival', month: 11, day: 11, days: 1, note: '' },
    { id: 'us-thanksgiving', name: '感恩节 (Thanksgiving)', type: 'festival', month: 11, day: 26, days: 2, note: '烤火鸡与黑色星期五' },
    { id: 'us-christmas-eve', name: '平安夜 (Christmas Eve)', type: 'festival', month: 12, day: 24, days: 1, note: '' },
    { id: 'us-christmas', name: '圣诞节 (Christmas)', type: 'festival', month: 12, day: 25, days: 1, note: '' },
    { id: 'us-nye', name: "跨年夜 (New Year's Eve)", type: 'festival', month: 12, day: 31, days: 1, note: '时代广场落球倒数' },
  ],
  CA: [
    { id: 'ca-ny', name: '元旦 (New Year\'s Day)', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'ca-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'ca-family', name: '家庭日 (Family Day)', type: 'festival', month: 2, day: 16, days: 1, note: '' },
    { id: 'ca-easter', name: '复活节连假', type: 'festival', month: 4, day: 3, days: 4, note: '' },
    { id: 'ca-victoria', name: '维多利亚日 (Victoria Day)', type: 'festival', month: 5, day: 18, days: 1, note: '初夏烟花' },
    { id: 'ca-canada-day', name: '加拿大国庆日 (Canada Day)', type: 'festival', month: 7, day: 1, days: 1, note: '枫叶庆典与烟火' },
    { id: 'ca-civic', name: '公民假日 (Civic Holiday)', type: 'festival', month: 8, day: 3, days: 1, note: '' },
    { id: 'ca-labor', name: '劳工节 (Labour Day)', type: 'festival', month: 9, day: 7, days: 1, note: '' },
    { id: 'ca-thanksgiving', name: '加拿大感恩节 (Thanksgiving)', type: 'festival', month: 10, day: 12, days: 1, note: '赏枫季与火鸡大餐' },
    { id: 'ca-halloween', name: '万圣夜 (Halloween)', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'ca-remembrance', name: '国殇日 (Remembrance Day)', type: 'festival', month: 11, day: 11, days: 1, note: '' },
    { id: 'ca-xmas', name: '圣诞节与节礼日', type: 'festival', month: 12, day: 25, days: 2, note: '' },
    { id: 'ca-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  AU: [
    { id: 'au-ny', name: '元旦 (New Year\'s Day)', type: 'festival', month: 1, day: 1, days: 1, note: '悉尼海港夏日烟花' },
    { id: 'au-day', name: '澳大利亚日 (Australia Day)', type: 'festival', month: 1, day: 26, days: 1, note: '国庆海滩烧烤' },
    { id: 'au-valentine', name: '情人节', type: 'festival', month: 2, day: 14, days: 1, note: '' },
    { id: 'au-easter', name: '复活节连假', type: 'festival', month: 4, day: 3, days: 4, note: '' },
    { id: 'au-anzac', name: '澳新军团日 (ANZAC Day)', type: 'festival', month: 4, day: 25, days: 1, note: '黎明纪念仪式' },
    { id: 'au-kings', name: '国王诞辰假日', type: 'festival', month: 6, day: 8, days: 1, note: '' },
    { id: 'au-halloween', name: '万圣夜', type: 'festival', month: 10, day: 31, days: 1, note: '' },
    { id: 'au-melbourne-cup', name: '墨尔本杯赛马节', type: 'festival', month: 11, day: 3, days: 1, note: '' },
    { id: 'au-xmas', name: '夏日圣诞节与节礼日', type: 'festival', month: 12, day: 25, days: 2, note: '南半球海滩圣诞' },
    { id: 'au-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  TH: [
    { id: 'th-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'th-makha', name: '万佛节 (Makha Bucha)', type: 'festival', month: 2, day: 24, days: 1, note: '寺庙巡烛礼' },
    { id: 'th-chakri', name: '节基王朝纪念日', type: 'festival', month: 4, day: 6, days: 1, note: '' },
    { id: 'th-songkran', name: '宋干节 / 泼水节 (Songkran)', type: 'festival', month: 4, day: 13, days: 3, note: '泰国新年泼水狂欢' },
    { id: 'th-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'th-visakha', name: '卫塞节 (Visakha Bucha)', type: 'festival', month: 5, day: 22, days: 1, note: '' },
    { id: 'th-mothers', name: '泰国母亲节', type: 'festival', month: 8, day: 12, days: 1, note: '茉莉花' },
    { id: 'th-loy-krathong', name: '水灯节与天灯节 (Loy Krathong)', type: 'festival', month: 11, day: 15, days: 2, note: '清迈万人天灯与放水灯' },
    { id: 'th-fathers', name: '泰国父亲节 / 国庆', type: 'festival', month: 12, day: 5, days: 1, note: '' },
    { id: 'th-constitution', name: '宪法日', type: 'festival', month: 12, day: 10, days: 1, note: '' },
    { id: 'th-nye', name: '跨年夜', type: 'festival', month: 12, day: 31, days: 1, note: '' },
  ],
  IN: [
    { id: 'in-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'in-pongal', name: '丰收节 (Makar Sankranti / Pongal)', type: 'festival', month: 1, day: 14, days: 1, note: '放风筝与丰收庆典' },
    { id: 'in-republic', name: '共和国日 (Republic Day)', type: 'festival', month: 1, day: 26, days: 1, note: '新德里阅兵' },
    { id: 'in-holi', name: '洒红节 (Holi)', type: 'festival', month: 3, day: 4, days: 2, note: '色彩狂欢迎春' },
    { id: 'in-eid-fitr', name: '开斋节 (Eid al-Fitr)', type: 'festival', month: 3, day: 20, days: 1, note: '' },
    { id: 'in-independence', name: '印度独立日 (Independence Day)', type: 'festival', month: 8, day: 15, days: 1, note: '' },
    { id: 'in-ganesh', name: '象头神节 (Ganesh Chaturthi)', type: 'festival', month: 9, day: 14, days: 3, note: '' },
    { id: 'in-gandhi', name: '甘地诞辰 (Gandhi Jayanti)', type: 'festival', month: 10, day: 2, days: 1, note: '' },
    { id: 'in-dussehra', name: '十胜节 (Dussehra)', type: 'festival', month: 10, day: 20, days: 1, note: '' },
    { id: 'in-diwali', name: '排灯节 (Diwali)', type: 'festival', month: 11, day: 8, days: 5, note: '万灯节与烟火' },
    { id: 'in-xmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '' },
  ],
  MY: [
    { id: 'my-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '' },
    { id: 'my-thaipusam', name: '大宝森节 (Thaipusam)', type: 'festival', month: 2, day: 1, days: 1, note: '黑风洞庆典' },
    { id: 'my-cny', name: '农历新年', type: 'festival', month: 2, day: 17, days: 2, note: '捞生与舞狮' },
    { id: 'my-raya', name: '开斋节 (Hari Raya Aidilfitri)', type: 'festival', month: 3, day: 20, days: 2, note: '马来新年与开放门户' },
    { id: 'my-labor', name: '劳动节', type: 'festival', month: 5, day: 1, days: 1, note: '' },
    { id: 'my-wesak', name: '卫塞节 (Wesak Day)', type: 'festival', month: 5, day: 31, days: 1, note: '' },
    { id: 'my-haji', name: '哈芝节 (Hari Raya Haji)', type: 'festival', month: 5, day: 27, days: 1, note: '' },
    { id: 'my-merdeka', name: '国庆日 (Hari Merdeka)', type: 'festival', month: 8, day: 31, days: 1, note: '' },
    { id: 'my-malaysia-day', name: '马来西亚日 (Malaysia Day)', type: 'festival', month: 9, day: 16, days: 1, note: '' },
    { id: 'my-deepavali', name: '屠妖节 (Deepavali)', type: 'festival', month: 11, day: 8, days: 1, note: '' },
    { id: 'my-xmas', name: '圣诞节', type: 'festival', month: 12, day: 25, days: 1, note: '' },
  ],
  AE: [
    { id: 'ae-ny', name: '元旦', type: 'festival', month: 1, day: 1, days: 1, note: '哈利法塔跨年灯光烟火' },
    { id: 'ae-eid-fitr', name: '开斋节 (Eid al-Fitr)', type: 'festival', month: 3, day: 20, days: 3, note: '' },
    { id: 'ae-arafat', name: '阿拉法特日', type: 'festival', month: 5, day: 26, days: 1, note: '' },
    { id: 'ae-eid-adha', name: '宰牲节 (Eid al-Adha)', type: 'festival', month: 5, day: 27, days: 3, note: '' },
    { id: 'ae-islamic-ny', name: '伊斯兰新年', type: 'festival', month: 6, day: 16, days: 1, note: '' },
    { id: 'ae-commemoration', name: '烈士纪念日', type: 'festival', month: 12, day: 1, days: 1, note: '' },
    { id: 'ae-national', name: '阿联酋国庆节 (UAE National Day)', type: 'festival', month: 12, day: 2, days: 2, note: '' },
  ],
  SA: [
    { id: 'sa-founding', name: '建国日 (Founding Day)', type: 'festival', month: 2, day: 22, days: 1, note: '' },
    { id: 'sa-eid-fitr', name: '开斋节 (Eid al-Fitr)', type: 'festival', month: 3, day: 20, days: 4, note: '' },
    { id: 'sa-eid-adha', name: '宰牲节 (Eid al-Adha)', type: 'festival', month: 5, day: 27, days: 4, note: '' },
    { id: 'sa-national', name: '沙特国庆日 (Saudi National Day)', type: 'festival', month: 9, day: 23, days: 1, note: '' },
  ],
  IL: [
    { id: 'il-purim', name: '普珥节 (Purim)', type: 'festival', month: 3, day: 3, days: 1, note: '化妆游行' },
    { id: 'il-passover', name: '逾越节 (Passover)', type: 'festival', month: 4, day: 2, days: 7, note: '无酵饼与家宴' },
    { id: 'il-independence', name: '独立日 (Yom Ha\'atzmaut)', type: 'festival', month: 4, day: 22, days: 1, note: '' },
    { id: 'il-shavuot', name: '五旬节 (Shavuot)', type: 'festival', month: 5, day: 22, days: 1, note: '' },
    { id: 'il-rosh-hashanah', name: '犹太新年 (Rosh Hashanah)', type: 'festival', month: 9, day: 12, days: 2, note: '苹果蘸蜂蜜' },
    { id: 'il-yom-kippur', name: '赎罪日 (Yom Kippur)', type: 'festival', month: 9, day: 21, days: 1, note: '' },
    { id: 'il-sukkot', name: '住棚节 (Sukkot)', type: 'festival', month: 9, day: 26, days: 7, note: '' },
    { id: 'il-hanukkah', name: '光明节 (Hanukkah)', type: 'festival', month: 12, day: 5, days: 8, note: '点亮九枝烛台' },
  ],
};

function findCountryInfo(countryCode) {
  const code = String(countryCode || 'CN').toUpperCase();
  const alias = {
    JAPAN: 'JP',
    CHINA: 'CN',
    'UNITED-STATES': 'US',
    'UNITED-KINGDOM': 'GB',
    'SOUTH-KOREA': 'KR',
    GERMANY: 'DE',
    FRANCE: 'FR',
    ITALY: 'IT',
    SPAIN: 'ES',
    RUSSIA: 'RU',
    CANADA: 'CA',
    AUSTRALIA: 'AU',
    THAILAND: 'TH',
  }[code] || code;
  return ALL_NAGER_COUNTRIES.find(c => c.code === alias) || { code: alias, name: alias, en: alias, era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] };
}

function getOfflineWorldHolidays(countryCode) {
  const code = String(countryCode || '').toUpperCase();
  const raw = (typeof WORLD_HOLIDAYS_COMPACT !== 'undefined' && WORLD_HOLIDAYS_COMPACT?.[code]) || [];
  return raw.map((tuple, idx) => ({
    id: `world:${code.toLowerCase()}-${tuple[0]}-${tuple[1]}-${idx}`,
    name: String(tuple[2] || '').trim(),
    type: 'festival',
    month: Number(tuple[0]) || 1,
    day: Number(tuple[1]) || 1,
    days: 1,
    note: tuple[3] ? String(tuple[3]).trim() : '',
  })).filter(it => it.name);
}

function mergeHolidayLists(primaryList = [], secondaryList = []) {
  const merged = [...primaryList];
  const seenKey = new Set(merged.map(it => `${it.month}-${it.day}|${it.name.toLowerCase()}`));
  const seenDate = new Set(merged.map(it => `${it.month}-${it.day}`));
  for (const item of secondaryList) {
    const key = `${item.month}-${item.day}|${item.name.toLowerCase()}`;
    if (seenKey.has(key)) continue;
    // 若精选民俗库在同日已有中文名节日，跳过重复的纯外语法定假名
    if (primaryList.length > 0 && seenDate.has(`${item.month}-${item.day}`)) continue;
    seenKey.add(key);
    seenDate.add(`${item.month}-${item.day}`);
    merged.push(item);
  }
  return merged;
}

function getCountryPreset(countryCode) {
  const info = findCountryInfo(countryCode);
  const localFolk = BUILTIN_COUNTRY_HOLIDAYS[info.code] || [];
  const offlineWorld = getOfflineWorldHolidays(info.code);
  const step1 = mergeHolidayLists(localFolk, offlineWorld);
  const items = mergeHolidayLists(step1, GLOBAL_OBSERVANCES);
  return {
    ...info,
    items: items.length ? items : (BUILTIN_COUNTRY_HOLIDAYS.CN || []),
  };
}

async function fetchNagerHolidays(countryCode, year = new Date().getFullYear()) {
  const code = String(countryCode || 'CN').toUpperCase();
  const localFolk = BUILTIN_COUNTRY_HOLIDAYS[code] || [];
  if (code.startsWith('CUSTOM_')) {
    return localFolk;
  }
  const offlineWorld = getOfflineWorldHolidays(code);
  const offlineStep1 = mergeHolidayLists(localFolk, offlineWorld);
  // 已有完整离线全球 204 国数据时直接 0 延迟返回（并补充国际通用流行节日）
  if (offlineStep1.length) {
    return mergeHolidayLists(offlineStep1, GLOBAL_OBSERVANCES);
  }

  let remoteList = [];
  try {
    const res = await hostFetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/${code}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length) {
        remoteList = data.map((item, idx) => {
          const parts = String(item.date || '').split('-');
          const month = Number(parts[1]) || 1;
          const day = Number(parts[2]) || 1;
          const name = String(item.localName || item.name || '').trim();
          const note = item.name && item.name !== item.localName ? String(item.name).trim() : '';
          return {
            id: `nager:${code.toLowerCase()}-${month}-${day}-${idx}`,
            name,
            type: 'festival',
            month,
            day,
            days: 1,
            note,
          };
        });
      }
    }
  } catch {
    // 离线降级
  }
  const finalMerged = mergeHolidayLists(localFolk, remoteList);
  return finalMerged.length ? finalMerged : (BUILTIN_COUNTRY_HOLIDAYS.CN || []);
}

// === src/core/calendar.js ===
// 独立日历业务门面：剧情时间/地点解析（兼容柏宝书）、月历视图、作息/天气/日历提示词

function looksLikeWeatherSegment(seg) {
  if (!seg) return false;
  if (/[°℃]/.test(seg)) return true;
  if (/^(?:晴|晴朗|晴天|晴间多云|多云|少云|阴|阴天|小雨|中雨|大雨|暴雨|阵雨|雷阵雨|细雨|微雨|小雪|中雪|大雪|暴雪|风雪|雨夹雪|雾|大雾|晨雾|微风|大风|狂风|台风|酷热|闷热|寒冷|温暖|凉爽|沙尘|霜冻)(?:[\s·•,，].*)?$/u.test(seg)) {
    return true;
  }
  return false;
}

function looksLikeTitleSegment(seg, index, total) {
  if (!seg) return false;
  if (/^(?:第\s*[零〇一二两三四五六七八九十百千\d]+\s*[章回节幕卷]|序章|尾声|番外|Chapter\s*\d+)/iu.test(seg)) return true;
  // 3段及以上（如 标题|时间|地点 或 标题|时间|天气|地点）时，第一段若不是时间也不是地点层级，通常为标题
  if (total >= 3 && index === 0 && !/[→\-—／/]/.test(seg)) return true;
  return false;
}

function parseTopFormatLocation(body) {
  if (typeof body !== 'string' || !body.includes('✧')) return '';
  const bars = [...body.matchAll(/✧([^✧\r\n]+?[|｜][^✧\r\n]+?)✧/gu)];
  for (let i = bars.length - 1; i >= 0; i--) {
    const parts = bars[i][1].split(/[|｜]/).map(s => s.trim()).filter(Boolean);
    if (parts.length < 2) continue;

    // 倒序挑选最像地点的分段：跳过时间/日期段、天气段和标题段
    let candidate = '';
    for (let j = parts.length - 1; j >= 0; j--) {
      const seg = parts[j];
      if (parseBbsTime(seg, { allowAncient: true, allowDateOnly: true })) continue;
      if (looksLikeWeatherSegment(seg)) continue;
      if (looksLikeTitleSegment(seg, j, parts.length)) continue;
      candidate = seg;
      break;
    }
    if (!candidate) continue;

    if (candidate.includes('→')) {
      const arrowParts = candidate.split('→');
      const dest = arrowParts[arrowParts.length - 1]?.trim();
      if (dest) candidate = dest;
    }
    const hierarchy = candidate.split(/\s*[-—／/]\s*/);
    const mainLoc = hierarchy[0]?.trim();
    if (mainLoc) return mainLoc;
  }
  return '';
}

function parseLocationHierarchy(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let str = raw.trim();
  if (str.includes('→')) {
    const parts = str.split('→');
    str = parts[parts.length - 1]?.trim() || str;
  }
  const hierarchy = str.split(/\s*[-—／/]\s*/);
  return hierarchy[0]?.trim() || str;
}

function getBaiBaiBookApi() {
  return (typeof host !== 'undefined' && host?.STBaiBaiBook)
    || globalThis.STBaiBaiBook
    || (typeof window !== 'undefined' ? window.STBaiBaiBook : null);
}

function readBaiBaiBookLocation(messages = []) {
  const latest = latestAiFloor(messages)?.message;
  const directLeaf = latest?.extra?.bbs_leaf;
  if (directLeaf && typeof directLeaf === 'object') {
    const loc = directLeaf.locationEnd || directLeaf.delta?.location || directLeaf.locationStart || directLeaf.locationLabel || directLeaf.location;
    if (typeof loc === 'string' && loc.trim()) return parseLocationHierarchy(loc);
  }

  const api = getBaiBaiBookApi();
  if (api) {
    try {
      const stateLoc = api.getVar?.('state.location')
        || api.getSnapshot?.()?.location
        || api.getSnapshot?.()?.state?.location;
      if (typeof stateLoc === 'string' && stateLoc.trim()) return parseLocationHierarchy(stateLoc);
    } catch {}
    try {
      const history = api.getInjectedHistory?.() || api.getHistory?.();
      const nodes = Array.isArray(history?.nodes) ? history.nodes : [];
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        const candidate = n?.locationEnd || n?.delta?.location || n?.locationStart || n?.locationLabel || n?.location;
        if (typeof candidate === 'string' && candidate.trim()) return parseLocationHierarchy(candidate);
      }
    } catch {}
  }

  for (let i = messages.length - 1; i >= 0; i--) {
    const l = messages[i]?.extra?.bbs_leaf;
    if (l && typeof l === 'object') {
      const loc = l.locationEnd || l.delta?.location || l.locationStart || l.locationLabel || l.location;
      if (typeof loc === 'string' && loc.trim()) return parseLocationHierarchy(loc);
    }
  }
  return '';
}

function resolveStoryLocation(messages) {
  if (Array.isArray(messages) && messages.length) {
    const floor = latestAiFloor(messages);
    const lastMes = floor?.message?.mes
      || (typeof messages[messages.length - 1]?.mes === 'string' ? messages[messages.length - 1].mes : '')
      || '';
    if (lastMes) {
      const topLoc = parseTopFormatLocation(lastMes);
      if (topLoc) return { location: topLoc, source: 'top_format', sourceLabel: '剧情顶部时间栏' };

      const worldMatch = /\[\[WORLD\]\][\s\S]*?location=([^|\]\r\n]+)/iu.exec(lastMes);
      if (worldMatch?.[1]?.trim()) return { location: parseLocationHierarchy(worldMatch[1].trim()), source: 'world_tag', sourceLabel: '剧情WORLD标签' };

      const tagMatch = /(?:【|\(|\[|`|\b)(?:地点|位置|当前位置|所在位置|Location)\s*[:：=＝]\s*([^】\)\]`\r\n]+)(?:】|\)|\]|`|\b)/iu.exec(lastMes);
      if (tagMatch?.[1]?.trim()) return { location: parseLocationHierarchy(tagMatch[1].trim()), source: 'story_tag', sourceLabel: '剧情正文标注' };
    }
  }

  const bbsLoc = readBaiBaiBookLocation(messages);
  if (bbsLoc) return { location: bbsLoc, source: 'baibaibook', sourceLabel: '柏宝书' };

  return { location: '', source: 'none', sourceLabel: '' };
}

function extractRawStoryDate(messages, timeInfo) {
  let rawDate = (timeInfo?.source === 'story' && timeInfo?.date) ? timeInfo.date : null;
  let rawWeekday = timeInfo?.source === 'story' ? timeInfo?.weekday : null;

  if (!rawDate) {
    const lastMes = latestAiFloor(messages)?.message?.mes || '';
    const bbsMatch = /(?:<bbs_(?:start|end)\b[^>]*>([\s\S]*?)<\/bbs_(?:start|end)>)/iu.exec(lastMes);
    if (bbsMatch?.[1]?.trim()) rawDate = bbsMatch[1].trim();
    if (!rawDate) {
      const textMatch = /(?:【|\(|\[|`|\b)(?:时间|日期|剧情时间|当前时间|Time|Date)\s*[:：=＝]\s*([^】\)\]`\r\n]+)(?:】|\)|\]|`|\b)/iu.exec(lastMes);
      if (textMatch) rawDate = textMatch[1].trim();
    }
  }

  const bbsApi = getBaiBaiBookApi();
  if (!rawDate && bbsApi) {
    try {
      const stateTime = bbsApi.getVar?.('state.time') || bbsApi.getSnapshot?.()?.state?.time;
      if (typeof stateTime === 'string' && stateTime.trim()) {
        rawDate = stateTime.trim();
      } else {
        const history = bbsApi.getInjectedHistory?.() || bbsApi.getHistory?.();
        const lastNode = Array.isArray(history?.nodes) ? history.nodes.at(-1) : null;
        const candidate = lastNode?.timeEnd || lastNode?.timeStart || lastNode?.timeLabel;
        if (typeof candidate === 'string' && candidate.trim()) rawDate = candidate.trim();
      }
    } catch {}
  }

  return { rawDate, rawWeekday };
}

function buildWeatherInfo({ calendar, weatherConfig, today, messages, timeInfo }) {
  if (!weatherConfig?.enabled) return null;
  const month = today?.month || 1;
  const day = today?.day || 1;
  const year = today?.year || new Date().getFullYear();
  const isAncient = weatherConfig.worldEra === 'ancient' || (weatherConfig.worldEra === 'auto' && Boolean(calendar.era));
  const era = isAncient ? 'ancient' : 'modern';

  const locInfo = resolveStoryLocation(messages);
  const loc = locInfo.location || weatherConfig.defaultCity || '';
  const locSource = locInfo.location ? locInfo.source : (weatherConfig.defaultCity ? 'default_city' : 'none');
  const locSourceLabel = locInfo.location ? locInfo.sourceLabel : (weatherConfig.defaultCity ? '默认城市' : '');

  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const manual = weatherConfig.weatherOverrides?.[dateKey] || weatherConfig.weatherOverrides?.[`${month}-${day}`];

  let weather = null;
  if (manual) {
    weather = {
      type: manual.type || 'cloudy',
      cn: manual.cn || '多云',
      temp: typeof manual.temp === 'number' ? manual.temp : 20,
      extreme: Boolean(manual.extreme),
      isManual: true,
      note: manual.note || '剧情锁定',
    };
  } else {
    const seed = `${dateKey}_${loc}_${weatherConfig.seedSalt || ''}`;
    weather = rollWeather(month, { seed });
  }

  weather.location = loc;
  weather.locationSource = locSource;
  weather.locationSourceLabel = locSourceLabel;
  weather.worldEra = era;

  const solarTerm = (weatherConfig.solarTermsEnabled !== false && calendar.kind !== 'custom')
    ? getSolarTerm(year, month, day)
    : null;
  if (solarTerm) weather.solarTerm = solarTerm;

  let basePrompt = formatWeatherPrompt(weather, {
    worldEra: era,
    timeStr: timeInfo?.time || '',
    solarTerm,
  });
  if (manual?.customPrompt) {
    basePrompt = resolveRandomMacros(manual.customPrompt, { seed: `${dateKey}_${loc}` });
  } else if (weatherConfig.customTemplate && String(weatherConfig.customTemplate).trim()) {
    const customOut = renderWeatherCustomTemplate(weatherConfig.customTemplate, weather, { seed: `${dateKey}_${loc}` });
    if (customOut) basePrompt = customOut;
  }
  weather.prompt = resolveRandomMacros(basePrompt, { seed: `${dateKey}_${loc}` });

  return weather;
}

function createCalendarReader({ store }) {
  function buildDynamicBuiltins(year) {
    const targetYear = (typeof CN_LUNAR_BY_YEAR !== 'undefined' && CN_LUNAR_BY_YEAR?.[year])
      ? year
      : 2026;
    const lunarRows = (typeof CN_LUNAR_BY_YEAR !== 'undefined' && CN_LUNAR_BY_YEAR?.[targetYear]) || [];
    if (!lunarRows.length) return BUILTIN_FESTIVALS;
    const lunarNames = new Set(lunarRows.map(r => r[2]));
    const baseFixed = BUILTIN_FESTIVALS.filter(b => !lunarNames.has(b.name));
    const dynamicLunar = lunarRows.map((r, idx) => ({
      id: `builtin:lunar-${targetYear}-${idx}`,
      name: r[2],
      type: 'festival',
      month: r[0],
      day: r[1],
      days: r[3] || 1,
      note: r[4] || '',
    }));
    return [...baseFixed, ...dynamicLunar];
  }

  function mergeItems(calState, year = new Date().getFullYear()) {
    const disableBuiltin = Boolean(calState?.descriptor?.disableBuiltinFestivals || calState?.disableBuiltin);
    const customItems = Array.isArray(calState?.items) ? calState.items : [];
    const builtins = disableBuiltin ? [] : buildDynamicBuiltins(year);
    const deduplicatedBuiltins = builtins
      .filter(b => !customItems.some(c => c.id === b.id || (c.name === b.name && c.month === b.month && c.day === b.day)));

    const uniqueCustom = [];
    const seen = new Set();
    for (const it of customItems) {
      const key = `${it.id || ''}|${it.name}|${it.month}|${it.day}`;
      if (!seen.has(key)) {
        seen.add(key);
        uniqueCustom.push(it);
      }
    }
    return [...deduplicatedBuiltins, ...uniqueCustom];
  }

  function buildSource({ fallbackToRealTime = true } = {}) {
    const calState = store.getCurrentCalendar();
    const messages = getChatMessages();
    const timeInfo = readPhoneTime(messages);
    const desc = calState.descriptor || {};
    const calendar = { ...defaultGregorianCalendar(), ...desc };
    if (desc.kind === 'custom') {
      calendar.kind = 'custom';
      calendar.id = desc.id || 'custom-calendar';
    }

    const { rawDate, rawWeekday } = extractRawStoryDate(messages, timeInfo);
    let today = rawDate ? parseDateString(rawDate, rawWeekday, calendar) : null;

    if (!today && fallbackToRealTime) {
      if (calendar.kind === 'custom') {
        today = {
          year: Number(calendar.currentYear) || 1,
          month: 1,
          day: 1,
          eraLabel: calendar.era || '',
          weekday: 1,
        };
      } else {
        const now = new Date();
        today = {
          year: now.getFullYear(),
          month: now.getMonth() + 1,
          day: now.getDate(),
          eraLabel: '',
          weekday: now.getDay(),
        };
      }
    }

    if (today && !isValidDay(today, calendar)) {
      const monthCount = calendar.months?.length || 12;
      const month = Math.min(Math.max(1, (today.month - 1) % monthCount + 1), monthCount);
      const maxDays = calendar.months?.[month - 1]?.days || 28;
      today = { ...today, month, day: Math.min(Math.max(1, today.day), maxDays) };
    }

    const items = mergeItems(calState, today?.year || new Date().getFullYear());
    const weekdayReference = (today && Number.isInteger(today.weekday))
      ? { ...today, weekday: today.weekday }
      : null;

    const weatherConfig = calState.weatherConfig || defaultWeatherConfig();
    const weather = buildWeatherInfo({ calendar, weatherConfig, today, messages, timeInfo });

    return { calendar, items, today, weekdayReference, weather };
  }

  const uiApi = createPhoneCalendarApi({ read: () => buildSource({ fallbackToRealTime: true }) });
  const ctxApi = createPhoneCalendarApi({ read: () => buildSource({ fallbackToRealTime: false }) });

  return {
    month(monthOffset = 0) {
      return uiApi.getPhoneCalendar({ monthOffset });
    },
    context(query = '') {
      return ctxApi.getPhoneCalendarContext({ query });
    },
    items() {
      return mergeItems(store.getCurrentCalendar());
    },
    workdayPrompt(messages = null) {
      const calState = store.getCurrentCalendar();
      const workdayConfig = calState.workdayConfig;
      if (!workdayConfig?.enabled) return null;
      const msgs = messages || getChatMessages();
      const timeInfo = readPhoneTime(msgs);
      const desc = calState.descriptor || {};
      const calendar = { ...defaultGregorianCalendar(), ...desc };
      const festivals = mergeItems(calState).filter(it => it?.type === 'festival');
      const res = resolveWorkdayHolidayPrompt(timeInfo, calendar, workdayConfig, festivals);
      if (res?.prompt) {
        res.prompt = resolveRandomMacros(res.prompt, { seed: `${timeInfo?.date || ''}_${timeInfo?.time || ''}` });
      }
      return res;
    },
    weatherPrompt(messages = null) {
      const calState = store.getCurrentCalendar();
      const weatherConfig = calState.weatherConfig || defaultWeatherConfig();
      if (!weatherConfig.enabled) return null;
      const msgs = messages || getChatMessages();
      const timeInfo = readPhoneTime(msgs);
      const desc = calState.descriptor || {};
      const calendar = { ...defaultGregorianCalendar(), ...desc };
      const { rawDate, rawWeekday } = extractRawStoryDate(msgs, timeInfo);
      const parsed = rawDate ? parseDateString(rawDate, rawWeekday, calendar) : null;
      const today = parsed || {
        year: new Date().getFullYear(),
        month: new Date().getMonth() + 1,
        day: new Date().getDate(),
      };
      return buildWeatherInfo({ calendar, weatherConfig, today, messages: msgs, timeInfo });
    },
  };
}

// === src/store.js ===
// IndexedDB 持久化存储：按角色/群聊隔离日历与天气，全局共享自定义预设、副 API 与注入配置

function openCalDB() {
  return new Promise((resolve, reject) => {
    try {
      const idb = host.indexedDB || window.indexedDB;
      if (!idb) return reject(new Error('IndexedDB 不可用'));
      const req = idb.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function idbGet(key) {
  try {
    const db = await openCalDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key, val) {
  try {
    const db = await openCalDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[ST-Calendar] IndexedDB write failed:', err);
  }
}

function defaultGlobalState() {
  return {
    uiTheme: 'smart',
    customPresets: [],
    aiConfig: {
      // '__auto__' 自动优先柏宝书/柏宝绘渠道；'__custom__' 独立副 API；'__main__' 跟随主接口；或具体渠道 key
      channelKey: '__auto__',
      customApi: {
        url: '',
        key: '',
        model: '',
        temperature: 0.8,
        maxTokens: 2048,
        stream: false,
      },
      prompts: {
        festival: '',
        schedule: '',
        workday: '',
        weather: '',
        calendar: '',
      },
      context: {
        includeWorldInfo: true,
        includeBaiBaiHistory: true,
        recentFloors: 10,
      },
    },
    injectConfig: {
      injectCalendar: true,
      injectWorkday: true,
      injectWeather: true,
      depth: 1,
      position: 1, // 1 = in_chat (ST extension_prompt_types.IN_CHAT)
    },
  };
}

function defaultCalendarRecord() {
  return {
    descriptor: {
      ...defaultGregorianCalendar(),
      country: 'CN',
    },
    items: [],
    workdayConfig: defaultWorkdayConfig(),
    weatherConfig: {
      ...defaultWeatherConfig(),
      enabled: true,
      injectPrompt: true,
    },
  };
}

function createCalendarStore() {
  let globalState = defaultGlobalState();
  let currentCharKey = getCurrentCharKey();
  let currentCal = defaultCalendarRecord();
  const listeners = new Set();

  function emit() {
    listeners.forEach(fn => {
      try { fn(); } catch {}
    });
  }

const LS_GLOBAL_FALLBACK_KEY = 'st_calendar_global_fallback_v1';

  async function loadGlobal() {
    let saved = await idbGet(STORE_KEY_GLOBAL);
    if (!saved) {
      try {
        const raw = host.localStorage?.getItem(LS_GLOBAL_FALLBACK_KEY);
        if (raw) saved = JSON.parse(raw);
      } catch {}
    }
    if (saved && typeof saved === 'object') {
      const def = defaultGlobalState();
      globalState = {
        uiTheme: String(saved.uiTheme || 'smart'),
        customPresets: Array.isArray(saved.customPresets) ? saved.customPresets : [],
        aiConfig: {
          ...def.aiConfig,
          ...(saved.aiConfig || {}),
          customApi: {
            ...def.aiConfig.customApi,
            ...(saved.aiConfig?.customApi || {}),
          },
          prompts: {
            ...def.aiConfig.prompts,
            ...(saved.aiConfig?.prompts || {}),
          },
          context: {
            ...def.aiConfig.context,
            ...(saved.aiConfig?.context || {}),
          },
        },
        injectConfig: {
          ...def.injectConfig,
          ...(saved.injectConfig || {}),
        },
      };
    }
  }

  async function loadForCurrentChar(force = false) {
    const nextKey = getCurrentCharKey();
    if (!force && nextKey === currentCharKey && currentCal) {
      return currentCal;
    }
    currentCharKey = nextKey;
    const saved = await idbGet(`${STORE_KEY_CHAR_PREFIX}${currentCharKey}`);
    const def = defaultCalendarRecord();
    if (saved && typeof saved === 'object') {
      currentCal = {
        descriptor: { ...def.descriptor, ...(saved.descriptor || {}) },
        items: Array.isArray(saved.items) ? saved.items : [],
        workdayConfig: { ...def.workdayConfig, ...(saved.workdayConfig || {}) },
        weatherConfig: { ...def.weatherConfig, ...(saved.weatherConfig || {}) },
      };
    } else {
      currentCal = def;
    }
    emit();
    return currentCal;
  }

  async function saveGlobal() {
    const snapshot = deepClone(globalState);
    try {
      host.localStorage?.setItem(LS_GLOBAL_FALLBACK_KEY, JSON.stringify(snapshot));
    } catch {}
    await idbSet(STORE_KEY_GLOBAL, snapshot);
    emit();
  }

  async function saveCurrentChar() {
    await idbSet(`${STORE_KEY_CHAR_PREFIX}${currentCharKey}`, deepClone(currentCal));
    emit();
  }

  return {
    async init() {
      await loadGlobal();
      await loadForCurrentChar(true);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getGlobal() {
      return globalState;
    },
    getCurrentCalendar() {
      return currentCal;
    },
    getCurrentCharKey() {
      return currentCharKey;
    },
    async syncCharacter() {
      const key = getCurrentCharKey();
      if (key !== currentCharKey) {
        await loadForCurrentChar(true);
      }
    },
    async setUiTheme(theme) {
      globalState.uiTheme = String(theme || 'smart');
      await saveGlobal();
    },
    async updateAiConfig(patch) {
      globalState.aiConfig = {
        ...globalState.aiConfig,
        ...patch,
        customApi: {
          ...globalState.aiConfig.customApi,
          ...(patch.customApi || {}),
        },
        prompts: {
          ...globalState.aiConfig.prompts,
          ...(patch.prompts || {}),
        },
        context: {
          ...globalState.aiConfig.context,
          ...(patch.context || {}),
        },
      };
      await saveGlobal();
    },
    async updateInjectConfig(patch) {
      globalState.injectConfig = {
        ...globalState.injectConfig,
        ...patch,
      };
      await saveGlobal();
    },
    async saveEvent(event) {
      const id = event.id || `cal:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`;
      const normalized = {
        id,
        name: String(event.name || '未命名事件').trim(),
        type: ['festival', 'anniversary', 'todo'].includes(event.type) ? event.type : 'anniversary',
        month: Math.max(1, Number(event.month) || 1),
        day: Math.max(1, Number(event.day) || 1),
        days: Math.max(1, Math.min(3650, Number(event.days) || 1)),
        note: String(event.note || '').trim(),
        done: Boolean(event.done),
      };
      const idx = currentCal.items.findIndex(it => it.id === id);
      if (idx >= 0) currentCal.items[idx] = normalized;
      else currentCal.items.push(normalized);
      await saveCurrentChar();
      return normalized;
    },
    async deleteEvent(id) {
      currentCal.items = currentCal.items.filter(it => it.id !== id);
      await saveCurrentChar();
    },
    async toggleTodoDone(id) {
      const item = currentCal.items.find(it => it.id === id);
      if (!item) return;
      item.done = !item.done;
      await saveCurrentChar();
    },
    async updateWorkdayConfig(cfg) {
      currentCal.workdayConfig = { ...defaultWorkdayConfig(), ...cfg };
      await saveCurrentChar();
    },
    async updateWeatherConfig(cfg) {
      currentCal.weatherConfig = { ...defaultWeatherConfig(), ...currentCal.weatherConfig, ...cfg };
      await saveCurrentChar();
    },
    async lockWeather(dateKey, lockObj) {
      const overrides = { ...(currentCal.weatherConfig.weatherOverrides || {}) };
      overrides[dateKey] = lockObj;
      currentCal.weatherConfig = { ...currentCal.weatherConfig, weatherOverrides: overrides };
      await saveCurrentChar();
    },
    async lockWeatherBatch(entries) {
      const overrides = { ...(currentCal.weatherConfig.weatherOverrides || {}) };
      for (const [dateKey, lockObj] of entries) {
        overrides[dateKey] = lockObj;
      }
      currentCal.weatherConfig = { ...currentCal.weatherConfig, weatherOverrides: overrides };
      await saveCurrentChar();
    },
    async unlockWeather(dateKey) {
      const overrides = { ...(currentCal.weatherConfig.weatherOverrides || {}) };
      delete overrides[dateKey];
      currentCal.weatherConfig = { ...currentCal.weatherConfig, weatherOverrides: overrides };
      await saveCurrentChar();
    },
    async rerollWeather() {
      currentCal.weatherConfig = {
        ...currentCal.weatherConfig,
        seedSalt: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      };
      await saveCurrentChar();
    },
    async applyCountryPreset(countryCode, mode = 'merge') {
      const customFound = globalState.customPresets.find(p => p.id === countryCode);
      if (customFound) {
        currentCal.descriptor = deepClone(customFound.descriptor);
        if (mode === 'replace') {
          currentCal.items = deepClone(customFound.items || []);
        } else {
          const existingNames = new Set(currentCal.items.map(i => `${i.name}|${i.month}|${i.day}`));
          for (const it of (customFound.items || [])) {
            const k = `${it.name}|${it.month}|${it.day}`;
            if (!existingNames.has(k)) currentCal.items.push(deepClone(it));
          }
        }
        await saveCurrentChar();
        return { name: customFound.name, count: (customFound.items || []).length };
      }

      const info = findCountryInfo(countryCode);
      const holidays = await fetchNagerHolidays(countryCode);
      currentCal.descriptor = {
        ...defaultGregorianCalendar(),
        country: info.code,
        title: `${info.name}公历`,
        era: info.era || '',
        weekdays: info.weekdays || ['一', '二', '三', '四', '五', '六', '日'],
        disableBuiltinFestivals: info.code !== 'CN',
      };
      if (mode === 'replace') {
        currentCal.items = holidays;
      } else {
        const existingKeys = new Set(currentCal.items.map(i => `${i.name}|${i.month}|${i.day}`));
        for (const h of holidays) {
          const k = `${h.name}|${h.month}|${h.day}`;
          if (!existingKeys.has(k)) currentCal.items.push(h);
        }
      }
      await saveCurrentChar();
      return { name: info.name, count: holidays.length };
    },
    async applyCustomCalendar(descriptor, presetName = '') {
      currentCal.descriptor = {
        ...descriptor,
        kind: 'custom',
        id: descriptor.id || `custom:${Date.now().toString(36)}`,
        disableBuiltinFestivals: true,
      };
      currentCal.descriptor.country = currentCal.descriptor.id;
      if (presetName) {
        await this.saveCurrentAsPreset(presetName);
      } else {
        await saveCurrentChar();
      }
    },
    async appendCustomCalendarMonths(newMonths = []) {
      const valid = (Array.isArray(newMonths) ? newMonths : [])
        .map((m, i) => ({
          name: String(m?.name || `新阶段${i + 1}`).trim(),
          days: Math.min(366, Math.max(1, Number(m?.days) || 30)),
        }))
        .filter(m => m.name);
      if (!valid.length) return 0;
      const curDesc = currentCal.descriptor || defaultGregorianCalendar();
      const existingMonths = Array.isArray(curDesc.months) ? deepClone(curDesc.months) : [];
      currentCal.descriptor = {
        ...curDesc,
        kind: 'custom',
        id: curDesc.kind === 'custom' && curDesc.id ? curDesc.id : `custom:${Date.now().toString(36)}`,
        disableBuiltinFestivals: true,
        months: [...existingMonths, ...valid],
      };
      currentCal.descriptor.country = currentCal.descriptor.id;
      await saveCurrentChar();
      return valid.length;
    },
    async saveCurrentAsPreset(name) {
      const cleanName = String(name || '').trim();
      if (!cleanName) throw new Error('请先输入预设名称');
      const id = `custom_preset:${Date.now().toString(36)}`;
      const preset = {
        id,
        name: cleanName,
        descriptor: { ...deepClone(currentCal.descriptor), country: id },
        items: deepClone(currentCal.items),
      };
      globalState.customPresets = [preset, ...globalState.customPresets.filter(p => p.name !== cleanName)];
      currentCal.descriptor.country = id;
      await saveGlobal();
      await saveCurrentChar();
      return preset;
    },
    async deleteCustomPreset(presetId) {
      globalState.customPresets = globalState.customPresets.filter(p => p.id !== presetId);
      if (currentCal.descriptor?.country === presetId) {
        currentCal.descriptor.country = 'CN';
      }
      await saveGlobal();
      await saveCurrentChar();
    },
  };
}

// === src/ai.js ===
// AI 节日构想与日程推演服务：支持复用柏宝书/柏宝绘副 API、独立自定义副 API 及跟随主接口

const GENERATE_PROXY_URL = '/api/backends/chat-completions/generate';
const STATUS_PROXY_URL = '/api/backends/chat-completions/status';

const PROMPT_FESTIVAL_CONCEIVE = `[节日构想助手]
- 功能: 世界观与民俗构想助手（根据世界观设定与要求构想民俗节庆与重要纪念日）。
- 风格契合: 结合提供的角色卡设定、世界书、正文背景以及用户的设定要求，构想符合该世界观氛围的节日或重要纪念日（如奇幻、赛博朋克、中世纪、现代都市、修仙等），不可脱离背景编造突兀的现实节日。
- 要素规范: 构想每个节日名称、类型（festival 节日 或 anniversary 纪念日）、月份、日期、持续天数及背景说明。月份请使用数字（1 至该世界观最大月数），天数请勿超过对应月份上限。
- 输出要求: 只输出合法的 JSON 格式，不要输出任何其他多余文本。
- JSON 格式: {"festivals":[{"name":"节日名称","type":"festival或anniversary","month":数字月份,"day":数字日期,"days":持续天数,"note":"节日习俗或纪念由来"}]}`;

const PROMPT_SCHEDULE_DEDUCE = `[多日剧情统筹推演助手]
- 功能: 根据世界观、角色设定、近期剧情与用户的自由推演要求，一次性统筹推演未来 N 天（如 7 天或 14 天）的每日天气与关键事件/日程/播报。
- 核心原则:
  - 统筹规划: 结合用户要求，每天可包含 1 条当天天气（weathers），以及 0~3 条当天事件（events，如早间日程、日间大事件、晚间播报/物价/情报等）。
  - 留白自然: 如果某天没有大事件，不要强行编造，保持节奏张弛有度。
  - 时段标注（不拦截）: 每条事件可用 time 标注建议发生时段（如 "早间"、"日间"、"晚间"、"全天"），当天都会提供给模型参考，避免剧情跳时间导致漏触发。
  - 天气 type 枚举: sunny, partly_cloudy, cloudy, overcast, light_rain, moderate_rain, heavy_rain, thunderstorm, light_snow, heavy_snow, sunny_hot, foggy。
  - 可在事件 note 或天气 prompt 中自然使用 {{random:选项A,选项B}} 随机宏。
- 输出要求: 只输出合法的 JSON 格式，不要输出任何其他多余文本。
- JSON 格式: {"weathers":[{"month":数字月份,"day":数字日期,"type":"cloudy","cn":"阴天","temp":16,"extreme":false,"prompt":"30~60字当日天气环境描写"}],"events":[{"title":"事件/日程/播报名称","type":"todo或festival或anniversary","month":数字月份,"day":数字日期,"days":1,"time":"如 早间 / 日间·大事件 / 晚间 / 全天","location":"地点或空","note":"具体内容、影响或物价/线索说明"}]}`;

const PROMPT_WORKDAY_DEDUCE = `[角色作息推演助手]
- 功能: 根据角色卡设定、职业身份、世界观与近期剧情，推演符合角色生活节奏的工作日/休息日与24小时分时段作息提示词。
- 规则:
  - workdays 为一周中的工作日数字数组（周一=1...周六=6，周日=0；如单休/双休/轮班/修仙闭关等请贴合设定）。
  - workdayPrompt 与 holidayPrompt 为全天基础提示（各40~80字），供模型感知角色忙闲与氛围。
  - timeSlots 为 2~4 个典型时段（dayType 取 "all" / "workday" / "holiday"，startTime 与 endTime 为 "HH:MM"），prompt 可自然融入 {{random:选项1,选项2}} 增添变化。
- 输出要求: 只输出合法的 JSON 格式，不要输出任何其他多余文本。
- JSON 格式: {"workdays":[1,2,3,4,5],"holidayOverlapStrategy":"festival_overrides","workdayPrompt":"工作日整体状态提示","holidayPrompt":"休息日或节假日整体状态提示","timeSlots":[{"dayType":"workday","startTime":"09:00","endTime":"18:00","prompt":"该时段角色通常在做的事与可联系程度"}]}`;

const PROMPT_WEATHER_DEDUCE = `[环境天气推演助手]
- 功能: 结合世界观时代（现代/古代/末日/奇幻）、当前剧情日期、所在地点与剧情氛围，推演一段沉浸感强的当日天气与环境描写。
- type 必须从以下枚举中选一个: sunny, partly_cloudy, cloudy, overcast, light_rain, moderate_rain, heavy_rain, thunderstorm, light_snow, heavy_snow, sunny_hot, foggy。
- temp 为合理整数摄氏度；extreme 表示是否属于极端天气（true/false）；prompt 为环境气象提示词（可酌情结合 {{random:细节A,细节B}} 随机微调氛围）。
- 输出要求: 只输出合法的 JSON 格式，不要输出任何其他多余文本。
- JSON 格式: {"type":"light_rain","cn":"小雨","temp":16,"extreme":false,"prompt":"细雨淅沥，青石板泛着湿润微光，空气中透着微凉草木气息。"}`;

const PROMPT_CALENDAR_DEDUCE = `[世界观与阶段历法推演助手]
- 功能: 根据角色卡、世界书、剧情记忆与用户要求，设计一套完全贴合当前世界观或玩法的自定义历法（支持传统架空历法、修仙纪年、也支持末日求生/副本阶段式历法，例如新手期7天、第一天灾60天、休整期14天等，每个阶段/月份的天数可以各不相同）。
- 字段规范:
  - title: 历法名称（如 "末日天灾阶段历"、"星海纪元历"）。
  - era: 纪年或阶段前缀（可为空）。
  - currentYear: 初始年份/轮次整数（通常为 1）。
  - weekdayCycle: 一周/一旬天数（通常为 7，也可自定义如 5/10）。
  - weekdays: 长度等于 weekdayCycle 的星期名数组。
  - months: 阶段或月份数组，每项包含 {"name":"阶段或月份名","days":天数}，天数支持 1~366 天且各阶段天数可不同。
  - note: 简短的历法说明。
- 输出要求: 只输出合法的 JSON 格式，不要输出任何其他多余文本。
- JSON 格式: {"title":"末日求生阶段历","era":"末日","currentYear":1,"weekdayCycle":7,"weekdays":["一","二","三","四","五","六","日"],"months":[{"name":"新手期","days":7},{"name":"第一天灾·极寒","days":60},{"name":"短暂休整期","days":14}],"note":"前7天为新手保护期，随后进入60天极寒天灾。"}`;

function normalizeBaseUrl(url) {
  let u = String(url || '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (!/\/v\d+$/.test(u) && !/\/chat\/completions$/.test(u)) u += '/v1';
  return u.replace(/\/chat\/completions$/, '');
}

function labelForBaibaiKey(key) {
  const lower = String(key || '').toLowerCase();
  if (lower === 'baibai_book') return '柏宝书';
  if (lower.includes('draw') || lower.includes('paint') || lower.includes('hui') || lower.includes('image')) return '柏宝绘';
  if (lower.includes('baibai')) return '柏宝系列';
  return key;
}

/** 自动发现柏宝书 / 柏宝绘已保存的副 API 渠道 */
function discoverBaibaiChannels() {
  const ctx = getStContext();
  const ext = ctx?.extensionSettings;
  if (!ext || typeof ext !== 'object') return [];
  const results = [];
  const seen = new Set();

  const keys = Object.keys(ext).sort((a, b) => {
    if (a === 'baibai_book') return -1;
    if (b === 'baibai_book') return 1;
    return a.localeCompare(b);
  });

  for (const key of keys) {
    if (!/baibai/i.test(key)) continue;
    const bucket = ext[key];
    const list = Array.isArray(bucket?.channels) ? bucket.channels : [];
    const sourceLabel = labelForBaibaiKey(key);
    for (const ch of list) {
      if (!ch || typeof ch !== 'object' || !ch.url || !ch.model) continue;
      const compositeKey = `${key}:${ch.id || `${ch.url}|${ch.model}`}`;
      if (seen.has(compositeKey)) continue;
      seen.add(compositeKey);
      results.push({
        key: compositeKey,
        id: String(ch.id || compositeKey),
        sourceKey: key,
        sourceLabel,
        name: String(ch.name || ch.model || '未命名渠道').trim(),
        url: String(ch.url || '').trim(),
        apiKey: String(ch.key || '').trim(),
        model: String(ch.model || '').trim(),
        temperature: Number.isFinite(Number(ch.temperature)) ? Number(ch.temperature) : 0.8,
        maxTokens: Number.isFinite(Number(ch.maxTokens)) ? Number(ch.maxTokens) : 2048,
        stream: Boolean(ch.stream),
        excludeParams: Array.isArray(ch.excludeParams) ? ch.excludeParams.map(String).filter(Boolean) : [],
      });
    }
  }
  return results;
}

function cleanStorySnippet(raw) {
  let text = String(raw || '');
  if (!text) return '';
  const ctx = getStContext();
  const extraTags = Array.isArray(ctx?.extensionSettings?.baibai_book?.customStripTags)
    ? ctx.extensionSettings.baibai_book.customStripTags
    : [];
  const tags = Array.from(new Set(['think', 'thinking', 'thought', 'thoughts', 'reasoning', 'analysis', ...extraTags]))
    .map(t => String(t || '').trim().replace(/^<\/?|>$/g, '').replace(/[<>/\\\s.*+?^${}()|[\]]/g, ''))
    .filter(Boolean);
  for (const tag of tags) {
    try {
      text = text.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '');
    } catch {}
  }
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function parseAiJsonObject(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(candidate);
  } catch {}
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    } catch {}
  }
  return null;
}

function extractCompletionContent(data) {
  if (!data || typeof data !== 'object') return '';
  const choice = data.choices?.[0];
  const msg = choice?.message?.content ?? choice?.text ?? data.content ?? '';
  if (typeof msg === 'string') return msg.trim();
  if (Array.isArray(msg)) return msg.map(p => (typeof p === 'string' ? p : p?.text || '')).join('').trim();
  return '';
}

async function readSseStream(resp) {
  const reader = resp.body?.getReader?.();
  if (!reader) {
    const data = await resp.json().catch(() => null);
    return extractCompletionContent(data);
  }
  const decoder = new TextDecoder();
  let buf = '';
  let out = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      const t = line.trim();
      if (!t || !t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const json = JSON.parse(payload);
        if (json?.error) throw new Error(json.error.message || '接口返回错误');
        const delta = json?.choices?.[0]?.delta?.content ?? json?.choices?.[0]?.message?.content ?? json?.choices?.[0]?.text;
        if (typeof delta === 'string') out += delta;
      } catch (err) {
        if (err && err.message && !/JSON/i.test(err.message)) throw err;
      }
    }
  }
  return out.trim();
}

function createCalendarAiService({ store }) {
  function resolveChannel() {
    const aiCfg = store.getGlobal().aiConfig || {};
    const key = String(aiCfg.channelKey || '__auto__');

    if (key === '__main__') {
      return { kind: 'main', name: '跟随酒馆主接口' };
    }
    if (key === '__custom__') {
      const c = aiCfg.customApi || {};
      return {
        kind: 'proxy',
        name: c.model ? `独立副 API · ${c.model}` : '独立副 API',
        url: String(c.url || '').trim(),
        apiKey: String(c.key || '').trim(),
        model: String(c.model || '').trim(),
        temperature: Number.isFinite(Number(c.temperature)) ? Number(c.temperature) : 0.8,
        maxTokens: Number.isFinite(Number(c.maxTokens)) ? Number(c.maxTokens) : 2048,
        stream: Boolean(c.stream),
        excludeParams: [],
      };
    }

    const discovered = discoverBaibaiChannels();
    if (key !== '__auto__') {
      const found = discovered.find(ch => ch.key === key);
      if (found) return { kind: 'proxy', ...found };
    }
    if (discovered.length > 0) {
      return { kind: 'proxy', ...discovered[0] };
    }
    const c = aiCfg.customApi || {};
    if (c.url && c.model) {
      return {
        kind: 'proxy',
        name: `独立副 API · ${c.model}`,
        url: String(c.url || '').trim(),
        apiKey: String(c.key || '').trim(),
        model: String(c.model || '').trim(),
        temperature: Number.isFinite(Number(c.temperature)) ? Number(c.temperature) : 0.8,
        maxTokens: Number.isFinite(Number(c.maxTokens)) ? Number(c.maxTokens) : 2048,
        stream: Boolean(c.stream),
        excludeParams: [],
      };
    }
    return { kind: 'main', name: '跟随酒馆主接口' };
  }

  async function requestCompletion(messages, overrideChannel = null) {
    const ctx = getStContext();
    if (!ctx) throw new Error('SillyTavern 上下文不可用');
    const channel = overrideChannel || resolveChannel();

    if (channel.kind === 'main') {
      if (typeof ctx.generateRaw !== 'function') {
        throw new Error('当前酒馆不支持跟随主接口，请在设置中填写独立副 API 或选用柏宝书渠道');
      }
      const promptText = messages.map(m => `${m.role === 'system' ? '[System]\n' : ''}${m.content}`).join('\n\n');
      const res = await ctx.generateRaw({ prompt: promptText, responseLength: 2048 });
      const content = String(res || '').trim();
      if (!content) throw new Error('主接口返回空内容');
      return content;
    }

    if (!channel.url || !channel.model) {
      throw new Error('副 API 接口地址或模型未填写完整，请在「设置 → 接口与注入」中配置');
    }

    const body = {
      chat_completion_source: 'openai',
      reverse_proxy: normalizeBaseUrl(channel.url),
      proxy_password: channel.apiKey || '',
      model: channel.model,
      messages,
      temperature: Number.isFinite(Number(channel.temperature)) ? Number(channel.temperature) : 0.8,
      max_tokens: Number.isFinite(Number(channel.maxTokens)) ? Number(channel.maxTokens) : 2048,
      stream: Boolean(channel.stream),
    };
    for (const p of channel.excludeParams || []) {
      const k = String(p || '').trim();
      if (k) delete body[k];
    }

    const headers = typeof ctx.getRequestHeaders === 'function'
      ? ctx.getRequestHeaders()
      : { 'Content-Type': 'application/json' };

    const resp = await hostFetch(GENERATE_PROXY_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`副 API 请求失败 (${resp.status})：${errText.slice(0, 200)}`);
    }
    if (body.stream) {
      const text = await readSseStream(resp);
      if (!text) throw new Error('流式接口返回空内容');
      return text;
    }
    const data = await resp.json().catch(() => null);
    if (data?.error) throw new Error(data.error.message || '接口返回错误');
    const content = extractCompletionContent(data);
    if (!content) throw new Error('接口返回空内容');
    return content;
  }

  function resolveAllMacros(input, ctx) {
    let text = String(input == null ? '' : input);
    if (!text) return '';
    text = resolveRandomMacros(text);
    if (typeof ctx?.substituteParams === 'function') {
      try { text = String(ctx.substituteParams(text)); } catch {}
    }
    return resolveRandomMacros(text);
  }

  async function collectActiveWorldInfo(ctx, scanTexts) {
    if (!ctx) return { before: '', after: '', combined: '' };
    try {
      const bb = ctx.extensionSettings?.baibai_book || {};
      const excludedBooks = new Set((Array.isArray(bb.excludedWorldNames) ? bb.excludedWorldNames : []).map(s => String(s || '').toLowerCase()));
      const compiled = (Array.isArray(bb.excludedWorldInfoPatterns) ? bb.excludedWorldInfoPatterns : [])
        .filter(Boolean)
        .map(pat => {
          try { return new RegExp(pat, 'i'); } catch { return String(pat).toLowerCase(); }
        });
      const isExcluded = entry => {
        const book = String(entry?.world || entry?.book || '').toLowerCase();
        if (book && excludedBooks.has(book)) return true;
        const comment = String(entry?.comment || entry?.name || '');
        if (!comment) return false;
        return compiled.some(rule => rule instanceof RegExp ? rule.test(comment) : comment.toLowerCase().includes(rule));
      };

      const chatArg = scanTexts.slice().reverse();
      const mod = await host.Function('p', 'return import(new URL(p, location.href).href)')('/scripts/world-info.js');

      if (typeof mod?.checkWorldInfo === 'function') {
        try {
          const res = await mod.checkWorldInfo(chatArg, 100000, true);
          const set = res?.allActivatedEntries;
          const entries = set ? Array.from(set instanceof Map ? set.values() : set) : [];
          const rank = e => (e.position === 0 ? 0 : e.position === 1 ? 1 : e.position === 4 ? 3 : 2);
          const kept = entries
            .filter(e => e && !e.disable && typeof e.content === 'string' && e.content.trim() && !isExcluded(e))
            .map((e, i) => ({ e, i }))
            .sort((x, y) => {
              const rx = rank(x.e), ry = rank(y.e);
              if (rx !== ry) return rx - ry;
              if (rx === 3) {
                const dx = Number(x.e.depth) || 0, dy = Number(y.e.depth) || 0;
                if (dx !== dy) return dy - dx;
              }
              const ox = Number(x.e.order) || 0, oy = Number(y.e.order) || 0;
              if (ox !== oy) return ox - oy;
              return x.i - y.i;
            })
            .map(item => item.e);

          const fmt = e => (e.comment ? `[${e.comment}] ${e.content.trim()}` : e.content.trim());
          const before = resolveAllMacros(kept.filter(e => e.position === 0).map(fmt).join('\n\n'), ctx);
          const after = resolveAllMacros(kept.filter(e => e.position !== 0).map(fmt).join('\n\n'), ctx);
          const combined = [before, after].filter(Boolean).join('\n\n');
          if (combined) return { before, after, combined };
        } catch {}
      }

      if (typeof mod?.getWorldInfoPrompt === 'function') {
        const wi = await mod.getWorldInfoPrompt(chatArg, 100000, true);
        const before = resolveAllMacros(String(wi?.worldInfoBefore || '').trim(), ctx);
        const depthText = Array.isArray(wi?.worldInfoDepth)
          ? wi.worldInfoDepth.slice().sort((x, y) => (Number(y.depth) || 0) - (Number(x.depth) || 0))
              .map(d => (Array.isArray(d.entries) ? d.entries.join('\n') : '')).filter(Boolean).join('\n')
          : '';
        const after = resolveAllMacros([String(wi?.worldInfoAfter || '').trim(), depthText].filter(Boolean).join('\n\n'), ctx);
        const combined = [before, after].filter(Boolean).join('\n\n');
        return { before, after, combined };
      }
    } catch {}
    return { before: '', after: '', combined: '' };
  }

  async function gatherStoryContext() {
    const ctx = getStContext();
    const msgs = getChatMessages();
    const aiCtxCfg = store.getGlobal().aiConfig?.context || {};
    const includeWorldInfo = aiCtxCfg.includeWorldInfo !== false;
    const includeBaiBaiHistory = aiCtxCfg.includeBaiBaiHistory !== false;
    const recentCount = Math.max(0, Math.min(50, Number(aiCtxCfg.recentFloors ?? 10)));

    const charName = ctx?.name2 || '';
    const userName = ctx?.name1 || '用户';
    const charObj = (ctx?.characterId != null && Array.isArray(ctx?.characters))
      ? ctx.characters[ctx.characterId]
      : null;

    // 完整发送角色卡设定（不再硬截断）
    const personaDesc = String(ctx?.powerUserSettings?.persona_description || '').trim();
    const charDesc = resolveAllMacros([
      charName ? `角色名：${charName}` : '',
      charObj?.description ? `角色设定：\n${String(charObj.description).trim()}` : '',
      charObj?.personality ? `性格设定：\n${String(charObj.personality).trim()}` : '',
      charObj?.scenario ? `场景设定：\n${String(charObj.scenario).trim()}` : '',
      personaDesc ? `玩家人设（${userName}）：\n${personaDesc}` : '',
    ].filter(Boolean).join('\n\n'), ctx);

    // 近期楼层完整正文（可配楼层数，不再硬截断 500 字）
    const validMsgs = msgs.filter(m => m && !m.is_system && typeof m.mes === 'string' && m.mes.trim());
    const slicedMsgs = recentCount > 0 ? validMsgs.slice(-recentCount) : [];
    const recentFloors = slicedMsgs
      .map(m => `${m.is_user ? userName : (m.name || charName || '角色')}：${cleanStorySnippet(m.mes)}`)
      .join('\n\n');

    // 完整读取激活的世界书（角色前 + 角色后 + @D 深度条目，遵守柏宝书排除规则）
    let worldInfoBefore = '';
    let worldInfoAfter = '';
    if (includeWorldInfo) {
      const scanTexts = slicedMsgs.map(m => cleanStorySnippet(m.mes)).filter(Boolean);
      const wi = await collectActiveWorldInfo(ctx, scanTexts);
      worldInfoBefore = wi.before;
      worldInfoAfter = wi.after;
    }

    // 柏宝书剧情压缩历史（不再硬截断 2200 字）
    let bbsHistory = '';
    const bbs = getBaiBaiBookApi();
    if (includeBaiBaiHistory && bbs && typeof bbs.getHistory === 'function') {
      try {
        const h = bbs.getHistory({ before: msgs.length });
        bbsHistory = String(h?.relativeText || h?.text || '').trim();
      } catch {}
    }

    const assembledContext = [
      worldInfoBefore ? `【世界书（角色前）】\n${worldInfoBefore}` : '',
      charDesc ? `【完整角色卡与人设】\n${charDesc}` : '',
      worldInfoAfter ? `【世界书（角色后与深度条目）】\n${worldInfoAfter}` : '',
      bbsHistory ? `【柏宝书剧情记忆】\n${bbsHistory}` : '',
      recentFloors ? `【近期剧情前文（最近 ${slicedMsgs.length} 楼）】\n${recentFloors}` : '',
    ].filter(Boolean).join('\n\n');

    return {
      assembledContext,
      charDesc,
      worldInfoBefore,
      worldInfoAfter,
      bbsHistory,
      recentFloors,
      userName,
      charName,
    };
  }

  return {
    discoverChannels: discoverBaibaiChannels,
    resolveChannel,
    getDefaultPrompts: () => ({
      festival: PROMPT_FESTIVAL_CONCEIVE,
      schedule: PROMPT_SCHEDULE_DEDUCE,
      workday: PROMPT_WORKDAY_DEDUCE,
      weather: PROMPT_WEATHER_DEDUCE,
      calendar: PROMPT_CALENDAR_DEDUCE,
    }),
    async fetchModels(url, apiKey) {
      const ctx = getStContext();
      if (!ctx) throw new Error('SillyTavern 上下文不可用');
      if (!url) throw new Error('请先填写副 API 接口地址');
      const headers = typeof ctx.getRequestHeaders === 'function'
        ? ctx.getRequestHeaders()
        : { 'Content-Type': 'application/json' };
      const resp = await hostFetch(STATUS_PROXY_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          chat_completion_source: 'openai',
          reverse_proxy: normalizeBaseUrl(url),
          proxy_password: apiKey || '',
        }),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(`拉取模型失败 (${resp.status})：${text.slice(0, 140)}`);
      }
      const data = await resp.json().catch(() => null);
      const list = data?.data ?? data?.models ?? [];
      if (!Array.isArray(list)) return [];
      return list.map(m => (typeof m === 'string' ? m : m?.id)).filter(Boolean).sort();
    },
    async testChannel(overrideChannel = null) {
      try {
        const reply = await requestCompletion(
          [{ role: 'user', content: '请只回复 ok 两个字母。' }],
          overrideChannel
        );
        return { ok: true, message: `连通正常：${reply.slice(0, 40)}` };
      } catch (err) {
        return { ok: false, message: err?.message || String(err) };
      }
    },
    async conceiveFestivals({ setting = '', count = 3 } = {}) {
      const calState = store.getCurrentCalendar();
      const desc = calState.descriptor || defaultGregorianCalendar();
      const maxMonths = desc.months?.length || 12;
      const monthSchemaText = (desc.months || []).map((m, i) => `${i + 1}.${m.name}(${m.days}天)`).join('、');
      const customItems = calState.items || [];
      const disableBuiltin = Boolean(desc.disableBuiltinFestivals);
      const existing = [...(disableBuiltin ? [] : BUILTIN_FESTIVALS), ...customItems]
        .slice(0, 30)
        .map(it => `${it.month}月${it.day}日：${it.name}`);

      const storyCtx = await gatherStoryContext();
      const userParts = [
        storyCtx.assembledContext,
        `【当前历法】${desc.title || '公历'}（共 ${maxMonths} 个月/阶段：${monthSchemaText || '标准12月'}）`,
        existing.length ? `【已有节日参考（请勿重复）】\n${existing.join('、')}` : '',
        setting ? `【用户特别要求/世界观】${setting}` : '',
        `请构想 ${Math.max(1, Math.min(8, Number(count) || 3))} 个契合世界观的节日或纪念日，只返回 JSON。`,
      ].filter(Boolean).join('\n\n');

      const customSys = String(store.getGlobal().aiConfig?.prompts?.festival || '').trim();
      const reply = await requestCompletion([
        { role: 'system', content: customSys || PROMPT_FESTIVAL_CONCEIVE },
        { role: 'user', content: userParts },
      ]);
      const parsed = parseAiJsonObject(reply);
      const festivals = Array.isArray(parsed?.festivals) ? parsed.festivals : [];
      return festivals.map((item, idx) => {
        const m = Math.min(maxMonths, Math.max(1, Number(item.month) || 1));
        const maxDay = Number(desc.months?.[m - 1]?.days) || 31;
        return {
          id: `ai:festival:${Date.now().toString(36)}:${idx}`,
          name: String(item.name || '未命名节日').trim(),
          type: item.type === 'anniversary' ? 'anniversary' : 'festival',
          month: m,
          day: Math.min(maxDay, Math.max(1, Number(item.day) || 1)),
          days: Math.max(1, Number(item.days) || 1),
          note: String(item.note || '').trim(),
          selected: true,
        };
      });
    },
    async deduceSchedules({ days = 7, focus = '' } = {}) {
      const calState = store.getCurrentCalendar();
      const desc = calState.descriptor || defaultGregorianCalendar();
      const maxMonths = desc.months?.length || 12;
      const monthSchemaText = (desc.months || []).map((m, i) => `${i + 1}.${m.name}(${m.days}天)`).join('、');
      const msgs = getChatMessages();
      const timeInfo = readPhoneTime(msgs);
      const now = new Date();
      const currentDateStr = timeInfo?.date || `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
      const locInfo = resolveStoryLocation(msgs);
      const loc = locInfo.location || calState.weatherConfig?.defaultCity || '未指定';

      const storyCtx = await gatherStoryContext();
      const userParts = [
        storyCtx.assembledContext,
        `【当前历法结构】${desc.title || '公历'}（共 ${maxMonths} 个月/阶段：${monthSchemaText || '标准12月'}；month 请填对应序号 1~${maxMonths}，day 请填该阶段内第几天）`,
        `【当前剧情时间】${currentDateStr}${timeInfo?.time ? ` ${timeInfo.time}` : ''}`,
        `【当前地点】${loc}`,
        `【推演天数】未来 ${Math.max(1, Math.min(14, Number(days) || 7))} 天`,
        focus ? `【用户推演要求】${focus}` : '【用户推演要求】推演未来每天的天气、日程与可能的大事件（无大事件的天可留空）。',
        '请一次性返回统筹推演 JSON（包含 weathers 与 events）。',
      ].filter(Boolean).join('\n\n');

      const customSys = String(store.getGlobal().aiConfig?.prompts?.schedule || '').trim();
      const reply = await requestCompletion([
        { role: 'system', content: customSys || PROMPT_SCHEDULE_DEDUCE },
        { role: 'user', content: userParts },
      ]);
      const parsed = parseAiJsonObject(reply);
      const validTypes = new Set(['sunny', 'partly_cloudy', 'cloudy', 'overcast', 'light_rain', 'moderate_rain', 'heavy_rain', 'thunderstorm', 'light_snow', 'heavy_snow', 'sunny_hot', 'foggy']);
      const rawEvents = Array.isArray(parsed?.events)
        ? parsed.events
        : (Array.isArray(parsed?.schedules) ? parsed.schedules : []);
      const rawWeathers = Array.isArray(parsed?.weathers) ? parsed.weathers : [];

      const events = rawEvents.map((item, idx) => {
        const m = Math.min(maxMonths, Math.max(1, Number(item.month) || 1));
        const maxDay = Number(desc.months?.[m - 1]?.days) || 31;
        return {
          id: `ai:plan:ev:${Date.now().toString(36)}:${idx}`,
          title: String(item.title || item.name || '事件安排').trim(),
          type: ['festival', 'anniversary', 'todo'].includes(item.type) ? item.type : 'todo',
          month: m,
          day: Math.min(maxDay, Math.max(1, Number(item.day) || 1)),
          time: String(item.time || '').trim(),
          location: String(item.location || '').trim(),
          note: String(item.note || '').trim(),
          days: Math.max(1, Number(item.days) || 1),
          selected: true,
        };
      });

      const weathers = rawWeathers.map((w, idx) => {
        const m = Math.min(maxMonths, Math.max(1, Number(w.month) || 1));
        const maxDay = Number(desc.months?.[m - 1]?.days) || 31;
        return {
          id: `ai:plan:we:${Date.now().toString(36)}:${idx}`,
          month: m,
          day: Math.min(maxDay, Math.max(1, Number(w.day) || 1)),
          type: validTypes.has(String(w.type)) ? String(w.type) : 'cloudy',
          cn: String(w.cn || '多云').trim(),
          temp: Number.isFinite(Number(w.temp)) ? Math.round(Number(w.temp)) : 20,
          extreme: Boolean(w.extreme),
          customPrompt: String(w.prompt || '').trim(),
          selected: true,
        };
      });

      return { events, weathers };
    },
    async deduceCalendar({ requirement = '', mode = 'replace' } = {}) {
      const isAppend = mode === 'append';
      const calState = store.getCurrentCalendar();
      const curDesc = calState.descriptor || defaultGregorianCalendar();
      const existingSchema = (curDesc.months || []).map((m, i) => `${i + 1}.${m.name}(${m.days}天)`).join('、');

      const storyCtx = await gatherStoryContext();
      const userParts = [
        storyCtx.assembledContext,
        isAppend
          ? `【当前已有历法与阶段（请勿重复或修改）】${curDesc.title || '自定义历法'}：${existingSchema || '无'}\n【任务】请仅推演紧接在已有阶段之后的 1~3 个新阶段（JSON 中的 months 数组只包含本次新增的阶段，不要重复输出已有阶段）。`
          : '',
        requirement
          ? `【用户历法/阶段要求】${requirement}`
          : (isAppend
              ? '【用户历法/阶段要求】根据最新剧情与世界书，推演接下来要进入的新阶段名称与天数。'
              : '【用户历法/阶段要求】请根据上述世界观与玩法设计一套贴合的自定义历法或阶段历（每个阶段/月份天数可不同）。'),
        '请只返回合法的历法结构 JSON。',
      ].filter(Boolean).join('\n\n');

      const customSys = String(store.getGlobal().aiConfig?.prompts?.calendar || '').trim();
      const reply = await requestCompletion([
        { role: 'system', content: customSys || PROMPT_CALENDAR_DEDUCE },
        { role: 'user', content: userParts },
      ]);
      const parsed = parseAiJsonObject(reply);
      if (!parsed || typeof parsed !== 'object') return null;
      const rawMonths = Array.isArray(parsed.months) ? parsed.months : [];
      const months = rawMonths
        .map((m, idx) => ({
          name: String(m?.name || `第${idx + 1}阶段`).trim(),
          days: Math.min(366, Math.max(1, Number(m?.days) || 30)),
        }))
        .filter(m => m.name);
      if (!months.length) return null;
      const weekdayCycle = Math.min(14, Math.max(1, Number(parsed.weekdayCycle) || 7));
      const rawWk = Array.isArray(parsed.weekdays) ? parsed.weekdays.map(s => String(s || '').trim()).filter(Boolean) : [];
      const defaultWk = ['一', '二', '三', '四', '五', '六', '日'];
      const weekdays = Array.from({ length: weekdayCycle }, (_, i) => rawWk[i] || defaultWk[i] || `${i + 1}`);
      return {
        mode: isAppend ? 'append' : 'replace',
        title: String(parsed.title || curDesc.title || '自定义历法').trim(),
        era: String(parsed.era || curDesc.era || '').trim(),
        currentYear: Math.max(1, Number(parsed.currentYear) || curDesc.currentYear || 1),
        weekdayCycle,
        weekdays,
        months,
        note: String(parsed.note || '').trim(),
      };
    },
    async deduceWorkday({ note = '' } = {}) {
      const storyCtx = await gatherStoryContext();
      const userParts = [
        storyCtx.assembledContext,
        note ? `【用户补充要求】${note}` : '',
        '请根据上述信息推演一套贴合角色身份的工作日/节假日与24小时分时段作息配置，只返回 JSON。',
      ].filter(Boolean).join('\n\n');

      const customSys = String(store.getGlobal().aiConfig?.prompts?.workday || '').trim();
      const reply = await requestCompletion([
        { role: 'system', content: customSys || PROMPT_WORKDAY_DEDUCE },
        { role: 'user', content: userParts },
      ]);
      const parsed = parseAiJsonObject(reply);
      if (!parsed || typeof parsed !== 'object') return null;
      const workdays = Array.isArray(parsed.workdays)
        ? parsed.workdays.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6)
        : [1, 2, 3, 4, 5];
      const timeSlots = Array.isArray(parsed.timeSlots)
        ? parsed.timeSlots.slice(0, 8).map(s => ({
            dayType: String(s?.dayType || 'all'),
            startTime: /^\d{2}:\d{2}$/.test(String(s?.startTime || '')) ? String(s.startTime) : '09:00',
            endTime: /^\d{2}:\d{2}$/.test(String(s?.endTime || '')) ? String(s.endTime) : '18:00',
            prompt: String(s?.prompt || '').trim(),
          })).filter(s => s.prompt)
        : [];
      return {
        enabled: true,
        workdays: workdays.length ? workdays : [1, 2, 3, 4, 5],
        holidayOverlapStrategy: parsed.holidayOverlapStrategy === 'overlap' ? 'overlap' : 'festival_overrides',
        workdayPrompt: String(parsed.workdayPrompt || '').trim(),
        holidayPrompt: String(parsed.holidayPrompt || '').trim(),
        timeSlots,
      };
    },
    async deduceWeather({ mood = '' } = {}) {
      const msgs = getChatMessages();
      const timeInfo = readPhoneTime(msgs);
      const locInfo = resolveStoryLocation(msgs);
      const calState = store.getCurrentCalendar();
      const loc = locInfo.location || calState.weatherConfig?.defaultCity || '未指定';
      const era = calState.weatherConfig?.worldEra || 'auto';
      const storyCtx = await gatherStoryContext();
      const userParts = [
        storyCtx.assembledContext,
        `【当前时间】${[timeInfo?.date, timeInfo?.weekday, timeInfo?.time].filter(Boolean).join(' ') || '未知'}`,
        `【当前地点】${loc}（文风设定：${era}）`,
        mood ? `【氛围/天气偏好】${mood}` : '',
        '请推演今日最契合剧情与地点的天气及环境提示词，只返回 JSON。',
      ].filter(Boolean).join('\n\n');

      const customSys = String(store.getGlobal().aiConfig?.prompts?.weather || '').trim();
      const reply = await requestCompletion([
        { role: 'system', content: customSys || PROMPT_WEATHER_DEDUCE },
        { role: 'user', content: userParts },
      ]);
      const parsed = parseAiJsonObject(reply);
      if (!parsed || typeof parsed !== 'object') return null;
      const validTypes = new Set(['sunny', 'partly_cloudy', 'cloudy', 'overcast', 'light_rain', 'moderate_rain', 'heavy_rain', 'thunderstorm', 'light_snow', 'heavy_snow', 'sunny_hot', 'foggy']);
      const type = validTypes.has(String(parsed.type)) ? String(parsed.type) : 'cloudy';
      return {
        type,
        cn: String(parsed.cn || '多云').trim().slice(0, 12),
        temp: Number.isFinite(Number(parsed.temp)) ? Math.round(Number(parsed.temp)) : 20,
        extreme: Boolean(parsed.extreme),
        customPrompt: String(parsed.prompt || '').trim(),
      };
    },
  };
}

// === src/inject.js ===
// 对话上下文自动注入与下一轮注入预览：通过 ST 原生 setExtensionPrompt 注入日历线索、作息与天气提示

function createPromptInjector({ store, calendarReader }) {
  function buildPreviewData() {
    const cfg = store.getGlobal().injectConfig || {};
    const depth = Number.isFinite(Number(cfg.depth)) ? Number(cfg.depth) : 1;
    const position = Number.isFinite(Number(cfg.position)) ? Number(cfg.position) : 1;
    const msgs = getChatMessages();
    const timeInfo = readPhoneTime(msgs);

    // 1. 日历线索
    let calText = '';
    if (cfg.injectCalendar) {
      try {
        const calCtx = calendarReader.context('');
        if (Array.isArray(calCtx?.events) && calCtx.events.length) {
          const lines = calCtx.events
            .map(e => resolveRandomMacros(formatCalendarEventPromptLine(e), { seed: `${timeInfo?.date || ''}_${e.id || e.name}` }))
            .filter(Boolean);
          if (lines.length) calText = `[日历线索：\n${lines.join('\n')}\n]`;
        }
      } catch {}
    }

    // 2. 作息/节假日提示
    let workdayText = '';
    if (cfg.injectWorkday) {
      try {
        const w = calendarReader.workdayPrompt();
        if (w?.prompt) workdayText = `[作息与节假日：\n${w.prompt}\n]`;
      } catch {}
    }

    // 3. 环境天气提示
    let weatherText = '';
    if (cfg.injectWeather) {
      try {
        const we = calendarReader.weatherPrompt();
        if (we?.prompt) weatherText = `[当前环境天气：\n${we.prompt}\n]`;
      } catch {}
    }

    const combined = [calText, workdayText, weatherText].filter(Boolean).join('\n\n');

    return {
      depth,
      position,
      positionLabel: position === 0 ? '主提示词后' : `聊天内 @ Depth ${depth}`,
      storyTime: [timeInfo?.date, timeInfo?.weekday, timeInfo?.time].filter(Boolean).join(' '),
      timeSource: timeInfo?.sourceLabel || (timeInfo?.source === 'story' ? '剧情时间' : '现实兜底'),
      sections: [
        { key: 'calendar', title: '日历线索', enabled: Boolean(cfg.injectCalendar), text: calText },
        { key: 'workday', title: '作息与节假日', enabled: Boolean(cfg.injectWorkday), text: workdayText },
        { key: 'weather', title: '环境天气与节气', enabled: Boolean(cfg.injectWeather), text: weatherText },
      ],
      calText,
      workdayText,
      weatherText,
      combined,
    };
  }

  function syncPrompts() {
    const ctx = getStContext();
    if (!ctx || typeof ctx.setExtensionPrompt !== 'function') return;

    const data = buildPreviewData();
    ctx.setExtensionPrompt(PROMPT_KEY_CALENDAR, data.calText, data.position, data.depth);
    ctx.setExtensionPrompt(PROMPT_KEY_WORKDAY, data.workdayText, data.position, data.depth);
    ctx.setExtensionPrompt(PROMPT_KEY_WEATHER, data.weatherText, data.position, data.depth);
  }

  function bindEvents() {
    const ctx = getStContext();
    const es = ctx?.eventSource;
    const ev = ctx?.event_types || {};
    if (!es || typeof es.on !== 'function') return;

    const onChatChanged = async () => {
      await store.syncCharacter();
      syncPrompts();
    };
    const onMessageChanged = () => {
      syncPrompts();
    };

    const chatEvents = [ev.CHAT_CHANGED].filter(Boolean);
    const msgEvents = [
      ev.MESSAGE_RECEIVED,
      ev.MESSAGE_SENT,
      ev.MESSAGE_SWIPED,
      ev.MESSAGE_EDITED,
      ev.MESSAGE_DELETED,
      ev.GENERATION_STARTED,
    ].filter(Boolean);

    chatEvents.forEach(name => es.on(name, onChatChanged));
    msgEvents.forEach(name => es.on(name, onMessageChanged));

    onDispose(() => {
      if (typeof es.removeListener === 'function') {
        chatEvents.forEach(name => es.removeListener(name, onChatChanged));
        msgEvents.forEach(name => es.removeListener(name, onMessageChanged));
      } else if (typeof es.off === 'function') {
        chatEvents.forEach(name => es.off(name, onChatChanged));
        msgEvents.forEach(name => es.off(name, onMessageChanged));
      }
    });
  }

  return {
    getPreview: buildPreviewData,
    syncPrompts,
    bindEvents,
  };
}

// === src/hot-reload.js ===
// 手机端友好的一键原地热更新（配合 loader.js 的 IndexedDB 缓存）

const LOADER_IDB_NAME = 'st_calendar_loader_db';
const LOADER_IDB_STORE = 'kv';

function openLoaderCacheDB() {
  return new Promise((resolve, reject) => {
    try {
      const idb = host.indexedDB || window.indexedDB;
      if (!idb) return reject(new Error('IndexedDB unavailable'));
      const req = idb.open(LOADER_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(LOADER_IDB_STORE)) {
          req.result.createObjectStore(LOADER_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (e) {
      reject(e);
    }
  });
}

async function saveLoaderCache(code, hash) {
  try {
    const db = await openLoaderCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(LOADER_IDB_STORE, 'readwrite');
      const s = tx.objectStore(LOADER_IDB_STORE);
      s.put(code, 'loader_bundle_code');
      s.put(hash, 'loader_bundle_hash');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
  try { host.localStorage?.setItem('st_calendar_loader_hash', hash); } catch {}
}

function fetchTextWithTimeout(url, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = host.setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error('timeout'));
    }, timeoutMs);
    hostFetch(url, { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then(text => {
        if (done) return;
        done = true;
        host.clearTimeout(timer);
        resolve(text);
      })
      .catch(err => {
        if (done) return;
        done = true;
        host.clearTimeout(timer);
        reject(err);
      });
  });
}

function firstFulfilledPromise(promises) {
  return new Promise((resolve, reject) => {
    let pending = promises.length;
    let firstErr = null;
    if (!pending) return reject(new Error('empty'));
    promises.forEach(p => {
      Promise.resolve(p).then(resolve, err => {
        if (!firstErr) firstErr = err;
        pending -= 1;
        if (pending === 0) reject(firstErr || new Error('all failed'));
      });
    });
  });
}

let reloadInFlight = false;

async function checkAndHotReload({ wasOpen = true, silentNoUpdate = false } = {}) {
  if (reloadInFlight) return { updated: false, busy: true };
  reloadInFlight = true;
  try {
    let sha = null;
    try {
      const raw = await fetchTextWithTimeout(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/${REPO_BRANCH}`, 4000);
      const json = JSON.parse(raw);
      if (json && typeof json.sha === 'string' && json.sha.length >= 7) sha = json.sha;
    } catch {}

    const buildUrls = (relPath) => {
      const ref = sha || REPO_BRANCH;
      const bust = sha ? '' : `?t=${Date.now()}`;
      return [
        `https://fastly.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
        `https://gcore.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
        `https://testingcf.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
        `https://cdn.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
        `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${ref}/${relPath}${bust}`,
      ];
    };

    const verRaw = await firstFulfilledPromise(buildUrls(VERSION_PATH).map(u => fetchTextWithTimeout(u, 6000)));
    const ver = JSON.parse(verRaw);
    const remoteHash = String(ver?.buildHash || '').trim();
    if (!remoteHash || remoteHash.toLowerCase() === String(BUILD_HASH).toLowerCase()) {
      if (!silentNoUpdate) notify('info', `已是最新版本 (${BUILD_HASH})`);
      return { updated: false };
    }

    const code = await firstFulfilledPromise(buildUrls(BUNDLE_PATH).map(u => fetchTextWithTimeout(u, 7000)));
    const head = String(code || '').slice(0, 240);
    const match = /ST-Calendar Bundle[^|]*\|\s*build\s+([0-9a-f]{6,40})/i.exec(head);
    if (!code || code.length < 200 || !match || match[1].toLowerCase() !== remoteHash.toLowerCase()) {
      throw new Error('远端脚本校验失败');
    }

    await saveLoaderCache(code, remoteHash);
    host.__ST_CALENDAR_REOPEN__ = Boolean(wasOpen);
    const oldHash = BUILD_HASH;
    cleanupRuntime();
    const fn = new Function(code);
    fn();
    notify('success', `已热更新：${oldHash} → ${remoteHash}`);
    return { updated: true, from: oldHash, to: remoteHash };
  } catch (err) {
    if (!silentNoUpdate) notify('warning', `检查更新失败：${err?.message || err}`);
    return { updated: false, error: err };
  } finally {
    reloadInFlight = false;
  }
}

// === src/ui/icons.js ===
// 零原生 Emoji 纯 SVG 图标库（UI 图标 + 天气图标）

function uiIcon(name) {
  const icons = {
    calendar: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    today: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/><circle cx="12" cy="15.5" r="2" fill="currentColor" stroke="none"/></svg>',
    month: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 3v3M20.5 4.5h-3M5 17v2.5M6.25 18.25h-2.5"/></svg>',
    tuning: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    prev: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
    lock: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
    undo: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    eye: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    palette: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".8" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".8" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".8" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".8" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.5-.75 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c3.31 0 6-2.69 6-6 0-4.96-4.49-9-10-9z"/></svg>',
  };
  return icons[name] || '';
}

function weatherSvgIcon(type) {
  const t = String(type || 'sunny');
  if (t === 'sunny' || t === 'sunny_hot') {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  }
  if (t === 'partly_cloudy') {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M17.66 6.34l1.41-1.41"/><path d="M16 12a4 4 0 0 0-7.46-2"/><path d="M7 19h10a4 4 0 0 0 0-8h-1.26A6 6 0 1 0 7 19z"/></svg>';
  }
  if (t === 'cloudy' || t === 'overcast') {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 19h11a4.5 4.5 0 0 0 .9-8.9A6 6 0 0 0 6.7 8.5 4.5 4.5 0 0 0 6.5 19z"/></svg>';
  }
  if (t === 'thunderstorm') {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 16h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7 7.2 4 4 0 0 0 6.5 16z"/><path d="M13 13l-2.5 5H13l-1.5 4"/></svg>';
  }
  if (t.includes('rain') || t.includes('drizzle') || t === 'sleet') {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 15h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7 6.2 4 4 0 0 0 6.5 15z"/><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/></svg>';
  }
  if (t.includes('snow')) {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 15h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7 6.2 4 4 0 0 0 6.5 15z"/><path d="M8 19h.01M12 19h.01M16 19h.01M10 21h.01M14 21h.01"/></svg>';
  }
  if (t === 'foggy' || t === 'windy') {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h13a3 3 0 1 0-3-3"/><path d="M3 14h16a3 3 0 1 1-3 3"/><path d="M3 18h9"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/></svg>';
}

// === src/ui/styles.js ===
// SmartTheme 自适应精进样式：极简无杂音、防透底、手机端 100dvh 锁死、屏蔽 ST 复选框伪元素

function injectCalendarStyles() {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#${ROOT_ID} {
  --stc-bg: rgb(from var(--SmartThemeChatTintColor, #18191e) r g b / 0.96);
  --stc-surface: color-mix(in srgb, var(--SmartThemeBodyColor, #e5e7eb) 6%, transparent);
  --stc-surface-2: color-mix(in srgb, var(--SmartThemeBodyColor, #e5e7eb) 11%, transparent);
  --stc-border: color-mix(in srgb, var(--SmartThemeBorderColor, #6b7280) 32%, transparent);
  --stc-text: var(--SmartThemeBodyColor, #e5e7eb);
  --stc-muted: color-mix(in srgb, var(--SmartThemeBodyColor, #e5e7eb) 56%, transparent);
  --stc-accent: var(--SmartThemeQuoteColor, #c89b6d);
  --stc-danger: #e05d5d;
  --stc-festival: #d97757;
  --stc-anniversary: #c46fa0;
  --stc-todo: #5a9bd5;
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100dvh !important;
  z-index: 2147482000 !important;
  display: none;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.56);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  padding: env(safe-area-inset-top, 12px) 12px env(safe-area-inset-bottom, 12px) 12px;
  box-sizing: border-box;
  font-family: var(--mainFontFamily, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  color: var(--stc-text);
  opacity: 0;
  transition: opacity 0.16s ease;
}

#${ROOT_ID}.is-open {
  display: flex;
  opacity: 1;
}

#${ROOT_ID} * {
  box-sizing: border-box;
}

#${ROOT_ID} input[type="checkbox"]::before,
#${ROOT_ID} input[type="checkbox"]:checked::before {
  content: none !important;
  display: none !important;
}

.stc-shell {
  width: min(520px, 100%);
  max-height: min(86dvh, 760px);
  background: var(--stc-bg);
  border: 1px solid var(--stc-border);
  border-radius: 18px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}

@media (max-width: 720px) {
  #${ROOT_ID} {
    padding: 0;
  }
  .stc-shell {
    width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
    border: none;
    padding-top: env(safe-area-inset-top, 0px);
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
}

.stc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--stc-border);
  flex-shrink: 0;
  gap: 8px;
}

.stc-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.stc-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stc-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.stc-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: var(--stc-surface);
  color: var(--stc-text);
  cursor: pointer;
  padding: 0;
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
}
.stc-icon-btn:hover {
  background: var(--stc-surface-2);
  border-color: var(--stc-border);
}
.stc-icon-btn:active {
  transform: scale(0.95);
}
.stc-icon-btn.is-sm {
  width: 28px;
  height: 28px;
  border-radius: 8px;
}
.stc-icon-btn.is-danger {
  color: var(--stc-danger);
}
.stc-icon-btn.is-spinning svg {
  animation: stc-spin 0.8s linear infinite;
}
@keyframes stc-spin {
  to { transform: rotate(360deg); }
}

.stc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 7px 14px;
  border-radius: 9px;
  border: 1px solid var(--stc-border);
  background: var(--stc-surface);
  color: var(--stc-text);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, opacity 0.14s ease;
}
.stc-btn:hover {
  background: var(--stc-surface-2);
}
.stc-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.stc-btn-primary {
  background: var(--stc-accent);
  border-color: var(--stc-accent);
  color: #fff;
}
.stc-btn-primary:hover {
  opacity: 0.9;
  background: var(--stc-accent);
}
.stc-btn-danger {
  color: var(--stc-danger);
  border-color: color-mix(in srgb, var(--stc-danger) 42%, transparent);
}
.stc-btn-sm {
  padding: 5px 10px;
  font-size: 12px;
}

.stc-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px 22px;
  scrollbar-width: none;
}
.stc-body::-webkit-scrollbar {
  display: none;
}

.stc-month-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.stc-month-center {
  text-align: center;
}
.stc-month-center small {
  display: block;
  font-size: 11px;
  color: var(--stc-muted);
}
.stc-month-center h2 {
  margin: 1px 0 0;
  font-size: 18px;
  font-weight: 650;
}

.stc-grid {
  display: grid;
  grid-template-columns: repeat(var(--stc-cols, 7), minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 14px;
}
.stc-weekday {
  text-align: center;
  font-size: 11.5px;
  color: var(--stc-muted);
  padding: 4px 0;
  font-weight: 500;
}
.stc-day {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: var(--stc-surface);
  color: var(--stc-text);
  font-size: 13px;
  cursor: pointer;
  padding: 4px 2px;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.stc-day:hover {
  background: var(--stc-surface-2);
}
.stc-day.is-today {
  border-color: var(--stc-accent);
  font-weight: 700;
}
.stc-day.is-selected {
  background: var(--stc-accent);
  color: #fff;
  border-color: var(--stc-accent);
}
.stc-dots {
  display: flex;
  gap: 3px;
  margin-top: 3px;
  min-height: 5px;
}
.stc-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  display: inline-block;
}
.stc-dot.festival { background: var(--stc-festival); }
.stc-dot.anniversary { background: var(--stc-anniversary); }
.stc-dot.todo { background: var(--stc-todo); }
.stc-day.is-selected .stc-dot { background: #fff; }

.stc-detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 0 8px;
  border-top: 1px solid var(--stc-border);
}
.stc-detail-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.stc-detail-date {
  font-size: 14px;
  font-weight: 600;
}
.stc-weather-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--stc-border);
  background: var(--stc-surface);
  color: var(--stc-text);
  font-size: 12px;
  cursor: pointer;
}
.stc-weather-pill:hover {
  background: var(--stc-surface-2);
}

.stc-events {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}
.stc-empty {
  text-align: center;
  font-size: 12.5px;
  color: var(--stc-muted);
  padding: 20px 10px;
  background: var(--stc-surface);
  border-radius: 12px;
}
.stc-event {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--stc-surface);
  border: 1px solid var(--stc-border);
}
.stc-event.is-done {
  opacity: 0.58;
}
.stc-event.is-done h3 {
  text-decoration: line-through;
}
.stc-event-bar {
  width: 3.5px;
  border-radius: 4px;
  flex-shrink: 0;
  background: var(--stc-accent);
}
.stc-event.festival .stc-event-bar { background: var(--stc-festival); }
.stc-event.anniversary .stc-event-bar { background: var(--stc-anniversary); }
.stc-event.todo .stc-event-bar { background: var(--stc-todo); }

.stc-event-body {
  flex: 1;
  min-width: 0;
}
.stc-event-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.stc-event-top h3 {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  word-break: break-word;
}
.stc-event-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.stc-tag {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--stc-surface-2);
  color: var(--stc-muted);
}
.stc-event-date {
  display: block;
  font-size: 11.5px;
  color: var(--stc-muted);
  margin-top: 2px;
}
.stc-event-note {
  margin: 5px 0 0;
  font-size: 12.5px;
  line-height: 1.45;
  opacity: 0.9;
}

.stc-card {
  background: var(--stc-surface);
  border: 1px solid var(--stc-border);
  border-radius: 12px;
  padding: 12px;
  margin-bottom: 10px;
}
.stc-label {
  display: block;
  font-size: 12px;
  color: var(--stc-muted);
  margin: 8px 0 4px;
}
.stc-input,
.stc-select,
.stc-textarea {
  width: 100%;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--stc-border);
  background: color-mix(in srgb, var(--stc-bg) 82%, #000 18%);
  color: var(--stc-text);
  font-size: 13px;
  font-family: inherit;
  outline: none;
}
.stc-input:focus,
.stc-select:focus,
.stc-textarea:focus {
  border-color: var(--stc-accent);
}
.stc-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  gap: 8px;
}
.stc-row-flex {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.stc-switch {
  width: 18px;
  height: 18px;
  accent-color: var(--stc-accent);
  cursor: pointer;
  flex-shrink: 0;
}

.stc-submodal-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.56);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  z-index: 20;
}
.stc-submodal {
  width: min(460px, 100%);
  max-height: 92%;
  background: var(--stc-bg);
  border: 1px solid var(--stc-border);
  border-radius: 16px;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.stc-submodal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--stc-border);
}
.stc-submodal-body {
  padding: 12px 14px 16px;
  overflow-y: auto;
  flex: 1;
  scrollbar-width: none;
}
.stc-submodal-body::-webkit-scrollbar {
  display: none;
}

.stc-tabs {
  display: flex;
  gap: 3px;
  overflow-x: auto;
  scrollbar-width: none;
}
.stc-tabs::-webkit-scrollbar {
  display: none;
}
.stc-tab {
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--stc-muted);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.stc-tab.is-active {
  background: var(--stc-surface-2);
  border-color: var(--stc-border);
  color: var(--stc-text);
}

.stc-pill-group {
  display: flex;
  gap: 4px;
}
.stc-day-pill {
  flex: 1;
  min-width: 0;
  padding: 7px 0;
  border-radius: 8px;
  border: 1px solid var(--stc-border);
  background: var(--stc-surface);
  color: var(--stc-text);
  font-size: 12px;
  cursor: pointer;
  text-align: center;
}
.stc-day-pill.is-active {
  background: var(--stc-accent);
  border-color: var(--stc-accent);
  color: #fff;
}

.stc-ai-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 10px;
  border-radius: 10px;
  background: var(--stc-surface);
  border: 1px solid var(--stc-border);
  margin-top: 8px;
}
.stc-ai-item-info {
  flex: 1;
  min-width: 0;
}
.stc-ai-item-info p {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--stc-muted);
}

.stc-divider {
  margin: 12px 0;
  border: none;
  border-top: 1px dashed var(--stc-border);
}
.stc-hint {
  font-size: 11.5px;
  color: var(--stc-muted);
  line-height: 1.45;
}

/* 浮动主题切换条 */
.stc-theme-bar {
  display: flex;
  gap: 6px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--stc-border);
  background: var(--stc-surface);
  overflow-x: auto;
  scrollbar-width: none;
  flex-shrink: 0;
}
.stc-theme-bar::-webkit-scrollbar {
  display: none;
}
.stc-theme-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--stc-border);
  background: var(--stc-bg);
  color: var(--stc-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.14s ease, transform 0.12s ease;
}
.stc-theme-chip.is-active {
  border-color: var(--stc-accent);
  box-shadow: 0 0 0 1px var(--stc-accent);
}
.stc-theme-swatch {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 1px solid rgba(128, 128, 128, 0.35);
  flex-shrink: 0;
}

/* 主题 2：手账纸韵 (paper) */
#${ROOT_ID}[data-theme="paper"] {
  --stc-bg: #f6f1e7;
  --stc-surface: #efe8da;
  --stc-surface-2: #e5dcc9;
  --stc-border: #d5c8b0;
  --stc-text: #3a3026;
  --stc-muted: #7c6d5c;
  --stc-accent: #a65d37;
  --stc-danger: #b84239;
  --stc-festival: #c45435;
  --stc-anniversary: #9c4a6a;
  --stc-todo: #457369;
}
#${ROOT_ID}[data-theme="paper"] .stc-shell {
  box-shadow: 0 24px 60px rgba(42, 30, 18, 0.32);
}
#${ROOT_ID}[data-theme="paper"] .stc-title,
#${ROOT_ID}[data-theme="paper"] .stc-month-center h2 {
  font-family: Georgia, "Songti SC", "Noto Serif SC", serif;
  letter-spacing: 0.04em;
}
#${ROOT_ID}[data-theme="paper"] .stc-input,
#${ROOT_ID}[data-theme="paper"] .stc-select,
#${ROOT_ID}[data-theme="paper"] .stc-textarea {
  background: #fbf8f2;
  color: #3a3026;
}
#${ROOT_ID}[data-theme="paper"] .stc-day {
  border-radius: 6px;
}

/* 主题 3：夜空琉璃 (midnight) */
#${ROOT_ID}[data-theme="midnight"] {
  --stc-bg: #111520;
  --stc-surface: rgba(148, 168, 214, 0.08);
  --stc-surface-2: rgba(148, 168, 214, 0.15);
  --stc-border: rgba(148, 168, 214, 0.22);
  --stc-text: #e6ecf8;
  --stc-muted: #8b9bb8;
  --stc-accent: #6d92f7;
  --stc-danger: #f06d75;
  --stc-festival: #f2a365;
  --stc-anniversary: #c77dff;
  --stc-todo: #56cfe1;
}
#${ROOT_ID}[data-theme="midnight"] .stc-header {
  background: linear-gradient(180deg, rgba(109, 146, 247, 0.14) 0%, rgba(17, 21, 32, 0) 100%);
}
#${ROOT_ID}[data-theme="midnight"] .stc-input,
#${ROOT_ID}[data-theme="midnight"] .stc-select,
#${ROOT_ID}[data-theme="midnight"] .stc-textarea {
  background: #0b0e16;
  color: #e6ecf8;
}
#${ROOT_ID}[data-theme="midnight"] .stc-day.is-today {
  box-shadow: inset 0 0 0 1px rgba(109, 146, 247, 0.55);
}

/* 主题 4：青瓷水墨 (ink) */
#${ROOT_ID}[data-theme="ink"] {
  --stc-bg: #eef3f0;
  --stc-surface: #e3ece7;
  --stc-surface-2: #d6e3dc;
  --stc-border: #bfd1c7;
  --stc-text: #1f2e29;
  --stc-muted: #5a7269;
  --stc-accent: #3d7a6c;
  --stc-danger: #b5443a;
  --stc-festival: #b84b39;
  --stc-anniversary: #7d5c8c;
  --stc-todo: #3b6f8a;
}
#${ROOT_ID}[data-theme="ink"] .stc-title,
#${ROOT_ID}[data-theme="ink"] .stc-month-center h2 {
  font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif;
  letter-spacing: 0.08em;
}
#${ROOT_ID}[data-theme="ink"] .stc-input,
#${ROOT_ID}[data-theme="ink"] .stc-select,
#${ROOT_ID}[data-theme="ink"] .stc-textarea {
  background: #f6faf8;
  color: #1f2e29;
}
#${ROOT_ID}[data-theme="ink"] .stc-day.is-selected {
  background: #b84b39;
  border-color: #b84b39;
  border-radius: 6px;
}

/* 主题 5：落樱薄雾 (sakura) */
#${ROOT_ID}[data-theme="sakura"] {
  --stc-bg: #fdf5f7;
  --stc-surface: #f7e9ed;
  --stc-surface-2: #f0dce2;
  --stc-border: #e5c6d0;
  --stc-text: #462b34;
  --stc-muted: #8f6876;
  --stc-accent: #d46a8c;
  --stc-danger: #cf4a5f;
  --stc-festival: #e07a5f;
  --stc-anniversary: #d46a8c;
  --stc-todo: #6c8ebf;
}
#${ROOT_ID}[data-theme="sakura"] .stc-input,
#${ROOT_ID}[data-theme="sakura"] .stc-select,
#${ROOT_ID}[data-theme="sakura"] .stc-textarea {
  background: #fffafb;
  color: #462b34;
}
#${ROOT_ID}[data-theme="sakura"] .stc-day,
#${ROOT_ID}[data-theme="sakura"] .stc-icon-btn {
  border-radius: 12px;
}
`;
  doc.head.appendChild(style);
}

// === src/ui/panel.js ===
// 独立日历面板 UI 与事件交互（精简图标、自定义 API 按需展开、可编辑 AI 提示词、一键热更新）

function createCalendarPanel({ store, calendarReader, aiService, injector }) {
  injectCalendarStyles();

  let root = doc.getElementById(ROOT_ID);
  if (!root) {
    root = doc.createElement('div');
    root.id = ROOT_ID;
    doc.body.appendChild(root);
  }

  // 防冒泡退出 ST 扩展抽屉
  ['pointerdown', 'mousedown', 'touchstart', 'click'].forEach(ev => {
    root.addEventListener(ev, e => e.stopPropagation(), { signal: rootAbort.signal });
  });

  const ui = {
    open: false,
    monthOffset: 0,
    selectedDay: null,
    formOpen: false,
    draft: null,
    settingsOpen: false,
    settingsTab: 'api', // 'api' | 'weather' | 'workday' | 'presets' | 'custom'
    selectedChannelKey: null, // 本地临时选中状态，控制自定义 API 折叠展开
    aiOpen: false,
    aiTab: 'festivals', // 'festivals' | 'schedules' | 'workday' | 'weather' | 'prompts'
    aiPromptKey: 'festival', // 'festival' | 'schedule' | 'workday' | 'weather'
    aiSetting: '',
    aiCount: 3,
    aiDays: 7,
    aiFocus: '',
    aiWorkdayNote: '',
    aiWeatherMood: '',
    aiCalendarReq: '',
    aiCalendarMode: null, // 'append' | 'replace' | null (auto)
    aiFestivals: [],
    aiSchedules: [],
    aiPlanWeathers: [],
    aiWorkdayResult: null,
    aiWeatherResult: null,
    aiCalendarResult: null,
    aiBusy: false,
    weatherModalOpen: false,
    previewOpen: false,
    themeBarOpen: false,
    fetchedModels: [],
    fetchingModels: false,
    testingApi: false,
    reloading: false,
    confirmModal: null,
  };

  function getActiveMonth() {
    return calendarReader.month(ui.monthOffset);
  }

  function renderSettingsModal(calState, calendar, weatherInfo) {
    if (!ui.settingsOpen) return '';
    const tab = ui.settingsTab || 'api';
    const globalState = store.getGlobal();
    const aiCfg = globalState.aiConfig || {};
    const customApi = aiCfg.customApi || {};
    const injectCfg = globalState.injectConfig || {};
    const channels = aiService.discoverChannels();
    const activeChannel = aiService.resolveChannel();
    const curChannelKey = ui.selectedChannelKey ?? aiCfg.channelKey ?? '__auto__';
    const isCustomMode = curChannelKey === '__custom__';

    const calDesc = calState.descriptor || {};
    const currentCountry = String(calDesc.country || 'CN');
    const customPresets = globalState.customPresets || [];
    const isCustomSelected = currentCountry.startsWith('custom_preset:') || currentCountry.startsWith('custom:');

    const workdayConfig = calState.workdayConfig || defaultWorkdayConfig();
    const configuredWorkdays = new Set(Array.isArray(workdayConfig.workdays) ? workdayConfig.workdays : [1, 2, 3, 4, 5]);
    const cycle = Number(calDesc.weekdayCycle || 7);
    const weekdayLabels = cycle === 7
      ? [{ id: 1, name: '周一' }, { id: 2, name: '周二' }, { id: 3, name: '周三' }, { id: 4, name: '周四' }, { id: 5, name: '周五' }, { id: 6, name: '周六' }, { id: 0, name: '周日' }]
      : Array.from({ length: cycle }, (_, i) => ({ id: i + 1, name: calDesc.weekdays?.[i] ? `第${calDesc.weekdays[i]}日` : `第${i + 1}天` }));
    const timeSlots = Array.isArray(workdayConfig.timeSlots) ? workdayConfig.timeSlots : [];

    const weatherConfig = calState.weatherConfig || defaultWeatherConfig();
    const ancientLocationMap = Array.isArray(weatherConfig.ancientLocationMap) ? weatherConfig.ancientLocationMap : [];

    const selectedObj = calendar?.days?.find(d => d.day === ui.selectedDay);
    const tDay = selectedObj?.day || ui.selectedDay || calendar?.today?.day || 1;
    const tMonth = calendar?.month || 1;
    const tYear = calendar?.year || new Date().getFullYear();
    const tKey = `${tYear}-${String(tMonth).padStart(2, '0')}-${String(tDay).padStart(2, '0')}`;
    const curLock = weatherConfig.weatherOverrides?.[tKey] || weatherConfig.weatherOverrides?.[`${tMonth}-${tDay}`];

    let bodyHtml = '';

    if (tab === 'api') {
      bodyHtml = `
        <div class="stc-hint" style="margin-bottom:8px;">
          当前渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong>
          ${getBaiBaiBookApi() ? ' · 已联动柏宝书' : ''}
        </div>

        <label class="stc-label" for="stc-ai-channel">副 API 渠道</label>
        <select id="stc-ai-channel" class="stc-select">
          <option value="__auto__" ${curChannelKey === '__auto__' ? 'selected' : ''}>自动（优先柏宝书 / 柏宝绘）</option>
          ${channels.length ? `
            <optgroup label="柏宝书 / 柏宝绘渠道">
              ${channels.map(ch => `
                <option value="${escapeHtml(ch.key)}" ${curChannelKey === ch.key ? 'selected' : ''}>[${escapeHtml(ch.sourceLabel)}] ${escapeHtml(ch.name)} (${escapeHtml(ch.model)})</option>
              `).join('')}
            </optgroup>
          ` : ''}
          <option value="__custom__" ${isCustomMode ? 'selected' : ''}>自定义 API</option>
          <option value="__main__" ${curChannelKey === '__main__' ? 'selected' : ''}>跟随主接口</option>
        </select>

        ${isCustomMode ? `
          <div id="stc-custom-api-box" class="stc-card" style="margin-top:10px;">
            <label class="stc-label" for="stc-api-url" style="margin-top:0;">接口地址（OpenAI 兼容）</label>
            <input id="stc-api-url" class="stc-input" type="text" placeholder="https://api.openai.com/v1" value="${escapeHtml(customApi.url || '')}">

            <label class="stc-label" for="stc-api-key">API Key</label>
            <input id="stc-api-key" class="stc-input" type="password" placeholder="sk-..." value="${escapeHtml(customApi.key || '')}">

            <label class="stc-label" for="stc-api-model">模型</label>
            <div style="display:flex; gap:6px;">
              <input id="stc-api-model" class="stc-input" type="text" placeholder="gemini-2.5-flash / gpt-4o-mini" value="${escapeHtml(customApi.model || '')}" list="stc-model-datalist" style="flex:1;">
              <datalist id="stc-model-datalist">
                ${ui.fetchedModels.map(m => `<option value="${escapeHtml(m)}"></option>`).join('')}
              </datalist>
              <button type="button" class="stc-btn stc-btn-sm" data-action="fetch-models" ${ui.fetchingModels ? 'disabled' : ''}>${ui.fetchingModels ? '拉取中' : '拉取'}</button>
            </div>

            <div class="stc-row" style="margin-top:6px;">
              <div>
                <label class="stc-label" for="stc-api-temp">温度</label>
                <input id="stc-api-temp" class="stc-input" type="number" step="0.1" min="0" max="2" inputmode="decimal" value="${customApi.temperature ?? 0.8}">
              </div>
              <div>
                <label class="stc-label" for="stc-api-tokens">最大 Token</label>
                <input id="stc-api-tokens" class="stc-input" type="number" min="256" max="16384" inputmode="numeric" value="${customApi.maxTokens ?? 2048}">
              </div>
            </div>
          </div>
        ` : ''}

        <div class="stc-row-flex" style="margin-top:10px;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="test-api" ${ui.testingApi ? 'disabled' : ''}>${ui.testingApi ? '测试中...' : '测试连通'}</button>
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-api-inject">保存</button>
        </div>

        <hr class="stc-divider">
        <div style="font-size:12.5px; font-weight:600; margin-bottom:8px;">AI 推演携带上下文（角色卡默认全量发送）</div>
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">携带激活世界书（角色前 + 角色后 + @D）</span>
          <input id="stc-ctx-wi" type="checkbox" class="stc-switch" ${aiCfg.context?.includeWorldInfo !== false ? 'checked' : ''}>
        </div>
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">携带柏宝书剧情记忆</span>
          <input id="stc-ctx-bbs" type="checkbox" class="stc-switch" ${aiCfg.context?.includeBaiBaiHistory !== false ? 'checked' : ''}>
        </div>
        <div class="stc-row-flex" style="margin-bottom:4px;">
          <label class="stc-label" for="stc-ctx-floors" style="margin:0;">携带前文楼层数（0-50，不截断）</label>
          <input id="stc-ctx-floors" class="stc-input" type="number" min="0" max="50" inputmode="numeric" value="${aiCfg.context?.recentFloors ?? 10}" style="width:76px; text-align:center;">
        </div>

        <hr class="stc-divider">
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px; font-weight:600;">上下文自动注入</span>
          <button type="button" class="stc-icon-btn is-sm" data-action="open-preview" title="预览下一轮注入">${uiIcon('eye')}</button>
        </div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">日历线索</span>
          <input id="stc-inj-cal" type="checkbox" class="stc-switch" ${injectCfg.injectCalendar ? 'checked' : ''}>
        </div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">作息与节假日</span>
          <input id="stc-inj-workday" type="checkbox" class="stc-switch" ${injectCfg.injectWorkday ? 'checked' : ''}>
        </div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">环境天气与节气</span>
          <input id="stc-inj-weather" type="checkbox" class="stc-switch" ${injectCfg.injectWeather ? 'checked' : ''}>
        </div>

        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-inj-depth">深度</label>
            <input id="stc-inj-depth" class="stc-input" type="number" min="0" max="20" inputmode="numeric" value="${injectCfg.depth ?? 1}">
          </div>
          <div>
            <label class="stc-label" for="stc-inj-pos">位置</label>
            <select id="stc-inj-pos" class="stc-select">
              <option value="1" ${Number(injectCfg.position ?? 1) === 1 ? 'selected' : ''}>聊天内（Depth）</option>
              <option value="0" ${Number(injectCfg.position) === 0 ? 'selected' : ''}>主提示词后</option>
            </select>
          </div>
        </div>
      `;
    } else if (tab === 'weather') {
      bodyHtml = `
        <div class="stc-row-flex" style="padding-bottom:8px; border-bottom:1px dashed var(--stc-border);">
          <span style="font-size:13px; font-weight:600;">启用环境天气</span>
          <input id="stc-we-enabled" type="checkbox" class="stc-switch" ${weatherConfig.enabled ? 'checked' : ''}>
        </div>

        <div class="stc-card" style="margin-top:10px; padding:8px 10px;">
          <div class="stc-row-flex">
            <span class="stc-hint">地点：<strong style="color:var(--stc-text);">${escapeHtml(weatherInfo?.location || weatherConfig.defaultCity || '未识别')}</strong></span>
            <span class="stc-tag">${escapeHtml(weatherInfo?.locationSourceLabel || (weatherConfig.defaultCity ? '默认城市' : '未定位'))}</span>
          </div>
        </div>

        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-we-era">文风</label>
            <select id="stc-we-era" class="stc-select">
              <option value="auto" ${weatherConfig.worldEra === 'auto' ? 'selected' : ''}>自动</option>
              <option value="modern" ${weatherConfig.worldEra === 'modern' ? 'selected' : ''}>现代</option>
              <option value="ancient" ${weatherConfig.worldEra === 'ancient' ? 'selected' : ''}>古代</option>
            </select>
          </div>
          <div>
            <label class="stc-label" for="stc-we-city">默认城市</label>
            <input id="stc-we-city" class="stc-input" type="text" placeholder="北京" value="${escapeHtml(weatherConfig.defaultCity || '北京')}">
          </div>
        </div>

        <div class="stc-row" style="margin-top:6px;">
          <div>
            <label class="stc-label" for="stc-we-continuity">连续性 (%)</label>
            <input id="stc-we-continuity" class="stc-input" type="number" min="0" max="100" inputmode="numeric" value="${weatherConfig.continuity ?? 80}">
          </div>
          <div style="display:flex; align-items:flex-end; padding-bottom:6px;">
            <label class="stc-row-flex" style="width:100%; cursor:pointer;">
              <span style="font-size:12.5px;">二十四节气</span>
              <input id="stc-we-solar" type="checkbox" class="stc-switch" ${weatherConfig.solarTermsEnabled !== false ? 'checked' : ''}>
            </label>
          </div>
        </div>

        <hr class="stc-divider">
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <span style="font-size:12.5px; font-weight:600;">锁定天气（${tMonth}月${tDay}日）</span>
          ${curLock ? `<button type="button" class="stc-btn stc-btn-sm stc-btn-danger" data-action="unlock-weather" data-date="${escapeHtml(tKey)}">解锁</button>` : ''}
        </div>
        ${curLock ? `
          <div class="stc-card" style="padding:7px 10px; display:flex; align-items:center; gap:6px; font-size:12.5px;">
            ${uiIcon('lock')}
            <span>${escapeHtml(curLock.cn)} ${curLock.temp}°C</span>
          </div>
        ` : `
          <div style="display:flex; gap:6px; align-items:center;">
            <select id="stc-we-lock-type" class="stc-select" style="flex:1;">
              <option value="sunny">晴朗</option>
              <option value="partly_cloudy">晴间多云</option>
              <option value="cloudy">多云</option>
              <option value="overcast">阴天</option>
              <option value="light_rain">小雨</option>
              <option value="moderate_rain">中雨</option>
              <option value="heavy_rain">大雨</option>
              <option value="thunderstorm">雷阵雨</option>
              <option value="light_snow">小雪</option>
              <option value="heavy_snow">暴雪</option>
              <option value="sunny_hot">酷热</option>
              <option value="foggy">晨雾</option>
            </select>
            <input id="stc-we-lock-temp" class="stc-input" type="number" inputmode="numeric" value="20" style="width:66px;">
            <button type="button" class="stc-btn stc-btn-sm" data-action="lock-weather" data-date="${escapeHtml(tKey)}">锁定</button>
          </div>
        `}

        <hr class="stc-divider">
        <label class="stc-label" for="stc-we-template">自定义天气模板（可选，支持 {{random:A,B}}、{{weather}}、{{temp}}、{{location}}）</label>
        <textarea id="stc-we-template" class="stc-textarea" rows="2" placeholder="留空使用默认描述，例：{{location}}今日{{weather}}（{{temp}}），{{random:微风拂面,空气微潮,光影斑驳}}。">${escapeHtml(weatherConfig.customTemplate || '')}</textarea>

        <hr class="stc-divider">
        <label class="stc-label">古地名映射（古地名 → 现代城市）</label>
        <div style="display:flex; gap:6px;">
          <input id="stc-we-map-from" class="stc-input" type="text" placeholder="江东">
          <input id="stc-we-map-to" class="stc-input" type="text" placeholder="南京">
          <button type="button" class="stc-icon-btn" data-action="add-weather-map" title="添加映射">${uiIcon('plus')}</button>
        </div>
        <div style="margin-top:8px; display:flex; flex-direction:column; gap:5px;">
          ${ancientLocationMap.map((item, idx) => `
            <div class="stc-row-flex" style="padding:5px 8px; border-radius:8px; background:var(--stc-surface); font-size:12px;">
              <span><strong>${escapeHtml(item.from)}</strong> → ${escapeHtml(item.to)}</span>
              <button type="button" class="stc-icon-btn is-sm is-danger" data-action="remove-weather-map" data-index="${idx}" title="删除">${uiIcon('trash')}</button>
            </div>
          `).join('')}
          ${ancientLocationMap.length === 0 ? '<div class="stc-hint" style="text-align:center; padding:4px 0;">已内置长安、临安、金陵、姑苏等映射</div>' : ''}
        </div>

        <div class="stc-row-flex" style="margin-top:12px;">
          <button type="button" class="stc-icon-btn" data-action="reroll-weather" title="重新随机天气">${uiIcon('refresh')}</button>
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-weather-config">保存</button>
        </div>
      `;
    } else if (tab === 'workday') {
      bodyHtml = `
        <div class="stc-row-flex" style="padding-bottom:8px; border-bottom:1px dashed var(--stc-border);">
          <span style="font-size:13px; font-weight:600;">启用作息感知</span>
          <input id="stc-w-enabled" type="checkbox" class="stc-switch" ${workdayConfig.enabled ? 'checked' : ''}>
        </div>

        <label class="stc-label">工作日（未选为休息日）</label>
        <div class="stc-pill-group">
          ${weekdayLabels.map(w => {
            const active = configuredWorkdays.has(w.id);
            const shortName = w.name.replace(/^周/, '');
            return `<button type="button" class="stc-day-pill${active ? ' is-active' : ''}" data-action="toggle-workday-day" data-day="${w.id}">${escapeHtml(shortName)}</button>`;
          }).join('')}
        </div>

        <label class="stc-label" for="stc-w-overlap">节日重合</label>
        <select id="stc-w-overlap" class="stc-select">
          <option value="festival_overrides" ${workdayConfig.holidayOverlapStrategy !== 'overlap' ? 'selected' : ''}>节日优先</option>
          <option value="overlap" ${workdayConfig.holidayOverlapStrategy === 'overlap' ? 'selected' : ''}>重合叠加</option>
        </select>

        <label class="stc-label" for="stc-w-work-prompt">工作日提示</label>
        <textarea id="stc-w-work-prompt" class="stc-textarea" rows="2">${escapeHtml(workdayConfig.workdayPrompt || '')}</textarea>

        <label class="stc-label" for="stc-w-hol-prompt">节假日提示</label>
        <textarea id="stc-w-hol-prompt" class="stc-textarea" rows="2">${escapeHtml(workdayConfig.holidayPrompt || '')}</textarea>

        <hr class="stc-divider">
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <span style="font-size:12.5px; font-weight:600;">24h 时段</span>
          <button type="button" class="stc-icon-btn is-sm" data-action="add-workday-slot" title="添加时段">${uiIcon('plus')}</button>
        </div>

        <div id="stc-workday-slots" style="display:flex; flex-direction:column; gap:8px;">
          ${timeSlots.map((slot, idx) => `
            <div class="stc-card" style="margin-bottom:0; padding:8px;" data-slot-index="${idx}">
              <div class="stc-row-flex" style="margin-bottom:6px;">
                <select class="stc-select stc-slot-daytype" style="width:auto; padding:4px 6px; font-size:12px;">
                  <option value="all" ${slot.dayType === 'all' ? 'selected' : ''}>每日</option>
                  <option value="workday" ${slot.dayType === 'workday' ? 'selected' : ''}>工作日</option>
                  <option value="holiday" ${slot.dayType === 'holiday' ? 'selected' : ''}>节假日</option>
                  ${weekdayLabels.map(w => `<option value="${w.id}" ${String(slot.dayType) === String(w.id) ? 'selected' : ''}>${escapeHtml(w.name)}</option>`).join('')}
                </select>
                <div style="display:flex; align-items:center; gap:4px;">
                  <input type="time" class="stc-input stc-slot-start" value="${escapeHtml(slot.startTime || '09:00')}" style="width:82px; padding:4px; font-size:12px;">
                  <span>-</span>
                  <input type="time" class="stc-input stc-slot-end" value="${escapeHtml(slot.endTime || '18:00')}" style="width:82px; padding:4px; font-size:12px;">
                </div>
                <button type="button" class="stc-icon-btn is-sm is-danger" data-action="remove-workday-slot" data-slot-index="${idx}" title="删除时段">${uiIcon('trash')}</button>
              </div>
              <textarea class="stc-textarea stc-slot-prompt" rows="2" placeholder="时段提示词...">${escapeHtml(slot.prompt || '')}</textarea>
            </div>
          `).join('')}
          ${timeSlots.length === 0 ? '<div class="stc-hint" style="text-align:center;">未配置时段</div>' : ''}
        </div>

        <div class="stc-row-flex" style="margin-top:12px; justify-content:flex-end;">
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-workday-config">保存</button>
        </div>
      `;
    } else if (tab === 'presets') {
      bodyHtml = `
        <label class="stc-label" for="stc-s-country">预设历法</label>
        <select id="stc-s-country" class="stc-select">
          ${customPresets.length ? `
            <optgroup label="自定义历法">
              ${customPresets.map(p => `<option value="${escapeHtml(p.id)}" ${currentCountry === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
            </optgroup>
          ` : ''}
          <optgroup label="常用国家">
            ${POPULAR_COUNTRIES.map(c => `<option value="${c.code}" ${currentCountry.toUpperCase() === c.code ? 'selected' : ''}>${escapeHtml(c.name)}${c.name !== c.en ? ` · ${escapeHtml(c.en)}` : ''}</option>`).join('')}
          </optgroup>
          <optgroup label="全部地区">
            ${ALL_NAGER_COUNTRIES.filter(c => !POPULAR_COUNTRIES.some(p => p.code === c.code)).map(c => `<option value="${c.code}" ${currentCountry.toUpperCase() === c.code ? 'selected' : ''}>${escapeHtml(c.name)}${c.name !== c.en ? ` · ${escapeHtml(c.en)}` : ''}</option>`).join('')}
          </optgroup>
        </select>

        <label class="stc-label" for="stc-s-mode">应用方式</label>
        <select id="stc-s-mode" class="stc-select">
          <option value="merge">保留现有节日并合并</option>
          <option value="replace">替换为预设内容</option>
        </select>

        <div class="stc-row-flex" style="margin-top:10px; justify-content:flex-end;">
          ${isCustomSelected ? `<button type="button" class="stc-btn stc-btn-sm stc-btn-danger" style="margin-right:auto;" data-action="delete-custom-preset" data-preset-id="${escapeHtml(currentCountry)}">删除预设</button>` : ''}
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="apply-country-preset">应用</button>
        </div>

        <hr class="stc-divider">
        <label class="stc-label" for="stc-s-save-name">另存为预设</label>
        <div style="display:flex; gap:6px;">
          <input id="stc-s-save-name" class="stc-input" type="text" placeholder="预设名称">
          <button type="button" class="stc-btn stc-btn-sm" data-action="save-as-preset">保存</button>
        </div>
      `;
    } else if (tab === 'custom') {
      const monthSpecText = (calDesc.months || []).map(m => `${m.name}:${m.days}`).join(', ');
      bodyHtml = `
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-title">名称</label>
            <input id="stc-c-title" class="stc-input" type="text" placeholder="末日阶段历 / 四季历" value="${escapeHtml(calDesc.title || '')}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-era">纪年</label>
            <input id="stc-c-era" class="stc-input" type="text" placeholder="末日 / 新历" value="${escapeHtml(calDesc.era || '')}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-year">初始年</label>
            <input id="stc-c-year" class="stc-input" type="number" min="1" max="9999" inputmode="numeric" value="${calDesc.currentYear || 1}">
          </div>
        </div>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-months">默认阶段/月数</label>
            <input id="stc-c-months" class="stc-input" type="number" min="1" max="36" inputmode="numeric" value="${calDesc.months?.length || 4}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-days">默认天数</label>
            <input id="stc-c-days" class="stc-input" type="number" min="1" max="366" inputmode="numeric" value="${calDesc.months?.[0]?.days || 30}">
          </div>
        </div>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-cycle">周天数</label>
            <input id="stc-c-cycle" class="stc-input" type="number" min="1" max="14" inputmode="numeric" value="${calDesc.weekdayCycle || 7}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-weekdays">星期名（逗号）</label>
            <input id="stc-c-weekdays" class="stc-input" type="text" value="${escapeHtml((calDesc.weekdays || ['一', '二', '三', '四', '五', '六', '日']).join(','))}">
          </div>
        </div>
        <label class="stc-label" for="stc-c-month-names">各月/阶段与天数（支持 名称:天数，逗号或换行分隔，各阶段天数可不同）</label>
        <textarea id="stc-c-month-names" class="stc-textarea" rows="3" placeholder="例：新手期:7, 第一天灾:60, 休整期:14, 第二天灾:60">${escapeHtml(monthSpecText)}</textarea>

        <label class="stc-label" for="stc-c-preset-name">存为预设（可选）</label>
        <input id="stc-c-preset-name" class="stc-input" type="text" placeholder="留空仅当前生效">

        <div class="stc-row-flex" style="margin-top:12px; justify-content:flex-end;">
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="create-custom-calendar">创建并应用</button>
        </div>
      `;
    }

    return `
      <div class="stc-submodal-backdrop" data-action="close-settings">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div class="stc-tabs">
              <button type="button" class="stc-tab${tab === 'api' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="api">接口</button>
              <button type="button" class="stc-tab${tab === 'weather' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="weather">天气</button>
              <button type="button" class="stc-tab${tab === 'workday' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="workday">作息</button>
              <button type="button" class="stc-tab${tab === 'presets' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="presets">历法</button>
              <button type="button" class="stc-tab${tab === 'custom' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="custom">自建</button>
            </div>
            <button type="button" class="stc-icon-btn is-sm" data-action="close-settings" title="关闭">${uiIcon('close')}</button>
          </div>
          <div class="stc-submodal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
  }

  function renderAiModal() {
    if (!ui.aiOpen) return '';
    const tab = ui.aiTab || 'festivals';
    const activeChannel = aiService.resolveChannel();
    const defaults = aiService.getDefaultPrompts();
    const savedPrompts = store.getGlobal().aiConfig?.prompts || {};

    let bodyHtml = '';
    if (tab === 'festivals') {
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <label class="stc-label" for="stc-ai-setting">世界观 / 要求</label>
        <input id="stc-ai-setting" class="stc-input" type="text" placeholder="可选，如：古风修仙 / 赛博都市" value="${escapeHtml(ui.aiSetting)}">
        <div class="stc-row" style="margin-top:6px;">
          <div>
            <label class="stc-label" for="stc-ai-count">数量</label>
            <input id="stc-ai-count" class="stc-input" type="number" min="1" max="8" inputmode="numeric" value="${ui.aiCount}">
          </div>
          <div style="display:flex; align-items:flex-end;">
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%;" data-action="run-ai-festivals" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '构想中...' : '构想'}</button>
          </div>
        </div>
        ${ui.aiFestivals.length ? `
          <div style="margin-top:10px;">
            ${ui.aiFestivals.map((item, idx) => `
              <div class="stc-ai-item">
                <input type="checkbox" class="stc-switch" data-ai-festival-idx="${idx}" ${item.selected ? 'checked' : ''}>
                <div class="stc-ai-item-info">
                  <div class="stc-row-flex">
                    <strong>${escapeHtml(item.name)}</strong>
                    <span class="stc-tag">${item.type === 'festival' ? '节日' : '纪念日'}</span>
                  </div>
                  <div class="stc-hint">${item.month}月${item.day}日 · ${item.days}天</div>
                  ${item.note ? `<p>${escapeHtml(item.note)}</p>` : ''}
                </div>
              </div>
            `).join('')}
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-festivals">加入日历</button>
          </div>
        ` : ''}
      `;
    } else if (tab === 'schedules') {
      const hasResults = ui.aiSchedules.length > 0 || ui.aiPlanWeathers.length > 0;
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-ai-days">推演天数（1-14天）</label>
            <input id="stc-ai-days" class="stc-input" type="number" min="1" max="14" inputmode="numeric" value="${ui.aiDays}">
          </div>
        </div>
        <label class="stc-label" for="stc-ai-focus">自由推演要求（不限题材，一次统筹天气 + 日程/大事件/播报）</label>
        <textarea id="stc-ai-focus" class="stc-textarea" rows="3" placeholder="例：推演每天天气、白天随机大事件（无事留空），每晚附一条物资/黑市物价波动提示">${escapeHtml(ui.aiFocus)}</textarea>
        <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-schedules" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : '开始多日统筹推演'}</button>
        ${hasResults ? `
          <div style="margin-top:10px;">
            ${ui.aiPlanWeathers.length ? `
              <div class="stc-hint" style="font-weight:600; margin-bottom:4px;">每日天气（${ui.aiPlanWeathers.length} 天）</div>
              ${ui.aiPlanWeathers.map((w, idx) => `
                <div class="stc-ai-item">
                  <input type="checkbox" class="stc-switch" data-ai-plan-weather-idx="${idx}" ${w.selected ? 'checked' : ''}>
                  <div class="stc-ai-item-info">
                    <div class="stc-row-flex">
                      <strong style="display:inline-flex; align-items:center; gap:5px;">${weatherSvgIcon(w.type)} ${w.month}月${w.day}日 · ${escapeHtml(w.cn)} ${w.temp}°C</strong>
                      ${w.extreme ? '<span class="stc-tag" style="color:var(--stc-danger);">极端</span>' : ''}
                    </div>
                    ${w.customPrompt ? `<p>${escapeHtml(w.customPrompt)}</p>` : ''}
                  </div>
                </div>
              `).join('')}
            ` : ''}
            ${ui.aiSchedules.length ? `
              <div class="stc-hint" style="font-weight:600; margin:10px 0 4px;">每日事件与播报（${ui.aiSchedules.length} 条）</div>
              ${ui.aiSchedules.map((item, idx) => `
                <div class="stc-ai-item">
                  <input type="checkbox" class="stc-switch" data-ai-schedule-idx="${idx}" ${item.selected ? 'checked' : ''}>
                  <div class="stc-ai-item-info">
                    <div class="stc-row-flex">
                      <strong>${escapeHtml(item.title)}</strong>
                      <span class="stc-tag">${escapeHtml(item.time || '全天')}</span>
                    </div>
                    <div class="stc-hint">${item.month}月${item.day}日${item.location ? ` · ${escapeHtml(item.location)}` : ''}</div>
                    ${item.note ? `<p>${escapeHtml(item.note)}</p>` : ''}
                  </div>
                </div>
              `).join('')}
            ` : ''}
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-schedules">一键应用勾选项（天气 + 事件）</button>
          </div>
        ` : ''}
      `;
    } else if (tab === 'workday') {
      const wr = ui.aiWorkdayResult;
      const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <label class="stc-label" for="stc-ai-workday-note">角色职业 / 作息偏好（可选）</label>
        <input id="stc-ai-workday-note" class="stc-input" type="text" placeholder="如：夜班医生 / 高中生 / 宗门弟子" value="${escapeHtml(ui.aiWorkdayNote)}">
        <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-workday" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : '推演作息'}</button>
        ${wr ? `
          <div class="stc-card" style="margin-top:10px; font-size:12.5px;">
            <div style="margin-bottom:6px;"><strong>工作日：</strong>${escapeHtml((wr.workdays || []).map(d => dayNames[d] || d).join('、'))}</div>
            ${wr.workdayPrompt ? `<div class="stc-hint" style="margin-bottom:4px;">工作日：${escapeHtml(wr.workdayPrompt)}</div>` : ''}
            ${wr.holidayPrompt ? `<div class="stc-hint" style="margin-bottom:6px;">节假日：${escapeHtml(wr.holidayPrompt)}</div>` : ''}
            ${(wr.timeSlots || []).map(s => `
              <div style="padding:5px 7px; border-radius:7px; background:var(--stc-surface-2); margin-top:5px;">
                <div><strong>${escapeHtml(s.startTime)}-${escapeHtml(s.endTime)}</strong> <span class="stc-tag">${escapeHtml(s.dayType)}</span></div>
                <div class="stc-hint">${escapeHtml(s.prompt)}</div>
              </div>
            `).join('')}
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-workday">应用到作息设置</button>
          </div>
        ` : ''}
      `;
    } else if (tab === 'weather') {
      const we = ui.aiWeatherResult;
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <label class="stc-label" for="stc-ai-weather-mood">剧情氛围 / 天气倾向（可选）</label>
        <input id="stc-ai-weather-mood" class="stc-input" type="text" placeholder="如：山雨欲来 / 末日酸雨 / 浪漫初雪" value="${escapeHtml(ui.aiWeatherMood)}">
        <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-weather" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : '推演今日天气'}</button>
        ${we ? `
          <div class="stc-card" style="margin-top:10px; font-size:12.5px;">
            <div class="stc-row-flex" style="margin-bottom:6px;">
              <span style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">${weatherSvgIcon(we.type)} ${escapeHtml(we.cn)} ${we.temp}°C</span>
              ${we.extreme ? '<span class="stc-tag" style="color:var(--stc-danger);">极端</span>' : ''}
            </div>
            ${we.customPrompt ? `<div class="stc-hint" style="line-height:1.5;">${escapeHtml(we.customPrompt)}</div>` : ''}
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-weather">锁定为当前日期天气</button>
          </div>
        ` : ''}
      `;
    } else if (tab === 'calendar') {
      const cr = ui.aiCalendarResult;
      const curDesc = store.getCurrentCalendar().descriptor || {};
      const isCurrentlyCustom = curDesc.kind === 'custom';
      const calMode = ui.aiCalendarMode || (isCurrentlyCustom ? 'append' : 'replace');
      const curMonthsCount = Array.isArray(curDesc.months) ? curDesc.months.length : 0;
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <label class="stc-label" for="stc-ai-cal-mode">推演模式</label>
        <select id="stc-ai-cal-mode" class="stc-select">
          <option value="append" ${calMode === 'append' ? 'selected' : ''}>在当前历法后追加新阶段（保留已有 ${curMonthsCount} 个阶段）</option>
          <option value="replace" ${calMode === 'replace' ? 'selected' : ''}>全新生成整套历法（替换当前历法结构）</option>
        </select>
        <label class="stc-label" for="stc-ai-cal-req">历法 / 新阶段要求（可选）</label>
        <textarea id="stc-ai-cal-req" class="stc-textarea" rows="3" placeholder="${calMode === 'append' ? '例：根据最新剧情揭晓的天灾，在当前阶段后面续接新阶段与天数' : '例：末日求生阶段历，先建新手期7天（后续阶段等剧情揭晓再追加）'}">${escapeHtml(ui.aiCalendarReq)}</textarea>
        <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-calendar" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : (calMode === 'append' ? '推演并追加新阶段' : '推演自定义历法')}</button>
        ${cr ? `
          <div class="stc-card" style="margin-top:10px; font-size:12.5px;">
            <div style="font-weight:600; margin-bottom:4px;">${cr.mode === 'append' ? '即将追加的新阶段' : `${escapeHtml(cr.title)}${cr.era ? ` · ${escapeHtml(cr.era)}` : ''}`}</div>
            ${cr.note ? `<div class="stc-hint" style="margin-bottom:8px;">${escapeHtml(cr.note)}</div>` : ''}
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${cr.months.map((m, i) => `
                <div class="stc-row-flex" style="padding:4px 8px; border-radius:7px; background:var(--stc-surface-2);">
                  <span>${cr.mode === 'append' ? `+${i + 1}` : i + 1}. <strong>${escapeHtml(m.name)}</strong></span>
                  <span class="stc-tag">${m.days} 天</span>
                </div>
              `).join('')}
            </div>
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-calendar">${cr.mode === 'append' ? '追加到当前历法末尾' : '应用为当前历法'}</button>
          </div>
        ` : ''}
      `;
    } else {
      const pKey = ui.aiPromptKey || 'festival';
      const curPromptVal = savedPrompts[pKey] || defaults[pKey] || '';
      bodyHtml = `
        <div class="stc-hint" style="margin-bottom:6px;">支持在提示词中引导模型使用 {{random:A,B}} 宏；留空将恢复内置默认。</div>
        <label class="stc-label" for="stc-prompt-select">选择要编辑的提示词</label>
        <select id="stc-prompt-select" class="stc-select">
          <option value="festival" ${pKey === 'festival' ? 'selected' : ''}>节日构想提示词</option>
          <option value="schedule" ${pKey === 'schedule' ? 'selected' : ''}>多日统筹推演提示词</option>
          <option value="calendar" ${pKey === 'calendar' ? 'selected' : ''}>历法推演提示词</option>
          <option value="workday" ${pKey === 'workday' ? 'selected' : ''}>作息推演提示词</option>
          <option value="weather" ${pKey === 'weather' ? 'selected' : ''}>天气推演提示词</option>
        </select>

        <label class="stc-label" for="stc-prompt-editor">提示词内容</label>
        <textarea id="stc-prompt-editor" class="stc-textarea" rows="10">${escapeHtml(curPromptVal)}</textarea>

        <div class="stc-row-flex" style="margin-top:12px;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="reset-ai-prompts">恢复当前默认</button>
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-ai-prompts">保存</button>
        </div>
      `;
    }

    return `
      <div class="stc-submodal-backdrop" data-action="close-ai">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div class="stc-tabs">
              <button type="button" class="stc-tab${tab === 'schedules' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="schedules">统筹</button>
              <button type="button" class="stc-tab${tab === 'calendar' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="calendar">历法</button>
              <button type="button" class="stc-tab${tab === 'festivals' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="festivals">节日</button>
              <button type="button" class="stc-tab${tab === 'workday' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="workday">作息</button>
              <button type="button" class="stc-tab${tab === 'weather' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="weather">天气</button>
              <button type="button" class="stc-tab${tab === 'prompts' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="prompts">提示词</button>
            </div>
            <button type="button" class="stc-icon-btn is-sm" data-action="close-ai" title="关闭">${uiIcon('close')}</button>
          </div>
          <div class="stc-submodal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
  }

  function renderWeatherModal(weatherInfo, weatherConfig) {
    if (!ui.weatherModalOpen || !weatherInfo) return '';
    const isAncient = weatherInfo.worldEra === 'ancient';
    const title = isAncient ? (ANCIENT_WEATHER_TEXT[weatherInfo.type] || weatherInfo.cn) : weatherInfo.cn;
    return `
      <div class="stc-submodal-backdrop" data-action="close-weather-modal">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div style="display:flex; align-items:center; gap:7px; font-weight:600; font-size:14px;">
              ${weatherSvgIcon(weatherInfo.type)}
              <span>天气</span>
            </div>
            <div style="display:flex; gap:4px;">
              <button type="button" class="stc-icon-btn is-sm" data-action="jump-weather-settings" title="天气设置">${uiIcon('tuning')}</button>
              <button type="button" class="stc-icon-btn is-sm" data-action="close-weather-modal" title="关闭">${uiIcon('close')}</button>
            </div>
          </div>
          <div class="stc-submodal-body">
            <div class="stc-card" style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
              <div>
                <div style="font-size:17px; font-weight:700;">
                  ${escapeHtml(title)}${isAncient ? '' : ` ${weatherInfo.temp}°C`}
                </div>
                <div class="stc-hint" style="margin-top:3px;">
                  ${isAncient ? '古代物候' : '现代历法'}${weatherInfo.solarTerm?.term ? ` · ${escapeHtml(weatherInfo.solarTerm.term)}` : ''}
                </div>
              </div>
              ${weatherInfo.isManual ? `<span class="stc-tag" style="display:inline-flex; align-items:center; gap:4px;">${uiIcon('lock')} 已锁</span>` : ''}
            </div>

            <div class="stc-card" style="display:flex; flex-direction:column; gap:7px; font-size:12.5px;">
              <div class="stc-row-flex">
                <span class="stc-hint">地点</span>
                <strong>${escapeHtml(weatherInfo.location || weatherConfig.defaultCity || '未识别')}</strong>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">来源</span>
                <span class="stc-tag">${escapeHtml(weatherInfo.locationSourceLabel || (weatherConfig.defaultCity ? '默认城市' : '未定位'))}</span>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">机制</span>
                <span>${weatherInfo.isManual ? '剧情锁定' : '四季推演'}</span>
              </div>
            </div>

            ${weatherInfo.prompt ? `
              <div class="stc-card">
                <div class="stc-hint" style="margin-bottom:4px;">注入提示词</div>
                <div style="font-size:12.5px; line-height:1.5;">${escapeHtml(weatherInfo.prompt)}</div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderPreviewModal() {
    if (!ui.previewOpen) return '';
    const data = injector.getPreview();
    return `
      <div class="stc-submodal-backdrop" data-action="close-preview">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div style="display:flex; align-items:center; gap:7px; font-weight:600; font-size:14px;">
              ${uiIcon('eye')}
              <span>注入预览</span>
            </div>
            <div style="display:flex; gap:4px;">
              <button type="button" class="stc-icon-btn is-sm" data-action="copy-preview" title="复制完整注入文本">${uiIcon('copy')}</button>
              <button type="button" class="stc-icon-btn is-sm" data-action="refresh-preview" title="刷新预览">${uiIcon('refresh')}</button>
              <button type="button" class="stc-icon-btn is-sm" data-action="close-preview" title="关闭">${uiIcon('close')}</button>
            </div>
          </div>
          <div class="stc-submodal-body">
            <div class="stc-card" style="display:flex; flex-direction:column; gap:6px; font-size:12px;">
              <div class="stc-row-flex">
                <span class="stc-hint">识别时间</span>
                <span><strong>${escapeHtml(data.storyTime || '未识别')}</strong> <span class="stc-tag">${escapeHtml(data.timeSource)}</span></span>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">注入位置</span>
                <span class="stc-tag">${escapeHtml(data.positionLabel)}</span>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">预计字数</span>
                <span>${data.combined.length} 字</span>
              </div>
            </div>

            ${data.sections.map(sec => `
              <div class="stc-card">
                <div class="stc-row-flex" style="margin-bottom:6px;">
                  <strong style="font-size:12.5px;">${escapeHtml(sec.title)}</strong>
                  <span class="stc-tag">${!sec.enabled ? '已关闭' : (sec.text ? '将注入' : '本轮无内容')}</span>
                </div>
                ${sec.text
                  ? `<pre style="margin:0; white-space:pre-wrap; word-break:break-word; font-family:inherit; font-size:12px; line-height:1.5; opacity:0.92;">${escapeHtml(sec.text)}</pre>`
                  : `<div class="stc-hint">${!sec.enabled ? '该项注入开关未开启，可在「设置 → 接口」中开启。' : '当前日期/条件下暂无需要注入的内容。'}</div>`
                }
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderConfirmModal() {
    if (!ui.confirmModal) return '';
    return `
      <div class="stc-submodal-backdrop" data-action="cancel-confirm">
        <div class="stc-submodal" style="max-width:320px;" data-stop-close>
          <div class="stc-submodal-head">
            <strong style="font-size:14px;">${escapeHtml(ui.confirmModal.title || '确认')}</strong>
            <button type="button" class="stc-icon-btn is-sm" data-action="cancel-confirm" title="关闭">${uiIcon('close')}</button>
          </div>
          <div class="stc-submodal-body">
            <div style="font-size:13px; line-height:1.5; margin-bottom:14px;">${escapeHtml(ui.confirmModal.message || '')}</div>
            <div class="stc-row-flex" style="justify-content:flex-end;">
              <button type="button" class="stc-btn stc-btn-sm" data-action="cancel-confirm">取消</button>
              <button type="button" class="stc-btn stc-btn-danger stc-btn-sm" data-action="accept-confirm">确认</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const UI_THEMES = [
    { id: 'smart', name: '跟随酒馆', swatch: 'linear-gradient(135deg,#4f566b,#c89b6d)' },
    { id: 'paper', name: '手账纸韵', swatch: '#f6f1e7' },
    { id: 'midnight', name: '夜空琉璃', swatch: '#111520' },
    { id: 'ink', name: '青瓷水墨', swatch: '#3d7a6c' },
    { id: 'sakura', name: '落樱薄雾', swatch: '#f4b6c8' },
  ];

  function applyThemeAttr(overrideTheme = null) {
    const theme = overrideTheme || store.getGlobal().uiTheme || 'smart';
    root.dataset.theme = theme;
    root.setAttribute('data-theme', theme);
    return theme;
  }

  function render() {
    if (!ui.open) return;
    const currentTheme = applyThemeAttr();
    const calState = store.getCurrentCalendar();
    const calendar = getActiveMonth();
    const selected = calendar.days.find(d => d.day === ui.selectedDay);
    const days = selected ? [selected] : calendar.days;
    const events = [...new Map(days.flatMap(d => d.items).map(it => [it.id, it])).values()];
    const monthTitle = [calendar.title === calendar.eraLabel ? '' : calendar.title, calendar.yearLabel].filter(Boolean).join(' · ');

    const weatherConfig = calState.weatherConfig || defaultWeatherConfig();
    const weatherInfo = calendar.weather;
    let weatherPillHtml = '';
    if (weatherConfig.enabled && weatherInfo) {
      const isAncient = weatherInfo.worldEra === 'ancient';
      const wText = (isAncient ? (ANCIENT_WEATHER_TEXT[weatherInfo.type] || weatherInfo.cn) : weatherInfo.cn) || '晴';
      const tempText = isAncient ? '' : ` ${weatherInfo.temp}°`;
      weatherPillHtml = `
        <button type="button" class="stc-weather-pill" data-action="open-weather-modal" title="${escapeHtml(weatherInfo.prompt || '天气详情')}">
          ${weatherSvgIcon(weatherInfo.type)}
          <span>${escapeHtml(wText)}${tempText}</span>
          ${weatherInfo.isManual ? uiIcon('lock') : ''}
        </button>
      `;
    }

    const formHtml = ui.formOpen ? `
      <form class="stc-card" data-calendar-form>
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <strong style="font-size:13.5px;">${ui.draft?.id ? '编辑' : '新增'}</strong>
          <button type="button" class="stc-icon-btn is-sm" data-action="close-form" title="关闭">${uiIcon('close')}</button>
        </div>
        <label class="stc-label" for="stc-f-name">名称</label>
        <input id="stc-f-name" class="stc-input" name="name" type="text" placeholder="纪念日 / 节庆 / 约定" value="${escapeHtml(ui.draft?.name || '')}" required>
        <label class="stc-label" for="stc-f-type">类型</label>
        <select id="stc-f-type" class="stc-select" name="type">
          <option value="festival" ${ui.draft?.type === 'festival' ? 'selected' : ''}>节日</option>
          <option value="anniversary" ${!ui.draft?.type || ui.draft?.type === 'anniversary' ? 'selected' : ''}>纪念日</option>
          <option value="todo" ${ui.draft?.type === 'todo' ? 'selected' : ''}>待办</option>
        </select>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-f-month">月/阶段</label>
            <input id="stc-f-month" class="stc-input" name="month" type="number" min="1" max="${calendar.totalMonths || 12}" inputmode="numeric" value="${ui.draft?.month || calendar.month || 1}" required>
          </div>
          <div>
            <label class="stc-label" for="stc-f-day">日</label>
            <input id="stc-f-day" class="stc-input" name="day" type="number" min="1" max="${calendar.daysInMonth || 366}" inputmode="numeric" value="${ui.draft?.day || selected?.day || 1}" required>
          </div>
          <div>
            <label class="stc-label" for="stc-f-days">天数</label>
            <input id="stc-f-days" class="stc-input" name="days" type="number" min="1" max="3650" inputmode="numeric" value="${ui.draft?.days || 1}">
          </div>
        </div>
        <label class="stc-label" for="stc-f-note">说明（不限字数，支持 {{random:A,B}}）</label>
        <textarea id="stc-f-note" class="stc-textarea" name="note" rows="3" placeholder="可选">${escapeHtml(ui.draft?.note || '')}</textarea>
        <div class="stc-row-flex" style="margin-top:10px; justify-content:flex-end;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="close-form">取消</button>
          <button type="submit" class="stc-btn stc-btn-primary stc-btn-sm">保存</button>
        </div>
      </form>
    ` : '';

    const typeLabel = item => item.type === 'festival' ? '节日' : (item.type === 'todo' ? (item.done ? '已完成' : '待办') : '纪念日');

    const eventsHtml = events.length ? events.map(item => `
      <article class="stc-event ${item.type}${item.done ? ' is-done' : ''}">
        <span class="stc-event-bar"></span>
        <div class="stc-event-body">
          <div class="stc-event-top">
            <h3>${escapeHtml(item.name)}</h3>
            <div class="stc-event-meta">
              <span class="stc-tag">${typeLabel(item)}</span>
              ${item.type === 'todo' ? `<button type="button" class="stc-icon-btn is-sm" data-action="toggle-todo" data-id="${escapeHtml(item.id)}" title="${item.done ? '标为未完成' : '标为已完成'}">${item.done ? uiIcon('undo') : uiIcon('check')}</button>` : ''}
              <button type="button" class="stc-icon-btn is-sm" data-action="edit-event" data-id="${escapeHtml(item.id)}" title="编辑">${uiIcon('edit')}</button>
              ${!item.isBuiltin ? `<button type="button" class="stc-icon-btn is-sm is-danger" data-action="delete-event" data-id="${escapeHtml(item.id)}" title="删除">${uiIcon('trash')}</button>` : ''}
            </div>
          </div>
          <span class="stc-event-date">${escapeHtml(item.date)}${item.days > 1 ? ` · ${item.days}天` : ''}</span>
          ${item.note ? `<p class="stc-event-note">${escapeHtml(item.note)}</p>` : ''}
        </div>
      </article>
    `).join('') : '<div class="stc-empty">暂无事项</div>';

    root.innerHTML = `
      <div class="stc-shell" data-stop-close>
        <header class="stc-header">
          <div class="stc-title-wrap">
            ${uiIcon('calendar')}
            <h1 class="stc-title">日历</h1>
          </div>
          <div class="stc-header-actions">
            <button type="button" class="stc-icon-btn" data-action="today" title="回到本月">${uiIcon('today')}</button>
            <button type="button" class="stc-icon-btn" data-action="toggle-theme-bar" title="切换外观主题">${uiIcon('palette')}</button>
            <button type="button" class="stc-icon-btn" data-action="open-preview" title="预览下一轮注入提示词">${uiIcon('eye')}</button>
            <button type="button" class="stc-icon-btn${ui.reloading ? ' is-spinning' : ''}" data-action="refresh-reload" title="刷新并检查热更新">${uiIcon('refresh')}</button>
            <button type="button" class="stc-icon-btn" data-action="open-ai" title="AI 构想与推演">${uiIcon('sparkles')}</button>
            <button type="button" class="stc-icon-btn" data-action="open-settings" title="设置">${uiIcon('tuning')}</button>
            <button type="button" class="stc-icon-btn" data-action="close-panel" title="关闭">${uiIcon('close')}</button>
          </div>
        </header>
        ${ui.themeBarOpen ? `
          <div class="stc-theme-bar">
            ${UI_THEMES.map(t => `
              <button type="button" class="stc-theme-chip${currentTheme === t.id ? ' is-active' : ''}" data-action="select-theme" data-theme="${t.id}">
                <span class="stc-theme-swatch" style="background:${t.swatch};"></span>
                <span>${t.name}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}

        <div class="stc-body">
          <div class="stc-month-bar">
            <button type="button" class="stc-icon-btn" data-action="prev-month" title="上月">${uiIcon('prev')}</button>
            <div class="stc-month-center">
              <small>${escapeHtml(monthTitle)}</small>
              <h2>${escapeHtml(calendar.monthName)}</h2>
            </div>
            <button type="button" class="stc-icon-btn" data-action="next-month" title="下月">${uiIcon('next')}</button>
          </div>

          <div class="stc-grid" style="--stc-cols:${calendar.columns};">
            ${calendar.weekdays.map(w => `<span class="stc-weekday">${escapeHtml(w)}</span>`).join('')}
            ${Array.from({ length: calendar.leading }, () => '<span></span>').join('')}
            ${calendar.days.map(day => {
              const dots = [...new Set(day.items.map(it => it.type))];
              return `
                <button type="button" class="stc-day${day.isToday ? ' is-today' : ''}${selected?.day === day.day ? ' is-selected' : ''}" data-day="${day.day}">
                  <span>${day.day}</span>
                  <span class="stc-dots">${dots.map(t => `<i class="stc-dot ${t}"></i>`).join('')}</span>
                </button>
              `;
            }).join('')}
          </div>

          <div class="stc-detail-head">
            <div class="stc-detail-left">
              <span class="stc-detail-date">${escapeHtml(selected?.label || '本月')}</span>
              ${weatherPillHtml}
            </div>
            <div style="display:flex; gap:6px;">
              ${selected ? `<button type="button" class="stc-icon-btn is-sm" data-action="view-month" title="看全月">${uiIcon('month')}</button>` : ''}
              <button type="button" class="stc-icon-btn is-sm" data-action="open-form" title="添加事件">${uiIcon('plus')}</button>
            </div>
          </div>

          ${formHtml}
          <div class="stc-events">${eventsHtml}</div>
        </div>

        ${renderSettingsModal(calState, calendar, weatherInfo)}
        ${renderAiModal()}
        ${renderWeatherModal(weatherInfo, weatherConfig)}
        ${renderPreviewModal()}
        ${renderConfirmModal()}
      </div>
    `;
  }

  function open() {
    store.syncCharacter().then(() => {
      ui.open = true;
      render();
      void root.offsetWidth;
      root.classList.add('is-open');
    }).catch(err => notify('error', `打开日历失败：${err?.message || err}`));
  }

  function close() {
    ui.open = false;
    root.classList.remove('is-open');
  }

  function toggle() {
    if (ui.open) close();
    else open();
  }

  function readWorkdaySlotsFromDom() {
    const cards = [...root.querySelectorAll('#stc-workday-slots .stc-card')];
    return cards.map(card => ({
      dayType: card.querySelector('.stc-slot-daytype')?.value || 'all',
      startTime: card.querySelector('.stc-slot-start')?.value || '09:00',
      endTime: card.querySelector('.stc-slot-end')?.value || '18:00',
      prompt: card.querySelector('.stc-slot-prompt')?.value || '',
    }));
  }

  function readApiFormFromDom() {
    const channelKey = root.querySelector('#stc-ai-channel')?.value || ui.selectedChannelKey || '__auto__';
    const patch = {
      channelKey,
      context: {
        includeWorldInfo: root.querySelector('#stc-ctx-wi') ? Boolean(root.querySelector('#stc-ctx-wi').checked) : true,
        includeBaiBaiHistory: root.querySelector('#stc-ctx-bbs') ? Boolean(root.querySelector('#stc-ctx-bbs').checked) : true,
        recentFloors: Math.max(0, Math.min(50, Number(root.querySelector('#stc-ctx-floors')?.value ?? 10))),
      },
    };
    if (channelKey === '__custom__' && root.querySelector('#stc-api-url')) {
      patch.customApi = {
        url: root.querySelector('#stc-api-url')?.value?.trim() || '',
        key: root.querySelector('#stc-api-key')?.value?.trim() || '',
        model: root.querySelector('#stc-api-model')?.value?.trim() || '',
        temperature: Number(root.querySelector('#stc-api-temp')?.value ?? 0.8),
        maxTokens: Number(root.querySelector('#stc-api-tokens')?.value ?? 2048),
      };
    }
    return patch;
  }

  root.addEventListener('click', async e => {
    if (e.target === root) { close(); return; }

    const dayBtn = e.target.closest('[data-day]');
    if (dayBtn && dayBtn.classList.contains('stc-day')) {
      ui.selectedDay = Number(dayBtn.dataset.day);
      render();
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    if (actionEl.classList.contains('stc-submodal-backdrop') && e.target !== actionEl) return;

    const action = actionEl.dataset.action;

    try {
      if (action === 'close-panel') { close(); return; }
      if (action === 'prev-month') { ui.monthOffset -= 1; ui.selectedDay = null; render(); return; }
      if (action === 'next-month') { ui.monthOffset += 1; ui.selectedDay = null; render(); return; }
      if (action === 'today') { ui.monthOffset = 0; ui.selectedDay = null; render(); return; }
      if (action === 'toggle-theme-bar') { ui.themeBarOpen = !ui.themeBarOpen; render(); return; }
      if (action === 'select-theme') {
        const nextTheme = actionEl.dataset.theme || 'smart';
        applyThemeAttr(nextTheme);
        store.setUiTheme(nextTheme).catch(() => {});
        render();
        return;
      }
      if (action === 'view-month') { ui.selectedDay = null; render(); return; }

      if (action === 'refresh-reload') {
        ui.reloading = true;
        render();
        await store.syncCharacter();
        injector.syncPrompts();
        const res = await checkAndHotReload({ wasOpen: true, silentNoUpdate: false });
        if (!res.updated) {
          ui.reloading = false;
          render();
        }
        return;
      }

      if (action === 'open-form') { ui.formOpen = true; ui.draft = null; render(); return; }
      if (action === 'close-form') { ui.formOpen = false; ui.draft = null; render(); return; }
      if (action === 'edit-event') {
        const found = calendarReader.items().find(it => it.id === actionEl.dataset.id);
        if (found) { ui.draft = deepClone(found); ui.formOpen = true; render(); }
        return;
      }
      if (action === 'delete-event') {
        const id = actionEl.dataset.id;
        ui.confirmModal = {
          title: '删除事件',
          message: '确定删除这条日历事件？',
          onConfirm: async () => {
            await store.deleteEvent(id);
            injector.syncPrompts();
            notify('success', '已删除');
          },
        };
        render();
        return;
      }
      if (action === 'toggle-todo') {
        await store.toggleTodoDone(actionEl.dataset.id);
        injector.syncPrompts();
        render();
        return;
      }

      if (action === 'cancel-confirm') { ui.confirmModal = null; render(); return; }
      if (action === 'accept-confirm') {
        const fn = ui.confirmModal?.onConfirm;
        ui.confirmModal = null;
        if (fn) await fn();
        render();
        return;
      }

      if (action === 'open-weather-modal') { ui.weatherModalOpen = true; render(); return; }
      if (action === 'close-weather-modal') { ui.weatherModalOpen = false; render(); return; }
      if (action === 'open-preview') { injector.syncPrompts(); ui.previewOpen = true; render(); return; }
      if (action === 'close-preview') { ui.previewOpen = false; render(); return; }
      if (action === 'refresh-preview') { injector.syncPrompts(); render(); notify('info', '预览已刷新'); return; }
      if (action === 'copy-preview') {
        const text = injector.getPreview().combined;
        if (!text) { notify('warning', '当前没有可复制的注入内容'); return; }
        try {
          await (host.navigator?.clipboard || navigator.clipboard).writeText(text);
          notify('success', '已复制下一轮注入文本');
        } catch {
          notify('warning', '复制失败，请手动选中复制');
        }
        return;
      }
      if (action === 'jump-weather-settings') { ui.weatherModalOpen = false; ui.settingsOpen = true; ui.settingsTab = 'weather'; render(); return; }
      if (action === 'jump-api-settings') { ui.aiOpen = false; ui.settingsOpen = true; ui.settingsTab = 'api'; ui.selectedChannelKey = null; render(); return; }

      if (action === 'open-settings') { ui.settingsOpen = true; ui.selectedChannelKey = null; render(); return; }
      if (action === 'close-settings') { ui.settingsOpen = false; ui.selectedChannelKey = null; render(); return; }
      if (action === 'switch-settings-tab') { ui.settingsTab = actionEl.dataset.tab || 'api'; render(); return; }

      if (action === 'open-ai') { ui.aiOpen = true; render(); return; }
      if (action === 'close-ai') { ui.aiOpen = false; render(); return; }
      if (action === 'switch-ai-tab') { ui.aiTab = actionEl.dataset.tab || 'festivals'; render(); return; }

      if (action === 'fetch-models') {
        const url = root.querySelector('#stc-api-url')?.value?.trim() || '';
        const key = root.querySelector('#stc-api-key')?.value?.trim() || '';
        await store.updateAiConfig(readApiFormFromDom());
        ui.fetchingModels = true;
        render();
        try {
          ui.fetchedModels = await aiService.fetchModels(url, key);
          notify('success', `已拉取 ${ui.fetchedModels.length} 个模型`);
        } finally {
          ui.fetchingModels = false;
          render();
        }
        return;
      }
      if (action === 'test-api') {
        await store.updateAiConfig(readApiFormFromDom());
        ui.testingApi = true;
        render();
        try {
          const res = await aiService.testChannel();
          notify(res.ok ? 'success' : 'error', res.message);
        } finally {
          ui.testingApi = false;
          render();
        }
        return;
      }
      if (action === 'save-api-inject') {
        await store.updateAiConfig(readApiFormFromDom());
        ui.selectedChannelKey = null;
        await store.updateInjectConfig({
          injectCalendar: Boolean(root.querySelector('#stc-inj-cal')?.checked),
          injectWorkday: Boolean(root.querySelector('#stc-inj-workday')?.checked),
          injectWeather: Boolean(root.querySelector('#stc-inj-weather')?.checked),
          depth: Number(root.querySelector('#stc-inj-depth')?.value ?? 1),
          position: Number(root.querySelector('#stc-inj-pos')?.value ?? 1),
        });
        injector.syncPrompts();
        notify('success', '已保存');
        render();
        return;
      }

      if (action === 'save-ai-prompts') {
        const key = ui.aiPromptKey || 'festival';
        const val = root.querySelector('#stc-prompt-editor')?.value?.trim() || '';
        await store.updateAiConfig({ prompts: { [key]: val } });
        notify('success', '提示词已保存');
        render();
        return;
      }
      if (action === 'reset-ai-prompts') {
        const key = ui.aiPromptKey || 'festival';
        await store.updateAiConfig({ prompts: { [key]: '' } });
        notify('success', '已恢复默认提示词');
        render();
        return;
      }

      if (action === 'save-weather-config') {
        await store.updateWeatherConfig({
          enabled: Boolean(root.querySelector('#stc-we-enabled')?.checked),
          worldEra: root.querySelector('#stc-we-era')?.value || 'auto',
          defaultCity: root.querySelector('#stc-we-city')?.value?.trim() || '北京',
          continuity: Math.min(100, Math.max(0, Number(root.querySelector('#stc-we-continuity')?.value ?? 80))),
          solarTermsEnabled: Boolean(root.querySelector('#stc-we-solar')?.checked),
          customTemplate: root.querySelector('#stc-we-template')?.value?.trim() || '',
        });
        injector.syncPrompts();
        notify('success', '天气配置已保存');
        render();
        return;
      }
      if (action === 'reroll-weather') {
        await store.rerollWeather();
        injector.syncPrompts();
        notify('success', '已重新随机天气');
        render();
        return;
      }
      if (action === 'lock-weather') {
        const dateKey = actionEl.dataset.date;
        const sel = root.querySelector('#stc-we-lock-type');
        const type = sel?.value || 'sunny';
        const cn = sel?.options?.[sel.selectedIndex]?.text || '晴朗';
        const temp = Number(root.querySelector('#stc-we-lock-temp')?.value ?? 20);
        await store.lockWeather(dateKey, {
          type,
          cn,
          temp,
          extreme: type === 'heavy_rain' || type === 'heavy_snow' || type === 'thunderstorm',
        });
        injector.syncPrompts();
        notify('success', `已锁定 ${dateKey}`);
        render();
        return;
      }
      if (action === 'unlock-weather') {
        await store.unlockWeather(actionEl.dataset.date);
        injector.syncPrompts();
        notify('success', '已解锁');
        render();
        return;
      }
      if (action === 'add-weather-map') {
        const from = root.querySelector('#stc-we-map-from')?.value?.trim();
        const to = root.querySelector('#stc-we-map-to')?.value?.trim();
        if (!from || !to) { notify('warning', '请填写古地名与现代城市'); return; }
        const list = [...(store.getCurrentCalendar().weatherConfig?.ancientLocationMap || []), { from, to }];
        await store.updateWeatherConfig({ ancientLocationMap: list });
        render();
        return;
      }
      if (action === 'remove-weather-map') {
        const idx = Number(actionEl.dataset.index);
        const list = (store.getCurrentCalendar().weatherConfig?.ancientLocationMap || []).filter((_, i) => i !== idx);
        await store.updateWeatherConfig({ ancientLocationMap: list });
        render();
        return;
      }

      if (action === 'toggle-workday-day') {
        const day = Number(actionEl.dataset.day);
        const cfg = deepClone(store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig());
        const set = new Set(Array.isArray(cfg.workdays) ? cfg.workdays : [1, 2, 3, 4, 5]);
        if (set.has(day)) set.delete(day); else set.add(day);
        cfg.workdays = [...set];
        await store.updateWorkdayConfig(cfg);
        render();
        return;
      }
      if (action === 'add-workday-slot') {
        const cfg = deepClone(store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig());
        cfg.timeSlots = [...readWorkdaySlotsFromDom(), { dayType: 'all', startTime: '09:00', endTime: '18:00', prompt: '' }];
        await store.updateWorkdayConfig(cfg);
        render();
        return;
      }
      if (action === 'remove-workday-slot') {
        const idx = Number(actionEl.dataset.slotIndex);
        const cfg = deepClone(store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig());
        cfg.timeSlots = readWorkdaySlotsFromDom().filter((_, i) => i !== idx);
        await store.updateWorkdayConfig(cfg);
        render();
        return;
      }
      if (action === 'save-workday-config') {
        const cur = store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig();
        await store.updateWorkdayConfig({
          ...cur,
          enabled: Boolean(root.querySelector('#stc-w-enabled')?.checked),
          holidayOverlapStrategy: root.querySelector('#stc-w-overlap')?.value || 'festival_overrides',
          workdayPrompt: root.querySelector('#stc-w-work-prompt')?.value || '',
          holidayPrompt: root.querySelector('#stc-w-hol-prompt')?.value || '',
          timeSlots: readWorkdaySlotsFromDom(),
        });
        injector.syncPrompts();
        notify('success', '作息已保存');
        render();
        return;
      }

      if (action === 'apply-country-preset') {
        const code = root.querySelector('#stc-s-country')?.value || 'CN';
        const mode = root.querySelector('#stc-s-mode')?.value || 'merge';
        const res = await store.applyCountryPreset(code, mode);
        injector.syncPrompts();
        notify('success', `已应用「${res.name}」（${res.count} 条）`);
        render();
        return;
      }
      if (action === 'save-as-preset') {
        const name = root.querySelector('#stc-s-save-name')?.value?.trim() || '';
        const p = await store.saveCurrentAsPreset(name);
        notify('success', `已保存「${p.name}」`);
        render();
        return;
      }
      if (action === 'delete-custom-preset') {
        const presetId = actionEl.dataset.presetId;
        ui.confirmModal = {
          title: '删除预设',
          message: '确定删除该自定义历法预设？',
          onConfirm: async () => {
            await store.deleteCustomPreset(presetId);
            notify('success', '已删除');
          },
        };
        render();
        return;
      }
      if (action === 'create-custom-calendar') {
        const title = root.querySelector('#stc-c-title')?.value?.trim() || '自定义历法';
        const era = root.querySelector('#stc-c-era')?.value?.trim() || '';
        const currentYear = Math.max(1, Number(root.querySelector('#stc-c-year')?.value) || 1);
        const defaultMonthCount = Math.min(36, Math.max(1, Number(root.querySelector('#stc-c-months')?.value) || 12));
        const defaultDays = Math.min(366, Math.max(1, Number(root.querySelector('#stc-c-days')?.value) || 30));
        const weekdayCycle = Math.min(14, Math.max(1, Number(root.querySelector('#stc-c-cycle')?.value) || 7));
        const rawWeekdays = (root.querySelector('#stc-c-weekdays')?.value || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        const rawSpecs = (root.querySelector('#stc-c-month-names')?.value || '').split(/[,，\n;；]+/).map(s => s.trim()).filter(Boolean);
        const presetName = root.querySelector('#stc-c-preset-name')?.value?.trim() || '';
        const months = rawSpecs.length
          ? rawSpecs.map((spec, i) => {
              const m = /^(.+?)\s*[:：]\s*(\d{1,3})\s*[天日]?$/u.exec(spec);
              if (m) {
                return { name: m[1].trim() || `第${i + 1}阶段`, days: Math.min(366, Math.max(1, Number(m[2]) || defaultDays)) };
              }
              return { name: spec, days: defaultDays };
            })
          : Array.from({ length: defaultMonthCount }, (_, i) => ({
              name: `${i + 1}月`,
              days: defaultDays,
            }));
        const weekdays = Array.from({ length: weekdayCycle }, (_, i) => rawWeekdays[i] || `${i + 1}`);
        await store.applyCustomCalendar({ title, era, currentYear, months, weekdayCycle, weekdays }, presetName);
        injector.syncPrompts();
        notify('success', `已应用「${title}」（共 ${months.length} 个阶段/月）`);
        ui.monthOffset = 0;
        ui.selectedDay = null;
        render();
        return;
      }

      if (action === 'run-ai-festivals') {
        ui.aiSetting = root.querySelector('#stc-ai-setting')?.value || '';
        ui.aiCount = Number(root.querySelector('#stc-ai-count')?.value) || 3;
        ui.aiBusy = true;
        render();
        try {
          ui.aiFestivals = await aiService.conceiveFestivals({ setting: ui.aiSetting, count: ui.aiCount });
          if (!ui.aiFestivals.length) notify('warning', 'AI 未返回有效 JSON');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-festivals') {
        const picked = ui.aiFestivals.filter(f => f.selected);
        for (const f of picked) {
          await store.saveEvent({ name: f.name, type: f.type, month: f.month, day: f.day, days: f.days, note: f.note });
        }
        injector.syncPrompts();
        ui.aiFestivals = [];
        ui.aiOpen = false;
        notify('success', `已加入 ${picked.length} 项`);
        render();
        return;
      }
      if (action === 'run-ai-schedules') {
        ui.aiDays = Number(root.querySelector('#stc-ai-days')?.value) || 7;
        ui.aiFocus = root.querySelector('#stc-ai-focus')?.value?.trim() || '';
        ui.aiBusy = true;
        render();
        try {
          const res = await aiService.deduceSchedules({ days: ui.aiDays, focus: ui.aiFocus });
          ui.aiSchedules = res.events || [];
          ui.aiPlanWeathers = res.weathers || [];
          if (!ui.aiSchedules.length && !ui.aiPlanWeathers.length) {
            notify('warning', 'AI 未返回有效统筹 JSON');
          }
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-schedules') {
        const pickedEvents = ui.aiSchedules.filter(s => s.selected);
        const pickedWeathers = ui.aiPlanWeathers.filter(w => w.selected);
        const cal = getActiveMonth();
        const year = cal?.year || new Date().getFullYear();

        if (pickedWeathers.length) {
          const entries = pickedWeathers.map(w => {
            const dateKey = `${year}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
            return [dateKey, {
              type: w.type,
              cn: w.cn,
              temp: w.temp,
              extreme: w.extreme,
              customPrompt: w.customPrompt,
            }];
          });
          await store.lockWeatherBatch(entries);
        }

        for (const s of pickedEvents) {
          const timeTag = s.time ? `[${s.time}]` : '';
          const noteParts = [timeTag, s.location, s.note].filter(Boolean);
          await store.saveEvent({
            name: s.title,
            type: s.type || 'todo',
            month: s.month,
            day: s.day,
            days: s.days || 1,
            note: noteParts.join(' '),
          });
        }
        injector.syncPrompts();
        ui.aiSchedules = [];
        ui.aiPlanWeathers = [];
        ui.aiOpen = false;
        notify('success', `已应用 ${pickedWeathers.length} 天天气与 ${pickedEvents.length} 条事件`);
        render();
        return;
      }
      if (action === 'run-ai-workday') {
        ui.aiWorkdayNote = root.querySelector('#stc-ai-workday-note')?.value || '';
        ui.aiBusy = true;
        render();
        try {
          ui.aiWorkdayResult = await aiService.deduceWorkday({ note: ui.aiWorkdayNote });
          if (!ui.aiWorkdayResult) notify('warning', 'AI 未返回有效作息 JSON');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-workday') {
        if (!ui.aiWorkdayResult) return;
        await store.updateWorkdayConfig(ui.aiWorkdayResult);
        injector.syncPrompts();
        ui.aiWorkdayResult = null;
        ui.aiOpen = false;
        notify('success', '作息配置已应用');
        render();
        return;
      }
      if (action === 'run-ai-weather') {
        ui.aiWeatherMood = root.querySelector('#stc-ai-weather-mood')?.value || '';
        ui.aiBusy = true;
        render();
        try {
          ui.aiWeatherResult = await aiService.deduceWeather({ mood: ui.aiWeatherMood });
          if (!ui.aiWeatherResult) notify('warning', 'AI 未返回有效天气 JSON');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-weather') {
        if (!ui.aiWeatherResult) return;
        const cal = getActiveMonth();
        const tDay = ui.selectedDay || cal?.today?.day || 1;
        const tMonth = cal?.month || 1;
        const tYear = cal?.year || new Date().getFullYear();
        const dateKey = `${tYear}-${String(tMonth).padStart(2, '0')}-${String(tDay).padStart(2, '0')}`;
        await store.lockWeather(dateKey, ui.aiWeatherResult);
        injector.syncPrompts();
        ui.aiWeatherResult = null;
        ui.aiOpen = false;
        notify('success', `已锁定 ${dateKey} 天气`);
        render();
        return;
      }
      if (action === 'run-ai-calendar') {
        ui.aiCalendarReq = root.querySelector('#stc-ai-cal-req')?.value?.trim() || '';
        ui.aiCalendarMode = root.querySelector('#stc-ai-cal-mode')?.value || 'replace';
        ui.aiBusy = true;
        render();
        try {
          ui.aiCalendarResult = await aiService.deduceCalendar({ requirement: ui.aiCalendarReq, mode: ui.aiCalendarMode });
          if (!ui.aiCalendarResult) notify('warning', 'AI 未返回有效历法 JSON');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-calendar') {
        if (!ui.aiCalendarResult) return;
        const cr = ui.aiCalendarResult;
        if (cr.mode === 'append') {
          const added = await store.appendCustomCalendarMonths(cr.months);
          injector.syncPrompts();
          ui.aiCalendarResult = null;
          ui.aiOpen = false;
          notify('success', `已在当前历法末尾追加 ${added} 个新阶段`);
          render();
          return;
        }
        await store.applyCustomCalendar({
          title: cr.title,
          era: cr.era,
          currentYear: cr.currentYear,
          months: cr.months,
          weekdayCycle: cr.weekdayCycle,
          weekdays: cr.weekdays,
        }, cr.title);
        injector.syncPrompts();
        ui.aiCalendarResult = null;
        ui.aiOpen = false;
        ui.monthOffset = 0;
        ui.selectedDay = null;
        notify('success', `已应用自定义历法「${cr.title}」`);
        render();
        return;
      }
    } catch (err) {
      notify('error', err?.message || String(err));
    }
  }, { signal: rootAbort.signal });

  // 下拉选择与勾选变化：切到「自定义 API」立即展开，所有设置开关/下拉即时持久化防丢失
  root.addEventListener('change', async e => {
    const fIdx = e.target.getAttribute('data-ai-festival-idx');
    if (fIdx != null && ui.aiFestivals[Number(fIdx)]) {
      ui.aiFestivals[Number(fIdx)].selected = Boolean(e.target.checked);
      return;
    }
    const sIdx = e.target.getAttribute('data-ai-schedule-idx');
    if (sIdx != null && ui.aiSchedules[Number(sIdx)]) {
      ui.aiSchedules[Number(sIdx)].selected = Boolean(e.target.checked);
      return;
    }
    const wIdx = e.target.getAttribute('data-ai-plan-weather-idx');
    if (wIdx != null && ui.aiPlanWeathers[Number(wIdx)]) {
      ui.aiPlanWeathers[Number(wIdx)].selected = Boolean(e.target.checked);
      return;
    }
    const id = e.target.id;
    if (id === 'stc-ai-channel') {
      ui.selectedChannelKey = e.target.value;
      if (e.target.value !== '__custom__') {
        store.updateAiConfig({ channelKey: e.target.value }).catch(() => {});
      }
      render();
      return;
    }
    if (id === 'stc-prompt-select') {
      ui.aiPromptKey = e.target.value || 'festival';
      render();
      return;
    }
    if (id === 'stc-ai-cal-mode') {
      ui.aiCalendarMode = e.target.value || 'replace';
      render();
      return;
    }

    // 即时持久化：上下文自动注入开关与深度/位置（不重绘防跳顶）
    if (['stc-inj-cal', 'stc-inj-workday', 'stc-inj-weather', 'stc-inj-depth', 'stc-inj-pos'].includes(id)) {
      const patch = {};
      if (id === 'stc-inj-cal') patch.injectCalendar = Boolean(e.target.checked);
      if (id === 'stc-inj-workday') patch.injectWorkday = Boolean(e.target.checked);
      if (id === 'stc-inj-weather') patch.injectWeather = Boolean(e.target.checked);
      if (id === 'stc-inj-depth') patch.depth = Math.max(0, Math.min(20, Number(e.target.value ?? 1)));
      if (id === 'stc-inj-pos') patch.position = Number(e.target.value ?? 1);
      const saveP = store.updateInjectConfig(patch);
      injector.syncPrompts();
      await saveP;
      return;
    }

    // 即时持久化：AI 推演携带上下文开关与前文楼层数
    if (['stc-ctx-wi', 'stc-ctx-bbs', 'stc-ctx-floors'].includes(id)) {
      const ctxPatch = {};
      if (id === 'stc-ctx-wi') ctxPatch.includeWorldInfo = Boolean(e.target.checked);
      if (id === 'stc-ctx-bbs') ctxPatch.includeBaiBaiHistory = Boolean(e.target.checked);
      if (id === 'stc-ctx-floors') ctxPatch.recentFloors = Math.max(0, Math.min(50, Number(e.target.value ?? 10)));
      await store.updateAiConfig({ context: ctxPatch });
      return;
    }

    // 即时持久化：天气基础开关与文风
    if (['stc-we-enabled', 'stc-we-solar', 'stc-we-era'].includes(id)) {
      const wePatch = {};
      if (id === 'stc-we-enabled') wePatch.enabled = Boolean(e.target.checked);
      if (id === 'stc-we-solar') wePatch.solarTermsEnabled = Boolean(e.target.checked);
      if (id === 'stc-we-era') wePatch.worldEra = e.target.value || 'auto';
      const saveP = store.updateWeatherConfig(wePatch);
      injector.syncPrompts();
      await saveP;
      return;
    }

    // 即时持久化：作息开关与重合策略
    if (['stc-w-enabled', 'stc-w-overlap'].includes(id)) {
      const cur = store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig();
      const next = { ...cur };
      if (id === 'stc-w-enabled') next.enabled = Boolean(e.target.checked);
      if (id === 'stc-w-overlap') next.holidayOverlapStrategy = e.target.value || 'festival_overrides';
      const saveP = store.updateWorkdayConfig(next);
      injector.syncPrompts();
      await saveP;
    }
  }, { signal: rootAbort.signal });

  root.addEventListener('submit', async e => {
    const form = e.target.closest('[data-calendar-form]');
    if (!form) return;
    e.preventDefault();
    try {
      const fd = new FormData(form);
      await store.saveEvent({
        id: ui.draft?.id || undefined,
        name: fd.get('name'),
        type: fd.get('type'),
        month: Number(fd.get('month')),
        day: Number(fd.get('day')),
        days: Number(fd.get('days')),
        note: fd.get('note'),
        done: Boolean(ui.draft?.done),
      });
      injector.syncPrompts();
      ui.formOpen = false;
      ui.draft = null;
      notify('success', '已保存');
      render();
    } catch (err) {
      notify('error', err?.message || String(err));
    }
  }, { signal: rootAbort.signal });

  doc.addEventListener('keydown', e => {
    if (!ui.open || e.key !== 'Escape') return;
    if (ui.confirmModal) { ui.confirmModal = null; render(); return; }
    if (ui.previewOpen) { ui.previewOpen = false; render(); return; }
    if (ui.weatherModalOpen) { ui.weatherModalOpen = false; render(); return; }
    if (ui.settingsOpen) { ui.settingsOpen = false; ui.selectedChannelKey = null; render(); return; }
    if (ui.aiOpen) { ui.aiOpen = false; render(); return; }
    close();
  }, { signal: rootAbort.signal });

  return { open, close, toggle, render, isOpen: () => ui.open };
}

// === src/ui/entry.js ===
// 魔法棒菜单（#extensionsMenu）入口挂载

function mountMagicWandEntry(onOpen) {
  function ensureEntry() {
    const menu = doc.getElementById('extensionsMenu');
    if (!menu) return false;
    if (doc.getElementById(MENU_ITEM_ID)) return true;

    const item = doc.createElement('div');
    item.id = MENU_ITEM_ID;
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.tabIndex = 0;
    item.setAttribute('role', 'button');
    item.innerHTML = `<i class="fa-solid fa-calendar-days extensionsMenuExtensionButton"></i><span>剧情日历</span>`;

    item.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      try {
        const menuEl = doc.getElementById('extensionsMenu');
        if (menuEl) menuEl.style.display = 'none';
      } catch {}
      try {
        onOpen();
      } catch (err) {
        notify('error', `打开日历失败：${err?.message || err}`);
      }
    }, { signal: rootAbort.signal });

    menu.appendChild(item);
    return true;
  }

  ensureEntry();

  // 监听 DOM 变化，防止酒馆重建 #extensionsMenu 时入口丢失
  const observer = new (host.MutationObserver || MutationObserver)(() => {
    if (!doc.getElementById(MENU_ITEM_ID) && doc.getElementById('extensionsMenu')) {
      ensureEntry();
    }
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  onDispose(() => observer.disconnect());
}

// === src/index.js ===
// ST-Calendar 主入口

async function bootstrap() {
  const store = createCalendarStore();
  await store.init();

  const calendarReader = createCalendarReader({ store });
  const aiService = createCalendarAiService({ store });
  const injector = createPromptInjector({ store, calendarReader });
  const panel = createCalendarPanel({ store, calendarReader, aiService, injector });

  injector.bindEvents();
  injector.syncPrompts();

  mountMagicWandEntry(() => panel.toggle());

  // 暴露跨脚本公共接口（方便与其他酒馆脚本联动）
  const publicApi = {
    version: BUILD_HASH,
    open: () => panel.open(),
    close: () => panel.close(),
    toggle: () => panel.toggle(),
    getMonth: (offset = 0) => calendarReader.month(offset),
    getCalendarContext: (query = '') => calendarReader.context(query),
    getWeather: () => calendarReader.weatherPrompt(),
    getWorkdayPrompt: () => calendarReader.workdayPrompt(),
    getInjectPreview: () => injector.getPreview(),
    syncPrompts: () => injector.syncPrompts(),
  };

  host.STCalendar = publicApi;
  onDispose(() => {
    if (host.STCalendar === publicApi) delete host.STCalendar;
  });

  if (host.__ST_CALENDAR_REOPEN__) {
    delete host.__ST_CALENDAR_REOPEN__;
    panel.open();
  }

  console.log(`[ST-Calendar] Loaded (build ${BUILD_HASH})`);
}

bootstrap().catch(err => {
  console.error('[ST-Calendar] Bootstrap failed:', err);
  notify('error', `剧情日历初始化失败：${err?.message || err}`);
});

})();
