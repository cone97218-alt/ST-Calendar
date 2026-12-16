// 全球 207 个国家/地区纯净单一数据源预设（唯一来源：commenthol/date-holidays，无混拼、无硬编码）

export const POPULAR_COUNTRIES = [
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
  { code: 'IN', name: '印度', en: 'India', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'MY', name: '马来西亚', en: 'Malaysia', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'AE', name: '阿联酋', en: 'United Arab Emirates', era: '', weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
  { code: 'SA', name: '沙特阿拉伯', en: 'Saudi Arabia', era: '', weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  { code: 'IL', name: '以色列', en: 'Israel', era: '', weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
];

export const ALL_NAGER_COUNTRIES = (() => {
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

export function findCountryInfo(countryCode) {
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

function getPureDateHolidays(countryCode) {
  const code = String(countryCode || 'CN').toUpperCase();
  const raw = (typeof WORLD_HOLIDAYS_COMPACT !== 'undefined' && WORLD_HOLIDAYS_COMPACT?.[code]) || [];
  return raw.map((tuple, idx) => ({
    id: `dh:${code.toLowerCase()}-${tuple[0]}-${tuple[1]}-${idx}`,
    name: String(tuple[2] || '').trim(),
    type: 'festival',
    month: Number(tuple[0]) || 1,
    day: Number(tuple[1]) || 1,
    days: 1,
    note: tuple[3] ? String(tuple[3]).trim() : '',
  })).filter(it => it.name);
}

export function getCountryPreset(countryCode) {
  const info = findCountryInfo(countryCode);
  return {
    ...info,
    items: getPureDateHolidays(info.code),
  };
}

export async function fetchNagerHolidays(countryCode) {
  return getPureDateHolidays(countryCode);
}
