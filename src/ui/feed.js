// 主神監控日誌的「現場」分組規則：把一條條紀錄整理成大卡、一般卡、一趟副本一張卡、收起來的小事。
// 純函式，不碰 DOM（畫面在 main.js），所以可以用 Node 測試。只讀 state.log，不改存檔。

/** 這幾種單獨放大卡（就算在副本裡發生，也另外跳出來，才不會被淹沒） */
export const BIG_TYPES = new Set(["death", "birth", "gameOver", "finale", "injurySevere", "sanityCrash", "mark"]);

/** 小事：「全部」分頁裡連在一起時收成一行 */
export const MINOR_TYPES = new Set([
  "healed", "board", "shop", "shopTier", "gacha", "social", "facility", "automation", "karma", "system", "dayEnd", "market", "wallet", "airdrop",
  // 舊存檔的副本紀錄沒有記「哪一趟」，單獨看只是流水帳
  "runStart", "roomPass", "env", "intel", "mutation", "greedy", "runParallel",
]);

/** 副本卡上要列出來的「大事」：生死、重傷、感情恩怨、內鬥、特殊事件、奇物、擋刀 */
export const HIGHLIGHT_TYPES = new Set([...BIG_TYPES, "relation", "drama", "clash", "scheme", "dungeonEvent", "relic", "trait", "tension", "grudge", "rival", "social"]);

/** 副本裡的流水帳：小人近況不列 */
export const ROUTINE_TYPES = new Set(["runStart", "roomPass", "roomFail", "env", "intel", "mutation", "greedy", "runParallel", "dodge", "erosion"]);

export const runHighlights = (entries) => entries.filter((e) => HIGHLIGHT_TYPES.has(e.type));

/** 拿掉句首的 [副本・20%・房間名] */
export const plainLine = (text) => text.replace(/^([\p{Extended_Pictographic}\uFE0F\s]*)\[[^\]]*\]\s*/u, "$1");

/** 頂端暫停列只留那件事本身：拿掉開頭的符號和「警報：」 */
export const bannerLine = (text) => plainLine(text).replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, "").replace(/^警報：/, "");

export const dungeonTitle = (name) => (/(副本|任務)$/.test(name) ? name : `${name}副本`);

/**
 * entries：state.log 篩選後的紀錄（舊到新）。回傳區塊（新到舊）。
 * keyOf(entry)：回傳這一條的固定編號；runs：要不要併成「一趟一張卡」；fold：要不要收小事。
 */
export function buildFeed(entries, { keyOf, runs = true, fold = true }) {
  const blocks = [];
  const byRun = new Map();
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const big = BIG_TYPES.has(e.type);
    if (big) blocks.push({ kind: "big", key: `e${keyOf(e)}`, entry: e });
    if (runs && e.run) {
      let block = byRun.get(e.run.id);
      if (!block) {
        block = { kind: "run", key: `run${e.run.id}`, name: e.run.name, entries: [], who: [], done: false, head: e };
        byRun.set(e.run.id, block);
        blocks.push(block);
      }
      block.entries.unshift(e);
      if (e.type === "runEnd") {
        block.done = true;
        block.head = e;
      }
    } else if (!big) {
      const kind = MINOR_TYPES.has(e.type) ? "line" : "card";
      blocks.push({ kind, key: `e${keyOf(e)}`, entry: e });
    }
  }
  for (const b of byRun.values()) {
    const seen = new Map();
    for (const e of b.entries) for (const w of e.who ?? []) seen.set(w.id, w);
    b.who = [...seen.values()];
  }
  return fold ? foldLines(blocks) : blocks;
}

/** 連在一起的小事（2 件以上）收成一個區塊；key 用最舊那條，新的小事加進來時展開狀態不會跑掉 */
function foldLines(blocks) {
  const out = [];
  let pile = [];
  const flush = () => {
    if (pile.length === 1) out.push(pile[0]);
    else if (pile.length > 1) out.push({ kind: "minor", key: `m${pile.at(-1).key}`, entries: pile.map((p) => p.entry) });
    pile = [];
  };
  for (const b of blocks) {
    if (b.kind === "line") pile.push(b);
    else {
      flush();
      out.push(b);
    }
  }
  flush();
  return out;
}

/** 小人名字下面那行字：最要緊的狀態排前面 */
export function personState(s, injuries) {
  const inj = s.injury > 0 ? injuries[s.injury].name : "";
  if (s.location === "dungeon") return inj ? `${inj}・出勤中` : "出勤中";
  if (s.location === "pod") return "催熟中";
  if (inj) return inj;
  if (s.vacationDays > 0) return "放假中";
  if (s.defyDays > 0) return "抗命中";
  if ((s.stats?.sanity ?? 100) < 30) return "理智低";
  return "待命";
}

/** 需要注意的人排最前面：重傷或快崩潰 → 出勤中 → 其他（同一組照原本順序） */
export function sortPeople(list) {
  const score = (s) => (s.injury >= 2 || (s.stats?.sanity ?? 100) < 30 ? 0 : s.location === "dungeon" ? 1 : 2);
  return [...list].sort((a, b) => score(a) - score(b));
}
