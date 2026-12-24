import { test } from "node:test";
import assert from "node:assert/strict";
import { figureSvg, cloudSvg, lookOf, EMOTES } from "../src/ui/figure.js";

const person = (extra = {}) => ({ id: 3, rank: "B", gear: {}, ...extra });

test("小人：沒穿裝備只有固定頭飾，同一個人每次一樣", () => {
  const look = lookOf(person());
  assert.equal(look.hand, null);
  assert.equal(look.back, null);
  assert.deepEqual(lookOf(person()), look);
});

test("小人：裝備會變成手持物、背飾、頭飾", () => {
  const look = lookOf(person({ gear: { weapon: "t1_01", armor: "t1_03", accessory: "t1_05" } }));
  assert.equal(look.hand[0], "gun"); // 制式衝鋒槍
  assert.equal(look.back[0], "cape");
  assert.equal(look.head[0], "goggles"); // 紅外線夜視儀
  assert.equal(lookOf(person({ gear: { weapon: "t1_02" } })).hand[0], "sword"); // 合金砍刀
});

test("小人：舊存檔沒有 gear 欄位、商品 id 失效都不會壞", () => {
  assert.doesNotThrow(() => figureSvg(lookOf({ id: 1, rank: "C" })));
  assert.doesNotThrow(() => figureSvg(lookOf(person({ gear: { weapon: "不存在" } }))));
});

test("小人：每種漫畫雲都畫得出來，SVG 裡沒有 undefined／NaN", () => {
  for (const key of Object.keys(EMOTES)) assert.match(cloudSvg(key), /^<svg class="cloud"/);
  assert.equal(cloudSvg(null), "");
  for (let id = 0; id < 12; id++) {
    const svg = figureSvg(lookOf(person({ id, gear: { weapon: "t1_02" } })));
    assert.doesNotMatch(svg, /undefined|NaN/);
  }
});
