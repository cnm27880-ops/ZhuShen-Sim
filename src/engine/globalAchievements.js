// 全局成就引擎（成就系統 B 步，露葵 2026-12 拍板）。純規則、不碰 DOM、**全程不抽亂數**。
// 成就與收集是兩個分開的系統：成就讀收集冊（標籤）、state.collection（物品）、state.dungeonEvents.seen（事件）與遊戲計數器判定，
// 自己存 state.achievements = { sets: { 成就id: 解鎖天數 }, counts: { 計數key: 次數 } }（sets 放「所有」已解鎖成就，不只套裝）。
// 判定是事件驅動：收集冊記到新成員 → onCollected 只檢查含該成員的套裝；計數器加 1 → 只檢查該計數器的檔次；讀檔時 checkAll 完整檢查一次。
// 獎勵（7 種 key，絕不用通過率）加總後套「成就專用上限」CONFIG.book.rewardCap，再由 collectionFx.js 的 collectionEffects 與收藏加總相加。
// 戰力沿用奇物做法：寫進每人 s.achBonus，effectivePower 的百分比區加算（engine/tags.js）。
import { CONFIG } from "../data/config.js";
import { ACH_SETS } from "../data/achievementSets.js";
import { GLOBAL_ACHIEVEMENTS, STORED_COUNTERS } from "../data/globalAchievements.js";
import { emit, currentDay } from "./core.js"; // 循環引用只在執行時使用（同 collectionBook.js 的做法），載入時不可呼叫
import { isTagCollected } from "./collectionBook.js";

export const newAchievements = () => ({ sets: {}, counts: {} });

export function ensureAchievements(state) {
  const a = (state.achievements ??= newAchievements());
  a.sets ??= {};
  a.counts ??= {};
  return a;
}

/** 讀檔回填期間靜音：收集冊的回填會一口氣記很多東西，改由 checkAll 事後彙總一行 */
let quiet = false;
export function setAchQuiet(v) {
  quiet = !!v;
}

const REWARD_KEYS = () => Object.keys(CONFIG.book.rewardCap);
const sum = (obj) => Object.values(obj ?? {}).reduce((n, v) => n + (typeof v === "number" ? v : 0), 0);

/** 全部成就（套裝＋首次／次數），給面板與測試用 */
export function allAchievements() {
  return [
    ...ACH_SETS.map((s) => ({ ...s, type: "set" })),
    ...GLOBAL_ACHIEVEMENTS.map((g) => ({ ...g, type: g.at === 1 && g.id.startsWith("first_") ? "first" : "count" })),
  ];
}
export const isUnlocked = (state, id) => ensureAchievements(state).sets[id] !== undefined;
export const unlockedCount = (state) => Object.keys(ensureAchievements(state).sets).length;

/** 計數器目前的值：存起來的看 counts，推導的現場算（不另存） */
export function counterValue(state, key) {
  if (STORED_COUNTERS.includes(key)) return ensureAchievements(state).counts[key] ?? 0;
  if (key === "clears") return Object.values(state.dungeonStats ?? {}).reduce((n, d) => n + (d?.clears ?? 0), 0);
  if (key === "events") return sum(state.dungeonEvents?.seen);
  if (key === "bossChapters") return Object.keys(state.chapterClearDay ?? {}).length;
  return 0;
}

// ───────── 獎勵加總 ─────────

const fxCache = new WeakMap();
/** 成就獎勵加總（每個 key 已套成就專用上限、乘 rewardScale）；沒解鎖 = 全 0 */
export function achievementEffects(state) {
  const n = unlockedCount(state);
  const hit = fxCache.get(state);
  if (hit && hit.n === n && hit.scale === CONFIG.book.rewardScale) return hit.total;
  const total = Object.fromEntries(REWARD_KEYS().map((k) => [k, 0]));
  const sets = ensureAchievements(state).sets;
  for (const a of allAchievements()) {
    if (sets[a.id] === undefined) continue;
    for (const k of REWARD_KEYS()) total[k] += a.fx?.[k] ?? 0;
  }
  for (const k of REWARD_KEYS()) total[k] = Math.min(CONFIG.book.rewardCap[k], total[k] * CONFIG.book.rewardScale);
  fxCache.set(state, { n, scale: CONFIG.book.rewardScale, total });
  return total;
}

