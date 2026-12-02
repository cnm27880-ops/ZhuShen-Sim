// 副本深化 4-A：收集冊（標籤／房間／環境標籤的新記錄；物品、事件、奇物直接讀既有欄位）。只記錄、不給獎勵、不抽亂數。
import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/data/config.js";
import { TAGS } from "../src/data/tags.js";
import { DUNGEONS, getDungeon } from "../src/data/dungeons.js";
import { DUNGEON_EVENTS } from "../src/data/dungeonEvents.js";
import { RELICS } from "../src/data/relics.js";
import { ARCHIVED_REWARD_LIST } from "../src/data/worldRewards.js";
import { createNewGame, createSamsarite, pullGacha, killSamsarite, recycle, endOfDay, serialize, deserialize } from "../src/engine/core.js";
import { giveBirth } from "../src/engine/children.js";
import { startRun, roomsToClear, roomCount } from "../src/engine/dungeon.js";
import { step } from "../src/engine/dispatch.js";
import {
  ensureBook, recordTag, recordTagsOf, recordRoomPass, recordEnv, collectionSummary, collectionEntries, isTagCollected, isRoomCollected,
} from "../src/engine/collectionBook.js";

const fresh = (seed = 7) => createNewGame(seed);

test("開局：名冊 3 人的標籤都已記進收集冊，且記的是首次天數", () => {
  const state = fresh();
  const ids = new Set(state.samsarites.flatMap((s) => s.tags));
  assert.ok(ids.size > 0);
  for (const id of ids) assert.equal(state.collectionBook.tags[id], 1);
  assert.equal(Object.keys(state.collectionBook.tags).length, ids.size);
});

test("分母：標籤 35（30 + 5 環境）、物品 90、事件 90、房間 252、奇物 60；遺珠與後天標籤不算分母", () => {
  const sum = collectionSummary(fresh());
  assert.equal(sum.tags.total, TAGS.length + 5);
  assert.equal(sum.tags.total, 35);
  assert.equal(sum.items.total, 90);
  assert.equal(sum.events.total, 90);
  assert.equal(sum.rooms.total, 252);
  assert.equal(sum.relics.total, 60);
  assert.equal(sum.items.extraTotal, 18); // 遺珠
  assert.equal(sum.tags.extraTotal, 2); // 道心破碎、走火入魔
  assert.equal(sum.events.total, DUNGEON_EVENTS.length);
  assert.equal(sum.relics.total, RELICS.length);
});

test("recordTag：不認識的 id 不記、重複回 false、首次天數不被覆蓋", () => {
  const state = fresh();
  assert.equal(recordTag(state, "no_such_tag"), false);
  assert.equal(state.collectionBook.tags.no_such_tag, undefined);
  const id = TAGS.find((t) => state.collectionBook.tags[t.id] === undefined).id;
  assert.equal(recordTag(state, id, 5), true);
  assert.equal(recordTag(state, id, 9), false);
  assert.equal(state.collectionBook.tags[id], 5);
  assert.equal(isTagCollected(state, id), true);
});

test("抽卡入隊當下就記標籤（不等每日結算）", () => {
  const state = fresh();
  state.points = 100000;
  const s = pullGacha(state, "basic");
  assert.ok(s);
  for (const id of s.tags) assert.ok(state.collectionBook.tags[id] !== undefined, id);
});

test("人死了標籤不消失：副本戰死／回收爐都先記", () => {
  const state = fresh();
  const a = createSamsarite(state, "C");
  a.tags = ["crow_mouth"];
  state.samsarites.push(a);
  killSamsarite(state, a, "副本戰死");
  assert.equal(isTagCollected(state, "crow_mouth"), true);

  const b = createSamsarite(state, "C");
  b.tags = ["luck_borrower"];
  b.location = "space";
  state.samsarites.push(b);
  assert.equal(recycle(state, b.id), true);
  assert.equal(isTagCollected(state, "luck_borrower"), true);
  assert.ok(!state.samsarites.some((s) => s.id === a.id || s.id === b.id));
});

test("每日結算掃名冊：事後取得的標籤（走火入魔）也會記，但不算標籤分母", () => {
  const state = fresh();
  const before = collectionSummary(state).tags;
  state.samsarites[0].tags.push("demon_path");
  endOfDay(state);
  assert.equal(isTagCollected(state, "demon_path"), true);
  const after = collectionSummary(state).tags;
  assert.equal(after.got, before.got); // 分母那一側不變
  assert.equal(after.extra, 1);
});

test("子嗣：記的是繼承套完的最終標籤", () => {
  const state = fresh();
  const [a, b] = state.samsarites;
  a.tags = ["born_strong", "thick_skin", "light_fingers", "crow_mouth"];
  b.tags = ["nimble", "gym_salesman", "doomsday_hoarder", "flag_architect"];
  const child = giveBirth(state, a, b);
  for (const id of child.tags) assert.ok(state.collectionBook.tags[id] !== undefined, id);
});

test("recordRoomPass：只認 30 個世界、範圍內的房間；重複與越界回 false；排序", () => {
  const state = fresh();
  const d = getDungeon("ghost_village");
  assert.equal(recordRoomPass(state, d, 2), true);
  assert.equal(recordRoomPass(state, d, 0), true);
  assert.equal(recordRoomPass(state, d, 2), false);
  assert.equal(recordRoomPass(state, d, roomCount(d)), false); // 隱藏房序號（≥ 房數）不算
  assert.equal(recordRoomPass(state, d, -1), false);
  assert.deepEqual(state.collectionBook.rooms.ghost_village, [0, 2]);
  assert.equal(isRoomCollected(state, "ghost_village", 2), true);
  assert.equal(isRoomCollected(state, "ghost_village", 1), false);
  // 強制任務／洲際碰撞的動態副本不是世界
  assert.equal(recordRoomPass(state, { id: "mandatory_blood", rooms: [{}, {}] }, 0), false);
});

