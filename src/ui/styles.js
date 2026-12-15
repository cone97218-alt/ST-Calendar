// SmartTheme 自适应精进样式：极简无杂音、防透底、手机端 100dvh 锁死、屏蔽 ST 复选框伪元素

function injectCalendarStyles() {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#${ROOT_ID} {
  --stc-bg: rgb(from var(--SmartThemeChatTintColor, #18191e) r g b / 0.96);
  --stc-surface: color-mix(in srgb, var(--SmartThemeBodyColor, #e5e7eb) 6%, transparent);
  --stc-surface-2: color-mix(in srgb, var(--SmartThemeBodyColor, #e5e7eb) 11%, transparent);
  --stc-border: color-mix(in srgb, var(--SmartThemeBorderColor, #6b7280) 32%, transparent);
  --stc-text: var(--SmartThemeBodyColor, #e5e7eb);
  --stc-muted: color-mix(in srgb, var(--SmartThemeBodyColor, #e5e7eb) 56%, transparent);
  --stc-accent: var(--SmartThemeQuoteColor, #c89b6d);
  --stc-danger: #e05d5d;
  --stc-festival: #d97757;
  --stc-anniversary: #c46fa0;
  --stc-todo: #5a9bd5;
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100dvh !important;
  z-index: 2147482000 !important;
  display: none;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.56);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  padding: env(safe-area-inset-top, 12px) 12px env(safe-area-inset-bottom, 12px) 12px;
  box-sizing: border-box;
  font-family: var(--mainFontFamily, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  color: var(--stc-text);
  opacity: 0;
  transition: opacity 0.16s ease;
}

#${ROOT_ID}.is-open {
  display: flex;
  opacity: 1;
}

#${ROOT_ID} * {
  box-sizing: border-box;
}

#${ROOT_ID} input[type="checkbox"]::before,
#${ROOT_ID} input[type="checkbox"]:checked::before {
  content: none !important;
  display: none !important;
}

.stc-shell {
  width: min(520px, 100%);
  max-height: min(86dvh, 760px);
  background: var(--stc-bg);
  border: 1px solid var(--stc-border);
  border-radius: 18px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}

@media (max-width: 720px) {
  #${ROOT_ID} {
    padding: 0;
  }
  .stc-shell {
    width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
    border: none;
    padding-top: env(safe-area-inset-top, 0px);
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
}

.stc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid var(--stc-border);
  flex-shrink: 0;
  gap: 8px;
}

.stc-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.stc-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stc-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.stc-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: var(--stc-surface);
  color: var(--stc-text);
  cursor: pointer;
  padding: 0;
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.12s ease;
}
.stc-icon-btn:hover {
  background: var(--stc-surface-2);
  border-color: var(--stc-border);
}
.stc-icon-btn:active {
  transform: scale(0.95);
}
.stc-icon-btn.is-sm {
  width: 28px;
  height: 28px;
  border-radius: 8px;
}
.stc-icon-btn.is-danger {
  color: var(--stc-danger);
}
.stc-icon-btn.is-spinning svg {
  animation: stc-spin 0.8s linear infinite;
}
@keyframes stc-spin {
  to { transform: rotate(360deg); }
}

.stc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 7px 14px;
  border-radius: 9px;
  border: 1px solid var(--stc-border);
  background: var(--stc-surface);
  color: var(--stc-text);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, opacity 0.14s ease;
}
.stc-btn:hover {
  background: var(--stc-surface-2);
}
.stc-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.stc-btn-primary {
  background: var(--stc-accent);
  border-color: var(--stc-accent);
  color: #fff;
}
.stc-btn-primary:hover {
  opacity: 0.9;
  background: var(--stc-accent);
}
.stc-btn-danger {
  color: var(--stc-danger);
  border-color: color-mix(in srgb, var(--stc-danger) 42%, transparent);
}
.stc-btn-sm {
  padding: 5px 10px;
  font-size: 12px;
}

.stc-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px 22px;
  scrollbar-width: none;
}
.stc-body::-webkit-scrollbar {
  display: none;
}

.stc-month-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.stc-month-center {
  text-align: center;
}
.stc-month-center small {
  display: block;
  font-size: 11px;
  color: var(--stc-muted);
}
.stc-month-center h2 {
  margin: 1px 0 0;
  font-size: 18px;
  font-weight: 650;
}

.stc-grid {
  display: grid;
  grid-template-columns: repeat(var(--stc-cols, 7), minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 14px;
}
.stc-weekday {
  text-align: center;
  font-size: 11.5px;
  color: var(--stc-muted);
  padding: 4px 0;
  font-weight: 500;
}
.stc-day {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  border-radius: 10px;
  border: 1px solid transparent;
  background: var(--stc-surface);
  color: var(--stc-text);
  font-size: 13px;
  cursor: pointer;
  padding: 4px 2px;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.stc-day:hover {
  background: var(--stc-surface-2);
}
.stc-day.is-today {
  border-color: var(--stc-accent);
  font-weight: 700;
}
.stc-day.is-selected {
  background: var(--stc-accent);
  color: #fff;
  border-color: var(--stc-accent);
}
.stc-dots {
  display: flex;
  gap: 3px;
  margin-top: 3px;
  min-height: 5px;
}
.stc-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  display: inline-block;
}
.stc-dot.festival { background: var(--stc-festival); }
.stc-dot.anniversary { background: var(--stc-anniversary); }
.stc-dot.todo { background: var(--stc-todo); }
.stc-day.is-selected .stc-dot { background: #fff; }

.stc-detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 0 8px;
  border-top: 1px solid var(--stc-border);
}
.stc-detail-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.stc-detail-date {
  font-size: 14px;
  font-weight: 600;
}
.stc-weather-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--stc-border);
  background: var(--stc-surface);
  color: var(--stc-text);
  font-size: 12px;
  cursor: pointer;
}
.stc-weather-pill:hover {
  background: var(--stc-surface-2);
}

.stc-events {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}
.stc-empty {
  text-align: center;
  font-size: 12.5px;
  color: var(--stc-muted);
  padding: 20px 10px;
  background: var(--stc-surface);
  border-radius: 12px;
}
.stc-event {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--stc-surface);
  border: 1px solid var(--stc-border);
}
.stc-event.is-done {
  opacity: 0.58;
}
.stc-event.is-done h3 {
  text-decoration: line-through;
}
.stc-event-bar {
  width: 3.5px;
  border-radius: 4px;
  flex-shrink: 0;
  background: var(--stc-accent);
}
.stc-event.festival .stc-event-bar { background: var(--stc-festival); }
.stc-event.anniversary .stc-event-bar { background: var(--stc-anniversary); }
.stc-event.todo .stc-event-bar { background: var(--stc-todo); }

.stc-event-body {
  flex: 1;
  min-width: 0;
}
.stc-event-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.stc-event-top h3 {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  word-break: break-word;
}
.stc-event-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.stc-tag {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--stc-surface-2);
  color: var(--stc-muted);
}
.stc-event-date {
  display: block;
  font-size: 11.5px;
  color: var(--stc-muted);
  margin-top: 2px;
}
.stc-event-note {
  margin: 5px 0 0;
  font-size: 12.5px;
  line-height: 1.45;
  opacity: 0.9;
}

.stc-card {
  background: var(--stc-surface);
  border: 1px solid var(--stc-border);
  border-radius: 12px;
  padding: 12px;
  margin-bottom: 10px;
}
.stc-label {
  display: block;
  font-size: 12px;
  color: var(--stc-muted);
  margin: 8px 0 4px;
}
.stc-input,
.stc-select,
.stc-textarea {
  width: 100%;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--stc-border);
  background: color-mix(in srgb, var(--stc-bg) 82%, #000 18%);
  color: var(--stc-text);
  font-size: 13px;
  font-family: inherit;
  outline: none;
}
.stc-input:focus,
.stc-select:focus,
.stc-textarea:focus {
  border-color: var(--stc-accent);
}
.stc-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  gap: 8px;
}
.stc-row-flex {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.stc-switch {
  width: 18px;
  height: 18px;
  accent-color: var(--stc-accent);
  cursor: pointer;
  flex-shrink: 0;
}

.stc-submodal-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.56);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  z-index: 20;
}
.stc-submodal {
  width: min(460px, 100%);
  max-height: 92%;
  background: var(--stc-bg);
  border: 1px solid var(--stc-border);
  border-radius: 16px;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.stc-submodal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--stc-border);
}
.stc-submodal-body {
  padding: 12px 14px 16px;
  overflow-y: auto;
  flex: 1;
  scrollbar-width: none;
}
.stc-submodal-body::-webkit-scrollbar {
  display: none;
}

