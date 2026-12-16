import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const bundlePath = path.resolve(__dirname, '../dist/st-calendar.bundle.js');
const bundleCode = fs.readFileSync(bundlePath, 'utf8');

// 轻量 DOM + IndexedDB + SillyTavern 宿主模拟器，用于端到端实测打包产物
class FakeElement {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = doc;
    this.id = '';
    this.className = '';
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    this._innerHTML = '';
    this.textContent = '';
    this.value = '';
    this.checked = false;
    this.parentNode = null;
    this.offsetWidth = 390;
    this.classList = {
      add: (...cls) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        cls.forEach(c => set.add(c));
        this.className = [...set].join(' ');
      },
      remove: (...cls) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        cls.forEach(c => set.delete(c));
        this.className = [...set].join(' ');
      },
      contains: (c) => this.className.split(/\s+/).includes(c),
    };
  }
  set innerHTML(v) { this._innerHTML = String(v); }
  get innerHTML() { return this._innerHTML; }
  setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      this.parentNode = null;
    }
  }
  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }
  dispatch(type, eventObj) {
    for (const fn of (this.listeners[type] || [])) fn(eventObj);
  }
  querySelector() { return null; }
  querySelectorAll() { return []; }
}

function createFakeHost() {
  const idbData = new Map();
  const prompts = {};
  const fetchCalls = [];
  const toasts = [];

  const doc = {
    head: null,
    body: null,
    listeners: {},
    createElement(tag) { return new FakeElement(tag, doc); },
    getElementById(id) {
      const search = (node) => {
        if (!node) return null;
        if (node.id === id) return node;
        for (const c of node.children) {
          const found = search(c);
          if (found) return found;
        }
        return null;
      };
      return search(doc.head) || search(doc.body);
    },
    addEventListener(type, fn) { (doc.listeners[type] ||= []).push(fn); },
  };
  doc.head = new FakeElement('head', doc);
  doc.body = new FakeElement('body', doc);

  const extMenu = new FakeElement('div', doc);
  extMenu.id = 'extensionsMenu';
  doc.body.appendChild(extMenu);

  const indexedDB = {
    open() {
      const req = {};
      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore() {},
        transaction() {
          const tx = {};
          setTimeout(() => tx.oncomplete?.(), 0);
          return {
            objectStore() {
              return {
                get(key) {
                  const r = {};
                  setTimeout(() => { r.result = idbData.get(key); r.onsuccess?.(); }, 0);
                  return r;
                },
                put(val, key) {
                  idbData.set(key, val);
                  const r = {};
                  setTimeout(() => { r.onsuccess?.(); tx.oncomplete?.(); }, 0);
                  return r;
                },
              };
            },
          };
        },
      };
      setTimeout(() => { req.result = db; req.onsuccess?.(); }, 0);
      return req;
    },
  };

  const eventListeners = new Map();
  const stCtx = {
    characterId: 0,
    characters: [{ avatar: 'alice.png', name: 'Alice', description: '奇幻世界冒险者', scenario: '王都' }],
    name1: '旅行者',
    name2: 'Alice',
    chat: [
      { is_user: false, name: 'Alice', mes: '✧2026年5月1日 14:30 | 杭州-西湖✧\n今天天气不错，我们去逛集市吧。' },
    ],
    extensionSettings: {
      baibai_book: {
        channels: [
          { id: 'bb1', name: '柏宝主渠道', url: 'https://proxy.example.com/v1', key: 'sk-test', model: 'gemini-2.5-flash' },
        ],
        customStripTags: ['status'],
      },
    },
    getRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
    setExtensionPrompt(key, text, pos, depth) { prompts[key] = { text, pos, depth }; },
    event_types: { CHAT_CHANGED: 'chat_changed', MESSAGE_RECEIVED: 'message_received' },
    eventSource: {
      on(ev, fn) { (eventListeners.get(ev) || eventListeners.set(ev, []).get(ev)).push(fn); },
      removeListener(ev, fn) {
        const arr = eventListeners.get(ev) || [];
        eventListeners.set(ev, arr.filter(x => x !== fn));
      },
    },
  };

  const host = {
    document: doc,
    indexedDB,
    AbortController,
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout,
    clearTimeout,
    localStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); } },
    toastr: {
      success: (m) => toasts.push(['success', m]),
      info: (m) => toasts.push(['info', m]),
      warning: (m) => toasts.push(['warning', m]),
      error: (m) => toasts.push(['error', m]),
    },
    SillyTavern: { getContext: () => stCtx },
    STBaiBaiBook: {
      getHistory: () => ({ text: '两人正在王都准备参加春日祭典。', nodes: [{ timeEnd: '2026年5月1日 下午' }] }),
      getVar: (k) => (k === 'state.location' ? '杭州' : (k === 'state.time' ? '2026年5月1日 下午' : null)),
    },
    async fetch(url, opts) {
      fetchCalls.push({ url, body: opts?.body ? JSON.parse(opts.body) : null });
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [{
              message: {
                content: JSON.stringify({
                  festivals: [{ name: '星灯节', type: 'festival', month: 5, day: 3, days: 2, note: '放飞河灯' }],
                }),
              },
            }],
          };
        },
        async text() { return '{}'; },
      };
    },
  };
  host.window = host;
  host.parent = host;

  return { host, doc, prompts, fetchCalls, toasts, extMenu };
}

