import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const MODULE_ORDER = [
  'src/constants.js',
  'src/host.js',
  'src/core/time.js',
  'src/core/macros.js',
  'src/core/weather.js',
  'src/core/lunar.js',
  'src/core/calendar-engine.js',
  'src/core/world-holidays-data.js',
  'src/core/calendar-presets.js',
  'src/core/calendar.js',
  'src/store.js',
  'src/ai.js',
  'src/inject.js',
  'src/hot-reload.js',
  'src/ui/icons.js',
  'src/ui/styles.js',
  'src/ui/panel.js',
  'src/ui/entry.js',
  'src/index.js',
];

function stripEsmSyntax(code) {
  return code
    // 去除单行或多行顶层 import ... from '...';
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    // 去除顶层 export 修饰符
    .replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, '');
}

const parts = MODULE_ORDER.map((rel) => {
  const full = path.join(rootDir, rel);
  const raw = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
  const content = stripEsmSyntax(raw);
  return `// === ${rel} ===\n${content.trim()}\n`;
});

const rawBody = parts.join('\n');
const buildHash = crypto.createHash('sha1').update(rawBody).digest('hex').slice(0, 8);
const builtAt = new Date().toISOString();

const bundle = `// ST-Calendar Bundle | build ${buildHash} | ${builtAt}
(function () {
  'use strict';
  const BUILD_HASH = '${buildHash}';

${rawBody}
})();
`;

fs.mkdirSync(distDir, { recursive: true });
const bundlePath = path.join(distDir, 'st-calendar.bundle.js');
const versionPath = path.join(distDir, 'version.json');

fs.writeFileSync(bundlePath, bundle, 'utf8');
fs.writeFileSync(
  versionPath,
  JSON.stringify({ buildHash, builtAt, file: 'dist/st-calendar.bundle.js' }, null, 2) + '\n',
  'utf8'
);

// Fail-fast syntax validation
execFileSync(process.execPath, ['--check', bundlePath], { stdio: 'inherit' });

const kb = (Buffer.byteLength(bundle, 'utf8') / 1024).toFixed(1);
console.log(`[build] OK -> dist/st-calendar.bundle.js (${kb} KB, hash ${buildHash})`);
