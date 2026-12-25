// 雲端後端測試：用 node:sqlite 假裝成 D1，跑真正的 SQL；Google 用假的 fetch 取代。
// 舊版 Node 沒有 node:sqlite 時整組跳過（不影響其他測試）。

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApp } from "../worker/app.js";
import { checkIdToken } from "../worker/auth.js";
import { anonName } from "../worker/board.js";
import { cleanScore } from "../worker/board.js";
import { b64url } from "../worker/util.js";

let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import("node:sqlite"));
} catch {}
const skip = DatabaseSync ? false : "此 Node 版本沒有 node:sqlite";

const ORIGIN = "https://game.test";
const CLIENT_ID = "client-123";

/** 最小的 D1 替身：prepare().bind().first()/all()/run()、batch() */
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../worker/schema.sql", import.meta.url), "utf8"));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => { for (const s of list) await s.run(); } };
}

/** 成績的完整內容（測試只想改其中幾項時用） */
const sc = (o) => ({ level: 1, roster: 1, clears: 0, power: 10, powerName: "阿角", life: 5, lifeName: "阿角", ...o });

const idToken = (claims) => `x.${b64url(new TextEncoder().encode(JSON.stringify(claims)))}.y`;

/** 一個假世界：假 Google（回傳指定使用者）＋可調的時鐘 */
function world() {
  let t = 1_700_000_000_000;
  let googleUser = { sub: "u1", name: "小明", picture: "https://img.test/a.png" };
  const env = { DB: fakeD1(), GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: "secret", PUBLIC_ORIGIN: ORIGIN };
  const fakeFetch = async (url, init) => {
    assert.equal(url, "https://oauth2.googleapis.com/token");
    const nonce = world.nonce;
    return new Response(JSON.stringify({ id_token: idToken({ iss: "https://accounts.google.com", aud: CLIENT_ID, exp: t / 1000 + 3600, nonce, ...googleUser }) }), { status: 200 });
  };
  const app = createApp({ fetch: fakeFetch, now: () => t });
  const call = (method, path, { body, cookie, origin = ORIGIN } = {}) =>
    app(new Request(ORIGIN + path, { method, headers: { ...(cookie ? { cookie } : {}), ...(method !== "GET" ? { origin } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  /** 走完整個登入流程，回傳 session cookie */
  async function login(user = googleUser) {
    googleUser = user;
    const r1 = await call("GET", "/api/auth/google/login");
    const oauth = r1.headers.get("set-cookie").match(/__Host-oauth=([^;]+)/)[1];
    const [state, nonce] = oauth.split(".");
    world.nonce = nonce;
    const r2 = await call("GET", `/api/auth/google/callback?code=abc&state=${state}`, { cookie: `__Host-oauth=${oauth}` });
    assert.equal(r2.headers.get("location"), "/?login=ok");
    return r2.headers.getSetCookie().find((c) => c.startsWith("__Host-session=")).split(";")[0];
  }
  return { env, call, login, tick: (ms) => (t += ms), now: () => t };
}

test("登入：導向 Google 時帶 state／nonce，只要 openid profile", { skip }, async () => {
  const w = world();
  const r = await w.call("GET", "/api/auth/google/login");
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get("location"));
  assert.equal(loc.origin + loc.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(loc.searchParams.get("scope"), "openid profile");
  assert.equal(loc.searchParams.get("redirect_uri"), `${ORIGIN}/api/auth/google/callback`);
  assert.ok(loc.searchParams.get("state") && loc.searchParams.get("nonce"));
  assert.match(r.headers.get("set-cookie"), /__Host-oauth=.*Secure.*HttpOnly/s);
});

test("登入：後台沒填 Google 憑證時不導去 Google，回遊戲顯示失敗；/api/me 告知 loginReady", { skip }, async () => {
  const w = world();
  assert.equal((await (await w.call("GET", "/api/me")).json()).loginReady, true);
  const saved = { ...w.env };
  delete w.env.GOOGLE_CLIENT_ID;
  assert.equal((await (await w.call("GET", "/api/me")).json()).loginReady, false);
  const r = await w.call("GET", "/api/auth/google/login");
  assert.equal(r.headers.get("location"), "/?login=failed");
  Object.assign(w.env, saved);
});

test("登入：state 對不上、沒帶 cookie 都失敗；成功後 /api/me 看得到人，登出後看不到", { skip }, async () => {
  const w = world();
  const r = await w.call("GET", "/api/auth/google/callback?code=abc&state=wrong", { cookie: "__Host-oauth=s.n" });
  assert.equal(r.headers.get("location"), "/?login=failed");
  assert.equal((await w.call("GET", "/api/auth/google/callback?code=abc&state=s")).headers.get("location"), "/?login=failed");
  const cookie = await w.login();
  const me = (await (await w.call("GET", "/api/me", { cookie })).json()).user;
  assert.equal(me.name, "小明");
  assert.equal(me.id, "u1"); // 前端用它判斷同步紀錄是不是這個帳號留下的
  assert.equal((await (await w.call("GET", "/api/me")).json()).user, null);
  await w.call("POST", "/api/logout", { cookie });
  assert.equal((await (await w.call("GET", "/api/me", { cookie })).json()).user, null);
});

test("session 過期後失效；資料庫只存雜湊不存 cookie 原文", { skip }, async () => {
  const w = world();
  const cookie = await w.login();
  const token = cookie.split("=")[1];
  const rows = await w.env.DB.prepare("SELECT token_hash FROM sessions").all();
  assert.equal(rows.results.length, 1);
  assert.notEqual(rows.results[0].token_hash, token);
  w.tick(31 * 86400000);
  assert.equal((await (await w.call("GET", "/api/me", { cookie })).json()).user, null);
});

test("id_token 檢查：iss／aud／exp／nonce 任一不對都拒絕", () => {
  const ok = { iss: "https://accounts.google.com", aud: CLIENT_ID, exp: 2000, nonce: "n", sub: "1", name: "A" };
  const chk = (c) => checkIdToken(idToken(c), { clientId: CLIENT_ID, nonce: "n", nowMs: 1_000_000 });
  assert.equal(chk(ok).id, "1");
  assert.equal(chk({ ...ok, iss: "https://evil.test" }), null);
  assert.equal(chk({ ...ok, aud: "other" }), null);
  assert.equal(chk({ ...ok, exp: 999 }), null);
  assert.equal(chk({ ...ok, nonce: "x" }), null);
  assert.equal(chk({ ...ok, picture: "http://insecure/x.png" }).picture, null);
  assert.equal(checkIdToken("garbage", { clientId: CLIENT_ID, nonce: "n", nowMs: 0 }), null);
});

test("寫入請求：網域大小寫不同也算同一個來源（PUBLIC_ORIGIN 照 Google 後台填大寫、瀏覽器送小寫）", { skip }, async () => {
  const w = world();
  w.env.PUBLIC_ORIGIN = "https://Game.Test";
  const cookie = await w.login();
  const r = await w.call("PUT", "/api/settings", { cookie, origin: "https://game.test", body: { hidden: true } });
  assert.equal(r.status, 200);
  assert.equal((await w.call("PUT", "/api/settings", { cookie, origin: "https://evil.test", body: { hidden: true } })).status, 403);
  assert.equal((await w.call("PUT", "/api/settings", { cookie, origin: "https://game.test.evil.com", body: { hidden: true } })).status, 403);
});

test("寫入請求：沒登入 401、來源不對 403", { skip }, async () => {
  const w = world();
  assert.equal((await w.call("PUT", "/api/save", { body: { data: "{}" } })).status, 401);
  const cookie = await w.login();
  assert.equal((await w.call("PUT", "/api/save", { cookie, origin: "https://evil.test", body: { data: "{}" } })).status, 403);
});

test("雲端存檔：第一次上傳、衝突不覆蓋、確認版本後可更新、force 可強蓋", { skip }, async () => {
  const w = world();
  const cookie = await w.login();
  assert.deepEqual(await (await w.call("GET", "/api/save", { cookie })).json(), { save: null });
  const first = await (await w.call("PUT", "/api/save", { cookie, body: { data: '{"a":1}', baseUpdatedAt: null } })).json();
  assert.ok(first.ok);
  // 沒帶最新版本號 = 另一台裝置想直接蓋 → 衝突
  w.tick(1000);
  const conflict = await w.call("PUT", "/api/save", { cookie, body: { data: '{"a":2}', baseUpdatedAt: null } });
  assert.equal(conflict.status, 409);
  assert.equal((await (await w.call("GET", "/api/save", { cookie })).json()).save.data, '{"a":1}');
  // 帶著最新版本號 → 可以更新
  const upd = await (await w.call("PUT", "/api/save", { cookie, body: { data: '{"a":3}', baseUpdatedAt: first.updatedAt } })).json();
  assert.ok(upd.ok && upd.updatedAt > first.updatedAt);
  // 玩家確認「用本機蓋掉雲端」
  assert.equal((await w.call("PUT", "/api/save", { cookie, body: { data: '{"a":4}', baseUpdatedAt: null, force: true } })).status, 200);
  assert.equal((await (await w.call("GET", "/api/save?meta=1", { cookie })).json()).save.data, undefined);
});

test("雲端存檔：太大、不是 JSON 都拒絕；每人只能碰自己的", { skip }, async () => {
  const w = world();
  const a = await w.login({ sub: "ua", name: "A", picture: null });
  const b = await w.login({ sub: "ub", name: "B", picture: null });
  assert.equal((await w.call("PUT", "/api/save", { cookie: a, body: { data: "not json" } })).status, 400);
  assert.equal((await w.call("PUT", "/api/save", { cookie: a, body: { data: JSON.stringify({ x: "y".repeat(1_000_000) }) } })).status, 413);
  await w.call("PUT", "/api/save", { cookie: a, body: { data: '{"who":"A"}' } });
  assert.deepEqual(await (await w.call("GET", "/api/save", { cookie: b })).json(), { save: null });
});

test("成績檢查：不合理的數字拒絕", () => {
  const ok = sc({ level: 2, roster: 5, clears: 3 });
  assert.deepEqual(cleanScore(ok), ok);
  for (const bad of [{ ...ok, level: 8 }, { ...ok, level: 0 }, { ...ok, roster: 1.5 }, { ...ok, clears: 10_000 }, { ...ok, level: "9" }, { ...ok, power: -5 }, { ...ok, life: 1e9 }, { ...ok, powerName: 123 }, { ...ok, power: undefined }, null]) assert.equal(cleanScore(bad), null);
  assert.ok(cleanScore({ ...ok, level: 7 }), "空間 Lv.7 的成績要收");
  // 輪迴者名字：拿掉控制字元與 < >、限制長度
  const dirty = cleanScore({ ...ok, powerName: "<b>阿\n角</b>" + "長".repeat(40) });
  assert.ok(!/[<>\n]/.test(dirty.powerName) && dirty.powerName.length <= 20);
});

test("排行榜：只增不減、太頻繁拒絕、名次與自己的名次、隱藏、不重複", { skip }, async () => {
  const w = world();
  const users = [["u1", "甲", 500], ["u2", "乙", 900], ["u3", "丙", 900], ["u4", "丁", 100]];
  const cookies = {};
  for (const [sub, name, score] of users) {
    cookies[sub] = await w.login({ sub, name, picture: null });
    assert.equal((await w.call("PUT", "/api/score", { cookie: cookies[sub], body: sc({ power: score, level: 1, roster: 3, clears: 1 }) })).status, 200);
  }
  // 更新太頻繁
  assert.equal((await w.call("PUT", "/api/score", { cookie: cookies.u1, body: sc({ power: 1 }) })).status, 429);
  w.tick(31_000);
  // 分數變低不會蓋掉最佳紀錄
  await w.call("PUT", "/api/score", { cookie: cookies.u1, body: sc({ power: 50, level: 1, roster: 3, clears: 1 }) });
  const board = await (await w.call("GET", "/api/leaderboard?board=power", { cookie: cookies.u1 })).json();
  const [n1, n2, n3, n4] = await Promise.all(["u1", "u2", "u3", "u4"].map((id) => anonName(id, "secret")));
  assert.deepEqual(board.entries.map((e) => [e.name, e.rank]), [[n2, 1], [n3, 1], [n1, 3], [n4, 4]]); // 同分同名次
  // 榜上只有匿名代號：不能出現 Google 名稱、頭像或帳號編號
  assert.match(n1, /^主管 [0-9A-F]{6}$/);
  assert.ok(board.entries.every((e) => !("picture" in e) && !("id" in e)));
  assert.ok(!/[甲乙丙丁]/.test(JSON.stringify(board)));
  assert.equal(board.me.rank, 3);
  assert.equal(board.me.power, 500);
  // 不上排行榜：榜上看不到，自己也沒有名次
  await w.call("PUT", "/api/settings", { cookie: cookies.u2, body: { hidden: true } });
  const after = await (await w.call("GET", "/api/leaderboard?board=power", { cookie: cookies.u2 })).json();
  assert.ok(!after.entries.some((e) => e.name === n2));
  assert.equal(after.me, null);
  assert.equal((await (await w.call("GET", "/api/leaderboard?board=power", { cookie: cookies.u1 })).json()).me.rank, 2);
  // 未登入也能看榜；亂給榜單名稱回 400
  assert.equal((await w.call("GET", "/api/leaderboard?board=power")).status, 200);
  assert.equal((await w.call("GET", "/api/leaderboard?board=evil")).status, 400);
  assert.equal((await w.call("GET", "/api/leaderboard?board=level;DROP")).status, 400);
});

test("排行榜：隔天看得到名次上升／下降", { skip }, async () => {
  const w = world();
  const a = await w.login({ sub: "a", name: "A", picture: null });
  const b = await w.login({ sub: "b", name: "B", picture: null });
  await w.call("PUT", "/api/score", { cookie: a, body: sc({ power: 200 }) });
  await w.call("PUT", "/api/score", { cookie: b, body: sc({ power: 100 }) });
  const day1 = await (await w.call("GET", "/api/leaderboard?board=power", { cookie: b })).json();
  assert.equal(day1.entries[0].change, null); // 第一天沒有昨天可比
  w.tick(86400000 + 60_000);
  await w.call("PUT", "/api/score", { cookie: b, body: sc({ power: 300 }) });
  const day2 = await (await w.call("GET", "/api/leaderboard?board=power", { cookie: b })).json();
  assert.deepEqual(day2.entries.map((e) => [e.name, e.rank, e.change]), [[await anonName("b", "secret"), 1, 1], [await anonName("a", "secret"), 2, -1]]);
  assert.equal(day2.me.change, 1);
});

test("最強／最長壽輪迴者榜：記錄名字、只增不減、名字跟著最高紀錄走", { skip }, async () => {
  const w = world();
  const a = await w.login({ sub: "a", name: "玩家A", picture: null });
  const b = await w.login({ sub: "b", name: "玩家B", picture: null });
  await w.call("PUT", "/api/score", { cookie: a, body: sc({ power: 500, powerName: "劍聖", life: 30, lifeName: "老兵" }) });
  await w.call("PUT", "/api/score", { cookie: b, body: sc({ power: 900, powerName: "魔王", life: 10, lifeName: "新兵" }) });
  w.tick(31_000);
  // A 的新紀錄比舊的低：名字不能被換掉；壽命更長：名字換成新的
  await w.call("PUT", "/api/score", { cookie: a, body: sc({ power: 100, powerName: "弱雞", life: 60, lifeName: "長老" }) });
  const power = await (await w.call("GET", "/api/leaderboard?board=power", { cookie: a })).json();
  const [na, nb] = await Promise.all(["a", "b"].map((id) => anonName(id, "secret")));
  assert.deepEqual(power.entries.map((e) => [e.name, e.powerName, e.power, e.rank]), [[nb, "魔王", 900, 1], [na, "劍聖", 500, 2]]);
  assert.equal(power.me.rank, 2);
  const life = await (await w.call("GET", "/api/leaderboard?board=life", { cookie: b })).json();
  assert.deepEqual(life.entries.map((e) => [e.name, e.lifeName, e.life, e.rank]), [[na, "長老", 60, 1], [nb, "新兵", 10, 2]]);
  assert.equal(life.me.rank, 2);
  // 五個榜單名稱都能查；其他名稱 400
  for (const board of ["level", "clears", "power", "life"]) assert.equal((await w.call("GET", `/api/leaderboard?board=${board}`)).status, 200);
  assert.equal((await w.call("GET", "/api/leaderboard?board=best_power")).status, 400);
  assert.equal((await w.call("GET", "/api/leaderboard?board=score")).status, 400); // 總積分榜已取消
});

test("排行榜：管理者把假紀錄下榜（level = 0）後看不到，也不會被下一次上傳加回來", { skip }, async () => {
  const w = world();
  const cheater = await w.login({ sub: "cheater", name: "灌分", picture: null });
  const honest = await w.login({ sub: "honest", name: "正常", picture: null });
  await w.call("PUT", "/api/score", { cookie: cheater, body: sc({ power: 999999999 }) });
  await w.call("PUT", "/api/score", { cookie: honest, body: sc({ power: 100 }) });
  await w.env.DB.prepare("UPDATE scores SET level = 0 WHERE user_id = ?").bind("cheater").run();
  w.tick(31_000);
  assert.equal((await w.call("PUT", "/api/score", { cookie: cheater, body: sc({ power: 999999999 }) })).status, 200);
  for (const board of ["level", "clears", "power", "life"]) {
    const data = await (await w.call("GET", `/api/leaderboard?board=${board}`, { cookie: honest })).json();
    assert.deepEqual(data.entries.map((e) => e.me), [true], board);
    assert.equal(data.me.rank, 1, board);
  }
  const mine = await (await w.call("GET", "/api/leaderboard?board=power", { cookie: cheater })).json();
  assert.equal(mine.me, null);
});
