import test from "node:test";
import assert from "node:assert/strict";
import { claimTab, TAB_KEY } from "../src/ui/tabGuard.js";

/** 假的瀏覽器：寫 localStorage 時，「其他」分頁收到 storage 事件 */
function browser() {
  const tabs = [];
  return (onLost, id) => {
    const tab = { handler: null };
    tabs.push(tab);
    const win = { addEventListener: (_, fn) => (tab.handler = fn) };
    const storage = { setItem: (key, newValue) => tabs.filter((t) => t !== tab).forEach((t) => t.handler({ key, newValue })) };
    claimTab(onLost, { win, storage, id });
    return tab;
  };
}

test("兩個分頁：新開的接手，舊的只收到一次通知", () => {
  const open = browser();
  let a = 0, b = 0;
  const first = open(() => a++, "a");
  assert.equal(a, 0);
  open(() => b++, "b");
  assert.deepEqual([a, b], [1, 0]);
  open(() => {}, "c");
  assert.deepEqual([a, b], [1, 1]);
  first.handler({ key: TAB_KEY, newValue: "d" });
  assert.equal(a, 1);
});

test("別的資料變動不算被接手", () => {
  const open = browser();
  let a = 0;
  const tab = open(() => a++, "a");
  tab.handler({ key: "zhushen-sim-save-v1", newValue: "{}" });
  tab.handler({ key: TAB_KEY, newValue: null });
  tab.handler({ key: null, newValue: null });
  assert.equal(a, 0);
});
