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
