// 4-C 收集冊與成就面板：純 HTML 產生器。重點是劇透規則——收集冊未收集顯示「？？？」但保留世界與章節；成就面板套裝成員顯示名稱。
import test from "node:test";
import assert from "node:assert/strict";

import { TAGS, getTag } from "../src/data/tags.js";
import { DUNGEONS } from "../src/data/dungeons.js";
import { ACH_SETS } from "../src/data/achievementSets.js";
import { createNewGame } from "../src/engine/core.js";
import { collectionEntries, BOOK_CATEGORIES } from "../src/engine/collectionBook.js";
import { recordTag } from "../src/engine/collectionBook.js";
import { collectionPanelHtml } from "../src/ui/collectionPanel.js";

function fresh() {
  const state = createNewGame(5);
  for (const s of state.samsarites) s.tags = [];
  state.collectionBook.tags = {};
  state.achievements = { sets: {}, counts: {} };
  return state;
}

test("每個分頁與類別都能產生 HTML、沒有 undefined／NaN", () => {
  const state = fresh();
  for (const cat of BOOK_CATEGORIES) {
    const html = collectionPanelHtml(state, { tab: "book", cat }, "<button>關閉</button>");
    assert.ok(html.length > 200, cat);
    assert.ok(!/undefined|NaN|\[object/.test(html), `${cat}: ${html.match(/undefined|NaN|\[object/)}`);
  }
  const ach = collectionPanelHtml(state, { tab: "ach" });
  assert.ok(!/undefined|NaN|\[object/.test(ach));
  assert.ok(ach.includes("已解鎖 <b>0 / 34</b>"));
});

test("收集冊劇透：沒收集到的標籤名稱不出現，只有「？？？」；收集到的才顯示名稱", () => {
  const state = fresh();
  const lockedName = TAGS[0].name;
  let html = collectionPanelHtml(state, { tab: "book", cat: "tags" });
  assert.ok(!html.includes(lockedName), "未收集不顯示名稱");
  assert.ok(html.includes("？？？"));
  recordTag(state, TAGS[0].id);
  html = collectionPanelHtml(state, { tab: "book", cat: "tags" });
  assert.ok(html.includes(lockedName), "收集後顯示名稱");
});

test("收集冊劇透：物品／事件／奇物／房間 未收集的名稱不出現，但世界名稱與章節標題照常顯示", () => {
  const state = fresh();
  for (const cat of ["items", "events", "relics", "rooms"]) {
    const html = collectionPanelHtml(state, { tab: "book", cat });
    for (const e of collectionEntries(state, cat)) {
      if (cat === "rooms") for (const r of e.rooms) assert.ok(!html.includes(`<b>${r.name}</b>`), `${cat} ${r.name}`);
      else assert.ok(!html.includes(`<b>${e.name}</b>`), `${cat} ${e.name}`);
    }
    for (let c = 1; c <= 5; c++) assert.ok(html.includes(`第 ${c} 章`), `${cat} 章節 ${c}`);
    assert.ok(html.includes(DUNGEONS[0].name), `${cat} 世界名稱`);
  }
});

test("收集到的物品、事件顯示名稱", () => {
  const state = fresh();
  state.collection.push("ghost_talisman");
  state.dungeonEvents.seen = { ev_ch1_01_a: 2 };
  assert.ok(collectionPanelHtml(state, { tab: "book", cat: "items" }).includes("破局者手札"));
  const ev = collectionPanelHtml(state, { tab: "book", cat: "events" });
  assert.ok(ev.includes("通風管裡的暗格") && ev.includes("遇到 2 次"));
});

test("成就面板：8 個套裝的成員名稱全部顯示（含未收集）；已收集的成員有 got 標記", () => {
  const state = fresh();
  const html = collectionPanelHtml(state, { tab: "ach" });
  for (const s of ACH_SETS) assert.ok(html.includes(s.name), s.name);
  for (const name of ["恐怖片作死專家", "凶宅試睡員", "薛丁格的勇氣", "通風管裡的暗格", "牆上的血字倒數", "搶奪防毒面具", "破局者手札", "防爆機關護具", "洞悉死門之眼"]) assert.ok(html.includes(name), name);
  assert.ok(!html.includes('ach-mem got'));
  recordTag(state, "horror_fool");
  assert.ok(collectionPanelHtml(state, { tab: "ach" }).includes(`ach-mem got">${getTag("horror_fool").name}`));
});

test("成就面板：已解鎖顯示天數與獎勵、未解鎖顯示進度；加成與上限並列", () => {
  const state = fresh();
  for (const m of ACH_SETS[0].members) recordTag(state, m);
  state.achievements.counts.defect = 3;
  const html = collectionPanelHtml(state, { tab: "ach" });
  assert.ok(html.includes("已解鎖・第 1 天"));
  assert.ok(html.includes("情報獲取 +2%"));
  assert.ok(html.includes("3 / 5"), "叛逃 5 人的進度");
  assert.ok(html.includes("上限 +10%") && html.includes("上限 -5%"), "上限顯示");
});
