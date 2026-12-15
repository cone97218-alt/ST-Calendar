// ST-Calendar Remote Hot-Reload Loader (IndexedDB primary cache + SHA-pinned multi-CDN race)
(function () {
  'use strict';

  const host = (window.parent && window.parent !== window) ? window.parent : window;
  const REPO_OWNER = 'cone97218-alt';
  const REPO_NAME = 'ST-Calendar';
  const BRANCH = 'main';
  const BUNDLE_PATH = 'dist/st-calendar.bundle.js';
  const VERSION_PATH = 'dist/version.json';

  const IDB_NAME = 'st_calendar_loader_db';
  const IDB_STORE = 'kv';
  const KEY_CODE = 'loader_bundle_code';
  const KEY_HASH = 'loader_bundle_hash';
  const LS_HASH_KEY = 'st_calendar_loader_hash';

  function notify(type, msg) {
    try {
      if (host.toastr && typeof host.toastr[type] === 'function') {
        host.toastr[type](msg, '剧情日历');
      }
    } catch {}
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      try {
        const idb = host.indexedDB || window.indexedDB;
        if (!idb) return reject(new Error('IndexedDB unavailable'));
        const req = idb.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) {
        reject(e);
      }
    });
  }

  async function idbGet(key) {
    try {
      const db = await openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async function idbSet(key, val) {
    try {
      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {}
  }

  function fetchText(url, timeoutMs = 6500) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = host.setTimeout(() => {
        if (done) return;
        done = true;
        reject(new Error('timeout'));
      }, timeoutMs);
      host.fetch(url, { cache: 'no-store' })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.text();
        })
        .then((text) => {
          if (done) return;
          done = true;
          host.clearTimeout(timer);
          resolve(text);
        })
        .catch((err) => {
          if (done) return;
          done = true;
          host.clearTimeout(timer);
          reject(err);
        });
    });
  }

  function firstFulfilled(promises) {
    return new Promise((resolve, reject) => {
      let pending = promises.length;
      let firstErr = null;
      if (!pending) return reject(new Error('empty'));
      promises.forEach((p) => {
        Promise.resolve(p).then(resolve, (err) => {
          if (!firstErr) firstErr = err;
          pending -= 1;
          if (pending === 0) reject(firstErr || new Error('all failed'));
        });
      });
    });
  }

  async function resolveSha() {
    try {
      const raw = await fetchText(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/${BRANCH}`, 4000);
      const json = JSON.parse(raw);
      if (json && typeof json.sha === 'string' && json.sha.length >= 7) return json.sha;
    } catch {}
    return null;
  }

  function cdnUrls(relPath, ref) {
    const bust = ref === BRANCH ? `?t=${Date.now()}` : '';
    return [
      `https://fastly.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
      `https://gcore.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
      `https://testingcf.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
      `https://cdn.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
      `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${ref}/${relPath}${bust}`,
    ];
  }

  async function fetchRemote(relPath, sha) {
    if (sha) {
      return firstFulfilled(cdnUrls(relPath, sha).map((u) => fetchText(u, 6500)));
    }
    try {
      return await fetchText(
        `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/${relPath}?t=${Date.now()}`,
        4500
      );
    } catch {
      host.fetch(`https://purge.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${BRANCH}/${relPath}`).catch(() => {});
      return firstFulfilled(cdnUrls(relPath, BRANCH).slice(0, 4).map((u) => fetchText(u, 6500)));
    }
  }

  function runBundle(code) {
    const fn = new Function(code);
    fn();
  }

  function bundleBuildHash(code) {
    const head = String(code || '').slice(0, 240);
    const m = /ST-Calendar Bundle[^|]*\|\s*build\s+([0-9a-f]{6,40})/i.exec(head);
    return m ? m[1].toLowerCase() : '';
  }

  async function main() {
    const cachedCode = await idbGet(KEY_CODE);
    const cachedHash = (await idbGet(KEY_HASH)) || host.localStorage?.getItem(LS_HASH_KEY) || '';
    let hasRunCached = false;

    if (typeof cachedCode === 'string' && cachedCode.length > 200) {
      try {
        runBundle(cachedCode);
        hasRunCached = true;
      } catch (e) {
        console.warn('[ST-Calendar Loader] Cached bundle error:', e);
      }
    }

    try {
      const sha = await resolveSha();
      const verRaw = await fetchRemote(VERSION_PATH, sha);
      const ver = JSON.parse(verRaw);
      const remoteHash = String(ver?.buildHash || '');

      if (hasRunCached && remoteHash && remoteHash === cachedHash) {
        return;
      }

      const code = await fetchRemote(BUNDLE_PATH, sha);
      if (!code || code.length < 200 || !code.includes('STCalendar')) {
        throw new Error('远端脚本内容异常');
      }
      if (remoteHash && bundleBuildHash(code) !== remoteHash.toLowerCase()) {
        throw new Error('远端脚本与版本号不匹配');
      }

      runBundle(code);
      idbSet(KEY_CODE, code).catch(() => {});
      idbSet(KEY_HASH, remoteHash).catch(() => {});
      try { host.localStorage?.setItem(LS_HASH_KEY, remoteHash); } catch {}
    } catch (err) {
      if (!hasRunCached) {
        notify('error', `日历脚本加载失败：${err?.message || err}`);
      }
      console.warn('[ST-Calendar Loader] Remote fetch failed:', err);
    }
  }

  main();
})();
