// IndexedDB 持久化存储：按角色/群聊隔离日历与天气，全局共享自定义预设、副 API 与注入配置

function openCalDB() {
  return new Promise((resolve, reject) => {
    try {
      const idb = host.indexedDB || window.indexedDB;
      if (!idb) return reject(new Error('IndexedDB 不可用'));
      const req = idb.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function idbGet(key) {
  try {
    const db = await openCalDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key, val) {
  try {
    const db = await openCalDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[ST-Calendar] IndexedDB write failed:', err);
  }
}

function defaultGlobalState() {
  return {
    uiTheme: 'smart',
    customPresets: [],
    aiConfig: {
      // ST-API (apiVault) 渠道 ID，留空则默认取第一条可用渠道
      channelKey: '',
      model: '',
      temperature: 0.8,
      maxTokens: 2048,
      stream: false,
      prompts: {
        festival: '',
        schedule: '',
        workday: '',
        weather: '',
        calendar: '',
      },
      context: {
        includeWorldInfo: true,
        includeBaiBaiHistory: true,
        recentFloors: 10,
      },
    },
    injectConfig: {
      injectCalendar: true,
      injectWorkday: true,
      injectWeather: true,
      depth: 1,
      position: 1, // 1 = in_chat (ST extension_prompt_types.IN_CHAT)
    },
  };
}

function defaultCalendarRecord() {
  return {
    descriptor: {
      ...defaultGregorianCalendar(),
      country: 'CN',
    },
    items: [],
    workdayConfig: defaultWorkdayConfig(),
    weatherConfig: {
      ...defaultWeatherConfig(),
      enabled: true,
      injectPrompt: true,
    },
  };
}

function createCalendarStore() {
  let globalState = defaultGlobalState();
  let currentCharKey = getCurrentCharKey();
  let currentCal = defaultCalendarRecord();
  const listeners = new Set();

  function emit() {
    listeners.forEach(fn => {
      try { fn(); } catch {}
    });
  }

const LS_GLOBAL_FALLBACK_KEY = 'st_calendar_global_fallback_v1';

  async function loadGlobal() {
    let saved = await idbGet(STORE_KEY_GLOBAL);
    if (!saved) {
      try {
        const raw = host.localStorage?.getItem(LS_GLOBAL_FALLBACK_KEY);
        if (raw) saved = JSON.parse(raw);
      } catch {}
    }
    if (saved && typeof saved === 'object') {
      const def = defaultGlobalState();
      globalState = {
        uiTheme: String(saved.uiTheme || 'smart'),
        customPresets: Array.isArray(saved.customPresets) ? saved.customPresets : [],
        aiConfig: {
          ...def.aiConfig,
          ...(saved.aiConfig || {}),
          prompts: {
            ...def.aiConfig.prompts,
            ...(saved.aiConfig?.prompts || {}),
          },
          context: {
            ...def.aiConfig.context,
            ...(saved.aiConfig?.context || {}),
          },
        },
        injectConfig: {
          ...def.injectConfig,
          ...(saved.injectConfig || {}),
        },
      };
    }
  }

  async function loadForCurrentChar(force = false) {
    const nextKey = getCurrentCharKey();
    if (!force && nextKey === currentCharKey && currentCal) {
      return currentCal;
    }
    currentCharKey = nextKey;
    const saved = await idbGet(`${STORE_KEY_CHAR_PREFIX}${currentCharKey}`);
    const def = defaultCalendarRecord();
    if (saved && typeof saved === 'object') {
      currentCal = {
        descriptor: { ...def.descriptor, ...(saved.descriptor || {}) },
        items: Array.isArray(saved.items) ? saved.items : [],
        workdayConfig: { ...def.workdayConfig, ...(saved.workdayConfig || {}) },
        weatherConfig: { ...def.weatherConfig, ...(saved.weatherConfig || {}) },
      };
    } else {
      currentCal = def;
    }
    emit();
    return currentCal;
  }

  async function saveGlobal() {
    const snapshot = deepClone(globalState);
    try {
      host.localStorage?.setItem(LS_GLOBAL_FALLBACK_KEY, JSON.stringify(snapshot));
    } catch {}
    await idbSet(STORE_KEY_GLOBAL, snapshot);
    emit();
  }

  async function saveCurrentChar() {
    await idbSet(`${STORE_KEY_CHAR_PREFIX}${currentCharKey}`, deepClone(currentCal));
    emit();
  }

  return {
    async init() {
      await loadGlobal();
      await loadForCurrentChar(true);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getGlobal() {
      return globalState;
    },
    getCurrentCalendar() {
      return currentCal;
    },
    getCurrentCharKey() {
      return currentCharKey;
    },
    async syncCharacter() {
      const key = getCurrentCharKey();
      if (key !== currentCharKey) {
        await loadForCurrentChar(true);
      }
    },
    async setUiTheme(theme) {
      globalState.uiTheme = String(theme || 'smart');
      await saveGlobal();
    },
    async updateAiConfig(patch, opts = {}) {
      globalState.aiConfig = {
        ...globalState.aiConfig,
        ...patch,
        prompts: {
          ...globalState.aiConfig.prompts,
          ...(patch.prompts || {}),
        },
        context: {
          ...globalState.aiConfig.context,
          ...(patch.context || {}),
        },
      };
      await saveGlobal();
      if (!opts.fromStApi && ('channelKey' in patch || 'model' in patch)) {
        try {
          const ctx = getStContext();
          const vault = ctx?.extensionSettings?.apiVault;
          if (vault && typeof vault === 'object') {
            if (!vault.extensionRoutes || typeof vault.extensionRoutes !== 'object') vault.extensionRoutes = {};
            const pid = String(globalState.aiConfig.channelKey || '').trim();
            const mod = String(globalState.aiConfig.model || '').trim();
            const prev = vault.extensionRoutes.calendar;
            if (prev?.profileId !== pid || prev?.model !== mod) {
              vault.extensionRoutes.calendar = { profileId: pid, model: mod };
              ctx?.saveSettingsDebounced?.();
              host.dispatchEvent(new CustomEvent('stapi:route-updated-from-ext', {
                detail: { extId: 'calendar', profileId: pid, model: mod },
              }));
            }
          }
        } catch {}
      }
    },
    async updateInjectConfig(patch) {
      globalState.injectConfig = {
        ...globalState.injectConfig,
        ...patch,
      };
      await saveGlobal();
    },
    async saveEvent(event) {
      const id = event.id || `cal:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 7)}`;
      const normalized = {
        id,
        name: String(event.name || '未命名事件').trim(),
        type: ['festival', 'anniversary', 'todo'].includes(event.type) ? event.type : 'anniversary',
        month: Math.max(1, Number(event.month) || 1),
        day: Math.max(1, Number(event.day) || 1),
        days: Math.max(1, Math.min(3650, Number(event.days) || 1)),
        note: String(event.note || '').trim(),
        done: Boolean(event.done),
      };
      const idx = currentCal.items.findIndex(it => it.id === id);
      if (idx >= 0) currentCal.items[idx] = normalized;
      else currentCal.items.push(normalized);
      await saveCurrentChar();
      return normalized;
    },
    async deleteEvent(id) {
      currentCal.items = currentCal.items.filter(it => it.id !== id);
      await saveCurrentChar();
    },
    async toggleTodoDone(id) {
      const item = currentCal.items.find(it => it.id === id);
      if (!item) return;
      item.done = !item.done;
      await saveCurrentChar();
    },
    async updateWorkdayConfig(cfg) {
      currentCal.workdayConfig = { ...defaultWorkdayConfig(), ...cfg };
      await saveCurrentChar();
    },
    async updateWeatherConfig(cfg) {
      currentCal.weatherConfig = { ...defaultWeatherConfig(), ...currentCal.weatherConfig, ...cfg };
      await saveCurrentChar();
    },
    async lockWeather(dateKey, lockObj) {
      const overrides = { ...(currentCal.weatherConfig.weatherOverrides || {}) };
      overrides[dateKey] = lockObj;
      currentCal.weatherConfig = { ...currentCal.weatherConfig, weatherOverrides: overrides };
      await saveCurrentChar();
    },
    async lockWeatherBatch(entries) {
      const overrides = { ...(currentCal.weatherConfig.weatherOverrides || {}) };
      for (const [dateKey, lockObj] of entries) {
        overrides[dateKey] = lockObj;
      }
      currentCal.weatherConfig = { ...currentCal.weatherConfig, weatherOverrides: overrides };
      await saveCurrentChar();
    },
    async unlockWeather(dateKey) {
      const overrides = { ...(currentCal.weatherConfig.weatherOverrides || {}) };
      delete overrides[dateKey];
      currentCal.weatherConfig = { ...currentCal.weatherConfig, weatherOverrides: overrides };
      await saveCurrentChar();
    },
    async rerollWeather() {
      currentCal.weatherConfig = {
        ...currentCal.weatherConfig,
        seedSalt: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      };
      await saveCurrentChar();
    },
    async applyCountryPreset(countryCode, mode = 'merge') {
      const customFound = globalState.customPresets.find(p => p.id === countryCode);
      if (customFound) {
        currentCal.descriptor = deepClone(customFound.descriptor);
        if (mode === 'replace') {
          currentCal.items = deepClone(customFound.items || []);
        } else {
          const existingNames = new Set(currentCal.items.map(i => `${i.name}|${i.month}|${i.day}`));
          for (const it of (customFound.items || [])) {
            const k = `${it.name}|${it.month}|${it.day}`;
            if (!existingNames.has(k)) currentCal.items.push(deepClone(it));
          }
        }
        await saveCurrentChar();
        return { name: customFound.name, count: (customFound.items || []).length };
      }

      const info = findCountryInfo(countryCode);
      const holidays = await fetchNagerHolidays(countryCode);
      currentCal.descriptor = {
        ...defaultGregorianCalendar(),
        country: info.code,
        title: `${info.name}公历`,
        era: info.era || '',
        weekdays: info.weekdays || ['一', '二', '三', '四', '五', '六', '日'],
        disableBuiltinFestivals: info.code !== 'CN',
      };
      if (mode === 'replace') {
        currentCal.items = holidays;
      } else {
        const existingKeys = new Set(currentCal.items.map(i => `${i.name}|${i.month}|${i.day}`));
        for (const h of holidays) {
          const k = `${h.name}|${h.month}|${h.day}`;
          if (!existingKeys.has(k)) currentCal.items.push(h);
        }
      }
      await saveCurrentChar();
      return { name: info.name, count: holidays.length };
    },
    async applyCustomCalendar(descriptor, presetName = '') {
      currentCal.descriptor = {
        ...descriptor,
        kind: 'custom',
        id: descriptor.id || `custom:${Date.now().toString(36)}`,
        disableBuiltinFestivals: true,
      };
      currentCal.descriptor.country = currentCal.descriptor.id;
      if (presetName) {
        await this.saveCurrentAsPreset(presetName);
      } else {
        await saveCurrentChar();
      }
    },
    async appendCustomCalendarMonths(newMonths = []) {
      const valid = (Array.isArray(newMonths) ? newMonths : [])
        .map((m, i) => ({
          name: String(m?.name || `新阶段${i + 1}`).trim(),
          days: Math.min(366, Math.max(1, Number(m?.days) || 30)),
        }))
        .filter(m => m.name);
      if (!valid.length) return 0;
      const curDesc = currentCal.descriptor || defaultGregorianCalendar();
      const existingMonths = Array.isArray(curDesc.months) ? deepClone(curDesc.months) : [];
      currentCal.descriptor = {
        ...curDesc,
        kind: 'custom',
        id: curDesc.kind === 'custom' && curDesc.id ? curDesc.id : `custom:${Date.now().toString(36)}`,
        disableBuiltinFestivals: true,
        months: [...existingMonths, ...valid],
      };
      currentCal.descriptor.country = currentCal.descriptor.id;
      await saveCurrentChar();
      return valid.length;
    },
    async saveCurrentAsPreset(name) {
      const cleanName = String(name || '').trim();
      if (!cleanName) throw new Error('请先输入预设名称');
      const id = `custom_preset:${Date.now().toString(36)}`;
      const preset = {
        id,
        name: cleanName,
        descriptor: { ...deepClone(currentCal.descriptor), country: id },
        items: deepClone(currentCal.items),
      };
      globalState.customPresets = [preset, ...globalState.customPresets.filter(p => p.name !== cleanName)];
      currentCal.descriptor.country = id;
      await saveGlobal();
      await saveCurrentChar();
      return preset;
    },
    async deleteCustomPreset(presetId) {
      globalState.customPresets = globalState.customPresets.filter(p => p.id !== presetId);
      if (currentCal.descriptor?.country === presetId) {
        currentCal.descriptor.country = 'CN';
      }
      await saveGlobal();
      await saveCurrentChar();
    },
  };
}
