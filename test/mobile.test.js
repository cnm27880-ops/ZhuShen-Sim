import { test } from "node:test";
import assert from "node:assert/strict";
import { fanOffset, nearestIndex, deckCardHtml } from "../src/ui/mobile.js";

const view = { id: 7, name: "阿<角>", rank: "A", power: 128, sanity: 30, grudge: 0, figure: "<svg></svg>", tags: [{ name: "怪力", rarity: "SR" }], status: "健康", recent: "", followed: false };

test("扇形角度：中間 0，左右最多到 -1／1", () => {
  assert.equal(fanOffset(200, 200, 280), 0);
  assert.equal(fanOffset(480, 200, 280), 1);
  assert.equal(fanOffset(-800, 200, 280), -1);
  assert.equal(fanOffset(100, 200, 0), 0);
});

test("找最靠中間的牌", () => {
  assert.equal(nearestIndex([100, 390, 680], 100), 0);
  assert.equal(nearestIndex([100, 390, 680], 400), 1);
  assert.equal(nearestIndex([100, 390, 680], 9999), 2);
});

test("手機小人卡：兩顆按鈕、名字要跳脫、理智低有紅條", () => {
  const html = deckCardHtml(view);
  assert.match(html, /data-action="open-detail" data-id="7"/);
  assert.match(html, /data-action="toggle-follow" data-id="7"[^>]*>鎖定視角</);
  assert.match(html, /阿&lt;角&gt;/);
  assert.match(html, /bar low/);
  assert.doesNotMatch(html, /怨氣/);
  const other = deckCardHtml({ ...view, followed: true, grudge: 50 });
  assert.match(other, />取消鎖定</);
  assert.match(other, /怨氣/);
});
