import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG } from "../src/data/config.js";
import { DUNGEONS, getDungeon } from "../src/data/dungeons.js";
import { CORE_TRAITS } from "../src/data/planeTraits.js";
import { createNewGame, createSamsarite, serialize, deserialize } from "../src/engine/core.js";
import { applyErosion, layerOf } from "../src/engine/erosion.js";
import { traitList, traitPassBonus, traitRewardMult, traitExtraRestDays, traitFailSanity } from "../src/engine/planeTraits.js";
import { recordReturn, markByChance } from "../src/engine/marks.js";
import { retire, retireBlock, inherit, inheritBlock, legacyCost } from "../src/engine/legacy.js";
import { getTag } from "../src/data/tags.js";

const worldOf = (trait, chapter = 1) => DUNGEONS.find((d) => d.chapter === chapter && d.planeTrait === trait);

test("星級分三層，主線用得到的 0～4★ 完全照舊", () => {
  assert.deepEqual([0, 4, 5, 7, 8, 10].map(layerOf), ["surface", "surface", "deep", "deep", "core", "core"]);
  const d = worldOf("trap");
  const s4 = applyErosion(d, 4);
  assert.equal(s4.traitScale, undefined);
  assert.equal(s4.planeTrait2, undefined);
  assert.ok(CONFIG.space.erosionGates.every((g) => g.star < CONFIG.erosion.layers.deepStar));
  assert.ok(CONFIG.ending.finale.star < CONFIG.erosion.layers.deepStar);
});

test("深層特性加倍、核心多一條固定特性", () => {
  const d = worldOf("grind");
  const deep = applyErosion(d, 5);
  assert.equal(traitExtraRestDays(deep), 2 * CONFIG.planeTraits.grind.extraRestDays);
  assert.equal(deep.planeTrait2, undefined);
  const core = applyErosion(d, 8);
  assert.equal(core.planeTrait2, CORE_TRAITS[d.id]);
  assert.deepEqual(traitList(core).map((t) => t.trait), ["grind", CORE_TRAITS[d.id]]);
  for (const w of DUNGEONS) assert.ok(CORE_TRAITS[w.id] && CORE_TRAITS[w.id] !== w.planeTrait, w.id);
  assert.equal(traitFailSanity(applyErosion(worldOf("yin"), 5)), 2 * CONFIG.planeTraits.yin.failSanity);
  assert.equal(traitRewardMult(applyErosion(getDungeon(DUNGEONS.find((x) => x.boss).id), 5)), 1 + 2 * CONFIG.planeTraits.peril.rewardPct);
  // 資料表沒被改到
  assert.equal(d.traitScale, undefined);
  assert.equal(CONFIG.planeTraits.grind.extraRestDays, 1);
});

test("深層沒有吃到加成的隊伍，通過率不變；吃到的加倍", () => {
  const state = createNewGame(5);
  const s = createSamsarite(state, "C");
  s.luck = 0;
  const d = worldOf("trap");
  const party = [s];
  const base = traitPassBonus(state, party, applyErosion(d, 4));
  assert.ok(Math.abs(traitPassBonus(state, party, applyErosion(d, 5)) - 2 * base) < 1e-9);
});

test("深層以上活著回來有機會直接烙印，表層不抽亂數", () => {
  const state = createNewGame(7);
  const d = worldOf("chase");
  const s = createSamsarite(state, "C");
  const before = state.rngState;
  assert.equal(recordReturn(state, s, applyErosion(d, 4)), null);
  assert.equal(state.rngState, before);
  assert.equal(markByChance(s, applyErosion(d, 4)), false);
  assert.equal(markByChance(s, applyErosion(d, 5)), true);
  let got = 0;
  for (let i = 0; i < 400; i++) {
    const x = createSamsarite(state, "C");
    if (recordReturn(state, x, applyErosion(d, 5))) got++;
  }
  assert.ok(got > 40 && got < 130, `got ${got}`);
});

/** 一個名冊裡有老兵和新人的局 */
function setup() {
  const state = createNewGame(11);
  state.samsarites = [];
  const old = createSamsarite(state, "B");
  old.runs = CONFIG.stele.minRuns;
  old.wallet = 500;
  const young = createSamsarite(state, "C");
  young.runs = 0;
  state.samsarites.push(old, young);
  state.points = 10_000_000;
  state.erosionCrystals = 1000;
  return { state, old, young };
}

test("退役：條件、私房錢歸公庫、進紀念碑、不加英靈碑", () => {
  const { state, old, young } = setup();
  assert.ok(retireBlock(state, young));
  state.squad.captainId = old.id;
  assert.ok(retireBlock(state, old));
  state.squad.captainId = null;
  const points = state.points;
  assert.equal(retire(state, old.id).ok, true);
  assert.equal(state.points, points + 500);
  assert.equal(state.samsarites.length, 1);
  assert.equal(state.retirees[0].name, old.name);
  assert.equal(state.memorialStele.length, 0);
  young.runs = 99;
  assert.ok(retireBlock(state, young), "最後一位不能退");
});

test("傳承：付積分和結晶，新人拿到詞條，雙方都只能一次，價錢遞增", () => {
  const { state, old, young } = setup();
  old.tags = ["born_strong", "ex_customer_service", "broken_heart"];
  young.tags = ["crow_mouth"];
  retire(state, old.id);
  const r = state.retirees[0];
  assert.deepEqual(r.tagIds, ["born_strong", "ex_customer_service"], "後天詞條不傳");
  const cost = legacyCost(state);
  const points = state.points;
  assert.equal(inherit(state, r.id, young.id, "ex_customer_service").ok, true);
  assert.equal(state.points, points - cost.points);
  assert.equal(state.erosionCrystals, 1000 - cost.crystals);
  assert.deepEqual(young.tags, ["ex_customer_service"], "靈魂核心換掉原本的");
  assert.deepEqual(young.inheritedTags, ["ex_customer_service"]);
  assert.equal(young.tags.filter((t) => getTag(t).kind === "soul").length, 1);
  assert.ok(inheritBlock(state, r.id, young.id, "born_strong"));
  assert.ok(legacyCost(state).points > cost.points && legacyCost(state).crystals > cost.crystals);
});

test("傳承擋下：太資深、錢不夠、結晶不夠", () => {
  const { state, old, young } = setup();
  old.tags = ["born_strong"];
  young.tags = [];
  retire(state, old.id);
  const r = state.retirees[0];
  young.runs = CONFIG.legacy.heirMaxRuns + 1;
  assert.match(inheritBlock(state, r.id, young.id, "born_strong"), /新人/);
  young.runs = 0;
  state.points = 0;
  assert.match(inheritBlock(state, r.id, young.id, "born_strong"), /積分/);
  state.points = 10_000_000;
  state.erosionCrystals = 0;
  assert.match(inheritBlock(state, r.id, young.id, "born_strong"), /結晶/);
});

test("舊存檔沒有新欄位也能讀", () => {
  const state = createNewGame(3);
  const raw = JSON.parse(serialize(state));
  delete raw.retirees;
  delete raw.legacyCount;
  delete raw.coreClears;
  const loaded = deserialize(JSON.stringify(raw));
  assert.deepEqual([loaded.retirees, loaded.legacyCount, loaded.coreClears], [[], 0, {}]);
});
