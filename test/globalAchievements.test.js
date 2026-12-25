// 成就系統 B 步：套裝成就、首次／次數成就、獎勵加總與上限、戰力 achBonus、讀檔回填。成就與收集是兩個分開的系統。
import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/data/config.js";
import { TAGS } from "../src/data/tags.js";
import { DUNGEON_EVENTS } from "../src/data/dungeonEvents.js";
import { getSpecialReward } from "../src/data/dungeons.js";
import { ACH_SETS } from "../src/data/achievementSets.js";
import { GLOBAL_ACHIEVEMENTS } from "../src/data/globalAchievements.js";
import { createNewGame, createSamsarite, killSamsarite, serialize, deserialize } from "../src/engine/core.js";
import { defect } from "../src/engine/lineage.js";
import { giveBirth } from "../src/engine/children.js";
import { enshrine } from "../src/engine/memorial.js";
import { dailySanity } from "../src/engine/sanity.js";
import { effectivePower } from "../src/engine/tags.js";
import { recordTag } from "../src/engine/collectionBook.js";
import { collectionEffects } from "../src/engine/collectionFx.js";
import {
  allAchievements, isUnlocked, unlockedCount, counterValue, achievementEffects, bumpCounter, checkAll, onCollected, ensureAchievements,
} from "../src/engine/globalAchievements.js";

/** 乾淨的局：清空開局隨機標籤（避免開局三人剛好湊成套裝）、成就歸零 */
function fresh(seed = 11) {
  const state = createNewGame(seed);
  for (const s of state.samsarites) s.tags = [];
  state.collectionBook.tags = {};
  state.achievements = { sets: {}, counts: {} };
  state.log = [];
  return state;
}
const lines = (state) => state.log.filter((l) => l.type === "achievement");

test("資料：套裝成員都真的存在；獎勵只用 7 種 key、沒有通過率", () => {
  assert.equal(ACH_SETS.length, 8);
  assert.ok(ACH_SETS.every((s) => s.members.length === 3));
  const tagIds = new Set(TAGS.map((t) => t.id));
  const evIds = new Set(DUNGEON_EVENTS.map((e) => e.id));
  for (const s of ACH_SETS) for (const m of s.members) {
    if (s.kind === "tags") assert.ok(tagIds.has(m), m);
    if (s.kind === "events") assert.ok(evIds.has(m), m);
    if (s.kind === "items") assert.ok(getSpecialReward(m), m);
  }
  const keys = new Set(Object.keys(CONFIG.book.rewardCap));
  assert.equal(keys.size, 7);
  for (const a of allAchievements()) for (const k of Object.keys(a.fx)) assert.ok(keys.has(k), `${a.id} 用了 ${k}`);
  assert.ok(![...keys].some((k) => /pass/i.test(k)));
  assert.equal(new Set(allAchievements().map((a) => a.id)).size, ACH_SETS.length + GLOBAL_ACHIEVEMENTS.length, "id 不重複");
});

test("全部成就加總都不超過成就專用上限（並確認各 key 合計）", () => {
  const state = fresh();
  for (const a of allAchievements()) state.achievements.sets[a.id] = 1;
  const fx = achievementEffects(state);
  const want = { powerPct: 0.024, shopDiscount: 0.015, upkeepCut: 0.045, rewardPct: 0.0875, intelGain: 0.135, sanityRegen: 1.5, insightChance: 0.03 };
  for (const [k, v] of Object.entries(want)) {
    assert.ok(Math.abs(fx[k] - v) < 1e-9, `${k} 預期 ${v} 實際 ${fx[k]}`);
    assert.ok(fx[k] <= CONFIG.book.rewardCap[k] + 1e-9, k);
  }
});

test("上限真的會擋：把獎勵放大後不超過 rewardCap", () => {
  const state = fresh();
  for (const a of allAchievements()) state.achievements.sets[a.id] = 1;
  const old = CONFIG.book.rewardScale;
  try {
    CONFIG.book.rewardScale = 100;
    const fx = achievementEffects(state);
    for (const k of Object.keys(CONFIG.book.rewardCap)) assert.equal(fx[k], CONFIG.book.rewardCap[k], k);
  } finally {
    CONFIG.book.rewardScale = old;
  }
});

