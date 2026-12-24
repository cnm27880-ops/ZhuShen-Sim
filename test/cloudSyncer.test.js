// 前端背景同步器（src/ui/cloud.js）：關頁補傳、一次只傳一份、認得自己上一次的上傳
import test from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const cloud = await import("../src/ui/cloud.js");

/** 假後端：跟 worker/app.js 一樣用版本號擋衝突 */
function server() {
  const srv = { row: null, puts: [], dropReply: false };
  globalThis.fetch = async (url, init) => {
    const reply = (status, body) => new Response(JSON.stringify(body), { status });
    if (url === "/api/score") return reply(200, { ok: true });
    if (init.method === "GET") return reply(200, { save: srv.row && { updatedAt: srv.row.updatedAt, data: srv.row.data } });
    const body = JSON.parse(init.body);
    srv.puts.push({ data: body.data, keepalive: init.keepalive });
    if (srv.row && !body.force && body.baseUpdatedAt !== srv.row.updatedAt) return reply(409, { error: "conflict" });
    srv.row = { data: body.data, updatedAt: (srv.row?.updatedAt ?? 0) + 1 };
    if (srv.dropReply) throw new Error("頁面關掉了，收不到回覆");
    return reply(200, { ok: true, updatedAt: srv.row.updatedAt });
  };
  return srv;
}

function make() {
  store.clear();
  const conflicts = [];
  const syncer = cloud.createSyncer({ getUser: () => ({ id: "u1" }), getScorePayload: () => ({}), onConflict: () => conflicts.push(1) });
  return { syncer, conflicts };
}

test("flush：沒有新進度不傳；有就馬上傳，小存檔用 keepalive、大存檔不用", async () => {
  const srv = server();
  const { syncer } = make();
  syncer.flush();
  await syncer._queue;
  assert.equal(srv.puts.length, 0);
  syncer._lastPushAt = Date.now(); // 剛傳過：notifySaved 只會排程
  syncer.notifySaved("{}");
  syncer.flush();
  await syncer._queue;
  syncer.flush();
  await syncer._queue;
  syncer.notifySaved("{}"); // 內容沒變：不重傳
  syncer.flush();
  await syncer._queue;
  assert.deepEqual(srv.puts.map((p) => p.keepalive), [true]);
  syncer.notifySaved("x".repeat(100_000));
  syncer.flush();
  await syncer._queue;
  assert.equal(srv.puts.at(-1).keepalive, false);
});

test("同時要求兩次上傳：排隊傳，不會自己跟自己衝突", async () => {
  server();
  const { syncer, conflicts } = make();
  syncer._json = "a";
  await Promise.all([syncer.pushNow(), syncer.pushNow()]);
  assert.equal(conflicts.length, 0);
});

test("上傳成功但沒收到回覆：下一次認得是自己傳的，不跳衝突", async () => {
  const srv = server();
  const { syncer, conflicts } = make();
  syncer._json = "a";
  await syncer.pushNow();
  srv.dropReply = true;
  syncer._json = "b";
  assert.equal(await syncer.pushNow(), false);
  srv.dropReply = false;
  syncer._json = "c";
  assert.equal(await syncer.pushNow(), true);
  assert.equal(srv.row.data, "c");
  assert.equal(conflicts.length, 0);
});

test("雲端真的被別台裝置改過：照樣跳衝突、不覆蓋", async () => {
  const srv = server();
  const { syncer, conflicts } = make();
  syncer._json = "a";
  await syncer.pushNow();
  srv.row = { data: "phone", updatedAt: 99 };
  syncer._json = "b";
  assert.equal(await syncer.pushNow(), false);
  assert.equal(srv.row.data, "phone");
  assert.equal(conflicts.length, 1);
  assert.equal(await cloud.adoptOwnUpload("u1"), false);
});

test("stop 之後不再上傳", async () => {
  const srv = server();
  const { syncer } = make();
  syncer.stop();
  syncer.notifySaved("a");
  syncer.flush();
  await syncer.pushNow();
  assert.equal(srv.puts.length, 0);
});
