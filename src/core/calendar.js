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