test("rewardScale = 0：成就全不給獎勵（效果全 0、戰力不變）", () => {
  const state = fresh();
  const s = state.samsarites[0];
  const before = effectivePower(s);
  const old = CONFIG.book.rewardScale;
  try {
    CONFIG.book.rewardScale = 0;
    for (const a of ACH_SETS.filter((x) => x.kind === "tags")) for (const m of a.members) recordTag(state, m);
    assert.ok(unlockedCount(state) >= 6, "照常解鎖，只是不給獎勵");
    assert.ok(Object.values(achievementEffects(state)).every((v) => v === 0));
    assert.equal(s.achBonus, 0);
    assert.equal(effectivePower(s), before);
  } finally {
    CONFIG.book.rewardScale = old;
  }
});

test("標籤套裝：湊齊 3 個才解鎖、只解鎖一次、寫一行日誌（歸日常）", () => {
  const state = fresh();
  recordTag(state, "horror_fool");
  recordTag(state, "haunted_sleeper");
  assert.equal(isUnlocked(state, "set_ghost_hunt"), false);
  recordTag(state, "schrodinger_courage");
  assert.equal(isUnlocked(state, "set_ghost_hunt"), true);
  assert.equal(state.achievements.sets.set_ghost_hunt, 1, "記解鎖天數");
  assert.equal(lines(state).length, 1);
  assert.match(lines(state)[0].text, /捉鬼小隊/);
  recordTag(state, "horror_fool"); // 重複記
  onCollected(state, "tags", "horror_fool");
  assert.equal(lines(state).length, 1, "防重複");
  assert.equal(lines(state)[0].type, "achievement");
});

test("事件套裝與物品套裝（同屬密室殺陣）", () => {
  const state = fresh();
  state.dungeonEvents.seen = { ev_ch1_01_a: 1, ev_ch1_01_b: 2 };
  onCollected(state, "events", "ev_ch1_01_b");
  assert.equal(isUnlocked(state, "set_escape_room"), false);
  state.dungeonEvents.seen.ev_ch1_01_c = 1;
  onCollected(state, "events", "ev_ch1_01_c");
  assert.equal(isUnlocked(state, "set_escape_room"), true);
  state.collection.push("ghost_talisman", "ghost_seal");
  onCollected(state, "items", "ghost_seal");
  assert.equal(isUnlocked(state, "set_ghost_items"), false);
  state.collection.push("yin_yang_eye");
  onCollected(state, "items", "yin_yang_eye");
  assert.equal(isUnlocked(state, "set_ghost_items"), true);
  assert.equal(ACH_SETS.find((s) => s.id === "set_ghost_items").name, "密室殺陣・珍藏");
});

test("計數器掛鉤：叛逃、戰死、生子、入碑、暴走各自 +1 並解鎖「第一次」", () => {
  const state = fresh();
  const [a, b, c, d] = [0, 1, 2, 3].map(() => { const s = createSamsarite(state, "C"); s.tags = []; state.samsarites.push(s); return s; });
  defect(state, a);
  assert.equal(counterValue(state, "defect"), 1);
  assert.ok(isUnlocked(state, "first_defect"));
  giveBirth(state, b, c);
  assert.equal(counterValue(state, "birth"), 1);
  assert.ok(isUnlocked(state, "first_birth"));
  const strong = { ...createSamsarite(state, "C"), geneLock: 2 };
  enshrine(state, strong, "dungeon");
  assert.equal(counterValue(state, "stele"), 1);
  assert.ok(isUnlocked(state, "first_stele"));
  d.location = "space";
  d.stats.sanity = 0;
  dailySanity(state);
  assert.equal(counterValue(state, "rampage"), 1);
  assert.ok(isUnlocked(state, "first_rampage"));
  killSamsarite(state, c, "戰死", null, null);
  assert.equal(counterValue(state, "death"), 1);
  assert.ok(isUnlocked(state, "first_death"));
});

test("次數檔次：叛逃 5／10／100 依序解鎖，不會一次補發未到的檔次", () => {
  const state = fresh();
  bumpCounter(state, "defect", 4);
  assert.equal(isUnlocked(state, "defect_5"), false);
  bumpCounter(state, "defect");
  assert.ok(isUnlocked(state, "defect_5"));
  assert.equal(isUnlocked(state, "defect_10"), false);
  bumpCounter(state, "defect", 5);
  assert.ok(isUnlocked(state, "defect_10"));
  assert.equal(isUnlocked(state, "defect_100"), false);
});

