// 主題卡池（露葵 2026-12-24 拍板）：抽卡時本週主題套裝的 3 個標籤權重 ×1.5，跟著 7 天週期輪替
import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/data/config.js";
import { ACH_SETS } from "../src/data/achievementSets.js";
import { createNewGame, createSamsarite, pullGacha } from "../src/engine/core.js";
import { rollTags, themeOfDay } from "../src/engine/tags.js";

const sets = ACH_SETS.filter((s) => s.kind === "tags");
const rolls = (boost, n = 20000, seed = 11) => {
  const state = createNewGame(seed);
  const count = {};
  for (let i = 0; i < n; i++) for (const id of rollTags(state, boost)) count[id] = (count[id] ?? 0) + 1;
  return (ids) => ids.reduce((a, id) => a + (count[id] ?? 0), 0) / n;
};

test("主題照套裝順序輪替，每 7 天換一套，6 週後回到第一套", () => {
  assert.equal(CONFIG.tags.themeWeightMult, 1.5);
  assert.equal(sets.length, 6);
  for (let w = 0; w < sets.length * 2; w++) {
    const day = w * CONFIG.gacha.resetDays + 1;
    assert.equal(themeOfDay(day).set.id, sets[w % sets.length].id);
    assert.equal(themeOfDay(day + 6).set.id, sets[w % sets.length].id);
    assert.equal(themeOfDay(day).daysLeft, 7);
    assert.equal(themeOfDay(day + 6).daysLeft, 1);
  }
});

test("加權後主題標籤比較常出現，沒傳主題就跟以前一樣", () => {
  for (const set of sets) {
    const plain = rolls(null)(set.members);
    const boosted = rolls(new Set(set.members))(set.members);
    assert.ok(boosted > plain * 1.05, `${set.name}: ${plain} → ${boosted}`);
  }
  const a = createNewGame(3);
  const b = createNewGame(3);
  for (let i = 0; i < 50; i++) assert.deepEqual(rollTags(a, new Set()), rollTags(b));
});

test("抽卡吃本週主題；其他來源的新人（開局、救濟等走 createSamsarite）不吃", () => {
  const [first, second] = sets;
  const freq = (make) => {
    const state = createNewGame(9);
    state.points = 1e12;
    let hit = 0;
    for (let i = 0; i < 3000; i++) hit += make(state).tags.filter((id) => first.members.includes(id)).length;
    return hit / 3000;
  };
  const pullOn = (day) => (state) => {
    state.tick = (day - 1) * CONFIG.ticksPerDay;
    return pullGacha(state, "basic");
  };
  const themed = freq(pullOn(1)); // 第 1 週：主題是 first
  const other = freq(pullOn(1 + CONFIG.gacha.resetDays)); // 第 2 週：主題換成 second
  const direct = freq((state) => createSamsarite(state, "C"));
  assert.equal(themeOfDay(1 + CONFIG.gacha.resetDays).set.id, second.id);
  assert.ok(themed > other * 1.1, `主題週 ${themed} vs 非主題週 ${other}`);
  assert.ok(themed > direct * 1.1, `主題週 ${themed} vs 非抽卡 ${direct}`);
});