/** 全隊戰力加成（加進 effectivePower 的百分比區） */
export const achBonusOf = (state) => achievementEffects(state).powerPct;
/** 把成就戰力加成寫進每位輪迴者（解鎖、讀檔後呼叫；新人入隊時 createSamsarite 也會帶） */
export function refreshAchBonus(state) {
  const b = achBonusOf(state);
  for (const s of state.samsarites ?? []) s.achBonus = b;
}

// ───────── 判定 ─────────

export const FX_LABELS = { powerPct: "全隊戰力", shopDiscount: "商店價格", upkeepCut: "維持費", rewardPct: "通關積分", intelGain: "情報獲取", sanityRegen: "每日理智回復", insightChance: "頓悟機率" };
/** 單一數值的顯示文字：商店價格／維持費是減、其餘是加；理智回復是整數單位、不帶 % */
export function fxValueText(key, v) {
  if (v === 0) return key === "sanityRegen" ? "0" : "0%"; // 沒加成不要顯示成「-0%」
  const neg = key === "shopDiscount" || key === "upkeepCut";
  return key === "sanityRegen" ? `+${Math.round(v * 1000) / 1000}` : `${neg ? "-" : "+"}${Math.round(v * 10000) / 100}%`;
}
/** 獎勵 { key: 數值 } 的顯示文字，給日誌與成就面板共用 */
export function describeFx(fx) {
  return Object.entries(fx ?? {}).map(([k, v]) => `${FX_LABELS[k] ?? k} ${fxValueText(k, v)}`).join("、");
}

function unlock(state, ach, silent = false) {
  const a = ensureAchievements(state);
  if (a.sets[ach.id] !== undefined) return false; // 防重複
  a.sets[ach.id] = currentDay(state);
  refreshAchBonus(state);
  if (!silent) emit(state, "achievement", `🏆 成就解鎖：${ach.name}（${describeFx(ach.fx)}）`, { achievementId: ach.id }); // 型別沒列在 logCategories → 歸「日常」
  return true;
}

const setComplete = (state, set) =>
  set.members.every((id) => {
    if (set.kind === "tags") return isTagCollected(state, id);
    if (set.kind === "items") return (state.collection ?? []).includes(id);
    if (set.kind === "events") return (state.dungeonEvents?.seen?.[id] ?? 0) > 0;
    return false;
  });

/** 收集冊／物品／事件記到新成員時呼叫：只檢查含該成員的套裝。回傳這次解鎖的成就陣列 */
export function onCollected(state, kind, id) {
  if (quiet) return [];
  const done = [];
  for (const set of ACH_SETS) {
    if (set.kind !== kind || !set.members.includes(id) || isUnlocked(state, set.id)) continue;
    if (setComplete(state, set) && unlock(state, set)) done.push(set);
  }
  return done;
}

/** 檢查某個計數器的所有檔次 */
export function checkCounter(state, key) {
  if (quiet) return [];
  const v = counterValue(state, key);
  const done = [];
  for (const g of GLOBAL_ACHIEVEMENTS) if (g.counter === key && v >= g.at && !isUnlocked(state, g.id) && unlock(state, g)) done.push(g);
  return done;
}

/** 存起來的計數器加 n（預設 1）並檢查檔次 */
export function bumpCounter(state, key, n = 1) {
  const a = ensureAchievements(state);
  a.counts[key] = (a.counts[key] ?? 0) + n;
  return checkCounter(state, key);
}

/** 完整檢查一次（讀檔用）：回填後可能一次解很多，只發一行彙總日誌。回傳解鎖的成就陣列 */
export function checkAll(state, { summary = true } = {}) {
  ensureAchievements(state);
  const done = [];
  for (const set of ACH_SETS) if (!isUnlocked(state, set.id) && setComplete(state, set) && unlock(state, set, true)) done.push(set);
  for (const g of GLOBAL_ACHIEVEMENTS) if (!isUnlocked(state, g.id) && counterValue(state, g.counter) >= g.at && unlock(state, g, true)) done.push(g);
  if (done.length > 0 && summary) emit(state, "achievement", `🏆 讀檔補登：解鎖 ${done.length} 個成就（${done.map((a) => a.name).join("、")}）`);
  refreshAchBonus(state);
  return done;
}
