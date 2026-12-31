// 新手保護期：前 CONFIG.newbie.runs 趟出征推薦戰力減半，第 runs+1 趟起恢復
import test from "node:test";
import assert from "node:assert/strict";

import { CONFIG } from "../src/data/config.js";
import { createNewGame } from "../src/engine/core.js";
import { startRun, dungeonOfRun, newbieRunsLeft, nextRunView, clearChance } from "../src/engine/dungeon.js";
import { autoTargets } from "../src/engine/dispatch.js";
import { getDungeon } from "../src/data/dungeons.js";

const R = getDungeon("ghost_village").recommendedPower;
const half = Math.round(R * CONFIG.newbie.rMult);

/** 派一趟、把人放回主神空間（只看開場狀態，不跑房間） */
function sortie(state) {
  const r = startRun(state, "ghost_village", [state.samsarites[0].id]);
  assert.equal(r.ok, true, r.reason);
  state.runs = [];
  state.samsarites.forEach((s) => (s.location = "space"));
  return r.run;
}

test("新遊戲：剩 10 趟，推薦戰力顯示減半、通關率較高", () => {
  const state = createNewGame(3);
  assert.equal(newbieRunsLeft(state), CONFIG.newbie.runs);
  const d = getDungeon("ghost_village");
  const view = nextRunView(state, d);
  assert.equal(view.recommendedPower, half);
  assert.equal(nextRunView(state, view).recommendedPower, half); // 不會減兩次
  assert.equal(d.recommendedPower, R); // 資料表不動
  assert.ok(clearChance(state, state.samsarites, view) > clearChance(state, state.samsarites, d));
});

test("第 1～10 趟減半，第 11 趟恢復；減半的場次整場維持減半", () => {
  const state = createNewGame(3);
  const runs = [];
  for (let i = 0; i < CONFIG.newbie.runs; i++) runs.push(sortie(state));
  assert.equal(newbieRunsLeft(state), 0);
  for (const run of runs) assert.equal(dungeonOfRun(run).recommendedPower, half);
  const eleventh = sortie(state);
  assert.equal(eleventh.newbie, undefined);
  assert.equal(dungeonOfRun(eleventh).recommendedPower, R);
});

test("自動派遣的目標也用減半後的 R", () => {
  const state = createNewGame(3);
  for (const t of autoTargets(state)) assert.equal(t.dungeon.newbie, true);
  state.nextRunId = CONFIG.newbie.runs + 1;
  for (const t of autoTargets(state)) assert.equal(t.dungeon.newbie, undefined);
});

test("舊存檔打過超過 10 趟就沒有保護（含沒有流水號的很舊存檔）", () => {
  const state = createNewGame(3);
  state.nextRunId = 50;
  assert.equal(newbieRunsLeft(state), 0);
  state.nextRunId = 1;
  state.dungeonStats.ghost_village = { attempts: 30, clears: 20, intel: 0 };
  assert.equal(newbieRunsLeft(state), 0);
});
