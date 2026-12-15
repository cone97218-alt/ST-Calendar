// AI 节日构想与日程推演服务：支持复用柏宝书/柏宝绘副 API、独立自定义副 API 及跟随主接口

const GENERATE_PROXY_URL = '/api/backends/chat-completions/generate';
const STATUS_PROXY_URL = '/api/backends/chat-completions/status';

const PROMPT_FESTIVAL_CONCEIVE = `[节日构想助手]
- 功能: 世界观与民俗构想助手（根据世界观设定与要求构想民俗节庆与重要纪念日）。
- 风格契合: 结合提供的角色卡设定、世界书、正文背景以及用户的设定要求，构想符合该世界观氛围的节日或重要纪念日（如奇幻、赛博朋克、中世纪、现代都市、修仙等），不可脱离背景编造突兀的现实节日。
- 要素规范: 构想每个节日名称、类型（festival 节日 或 anniversary 纪念日）、月份、日期、持续天数及背景说明。月份请使用数字（1 至该世界观最大月数），天数请勿超过对应月份上限。
- 输出要求: 只输出合法的 JSON 格式，不要输出任何其他多余文本。
- JSON 格式: {"festivals":[{"name":"节日名称","type":"festival或anniversary","month":数字月份,"day":数字日期,"days":持续天数,"note":"节日习俗或纪念由来"}]}`;

const PROMPT_SCHEDULE_DEDUCE = `[日程推演助手]
- 功能: 推演角色与用户接下来几天的日常日程活动安排。
- 合理推演: 根据角色性格、双方关系、近期对话与当前剧情时间，推演接下来几天合理的日程活动安排。
- 事项分类: 结合角色职业、生活习惯及当前剧情节奏进行合理安排，涵盖约会、重要提醒、公会任务或工作事务。每个事项包含标题、月份、日期、时间点或时段、地点及备注；日期请根据当前剧情时间合理往后推演。
- 输出要求: 只输出合法的 JSON 格式，不要输出任何其他多余文本。
- JSON 格式: {"schedules":[{"title":"日程事项名称","month":数字月份,"day":数字日期,"days":1,"time":"如 上午 10:00 / 晚上","location":"地点或空","note":"事项简短说明"}]}`;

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

  function gatherStoryContext() {
    const ctx = getStContext();
    const msgs = getChatMessages();
    const charName = ctx?.name2 || '';
    const userName = ctx?.name1 || '用户';
    const charObj = (ctx?.characterId != null && Array.isArray(ctx?.characters))
      ? ctx.characters[ctx.characterId]
      : null;

    const charDesc = [
      charName ? `角色名：${charName}` : '',
      charObj?.description ? `角色设定：${String(charObj.description).slice(0, 900)}` : '',
      charObj?.scenario ? `场景设定：${String(charObj.scenario).slice(0, 500)}` : '',
    ].filter(Boolean).join('\n');

    // 优先读取柏宝书压缩剧情历史
    let bbsHistory = '';
    const bbs = getBaiBaiBookApi();
    if (bbs && typeof bbs.getHistory === 'function') {
      try {
        const h = bbs.getHistory({ before: msgs.length });
        bbsHistory = String(h?.relativeText || h?.text || '').trim().slice(0, 2200);
      } catch {}
    }

    // 近期楼层正文
    const recentFloors = msgs
      .filter(m => m && !m.is_system && typeof m.mes === 'string' && m.mes.trim())
      .slice(-6)
      .map(m => `${m.is_user ? userName : (m.name || charName || '角色')}：${cleanStorySnippet(m.mes).slice(0, 500)}`)
      .join('\n\n');

    return {
      charDesc,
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
      const customItems = calState.items || [];
      const disableBuiltin = Boolean(desc.disableBuiltinFestivals);
      const existing = [...(disableBuiltin ? [] : BUILTIN_FESTIVALS), ...customItems]
        .slice(0, 30)
        .map(it => `${it.month}月${it.day}日：${it.name}`);

      const storyCtx = gatherStoryContext();
      const userParts = [
        storyCtx.charDesc ? `【角色与背景】\n${storyCtx.charDesc}` : '',
        storyCtx.bbsHistory ? `【柏宝书剧情记忆】\n${storyCtx.bbsHistory}` : '',
        storyCtx.recentFloors ? `【近期剧情】\n${storyCtx.recentFloors}` : '',
        `【当前历法】${desc.title || '公历'}（共 ${maxMonths} 个月）`,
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
      return festivals.map((item, idx) => ({
        id: `ai:festival:${Date.now().toString(36)}:${idx}`,
        name: String(item.name || '未命名节日').trim(),
        type: item.type === 'anniversary' ? 'anniversary' : 'festival',
        month: Math.min(maxMonths, Math.max(1, Number(item.month) || 1)),
        day: Math.min(31, Math.max(1, Number(item.day) || 1)),
        days: Math.max(1, Number(item.days) || 1),
        note: String(item.note || '').trim(),
        selected: true,
      }));
    },
    async deduceSchedules({ days = 3, focus = '全部' } = {}) {
      const calState = store.getCurrentCalendar();
      const desc = calState.descriptor || defaultGregorianCalendar();
      const maxMonths = desc.months?.length || 12;
      const msgs = getChatMessages();
      const timeInfo = readPhoneTime(msgs);
      const now = new Date();
      const currentDateStr = timeInfo?.date || `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;

      const storyCtx = gatherStoryContext();
      const userParts = [
        storyCtx.charDesc ? `【角色与背景】\n${storyCtx.charDesc}` : '',
        storyCtx.bbsHistory ? `【柏宝书剧情记忆】\n${storyCtx.bbsHistory}` : '',
        storyCtx.recentFloors ? `【近期剧情】\n${storyCtx.recentFloors}` : '',
        `【当前剧情时间】${currentDateStr}${timeInfo?.time ? ` ${timeInfo.time}` : ''}`,
        `【推演要求】推演接下来 ${Math.max(1, Math.min(14, Number(days) || 3))} 天的日程，重点偏好：${focus || '全部'}。只返回 JSON。`,
      ].filter(Boolean).join('\n\n');

      const customSys = String(store.getGlobal().aiConfig?.prompts?.schedule || '').trim();
      const reply = await requestCompletion([
        { role: 'system', content: customSys || PROMPT_SCHEDULE_DEDUCE },
        { role: 'user', content: userParts },
      ]);
      const parsed = parseAiJsonObject(reply);
      const schedules = Array.isArray(parsed?.schedules) ? parsed.schedules : [];
      return schedules.map((item, idx) => ({
        id: `ai:schedule:${Date.now().toString(36)}:${idx}`,
        title: String(item.title || '行程安排').trim(),
        type: 'todo',
        month: Math.min(maxMonths, Math.max(1, Number(item.month) || 1)),
        day: Math.min(31, Math.max(1, Number(item.day) || 1)),
        time: String(item.time || '').trim(),
        location: String(item.location || '').trim(),
        note: String(item.note || '').trim(),
        days: Math.max(1, Number(item.days) || 1),
        selected: true,
      }));
    },
  };
}
