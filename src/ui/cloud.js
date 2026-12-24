// 雲端功能的前端：打後端 API、記住同步進度、背景同步存檔與排行榜成績。
// 後端沒部署（本機預覽、還沒設定 Cloudflare）時一律安靜失敗，遊戲照常用 localStorage 玩。

import { CLOUD } from "../data/config.js";

// { uid, base, fp, sent }：base = 上次跟雲端同步時的版本號；fp = 那份存檔的指紋；sent = 送出去但還沒收到回覆的存檔指紋
const META_KEY = "zhushen-cloud-meta";
const GUEST_KEY = "zhushen-guest"; // 玩家選過「訪客模式」就不再每次跳封面

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* 瀏覽器不給用 localStorage 就算了 */
  }
};

export const getMeta = () => {
  try {
    return JSON.parse(read(META_KEY) ?? "null");
  } catch {
    return null;
  }
};
export const setMeta = (uid, base, fp) => write(META_KEY, JSON.stringify({ uid, base, fp }));
export const clearMeta = () => write(META_KEY, null);
export const isGuest = () => read(GUEST_KEY) === "1";
export const setGuest = (on) => write(GUEST_KEY, on ? "1" : null);

/** 存檔內容的指紋（FNV-1a）：只用來分辨「這兩份是不是同一份」 */
export function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}-${(h >>> 0).toString(16)}`;
}

/** 送出存檔前先記下指紋：關頁時常常收不到回覆，下次才認得出雲端那份是自己傳的 */
function markSent(uid, fp) {
  const mine = getMeta()?.uid === uid ? getMeta() : { uid, base: null };
  write(META_KEY, JSON.stringify({ ...mine, sent: [...(mine.sent ?? []), fp].slice(-3) }));
}

/** 雲端版本號對不上時：如果雲端那份其實是這台裝置自己傳的，就認回來（回傳 true），不用問玩家 */
export async function adoptOwnUpload(uid) {
  const mine = getMeta();
  if (mine?.uid !== uid || !mine.sent?.length) return false;
  const r = await fetchCloudSave(false);
  if (!r.ok || !r.save) return false;
  const fp = fingerprint(r.save.data);
  if (!mine.sent.includes(fp)) return false;
  setMeta(uid, r.save.updatedAt, fp);
  return true;
}

/** 打後端：永遠不丟例外。回傳 { ok, status, data }，網路不通 status = 0 */
async function api(path, { method = "GET", body, timeoutMs = 15000, keepalive = false } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
      keepalive,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* 不是 JSON（例如靜態伺服器回的 404 頁面）= 這裡沒有後端 */
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

export const LOGIN_URL = "/api/auth/google/login";

/** 問後端「我是誰」。available = 這個網站有雲端後端；loginReady = Google 憑證已設定好；user = 目前登入的人（沒登入是 null） */
export async function loadMe() {
  const r = await api("/api/me", { timeoutMs: CLOUD.meTimeoutMs });
  if (!r.ok || !r.data || !("user" in r.data)) return { available: false, loginReady: false, user: null };
  return { available: true, loginReady: r.data.loginReady !== false, user: r.data.user }; // loginReady：後台已填好 Google 憑證
}

export const fetchCloudSave = async (metaOnly = false) => {
  const r = await api(`/api/save${metaOnly ? "?meta=1" : ""}`);
  return r.ok ? { ok: true, save: r.data?.save ?? null } : { ok: false };
};
// 瀏覽器規定：頁面關掉後還要送完的請求（keepalive）內容不能超過 64 KB，太大的存檔只能用一般請求
const KEEPALIVE_MAX = 60_000;
export const pushSave = (data, baseUpdatedAt, force = false) => {
  const body = { data, baseUpdatedAt, force };
  const keepalive = new TextEncoder().encode(JSON.stringify(body)).length <= KEEPALIVE_MAX;
  return api("/api/save", { method: "PUT", body, keepalive });
};
export const pushScore = (payload) => api("/api/score", { method: "PUT", body: payload });
export const setHidden = (hidden) => api("/api/settings", { method: "PUT", body: { hidden } });
export const logout = () => api("/api/logout", { method: "POST", body: {} });
export const fetchBoard = async (board) => {
  const r = await api(`/api/leaderboard?board=${encodeURIComponent(board)}`);
  return r.ok ? { ok: true, ...r.data } : { ok: false };
};

/**
 * 背景同步器：存檔後排程上傳，最快每 CLOUD.saveIntervalMs 一次。
 * 遇到版本衝突（409）就停止自動上傳，呼叫 onConflict 讓玩家決定。
 */
export function createSyncer({ getUser, getScorePayload, onConflict }) {
  const syncer = {
    status: "idle", // idle 尚未同步／syncing／ok／error／conflict／off 沒登入
    lastOkAt: null,
    blocked: false, // 衝突未解決：不自動上傳
    _json: null,
    _timer: null,
    _dirty: false, // 有還沒成功傳上去的進度
    _okJson: null, // 最後一次傳成功的內容：一樣就不重傳
    _queue: Promise.resolve(), // 一次只傳一份，免得兩個請求用同一個版本號互撞
    _lastPushAt: 0,
    _lastScoreAt: 0,
    _listeners: new Set(),
    onChange(fn) {
      this._listeners.add(fn);
    },
    _set(status) {
      this.status = status;
      for (const fn of this._listeners) fn(status);
    },
    /** 每次本機存檔後呼叫 */
    notifySaved(json) {
      this._json = json;
      this._dirty = json !== this._okJson;
      if (!this._dirty || !getUser() || this.blocked || this._timer) return;
      const wait = Math.max(0, this._lastPushAt + CLOUD.saveIntervalMs - Date.now());
      this._timer = setTimeout(() => {
        this._timer = null;
        this.pushNow();
      }, wait);
    },
    /** 立刻上傳（設定裡的「立即同步」、剛選好「用本機覆蓋雲端」）。force = 玩家已確認要蓋掉雲端 */
    pushNow(options) {
      const run = () => this._push(options);
      this._queue = this._queue.then(run, run);
      return this._queue;
    },
    /** 切到別的分頁、縮小視窗、關頁時：有沒傳的進度就不等排程，馬上傳 */
    flush() {
      if (this._dirty && getUser() && !this.blocked) this.pushNow();
    },
    /** 這個分頁不再負責存檔（遊戲在別的分頁開著） */
    stop() {
      this.blocked = true;
      clearTimeout(this._timer);
      this._timer = null;
    },
    async _push({ force = false } = {}) {
      clearTimeout(this._timer);
      this._timer = null;
      const user = getUser();
      if (!user || !this._json || (this.blocked && !force)) return false;
      this._set("syncing");
      this._lastPushAt = Date.now();
      const json = this._json;
      const fp = fingerprint(json);
      const send = () => {
        const base = getMeta()?.uid === user.id ? getMeta().base : null;
        markSent(user.id, fp);
        return pushSave(json, base, force);
      };
      let r = await send();
      if (r.status === 409 && (await adoptOwnUpload(user.id))) r = await send(); // 撞到的是自己上一次的上傳：接著傳
      if (r.ok) {
        setMeta(user.id, r.data.updatedAt, fp);
        this._okJson = json;
        this._dirty = this._json !== json;
        this.blocked = false;
        this.lastOkAt = Date.now();
        this._set("ok");
        if (Date.now() - this._lastScoreAt >= CLOUD.scoreIntervalMs) {
          this._lastScoreAt = Date.now();
          pushScore(getScorePayload());
        }
        return true;
      }
      if (r.status === 409) {
        this.blocked = true;
        this._set("conflict");
        onConflict();
      } else {
        this._set("error");
      }
      return false;
    },
  };
  return syncer;
}
