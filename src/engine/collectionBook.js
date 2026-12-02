// 收集冊（副本深化 步驟 4-A，露葵 2026-12 拍板）：全帳號、永久、小人死了也不消失的 meta 記錄。
// 只做「記錄」與「查詢」，不給任何獎勵、不判定目標（獎勵與目標是另一個系統：成就，見 4-B）。純規則、不碰 DOM、不抽任何亂數。
//
// 五類收集：
//   標籤   state.collectionBook.tags = { 標籤id: 首次天數 }（有過帶這個標籤的輪迴者就算；入隊／死亡／回收／每日結算時記，所以死了不會消失）
//          分母 = 30 個抽得到的標籤 + 5 個副本環境標籤（環境標籤 = 進過該環境的副本就算，記在 .envs）；
//          事後取得的 2 個（道心破碎、走火入魔）會記，但不算分母（跟「遺珠」同一種處理）
//   房間   state.collectionBook.rooms = { 副本id: [通過過的房間序號] }（只有「通過」才算，進入過不算；隱藏房不算）分母 = 252
//   物品   直接讀 state.collection（不另存）。分母 = 90 件可掉落；ARCHIVED_REWARDS 的 18 件「遺珠」查得到、擁有才顯示、不算分母
//   事件   直接讀 state.dungeonEvents.seen（不另存），分母 = 90
//   奇物   直接讀 state.relicCodex（不另存），分母 = 60

import { TAGS, ACQUIRED_TAGS, ENV_TAGS, getTag } from "../data/tags.js";
import { DUNGEONS } from "../data/dungeons.js";
import { ARCHIVED_REWARD_LIST } from "../data/worldRewards.js";
import { DUNGEON_EVENTS } from "../data/dungeonEvents.js";
import { RELICS } from "../data/relics.js";
import { worldIdOf } from "../data/worlds.js";
import { roomCount, roomsToClear } from "./dungeon.js"; // 循環引用只在執行時使用（同 life.js 的做法），載入時不可呼叫
import { currentDay } from "./core.js";
import { onCollected } from "./globalAchievements.js"; // 成就（B 步）：新收集到標籤時只檢查含該成員的套裝

export const BOOK_CATEGORIES = ["tags", "items", "events", "rooms", "relics"];
export const BOOK_NAMES = { tags: "標籤", items: "特殊物品", events: "特殊事件", rooms: "房間", relics: "奇物" };

export const newCollectionBook = () => ({ tags: {}, rooms: {}, envs: {} });

/** 確保 state.collectionBook 存在且三個欄位齊全（舊存檔、手工組的測試狀態都安全） */
export function ensureBook(state) {
  const b = (state.collectionBook ??= newCollectionBook());
  b.tags ??= {};
  b.rooms ??= {};
  b.envs ??= {};
  return b;
}

// ── 靜態清單（第一次用到才算，避免載入順序的循環引用問題）──
let CACHE = null;
function lists() {
  if (CACHE) return CACHE;
  const items = DUNGEONS.flatMap((d) => (d.specialRewards ?? []).map((r) => ({ id: r.id, name: r.name, worldId: d.id, chapter: d.chapter })));
  CACHE = {
    tagIds: new Set(TAGS.map((t) => t.id)),
    acquiredIds: new Set(ACQUIRED_TAGS.map((t) => t.id)),
    envIds: new Set(ENV_TAGS.map((t) => t.id)),
    worldIds: new Set(DUNGEONS.map((d) => d.id)),
    items,
    itemIds: new Set(items.map((i) => i.id)),
    archivedIds: new Set(ARCHIVED_REWARD_LIST.map((i) => i.id)),
    eventIds: new Set(DUNGEON_EVENTS.map((e) => e.id)),
    relicIds: new Set(RELICS.map((r) => r.id)),
  };
  return CACHE;
}

// ───────── 記錄（回傳 true 代表這次是新收集到的，供 4-B 成就判定用）─────────

