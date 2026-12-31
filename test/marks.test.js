// 位面烙印：取得、好壞效果、洗掉、舊存檔
import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG } from "../src/data/config.js";
import { DUNGEONS } from "../src/data/dungeons.js";
import { MARKS, markRules } from "../src/data/marks.js";
import { PLANE_TRAITS } from "../src/data/planeTraits.js";
import { createNewGame, createSamsarite, serialize, deserialize } from "../src/engine/core.js";
import { startRun, stepRun, runRoomTotal, settleRuns } from "../src/engine/dungeon.js";
import { recordReturn, markPending, pendingWorlds, washMark, checkWash, washCostOf, marksOf } from "../src/engine/marks.js";
import { subStat, effectivePower, loveGainMultOf, tagPassBonus as passBonus } from "../src/engine/tags.js";
import { bioOf } from "../src/engine/life.js";
import { lookOf, figureSvg } from "../src/ui/figure.js";

const M = CONFIG.marks;
const worldOf = (trait, chapter = 1) => DUNGEONS.find((d) => d.chapter === chapter && d.planeTrait === trait);

function one(seed = 5) {
  const state = createNewGame(seed);
  state.samsarites = [];
  const s = createSamsarite(state, "C");
  s.tags = [];
  Object.assign(s.stats, { power: 100, hp: 100, speed: 20, defense: 20, luck: 20, sanity: 100 });
  state.samsarites.push(s);
  return { state, s };
}

const mark = (trait, chapter = 1) => ({ trait, worldId: worldOf(trait, chapter).id, day: 1 });

test("每種位面特性都有對應的烙印，一好一壞", () => {
  for (const trait of Object.keys(PLANE_TRAITS)) {
    assert.ok(MARKS[trait] && M.effects[trait], trait);
    const rules = markRules(trait);
    assert.ok(rules.good && rules.bad, trait);
  }
});

test("同一個世界活著回來 gainAfter 次才烙印，寫進日誌和大事記", () => {
  const { state, s } = one();
  const d = worldOf("yin");
  for (let i = 1; i < M.gainAfter; i++) assert.equal(recordReturn(state, s, d), null);
  assert.equal(markPending(s, d), true);
  assert.deepEqual(pendingWorlds(s).map((x) => x.worldId), [d.id]);
  const got = recordReturn(state, s, d);
  assert.equal(got.trait, "yin");
  assert.equal(marksOf(s).length, 1);
  assert.ok(state.log.some((e) => e.type === "mark" && e.text.includes(d.name) && e.who?.[0]?.id === s.id));
  assert.ok(s.life.some((e) => e.kind === "mark"));
  assert.equal(markPending(s, d), false);
});

test("最多 max 個、同一種不重複；沒有特性的任務不算", () => {
  const { state, s } = one();
  assert.equal(recordReturn(state, s, { id: "rival", name: "x" }), null);
  assert.equal(s.worldRuns, undefined);
  const times = (d) => { for (let i = 0; i < M.gainAfter + 1; i++) recordReturn(state, s, d); };
  times(worldOf("yin"));
  times(worldOf("yin", 2));
  assert.equal(marksOf(s).length, 1);
  times(worldOf("trap"));
  times(worldOf("chase"));
  assert.equal(marksOf(s).length, M.max);
  assert.equal(markPending(s, worldOf("grind")), false);
});

test("副本結算：活著回來會計次並烙印", () => {
  const { state, s } = one(11);
  const d = worldOf("trap");
  Object.assign(s.stats, { power: 100000 });
  s.worldRuns = { [d.id]: M.gainAfter - 1 };
  const r = startRun(state, d.id, [s.id]);
  assert.ok(r.ok, r.reason);
  while (r.run.roomIndex < runRoomTotal(r.run)) stepRun(state, r.run);
  state.tick = r.run.startTick + runRoomTotal(r.run) * CONFIG.roomTicks;
  settleRuns(state);
  assert.ok(state.samsarites.includes(s), "這個種子應該活著回來");
  assert.equal(marksOf(s)[0]?.trait, "trap");
  assert.equal(state.lastRun.marks[0].name, s.name);
});

test("好處和壞處真的會改數值", () => {
  const { s } = one();
  s.marks = [mark("trap")];
  assert.equal(subStat(s, "luck"), 24);
  assert.equal(subStat(s, "speed"), 18);
  s.marks = [mark("heart")];
  assert.equal(subStat(s, "defense"), 24);
  assert.equal(loveGainMultOf(s), M.effects.heart.loveGainMult);
  s.marks = [];
  const before = effectivePower(s);
  s.marks = [mark("peril")];
  assert.ok(effectivePower(s) > before);
  s.marks = [mark("yin")];
  assert.equal(passBonus([s], { genre: "靈異" }), M.effects.yin.genrePass);
  assert.equal(passBonus([s], { genre: "科幻" }), 0);
});

test("洗掉：花公庫積分、依章節定價、次數歸零；不能欠債、不在空間不能洗", () => {
  const { state, s } = one();
  const d = worldOf("grind", 2);
  s.marks = [mark("grind", 2)];
  s.worldRuns = { [d.id]: 7 };
  const cost = washCostOf(s.marks[0]);
  assert.equal(cost, M.washCost[1]);
  state.points = cost - 1;
  assert.equal(washMark(state, s.id, "grind").ok, false);
  state.points = cost + 5;
  s.location = "dungeon";
  assert.equal(checkWash(state, s.id, "grind").ok, false);
  s.location = "space";
  assert.equal(washMark(state, s.id, "grind").ok, true);
  assert.equal(state.points, 5);
  assert.equal(marksOf(s).length, 0);
  assert.equal(s.worldRuns[d.id], undefined);
});

test("舊存檔沒有烙印欄位照常讀、照常玩；有烙印的存檔讀回來不掉", () => {
  const { state, s } = one();
  const old = deserialize(serialize(state));
  assert.deepEqual(marksOf(old.samsarites[0]), []);
  assert.equal(subStat(old.samsarites[0], "speed"), 20);
  assert.equal(bioOf(old, old.samsarites[0]).marks, undefined);
  s.marks = [mark("chase")];
  s.worldRuns = { [worldOf("chase").id]: 3 };
  const loaded = deserialize(serialize(state)).samsarites[0];
  assert.deepEqual(loaded.marks, s.marks);
  assert.deepEqual(loaded.worldRuns, s.worldRuns);
  assert.equal(bioOf(state, s).marks.length, 1);
});

test("小人胸口畫得出徽章；沒有烙印的人外觀資料不變", () => {
  const { s } = one();
  assert.equal("marks" in lookOf(s), false);
  s.marks = [mark("yin"), mark("trap")];
  assert.deepEqual(lookOf(s).marks, ["yin", "trap"]);
  assert.equal((figureSvg(lookOf(s)).match(/mark-badge/g) ?? []).length, 2);
});
