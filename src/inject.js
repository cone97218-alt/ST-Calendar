// 对话上下文自动注入与下一轮注入预览：通过 ST 原生 setExtensionPrompt 注入日历线索、作息与天气提示

function createPromptInjector({ store, calendarReader }) {
  function buildPreviewData() {
    const cfg = store.getGlobal().injectConfig || {};
    const depth = Number.isFinite(Number(cfg.depth)) ? Number(cfg.depth) : 1;
    const position = Number.isFinite(Number(cfg.position)) ? Number(cfg.position) : 1;
    const msgs = getChatMessages();
    const timeInfo = readPhoneTime(msgs);

    // 1. 日历线索
    let calText = '';
    if (cfg.injectCalendar) {
      try {
        const calCtx = calendarReader.context('');
        if (Array.isArray(calCtx?.events) && calCtx.events.length) {
          const lines = calCtx.events
            .map(e => resolveRandomMacros(formatCalendarEventPromptLine(e), { seed: `${timeInfo?.date || ''}_${e.id || e.name}` }))
            .filter(Boolean);
          if (lines.length) calText = `[日历线索：\n${lines.join('\n')}\n]`;
        }
      } catch {}
    }

    // 2. 作息/节假日提示
    let workdayText = '';
    if (cfg.injectWorkday) {
      try {
        const w = calendarReader.workdayPrompt();
        if (w?.prompt) workdayText = `[作息与节假日：\n${w.prompt}\n]`;
      } catch {}
    }

    // 3. 环境天气提示
    let weatherText = '';
    if (cfg.injectWeather) {
      try {
        const we = calendarReader.weatherPrompt();
        if (we?.prompt) weatherText = `[当前环境天气：\n${we.prompt}\n]`;
      } catch {}
    }

    const combined = [calText, workdayText, weatherText].filter(Boolean).join('\n\n');

    return {
      depth,
      position,
      positionLabel: position === 0 ? '主提示词后' : `聊天内 @ Depth ${depth}`,
      storyTime: [timeInfo?.date, timeInfo?.weekday, timeInfo?.time].filter(Boolean).join(' '),
      timeSource: timeInfo?.sourceLabel || (timeInfo?.source === 'story' ? '剧情时间' : '现实兜底'),
      sections: [
        { key: 'calendar', title: '日历线索', enabled: Boolean(cfg.injectCalendar), text: calText },
        { key: 'workday', title: '作息与节假日', enabled: Boolean(cfg.injectWorkday), text: workdayText },
        { key: 'weather', title: '环境天气与节气', enabled: Boolean(cfg.injectWeather), text: weatherText },
      ],
      calText,
      workdayText,
      weatherText,
      combined,
    };
  }

  function syncPrompts() {
    const ctx = getStContext();
    if (!ctx || typeof ctx.setExtensionPrompt !== 'function') return;

    const data = buildPreviewData();
    ctx.setExtensionPrompt(PROMPT_KEY_CALENDAR, data.calText, data.position, data.depth);
    ctx.setExtensionPrompt(PROMPT_KEY_WORKDAY, data.workdayText, data.position, data.depth);
    ctx.setExtensionPrompt(PROMPT_KEY_WEATHER, data.weatherText, data.position, data.depth);
  }

  function bindEvents() {
    const ctx = getStContext();
    const es = ctx?.eventSource;
    const ev = ctx?.event_types || {};
    if (!es || typeof es.on !== 'function') return;

    const onChatChanged = async () => {
      await store.syncCharacter();
      syncPrompts();
    };
    const onMessageChanged = () => {
      syncPrompts();
    };

    const chatEvents = [ev.CHAT_CHANGED].filter(Boolean);
    const msgEvents = [
      ev.MESSAGE_RECEIVED,
      ev.MESSAGE_SENT,
      ev.MESSAGE_SWIPED,
      ev.MESSAGE_EDITED,
      ev.MESSAGE_DELETED,
      ev.GENERATION_STARTED,
    ].filter(Boolean);

    chatEvents.forEach(name => es.on(name, onChatChanged));
    msgEvents.forEach(name => es.on(name, onMessageChanged));

    onDispose(() => {
      if (typeof es.removeListener === 'function') {
        chatEvents.forEach(name => es.removeListener(name, onChatChanged));
        msgEvents.forEach(name => es.removeListener(name, onMessageChanged));
      } else if (typeof es.off === 'function') {
        chatEvents.forEach(name => es.off(name, onChatChanged));
        msgEvents.forEach(name => es.off(name, onMessageChanged));
      }
    });
  }

  return {
    getPreview: buildPreviewData,
    syncPrompts,
    bindEvents,
  };
}