.stc-tabs {
  display: flex;
  gap: 3px;
  overflow-x: auto;
  scrollbar-width: none;
}
.stc-tabs::-webkit-scrollbar {
  display: none;
}
.stc-tab {
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--stc-muted);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.stc-tab.is-active {
  background: var(--stc-surface-2);
  border-color: var(--stc-border);
  color: var(--stc-text);
}

.stc-pill-group {
  display: flex;
  gap: 4px;
}
.stc-day-pill {
  flex: 1;
  min-width: 0;
  padding: 7px 0;
  border-radius: 8px;
  border: 1px solid var(--stc-border);
  background: var(--stc-surface);
  color: var(--stc-text);
  font-size: 12px;
  cursor: pointer;
  text-align: center;
}
.stc-day-pill.is-active {
  background: var(--stc-accent);
  border-color: var(--stc-accent);
  color: #fff;
}

.stc-ai-item {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 10px;
  border-radius: 10px;
  background: var(--stc-surface);
  border: 1px solid var(--stc-border);
  margin-top: 8px;
}
.stc-ai-item-info {
  flex: 1;
  min-width: 0;
}
.stc-ai-item-info p {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--stc-muted);
}

.stc-divider {
  margin: 12px 0;
  border: none;
  border-top: 1px dashed var(--stc-border);
}
.stc-hint {
  font-size: 11.5px;
  color: var(--stc-muted);
  line-height: 1.45;
}

