// 日誌上方「要你決定」卡片（位面／UI 第 2 步）：只改畫面，按鈕沿用原本的動作
import { test } from "node:test";
import assert from "node:assert/strict";
import { createNewGame, createSamsarite } from "../src/engine/core.js";
import { decideHtml } from "../src/ui/decide.js";
import { CONFIG } from "../src/data/config.js";

function setup() {
  const state = createNewGame(21);
  state.points = 1000;
  state.samsarites = [createSamsarite(state, "C"), createSamsarite(state, "C")];
  return { state, a: state.samsarites[0], b: state.samsarites[1] };
}
const wishFor = (state, s, over = {}) => ({ id: state.nextWishId++, kind: "eat", mode: "pay", samsariteId: s.id, createdDay: 1, deadlineDay: 4, status: "pending", params: { cost: 50 }, text: "", ...over });

test("沒有事件時整塊是空的", () => {
  const { state } = setup();
  assert.equal(decideHtml(state), "");
});

test("許願卡：答應／拒絕帶著許願編號；付不起時答應按不下去", () => {
  const { state, a, b } = setup();
  const w = wishFor(state, a);
  state.wishes = [w, wishFor(state, b)];
  const html = decideHtml(state);
  assert.equal(html.match(/decide-card wish/g).length, 2, "每個待回覆的許願各一張卡");
  assert.match(html, new RegExp(`data-action="accept-wish" data-id="${w.id}">答應`));
  assert.match(html, new RegExp(`data-action="refuse-wish" data-id="${w.id}">拒絕`));
  state.points = -1e9;
  assert.match(decideHtml(state), new RegExp(`data-action="accept-wish" data-id="${w.id}" disabled`));
});

test("進行中的許願只剩一顆查清單的按鈕", () => {
  const { state, a } = setup();
  state.wishes = [wishFor(state, a, { status: "active" })];
  const html = decideHtml(state);
  assert.doesNotMatch(html, /decide-card/);
  assert.match(html, /data-action="open-wishes">進行中的許願 1</);
});

test("主神搞事卡：照辦與花積分化解；突襲任務進行中留一顆按鈕", () => {
  const { state, a } = setup();
  state.god.pending = { id: 1, kind: "shock", mode: "shock", targetId: a.id, createdDay: 1, deadlineDay: 3, params: { mult: 1 }, text: "" };
  const html = decideHtml(state);
  assert.match(html, /data-action="accept-god">照辦/);
  assert.match(html, new RegExp(`data-action="resolve-god">花 ${CONFIG.godEvent.kinds.shock.resolveCost} 分化解`));
  state.god.pending = null;
  state.god.mission = { samsariteId: a.id, dungeonId: "ghost_village", deadlineDay: 9, reward: 1, penalty: 1 };
  assert.match(decideHtml(state), /data-action="open-god">突襲任務進行中/);
});

test("隊員衝突卡：調停、補償兩邊、放假兩邊；名字有跳脫", () => {
  const { state, a, b } = setup();
  a.name = "<b>甲";
  state.tension.pending = [{ id: 7, kind: "quarrel", aId: a.id, bId: b.id, level: 1, createdDay: 1, deadlineDay: 5 }];
  const html = decideHtml(state);
  assert.match(html, /data-action="tension-mediate" data-id="7" title="[^"]*">調停 \d+%/);
  assert.equal(html.match(/data-action="tension-comp"/g).length, 2);
  assert.equal(html.match(/data-action="tension-sep"/g).length, 2);
  assert.match(html, /data-action="open-tension">麻煩清單/);
  assert.doesNotMatch(html, /<b>甲/);
});

test("遊戲結束後不再出卡", () => {
  const { state, a } = setup();
  state.wishes = [wishFor(state, a)];
  state.gameOver = true;
  assert.equal(decideHtml(state), "");
});
