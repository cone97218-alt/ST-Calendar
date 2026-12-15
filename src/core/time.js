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

export function latestAiFloor(messages, beforeIndex = messages.length) {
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

export function readPhoneTime(messages, now = new Date()) {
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