test("跑一場副本：只有「通過」的房間被記，失敗與進入過不算；進過的環境標籤被記", () => {
  const state = fresh(11);
  state.points = 100000;
  state.samsarites = [];
  for (let i = 0; i < 2; i++) {
    const s = createSamsarite(state, "C");
    s.tags = [];
    s.stats.power = 1; // 弱隊：通過與失敗會混在一起
    state.samsarites.push(s);
  }
  const r = startRun(state, "ghost_village", state.samsarites.map((s) => s.id));
  assert.equal(r.ok, true);
  const run = state.runs[0];
  assert.equal(state.collectionBook.envs[run.envId], 1, "開場就記環境標籤");
  let guard = 0;
  while (state.runs.length && guard++ < 200) step(state);
  const expected = run.results.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
  const got = state.collectionBook.rooms.ghost_village ?? [];
  assert.deepEqual(got.slice(0, expected.length), expected.slice(0, got.length));
  assert.deepEqual([...got].sort((a, b) => a - b), expected.filter((i) => i < roomCount(getDungeon("ghost_village"))));
});

test("物品／事件／奇物直接讀既有欄位；遺珠擁有才顯示、不算分母", () => {
  const state = fresh();
  const items = collectionEntries(state, "items");
  const real = items.filter((i) => !i.archived);
  assert.equal(real.length, 90);
  state.collection.push(real[0].id, real[1].id);
  state.dungeonEvents.seen[DUNGEON_EVENTS[0].id] = 3;
  state.relicCodex.push(RELICS[0].id);
  let sum = collectionSummary(state);
  assert.equal(sum.items.got, 2);
  assert.equal(sum.events.got, 1);
  assert.equal(sum.relics.got, 1);
  assert.equal(sum.items.extra, 0);
  assert.ok(!collectionEntries(state, "items").some((i) => i.archived), "沒擁有遺珠就不列出");

  state.collection.push(ARCHIVED_REWARD_LIST[0].id);
  sum = collectionSummary(state);
  assert.equal(sum.items.got, 2); // 分子不變
  assert.equal(sum.items.total, 90); // 分母不變
  assert.equal(sum.items.extra, 1);
  assert.ok(collectionEntries(state, "items").some((i) => i.archived && i.got));
  assert.equal(collectionEntries(state, "events").find((e) => e.id === DUNGEON_EVENTS[0].id).times, 3);
});

test("舊存檔回填：名冊＋死者傳記標籤、首通世界前 roomsToClear 間（估算）；環境標籤補不到；不會直接湊滿一個世界", () => {
  const state = fresh();
  state.samsarites[0].tags = ["born_strong"];
  state.graveyard.push({ name: "亡者", rank: "C", day: 12, cause: "x", bio: { tagIds: ["crow_mouth"] } });
  state.dungeonStats.ghost_village = { attempts: 3, clears: 2, intel: 0 };
  state.dungeonStats.ch2_01 = { attempts: 1, clears: 0, intel: 0 }; // 沒通關：不回填
  const old = JSON.parse(serialize(state));
  delete old.collectionBook;

  const loaded = deserialize(JSON.stringify(old));
  assert.equal(isTagCollected(loaded, "born_strong"), true);
  assert.equal(loaded.collectionBook.tags.crow_mouth, 12, "死者標籤用死亡那天當首次天數");
  const d = getDungeon("ghost_village");
  assert.deepEqual(loaded.collectionBook.rooms.ghost_village, Array.from({ length: roomsToClear(d) }, (_, i) => i));
  assert.ok(roomsToClear(d) < roomCount(d), "估算永遠少於全部房間，不會直接送出走遍成就");
  assert.equal(loaded.collectionBook.rooms.ch2_01, undefined);
  assert.deepEqual(loaded.collectionBook.envs, {});
});

test("序列化往返保留收集冊；已有收集冊的存檔不會被重新回填覆蓋", () => {
  const state = fresh();
  const d = getDungeon("ch1_02");
  recordRoomPass(state, d, 1);
  recordEnv(state, "live_show");
  state.dungeonStats.ghost_village = { attempts: 1, clears: 1, intel: 0 };
  const back = deserialize(serialize(state));
  assert.deepEqual(back.collectionBook.rooms, { ch1_02: [1] }, "不因 clears > 0 重新估算");
  assert.equal(back.collectionBook.envs.live_show, 1);
  assert.deepEqual(back.collectionBook.tags, state.collectionBook.tags);
});

test("收集冊的記錄不碰亂數：呼叫前後 rngState 不變", () => {
  const state = fresh();
  const rng0 = state.rngState;
  recordTagsOf(state, { tags: TAGS.slice(0, 5).map((t) => t.id) });
  recordRoomPass(state, getDungeon("ghost_village"), 0);
  recordEnv(state, "mind_link");
  collectionSummary(state);
  for (const c of ["tags", "items", "events", "rooms", "relics"]) collectionEntries(state, c);
  assert.equal(state.rngState, rng0);
});

test("手工組的狀態（沒有收集冊）也不會當機：ensureBook 補齊三個欄位", () => {
  const state = { tick: 0, samsarites: [] };
  const b = ensureBook(state);
  assert.deepEqual(b, { tags: {}, rooms: {}, envs: {} });
  assert.equal(recordTag(state, TAGS[0].id), true);
  assert.equal(CONFIG.ticksPerDay > 0, true);
  assert.equal(DUNGEONS.length, 30);
});
