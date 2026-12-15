import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, '../src/core/world-holidays-data.js');

async function fetchJson(url, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i === retries) return null;
      await new Promise(r => setTimeout(r, 400));
    }
  }
  return null;
}

async function main() {
  const countries = await fetchJson('https://date.nager.at/api/v3/AvailableCountries');
  if (!Array.isArray(countries) || !countries.length) {
    throw new Error('Failed to fetch AvailableCountries from Nager.Date');
  }
  console.log(`Found ${countries.length} countries on Nager.Date`);

  const year = 2026;
  const db = {};
  let totalHolidays = 0;
  let okCountries = 0;

  // 8 并发批量拉取
  const queue = countries.slice();
  const workers = Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const c = queue.shift();
      const code = String(c.countryCode || '').toUpperCase();
      if (!code) continue;
      const list = await fetchJson(`https://date.nager.at/api/v3/PublicHolidays/${year}/${code}`);
      if (!Array.isArray(list) || !list.length) continue;

      const seen = new Set();
      const compact = [];
      for (const item of list) {
        const parts = String(item.date || '').split('-');
        const m = Number(parts[1]);
        const d = Number(parts[2]);
        const localName = String(item.localName || item.name || '').trim();
        const enName = String(item.name || '').trim();
        if (!m || !d || !localName) continue;
        const key = `${m}-${d}|${localName}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const note = enName && enName !== localName ? enName : '';
        // 紧凑元组格式：[month, day, name, note?]
        compact.push(note ? [m, d, localName, note] : [m, d, localName]);
      }
      if (compact.length) {
        db[code] = compact;
        totalHolidays += compact.length;
        okCountries += 1;
      }
    }
  });

  await Promise.all(workers);

  const sortedDb = {};
  for (const k of Object.keys(db).sort()) {
    sortedDb[k] = db[k];
  }

  const content = `// 全球 ${okCountries} 个国家/地区离线节假日数据包（共 ${totalHolidays} 条，数据源：Nager.Date 开源公共假日库 ${year}）
// 紧凑元组格式：[month, day, name, note?]
const WORLD_HOLIDAYS_COMPACT = ${JSON.stringify(sortedDb)};
`;

  fs.writeFileSync(outPath, content, 'utf8');
  const kb = (Buffer.byteLength(content, 'utf8') / 1024).toFixed(1);
  console.log(`[fetch-holidays] OK -> ${okCountries} countries, ${totalHolidays} holidays (${kb} KB)`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
