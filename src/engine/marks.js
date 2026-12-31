// 位面烙印：在同一個世界活著回來幾次，就帶走那個世界的痕跡（一好一壞）。純規則，不碰畫面。
// 數值在 CONFIG.marks；名稱與說明在 src/data/marks.js。
// 存檔欄位（舊存檔沒有就當空的）：s.marks = [{ trait, worldId, day }]、s.worldRuns = { 世界id: 活著回來次數 }

import { CONFIG } from "../data/config.js";
import { MARKS } from "../data/marks.js";
import { getDungeon } from "../data/dungeons.js";
import { emit, spend, currentDay } from "./core.js"; // 循環引用，只在執行時呼叫
import { addLife } from "./life.js";
import { logText } from "./templates.js";
import { layerOf } from "./erosion.js";
import { rand } from "./rng.js";

export const marksOf = (s) => (s?.marks ?? []).filter((m) => CONFIG.marks.effects[m.trait]);

const sum = (s, pick) => marksOf(s).reduce((n, m) => n + (pick(CONFIG.marks.effects[m.trait]) ?? 0), 0);

/** 烙印對副屬性（hp／defense／speed／luck）的百分比加減 */
export const markStatPct = (s, key) => sum(s, (e) => e.stat?.[key]);
export const markPowerPct = (s) => sum(s, (e) => e.powerPct);
export const markGenreBonus = (s, genre) => sum(s, (e) => (e.genre === genre ? e.genrePass : 0));
export const markFailSanity = (s) => sum(s, (e) => e.failSanity);
export const markExtraRestDays = (s) => sum(s, (e) => e.extraRestDays);
export const markPostRunSanity = (s) => sum(s, (e) => e.postRunSanity);
export const markLoveMult = (s) => marksOf(s).reduce((m, x) => m * (CONFIG.marks.effects[x.trait].loveGainMult ?? 1), 1);

/** 「猛鬼宿舍・陰氣纏身」 */
export const markLabel = (mark) => `${getDungeon(mark.worldId)?.name ?? "異世界"}・${MARKS[mark.trait]?.name ?? "烙印"}`;

/** 還能不能得到這種烙印（沒滿、也沒有同一種） */
const canGain = (s, trait) => marksOf(s).length < CONFIG.marks.max && !marksOf(s).some((m) => m.trait === trait);

/** 派遣畫面用：這個人這次活著回來就會得到烙印嗎 */
export function markPending(s, dungeon) {
  if (!dungeon?.planeTrait || !canGain(s, dungeon.planeTrait)) return false;
  return (s.worldRuns?.[dungeon.id] ?? 0) + 1 >= CONFIG.marks.gainAfter;
}

/** 檔案頁用：再活著回來一次就會烙印的世界 [{ worldId, name, count }] */
export function pendingWorlds(s) {
  return Object.entries(s.worldRuns ?? {})
    .map(([worldId, count]) => ({ dungeon: getDungeon(worldId), worldId, count }))
    .filter((x) => x.dungeon && x.count + 1 >= CONFIG.marks.gainAfter && canGain(s, x.dungeon.planeTrait))
    .map(({ dungeon, worldId, count }) => ({ worldId, name: dungeon.name, trait: dungeon.planeTrait, count }));
}

/** 深層以上（5★ 起）的副本，活著回來有機會直接烙印 */
export const markByChance = (s, dungeon) => !!dungeon?.planeTrait && layerOf(dungeon.erosion ?? 0) !== "surface" && canGain(s, dungeon.planeTrait);

/** 活著從副本回到空間後呼叫一次：計次，次數夠了就烙印。回傳新烙印或 null。只有深層以上、次數還不夠時才抽亂數 */
export function recordReturn(state, s, dungeon) {
  if (!dungeon?.planeTrait) return null; // 強制任務、洲際碰撞、叛逃 Boss 不算
  const runs = (s.worldRuns ??= {});
  runs[dungeon.id] = (runs[dungeon.id] ?? 0) + 1;
  if (!canGain(s, dungeon.planeTrait)) return null;
  if (runs[dungeon.id] < CONFIG.marks.gainAfter && !(markByChance(s, dungeon) && rand(state) < CONFIG.erosion.layers.markChance)) return null;
  const mark = { trait: dungeon.planeTrait, worldId: dungeon.id, day: currentDay(state) };
  (s.marks ??= []).push(mark);
  const label = markLabel(mark);
  emit(state, "mark", logText(state, "markGain", { name: s.name, mark: label }), { samsariteId: s.id });
  addLife(state, s, "mark", `帶走了「${label}」的位面烙印。`);
  return mark;
}

/** 洗掉的價錢：依烙印那個世界的章節 */
export function washCostOf(mark) {
  const list = CONFIG.marks.washCost;
  return list[Math.min(list.length, getDungeon(mark.worldId)?.chapter ?? 1) - 1];
}

/** 能不能洗：人要在主神空間、公庫要付得出（不能為這個欠債） */
export function checkWash(state, id, trait) {
  const s = state.samsarites.find((o) => o.id === id);
  const mark = marksOf(s).find((m) => m.trait === trait);
  if (!mark) return { ok: false, reason: "找不到這個烙印" };
  const cost = washCostOf(mark);
  if (s.location !== "space") return { ok: false, cost, reason: "要回到主神空間才能洗" };
  if (state.points < cost) return { ok: false, cost, reason: `積分不夠（要 ${cost}）` };
  return { ok: true, cost, s, mark };
}

export function washMark(state, id, trait) {
  const r = checkWash(state, id, trait);
  if (!r.ok) return r;
  const { s, mark, cost } = r;
  if (!spend(state, cost, false)) return { ok: false, cost, reason: "積分不夠" }; // 不算進商店階級
  s.marks = s.marks.filter((m) => m !== mark);
  delete s.worldRuns?.[mark.worldId]; // 那個世界重新計次
  const label = markLabel(mark);
  emit(state, "markWash", logText(state, "markWash", { name: s.name, mark: label, cost }), { samsariteId: s.id });
  addLife(state, s, "mark", `花積分洗掉了「${label}」的位面烙印。`);
  return { ok: true, cost };
}
