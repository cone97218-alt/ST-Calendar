// 手机端友好的一键原地热更新（配合 loader.js 的 IndexedDB 缓存）

const LOADER_IDB_NAME = 'st_calendar_loader_db';
const LOADER_IDB_STORE = 'kv';

function openLoaderCacheDB() {
  return new Promise((resolve, reject) => {
    try {
      const idb = host.indexedDB || window.indexedDB;
      if (!idb) return reject(new Error('IndexedDB unavailable'));
      const req = idb.open(LOADER_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(LOADER_IDB_STORE)) {
          req.result.createObjectStore(LOADER_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (e) {
      reject(e);
    }
  });
}

async function saveLoaderCache(code, hash) {
  try {
    const db = await openLoaderCacheDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(LOADER_IDB_STORE, 'readwrite');
      const s = tx.objectStore(LOADER_IDB_STORE);
      s.put(code, 'loader_bundle_code');
      s.put(hash, 'loader_bundle_hash');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
  try { host.localStorage?.setItem('st_calendar_loader_hash', hash); } catch {}
}

function fetchTextWithTimeout(url, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = host.setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error('timeout'));
    }, timeoutMs);
    hostFetch(url, { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then(text => {
        if (done) return;
        done = true;
        host.clearTimeout(timer);
        resolve(text);
      })
      .catch(err => {
        if (done) return;
        done = true;
        host.clearTimeout(timer);
        reject(err);
      });
  });
}

function firstFulfilledPromise(promises) {
  return new Promise((resolve, reject) => {
    let pending = promises.length;
    let firstErr = null;
    if (!pending) return reject(new Error('empty'));
    promises.forEach(p => {
      Promise.resolve(p).then(resolve, err => {
        if (!firstErr) firstErr = err;
        pending -= 1;
        if (pending === 0) reject(firstErr || new Error('all failed'));
      });
    });
  });
}

let reloadInFlight = false;

async function checkAndHotReload({ wasOpen = true, silentNoUpdate = false } = {}) {
  if (reloadInFlight) return { updated: false, busy: true };
  reloadInFlight = true;
  try {
    let sha = null;
    try {
      const raw = await fetchTextWithTimeout(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/${REPO_BRANCH}`, 4000);
      const json = JSON.parse(raw);
      if (json && typeof json.sha === 'string' && json.sha.length >= 7) sha = json.sha;
    } catch {}

    const buildUrls = (relPath) => {
      const ref = sha || REPO_BRANCH;
      const bust = sha ? '' : `?t=${Date.now()}`;
      return [
        `https://fastly.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
        `https://gcore.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
        `https://testingcf.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
        `https://cdn.jsdelivr.net/gh/${REPO_OWNER}/${REPO_NAME}@${ref}/${relPath}${bust}`,
        `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${ref}/${relPath}${bust}`,
      ];
    };

    const verRaw = await firstFulfilledPromise(buildUrls(VERSION_PATH).map(u => fetchTextWithTimeout(u, 6000)));
    const ver = JSON.parse(verRaw);
    const remoteHash = String(ver?.buildHash || '').trim();
    if (!remoteHash || remoteHash.toLowerCase() === String(BUILD_HASH).toLowerCase()) {
      if (!silentNoUpdate) notify('info', `已是最新版本 (${BUILD_HASH})`);
      return { updated: false };
    }

    const code = await firstFulfilledPromise(buildUrls(BUNDLE_PATH).map(u => fetchTextWithTimeout(u, 7000)));
    const head = String(code || '').slice(0, 240);
    const match = /ST-Calendar Bundle[^|]*\|\s*build\s+([0-9a-f]{6,40})/i.exec(head);
    if (!code || code.length < 200 || !match || match[1].toLowerCase() !== remoteHash.toLowerCase()) {
      throw new Error('远端脚本校验失败');
    }

    await saveLoaderCache(code, remoteHash);
    host.__ST_CALENDAR_REOPEN__ = Boolean(wasOpen);
    const oldHash = BUILD_HASH;
    cleanupRuntime();
    const fn = new Function(code);
    fn();
    notify('success', `已热更新：${oldHash} → ${remoteHash}`);
    return { updated: true, from: oldHash, to: remoteHash };
  } catch (err) {
    if (!silentNoUpdate) notify('warning', `检查更新失败：${err?.message || err}`);
    return { updated: false, error: err };
  } finally {
    reloadInFlight = false;
  }
}
