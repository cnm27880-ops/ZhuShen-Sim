// A2 第 1、2 步：空間 Lv.6／Lv.7（靠侵蝕升級）、基因鎖第 5／6 階、超神級卡池、自動侵蝕優先補未過世界
import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/data/config.js";
import { DUNGEONS } from "../src/data/dungeons.js";
import { createNewGame, currentDay, createSamsarite, serialize, deserialize, shopTier, checkGacha, pullGacha } from "../src/engine/core.js";
import { spaceGate, passSpaceGate } from "../src/engine/erosion.js";
import { pendingFinale, openFinale } from "../src/engine/ending.js";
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
  assert.deepEqual([spaceGate(state).level, spaceGate(state).star, spaceGate(state).done], [7, 4, 0]);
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
  state.autoFee = { unpaid: { erosion: true } }; // 欠侵蝕維護費：當天不排侵蝕
  assert.ok(!planAutoDispatch(state)?.erosion);
  state.autoFee.unpaid.erosion = false;
  pass(state, [WORLDS[0].id]);
  state.spaceLevel = 7; // 沒有下一個升級關卡了
  while (currentDay(state) < CONFIG.ending.finale.openDay) state.tick += 1;
  const final = planAutoDispatch(state); // 最終戰開著：先打尾王（剛好要求的星級）
  assert.deepEqual([final.dungeon.id, final.erosion], [CONFIG.ending.finale.dungeonId, CONFIG.ending.finale.star]);
  state.ending.finale = { day: 1, star: 3, party: [], seen: true };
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

test("Lv.7 關卡：第 5 章一般世界任 4 個打過 4★ 就升級，開商店第 8 階", () => {
  const state = setup({ level: 6 });
  pass(state, WORLDS.map((d) => d.id), 3);
  pass(state, WORLDS.slice(0, 3).map((d) => d.id), 4);
  assert.deepEqual([spaceGate(state).done, spaceGate(state).need, spaceGate(state).total], [3, 4, 5]);
  assert.equal(passSpaceGate(state), 0);
  pass(state, [WORLDS[3].id], 4);
  assert.equal(passSpaceGate(state), 7);
  assert.equal(shopTier(state), 8);
  assert.equal(spaceGate(state), null);
  const low = setup({ level: 5 });
  pass(low, WORLDS.map((d) => d.id), 4);
  assert.equal(passSpaceGate(low), 6, "一次只升一級");
  assert.equal(passSpaceGate(low), 7);
});

test("基因鎖第 6 階：要 S 級、Lv.7、800000 積分與 60 顆侵蝕結晶", () => {
  const state = setup({ level: 6 });
  const s = state.samsarites[0];
  s.geneLock = 5;
  s.enhanceCount = 25;
  state.erosionCrystals = 70;
  assert.match(checkBreakGene(state, s.id).reason, /Lv\.7/);
  state.spaceLevel = 7;
  const before = state.points;
  assert.equal(breakGene(state, s.id).ok, true);
  assert.equal(state.erosionCrystals, 10);
  assert.equal(before - state.points, 800000);
  assert.equal(s.geneLock, 6);
  assert.equal(enhanceCapOf(s), 30);
});

test("超神級卡池：要 Lv.7 與 5 顆侵蝕結晶，扣款扣結晶，第 4 抽保底 S", () => {
  const state = setup({ level: 6 });
  state.erosionCrystals = 100;
  assert.match(checkGacha(state, "super").reason, /Lv\.7/);
  state.spaceLevel = 7;
  state.erosionCrystals = 4;
  assert.match(checkGacha(state, "super").reason, /侵蝕結晶/);
  assert.equal(pullGacha(state, "super"), null);
  state.erosionCrystals = 100;
  state.gacha.pools.super.pity = 3;
  const before = state.points;
  const s = pullGacha(state, "super");
  assert.equal(s.rank, "S");
  assert.equal(before - state.points, 200000);
  assert.equal(state.erosionCrystals, 95);
});

// ───────── A2 第 3 步：主線最終戰 ─────────

/** 從同一個起點換種子打尾王，回傳第一個成功通關的存檔 */
const onDay = (state, day) => {
  while (currentDay(state) < day) state.tick += 1; // 只撥時間，不跑遊戲
  return state;
};
function bossClear({ level = 7, star = CONFIG.ending.finale.star, day = CONFIG.ending.finale.openDay } = {}) {
  for (let seed = 1; seed <= 30; seed++) {
    const state = onDay(setup({ level, seed, power: 3e7 }), day);
    state.mandatory.lastDay = day; // 剛撥完時間，先不要冒出強制任務
    const r = startRun(state, "ch5_boss", state.samsarites.map((s) => s.id), { erosion: star });
    assert.equal(r.ok, true, r.reason);
    for (let i = 0; i < 40 && state.runs.length; i++) step(state);
    if (state.lastRun.success) return state;
  }
  assert.fail("30 個種子都沒成功通關過，不合理");
}

test("最終戰：Lv.7 用指定星級以上打贏尾王 = 主線結局，存檔讀回來還在、遊戲沒有結束", () => {
  const fresh = setup({ level: 7 });
  assert.equal(pendingFinale(fresh).dungeonId, "ch5_boss");
  assert.equal(pendingFinale(setup({ level: 6 })), null);
  const state = bossClear();
  assert.equal(state.ending.finale.star, CONFIG.ending.finale.star);
  assert.ok(state.ending.finale.party.length > 0);
  assert.equal(state.ending.finale.seen, false);
  assert.ok(!state.gameOver);
  assert.equal(pendingFinale(state), null);
  assert.ok(state.chronicles.some((c) => c.text.includes("原初神座中樞") || c.text.includes(DUNGEONS.find((d) => d.id === "ch5_boss").name)));
  assert.deepEqual(deserialize(serialize(state)).ending.finale, state.ending.finale);
});

test("最終戰：開放日前打贏不算，自動派遣也不搶著打；到了開放日才算", () => {
  const early = bossClear({ day: CONFIG.ending.finale.openDay - 50 });
  assert.ok(!early.ending.finale);
  assert.equal(pendingFinale(early).openDay, CONFIG.ending.finale.openDay);
  assert.equal(openFinale(early), null);
  assert.equal(openFinale(onDay(early, CONFIG.ending.finale.openDay)).dungeonId, "ch5_boss");
});

test("最終戰：星級不夠、或空間還沒到 Lv.7，打贏尾王不算", () => {
  assert.ok(!bossClear({ star: CONFIG.ending.finale.star - 1 }).ending.finale);
  assert.ok(!bossClear({ level: 6 }).ending.finale);
});
