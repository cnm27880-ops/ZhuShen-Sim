// 日誌「現場」版面：紀錄多記是誰、哪一趟（不改規則），畫面端的分組
import { test } from "node:test";
import assert from "node:assert/strict";
import { createNewGame, emit, inRun, killSamsarite, serialize, deserialize } from "../src/engine/core.js";
import { startRun } from "../src/engine/dungeon.js";
import { step } from "../src/engine/dispatch.js";
import { buildFeed, personState, sortPeople, runHighlights, plainLine, dungeonTitle, bannerLine } from "../src/ui/feed.js";
import { INJURIES } from "../src/data/config.js";

const keyOf = ((m = new Map()) => (e) => m.get(e) ?? m.set(e, m.size + 1).get(e))();

test("一般紀錄：記下文字裡提到的人；沒提到任何人就不加欄位", () => {
  const state = createNewGame(1);
  const s = state.samsarites[0];
  emit(state, "karma", `${s.name} 做了一件事。`);
  assert.deepEqual(state.log.at(-1).who, [{ id: s.id, name: s.name, rank: s.rank }]);
  assert.equal(state.log.at(-1).run, undefined);
  emit(state, "system", "沒有提到任何人。");
  assert.equal(state.log.at(-1).who, undefined);
});

test("出勤中的紀錄都記上同一趟；離開副本後不再記", () => {
  const state = createNewGame(2);
  const before = state.log.length;
  const r = startRun(state, "ghost_village", [state.samsarites[0].id]);
  assert.ok(r.ok, r.reason);
  for (let i = 0; i < 40 && state.runs.length > 0; i++) step(state);
  assert.equal(state.runs.length, 0, "副本應該已經結算");
  const mine = state.log.slice(before);
  assert.ok(mine.length >= 2);
  const ran = mine.filter((e) => ["runStart", "roomPass", "roomFail", "runEnd"].includes(e.type));
  assert.ok(ran.length >= 3);
  assert.ok(ran.every((e) => e.run?.id === r.run.id && e.run.name), "副本的每一條都要有 run");
  assert.ok(mine.some((e) => e.type === "runEnd"), "結算那條也要記到");
  emit(state, "system", "副本外的事。");
  assert.equal(state.log.at(-1).run, undefined);
});

test("inRun 丟出錯誤時也會把標記拿掉", () => {
  const state = createNewGame(3);
  assert.throws(() => inRun({ id: 9, name: "x" }, () => { throw new Error("boom"); }));
  emit(state, "system", "之後的紀錄");
  assert.equal(state.log.at(-1).run, undefined);
});

test("死亡紀錄：人已移出名冊，仍記得是誰；存檔讀回來欄位還在", () => {
  const state = createNewGame(4);
  const s = state.samsarites[0];
  killSamsarite(state, s, "測試");
  const e = state.log.find((x) => x.type === "death");
  assert.deepEqual(e.who, [{ id: s.id, name: s.name, rank: s.rank }]);
  assert.deepEqual(deserialize(serialize(state)).log.find((x) => x.type === "death").who, e.who);
  assert.ok(!("who" in state.events.find((x) => x.type === "death")), "who 只進日誌，不進事件");
});

test("分組：最新在上、一趟一張卡、死亡另外跳大卡、連著的小事收起來", () => {
  const run = { id: 7, name: "副本" };
  const log = [
    { day: 1, type: "runStart", text: "出發", run },
    { day: 1, type: "roomPass", text: "過房", run },
    { day: 1, type: "death", text: "某某陣亡", run, who: [{ id: 1, name: "某某" }] },
    { day: 1, type: "runEnd", text: "結算", run },
    { day: 2, type: "healed", text: "傷好了" },
    { day: 2, type: "board", text: "任務榜輪換" },
    { day: 2, type: "drama", text: "吵架了" },
  ];
  const blocks = buildFeed(log, { keyOf });
  assert.deepEqual(blocks.map((b) => b.kind), ["card", "minor", "run", "big"]);
  const card = blocks.find((b) => b.kind === "run");
  assert.equal(card.head.text, "結算");
  assert.equal(card.done, true);
  assert.equal(card.entries.length, 4);
  assert.deepEqual(card.who.map((w) => w.id), [1]);
  assert.equal(blocks[1].entries.length, 2);
  // 單一分類分頁：不併趟次、不收小事
  assert.ok(buildFeed(log, { keyOf, runs: false, fold: false }).every((b) => b.kind !== "run" && b.kind !== "minor"));
});

test("舊存檔的紀錄（沒有 who、run）照樣一條條顯示", () => {
  const blocks = buildFeed([{ day: 1, type: "relation", text: "舊紀錄" }, { day: 1, type: "roomPass", text: "舊過房" }], { keyOf });
  assert.deepEqual(blocks.map((b) => b.kind), ["line", "card"]);
});

test("小人狀態文字與排序", () => {
  const base = { injury: 0, location: "space", vacationDays: 0, defyDays: 0, stats: { sanity: 80 } };
  assert.equal(personState(base, INJURIES), "待命");
  assert.equal(personState({ ...base, location: "dungeon", injury: 1 }, INJURIES), "輕傷・出勤中");
  assert.equal(personState({ ...base, stats: { sanity: 10 } }, INJURIES), "理智低");
  const list = [{ ...base, n: "閒" }, { ...base, n: "出勤", location: "dungeon" }, { ...base, n: "重傷", injury: 2 }];
  assert.deepEqual(sortPeople(list).map((s) => s.n), ["重傷", "出勤", "閒"]);
});

test("副本卡：只挑大事；房間過程、環境不列", () => {
  const entries = ["runStart", "env", "roomPass", "relation", "roomFail", "injury", "death", "runEnd"].map((type) => ({ type, text: type }));
  assert.deepEqual(runHighlights(entries).map((e) => e.type), ["relation", "death"]);
  assert.equal(plainLine("[密室殺陣・20%・走廊] 兩人打了起來。"), "兩人打了起來。");
  assert.equal(plainLine("✨ [喪屍危城・反鎖的車門] 理智 -10。"), "✨ 理智 -10。");
  assert.equal(bannerLine("🩸 警報：呂洋 目前重傷，建議先休養別再出隊。"), "呂洋 目前重傷，建議先休養別再出隊。");
  assert.equal(bannerLine("☠️ 最後 1 天：血腥任務還沒有人出發。"), "最後 1 天：血腥任務還沒有人出發。");
  assert.equal(dungeonTitle("密室殺陣"), "密室殺陣副本");
  assert.equal(dungeonTitle("主神強制任務"), "主神強制任務");
});

test("結算紀錄帶簡短結果，存檔讀回來還在", () => {
  const state = createNewGame(5);
  assert.ok(startRun(state, "ghost_village", [state.samsarites[0].id]).ok);
  for (let i = 0; i < 40 && state.runs.length > 0; i++) step(state);
  const end = state.log.find((e) => e.type === "runEnd");
  assert.match(end.brief.line, /房|全滅/);
  assert.ok(Array.isArray(end.brief.gains));
  assert.deepEqual(deserialize(serialize(state)).log.find((e) => e.type === "runEnd").brief, end.brief);
});
