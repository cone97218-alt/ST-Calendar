// 独立日历面板 UI 与事件交互

function createCalendarPanel({ store, calendarReader, aiService, injector }) {
  injectCalendarStyles();

  let root = doc.getElementById(ROOT_ID);
  if (!root) {
    root = doc.createElement('div');
    root.id = ROOT_ID;
    doc.body.appendChild(root);
  }

  // 防冒泡退出 ST 扩展抽屉
  ['pointerdown', 'mousedown', 'touchstart', 'click'].forEach(ev => {
    root.addEventListener(ev, e => e.stopPropagation(), { signal: rootAbort.signal });
  });

  const ui = {
    open: false,
    monthOffset: 0,
    selectedDay: null,
    formOpen: false,
    draft: null,
    settingsOpen: false,
    settingsTab: 'api', // 'api' | 'weather' | 'workday' | 'presets' | 'custom'
    aiOpen: false,
    aiTab: 'festivals',
    aiSetting: '',
    aiCount: 3,
    aiDays: 3,
    aiFocus: '全部',
    aiFestivals: [],
    aiSchedules: [],
    aiBusy: false,
    weatherModalOpen: false,
    fetchedModels: [],
    fetchingModels: false,
    testingApi: false,
    confirmModal: null, // { title, message, onConfirm }
  };

  function getActiveMonth() {
    return calendarReader.month(ui.monthOffset);
  }

  function renderSettingsModal(calState, calendar, weatherInfo) {
    if (!ui.settingsOpen) return '';
    const tab = ui.settingsTab || 'api';
    const globalState = store.getGlobal();
    const aiCfg = globalState.aiConfig || {};
    const customApi = aiCfg.customApi || {};
    const injectCfg = globalState.injectConfig || {};
    const channels = aiService.discoverChannels();
    const activeChannel = aiService.resolveChannel();

    const calDesc = calState.descriptor || {};
    const currentCountry = String(calDesc.country || 'CN');
    const customPresets = globalState.customPresets || [];
    const isCustomSelected = currentCountry.startsWith('custom_preset:') || currentCountry.startsWith('custom:');

    const workdayConfig = calState.workdayConfig || defaultWorkdayConfig();
    const configuredWorkdays = new Set(Array.isArray(workdayConfig.workdays) ? workdayConfig.workdays : [1, 2, 3, 4, 5]);
    const cycle = Number(calDesc.weekdayCycle || 7);
    const weekdayLabels = cycle === 7
      ? [{ id: 1, name: '周一' }, { id: 2, name: '周二' }, { id: 3, name: '周三' }, { id: 4, name: '周四' }, { id: 5, name: '周五' }, { id: 6, name: '周六' }, { id: 0, name: '周日' }]
      : Array.from({ length: cycle }, (_, i) => ({ id: i + 1, name: calDesc.weekdays?.[i] ? `第${calDesc.weekdays[i]}日` : `第${i + 1}天` }));
    const timeSlots = Array.isArray(workdayConfig.timeSlots) ? workdayConfig.timeSlots : [];

    const weatherConfig = calState.weatherConfig || defaultWeatherConfig();
    const ancientLocationMap = Array.isArray(weatherConfig.ancientLocationMap) ? weatherConfig.ancientLocationMap : [];

    const selectedObj = calendar?.days?.find(d => d.day === ui.selectedDay);
    const tDay = selectedObj?.day || ui.selectedDay || calendar?.today?.day || 1;
    const tMonth = calendar?.month || 1;
    const tYear = calendar?.year || new Date().getFullYear();
    const tKey = `${tYear}-${String(tMonth).padStart(2, '0')}-${String(tDay).padStart(2, '0')}`;
    const curLock = weatherConfig.weatherOverrides?.[tKey] || weatherConfig.weatherOverrides?.[`${tMonth}-${tDay}`];

    let bodyHtml = '';

    if (tab === 'api') {
      const showCustomFields = aiCfg.channelKey === '__custom__' || (aiCfg.channelKey === '__auto__' && channels.length === 0);
      bodyHtml = `
        <div class="stc-hint" style="margin-bottom:8px;">
          当前生效渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong>
          ${getBaiBaiBookApi() ? ' · 已检测到柏宝书（自动联动时间、地点与剧情记忆）' : ''}
        </div>

        <label class="stc-label" for="stc-ai-channel">AI 构想 / 推演接口渠道</label>
        <select id="stc-ai-channel" class="stc-select">
          <option value="__auto__" ${aiCfg.channelKey === '__auto__' ? 'selected' : ''}>自动选择（优先柏宝书/柏宝绘，其次独立副 API）</option>
          ${channels.length ? `
            <optgroup label="已自动发现的柏宝书 / 柏宝绘渠道">
              ${channels.map(ch => `
                <option value="${escapeHtml(ch.key)}" ${aiCfg.channelKey === ch.key ? 'selected' : ''}>[${escapeHtml(ch.sourceLabel)}] ${escapeHtml(ch.name)} (${escapeHtml(ch.model)})</option>
              `).join('')}
            </optgroup>
          ` : ''}
          <option value="__custom__" ${aiCfg.channelKey === '__custom__' ? 'selected' : ''}>独立副 API（手动填写下方参数）</option>
          <option value="__main__" ${aiCfg.channelKey === '__main__' ? 'selected' : ''}>跟随酒馆主接口（generateRaw）</option>
        </select>

        <div id="stc-custom-api-box" style="margin-top:10px; ${showCustomFields ? '' : 'opacity:0.75;'}">
          <label class="stc-label" for="stc-api-url">独立副 API 地址（OpenAI 兼容，如 https://api.xxx.com/v1）</label>
          <input id="stc-api-url" class="stc-input" type="text" placeholder="https://api.openai.com/v1" value="${escapeHtml(customApi.url || '')}">

          <label class="stc-label" for="stc-api-key">API Key</label>
          <input id="stc-api-key" class="stc-input" type="password" placeholder="sk-..." value="${escapeHtml(customApi.key || '')}">

          <label class="stc-label" for="stc-api-model">模型名称</label>
          <div style="display:flex; gap:6px;">
            <input id="stc-api-model" class="stc-input" type="text" placeholder="例如 gemini-2.5-flash / gpt-4o-mini" value="${escapeHtml(customApi.model || '')}" list="stc-model-datalist" style="flex:1;">
            <datalist id="stc-model-datalist">
              ${ui.fetchedModels.map(m => `<option value="${escapeHtml(m)}"></option>`).join('')}
            </datalist>
            <button type="button" class="stc-btn stc-btn-sm" data-action="fetch-models" ${ui.fetchingModels ? 'disabled' : ''}>${ui.fetchingModels ? '拉取中...' : '拉取模型'}</button>
          </div>

          <div class="stc-row" style="margin-top:6px;">
            <div>
              <label class="stc-label" for="stc-api-temp">温度</label>
              <input id="stc-api-temp" class="stc-input" type="number" step="0.1" min="0" max="2" inputmode="decimal" value="${customApi.temperature ?? 0.8}">
            </div>
            <div>
              <label class="stc-label" for="stc-api-tokens">最大回复 Token</label>
              <input id="stc-api-tokens" class="stc-input" type="number" min="256" max="16384" inputmode="numeric" value="${customApi.maxTokens ?? 2048}">
            </div>
          </div>
        </div>

        <div class="stc-row-flex" style="margin-top:10px;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="test-api" ${ui.testingApi ? 'disabled' : ''}>${ui.testingApi ? '测试中...' : '测试当前渠道连通性'}</button>
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-api-inject">保存接口与注入配置</button>
        </div>

        <hr class="stc-divider">
        <div style="font-size:13px; font-weight:600; margin-bottom:8px;">主对话上下文自动注入</div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <div>
            <div style="font-size:12.5px;">注入日历线索（节日 / 纪念日 / 多日行程）</div>
            <div class="stc-hint">自动将近期日历事件注入主对话上下文</div>
          </div>
          <input id="stc-inj-cal" type="checkbox" class="stc-switch" ${injectCfg.injectCalendar ? 'checked' : ''}>
        </div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <div>
            <div style="font-size:12.5px;">注入作息与节假日感知</div>
            <div class="stc-hint">结合剧情时间与工作日/休息日配置注入状态</div>
          </div>
          <input id="stc-inj-workday" type="checkbox" class="stc-switch" ${injectCfg.injectWorkday ? 'checked' : ''}>
        </div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <div>
            <div style="font-size:12.5px;">注入当前环境天气与节气</div>
            <div class="stc-hint">结合地点、季节或剧情锁定天气注入环境描述</div>
          </div>
          <input id="stc-inj-weather" type="checkbox" class="stc-switch" ${injectCfg.injectWeather ? 'checked' : ''}>
        </div>

        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-inj-depth">注入深度（Depth）</label>
            <input id="stc-inj-depth" class="stc-input" type="number" min="0" max="20" inputmode="numeric" value="${injectCfg.depth ?? 1}">
          </div>
          <div>
            <label class="stc-label" for="stc-inj-pos">注入位置</label>
            <select id="stc-inj-pos" class="stc-select">
              <option value="1" ${Number(injectCfg.position ?? 1) === 1 ? 'selected' : ''}>聊天记录内（In-Chat @ Depth）</option>
              <option value="0" ${Number(injectCfg.position) === 0 ? 'selected' : ''}>主提示词后（After Main）</option>
            </select>
          </div>
        </div>
      `;
    } else if (tab === 'weather') {
      bodyHtml = `
        <div class="stc-row-flex" style="padding-bottom:8px; border-bottom:1px dashed var(--stc-border);">
          <div>
            <div style="font-size:13px; font-weight:600;">启用环境天气</div>
            <div class="stc-hint">支持现实气象与古代/架空四季模拟</div>
          </div>
          <input id="stc-we-enabled" type="checkbox" class="stc-switch" ${weatherConfig.enabled ? 'checked' : ''}>
        </div>

        <div class="stc-card" style="margin-top:10px; padding:8px 10px;">
          <div class="stc-row-flex">
            <span class="stc-hint">当前识别地点：<strong style="color:var(--stc-text);">${escapeHtml(weatherInfo?.location || weatherConfig.defaultCity || '未识别')}</strong></span>
            <span class="stc-tag">${escapeHtml(weatherInfo?.locationSourceLabel ? `来源：${weatherInfo.locationSourceLabel}` : (weatherConfig.defaultCity ? '来源：默认城市' : '未定位'))}</span>
          </div>
        </div>

        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-we-era">时代与文风</label>
            <select id="stc-we-era" class="stc-select">
              <option value="auto" ${weatherConfig.worldEra === 'auto' ? 'selected' : ''}>自动（随历法纪元）</option>
              <option value="modern" ${weatherConfig.worldEra === 'modern' ? 'selected' : ''}>现代模式（具体气温）</option>
              <option value="ancient" ${weatherConfig.worldEra === 'ancient' ? 'selected' : ''}>古代模式（节气物候古辞）</option>
            </select>
          </div>
          <div>
            <label class="stc-label" for="stc-we-city">默认城市</label>
            <input id="stc-we-city" class="stc-input" type="text" placeholder="未解析到地点时使用" value="${escapeHtml(weatherConfig.defaultCity || '北京')}">
          </div>
        </div>

        <div class="stc-row" style="margin-top:6px;">
          <div>
            <label class="stc-label" for="stc-we-continuity">天气连续性 (%)</label>
            <input id="stc-we-continuity" class="stc-input" type="number" min="0" max="100" inputmode="numeric" value="${weatherConfig.continuity ?? 80}">
          </div>
          <div style="display:flex; align-items:flex-end; padding-bottom:6px;">
            <label class="stc-row-flex" style="width:100%; cursor:pointer;">
              <span style="font-size:12.5px;">二十四节气感知</span>
              <input id="stc-we-solar" type="checkbox" class="stc-switch" ${weatherConfig.solarTermsEnabled !== false ? 'checked' : ''}>
            </label>
          </div>
        </div>

        <hr class="stc-divider">
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <div>
            <div style="font-size:12.5px; font-weight:600;">剧情锁天气（${tMonth}月${tDay}日）</div>
            <div class="stc-hint">针对当前选中日期强制固定天气与气温</div>
          </div>
          ${curLock ? `<button type="button" class="stc-btn stc-btn-sm stc-btn-danger" data-action="unlock-weather" data-date="${escapeHtml(tKey)}">解除锁定</button>` : ''}
        </div>
        ${curLock ? `
          <div class="stc-card" style="padding:7px 10px; display:flex; align-items:center; gap:6px; font-size:12.5px;">
            ${uiIcon('lock')}
            <span>已锁定：${escapeHtml(curLock.cn)} ${curLock.temp}°C</span>
          </div>
        ` : `
          <div style="display:flex; gap:6px; align-items:center;">
            <select id="stc-we-lock-type" class="stc-select" style="flex:1;">
              <option value="sunny">晴朗</option>
              <option value="partly_cloudy">晴间多云</option>
              <option value="cloudy">多云</option>
              <option value="overcast">阴天</option>
              <option value="light_rain">小雨</option>
              <option value="moderate_rain">中雨</option>
              <option value="heavy_rain">大雨（极端）</option>
              <option value="thunderstorm">雷阵雨</option>
              <option value="light_snow">小雪</option>
              <option value="heavy_snow">大暴雪（极端）</option>
              <option value="sunny_hot">酷热烈日</option>
              <option value="foggy">晨雾弥漫</option>
            </select>
            <input id="stc-we-lock-temp" class="stc-input" type="number" inputmode="numeric" value="20" style="width:68px;">
            <button type="button" class="stc-btn stc-btn-sm" data-action="lock-weather" data-date="${escapeHtml(tKey)}">锁定此日</button>
          </div>
        `}

        <hr class="stc-divider">
        <label class="stc-label">自定义古地名映射（古地名 → 现代城市）</label>
        <div style="display:flex; gap:6px;">
          <input id="stc-we-map-from" class="stc-input" type="text" placeholder="如：江东">
          <input id="stc-we-map-to" class="stc-input" type="text" placeholder="如：南京">
          <button type="button" class="stc-btn stc-btn-sm" data-action="add-weather-map">添加</button>
        </div>
        <div style="margin-top:8px; display:flex; flex-direction:column; gap:5px;">
          ${ancientLocationMap.map((item, idx) => `
            <div class="stc-row-flex" style="padding:5px 8px; border-radius:7px; background:var(--stc-surface); font-size:12px;">
              <span><strong>${escapeHtml(item.from)}</strong> → ${escapeHtml(item.to)}</span>
              <button type="button" class="stc-icon-btn" style="width:24px; height:24px; color:var(--stc-danger);" data-action="remove-weather-map" data-index="${idx}">${uiIcon('close')}</button>
            </div>
          `).join('')}
          ${ancientLocationMap.length === 0 ? '<div class="stc-hint" style="text-align:center; padding:4px 0;">已内置长安、临安、金陵、姑苏等数十处名城映射</div>' : ''}
        </div>

        <div class="stc-row-flex" style="margin-top:12px;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="reroll-weather">${uiIcon('refresh')} 重新随机</button>
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-weather-config">保存天气配置</button>
        </div>
      `;
    } else if (tab === 'workday') {
      bodyHtml = `
        <div class="stc-row-flex" style="padding-bottom:8px; border-bottom:1px dashed var(--stc-border);">
          <div>
            <div style="font-size:13px; font-weight:600;">启用作息与节假日感知</div>
            <div class="stc-hint">结合剧情时间与 24h 时段自动判断忙闲状态</div>
          </div>
          <input id="stc-w-enabled" type="checkbox" class="stc-switch" ${workdayConfig.enabled ? 'checked' : ''}>
        </div>

        <label class="stc-label">工作日设置（未选中即休息日）</label>
        <div class="stc-pill-group">
          ${weekdayLabels.map(w => {
            const active = configuredWorkdays.has(w.id);
            const shortName = w.name.replace(/^周/, '');
            return `<button type="button" class="stc-day-pill${active ? ' is-active' : ''}" data-action="toggle-workday-day" data-day="${w.id}">${escapeHtml(shortName)}</button>`;
          }).join('')}
        </div>

        <label class="stc-label" for="stc-w-overlap">节日与工作日重合时</label>
        <select id="stc-w-overlap" class="stc-select">
          <option value="festival_overrides" ${workdayConfig.holidayOverlapStrategy !== 'overlap' ? 'selected' : ''}>节日优先（覆盖工作日）</option>
          <option value="overlap" ${workdayConfig.holidayOverlapStrategy === 'overlap' ? 'selected' : ''}>重合叠加（两者均注入）</option>
        </select>

        <label class="stc-label" for="stc-w-work-prompt">工作日提示词</label>
        <textarea id="stc-w-work-prompt" class="stc-textarea" rows="2">${escapeHtml(workdayConfig.workdayPrompt || '')}</textarea>

        <label class="stc-label" for="stc-w-hol-prompt">节假日提示词</label>
        <textarea id="stc-w-hol-prompt" class="stc-textarea" rows="2">${escapeHtml(workdayConfig.holidayPrompt || '')}</textarea>

        <hr class="stc-divider">
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <span style="font-size:12.5px; font-weight:600;">24h 时段细化（可选）</span>
          <button type="button" class="stc-btn stc-btn-sm" data-action="add-workday-slot">${uiIcon('plus')} 添加时段</button>
        </div>

        <div id="stc-workday-slots" style="display:flex; flex-direction:column; gap:8px;">
          ${timeSlots.map((slot, idx) => `
            <div class="stc-card" style="margin-bottom:0; padding:8px;" data-slot-index="${idx}">
              <div class="stc-row-flex" style="margin-bottom:6px;">
                <select class="stc-select stc-slot-daytype" style="width:auto; padding:4px 6px; font-size:12px;">
                  <option value="all" ${slot.dayType === 'all' ? 'selected' : ''}>每日通用</option>
                  <option value="workday" ${slot.dayType === 'workday' ? 'selected' : ''}>仅工作日</option>
                  <option value="holiday" ${slot.dayType === 'holiday' ? 'selected' : ''}>仅节假日</option>
                  ${weekdayLabels.map(w => `<option value="${w.id}" ${String(slot.dayType) === String(w.id) ? 'selected' : ''}>仅${escapeHtml(w.name)}</option>`).join('')}
                </select>
                <div style="display:flex; align-items:center; gap:4px;">
                  <input type="time" class="stc-input stc-slot-start" value="${escapeHtml(slot.startTime || '09:00')}" style="width:82px; padding:4px; font-size:12px;">
                  <span>-</span>
                  <input type="time" class="stc-input stc-slot-end" value="${escapeHtml(slot.endTime || '18:00')}" style="width:82px; padding:4px; font-size:12px;">
                </div>
                <button type="button" class="stc-icon-btn" style="width:26px; height:26px; color:var(--stc-danger);" data-action="remove-workday-slot" data-slot-index="${idx}">${uiIcon('close')}</button>
              </div>
              <textarea class="stc-textarea stc-slot-prompt" rows="2" placeholder="该时段专属提示词...">${escapeHtml(slot.prompt || '')}</textarea>
            </div>
          `).join('')}
          ${timeSlots.length === 0 ? '<div class="stc-hint" style="text-align:center;">未配置时段，全天采用基础提示词</div>' : ''}
        </div>

        <div class="stc-row-flex" style="margin-top:12px; justify-content:flex-end;">
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-workday-config">保存作息配置</button>
        </div>
      `;
    } else if (tab === 'presets') {
      bodyHtml = `
        <label class="stc-label" for="stc-s-country">选择预设历法与节假日库</label>
        <select id="stc-s-country" class="stc-select">
          ${customPresets.length ? `
            <optgroup label="我的自定义历法">
              ${customPresets.map(p => `<option value="${escapeHtml(p.id)}" ${currentCountry === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
            </optgroup>
          ` : ''}
          <optgroup label="常用现代国家">
            ${POPULAR_COUNTRIES.map(c => `<option value="${c.code}" ${currentCountry.toUpperCase() === c.code ? 'selected' : ''}>${escapeHtml(c.name)}${c.name !== c.en ? ` · ${escapeHtml(c.en)}` : ''}</option>`).join('')}
          </optgroup>
          <optgroup label="全部国家与地区（Nager.Date）">
            ${ALL_NAGER_COUNTRIES.filter(c => !POPULAR_COUNTRIES.some(p => p.code === c.code)).map(c => `<option value="${c.code}" ${currentCountry.toUpperCase() === c.code ? 'selected' : ''}>${escapeHtml(c.name)}${c.name !== c.en ? ` · ${escapeHtml(c.en)}` : ''}</option>`).join('')}
          </optgroup>
        </select>

        <label class="stc-label" for="stc-s-mode">应用方式</label>
        <select id="stc-s-mode" class="stc-select">
          <option value="merge">保留当前自定义节日并合并</option>
          <option value="replace">重置为该预设内容</option>
        </select>

        <div class="stc-row-flex" style="margin-top:10px; justify-content:flex-end;">
          ${isCustomSelected ? `<button type="button" class="stc-btn stc-btn-sm stc-btn-danger" style="margin-right:auto;" data-action="delete-custom-preset" data-preset-id="${escapeHtml(currentCountry)}">删除预设</button>` : ''}
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="apply-country-preset">应用预设</button>
        </div>

        <hr class="stc-divider">
        <label class="stc-label" for="stc-s-save-name">将当前历法与节日存为新预设</label>
        <div style="display:flex; gap:6px;">
          <input id="stc-s-save-name" class="stc-input" type="text" placeholder="如：星历 / 我的世界历" maxlength="30">
          <button type="button" class="stc-btn stc-btn-sm" data-action="save-as-preset">保存预设</button>
        </div>
      `;
    } else if (tab === 'custom') {
      bodyHtml = `
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-title">历法名称</label>
            <input id="stc-c-title" class="stc-input" type="text" placeholder="如：四季大陆历" value="${escapeHtml(calDesc.title || '')}" maxlength="30">
          </div>
          <div>
            <label class="stc-label" for="stc-c-era">纪年标签</label>
            <input id="stc-c-era" class="stc-input" type="text" placeholder="如：新历 / 帝国历" value="${escapeHtml(calDesc.era || '')}" maxlength="20">
          </div>
          <div>
            <label class="stc-label" for="stc-c-year">初始年份</label>
            <input id="stc-c-year" class="stc-input" type="number" min="1" max="9999" inputmode="numeric" value="${calDesc.currentYear || 1}">
          </div>
        </div>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-months">月数或季数</label>
            <input id="stc-c-months" class="stc-input" type="number" min="1" max="24" inputmode="numeric" value="${calDesc.months?.length || 4}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-days">每月天数</label>
            <input id="stc-c-days" class="stc-input" type="number" min="1" max="100" inputmode="numeric" value="${calDesc.months?.[0]?.days || 28}">
          </div>
        </div>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-cycle">一周天数</label>
            <input id="stc-c-cycle" class="stc-input" type="number" min="1" max="14" inputmode="numeric" value="${calDesc.weekdayCycle || 7}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-weekdays">星期名称（逗号分隔）</label>
            <input id="stc-c-weekdays" class="stc-input" type="text" value="${escapeHtml((calDesc.weekdays || ['一', '二', '三', '四', '五', '六', '日']).join(','))}">
          </div>
        </div>
        <label class="stc-label" for="stc-c-month-names">各月名称（逗号分隔，可选）</label>
        <input id="stc-c-month-names" class="stc-input" type="text" placeholder="如：春之月,夏之月,秋之月,冬之月" value="${escapeHtml((calDesc.months || []).map(m => m.name).join(','))}">

        <label class="stc-label" for="stc-c-preset-name">同时存为预设名称（可选）</label>
        <input id="stc-c-preset-name" class="stc-input" type="text" placeholder="留空则仅应用到当前角色" maxlength="30">

        <div class="stc-row-flex" style="margin-top:12px; justify-content:flex-end;">
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="create-custom-calendar">创建并应用</button>
        </div>
      `;
    }

    return `
      <div class="stc-submodal-backdrop" data-action="close-settings">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div class="stc-tabs">
              <button type="button" class="stc-tab${tab === 'api' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="api">接口与注入</button>
              <button type="button" class="stc-tab${tab === 'weather' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="weather">天气</button>
              <button type="button" class="stc-tab${tab === 'workday' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="workday">作息</button>
              <button type="button" class="stc-tab${tab === 'presets' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="presets">历法预设</button>
              <button type="button" class="stc-tab${tab === 'custom' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="custom">自定义历法</button>
            </div>
            <button type="button" class="stc-icon-btn" data-action="close-settings" aria-label="关闭">${uiIcon('close')}</button>
          </div>
          <div class="stc-submodal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
  }

  function renderAiModal() {
    if (!ui.aiOpen) return '';
    const tab = ui.aiTab || 'festivals';
    const activeChannel = aiService.resolveChannel();

    const bodyHtml = tab === 'festivals' ? `
      <div class="stc-hint" style="margin-bottom:8px;">
        使用接口：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong>
        <button type="button" class="stc-btn stc-btn-sm" style="margin-left:6px; padding:2px 7px;" data-action="jump-api-settings">切换接口</button>
      </div>
      <label class="stc-label" for="stc-ai-setting">世界观设定或构想要求（可选）</label>
      <input id="stc-ai-setting" class="stc-input" type="text" placeholder="如：架空奇幻、赛博都市、古风修仙..." value="${escapeHtml(ui.aiSetting)}" maxlength="120">
      <div class="stc-row" style="margin-top:6px;">
        <div>
          <label class="stc-label" for="stc-ai-count">生成数量</label>
          <input id="stc-ai-count" class="stc-input" type="number" min="1" max="8" inputmode="numeric" value="${ui.aiCount}">
        </div>
        <div style="display:flex; align-items:flex-end;">
          <button type="button" class="stc-btn stc-btn-primary" style="width:100%;" data-action="run-ai-festivals" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '构想中...' : '开始构想节日'}</button>
        </div>
      </div>
      ${ui.aiFestivals.length ? `
        <div style="margin-top:10px;">
          ${ui.aiFestivals.map((item, idx) => `
            <div class="stc-ai-item">
              <input type="checkbox" class="stc-switch" data-ai-festival-idx="${idx}" ${item.selected ? 'checked' : ''}>
              <div class="stc-ai-item-info">
                <div class="stc-row-flex">
                  <strong>${escapeHtml(item.name)}</strong>
                  <span class="stc-tag">${item.type === 'festival' ? '节日' : '纪念日'}</span>
                </div>
                <div class="stc-hint">${item.month}月${item.day}日 · ${item.days}天</div>
                ${item.note ? `<p>${escapeHtml(item.note)}</p>` : ''}
              </div>
            </div>
          `).join('')}
          <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-festivals">将勾选项加入日历</button>
        </div>
      ` : ''}
    ` : `
      <div class="stc-hint" style="margin-bottom:8px;">
        使用接口：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong>
        <button type="button" class="stc-btn stc-btn-sm" style="margin-left:6px; padding:2px 7px;" data-action="jump-api-settings">切换接口</button>
      </div>
      <div class="stc-row">
        <div>
          <label class="stc-label" for="stc-ai-days">推演天数</label>
          <input id="stc-ai-days" class="stc-input" type="number" min="1" max="14" inputmode="numeric" value="${ui.aiDays}">
        </div>
        <div>
          <label class="stc-label" for="stc-ai-focus">日程偏好</label>
          <select id="stc-ai-focus" class="stc-select">
            ${['全部', '日常', '约会', '工作', '冒险'].map(f => `<option value="${f}" ${ui.aiFocus === f ? 'selected' : ''}>${f}</option>`).join('')}
          </select>
        </div>
      </div>
      <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-schedules" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : '开始推演日程'}</button>
      ${ui.aiSchedules.length ? `
        <div style="margin-top:10px;">
          ${ui.aiSchedules.map((item, idx) => `
            <div class="stc-ai-item">
              <input type="checkbox" class="stc-switch" data-ai-schedule-idx="${idx}" ${item.selected ? 'checked' : ''}>
              <div class="stc-ai-item-info">
                <div class="stc-row-flex">
                  <strong>${escapeHtml(item.title)}</strong>
                  <span class="stc-tag">${escapeHtml(item.time || '待办')}</span>
                </div>
                <div class="stc-hint">${item.month}月${item.day}日${item.location ? ` · ${escapeHtml(item.location)}` : ''}</div>
                ${item.note ? `<p>${escapeHtml(item.note)}</p>` : ''}
              </div>
            </div>
          `).join('')}
          <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-schedules">将勾选日程加入日历</button>
        </div>
      ` : ''}
    `;

    return `
      <div class="stc-submodal-backdrop" data-action="close-ai">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div class="stc-tabs">
              <button type="button" class="stc-tab${tab === 'festivals' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="festivals">AI 构想节日</button>
              <button type="button" class="stc-tab${tab === 'schedules' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="schedules">AI 推演日程</button>
            </div>
            <button type="button" class="stc-icon-btn" data-action="close-ai" aria-label="关闭">${uiIcon('close')}</button>
          </div>
          <div class="stc-submodal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
  }

  function renderWeatherModal(weatherInfo, weatherConfig) {
    if (!ui.weatherModalOpen || !weatherInfo) return '';
    const isAncient = weatherInfo.worldEra === 'ancient';
    const title = isAncient ? (ANCIENT_WEATHER_TEXT[weatherInfo.type] || weatherInfo.cn) : weatherInfo.cn;
    return `
      <div class="stc-submodal-backdrop" data-action="close-weather-modal">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div style="display:flex; align-items:center; gap:7px; font-weight:600; font-size:14px;">
              ${weatherSvgIcon(weatherInfo.type)}
              <span>环境气象详情</span>
            </div>
            <button type="button" class="stc-icon-btn" data-action="close-weather-modal" aria-label="关闭">${uiIcon('close')}</button>
          </div>
          <div class="stc-submodal-body">
            <div class="stc-card" style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
              <div>
                <div style="font-size:17px; font-weight:700;">
                  ${escapeHtml(title)}${isAncient ? '' : ` ${weatherInfo.temp}°C`}
                </div>
                <div class="stc-hint" style="margin-top:3px;">
                  ${isAncient ? '古代物候历法' : '现代纪元历法'}${weatherInfo.solarTerm?.term ? ` · ${escapeHtml(weatherInfo.solarTerm.term)}` : ''}
                </div>
              </div>
              ${weatherInfo.isManual ? `<span class="stc-tag" style="display:inline-flex; align-items:center; gap:4px;">${uiIcon('lock')} 剧情锁定</span>` : ''}
            </div>

            <div class="stc-card" style="display:flex; flex-direction:column; gap:7px; font-size:12.5px;">
              <div class="stc-row-flex">
                <span class="stc-hint">当前识别地点</span>
                <strong>${escapeHtml(weatherInfo.location || weatherConfig.defaultCity || '未识别')}</strong>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">地点解析来源</span>
                <span class="stc-tag">${escapeHtml(weatherInfo.locationSourceLabel || (weatherConfig.defaultCity ? '默认城市' : '未定位'))}</span>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">推演机制</span>
                <span>${weatherInfo.isManual ? '剧情手动锁定' : '四季气象算法推演'}</span>
              </div>
            </div>

            ${weatherInfo.prompt ? `
              <div class="stc-card">
                <div class="stc-hint" style="margin-bottom:4px;">注入剧情的环境提示词</div>
                <div style="font-size:12.5px; line-height:1.5;">${escapeHtml(weatherInfo.prompt)}</div>
              </div>
            ` : ''}

            <div class="stc-row-flex" style="justify-content:flex-end;">
              <button type="button" class="stc-btn stc-btn-sm" data-action="jump-weather-settings">天气设置</button>
              <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="close-weather-modal">关闭</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderConfirmModal() {
    if (!ui.confirmModal) return '';
    return `
      <div class="stc-submodal-backdrop" data-action="cancel-confirm">
        <div class="stc-submodal" style="max-width:340px;" data-stop-close>
          <div class="stc-submodal-head">
            <strong style="font-size:14px;">${escapeHtml(ui.confirmModal.title || '确认操作')}</strong>
            <button type="button" class="stc-icon-btn" data-action="cancel-confirm">${uiIcon('close')}</button>
          </div>
          <div class="stc-submodal-body">
            <div style="font-size:13px; line-height:1.5; margin-bottom:14px;">${escapeHtml(ui.confirmModal.message || '')}</div>
            <div class="stc-row-flex" style="justify-content:flex-end;">
              <button type="button" class="stc-btn stc-btn-sm" data-action="cancel-confirm">取消</button>
              <button type="button" class="stc-btn stc-btn-danger stc-btn-sm" data-action="accept-confirm">确认</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    if (!ui.open) return;
    const calState = store.getCurrentCalendar();
    const calendar = getActiveMonth();
    const selected = calendar.days.find(d => d.day === ui.selectedDay);
    const days = selected ? [selected] : calendar.days;
    const events = [...new Map(days.flatMap(d => d.items).map(it => [it.id, it])).values()];
    const monthTitle = [calendar.title === calendar.eraLabel ? '' : calendar.title, calendar.yearLabel].filter(Boolean).join(' · ');

    const weatherConfig = calState.weatherConfig || defaultWeatherConfig();
    const weatherInfo = calendar.weather;
    let weatherPillHtml = '';
    if (weatherConfig.enabled && weatherInfo) {
      const isAncient = weatherInfo.worldEra === 'ancient';
      const wText = (isAncient ? (ANCIENT_WEATHER_TEXT[weatherInfo.type] || weatherInfo.cn) : weatherInfo.cn) || '晴朗';
      const tempText = isAncient ? '' : ` ${weatherInfo.temp}°C`;
      weatherPillHtml = `
        <button type="button" class="stc-weather-pill" data-action="open-weather-modal" title="${escapeHtml(weatherInfo.prompt || '')}">
          ${weatherSvgIcon(weatherInfo.type)}
          <span>${escapeHtml(wText)}${tempText}</span>
          ${weatherInfo.isManual ? uiIcon('lock') : ''}
        </button>
      `;
    }

    const formHtml = ui.formOpen ? `
      <form class="stc-card" data-calendar-form>
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <strong style="font-size:13.5px;">${ui.draft?.id ? '编辑事件' : '添加事件'}</strong>
          <button type="button" class="stc-icon-btn" style="width:26px; height:26px;" data-action="close-form">${uiIcon('close')}</button>
        </div>
        <label class="stc-label" for="stc-f-name">名称</label>
        <input id="stc-f-name" class="stc-input" name="name" type="text" placeholder="纪念日 / 节庆 / 约定" value="${escapeHtml(ui.draft?.name || '')}" required maxlength="40">
        <label class="stc-label" for="stc-f-type">类型</label>
        <select id="stc-f-type" class="stc-select" name="type">
          <option value="festival" ${ui.draft?.type === 'festival' ? 'selected' : ''}>节日</option>
          <option value="anniversary" ${!ui.draft?.type || ui.draft?.type === 'anniversary' ? 'selected' : ''}>纪念日</option>
          <option value="todo" ${ui.draft?.type === 'todo' ? 'selected' : ''}>待办事项</option>
        </select>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-f-month">月份</label>
            <input id="stc-f-month" class="stc-input" name="month" type="number" min="1" max="${calendar.totalMonths || 12}" inputmode="numeric" value="${ui.draft?.month || calendar.month || 1}" required>
          </div>
          <div>
            <label class="stc-label" for="stc-f-day">日期</label>
            <input id="stc-f-day" class="stc-input" name="day" type="number" min="1" max="${calendar.daysInMonth || 31}" inputmode="numeric" value="${ui.draft?.day || selected?.day || 1}" required>
          </div>
          <div>
            <label class="stc-label" for="stc-f-days">天数</label>
            <input id="stc-f-days" class="stc-input" name="days" type="number" min="1" max="365" inputmode="numeric" value="${ui.draft?.days || 1}">
          </div>
        </div>
        <label class="stc-label" for="stc-f-note">说明</label>
        <input id="stc-f-note" class="stc-input" name="note" type="text" placeholder="事件说明（可选）" value="${escapeHtml(ui.draft?.note || '')}" maxlength="140">
        <div class="stc-row-flex" style="margin-top:10px; justify-content:flex-end;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="close-form">取消</button>
          <button type="submit" class="stc-btn stc-btn-primary stc-btn-sm">保存</button>
        </div>
      </form>
    ` : '';

    const typeLabel = item => item.type === 'festival' ? '节日' : (item.type === 'todo' ? (item.done ? '待办 · 已完成' : '待办') : '纪念日');

    const eventsHtml = events.length ? events.map(item => `
      <article class="stc-event ${item.type}${item.done ? ' is-done' : ''}">
        <span class="stc-event-bar"></span>
        <div class="stc-event-body">
          <div class="stc-event-top">
            <h3>${escapeHtml(item.name)}</h3>
            <div class="stc-event-meta">
              <span class="stc-tag">${typeLabel(item)}</span>
              ${item.type === 'todo' ? `<button type="button" class="stc-btn stc-btn-sm" style="padding:2px 7px; font-size:11px;" data-action="toggle-todo" data-id="${escapeHtml(item.id)}">${item.done ? '重开' : '完成'}</button>` : ''}
              <button type="button" class="stc-icon-btn" style="width:26px; height:26px;" data-action="edit-event" data-id="${escapeHtml(item.id)}" aria-label="编辑">${uiIcon('edit')}</button>
              ${!item.isBuiltin ? `<button type="button" class="stc-icon-btn" style="width:26px; height:26px; color:var(--stc-danger);" data-action="delete-event" data-id="${escapeHtml(item.id)}" aria-label="删除">${uiIcon('close')}</button>` : ''}
            </div>
          </div>
          <span class="stc-event-date">${escapeHtml(item.date)}${item.days > 1 ? ` · 共 ${item.days} 天` : ''}</span>
          ${item.note ? `<p class="stc-event-note">${escapeHtml(item.note)}</p>` : ''}
        </div>
      </article>
    `).join('') : '<div class="stc-empty">当前时段暂无日历事项，可点击右上角添加或用 AI 构想</div>';

    root.innerHTML = `
      <div class="stc-shell" data-stop-close>
        <header class="stc-header">
          <div class="stc-title-wrap">
            ${uiIcon('calendar')}
            <h1 class="stc-title">剧情日历</h1>
          </div>
          <div class="stc-header-actions">
            <button type="button" class="stc-btn stc-btn-sm" data-action="today">回到本月</button>
            <button type="button" class="stc-icon-btn" data-action="open-ai" title="AI 构想节日与推演日程">${uiIcon('sparkles')}</button>
            <button type="button" class="stc-icon-btn" data-action="open-settings" title="副 API、天气、作息与历法设置">${uiIcon('tuning')}</button>
            <button type="button" class="stc-icon-btn" data-action="close-panel" title="关闭">${uiIcon('close')}</button>
          </div>
        </header>

        <div class="stc-body">
          <div class="stc-month-bar">
            <button type="button" class="stc-icon-btn" data-action="prev-month" aria-label="上个月">${uiIcon('prev')}</button>
            <div class="stc-month-center">
              <small>${escapeHtml(monthTitle)}</small>
              <h2>${escapeHtml(calendar.monthName)}</h2>
            </div>
            <button type="button" class="stc-icon-btn" data-action="next-month" aria-label="下个月">${uiIcon('next')}</button>
          </div>

          <div class="stc-grid" style="--stc-cols:${calendar.columns};">
            ${calendar.weekdays.map(w => `<span class="stc-weekday">${escapeHtml(w)}</span>`).join('')}
            ${Array.from({ length: calendar.leading }, () => '<span></span>').join('')}
            ${calendar.days.map(day => {
              const dots = [...new Set(day.items.map(it => it.type))];
              return `
                <button type="button" class="stc-day${day.isToday ? ' is-today' : ''}${selected?.day === day.day ? ' is-selected' : ''}" data-day="${day.day}">
                  <span>${day.day}</span>
                  <span class="stc-dots">${dots.map(t => `<i class="stc-dot ${t}"></i>`).join('')}</span>
                </button>
              `;
            }).join('')}
          </div>

          <div class="stc-detail-head">
            <div class="stc-detail-left">
              <span class="stc-detail-date">${escapeHtml(selected?.label || '本月全部')}</span>
              ${weatherPillHtml}
            </div>
            <div style="display:flex; gap:6px;">
              ${selected ? '<button type="button" class="stc-btn stc-btn-sm" data-action="view-month">看全月</button>' : ''}
              <button type="button" class="stc-btn stc-btn-sm" data-action="open-form">${uiIcon('plus')} 添加</button>
            </div>
          </div>

          ${formHtml}
          <div class="stc-events">${eventsHtml}</div>
        </div>

        ${renderSettingsModal(calState, calendar, weatherInfo)}
        ${renderAiModal()}
        ${renderWeatherModal(weatherInfo, weatherConfig)}
        ${renderConfirmModal()}
      </div>
    `;
  }

  function open() {
    store.syncCharacter().then(() => {
      ui.open = true;
      render();
      void root.offsetWidth;
      root.classList.add('is-open');
    }).catch(err => notify('error', `打开日历失败：${err?.message || err}`));
  }

  function close() {
    ui.open = false;
    root.classList.remove('is-open');
  }

  function toggle() {
    if (ui.open) close();
    else open();
  }

  function readWorkdaySlotsFromDom() {
    const cards = [...root.querySelectorAll('#stc-workday-slots .stc-card')];
    return cards.map(card => ({
      dayType: card.querySelector('.stc-slot-daytype')?.value || 'all',
      startTime: card.querySelector('.stc-slot-start')?.value || '09:00',
      endTime: card.querySelector('.stc-slot-end')?.value || '18:00',
      prompt: card.querySelector('.stc-slot-prompt')?.value || '',
    }));
  }

  function readApiFormFromDom() {
    return {
      channelKey: root.querySelector('#stc-ai-channel')?.value || '__auto__',
      customApi: {
        url: root.querySelector('#stc-api-url')?.value?.trim() || '',
        key: root.querySelector('#stc-api-key')?.value?.trim() || '',
        model: root.querySelector('#stc-api-model')?.value?.trim() || '',
        temperature: Number(root.querySelector('#stc-api-temp')?.value ?? 0.8),
        maxTokens: Number(root.querySelector('#stc-api-tokens')?.value ?? 2048),
      },
    };
  }

  // 点击事件委托
  root.addEventListener('click', async e => {
    // 点外层黑幕关闭主弹窗
    if (e.target === root) {
      close();
      return;
    }

    const dayBtn = e.target.closest('[data-day]');
    if (dayBtn && dayBtn.classList.contains('stc-day')) {
      ui.selectedDay = Number(dayBtn.dataset.day);
      render();
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    // 子弹窗遮罩点击关闭：避免穿透内部对话框
    if (actionEl.classList.contains('stc-submodal-backdrop') && e.target !== actionEl) return;

    const action = actionEl.dataset.action;

    try {
      if (action === 'close-panel') { close(); return; }
      if (action === 'prev-month') { ui.monthOffset -= 1; ui.selectedDay = null; render(); return; }
      if (action === 'next-month') { ui.monthOffset += 1; ui.selectedDay = null; render(); return; }
      if (action === 'today') { ui.monthOffset = 0; ui.selectedDay = null; render(); return; }
      if (action === 'view-month') { ui.selectedDay = null; render(); return; }

      if (action === 'open-form') { ui.formOpen = true; ui.draft = null; render(); return; }
      if (action === 'close-form') { ui.formOpen = false; ui.draft = null; render(); return; }
      if (action === 'edit-event') {
        const id = actionEl.dataset.id;
        const found = calendarReader.items().find(it => it.id === id);
        if (found) {
          ui.draft = deepClone(found);
          ui.formOpen = true;
          render();
        }
        return;
      }
      if (action === 'delete-event') {
        const id = actionEl.dataset.id;
        ui.confirmModal = {
          title: '删除日历事件',
          message: '确定要删除这条日历事件吗？此操作无法撤销。',
          onConfirm: async () => {
            await store.deleteEvent(id);
            injector.syncPrompts();
            notify('success', '已删除事件');
          },
        };
        render();
        return;
      }
      if (action === 'toggle-todo') {
        await store.toggleTodoDone(actionEl.dataset.id);
        injector.syncPrompts();
        render();
        return;
      }

      if (action === 'cancel-confirm') { ui.confirmModal = null; render(); return; }
      if (action === 'accept-confirm') {
        const fn = ui.confirmModal?.onConfirm;
        ui.confirmModal = null;
        if (fn) await fn();
        render();
        return;
      }

      if (action === 'open-weather-modal') { ui.weatherModalOpen = true; render(); return; }
      if (action === 'close-weather-modal') { ui.weatherModalOpen = false; render(); return; }
      if (action === 'jump-weather-settings') { ui.weatherModalOpen = false; ui.settingsOpen = true; ui.settingsTab = 'weather'; render(); return; }
      if (action === 'jump-api-settings') { ui.aiOpen = false; ui.settingsOpen = true; ui.settingsTab = 'api'; render(); return; }

      if (action === 'open-settings') { ui.settingsOpen = true; render(); return; }
      if (action === 'close-settings') { ui.settingsOpen = false; render(); return; }
      if (action === 'switch-settings-tab') { ui.settingsTab = actionEl.dataset.tab || 'api'; render(); return; }

      if (action === 'open-ai') { ui.aiOpen = true; render(); return; }
      if (action === 'close-ai') { ui.aiOpen = false; render(); return; }
      if (action === 'switch-ai-tab') { ui.aiTab = actionEl.dataset.tab || 'festivals'; render(); return; }

      if (action === 'fetch-models') {
        const url = root.querySelector('#stc-api-url')?.value?.trim() || '';
        const key = root.querySelector('#stc-api-key')?.value?.trim() || '';
        ui.fetchingModels = true;
        render();
        try {
          const models = await aiService.fetchModels(url, key);
          ui.fetchedModels = models;
          notify('success', `已拉取 ${models.length} 个模型`);
        } finally {
          ui.fetchingModels = false;
          render();
        }
        return;
      }
      if (action === 'test-api') {
        const apiPatch = readApiFormFromDom();
        await store.updateAiConfig(apiPatch);
        ui.testingApi = true;
        render();
        try {
          const res = await aiService.testChannel();
          notify(res.ok ? 'success' : 'error', res.message);
        } finally {
          ui.testingApi = false;
          render();
        }
        return;
      }
      if (action === 'save-api-inject') {
        await store.updateAiConfig(readApiFormFromDom());
        await store.updateInjectConfig({
          injectCalendar: Boolean(root.querySelector('#stc-inj-cal')?.checked),
          injectWorkday: Boolean(root.querySelector('#stc-inj-workday')?.checked),
          injectWeather: Boolean(root.querySelector('#stc-inj-weather')?.checked),
          depth: Number(root.querySelector('#stc-inj-depth')?.value ?? 1),
          position: Number(root.querySelector('#stc-inj-pos')?.value ?? 1),
        });
        injector.syncPrompts();
        notify('success', '接口与注入配置已保存');
        render();
        return;
      }

      if (action === 'save-weather-config') {
        await store.updateWeatherConfig({
          enabled: Boolean(root.querySelector('#stc-we-enabled')?.checked),
          worldEra: root.querySelector('#stc-we-era')?.value || 'auto',
          defaultCity: root.querySelector('#stc-we-city')?.value?.trim() || '北京',
          continuity: Math.min(100, Math.max(0, Number(root.querySelector('#stc-we-continuity')?.value ?? 80))),
          solarTermsEnabled: Boolean(root.querySelector('#stc-we-solar')?.checked),
        });
        injector.syncPrompts();
        notify('success', '天气配置已保存');
        render();
        return;
      }
      if (action === 'reroll-weather') {
        await store.rerollWeather();
        injector.syncPrompts();
        notify('success', '已重新生成天气');
        render();
        return;
      }
      if (action === 'lock-weather') {
        const dateKey = actionEl.dataset.date;
        const sel = root.querySelector('#stc-we-lock-type');
        const type = sel?.value || 'sunny';
        const cn = (sel?.options?.[sel.selectedIndex]?.text || '晴朗').replace(/（极端）/, '');
        const temp = Number(root.querySelector('#stc-we-lock-temp')?.value ?? 20);
        await store.lockWeather(dateKey, {
          type,
          cn,
          temp,
          extreme: type === 'heavy_rain' || type === 'heavy_snow' || type === 'thunderstorm',
        });
        injector.syncPrompts();
        notify('success', `已锁定 ${dateKey} 天气`);
        render();
        return;
      }
      if (action === 'unlock-weather') {
        await store.unlockWeather(actionEl.dataset.date);
        injector.syncPrompts();
        notify('success', '已解除天气锁定');
        render();
        return;
      }
      if (action === 'add-weather-map') {
        const from = root.querySelector('#stc-we-map-from')?.value?.trim();
        const to = root.querySelector('#stc-we-map-to')?.value?.trim();
        if (!from || !to) { notify('warning', '请填写古地名与现代城市'); return; }
        const list = [...(store.getCurrentCalendar().weatherConfig?.ancientLocationMap || []), { from, to }];
        await store.updateWeatherConfig({ ancientLocationMap: list });
        render();
        return;
      }
      if (action === 'remove-weather-map') {
        const idx = Number(actionEl.dataset.index);
        const list = (store.getCurrentCalendar().weatherConfig?.ancientLocationMap || []).filter((_, i) => i !== idx);
        await store.updateWeatherConfig({ ancientLocationMap: list });
        render();
        return;
      }

      if (action === 'toggle-workday-day') {
        const day = Number(actionEl.dataset.day);
        const cfg = deepClone(store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig());
        const set = new Set(Array.isArray(cfg.workdays) ? cfg.workdays : [1, 2, 3, 4, 5]);
        if (set.has(day)) set.delete(day); else set.add(day);
        cfg.workdays = [...set];
        await store.updateWorkdayConfig(cfg);
        render();
        return;
      }
      if (action === 'add-workday-slot') {
        const cfg = deepClone(store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig());
        cfg.timeSlots = [...readWorkdaySlotsFromDom(), { dayType: 'all', startTime: '09:00', endTime: '18:00', prompt: '' }];
        await store.updateWorkdayConfig(cfg);
        render();
        return;
      }
      if (action === 'remove-workday-slot') {
        const idx = Number(actionEl.dataset.slotIndex);
        const cfg = deepClone(store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig());
        cfg.timeSlots = readWorkdaySlotsFromDom().filter((_, i) => i !== idx);
        await store.updateWorkdayConfig(cfg);
        render();
        return;
      }
      if (action === 'save-workday-config') {
        const cur = store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig();
        await store.updateWorkdayConfig({
          ...cur,
          enabled: Boolean(root.querySelector('#stc-w-enabled')?.checked),
          holidayOverlapStrategy: root.querySelector('#stc-w-overlap')?.value || 'festival_overrides',
          workdayPrompt: root.querySelector('#stc-w-work-prompt')?.value || '',
          holidayPrompt: root.querySelector('#stc-w-hol-prompt')?.value || '',
          timeSlots: readWorkdaySlotsFromDom(),
        });
        injector.syncPrompts();
        notify('success', '作息配置已保存');
        render();
        return;
      }

      if (action === 'apply-country-preset') {
        const code = root.querySelector('#stc-s-country')?.value || 'CN';
        const mode = root.querySelector('#stc-s-mode')?.value || 'merge';
        const res = await store.applyCountryPreset(code, mode);
        injector.syncPrompts();
        notify('success', `已应用「${res.name}」（导入 ${res.count} 条节日）`);
        render();
        return;
      }
      if (action === 'save-as-preset') {
        const name = root.querySelector('#stc-s-save-name')?.value?.trim() || '';
        const p = await store.saveCurrentAsPreset(name);
        notify('success', `已保存预设「${p.name}」`);
        render();
        return;
      }
      if (action === 'delete-custom-preset') {
        const presetId = actionEl.dataset.presetId;
        ui.confirmModal = {
          title: '删除自定义预设',
          message: '确定删除该自定义历法预设吗？',
          onConfirm: async () => {
            await store.deleteCustomPreset(presetId);
            notify('success', '已删除自定义预设');
          },
        };
        render();
        return;
      }
      if (action === 'create-custom-calendar') {
        const title = root.querySelector('#stc-c-title')?.value?.trim() || '自定义历法';
        const era = root.querySelector('#stc-c-era')?.value?.trim() || '';
        const currentYear = Math.max(1, Number(root.querySelector('#stc-c-year')?.value) || 1);
        const monthCount = Math.min(24, Math.max(1, Number(root.querySelector('#stc-c-months')?.value) || 12));
        const daysPerMonth = Math.min(100, Math.max(1, Number(root.querySelector('#stc-c-days')?.value) || 30));
        const weekdayCycle = Math.min(14, Math.max(1, Number(root.querySelector('#stc-c-cycle')?.value) || 7));
        const rawWeekdays = (root.querySelector('#stc-c-weekdays')?.value || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        const rawMonths = (root.querySelector('#stc-c-month-names')?.value || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        const presetName = root.querySelector('#stc-c-preset-name')?.value?.trim() || '';
        const months = Array.from({ length: monthCount }, (_, i) => ({
          name: rawMonths[i] || `${i + 1}月`,
          days: daysPerMonth,
        }));
        const weekdays = Array.from({ length: weekdayCycle }, (_, i) => rawWeekdays[i] || `${i + 1}`);
        await store.applyCustomCalendar({ title, era, currentYear, months, weekdayCycle, weekdays }, presetName);
        injector.syncPrompts();
        notify('success', `已应用自定义历法「${title}」`);
        ui.monthOffset = 0;
        ui.selectedDay = null;
        render();
        return;
      }

      if (action === 'run-ai-festivals') {
        ui.aiSetting = root.querySelector('#stc-ai-setting')?.value || '';
        ui.aiCount = Number(root.querySelector('#stc-ai-count')?.value) || 3;
        ui.aiBusy = true;
        render();
        try {
          ui.aiFestivals = await aiService.conceiveFestivals({ setting: ui.aiSetting, count: ui.aiCount });
          if (!ui.aiFestivals.length) notify('warning', 'AI 未返回有效节日 JSON，请重试');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-festivals') {
        const picked = ui.aiFestivals.filter(f => f.selected);
        for (const f of picked) {
          await store.saveEvent({ name: f.name, type: f.type, month: f.month, day: f.day, days: f.days, note: f.note });
        }
        injector.syncPrompts();
        ui.aiFestivals = [];
        ui.aiOpen = false;
        notify('success', `已将 ${picked.length} 个节日加入日历`);
        render();
        return;
      }
      if (action === 'run-ai-schedules') {
        ui.aiDays = Number(root.querySelector('#stc-ai-days')?.value) || 3;
        ui.aiFocus = root.querySelector('#stc-ai-focus')?.value || '全部';
        ui.aiBusy = true;
        render();
        try {
          ui.aiSchedules = await aiService.deduceSchedules({ days: ui.aiDays, focus: ui.aiFocus });
          if (!ui.aiSchedules.length) notify('warning', 'AI 未返回有效日程 JSON，请重试');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-schedules') {
        const picked = ui.aiSchedules.filter(s => s.selected);
        for (const s of picked) {
          const noteParts = [s.time, s.location, s.note].filter(Boolean);
          await store.saveEvent({ name: s.title, type: 'todo', month: s.month, day: s.day, days: s.days || 1, note: noteParts.join(' · ') });
        }
        injector.syncPrompts();
        ui.aiSchedules = [];
        ui.aiOpen = false;
        notify('success', `已将 ${picked.length} 条日程加入日历`);
        render();
        return;
      }
    } catch (err) {
      notify('error', err?.message || String(err));
    }
  }, { signal: rootAbort.signal });

  // 复选框变化（AI 结果勾选 + 渠道下拉切换）
  root.addEventListener('change', e => {
    const fIdx = e.target.getAttribute('data-ai-festival-idx');
    if (fIdx != null && ui.aiFestivals[Number(fIdx)]) {
      ui.aiFestivals[Number(fIdx)].selected = Boolean(e.target.checked);
      return;
    }
    const sIdx = e.target.getAttribute('data-ai-schedule-idx');
    if (sIdx != null && ui.aiSchedules[Number(sIdx)]) {
      ui.aiSchedules[Number(sIdx)].selected = Boolean(e.target.checked);
      return;
    }
    if (e.target.id === 'stc-ai-channel') {
      const box = root.querySelector('#stc-custom-api-box');
      if (box) box.style.opacity = e.target.value === '__custom__' ? '1' : '0.75';
    }
  }, { signal: rootAbort.signal });

  // 手动添加/编辑表单提交
  root.addEventListener('submit', async e => {
    const form = e.target.closest('[data-calendar-form]');
    if (!form) return;
    e.preventDefault();
    try {
      const fd = new FormData(form);
      await store.saveEvent({
        id: ui.draft?.id || undefined,
        name: fd.get('name'),
        type: fd.get('type'),
        month: Number(fd.get('month')),
        day: Number(fd.get('day')),
        days: Number(fd.get('days')),
        note: fd.get('note'),
        done: Boolean(ui.draft?.done),
      });
      injector.syncPrompts();
      ui.formOpen = false;
      ui.draft = null;
      notify('success', '日历事件已保存');
      render();
    } catch (err) {
      notify('error', err?.message || String(err));
    }
  }, { signal: rootAbort.signal });

  // Esc 关闭
  doc.addEventListener('keydown', e => {
    if (!ui.open || e.key !== 'Escape') return;
    if (ui.confirmModal) { ui.confirmModal = null; render(); return; }
    if (ui.weatherModalOpen) { ui.weatherModalOpen = false; render(); return; }
    if (ui.settingsOpen) { ui.settingsOpen = false; render(); return; }
    if (ui.aiOpen) { ui.aiOpen = false; render(); return; }
    close();
  }, { signal: rootAbort.signal });

  return { open, close, toggle, render, isOpen: () => ui.open };
}