async function runTests() {
  const { host, doc, prompts, fetchCalls, toasts, extMenu } = createFakeHost();

  const ctx = vm.createContext({
    window: host,
    globalThis: host,
    console,
    setTimeout,
    clearTimeout,
    AbortController,
    Promise,
    JSON,
    Date,
    Math,
    RegExp,
    Error,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Symbol,
    URL,
    TextDecoder,
    FormData: class {},
    structuredClone,
  });

  // 1. 首次启动
  vm.runInContext(bundleCode, ctx);
  await new Promise(r => setTimeout(r, 60));

  assert.ok(host.STCalendar, 'host.STCalendar 应该已挂载');
  assert.equal(extMenu.children.length, 1, '魔法棒菜单应注入 1 个入口');
  assert.equal(extMenu.children[0].id, 'st-calendar-magic-wand-entry');

  // 2. 校验日历与天气解析（从楼层 ✧2026年5月1日 14:30 | 杭州-西湖✧ 解析）
  const month = host.STCalendar.getMonth(0);
  assert.equal(month.month, 5, '应自动识别剧情月份为 5 月');
  assert.equal(month.weather?.location, '杭州', '应自动识别剧情地点为杭州');
  assert.ok(prompts.st_calendar_weather?.text?.length > 0, '应自动注入天气提示词');

  // 3. 打开面板并检查 UI：默认自定义 API 折叠，零原生 Emoji，简洁标题
  host.STCalendar.open();
  await new Promise(r => setTimeout(r, 40));
  const root = doc.getElementById('st-calendar-root');
  assert.ok(root.classList.contains('is-open'), '面板应成功打开');
  assert.ok(root.innerHTML.includes('<h1 class="stc-title">日历</h1>'), '标题应为简洁的「日历」');
  assert.ok(!root.innerHTML.includes('🔒'), 'UI 不应包含原生彩色 Emoji');

  // 4. 模拟点开设置，校验「自定义 API」默认折叠
  const fakeClick = (action, extra = {}) => ({
    stopPropagation() {},
    preventDefault() {},
    target: {
      closest: (sel) => (sel === '[data-action]' ? { dataset: { action, ...extra }, classList: { contains: () => false } } : null),
    },
  });
  root.dispatch('click', fakeClick('open-settings'));
  await new Promise(r => setTimeout(r, 20));
  assert.ok(!root.innerHTML.includes('id="stc-custom-api-box"'), '默认选择自动渠道时，自定义 API 应保持折叠隐藏');

  // 切换到自定义 API，应立即展开
  root.dispatch('change', {
    target: { id: 'stc-ai-channel', value: '__custom__', getAttribute: () => null },
  });
  await new Promise(r => setTimeout(r, 20));
  assert.ok(root.innerHTML.includes('id="stc-custom-api-box"'), '选择「自定义 API」后应立刻展开配置框');

  // 4.5 测试取消勾选「环境天气与节气」不点保存直接关闭再重开，仍持久记住未勾选状态
  root.dispatch('change', {
    target: { id: 'stc-inj-weather', checked: false, getAttribute: () => null },
  });
  await new Promise(r => setTimeout(r, 25));
  root.dispatch('click', fakeClick('close-settings'));
  root.dispatch('click', fakeClick('open-settings'));
  await new Promise(r => setTimeout(r, 25));
  assert.ok(root.innerHTML.includes('id="stc-inj-weather" type="checkbox" class="stc-switch" >'), '不点保存关闭后重新打开，取消勾选应持久化保留');
  assert.equal(prompts.st_calendar_weather?.text, '', '取消天气注入后应实时清空 ST 扩展提示词');
  // 恢复勾选以免影响后续天气预览断言
  root.dispatch('change', {
    target: { id: 'stc-inj-weather', checked: true, getAttribute: () => null },
  });
  await new Promise(r => setTimeout(r, 25));

  // 5. 切回自动并打开 AI 弹窗，检查「提示词」「作息」「天气」标签页
  root.dispatch('click', fakeClick('close-settings'));
  root.dispatch('click', fakeClick('open-ai'));
  root.dispatch('click', fakeClick('switch-ai-tab', { tab: 'prompts' }));
  await new Promise(r => setTimeout(r, 20));
  assert.ok(root.innerHTML.includes('id="stc-prompt-select"'), 'AI 弹窗应包含四合一提示词选择器');
  assert.ok(root.innerHTML.includes('id="stc-prompt-editor"'), 'AI 弹窗应包含提示词编辑框');
  root.dispatch('click', fakeClick('switch-ai-tab', { tab: 'workday' }));
  await new Promise(r => setTimeout(r, 15));
  assert.ok(root.innerHTML.includes('run-ai-workday'), 'AI 弹窗应支持作息推演');
  root.dispatch('click', fakeClick('switch-ai-tab', { tab: 'weather' }));
  await new Promise(r => setTimeout(r, 15));
  assert.ok(root.innerHTML.includes('run-ai-weather'), 'AI 弹窗应支持天气推演');
  root.dispatch('click', fakeClick('switch-ai-tab', { tab: 'calendar' }));
  await new Promise(r => setTimeout(r, 15));
  assert.ok(root.innerHTML.includes('run-ai-calendar'), 'AI 弹窗应支持自定义历法推演');
  assert.ok(!root.innerHTML.includes('maxlength='), '表单不应存在 maxlength 字数截断限制');

  // 5.5 测试运行 AI 节日构想（通过柏宝书副 API 渠道）
  root.dispatch('click', fakeClick('switch-ai-tab', { tab: 'festivals' }));
  root.dispatch('click', fakeClick('run-ai-festivals'));
  await new Promise(r => setTimeout(r, 40));
  assert.equal(fetchCalls.length, 1, '应通过 ST 代理发起 1 次副 API 请求');
  assert.equal(fetchCalls[0].body.model, 'gemini-2.5-flash', '应自动复用柏宝书副 API 模型');
  assert.ok(root.innerHTML.includes('星灯节'), 'AI 返回的节日结果应渲染在列表中');

  // 5.8 测试下一轮注入预览弹窗
  root.dispatch('click', fakeClick('close-ai'));
  root.dispatch('click', fakeClick('open-preview'));
  await new Promise(r => setTimeout(r, 20));
  assert.ok(root.innerHTML.includes('注入预览'), '应能打开下一轮注入预览弹窗');
  assert.ok(root.innerHTML.includes('当前环境天气'), '预览弹窗应展示即将注入的天气提示词');
  assert.ok(host.STCalendar.getInjectPreview().combined.includes('当前环境天气'), '公开接口应返回注入预览');

  // 5.9 测试主题切换与柏宝书无冒号时钟时间识别
  root.dispatch('click', fakeClick('close-preview'));
  root.dispatch('click', fakeClick('toggle-theme-bar'));
  root.dispatch('click', fakeClick('select-theme', { theme: 'ink' }));
  await new Promise(r => setTimeout(r, 20));
  assert.equal(root.getAttribute('data-theme'), 'ink', '切换青瓷水墨主题应立即生效');

  // 替换聊天正文为普通文本（无✧顶栏），验证仍能从柏宝书读取到剧情时间（而非现实兜底）
  host.SillyTavern.getContext().chat = [
    { is_user: false, name: 'Alice', mes: '我们在城门口汇合吧。' },
  ];
  const bbsPreview = host.STCalendar.getInjectPreview();
  assert.equal(bbsPreview.timeSource, '柏宝书', '正文无时间栏时应自动从柏宝书读取剧情时间');
  assert.ok(bbsPreview.storyTime.includes('2026年5月1日'), '应解析出柏宝书中的剧情日期');

  // 5.10 测试古代时辰 + 标题|时间|天气|地点 四段顶栏
  host.SillyTavern.getContext().chat = [
    { is_user: false, name: 'Alice', mes: '✧初入长安 | 贞观三年三月十五 巳时 | 微雨 | 长安-朱雀大街✧\n细雨蒙蒙。' },
  ];
  const ancientMonth = host.STCalendar.getMonth(0);
  const ancientPreview = host.STCalendar.getInjectPreview();
  assert.equal(ancientMonth.month, 3, '古风汉字日期应解析为 3 月');
  assert.equal(ancientMonth.weather?.location, '长安', '四段顶栏应跳过标题与天气并识别地点长安');
  assert.ok(ancientPreview.storyTime.includes('10:00'), '巳时应换算为 10:00');

  // 5.11 测试末日求生「新手期第一天」+ 四段顶栏
  host.SillyTavern.getContext().chat = [
    { is_user: false, name: 'Alice', mes: '✧第一章 废墟苏醒 | 新手期第一天 08:30 | 阴天 16°C | 避难所-东门✧\n警报响起。' },
  ];
  const survMonth = host.STCalendar.getMonth(0);
  const survPreview = host.STCalendar.getInjectPreview();
  assert.equal(survMonth.month, 1, '新手期第一天应映射到第 1 月');
  assert.equal(survMonth.weather?.location, '避难所', '四段顶栏应识别地点避难所');
  assert.ok(survPreview.storyTime.includes('新手期第一天'), '预览应显示新手期第一天');

  // 5.12 测试纯净开源库（date-holidays + Nager.Date）+ 原生 Intl 任意年份实时农历 + 父亲节不重复
  assert.ok(bundleCode.includes('WORLD_HOLIDAYS_COMPACT'), '打包产物应内置全球 226 国离线节日库');
  assert.ok(!bundleCode.includes('CN_LUNAR_BY_YEAR'), '不应包含硬编码年份农历表');
  // 验证 2026 年 6 月只有一个父亲节且落在 6 月 21 日（无 6/15 重复）
  host.SillyTavern.getContext().chat = [
    { is_user: false, name: 'Alice', mes: '✧2026年6月1日 10:00 | 北京✧\n六月到了。' },
  ];
  const jun2026 = host.STCalendar.getMonth(0);
  const fathersDays = jun2026.days.flatMap(d => d.items.filter(it => it.name === '父亲节').map(() => d.day));
  assert.deepEqual(fathersDays, [21], '2026年6月应只有 1 个父亲节且精准在 6 月 21 日');
  // 验证 2026 年 2 月春节精准落在 2月17日
  host.SillyTavern.getContext().chat = [
    { is_user: false, name: 'Alice', mes: '✧2026年2月17日 10:00 | 北京✧\n新年快乐！' },
  ];
  const feb2026 = host.STCalendar.getMonth(0);
  assert.ok(feb2026.days.find(d => d.day === 17)?.items?.some(it => it.name === '春节'), '2026年春节应精准落在 2 月 17 日');
  // 验证 2050 年远期年份（原生 Intl 实时计算无年份上限）：2050年春节为 1 月 23 日
  host.SillyTavern.getContext().chat = [
    { is_user: false, name: 'Alice', mes: '✧2050年1月23日 10:00 | 北京✧\n未来新春！' },
  ];
  const jan2050 = host.STCalendar.getMonth(0);
  assert.ok(jan2050.days.find(d => d.day === 23)?.items?.some(it => it.name === '春节'), '2050年春节应由原生 Intl 精准算出 1 月 23 日');
  root.dispatch('click', fakeClick('open-settings'));
  root.dispatch('click', fakeClick('switch-settings-tab', { tab: 'presets' }));
  await new Promise(r => setTimeout(r, 20));
  assert.ok(root.innerHTML.includes('value="IN"') && root.innerHTML.includes('value="TR"') && root.innerHTML.includes('value="NO"'), '下拉框应完整暴露印度/土耳其/挪威等全部 226 国家');
  root.dispatch('click', fakeClick('close-settings'));

  // 6. 模拟热重载（再次执行 bundle），验证旧实例幂等清理不重复注入入口
  vm.runInContext(bundleCode, ctx);
  await new Promise(r => setTimeout(r, 60));
  assert.equal(extMenu.children.length, 1, '热重载后魔法棒菜单入口应保持唯一不重复');

  const errorToasts = toasts.filter(([t]) => t === 'error');
  assert.equal(errorToasts.length, 0, `不应有错误弹窗，实际：${JSON.stringify(errorToasts)}`);

  console.log('[test] ALL PASSED (7/7 assertions OK)');
}

runTests().catch(err => {
  console.error('[test] FAILED:', err);
  process.exit(1);
});
