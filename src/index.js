// ST-Calendar 主入口

async function bootstrap() {
  const store = createCalendarStore();
  await store.init();

  const calendarReader = createCalendarReader({ store });
  const aiService = createCalendarAiService({ store });
  const injector = createPromptInjector({ store, calendarReader });
  const panel = createCalendarPanel({ store, calendarReader, aiService, injector });

  injector.bindEvents();
  injector.syncPrompts();

  mountMagicWandEntry(() => panel.toggle());

  // 暴露跨脚本公共接口（方便与其他酒馆脚本联动）
  const publicApi = {
    version: BUILD_HASH,
    open: () => panel.open(),
    close: () => panel.close(),
    toggle: () => panel.toggle(),
    getMonth: (offset = 0) => calendarReader.month(offset),
    getCalendarContext: (query = '') => calendarReader.context(query),
    getWeather: () => calendarReader.weatherPrompt(),
    getWorkdayPrompt: () => calendarReader.workdayPrompt(),
    getInjectPreview: () => injector.getPreview(),
    syncPrompts: () => injector.syncPrompts(),
  };

  host.STCalendar = publicApi;
  onDispose(() => {
    if (host.STCalendar === publicApi) delete host.STCalendar;
  });

  // 向 ST-API 自注册并双向同步路由
  const reg = (host.__STAPI_CONSUMERS__ ||= {});
  const stApiEntry = {
    id: 'calendar',
    name: '剧情日历',
    desc: '节日 · 日程 · 天气 · 历法推演',
    icon: 'fa-calendar-days',
    order: 40,
    getRoute: () => {
      const cfg = store.getGlobal().aiConfig || {};
      return { profileId: String(cfg.channelKey || '').trim(), model: String(cfg.model || '').trim() };
    },
    onRouteChange: (next) => {
      store.updateAiConfig({
        channelKey: typeof next?.profileId === 'string' ? next.profileId.trim() : '',
        model: typeof next?.model === 'string' ? next.model.trim() : '',
      }, { fromStApi: true }).then(() => panel.render?.()).catch(() => {});
    },
  };
  reg.calendar = stApiEntry;
  try { host.dispatchEvent(new CustomEvent('stapi:consumers-changed')); } catch {}
  onDispose(() => {
    if (host.__STAPI_CONSUMERS__?.calendar === stApiEntry) {
      delete host.__STAPI_CONSUMERS__.calendar;
      try { host.dispatchEvent(new CustomEvent('stapi:consumers-changed')); } catch {}
    }
  });

  if (host.__ST_CALENDAR_REOPEN__) {
    delete host.__ST_CALENDAR_REOPEN__;
    panel.open();
  }

  console.log(`[ST-Calendar] Loaded (build ${BUILD_HASH})`);
}

bootstrap().catch(err => {
  console.error('[ST-Calendar] Bootstrap failed:', err);
  notify('error', `剧情日历初始化失败：${err?.message || err}`);
});
