// 墓園瘦身：舊的死亡紀錄只留摘要，存檔才不會大到傳不上雲端
import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG } from "../src/data/config.js";
import { createNewGame, createSamsarite, recycle, serialize, deserialize } from "../src/engine/core.js";
import { graveBio, bioOf } from "../src/engine/life.js";
import { buildScorePayload } from "../src/engine/scoreboard.js";

/** 回收 count 個人，回傳狀態 */
function bury(count) {
  const state = createNewGame(7);
  for (let i = 0; i < count; i++) {
    const s = createSamsarite(state, "C");
    s.location = "space";
    state.samsarites.push(s);
    assert.equal(recycle(state, s.id), true);
  }
  return state;
}

test("超過上限後：人一個都不少，最舊的只留摘要、最新的保留完整傳記", () => {
  const state = bury(CONFIG.graveyard.fullBios + 30);
  assert.equal(state.graveyard.length, CONFIG.graveyard.fullBios + 30);
  assert.equal(state.graveyard.filter((g) => g.bio.short).length, 30);
  assert.equal(state.graveyard[29].bio.short, true);
  assert.ok(state.graveyard[30].bio.life.length > 0);
  assert.ok(JSON.stringify(state.graveyard[0]).length < JSON.stringify(state.graveyard.at(-1)).length / 2);

  const shown = graveBio(state, 0);
  assert.equal(shown.name, state.graveyard[0].name);
  assert.equal(shown.cause, state.graveyard[0].cause);
  assert.equal(shown.power, state.graveyard[0].bio.power);
  assert.match(shown.life[0].text, /只留下摘要/);
  assert.ok(Array.isArray(shown.tags) && Array.isArray(shown.achievements) && Array.isArray(shown.relations.likes));
});

test("摘要仍保有親子關係與排行榜要用的數字", () => {
  const state = bury(CONFIG.graveyard.fullBios);
  const parent = createSamsarite(state, "C");
  const child = createSamsarite(state, "C");
  child.parents = [parent.id];
  parent.location = child.location = "space";
  state.samsarites.push(parent, child);
  Object.assign(state.graveyard[0].bio, { power: 88888, joinedDay: 1, deathDay: 500, parentIds: [parent.id] });
  recycle(state, child.id);
  assert.equal(state.graveyard[0].bio.short, true);
  assert.equal(bioOf(state, parent).children.length, 2); // 剛回收的 child 與墓園第一位
  const score = buildScorePayload(state);
  assert.equal(score.power, 88888);
  assert.equal(score.life, 499);
});

test("舊存檔（完整格式、沒瘦身過）讀檔時就瘦身，再存一次內容不變", () => {
  const state = bury(3);
  const old = structuredClone(state.graveyard[0]);
  old.bio = graveBio(state, 0); // 完整格式：有 tags、沒有 tagIds
  state.graveyard = Array.from({ length: CONFIG.graveyard.fullBios + 5 }, () => structuredClone(old));
  const loaded = deserialize(serialize(state));
  assert.equal(loaded.graveyard.filter((g) => g.bio.short).length, 5);
  assert.equal(loaded.graveyard[0].bio.tags, undefined);
  assert.equal(graveBio(loaded, 0).tags.length, old.bio.tags.length);
  assert.equal(serialize(deserialize(serialize(loaded))), serialize(loaded));
});