/** 記一個標籤（只認 tags.js 有登錄的）。day 預設今天 */
export function recordTag(state, id, day = currentDay(state)) {
  if (!getTag(id)) return false;
  const b = ensureBook(state);
  if (b.tags[id] !== undefined) return false;
  b.tags[id] = day;
  onCollected(state, "tags", id);
  return true;
}

/** 記一個輪迴者「現在身上」的所有標籤；回傳新增了幾個 */
export function recordTagsOf(state, s) {
  let n = 0;
  for (const id of s?.tags ?? []) if (recordTag(state, id)) n += 1;
  return n;
}

/** 掃整份名冊（含催熟艙嬰兒）：每日結算、開局、讀檔用，是抓「事後取得標籤」的保險 */
export function recordRosterTags(state) {
  let n = 0;
  for (const s of state.samsarites ?? []) n += recordTagsOf(state, s);
  return n;
}

/** 進過帶某環境標籤的副本就算收集到 */
export function recordEnv(state, envId) {
  if (!lists().envIds.has(envId)) return false;
  const b = ensureBook(state);
  if (b.envs[envId] !== undefined) return false;
  b.envs[envId] = currentDay(state);
  return true;
}

/** 通過了某副本的第 roomIndex 間房（0 起算）。只認 30 個世界的常規房間；強制任務、洲際碰撞、隱藏房不算 */
export function recordRoomPass(state, dungeon, roomIndex) {
  if (!dungeon || !lists().worldIds.has(dungeon.id)) return false;
  if (!Number.isInteger(roomIndex) || roomIndex < 0 || roomIndex >= roomCount(dungeon)) return false;
  const arr = (ensureBook(state).rooms[dungeon.id] ??= []);
  if (arr.includes(roomIndex)) return false;
  arr.push(roomIndex);
  arr.sort((a, b) => a - b);
  return true;
}

/**
 * 舊存檔回填（deserialize 在「存檔沒有 collectionBook」時呼叫一次）：
 *   標籤：現有名冊 ＋ 死者傳記 graveyard[i].bio.tagIds（死者標籤用死亡那天當首次天數）
 *   房間：估算——已首通過（clears > 0）的世界，前 roomsToClear 間標成通過。可能多標幾間（房間未必是前幾間通過），
 *         但永遠少於全部房間，所以回填不會直接送出「走遍」成就
 *   環境標籤：舊存檔沒有紀錄，補不到
 */
export function backfillCollectionBook(state) {
  ensureBook(state);
  recordRosterTags(state);
  for (const g of state.graveyard ?? []) for (const id of g.bio?.tagIds ?? []) recordTag(state, id, g.day ?? 1);
  for (const d of DUNGEONS) {
    if ((state.dungeonStats?.[d.id]?.clears ?? 0) <= 0) continue;
    const n = Math.min(roomsToClear(d), roomCount(d));
    for (let i = 0; i < n; i++) recordRoomPass(state, d, i);
  }
}

// ───────── 查詢 ─────────

export const isTagCollected = (state, id) => ensureBook(state).tags[id] !== undefined; // 給之後的主題卡池用（4-5 接口）
export const isRoomCollected = (state, worldId, idx) => ensureBook(state).rooms[worldId]?.includes(idx) ?? false;

const countIn = (ids, has) => [...ids].filter(has).length;

