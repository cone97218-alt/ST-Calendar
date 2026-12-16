// 零硬编码动态农历 & 浮动公历节日计算器（基于浏览器原生 Intl Chinese Calendar，支持 1900~2100+ 任意年份）

const dynamicLunarCache = new Map();

function getNthWeekdayOfMonth(year, month, weekday, nth) {
  // weekday: 0=周日, 1=周一 ... 6=周六; nth: 1-based
  const first = new Date(Date.UTC(year, month - 1, 1));
  const firstWd = first.getUTCDay();
  const offset = (weekday - firstWd + 7) % 7;
  return 1 + offset + (nth - 1) * 7;
}

function getChineseLunarMd(year, month, day, fmt) {
  try {
    const parts = fmt.formatToParts(new Date(Date.UTC(year, month - 1, day, 12, 0, 0)));
    const mPart = parts.find(p => p.type === 'month')?.value || '';
    const dPart = parts.find(p => p.type === 'day')?.value || '';
    // 跳过闰月（如 "6bis" / "闰六月"），传统节日按正月初算
    if (/bis|闰/i.test(mPart)) return null;
    const lm = parseInt(mPart, 10);
    const ld = parseInt(dPart, 10);
    if (!Number.isInteger(lm) || !Number.isInteger(ld)) return null;
    return { lm, ld };
  } catch {
    return null;
  }
}

function computeDynamicCnFestivals(year) {
  const y = Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : new Date().getFullYear();
  if (dynamicLunarCache.has(y)) return dynamicLunarCache.get(y);

  const items = [];
  // 1. 浮动公历节日（按年份精确计算，绝不写死日期）
  items.push({ id: `builtin:dyn:${y}:mothers`, name: '母亲节', type: 'festival', month: 5, day: getNthWeekdayOfMonth(y, 5, 0, 2), days: 1, note: '五月第二个周日' });
  items.push({ id: `builtin:dyn:${y}:fathers`, name: '父亲节', type: 'festival', month: 6, day: getNthWeekdayOfMonth(y, 6, 0, 3), days: 1, note: '六月第三个周日' });
  items.push({ id: `builtin:dyn:${y}:thanksgiving`, name: '感恩节', type: 'festival', month: 11, day: getNthWeekdayOfMonth(y, 11, 4, 4), days: 1, note: '十一月第四个周四' });

  // 2. 精确节气节日（清明、冬至）
  if (typeof getSolarTerm === 'function') {
    for (let d = 3; d <= 6; d++) {
      if (getSolarTerm(y, 4, d)?.term === '清明') {
        items.push({ id: `builtin:dyn:${y}:qingming`, name: '清明节', type: 'festival', month: 4, day: d, days: 1, note: '春祭踏青、柳色新青' });
        break;
      }
    }
    for (let d = 20; d <= 23; d++) {
      if (getSolarTerm(y, 12, d)?.term === '冬至') {
        items.push({ id: `builtin:dyn:${y}:dongzhi`, name: '冬至', type: 'festival', month: 12, day: d, days: 1, note: '冬至大如年，数九寒天起' });
        break;
      }
    }
  }

  // 3. 浏览器原生 Intl 实时计算任意年份中国农历传统节日
  let fmt = null;
  try {
    fmt = new Intl.DateTimeFormat('en-US-u-ca-chinese', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
  } catch {
    fmt = null;
  }

  if (fmt) {
    const LUNAR_MAP = {
      '1-1': { name: '春节', days: 3, note: '农历正月初一，新春团圆' },
      '1-15': { name: '元宵节', days: 1, note: '上元赏花灯、猜灯谜、食汤圆' },
      '2-2': { name: '龙抬头', days: 1, note: '二月二春耕启幕' },
      '2-15': { name: '花朝节', days: 1, note: '百花生日、踏青赏红' },
      '3-3': { name: '上巳节', days: 1, note: '三月三踏青祓禊' },
      '5-5': { name: '端午节', days: 1, note: '五月初五赛龙舟、食粽子、悬艾草' },
      '7-7': { name: '七夕节', days: 1, note: '七月初七乞巧望星' },
      '7-15': { name: '中元节', days: 1, note: '七月十五河灯寄思' },
      '8-15': { name: '中秋节', days: 1, note: '八月十五团圆赏月、食月饼' },
      '9-9': { name: '重阳节', days: 1, note: '九月初九登高赏菊' },
      '10-1': { name: '寒衣节', days: 1, note: '十月初一送寒衣' },
      '10-15': { name: '下元节', days: 1, note: '十月十五水官解厄' },
      '12-8': { name: '腊八节', days: 1, note: '腊月初八腊八粥暖冬' },
      '12-23': { name: '小年', days: 1, note: '腊月廿三祭灶扫尘' },
    };

    const start = new Date(Date.UTC(y, 0, 1));
    const end = new Date(Date.UTC(y, 11, 31));
    for (let cur = new Date(start); cur <= end; cur.setUTCDate(cur.getUTCDate() + 1)) {
      const m = cur.getUTCMonth() + 1;
      const d = cur.getUTCDate();
      const l = getChineseLunarMd(y, m, d, fmt);
      if (l) {
        const hit = LUNAR_MAP[`${l.lm}-${l.ld}`];
        if (hit) {
          items.push({
            id: `builtin:lunar:${y}:${l.lm}-${l.ld}`,
            name: hit.name,
            type: 'festival',
            month: m,
            day: d,
            days: hit.days,
            note: hit.note,
          });
        }
        // 正月初一的前一天即除夕
        if (l.lm === 1 && l.ld === 1) {
          const eve = new Date(cur.getTime() - 86400000);
          if (eve.getUTCFullYear() === y) {
            items.push({
              id: `builtin:lunar:${y}:eve`,
              name: '除夕',
              type: 'festival',
              month: eve.getUTCMonth() + 1,
              day: eve.getUTCDate(),
              days: 1,
              note: '年夜饭与守岁',
            });
          }
        }
      }
    }
  }

  dynamicLunarCache.set(y, items);
  return items;
}
