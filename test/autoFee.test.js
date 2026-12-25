import { test } from "node:test";
import assert from "node:assert/strict";
import { CONFIG } from "../src/data/config.js";
import { createNewGame, serialize, deserialize } from "../src/engine/core.js";
import { autoFeeOf, autoFeeUnpaid, payAutoFee } from "../src/engine/autoFee.js";
import { step, tryAutoDispatch } from "../src/engine/dispatch.js";
import { dailyFacilities } from "../src/engine/facilities.js";

const atLevel = (lv, points) => {
  const state = createNewGame(1);
  state.spaceLevel = lv;
  state.points = points;
  return state;
};
/** 走到下一次自動派遣時段（只走一步） */
const toDispatchTick = (state) => {
  state.tick = CONFIG.auto.dispatchAtTick - 1;
  step(state);
};
const feeLogs = (state) => state.events.filter((e) => e.type === "automation").length;

test("維護費：Lv.1 免費，之後依空間等級；侵蝕在 Lv.4 前是 0", () => {
  const state = atLevel(1, 1000);
  assert.equal(autoFeeOf(state, "dispatch"), 0);
  assert.equal(payAutoFee(state, "dispatch"), true);
  assert.equal(state.points, 1000);
  state.spaceLevel = 7;
  assert.equal(autoFeeOf(state, "dispatch"), CONFIG.autoFee.dispatch[6]);
  state.spaceLevel = 3;
  assert.equal(autoFeeOf(state, "erosion"), 0);
});

test("維護費：付不起就不扣、不借債，只提示一次；有錢後恢復", () => {
  const state = atLevel(3, 5);
  assert.equal(payAutoFee(state, "dispatch"), false);
  assert.equal(payAutoFee(state, "dispatch"), false);
  assert.equal(state.points, 5);
  assert.equal(autoFeeUnpaid(state, "dispatch"), true);
  assert.equal(feeLogs(state), 1);
  state.points = 100;
  assert.equal(payAutoFee(state, "dispatch"), true);
  assert.equal(state.points, 100 - autoFeeOf(state, "dispatch"));
  assert.equal(autoFeeUnpaid(state, "dispatch"), false);
});

test("自動派遣：開著才收；沒開不收", () => {
  const on = atLevel(3, 10000);
  const off = atLevel(3, 10000);
  on.settings.autoDispatch = true;
  toDispatchTick(on);
  toDispatchTick(off);
  assert.equal(off.points - on.points, autoFeeOf(on, "dispatch"));
});

test("自動派遣欠費時一天最多派 1 隊，付清時照策略", () => {
  const build = () => {
    const state = atLevel(2, 100000);
    const base = state.samsarites[0];
    state.samsarites = Array.from({ length: 12 }, (_, i) => ({ ...structuredClone(base), id: `t${i}`, stats: { ...base.stats, power: 5000, hp: 5000, sanity: 100 } }));
    state.autoStrategy = "off";
    return state;
  };
  const paid = build();
  const broke = build();
  broke.autoFee = { unpaid: { dispatch: true } };
  assert.ok(tryAutoDispatch(paid) > 1, "對照組應該能派超過 1 隊");
  assert.equal(tryAutoDispatch(broke), CONFIG.autoFee.brokeMaxTeams);
});

test("自動建設：公庫高於安全水位（會動工的日子）才收；全部滿級不收", () => {
  const water = CONFIG.facility.safeWaterPerLevel * 3;
  const state = atLevel(3, water);
  dailyFacilities(state);
  assert.equal(state.points, water); // 開關沒開
  state.autoUpgradeFacilities = true;
  dailyFacilities(state);
  assert.equal(state.points, water - autoFeeOf(state, "build"));
  state.points = water - 1;
  dailyFacilities(state);
  assert.equal(state.points, water - 1); // 水位以下不動工、不收費，也不算欠費
  assert.equal(autoFeeUnpaid(state, "build"), false);
  state.points = water;
  for (const [id, d] of Object.entries(CONFIG.facility.defs)) state.facilities[id] = d.max;
  dailyFacilities(state);
  assert.equal(state.points, water);
});

test("舊存檔沒有維護費欄位也能讀、能收費", () => {
  const state = atLevel(2, 500);
  const old = JSON.parse(serialize(state));
  delete old.autoFee;
  const loaded = deserialize(JSON.stringify(old));
  assert.equal(autoFeeUnpaid(loaded, "dispatch"), false);
  assert.equal(payAutoFee(loaded, "dispatch"), true);
  assert.equal(loaded.points, 500 - autoFeeOf(loaded, "dispatch"));
});