/** 各類「已收集／總數」。tags 的分母 = 30 + 5 環境；extra 是不算分母的額外收集（道心破碎／走火入魔、遺珠） */
export function collectionSummary(state) {
  const L = lists();
  const b = ensureBook(state);
  const owned = new Set(state.collection ?? []);
  const seen = state.dungeonEvents?.seen ?? {};
  const codex = new Set(state.relicCodex ?? []);
  const totalRooms = DUNGEONS.reduce((n, d) => n + roomCount(d), 0);
  const gotRooms = Object.entries(b.rooms).reduce((n, [id, arr]) => n + (L.worldIds.has(id) ? arr.length : 0), 0);
  const tagGot = countIn(L.tagIds, (id) => b.tags[id] !== undefined) + countIn(L.envIds, (id) => b.envs[id] !== undefined);
  return {
    tags: { got: tagGot, total: L.tagIds.size + L.envIds.size, extra: countIn(L.acquiredIds, (id) => b.tags[id] !== undefined), extraTotal: L.acquiredIds.size },
    items: { got: countIn(L.itemIds, (id) => owned.has(id)), total: L.itemIds.size, extra: countIn(L.archivedIds, (id) => owned.has(id)), extraTotal: L.archivedIds.size },
    events: { got: countIn(L.eventIds, (id) => (seen[id] ?? 0) > 0), total: L.eventIds.size, extra: 0, extraTotal: 0 },
    rooms: { got: gotRooms, total: totalRooms, extra: 0, extraTotal: 0 },
    relics: { got: countIn(L.relicIds, (id) => codex.has(id)), total: L.relicIds.size, extra: 0, extraTotal: 0 },
  };
}

/**
 * 某一類的逐項清單（給 4-C 收集冊面板；沒收集到的 name 仍會回傳，由畫面決定要不要顯示「？？？」）。
 * 每項 { id, name, got, worldId?, chapter?, ... }；tags 另有 rarity／kind（kind: "tag"｜"env"｜"acquired"）
 */
export function collectionEntries(state, category) {
  const L = lists();
  const b = ensureBook(state);
  if (category === "tags") {
    return [
      ...TAGS.map((t) => ({ id: t.id, name: t.name, rarity: t.rarity, kind: "tag", got: b.tags[t.id] !== undefined, day: b.tags[t.id] ?? null })),
      ...ENV_TAGS.map((t) => ({ id: t.id, name: t.name, kind: "env", got: b.envs[t.id] !== undefined, day: b.envs[t.id] ?? null })),
      ...ACQUIRED_TAGS.map((t) => ({ id: t.id, name: t.name, rarity: t.rarity, kind: "acquired", got: b.tags[t.id] !== undefined, day: b.tags[t.id] ?? null })),
    ];
  }
  if (category === "items") {
    const owned = new Set(state.collection ?? []);
    const dungeonOf = new Map(DUNGEONS.map((d) => [d.id, d]));
    return [
      ...L.items.map((i) => ({ ...i, got: owned.has(i.id) })),
      // 遺珠：世界不會再掉，但擁有才顯示
      ...ARCHIVED_REWARD_LIST.filter((i) => owned.has(i.id)).map((i) => ({ id: i.id, name: i.name, worldId: null, chapter: null, got: true, archived: true, dungeonName: dungeonOf.get(i.worldId)?.name ?? null })),
    ];
  }
  if (category === "events") {
    const seen = state.dungeonEvents?.seen ?? {};
    const chapterOf = new Map(DUNGEONS.map((d) => [d.id, d.chapter]));
    return DUNGEON_EVENTS.map((e) => {
      const worldId = worldIdOf(e.world);
      return { id: e.id, name: e.name, worldId, chapter: chapterOf.get(worldId) ?? null, got: (seen[e.id] ?? 0) > 0, times: seen[e.id] ?? 0 };
    });
  }
  if (category === "relics") {
    const codex = new Set(state.relicCodex ?? []);
    return RELICS.map((r) => ({ id: r.id, name: r.name, worldId: r.worldId, chapter: r.chapter, kind: r.kind, got: codex.has(r.id) }));
  }
  if (category === "rooms") {
    return DUNGEONS.map((d) => {
      const passed = b.rooms[d.id] ?? [];
      return { id: d.id, name: d.name, worldId: d.id, chapter: d.chapter, total: roomCount(d), got: passed.length, rooms: d.rooms.map((r, idx) => ({ idx, name: r.name, got: passed.includes(idx) })) };
    });
  }
  return [];
}
