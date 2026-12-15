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
