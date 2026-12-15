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