/* 浮动主题切换条 */
.stc-theme-bar {
  display: flex;
  gap: 6px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--stc-border);
  background: var(--stc-surface);
  overflow-x: auto;
  scrollbar-width: none;
  flex-shrink: 0;
}
.stc-theme-bar::-webkit-scrollbar {
  display: none;
}
.stc-theme-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--stc-border);
  background: var(--stc-bg);
  color: var(--stc-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.14s ease, transform 0.12s ease;
}
.stc-theme-chip.is-active {
  border-color: var(--stc-accent);
  box-shadow: 0 0 0 1px var(--stc-accent);
}
.stc-theme-swatch {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 1px solid rgba(128, 128, 128, 0.35);
  flex-shrink: 0;
}

/* 主题 2：手账纸韵 (paper) */
#${ROOT_ID}[data-theme="paper"] {
  --stc-bg: #f6f1e7;
  --stc-surface: #efe8da;
  --stc-surface-2: #e5dcc9;
  --stc-border: #d5c8b0;
  --stc-text: #3a3026;
  --stc-muted: #7c6d5c;
  --stc-accent: #a65d37;
  --stc-danger: #b84239;
  --stc-festival: #c45435;
  --stc-anniversary: #9c4a6a;
  --stc-todo: #457369;
}
#${ROOT_ID}[data-theme="paper"] .stc-shell {
  box-shadow: 0 24px 60px rgba(42, 30, 18, 0.32);
}
#${ROOT_ID}[data-theme="paper"] .stc-title,
#${ROOT_ID}[data-theme="paper"] .stc-month-center h2 {
  font-family: Georgia, "Songti SC", "Noto Serif SC", serif;
  letter-spacing: 0.04em;
}
#${ROOT_ID}[data-theme="paper"] .stc-input,
#${ROOT_ID}[data-theme="paper"] .stc-select,
#${ROOT_ID}[data-theme="paper"] .stc-textarea {
  background: #fbf8f2;
  color: #3a3026;
}
#${ROOT_ID}[data-theme="paper"] .stc-day {
  border-radius: 6px;
}

