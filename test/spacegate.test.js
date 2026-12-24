// A2 第 1 步：空間 Lv.6（靠侵蝕升級）、基因鎖第 5 階、自動侵蝕優先補未過世界
import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/data/config.js";
import { DUNGEONS } from "../src/data/dungeons.js";
import { createNewGame, createSamsarite, serialize, deserialize, shopTier } from "../src/engine/core.js";
import { spaceGate, passSpaceGate } from "../src/engine/erosion.js";
import { startRun } from "../src/engine/dungeon.js";
import { planAutoDispatch, step } from "../src/engine/dispatch.js";
import { breakGene, checkBreakGene, enhanceCapOf } from "../src/engine/growth.js";

const WORLDS = DUNGEONS.filter((d) => d.chapter === 5 && !d.boss);

function setup({ level = 5, seed = 5, rank = "S", power = 3e6 } = {}) {
  const state = createNewGame(seed);
  state.samsarites = [];
  state.spaceLevel = level;
  state.points = 5e6;
  for (let i = 0; i < 4; i++) {
    const s = createSamsarite(state, rank);
    s.tags = [];
    s.stats.power = power;
    state.samsarites.push(s);
  }
  for (const d of DUNGEONS) state.dungeonStats[d.id] = { attempts: 1, clears: 1, intel: 0.09 };
  for (let ch = 1; ch <= 5; ch++) state.chapterClearDay[ch] = 1;
  return state;
}
const pass = (state, ids, star = 2) => ids.forEach((id) => (state.dungeonStats[id].maxStar = star));

test("Lv.6 關卡：第 5 章 5 個一般世界都 2★ 才升級；尾王不算、1★ 不算", () => {
  assert.equal(WORLDS.length, 5);
  const state = setup();
  assert.deepEqual([spaceGate(state).level, spaceGate(state).done, spaceGate(state).total], [6, 0, 5]);
  pass(state, WORLDS.slice(0, 4).map((d) => d.id));
  pass(state, [WORLDS[4].id], 1);
  pass(state, ["ch5_boss"], 5);
  assert.equal(spaceGate(state).done, 4);
  assert.equal(passSpaceGate(state), 0);
  pass(state, [WORLDS[4].id]);
  assert.equal(passSpaceGate(state), 6);
  assert.equal(state.spaceLevel, 6);
  assert.equal(spaceGate(state), null);
  assert.equal(shopTier(state), 7);
  const low = setup({ level: 4 });
  pass(low, WORLDS.map((d) => d.id));
  assert.equal(passSpaceGate(low), 0, "一次只升一級：Lv.4 不能直接跳到 6");
});

test("實際出征：最後一個世界侵蝕 2★ 成功通關就升到 Lv.6（讀舊存檔也一樣）", () => {
  for (let seed = 1; seed <= 30; seed++) {
    let state = setup({ seed, power: 3e7 });
    pass(state, WORLDS.slice(1).map((d) => d.id));
    state = deserialize(serialize(state));
    const r = startRun(state, WORLDS[0].id, state.samsarites.map((s) => s.id), { erosion: 2 });
    assert.equal(r.ok, true, r.reason);
    for (let i = 0; i < 40 && state.runs.length; i++) step(state);
    if (!state.lastRun.success) continue;
    assert.equal(state.spaceLevel, 6);
    assert.equal(state.lastRun.levelUp, 6);
    return;
  }
  assert.fail("30 個種子都沒成功通關過，不合理");
});

test("自動侵蝕：有關卡時先打還沒過的世界（打剛好要求的星級），升級後回到挑高獎勵世界", () => {
  const state = setup({ power: 3e7 });
  state.board.slots = [];
  state.autoStrategy = "off";
  state.autoErosion = true;
  pass(state, WORLDS.slice(1).map((d) => d.id));
  const plan = planAutoDispatch(state);
  assert.equal(plan.dungeon.id, WORLDS[0].id);
  assert.equal(plan.erosion, 2);
  pass(state, [WORLDS[0].id]);
  state.spaceLevel = 6;
  const after = planAutoDispatch(state);
  assert.equal(after.erosion, CONFIG.erosion.maxStar);
});

test("基因鎖第 5 階：要 S 級、Lv.6、300000 積分與 20 顆侵蝕結晶；輪迴者不能用私房錢自己突破", () => {
  const state = setup({ level: 6 });
  const s = state.samsarites[0];
  s.geneLock = 4;
  s.enhanceCount = 20;
  s.wallet = 1e9;
  state.erosionCrystals = 19;
  assert.match(checkBreakGene(state, s.id).reason, /侵蝕結晶/);
  state.erosionCrystals = 25;
  assert.match(checkBreakGene(state, s.id, { payer: "wallet" }).reason, /主管/);
  state.spaceLevel = 5;
  assert.match(checkBreakGene(state, s.id).reason, /Lv\.6/);
  state.spaceLevel = 6;
  const before = state.points;
  assert.equal(breakGene(state, s.id).ok, true);
  assert.equal(state.erosionCrystals, 5);
  assert.equal(before - state.points, 300000);
  assert.equal(s.geneLock, 5);
  assert.equal(enhanceCapOf(s), 25);
  const other = setup({ level: 6, rank: "A" });
  other.samsarites[0].geneLock = 3;
  assert.match(checkBreakGene(other, other.samsarites[0].id).reason, /上限/, "A 級停在第 3 階");
});

test("舊存檔：世界沒有最高星級紀錄時當 0★，不會壞掉", () => {
  const state = setup();
  for (const d of DUNGEONS) delete state.dungeonStats[d.id].maxStar;
  const back = deserialize(serialize(state));
  assert.equal(spaceGate(back).done, 0);
});
