// 独立日历面板 UI 与事件交互（精简图标、自定义 API 按需展开、可编辑 AI 提示词、一键热更新）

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
    selectedChannelKey: null, // 本地临时选中状态，控制自定义 API 折叠展开
    aiOpen: false,
    aiTab: 'festivals', // 'festivals' | 'schedules' | 'workday' | 'weather' | 'prompts'
    aiPromptKey: 'festival', // 'festival' | 'schedule' | 'workday' | 'weather'
    aiSetting: '',
    aiCount: 3,
    aiDays: 7,
    aiFocus: '',
    aiWorkdayNote: '',
    aiWeatherMood: '',
    aiCalendarReq: '',
    aiCalendarMode: null, // 'append' | 'replace' | null (auto)
    aiFestivals: [],
    aiSchedules: [],
    aiPlanWeathers: [],
    aiWorkdayResult: null,
    aiWeatherResult: null,
    aiCalendarResult: null,
    aiBusy: false,
    weatherModalOpen: false,
    previewOpen: false,
    themeBarOpen: false,
    fetchedModels: [],
    fetchingModels: false,
    testingApi: false,
    reloading: false,
    confirmModal: null,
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
    const curChannelKey = ui.selectedChannelKey ?? aiCfg.channelKey ?? '__auto__';
    const isCustomMode = curChannelKey === '__custom__';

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
      bodyHtml = `
        <div class="stc-hint" style="margin-bottom:8px;">
          当前渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong>
          ${getBaiBaiBookApi() ? ' · 已联动柏宝书' : ''}
        </div>

        <label class="stc-label" for="stc-ai-channel">副 API 渠道</label>
        <select id="stc-ai-channel" class="stc-select">
          <option value="__auto__" ${curChannelKey === '__auto__' ? 'selected' : ''}>自动（优先柏宝书 / 柏宝绘）</option>
          ${channels.length ? `
            <optgroup label="柏宝书 / 柏宝绘渠道">
              ${channels.map(ch => `
                <option value="${escapeHtml(ch.key)}" ${curChannelKey === ch.key ? 'selected' : ''}>[${escapeHtml(ch.sourceLabel)}] ${escapeHtml(ch.name)} (${escapeHtml(ch.model)})</option>
              `).join('')}
            </optgroup>
          ` : ''}
          <option value="__custom__" ${isCustomMode ? 'selected' : ''}>自定义 API</option>
          <option value="__main__" ${curChannelKey === '__main__' ? 'selected' : ''}>跟随主接口</option>
        </select>

        ${isCustomMode ? `
          <div id="stc-custom-api-box" class="stc-card" style="margin-top:10px;">
            <label class="stc-label" for="stc-api-url" style="margin-top:0;">接口地址（OpenAI 兼容）</label>
            <input id="stc-api-url" class="stc-input" type="text" placeholder="https://api.openai.com/v1" value="${escapeHtml(customApi.url || '')}">

            <label class="stc-label" for="stc-api-key">API Key</label>
            <input id="stc-api-key" class="stc-input" type="password" placeholder="sk-..." value="${escapeHtml(customApi.key || '')}">

            <label class="stc-label" for="stc-api-model">模型</label>
            <div style="display:flex; gap:6px;">
              <input id="stc-api-model" class="stc-input" type="text" placeholder="gemini-2.5-flash / gpt-4o-mini" value="${escapeHtml(customApi.model || '')}" list="stc-model-datalist" style="flex:1;">
              <datalist id="stc-model-datalist">
                ${ui.fetchedModels.map(m => `<option value="${escapeHtml(m)}"></option>`).join('')}
              </datalist>
              <button type="button" class="stc-btn stc-btn-sm" data-action="fetch-models" ${ui.fetchingModels ? 'disabled' : ''}>${ui.fetchingModels ? '拉取中' : '拉取'}</button>
            </div>

            <div class="stc-row" style="margin-top:6px;">
              <div>
                <label class="stc-label" for="stc-api-temp">温度</label>
                <input id="stc-api-temp" class="stc-input" type="number" step="0.1" min="0" max="2" inputmode="decimal" value="${customApi.temperature ?? 0.8}">
              </div>
              <div>
                <label class="stc-label" for="stc-api-tokens">最大 Token</label>
                <input id="stc-api-tokens" class="stc-input" type="number" min="256" max="16384" inputmode="numeric" value="${customApi.maxTokens ?? 2048}">
              </div>
            </div>
          </div>
        ` : ''}

        <div class="stc-row-flex" style="margin-top:10px;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="test-api" ${ui.testingApi ? 'disabled' : ''}>${ui.testingApi ? '测试中...' : '测试连通'}</button>
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-api-inject">保存</button>
        </div>

        <hr class="stc-divider">
        <div style="font-size:12.5px; font-weight:600; margin-bottom:8px;">AI 推演携带上下文（角色卡默认全量发送）</div>
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">携带激活世界书（角色前 + 角色后 + @D）</span>
          <input id="stc-ctx-wi" type="checkbox" class="stc-switch" ${aiCfg.context?.includeWorldInfo !== false ? 'checked' : ''}>
        </div>
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">携带柏宝书剧情记忆</span>
          <input id="stc-ctx-bbs" type="checkbox" class="stc-switch" ${aiCfg.context?.includeBaiBaiHistory !== false ? 'checked' : ''}>
        </div>
        <div class="stc-row-flex" style="margin-bottom:4px;">
          <label class="stc-label" for="stc-ctx-floors" style="margin:0;">携带前文楼层数（0-50，不截断）</label>
          <input id="stc-ctx-floors" class="stc-input" type="number" min="0" max="50" inputmode="numeric" value="${aiCfg.context?.recentFloors ?? 10}" style="width:76px; text-align:center;">
        </div>

        <hr class="stc-divider">
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px; font-weight:600;">上下文自动注入</span>
          <button type="button" class="stc-icon-btn is-sm" data-action="open-preview" title="预览下一轮注入">${uiIcon('eye')}</button>
        </div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">日历线索</span>
          <input id="stc-inj-cal" type="checkbox" class="stc-switch" ${injectCfg.injectCalendar ? 'checked' : ''}>
        </div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">作息与节假日</span>
          <input id="stc-inj-workday" type="checkbox" class="stc-switch" ${injectCfg.injectWorkday ? 'checked' : ''}>
        </div>

        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span style="font-size:12.5px;">环境天气与节气</span>
          <input id="stc-inj-weather" type="checkbox" class="stc-switch" ${injectCfg.injectWeather ? 'checked' : ''}>
        </div>

        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-inj-depth">深度</label>
            <input id="stc-inj-depth" class="stc-input" type="number" min="0" max="20" inputmode="numeric" value="${injectCfg.depth ?? 1}">
          </div>
          <div>
            <label class="stc-label" for="stc-inj-pos">位置</label>
            <select id="stc-inj-pos" class="stc-select">
              <option value="1" ${Number(injectCfg.position ?? 1) === 1 ? 'selected' : ''}>聊天内（Depth）</option>
              <option value="0" ${Number(injectCfg.position) === 0 ? 'selected' : ''}>主提示词后</option>
            </select>
          </div>
        </div>
      `;
    } else if (tab === 'weather') {
      bodyHtml = `
        <div class="stc-row-flex" style="padding-bottom:8px; border-bottom:1px dashed var(--stc-border);">
          <span style="font-size:13px; font-weight:600;">启用环境天气</span>
          <input id="stc-we-enabled" type="checkbox" class="stc-switch" ${weatherConfig.enabled ? 'checked' : ''}>
        </div>

        <div class="stc-card" style="margin-top:10px; padding:8px 10px;">
          <div class="stc-row-flex">
            <span class="stc-hint">地点：<strong style="color:var(--stc-text);">${escapeHtml(weatherInfo?.location || weatherConfig.defaultCity || '未识别')}</strong></span>
            <span class="stc-tag">${escapeHtml(weatherInfo?.locationSourceLabel || (weatherConfig.defaultCity ? '默认城市' : '未定位'))}</span>
          </div>
        </div>

        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-we-era">文风</label>
            <select id="stc-we-era" class="stc-select">
              <option value="auto" ${weatherConfig.worldEra === 'auto' ? 'selected' : ''}>自动</option>
              <option value="modern" ${weatherConfig.worldEra === 'modern' ? 'selected' : ''}>现代</option>
              <option value="ancient" ${weatherConfig.worldEra === 'ancient' ? 'selected' : ''}>古代</option>
            </select>
          </div>
          <div>
            <label class="stc-label" for="stc-we-city">默认城市</label>
            <input id="stc-we-city" class="stc-input" type="text" placeholder="北京" value="${escapeHtml(weatherConfig.defaultCity || '北京')}">
          </div>
        </div>

        <div class="stc-row" style="margin-top:6px;">
          <div>
            <label class="stc-label" for="stc-we-continuity">连续性 (%)</label>
            <input id="stc-we-continuity" class="stc-input" type="number" min="0" max="100" inputmode="numeric" value="${weatherConfig.continuity ?? 80}">
          </div>
          <div style="display:flex; align-items:flex-end; padding-bottom:6px;">
            <label class="stc-row-flex" style="width:100%; cursor:pointer;">
              <span style="font-size:12.5px;">二十四节气</span>
              <input id="stc-we-solar" type="checkbox" class="stc-switch" ${weatherConfig.solarTermsEnabled !== false ? 'checked' : ''}>
            </label>
          </div>
        </div>

        <hr class="stc-divider">
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <span style="font-size:12.5px; font-weight:600;">锁定天气（${tMonth}月${tDay}日）</span>
          ${curLock ? `<button type="button" class="stc-btn stc-btn-sm stc-btn-danger" data-action="unlock-weather" data-date="${escapeHtml(tKey)}">解锁</button>` : ''}
        </div>
        ${curLock ? `
          <div class="stc-card" style="padding:7px 10px; display:flex; align-items:center; gap:6px; font-size:12.5px;">
            ${uiIcon('lock')}
            <span>${escapeHtml(curLock.cn)} ${curLock.temp}°C</span>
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
              <option value="heavy_rain">大雨</option>
              <option value="thunderstorm">雷阵雨</option>
              <option value="light_snow">小雪</option>
              <option value="heavy_snow">暴雪</option>
              <option value="sunny_hot">酷热</option>
              <option value="foggy">晨雾</option>
            </select>
            <input id="stc-we-lock-temp" class="stc-input" type="number" inputmode="numeric" value="20" style="width:66px;">
            <button type="button" class="stc-btn stc-btn-sm" data-action="lock-weather" data-date="${escapeHtml(tKey)}">锁定</button>
          </div>
        `}

        <hr class="stc-divider">
        <label class="stc-label" for="stc-we-template">自定义天气模板（可选，支持 {{random:A,B}}、{{weather}}、{{temp}}、{{location}}）</label>
        <textarea id="stc-we-template" class="stc-textarea" rows="2" placeholder="留空使用默认描述，例：{{location}}今日{{weather}}（{{temp}}），{{random:微风拂面,空气微潮,光影斑驳}}。">${escapeHtml(weatherConfig.customTemplate || '')}</textarea>

        <hr class="stc-divider">
        <label class="stc-label">古地名映射（古地名 → 现代城市）</label>
        <div style="display:flex; gap:6px;">
          <input id="stc-we-map-from" class="stc-input" type="text" placeholder="江东">
          <input id="stc-we-map-to" class="stc-input" type="text" placeholder="南京">
          <button type="button" class="stc-icon-btn" data-action="add-weather-map" title="添加映射">${uiIcon('plus')}</button>
        </div>
        <div style="margin-top:8px; display:flex; flex-direction:column; gap:5px;">
          ${ancientLocationMap.map((item, idx) => `
            <div class="stc-row-flex" style="padding:5px 8px; border-radius:8px; background:var(--stc-surface); font-size:12px;">
              <span><strong>${escapeHtml(item.from)}</strong> → ${escapeHtml(item.to)}</span>
              <button type="button" class="stc-icon-btn is-sm is-danger" data-action="remove-weather-map" data-index="${idx}" title="删除">${uiIcon('trash')}</button>
            </div>
          `).join('')}
          ${ancientLocationMap.length === 0 ? '<div class="stc-hint" style="text-align:center; padding:4px 0;">已内置长安、临安、金陵、姑苏等映射</div>' : ''}
        </div>

        <div class="stc-row-flex" style="margin-top:12px;">
          <button type="button" class="stc-icon-btn" data-action="reroll-weather" title="重新随机天气">${uiIcon('refresh')}</button>
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-weather-config">保存</button>
        </div>
      `;
    } else if (tab === 'workday') {
      bodyHtml = `
        <div class="stc-row-flex" style="padding-bottom:8px; border-bottom:1px dashed var(--stc-border);">
          <span style="font-size:13px; font-weight:600;">启用作息感知</span>
          <input id="stc-w-enabled" type="checkbox" class="stc-switch" ${workdayConfig.enabled ? 'checked' : ''}>
        </div>

        <label class="stc-label">工作日（未选为休息日）</label>
        <div class="stc-pill-group">
          ${weekdayLabels.map(w => {
            const active = configuredWorkdays.has(w.id);
            const shortName = w.name.replace(/^周/, '');
            return `<button type="button" class="stc-day-pill${active ? ' is-active' : ''}" data-action="toggle-workday-day" data-day="${w.id}">${escapeHtml(shortName)}</button>`;
          }).join('')}
        </div>

        <label class="stc-label" for="stc-w-overlap">节日重合</label>
        <select id="stc-w-overlap" class="stc-select">
          <option value="festival_overrides" ${workdayConfig.holidayOverlapStrategy !== 'overlap' ? 'selected' : ''}>节日优先</option>
          <option value="overlap" ${workdayConfig.holidayOverlapStrategy === 'overlap' ? 'selected' : ''}>重合叠加</option>
        </select>

        <label class="stc-label" for="stc-w-work-prompt">工作日提示</label>
        <textarea id="stc-w-work-prompt" class="stc-textarea" rows="2">${escapeHtml(workdayConfig.workdayPrompt || '')}</textarea>

        <label class="stc-label" for="stc-w-hol-prompt">节假日提示</label>
        <textarea id="stc-w-hol-prompt" class="stc-textarea" rows="2">${escapeHtml(workdayConfig.holidayPrompt || '')}</textarea>

        <hr class="stc-divider">
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <span style="font-size:12.5px; font-weight:600;">24h 时段</span>
          <button type="button" class="stc-icon-btn is-sm" data-action="add-workday-slot" title="添加时段">${uiIcon('plus')}</button>
        </div>

        <div id="stc-workday-slots" style="display:flex; flex-direction:column; gap:8px;">
          ${timeSlots.map((slot, idx) => `
            <div class="stc-card" style="margin-bottom:0; padding:8px;" data-slot-index="${idx}">
              <div class="stc-row-flex" style="margin-bottom:6px;">
                <select class="stc-select stc-slot-daytype" style="width:auto; padding:4px 6px; font-size:12px;">
                  <option value="all" ${slot.dayType === 'all' ? 'selected' : ''}>每日</option>
                  <option value="workday" ${slot.dayType === 'workday' ? 'selected' : ''}>工作日</option>
                  <option value="holiday" ${slot.dayType === 'holiday' ? 'selected' : ''}>节假日</option>
                  ${weekdayLabels.map(w => `<option value="${w.id}" ${String(slot.dayType) === String(w.id) ? 'selected' : ''}>${escapeHtml(w.name)}</option>`).join('')}
                </select>
                <div style="display:flex; align-items:center; gap:4px;">
                  <input type="time" class="stc-input stc-slot-start" value="${escapeHtml(slot.startTime || '09:00')}" style="width:82px; padding:4px; font-size:12px;">
                  <span>-</span>
                  <input type="time" class="stc-input stc-slot-end" value="${escapeHtml(slot.endTime || '18:00')}" style="width:82px; padding:4px; font-size:12px;">
                </div>
                <button type="button" class="stc-icon-btn is-sm is-danger" data-action="remove-workday-slot" data-slot-index="${idx}" title="删除时段">${uiIcon('trash')}</button>
              </div>
              <textarea class="stc-textarea stc-slot-prompt" rows="2" placeholder="时段提示词...">${escapeHtml(slot.prompt || '')}</textarea>
            </div>
          `).join('')}
          ${timeSlots.length === 0 ? '<div class="stc-hint" style="text-align:center;">未配置时段</div>' : ''}
        </div>

        <div class="stc-row-flex" style="margin-top:12px; justify-content:flex-end;">
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-workday-config">保存</button>
        </div>
      `;
    } else if (tab === 'presets') {
      bodyHtml = `
        <label class="stc-label" for="stc-s-country">预设历法</label>
        <select id="stc-s-country" class="stc-select">
          ${customPresets.length ? `
            <optgroup label="自定义历法">
              ${customPresets.map(p => `<option value="${escapeHtml(p.id)}" ${currentCountry === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
            </optgroup>
          ` : ''}
          <optgroup label="常用国家">
            ${POPULAR_COUNTRIES.map(c => `<option value="${c.code}" ${currentCountry.toUpperCase() === c.code ? 'selected' : ''}>${escapeHtml(c.name)}${c.name !== c.en ? ` · ${escapeHtml(c.en)}` : ''}</option>`).join('')}
          </optgroup>
          <optgroup label="全部地区">
            ${ALL_NAGER_COUNTRIES.filter(c => !POPULAR_COUNTRIES.some(p => p.code === c.code)).map(c => `<option value="${c.code}" ${currentCountry.toUpperCase() === c.code ? 'selected' : ''}>${escapeHtml(c.name)}${c.name !== c.en ? ` · ${escapeHtml(c.en)}` : ''}</option>`).join('')}
          </optgroup>
        </select>

        <label class="stc-label" for="stc-s-mode">应用方式</label>
        <select id="stc-s-mode" class="stc-select">
          <option value="merge">保留现有节日并合并</option>
          <option value="replace">替换为预设内容</option>
        </select>

        <div class="stc-row-flex" style="margin-top:10px; justify-content:flex-end;">
          ${isCustomSelected ? `<button type="button" class="stc-btn stc-btn-sm stc-btn-danger" style="margin-right:auto;" data-action="delete-custom-preset" data-preset-id="${escapeHtml(currentCountry)}">删除预设</button>` : ''}
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="apply-country-preset">应用</button>
        </div>

        <hr class="stc-divider">
        <label class="stc-label" for="stc-s-save-name">另存为预设</label>
        <div style="display:flex; gap:6px;">
          <input id="stc-s-save-name" class="stc-input" type="text" placeholder="预设名称">
          <button type="button" class="stc-btn stc-btn-sm" data-action="save-as-preset">保存</button>
        </div>
      `;
    } else if (tab === 'custom') {
      const monthSpecText = (calDesc.months || []).map(m => `${m.name}:${m.days}`).join(', ');
      bodyHtml = `
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-title">名称</label>
            <input id="stc-c-title" class="stc-input" type="text" placeholder="末日阶段历 / 四季历" value="${escapeHtml(calDesc.title || '')}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-era">纪年</label>
            <input id="stc-c-era" class="stc-input" type="text" placeholder="末日 / 新历" value="${escapeHtml(calDesc.era || '')}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-year">初始年</label>
            <input id="stc-c-year" class="stc-input" type="number" min="1" max="9999" inputmode="numeric" value="${calDesc.currentYear || 1}">
          </div>
        </div>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-months">默认阶段/月数</label>
            <input id="stc-c-months" class="stc-input" type="number" min="1" max="36" inputmode="numeric" value="${calDesc.months?.length || 4}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-days">默认天数</label>
            <input id="stc-c-days" class="stc-input" type="number" min="1" max="366" inputmode="numeric" value="${calDesc.months?.[0]?.days || 30}">
          </div>
        </div>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-c-cycle">周天数</label>
            <input id="stc-c-cycle" class="stc-input" type="number" min="1" max="14" inputmode="numeric" value="${calDesc.weekdayCycle || 7}">
          </div>
          <div>
            <label class="stc-label" for="stc-c-weekdays">星期名（逗号）</label>
            <input id="stc-c-weekdays" class="stc-input" type="text" value="${escapeHtml((calDesc.weekdays || ['一', '二', '三', '四', '五', '六', '日']).join(','))}">
          </div>
        </div>
        <label class="stc-label" for="stc-c-month-names">各月/阶段与天数（支持 名称:天数，逗号或换行分隔，各阶段天数可不同）</label>
        <textarea id="stc-c-month-names" class="stc-textarea" rows="3" placeholder="例：新手期:7, 第一天灾:60, 休整期:14, 第二天灾:60">${escapeHtml(monthSpecText)}</textarea>

        <label class="stc-label" for="stc-c-preset-name">存为预设（可选）</label>
        <input id="stc-c-preset-name" class="stc-input" type="text" placeholder="留空仅当前生效">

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
              <button type="button" class="stc-tab${tab === 'api' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="api">接口</button>
              <button type="button" class="stc-tab${tab === 'weather' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="weather">天气</button>
              <button type="button" class="stc-tab${tab === 'workday' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="workday">作息</button>
              <button type="button" class="stc-tab${tab === 'presets' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="presets">历法</button>
              <button type="button" class="stc-tab${tab === 'custom' ? ' is-active' : ''}" data-action="switch-settings-tab" data-tab="custom">自建</button>
            </div>
            <button type="button" class="stc-icon-btn is-sm" data-action="close-settings" title="关闭">${uiIcon('close')}</button>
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
    const defaults = aiService.getDefaultPrompts();
    const savedPrompts = store.getGlobal().aiConfig?.prompts || {};

    let bodyHtml = '';
    if (tab === 'festivals') {
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <label class="stc-label" for="stc-ai-setting">世界观 / 要求</label>
        <input id="stc-ai-setting" class="stc-input" type="text" placeholder="可选，如：古风修仙 / 赛博都市" value="${escapeHtml(ui.aiSetting)}">
        <div class="stc-row" style="margin-top:6px;">
          <div>
            <label class="stc-label" for="stc-ai-count">数量</label>
            <input id="stc-ai-count" class="stc-input" type="number" min="1" max="8" inputmode="numeric" value="${ui.aiCount}">
          </div>
          <div style="display:flex; align-items:flex-end;">
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%;" data-action="run-ai-festivals" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '构想中...' : '构想'}</button>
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
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-festivals">加入日历</button>
          </div>
        ` : ''}
      `;
    } else if (tab === 'schedules') {
      const hasResults = ui.aiSchedules.length > 0 || ui.aiPlanWeathers.length > 0;
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-ai-days">推演天数（1-14天）</label>
            <input id="stc-ai-days" class="stc-input" type="number" min="1" max="14" inputmode="numeric" value="${ui.aiDays}">
          </div>
        </div>
        <label class="stc-label" for="stc-ai-focus">自由推演要求（不限题材，一次统筹天气 + 日程/大事件/播报）</label>
        <textarea id="stc-ai-focus" class="stc-textarea" rows="3" placeholder="例：推演每天天气、白天随机大事件（无事留空），每晚附一条物资/黑市物价波动提示">${escapeHtml(ui.aiFocus)}</textarea>
        <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-schedules" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : '开始多日统筹推演'}</button>
        ${hasResults ? `
          <div style="margin-top:10px;">
            ${ui.aiPlanWeathers.length ? `
              <div class="stc-hint" style="font-weight:600; margin-bottom:4px;">每日天气（${ui.aiPlanWeathers.length} 天）</div>
              ${ui.aiPlanWeathers.map((w, idx) => `
                <div class="stc-ai-item">
                  <input type="checkbox" class="stc-switch" data-ai-plan-weather-idx="${idx}" ${w.selected ? 'checked' : ''}>
                  <div class="stc-ai-item-info">
                    <div class="stc-row-flex">
                      <strong style="display:inline-flex; align-items:center; gap:5px;">${weatherSvgIcon(w.type)} ${w.month}月${w.day}日 · ${escapeHtml(w.cn)} ${w.temp}°C</strong>
                      ${w.extreme ? '<span class="stc-tag" style="color:var(--stc-danger);">极端</span>' : ''}
                    </div>
                    ${w.customPrompt ? `<p>${escapeHtml(w.customPrompt)}</p>` : ''}
                  </div>
                </div>
              `).join('')}
            ` : ''}
            ${ui.aiSchedules.length ? `
              <div class="stc-hint" style="font-weight:600; margin:10px 0 4px;">每日事件与播报（${ui.aiSchedules.length} 条）</div>
              ${ui.aiSchedules.map((item, idx) => `
                <div class="stc-ai-item">
                  <input type="checkbox" class="stc-switch" data-ai-schedule-idx="${idx}" ${item.selected ? 'checked' : ''}>
                  <div class="stc-ai-item-info">
                    <div class="stc-row-flex">
                      <strong>${escapeHtml(item.title)}</strong>
                      <span class="stc-tag">${escapeHtml(item.time || '全天')}</span>
                    </div>
                    <div class="stc-hint">${item.month}月${item.day}日${item.location ? ` · ${escapeHtml(item.location)}` : ''}</div>
                    ${item.note ? `<p>${escapeHtml(item.note)}</p>` : ''}
                  </div>
                </div>
              `).join('')}
            ` : ''}
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-schedules">一键应用勾选项（天气 + 事件）</button>
          </div>
        ` : ''}
      `;
    } else if (tab === 'workday') {
      const wr = ui.aiWorkdayResult;
      const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <label class="stc-label" for="stc-ai-workday-note">角色职业 / 作息偏好（可选）</label>
        <input id="stc-ai-workday-note" class="stc-input" type="text" placeholder="如：夜班医生 / 高中生 / 宗门弟子" value="${escapeHtml(ui.aiWorkdayNote)}">
        <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-workday" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : '推演作息'}</button>
        ${wr ? `
          <div class="stc-card" style="margin-top:10px; font-size:12.5px;">
            <div style="margin-bottom:6px;"><strong>工作日：</strong>${escapeHtml((wr.workdays || []).map(d => dayNames[d] || d).join('、'))}</div>
            ${wr.workdayPrompt ? `<div class="stc-hint" style="margin-bottom:4px;">工作日：${escapeHtml(wr.workdayPrompt)}</div>` : ''}
            ${wr.holidayPrompt ? `<div class="stc-hint" style="margin-bottom:6px;">节假日：${escapeHtml(wr.holidayPrompt)}</div>` : ''}
            ${(wr.timeSlots || []).map(s => `
              <div style="padding:5px 7px; border-radius:7px; background:var(--stc-surface-2); margin-top:5px;">
                <div><strong>${escapeHtml(s.startTime)}-${escapeHtml(s.endTime)}</strong> <span class="stc-tag">${escapeHtml(s.dayType)}</span></div>
                <div class="stc-hint">${escapeHtml(s.prompt)}</div>
              </div>
            `).join('')}
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-workday">应用到作息设置</button>
          </div>
        ` : ''}
      `;
    } else if (tab === 'weather') {
      const we = ui.aiWeatherResult;
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <label class="stc-label" for="stc-ai-weather-mood">剧情氛围 / 天气倾向（可选）</label>
        <input id="stc-ai-weather-mood" class="stc-input" type="text" placeholder="如：山雨欲来 / 末日酸雨 / 浪漫初雪" value="${escapeHtml(ui.aiWeatherMood)}">
        <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-weather" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : '推演今日天气'}</button>
        ${we ? `
          <div class="stc-card" style="margin-top:10px; font-size:12.5px;">
            <div class="stc-row-flex" style="margin-bottom:6px;">
              <span style="display:inline-flex; align-items:center; gap:6px; font-weight:600;">${weatherSvgIcon(we.type)} ${escapeHtml(we.cn)} ${we.temp}°C</span>
              ${we.extreme ? '<span class="stc-tag" style="color:var(--stc-danger);">极端</span>' : ''}
            </div>
            ${we.customPrompt ? `<div class="stc-hint" style="line-height:1.5;">${escapeHtml(we.customPrompt)}</div>` : ''}
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-weather">锁定为当前日期天气</button>
          </div>
        ` : ''}
      `;
    } else if (tab === 'calendar') {
      const cr = ui.aiCalendarResult;
      const curDesc = store.getCurrentCalendar().descriptor || {};
      const isCurrentlyCustom = curDesc.kind === 'custom';
      const calMode = ui.aiCalendarMode || (isCurrentlyCustom ? 'append' : 'replace');
      const curMonthsCount = Array.isArray(curDesc.months) ? curDesc.months.length : 0;
      bodyHtml = `
        <div class="stc-row-flex" style="margin-bottom:8px;">
          <span class="stc-hint">渠道：<strong>${escapeHtml(activeChannel?.name || '未配置')}</strong></span>
          <button type="button" class="stc-icon-btn is-sm" data-action="jump-api-settings" title="切换副 API">${uiIcon('tuning')}</button>
        </div>
        <label class="stc-label" for="stc-ai-cal-mode">推演模式</label>
        <select id="stc-ai-cal-mode" class="stc-select">
          <option value="append" ${calMode === 'append' ? 'selected' : ''}>在当前历法后追加新阶段（保留已有 ${curMonthsCount} 个阶段）</option>
          <option value="replace" ${calMode === 'replace' ? 'selected' : ''}>全新生成整套历法（替换当前历法结构）</option>
        </select>
        <label class="stc-label" for="stc-ai-cal-req">历法 / 新阶段要求（可选）</label>
        <textarea id="stc-ai-cal-req" class="stc-textarea" rows="3" placeholder="${calMode === 'append' ? '例：根据最新剧情揭晓的天灾，在当前阶段后面续接新阶段与天数' : '例：末日求生阶段历，先建新手期7天（后续阶段等剧情揭晓再追加）'}">${escapeHtml(ui.aiCalendarReq)}</textarea>
        <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="run-ai-calendar" ${ui.aiBusy ? 'disabled' : ''}>${ui.aiBusy ? '推演中...' : (calMode === 'append' ? '推演并追加新阶段' : '推演自定义历法')}</button>
        ${cr ? `
          <div class="stc-card" style="margin-top:10px; font-size:12.5px;">
            <div style="font-weight:600; margin-bottom:4px;">${cr.mode === 'append' ? '即将追加的新阶段' : `${escapeHtml(cr.title)}${cr.era ? ` · ${escapeHtml(cr.era)}` : ''}`}</div>
            ${cr.note ? `<div class="stc-hint" style="margin-bottom:8px;">${escapeHtml(cr.note)}</div>` : ''}
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${cr.months.map((m, i) => `
                <div class="stc-row-flex" style="padding:4px 8px; border-radius:7px; background:var(--stc-surface-2);">
                  <span>${cr.mode === 'append' ? `+${i + 1}` : i + 1}. <strong>${escapeHtml(m.name)}</strong></span>
                  <span class="stc-tag">${m.days} 天</span>
                </div>
              `).join('')}
            </div>
            <button type="button" class="stc-btn stc-btn-primary" style="width:100%; margin-top:10px;" data-action="apply-ai-calendar">${cr.mode === 'append' ? '追加到当前历法末尾' : '应用为当前历法'}</button>
          </div>
        ` : ''}
      `;
    } else {
      const pKey = ui.aiPromptKey || 'festival';
      const curPromptVal = savedPrompts[pKey] || defaults[pKey] || '';
      bodyHtml = `
        <div class="stc-hint" style="margin-bottom:6px;">支持在提示词中引导模型使用 {{random:A,B}} 宏；留空将恢复内置默认。</div>
        <label class="stc-label" for="stc-prompt-select">选择要编辑的提示词</label>
        <select id="stc-prompt-select" class="stc-select">
          <option value="festival" ${pKey === 'festival' ? 'selected' : ''}>节日构想提示词</option>
          <option value="schedule" ${pKey === 'schedule' ? 'selected' : ''}>多日统筹推演提示词</option>
          <option value="calendar" ${pKey === 'calendar' ? 'selected' : ''}>历法推演提示词</option>
          <option value="workday" ${pKey === 'workday' ? 'selected' : ''}>作息推演提示词</option>
          <option value="weather" ${pKey === 'weather' ? 'selected' : ''}>天气推演提示词</option>
        </select>

        <label class="stc-label" for="stc-prompt-editor">提示词内容</label>
        <textarea id="stc-prompt-editor" class="stc-textarea" rows="10">${escapeHtml(curPromptVal)}</textarea>

        <div class="stc-row-flex" style="margin-top:12px;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="reset-ai-prompts">恢复当前默认</button>
          <button type="button" class="stc-btn stc-btn-primary stc-btn-sm" data-action="save-ai-prompts">保存</button>
        </div>
      `;
    }

    return `
      <div class="stc-submodal-backdrop" data-action="close-ai">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div class="stc-tabs">
              <button type="button" class="stc-tab${tab === 'schedules' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="schedules">统筹</button>
              <button type="button" class="stc-tab${tab === 'calendar' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="calendar">历法</button>
              <button type="button" class="stc-tab${tab === 'festivals' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="festivals">节日</button>
              <button type="button" class="stc-tab${tab === 'workday' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="workday">作息</button>
              <button type="button" class="stc-tab${tab === 'weather' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="weather">天气</button>
              <button type="button" class="stc-tab${tab === 'prompts' ? ' is-active' : ''}" data-action="switch-ai-tab" data-tab="prompts">提示词</button>
            </div>
            <button type="button" class="stc-icon-btn is-sm" data-action="close-ai" title="关闭">${uiIcon('close')}</button>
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
              <span>天气</span>
            </div>
            <div style="display:flex; gap:4px;">
              <button type="button" class="stc-icon-btn is-sm" data-action="jump-weather-settings" title="天气设置">${uiIcon('tuning')}</button>
              <button type="button" class="stc-icon-btn is-sm" data-action="close-weather-modal" title="关闭">${uiIcon('close')}</button>
            </div>
          </div>
          <div class="stc-submodal-body">
            <div class="stc-card" style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
              <div>
                <div style="font-size:17px; font-weight:700;">
                  ${escapeHtml(title)}${isAncient ? '' : ` ${weatherInfo.temp}°C`}
                </div>
                <div class="stc-hint" style="margin-top:3px;">
                  ${isAncient ? '古代物候' : '现代历法'}${weatherInfo.solarTerm?.term ? ` · ${escapeHtml(weatherInfo.solarTerm.term)}` : ''}
                </div>
              </div>
              ${weatherInfo.isManual ? `<span class="stc-tag" style="display:inline-flex; align-items:center; gap:4px;">${uiIcon('lock')} 已锁</span>` : ''}
            </div>

            <div class="stc-card" style="display:flex; flex-direction:column; gap:7px; font-size:12.5px;">
              <div class="stc-row-flex">
                <span class="stc-hint">地点</span>
                <strong>${escapeHtml(weatherInfo.location || weatherConfig.defaultCity || '未识别')}</strong>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">来源</span>
                <span class="stc-tag">${escapeHtml(weatherInfo.locationSourceLabel || (weatherConfig.defaultCity ? '默认城市' : '未定位'))}</span>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">机制</span>
                <span>${weatherInfo.isManual ? '剧情锁定' : '四季推演'}</span>
              </div>
            </div>

            ${weatherInfo.prompt ? `
              <div class="stc-card">
                <div class="stc-hint" style="margin-bottom:4px;">注入提示词</div>
                <div style="font-size:12.5px; line-height:1.5;">${escapeHtml(weatherInfo.prompt)}</div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderPreviewModal() {
    if (!ui.previewOpen) return '';
    const data = injector.getPreview();
    return `
      <div class="stc-submodal-backdrop" data-action="close-preview">
        <div class="stc-submodal" data-stop-close>
          <div class="stc-submodal-head">
            <div style="display:flex; align-items:center; gap:7px; font-weight:600; font-size:14px;">
              ${uiIcon('eye')}
              <span>注入预览</span>
            </div>
            <div style="display:flex; gap:4px;">
              <button type="button" class="stc-icon-btn is-sm" data-action="copy-preview" title="复制完整注入文本">${uiIcon('copy')}</button>
              <button type="button" class="stc-icon-btn is-sm" data-action="refresh-preview" title="刷新预览">${uiIcon('refresh')}</button>
              <button type="button" class="stc-icon-btn is-sm" data-action="close-preview" title="关闭">${uiIcon('close')}</button>
            </div>
          </div>
          <div class="stc-submodal-body">
            <div class="stc-card" style="display:flex; flex-direction:column; gap:6px; font-size:12px;">
              <div class="stc-row-flex">
                <span class="stc-hint">识别时间</span>
                <span><strong>${escapeHtml(data.storyTime || '未识别')}</strong> <span class="stc-tag">${escapeHtml(data.timeSource)}</span></span>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">注入位置</span>
                <span class="stc-tag">${escapeHtml(data.positionLabel)}</span>
              </div>
              <div class="stc-row-flex">
                <span class="stc-hint">预计字数</span>
                <span>${data.combined.length} 字</span>
              </div>
            </div>

            ${data.sections.map(sec => `
              <div class="stc-card">
                <div class="stc-row-flex" style="margin-bottom:6px;">
                  <strong style="font-size:12.5px;">${escapeHtml(sec.title)}</strong>
                  <span class="stc-tag">${!sec.enabled ? '已关闭' : (sec.text ? '将注入' : '本轮无内容')}</span>
                </div>
                ${sec.text
                  ? `<pre style="margin:0; white-space:pre-wrap; word-break:break-word; font-family:inherit; font-size:12px; line-height:1.5; opacity:0.92;">${escapeHtml(sec.text)}</pre>`
                  : `<div class="stc-hint">${!sec.enabled ? '该项注入开关未开启，可在「设置 → 接口」中开启。' : '当前日期/条件下暂无需要注入的内容。'}</div>`
                }
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderConfirmModal() {
    if (!ui.confirmModal) return '';
    return `
      <div class="stc-submodal-backdrop" data-action="cancel-confirm">
        <div class="stc-submodal" style="max-width:320px;" data-stop-close>
          <div class="stc-submodal-head">
            <strong style="font-size:14px;">${escapeHtml(ui.confirmModal.title || '确认')}</strong>
            <button type="button" class="stc-icon-btn is-sm" data-action="cancel-confirm" title="关闭">${uiIcon('close')}</button>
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

  const UI_THEMES = [
    { id: 'smart', name: '跟随酒馆', swatch: 'linear-gradient(135deg,#4f566b,#c89b6d)' },
    { id: 'paper', name: '手账纸韵', swatch: '#f6f1e7' },
    { id: 'midnight', name: '夜空琉璃', swatch: '#111520' },
    { id: 'ink', name: '青瓷水墨', swatch: '#3d7a6c' },
    { id: 'sakura', name: '落樱薄雾', swatch: '#f4b6c8' },
  ];

  function applyThemeAttr(overrideTheme = null) {
    const theme = overrideTheme || store.getGlobal().uiTheme || 'smart';
    root.dataset.theme = theme;
    root.setAttribute('data-theme', theme);
    return theme;
  }

  function render() {
    if (!ui.open) return;
    const currentTheme = applyThemeAttr();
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
      const wText = (isAncient ? (ANCIENT_WEATHER_TEXT[weatherInfo.type] || weatherInfo.cn) : weatherInfo.cn) || '晴';
      const tempText = isAncient ? '' : ` ${weatherInfo.temp}°`;
      weatherPillHtml = `
        <button type="button" class="stc-weather-pill" data-action="open-weather-modal" title="${escapeHtml(weatherInfo.prompt || '天气详情')}">
          ${weatherSvgIcon(weatherInfo.type)}
          <span>${escapeHtml(wText)}${tempText}</span>
          ${weatherInfo.isManual ? uiIcon('lock') : ''}
        </button>
      `;
    }

    const formHtml = ui.formOpen ? `
      <form class="stc-card" data-calendar-form>
        <div class="stc-row-flex" style="margin-bottom:6px;">
          <strong style="font-size:13.5px;">${ui.draft?.id ? '编辑' : '新增'}</strong>
          <button type="button" class="stc-icon-btn is-sm" data-action="close-form" title="关闭">${uiIcon('close')}</button>
        </div>
        <label class="stc-label" for="stc-f-name">名称</label>
        <input id="stc-f-name" class="stc-input" name="name" type="text" placeholder="纪念日 / 节庆 / 约定" value="${escapeHtml(ui.draft?.name || '')}" required>
        <label class="stc-label" for="stc-f-type">类型</label>
        <select id="stc-f-type" class="stc-select" name="type">
          <option value="festival" ${ui.draft?.type === 'festival' ? 'selected' : ''}>节日</option>
          <option value="anniversary" ${!ui.draft?.type || ui.draft?.type === 'anniversary' ? 'selected' : ''}>纪念日</option>
          <option value="todo" ${ui.draft?.type === 'todo' ? 'selected' : ''}>待办</option>
        </select>
        <div class="stc-row">
          <div>
            <label class="stc-label" for="stc-f-month">月/阶段</label>
            <input id="stc-f-month" class="stc-input" name="month" type="number" min="1" max="${calendar.totalMonths || 12}" inputmode="numeric" value="${ui.draft?.month || calendar.month || 1}" required>
          </div>
          <div>
            <label class="stc-label" for="stc-f-day">日</label>
            <input id="stc-f-day" class="stc-input" name="day" type="number" min="1" max="${calendar.daysInMonth || 366}" inputmode="numeric" value="${ui.draft?.day || selected?.day || 1}" required>
          </div>
          <div>
            <label class="stc-label" for="stc-f-days">天数</label>
            <input id="stc-f-days" class="stc-input" name="days" type="number" min="1" max="3650" inputmode="numeric" value="${ui.draft?.days || 1}">
          </div>
        </div>
        <label class="stc-label" for="stc-f-note">说明（不限字数，支持 {{random:A,B}}）</label>
        <textarea id="stc-f-note" class="stc-textarea" name="note" rows="3" placeholder="可选">${escapeHtml(ui.draft?.note || '')}</textarea>
        <div class="stc-row-flex" style="margin-top:10px; justify-content:flex-end;">
          <button type="button" class="stc-btn stc-btn-sm" data-action="close-form">取消</button>
          <button type="submit" class="stc-btn stc-btn-primary stc-btn-sm">保存</button>
        </div>
      </form>
    ` : '';

    const typeLabel = item => item.type === 'festival' ? '节日' : (item.type === 'todo' ? (item.done ? '已完成' : '待办') : '纪念日');

    const eventsHtml = events.length ? events.map(item => `
      <article class="stc-event ${item.type}${item.done ? ' is-done' : ''}">
        <span class="stc-event-bar"></span>
        <div class="stc-event-body">
          <div class="stc-event-top">
            <h3>${escapeHtml(item.name)}</h3>
            <div class="stc-event-meta">
              <span class="stc-tag">${typeLabel(item)}</span>
              ${item.type === 'todo' ? `<button type="button" class="stc-icon-btn is-sm" data-action="toggle-todo" data-id="${escapeHtml(item.id)}" title="${item.done ? '标为未完成' : '标为已完成'}">${item.done ? uiIcon('undo') : uiIcon('check')}</button>` : ''}
              <button type="button" class="stc-icon-btn is-sm" data-action="edit-event" data-id="${escapeHtml(item.id)}" title="编辑">${uiIcon('edit')}</button>
              ${!item.isBuiltin ? `<button type="button" class="stc-icon-btn is-sm is-danger" data-action="delete-event" data-id="${escapeHtml(item.id)}" title="删除">${uiIcon('trash')}</button>` : ''}
            </div>
          </div>
          <span class="stc-event-date">${escapeHtml(item.date)}${item.days > 1 ? ` · ${item.days}天` : ''}</span>
          ${item.note ? `<p class="stc-event-note">${escapeHtml(item.note)}</p>` : ''}
        </div>
      </article>
    `).join('') : '<div class="stc-empty">暂无事项</div>';

    root.innerHTML = `
      <div class="stc-shell" data-stop-close>
        <header class="stc-header">
          <div class="stc-title-wrap">
            ${uiIcon('calendar')}
            <h1 class="stc-title">日历</h1>
          </div>
          <div class="stc-header-actions">
            <button type="button" class="stc-icon-btn" data-action="today" title="回到本月">${uiIcon('today')}</button>
            <button type="button" class="stc-icon-btn" data-action="toggle-theme-bar" title="切换外观主题">${uiIcon('palette')}</button>
            <button type="button" class="stc-icon-btn" data-action="open-preview" title="预览下一轮注入提示词">${uiIcon('eye')}</button>
            <button type="button" class="stc-icon-btn${ui.reloading ? ' is-spinning' : ''}" data-action="refresh-reload" title="刷新并检查热更新">${uiIcon('refresh')}</button>
            <button type="button" class="stc-icon-btn" data-action="open-ai" title="AI 构想与推演">${uiIcon('sparkles')}</button>
            <button type="button" class="stc-icon-btn" data-action="open-settings" title="设置">${uiIcon('tuning')}</button>
            <button type="button" class="stc-icon-btn" data-action="close-panel" title="关闭">${uiIcon('close')}</button>
          </div>
        </header>
        ${ui.themeBarOpen ? `
          <div class="stc-theme-bar">
            ${UI_THEMES.map(t => `
              <button type="button" class="stc-theme-chip${currentTheme === t.id ? ' is-active' : ''}" data-action="select-theme" data-theme="${t.id}">
                <span class="stc-theme-swatch" style="background:${t.swatch};"></span>
                <span>${t.name}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}

        <div class="stc-body">
          <div class="stc-month-bar">
            <button type="button" class="stc-icon-btn" data-action="prev-month" title="上月">${uiIcon('prev')}</button>
            <div class="stc-month-center">
              <small>${escapeHtml(monthTitle)}</small>
              <h2>${escapeHtml(calendar.monthName)}</h2>
            </div>
            <button type="button" class="stc-icon-btn" data-action="next-month" title="下月">${uiIcon('next')}</button>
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
              <span class="stc-detail-date">${escapeHtml(selected?.label || '本月')}</span>
              ${weatherPillHtml}
            </div>
            <div style="display:flex; gap:6px;">
              ${selected ? `<button type="button" class="stc-icon-btn is-sm" data-action="view-month" title="看全月">${uiIcon('month')}</button>` : ''}
              <button type="button" class="stc-icon-btn is-sm" data-action="open-form" title="添加事件">${uiIcon('plus')}</button>
            </div>
          </div>

          ${formHtml}
          <div class="stc-events">${eventsHtml}</div>
        </div>

        ${renderSettingsModal(calState, calendar, weatherInfo)}
        ${renderAiModal()}
        ${renderWeatherModal(weatherInfo, weatherConfig)}
        ${renderPreviewModal()}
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
    const channelKey = root.querySelector('#stc-ai-channel')?.value || ui.selectedChannelKey || '__auto__';
    const patch = {
      channelKey,
      context: {
        includeWorldInfo: root.querySelector('#stc-ctx-wi') ? Boolean(root.querySelector('#stc-ctx-wi').checked) : true,
        includeBaiBaiHistory: root.querySelector('#stc-ctx-bbs') ? Boolean(root.querySelector('#stc-ctx-bbs').checked) : true,
        recentFloors: Math.max(0, Math.min(50, Number(root.querySelector('#stc-ctx-floors')?.value ?? 10))),
      },
    };
    if (channelKey === '__custom__' && root.querySelector('#stc-api-url')) {
      patch.customApi = {
        url: root.querySelector('#stc-api-url')?.value?.trim() || '',
        key: root.querySelector('#stc-api-key')?.value?.trim() || '',
        model: root.querySelector('#stc-api-model')?.value?.trim() || '',
        temperature: Number(root.querySelector('#stc-api-temp')?.value ?? 0.8),
        maxTokens: Number(root.querySelector('#stc-api-tokens')?.value ?? 2048),
      };
    }
    return patch;
  }

  root.addEventListener('click', async e => {
    if (e.target === root) { close(); return; }

    const dayBtn = e.target.closest('[data-day]');
    if (dayBtn && dayBtn.classList.contains('stc-day')) {
      ui.selectedDay = Number(dayBtn.dataset.day);
      render();
      return;
    }

    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    if (actionEl.classList.contains('stc-submodal-backdrop') && e.target !== actionEl) return;

    const action = actionEl.dataset.action;

    try {
      if (action === 'close-panel') { close(); return; }
      if (action === 'prev-month') { ui.monthOffset -= 1; ui.selectedDay = null; render(); return; }
      if (action === 'next-month') { ui.monthOffset += 1; ui.selectedDay = null; render(); return; }
      if (action === 'today') { ui.monthOffset = 0; ui.selectedDay = null; render(); return; }
      if (action === 'toggle-theme-bar') { ui.themeBarOpen = !ui.themeBarOpen; render(); return; }
      if (action === 'select-theme') {
        const nextTheme = actionEl.dataset.theme || 'smart';
        applyThemeAttr(nextTheme);
        store.setUiTheme(nextTheme).catch(() => {});
        render();
        return;
      }
      if (action === 'view-month') { ui.selectedDay = null; render(); return; }

      if (action === 'refresh-reload') {
        ui.reloading = true;
        render();
        await store.syncCharacter();
        injector.syncPrompts();
        const res = await checkAndHotReload({ wasOpen: true, silentNoUpdate: false });
        if (!res.updated) {
          ui.reloading = false;
          render();
        }
        return;
      }

      if (action === 'open-form') { ui.formOpen = true; ui.draft = null; render(); return; }
      if (action === 'close-form') { ui.formOpen = false; ui.draft = null; render(); return; }
      if (action === 'edit-event') {
        const found = calendarReader.items().find(it => it.id === actionEl.dataset.id);
        if (found) { ui.draft = deepClone(found); ui.formOpen = true; render(); }
        return;
      }
      if (action === 'delete-event') {
        const id = actionEl.dataset.id;
        ui.confirmModal = {
          title: '删除事件',
          message: '确定删除这条日历事件？',
          onConfirm: async () => {
            await store.deleteEvent(id);
            injector.syncPrompts();
            notify('success', '已删除');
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
      if (action === 'open-preview') { injector.syncPrompts(); ui.previewOpen = true; render(); return; }
      if (action === 'close-preview') { ui.previewOpen = false; render(); return; }
      if (action === 'refresh-preview') { injector.syncPrompts(); render(); notify('info', '预览已刷新'); return; }
      if (action === 'copy-preview') {
        const text = injector.getPreview().combined;
        if (!text) { notify('warning', '当前没有可复制的注入内容'); return; }
        try {
          await (host.navigator?.clipboard || navigator.clipboard).writeText(text);
          notify('success', '已复制下一轮注入文本');
        } catch {
          notify('warning', '复制失败，请手动选中复制');
        }
        return;
      }
      if (action === 'jump-weather-settings') { ui.weatherModalOpen = false; ui.settingsOpen = true; ui.settingsTab = 'weather'; render(); return; }
      if (action === 'jump-api-settings') { ui.aiOpen = false; ui.settingsOpen = true; ui.settingsTab = 'api'; ui.selectedChannelKey = null; render(); return; }

      if (action === 'open-settings') { ui.settingsOpen = true; ui.selectedChannelKey = null; render(); return; }
      if (action === 'close-settings') { ui.settingsOpen = false; ui.selectedChannelKey = null; render(); return; }
      if (action === 'switch-settings-tab') { ui.settingsTab = actionEl.dataset.tab || 'api'; render(); return; }

      if (action === 'open-ai') { ui.aiOpen = true; render(); return; }
      if (action === 'close-ai') { ui.aiOpen = false; render(); return; }
      if (action === 'switch-ai-tab') { ui.aiTab = actionEl.dataset.tab || 'festivals'; render(); return; }

      if (action === 'fetch-models') {
        const url = root.querySelector('#stc-api-url')?.value?.trim() || '';
        const key = root.querySelector('#stc-api-key')?.value?.trim() || '';
        await store.updateAiConfig(readApiFormFromDom());
        ui.fetchingModels = true;
        render();
        try {
          ui.fetchedModels = await aiService.fetchModels(url, key);
          notify('success', `已拉取 ${ui.fetchedModels.length} 个模型`);
        } finally {
          ui.fetchingModels = false;
          render();
        }
        return;
      }
      if (action === 'test-api') {
        await store.updateAiConfig(readApiFormFromDom());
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
        ui.selectedChannelKey = null;
        await store.updateInjectConfig({
          injectCalendar: Boolean(root.querySelector('#stc-inj-cal')?.checked),
          injectWorkday: Boolean(root.querySelector('#stc-inj-workday')?.checked),
          injectWeather: Boolean(root.querySelector('#stc-inj-weather')?.checked),
          depth: Number(root.querySelector('#stc-inj-depth')?.value ?? 1),
          position: Number(root.querySelector('#stc-inj-pos')?.value ?? 1),
        });
        injector.syncPrompts();
        notify('success', '已保存');
        render();
        return;
      }

      if (action === 'save-ai-prompts') {
        const key = ui.aiPromptKey || 'festival';
        const val = root.querySelector('#stc-prompt-editor')?.value?.trim() || '';
        await store.updateAiConfig({ prompts: { [key]: val } });
        notify('success', '提示词已保存');
        render();
        return;
      }
      if (action === 'reset-ai-prompts') {
        const key = ui.aiPromptKey || 'festival';
        await store.updateAiConfig({ prompts: { [key]: '' } });
        notify('success', '已恢复默认提示词');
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
          customTemplate: root.querySelector('#stc-we-template')?.value?.trim() || '',
        });
        injector.syncPrompts();
        notify('success', '天气配置已保存');
        render();
        return;
      }
      if (action === 'reroll-weather') {
        await store.rerollWeather();
        injector.syncPrompts();
        notify('success', '已重新随机天气');
        render();
        return;
      }
      if (action === 'lock-weather') {
        const dateKey = actionEl.dataset.date;
        const sel = root.querySelector('#stc-we-lock-type');
        const type = sel?.value || 'sunny';
        const cn = sel?.options?.[sel.selectedIndex]?.text || '晴朗';
        const temp = Number(root.querySelector('#stc-we-lock-temp')?.value ?? 20);
        await store.lockWeather(dateKey, {
          type,
          cn,
          temp,
          extreme: type === 'heavy_rain' || type === 'heavy_snow' || type === 'thunderstorm',
        });
        injector.syncPrompts();
        notify('success', `已锁定 ${dateKey}`);
        render();
        return;
      }
      if (action === 'unlock-weather') {
        await store.unlockWeather(actionEl.dataset.date);
        injector.syncPrompts();
        notify('success', '已解锁');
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
        notify('success', '作息已保存');
        render();
        return;
      }

      if (action === 'apply-country-preset') {
        const code = root.querySelector('#stc-s-country')?.value || 'CN';
        const mode = root.querySelector('#stc-s-mode')?.value || 'merge';
        const res = await store.applyCountryPreset(code, mode);
        injector.syncPrompts();
        notify('success', `已应用「${res.name}」（${res.count} 条）`);
        render();
        return;
      }
      if (action === 'save-as-preset') {
        const name = root.querySelector('#stc-s-save-name')?.value?.trim() || '';
        const p = await store.saveCurrentAsPreset(name);
        notify('success', `已保存「${p.name}」`);
        render();
        return;
      }
      if (action === 'delete-custom-preset') {
        const presetId = actionEl.dataset.presetId;
        ui.confirmModal = {
          title: '删除预设',
          message: '确定删除该自定义历法预设？',
          onConfirm: async () => {
            await store.deleteCustomPreset(presetId);
            notify('success', '已删除');
          },
        };
        render();
        return;
      }
      if (action === 'create-custom-calendar') {
        const title = root.querySelector('#stc-c-title')?.value?.trim() || '自定义历法';
        const era = root.querySelector('#stc-c-era')?.value?.trim() || '';
        const currentYear = Math.max(1, Number(root.querySelector('#stc-c-year')?.value) || 1);
        const defaultMonthCount = Math.min(36, Math.max(1, Number(root.querySelector('#stc-c-months')?.value) || 12));
        const defaultDays = Math.min(366, Math.max(1, Number(root.querySelector('#stc-c-days')?.value) || 30));
        const weekdayCycle = Math.min(14, Math.max(1, Number(root.querySelector('#stc-c-cycle')?.value) || 7));
        const rawWeekdays = (root.querySelector('#stc-c-weekdays')?.value || '').split(/[,，]/).map(s => s.trim()).filter(Boolean);
        const rawSpecs = (root.querySelector('#stc-c-month-names')?.value || '').split(/[,，\n;；]+/).map(s => s.trim()).filter(Boolean);
        const presetName = root.querySelector('#stc-c-preset-name')?.value?.trim() || '';
        const months = rawSpecs.length
          ? rawSpecs.map((spec, i) => {
              const m = /^(.+?)\s*[:：]\s*(\d{1,3})\s*[天日]?$/u.exec(spec);
              if (m) {
                return { name: m[1].trim() || `第${i + 1}阶段`, days: Math.min(366, Math.max(1, Number(m[2]) || defaultDays)) };
              }
              return { name: spec, days: defaultDays };
            })
          : Array.from({ length: defaultMonthCount }, (_, i) => ({
              name: `${i + 1}月`,
              days: defaultDays,
            }));
        const weekdays = Array.from({ length: weekdayCycle }, (_, i) => rawWeekdays[i] || `${i + 1}`);
        await store.applyCustomCalendar({ title, era, currentYear, months, weekdayCycle, weekdays }, presetName);
        injector.syncPrompts();
        notify('success', `已应用「${title}」（共 ${months.length} 个阶段/月）`);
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
          if (!ui.aiFestivals.length) notify('warning', 'AI 未返回有效 JSON');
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
        notify('success', `已加入 ${picked.length} 项`);
        render();
        return;
      }
      if (action === 'run-ai-schedules') {
        ui.aiDays = Number(root.querySelector('#stc-ai-days')?.value) || 7;
        ui.aiFocus = root.querySelector('#stc-ai-focus')?.value?.trim() || '';
        ui.aiBusy = true;
        render();
        try {
          const res = await aiService.deduceSchedules({ days: ui.aiDays, focus: ui.aiFocus });
          ui.aiSchedules = res.events || [];
          ui.aiPlanWeathers = res.weathers || [];
          if (!ui.aiSchedules.length && !ui.aiPlanWeathers.length) {
            notify('warning', 'AI 未返回有效统筹 JSON');
          }
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-schedules') {
        const pickedEvents = ui.aiSchedules.filter(s => s.selected);
        const pickedWeathers = ui.aiPlanWeathers.filter(w => w.selected);
        const cal = getActiveMonth();
        const year = cal?.year || new Date().getFullYear();

        if (pickedWeathers.length) {
          const entries = pickedWeathers.map(w => {
            const dateKey = `${year}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
            return [dateKey, {
              type: w.type,
              cn: w.cn,
              temp: w.temp,
              extreme: w.extreme,
              customPrompt: w.customPrompt,
            }];
          });
          await store.lockWeatherBatch(entries);
        }

        for (const s of pickedEvents) {
          const timeTag = s.time ? `[${s.time}]` : '';
          const noteParts = [timeTag, s.location, s.note].filter(Boolean);
          await store.saveEvent({
            name: s.title,
            type: s.type || 'todo',
            month: s.month,
            day: s.day,
            days: s.days || 1,
            note: noteParts.join(' '),
          });
        }
        injector.syncPrompts();
        ui.aiSchedules = [];
        ui.aiPlanWeathers = [];
        ui.aiOpen = false;
        notify('success', `已应用 ${pickedWeathers.length} 天天气与 ${pickedEvents.length} 条事件`);
        render();
        return;
      }
      if (action === 'run-ai-workday') {
        ui.aiWorkdayNote = root.querySelector('#stc-ai-workday-note')?.value || '';
        ui.aiBusy = true;
        render();
        try {
          ui.aiWorkdayResult = await aiService.deduceWorkday({ note: ui.aiWorkdayNote });
          if (!ui.aiWorkdayResult) notify('warning', 'AI 未返回有效作息 JSON');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-workday') {
        if (!ui.aiWorkdayResult) return;
        await store.updateWorkdayConfig(ui.aiWorkdayResult);
        injector.syncPrompts();
        ui.aiWorkdayResult = null;
        ui.aiOpen = false;
        notify('success', '作息配置已应用');
        render();
        return;
      }
      if (action === 'run-ai-weather') {
        ui.aiWeatherMood = root.querySelector('#stc-ai-weather-mood')?.value || '';
        ui.aiBusy = true;
        render();
        try {
          ui.aiWeatherResult = await aiService.deduceWeather({ mood: ui.aiWeatherMood });
          if (!ui.aiWeatherResult) notify('warning', 'AI 未返回有效天气 JSON');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-weather') {
        if (!ui.aiWeatherResult) return;
        const cal = getActiveMonth();
        const tDay = ui.selectedDay || cal?.today?.day || 1;
        const tMonth = cal?.month || 1;
        const tYear = cal?.year || new Date().getFullYear();
        const dateKey = `${tYear}-${String(tMonth).padStart(2, '0')}-${String(tDay).padStart(2, '0')}`;
        await store.lockWeather(dateKey, ui.aiWeatherResult);
        injector.syncPrompts();
        ui.aiWeatherResult = null;
        ui.aiOpen = false;
        notify('success', `已锁定 ${dateKey} 天气`);
        render();
        return;
      }
      if (action === 'run-ai-calendar') {
        ui.aiCalendarReq = root.querySelector('#stc-ai-cal-req')?.value?.trim() || '';
        ui.aiCalendarMode = root.querySelector('#stc-ai-cal-mode')?.value || 'replace';
        ui.aiBusy = true;
        render();
        try {
          ui.aiCalendarResult = await aiService.deduceCalendar({ requirement: ui.aiCalendarReq, mode: ui.aiCalendarMode });
          if (!ui.aiCalendarResult) notify('warning', 'AI 未返回有效历法 JSON');
        } finally {
          ui.aiBusy = false;
          render();
        }
        return;
      }
      if (action === 'apply-ai-calendar') {
        if (!ui.aiCalendarResult) return;
        const cr = ui.aiCalendarResult;
        if (cr.mode === 'append') {
          const added = await store.appendCustomCalendarMonths(cr.months);
          injector.syncPrompts();
          ui.aiCalendarResult = null;
          ui.aiOpen = false;
          notify('success', `已在当前历法末尾追加 ${added} 个新阶段`);
          render();
          return;
        }
        await store.applyCustomCalendar({
          title: cr.title,
          era: cr.era,
          currentYear: cr.currentYear,
          months: cr.months,
          weekdayCycle: cr.weekdayCycle,
          weekdays: cr.weekdays,
        }, cr.title);
        injector.syncPrompts();
        ui.aiCalendarResult = null;
        ui.aiOpen = false;
        ui.monthOffset = 0;
        ui.selectedDay = null;
        notify('success', `已应用自定义历法「${cr.title}」`);
        render();
        return;
      }
    } catch (err) {
      notify('error', err?.message || String(err));
    }
  }, { signal: rootAbort.signal });

  // 下拉选择与勾选变化：切到「自定义 API」立即展开，所有设置开关/下拉即时持久化防丢失
  root.addEventListener('change', async e => {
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
    const wIdx = e.target.getAttribute('data-ai-plan-weather-idx');
    if (wIdx != null && ui.aiPlanWeathers[Number(wIdx)]) {
      ui.aiPlanWeathers[Number(wIdx)].selected = Boolean(e.target.checked);
      return;
    }
    const id = e.target.id;
    if (id === 'stc-ai-channel') {
      ui.selectedChannelKey = e.target.value;
      if (e.target.value !== '__custom__') {
        store.updateAiConfig({ channelKey: e.target.value }).catch(() => {});
      }
      render();
      return;
    }
    if (id === 'stc-prompt-select') {
      ui.aiPromptKey = e.target.value || 'festival';
      render();
      return;
    }
    if (id === 'stc-ai-cal-mode') {
      ui.aiCalendarMode = e.target.value || 'replace';
      render();
      return;
    }

    // 即时持久化：上下文自动注入开关与深度/位置（不重绘防跳顶）
    if (['stc-inj-cal', 'stc-inj-workday', 'stc-inj-weather', 'stc-inj-depth', 'stc-inj-pos'].includes(id)) {
      const patch = {};
      if (id === 'stc-inj-cal') patch.injectCalendar = Boolean(e.target.checked);
      if (id === 'stc-inj-workday') patch.injectWorkday = Boolean(e.target.checked);
      if (id === 'stc-inj-weather') patch.injectWeather = Boolean(e.target.checked);
      if (id === 'stc-inj-depth') patch.depth = Math.max(0, Math.min(20, Number(e.target.value ?? 1)));
      if (id === 'stc-inj-pos') patch.position = Number(e.target.value ?? 1);
      const saveP = store.updateInjectConfig(patch);
      injector.syncPrompts();
      await saveP;
      return;
    }

    // 即时持久化：AI 推演携带上下文开关与前文楼层数
    if (['stc-ctx-wi', 'stc-ctx-bbs', 'stc-ctx-floors'].includes(id)) {
      const ctxPatch = {};
      if (id === 'stc-ctx-wi') ctxPatch.includeWorldInfo = Boolean(e.target.checked);
      if (id === 'stc-ctx-bbs') ctxPatch.includeBaiBaiHistory = Boolean(e.target.checked);
      if (id === 'stc-ctx-floors') ctxPatch.recentFloors = Math.max(0, Math.min(50, Number(e.target.value ?? 10)));
      await store.updateAiConfig({ context: ctxPatch });
      return;
    }

    // 即时持久化：天气基础开关与文风
    if (['stc-we-enabled', 'stc-we-solar', 'stc-we-era'].includes(id)) {
      const wePatch = {};
      if (id === 'stc-we-enabled') wePatch.enabled = Boolean(e.target.checked);
      if (id === 'stc-we-solar') wePatch.solarTermsEnabled = Boolean(e.target.checked);
      if (id === 'stc-we-era') wePatch.worldEra = e.target.value || 'auto';
      const saveP = store.updateWeatherConfig(wePatch);
      injector.syncPrompts();
      await saveP;
      return;
    }

    // 即时持久化：作息开关与重合策略
    if (['stc-w-enabled', 'stc-w-overlap'].includes(id)) {
      const cur = store.getCurrentCalendar().workdayConfig || defaultWorkdayConfig();
      const next = { ...cur };
      if (id === 'stc-w-enabled') next.enabled = Boolean(e.target.checked);
      if (id === 'stc-w-overlap') next.holidayOverlapStrategy = e.target.value || 'festival_overrides';
      const saveP = store.updateWorkdayConfig(next);
      injector.syncPrompts();
      await saveP;
    }
  }, { signal: rootAbort.signal });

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
      notify('success', '已保存');
      render();
    } catch (err) {
      notify('error', err?.message || String(err));
    }
  }, { signal: rootAbort.signal });

  doc.addEventListener('keydown', e => {
    if (!ui.open || e.key !== 'Escape') return;
    if (ui.confirmModal) { ui.confirmModal = null; render(); return; }
    if (ui.previewOpen) { ui.previewOpen = false; render(); return; }
    if (ui.weatherModalOpen) { ui.weatherModalOpen = false; render(); return; }
    if (ui.settingsOpen) { ui.settingsOpen = false; ui.selectedChannelKey = null; render(); return; }
    if (ui.aiOpen) { ui.aiOpen = false; render(); return; }
    close();
  }, { signal: rootAbort.signal });

  return { open, close, toggle, render, isOpen: () => ui.open };
}