test("推導計數器：通關場數讀 dungeonStats 加總、事件次數讀 seen 加總、尾王讀 chapterClearDay", () => {
  const state = fresh();
  state.dungeonStats = { a: { clears: 6 }, b: { clears: 4 }, c: { clears: 0 } };
  state.dungeonEvents.seen = { x: 7, y: 3 };
  state.chapterClearDay = { 1: 30 };
  assert.equal(counterValue(state, "clears"), 10);
  assert.equal(counterValue(state, "events"), 10);
  assert.equal(counterValue(state, "bossChapters"), 1);
  const done = checkAll(state).map((x) => x.id);
  for (const id of ["clears_10", "events_10", "first_event", "first_boss"]) assert.ok(done.includes(id), id);
  assert.equal(isUnlocked(state, "clears_50"), false);
  assert.equal(lines(state).length, 1, "回填只發一行彙總");
});

test("全程不抽亂數：判定與解鎖前後 rngState 不變", () => {
  const state = fresh();
  const before = state.rngState;
  for (const m of ACH_SETS[0].members) recordTag(state, m);
  bumpCounter(state, "defect", 120);
  bumpCounter(state, "death", 300);
  checkAll(state);
  assert.equal(state.rngState, before);
});

test("戰力：解鎖後全員（含之後入隊的人）的 achBonus 更新，effectivePower 加進百分比區", () => {
  const state = fresh();
  const s = state.samsarites[0];
  s.stats.power = 1000;
  s.geneLock = 0;
  const base = effectivePower(s);
  for (const m of ACH_SETS.find((x) => x.id === "set_violence").members) recordTag(state, m);
  assert.equal(s.achBonus, 0.004);
  assert.equal(effectivePower(s), Math.round(base * 1.004));
  assert.equal(createSamsarite(state, "C").achBonus, 0.004, "之後入隊的人也有");
});

test("collectionEffects：收藏與成就各自套上限再相加；解鎖後快取會更新", () => {
  const state = fresh();
  const before = collectionEffects(state).intelGain;
  for (const m of ACH_SETS[0].members) recordTag(state, m); // 捉鬼小隊：情報 +2%
  assert.ok(Math.abs(collectionEffects(state).intelGain - before - 0.02) < 1e-9, "解鎖後立刻反映（快取鍵含成就數）");
  // 收藏已頂到自己的上限時，成就仍額外加（兩邊上限獨立）
  const old = CONFIG.collection.effects.intelGain.cap;
  try {
    CONFIG.collection.effects.intelGain.cap = 0.01;
    state.collection = ["ghost_talisman", "ghost_seal", "yin_yang_eye"];
    const s2 = fresh();
    s2.collection = state.collection;
    for (const m of ACH_SETS[0].members) recordTag(s2, m);
    assert.ok(Math.abs(collectionEffects(s2).intelGain - (0.01 + 0.02)) < 1e-9);
  } finally {
    CONFIG.collection.effects.intelGain.cap = old;
  }
});

test("存讀檔：成就保留；舊存檔補欄位、回填後一次解鎖並只發一行彙總", () => {
  const state = fresh();
  for (const m of ACH_SETS[1].members) recordTag(state, m);
  const loaded = deserialize(serialize(state));
  assert.ok(isUnlocked(loaded, "set_iron_body"));
  assert.equal(loaded.samsarites[0].achBonus, 0);
  // 舊存檔：沒有 achievements、但已經有死者傳記與收集條件
  const old = JSON.parse(serialize(state));
  delete old.achievements;
  old.log = [];
  old.dungeonStats = { ghost_village: { clears: 12, attempts: 12, intel: 0 } };
  const migrated = deserialize(JSON.stringify(old));
  assert.deepEqual(Object.keys(migrated.achievements).sort(), ["counts", "sets"]);
  assert.ok(isUnlocked(migrated, "set_iron_body"), "收集冊裡已有的標籤 → 補登");
  assert.ok(isUnlocked(migrated, "clears_10"), "通關場數由 dungeonStats 推導");
  assert.equal(lines(migrated).length, 1, "只發一行彙總");
  assert.deepEqual(ensureAchievements(migrated).counts, {}, "存起來的計數器舊存檔不回填");
});
