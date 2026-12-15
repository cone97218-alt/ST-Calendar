// 魔法棒菜单（#extensionsMenu）入口挂载

function mountMagicWandEntry(onOpen) {
  function ensureEntry() {
    const menu = doc.getElementById('extensionsMenu');
    if (!menu) return false;
    if (doc.getElementById(MENU_ITEM_ID)) return true;

    const item = doc.createElement('div');
    item.id = MENU_ITEM_ID;
    item.className = 'list-group-item flex-container flexGap5 interactable';
    item.tabIndex = 0;
    item.setAttribute('role', 'button');
    item.innerHTML = `<i class="fa-solid fa-calendar-days extensionsMenuExtensionButton"></i><span>剧情日历</span>`;

    item.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      try {
        const menuEl = doc.getElementById('extensionsMenu');
        if (menuEl) menuEl.style.display = 'none';
      } catch {}
      try {
        onOpen();
      } catch (err) {
        notify('error', `打开日历失败：${err?.message || err}`);
      }
    }, { signal: rootAbort.signal });

    menu.appendChild(item);
    return true;
  }

  ensureEntry();

  // 监听 DOM 变化，防止酒馆重建 #extensionsMenu 时入口丢失
  const observer = new (host.MutationObserver || MutationObserver)(() => {
    if (!doc.getElementById(MENU_ITEM_ID) && doc.getElementById('extensionsMenu')) {
      ensureEntry();
    }
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  onDispose(() => observer.disconnect());
}
