// 对话上下文自动注入：通过 ST 原生 setExtensionPrompt 注入日历线索、作息与天气提示

function createPromptInjector({ store, calendarReader }) {
  function syncPrompts() {
    const ctx = getStContext();
    if (!ctx || typeof ctx.setExtensionPrompt !== 'function') return;

    const cfg = store.getGlobal().injectConfig || {};
    const depth = Number.isFinite(Number(cfg.depth)) ? Number(cfg.depth) : 1;
    const position = Number.isFinite(Number(cfg.position)) ? Number(cfg.position) : 1;

    // 1. 日历线索
    let calText = '';
    if (cfg.injectCalendar) {
      try {
        const calCtx = calendarReader.context('');
        if (Array.isArray(calCtx?.events) && calCtx.events.length) {
          const lines = calCtx.events.map(e => formatCalendarEventPromptLine(e)).filter(Boolean);
          if (lines.length) calText = `[日历线索：\n${lines.join('\n')}\n]`;
        }
      } catch {}
    }
    ctx.setExtensionPrompt(PROMPT_KEY_CALENDAR, calText, position, depth);

    // 2. 作息/节假日提示
    let workdayText = '';
    if (cfg.injectWorkday) {
      try {
        const w = calendarReader.workdayPrompt();
        if (w?.prompt) workdayText = `[作息与节假日：\n${w.prompt}\n]`;
      } catch {}
    }
    ctx.setExtensionPrompt(PROMPT_KEY_WORKDAY, workdayText, position, depth);

    // 3. 环境天气提示
    let weatherText = '';
    if (cfg.injectWeather) {
      try {
        const we = calendarReader.weatherPrompt();
        if (we?.prompt) weatherText = `[当前环境天气：\n${we.prompt}\n]`;
      } catch {}
    }
    ctx.setExtensionPrompt(PROMPT_KEY_WEATHER, weatherText, position, depth);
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
    syncPrompts,
    bindEvents,
  };
}