/* 主题 3：夜空琉璃 (midnight) */
#${ROOT_ID}[data-theme="midnight"] {
  --stc-bg: #111520;
  --stc-surface: rgba(148, 168, 214, 0.08);
  --stc-surface-2: rgba(148, 168, 214, 0.15);
  --stc-border: rgba(148, 168, 214, 0.22);
  --stc-text: #e6ecf8;
  --stc-muted: #8b9bb8;
  --stc-accent: #6d92f7;
  --stc-danger: #f06d75;
  --stc-festival: #f2a365;
  --stc-anniversary: #c77dff;
  --stc-todo: #56cfe1;
}
#${ROOT_ID}[data-theme="midnight"] .stc-header {
  background: linear-gradient(180deg, rgba(109, 146, 247, 0.14) 0%, rgba(17, 21, 32, 0) 100%);
}
#${ROOT_ID}[data-theme="midnight"] .stc-input,
#${ROOT_ID}[data-theme="midnight"] .stc-select,
#${ROOT_ID}[data-theme="midnight"] .stc-textarea {
  background: #0b0e16;
  color: #e6ecf8;
}
#${ROOT_ID}[data-theme="midnight"] .stc-day.is-today {
  box-shadow: inset 0 0 0 1px rgba(109, 146, 247, 0.55);
}

/* 主题 4：青瓷水墨 (ink) */
#${ROOT_ID}[data-theme="ink"] {
  --stc-bg: #eef3f0;
  --stc-surface: #e3ece7;
  --stc-surface-2: #d6e3dc;
  --stc-border: #bfd1c7;
  --stc-text: #1f2e29;
  --stc-muted: #5a7269;
  --stc-accent: #3d7a6c;
  --stc-danger: #b5443a;
  --stc-festival: #b84b39;
  --stc-anniversary: #7d5c8c;
  --stc-todo: #3b6f8a;
}
#${ROOT_ID}[data-theme="ink"] .stc-title,
#${ROOT_ID}[data-theme="ink"] .stc-month-center h2 {
  font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif;
  letter-spacing: 0.08em;
}
#${ROOT_ID}[data-theme="ink"] .stc-input,
#${ROOT_ID}[data-theme="ink"] .stc-select,
#${ROOT_ID}[data-theme="ink"] .stc-textarea {
  background: #f6faf8;
  color: #1f2e29;
}
#${ROOT_ID}[data-theme="ink"] .stc-day.is-selected {
  background: #b84b39;
  border-color: #b84b39;
  border-radius: 6px;
}

/* 主题 5：落樱薄雾 (sakura) */
#${ROOT_ID}[data-theme="sakura"] {
  --stc-bg: #fdf5f7;
  --stc-surface: #f7e9ed;
  --stc-surface-2: #f0dce2;
  --stc-border: #e5c6d0;
  --stc-text: #462b34;
  --stc-muted: #8f6876;
  --stc-accent: #d46a8c;
  --stc-danger: #cf4a5f;
  --stc-festival: #e07a5f;
  --stc-anniversary: #d46a8c;
  --stc-todo: #6c8ebf;
}
#${ROOT_ID}[data-theme="sakura"] .stc-input,
#${ROOT_ID}[data-theme="sakura"] .stc-select,
#${ROOT_ID}[data-theme="sakura"] .stc-textarea {
  background: #fffafb;
  color: #462b34;
}
#${ROOT_ID}[data-theme="sakura"] .stc-day,
#${ROOT_ID}[data-theme="sakura"] .stc-icon-btn {
  border-radius: 12px;
}
`;
  doc.head.appendChild(style);
}
