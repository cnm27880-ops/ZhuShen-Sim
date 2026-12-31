// 位面侵蝕 1★～10★（Phase 4-F-3）。純規則，不碰畫面。數字：CONFIG.erosion。
//   解鎖：首通第 3 章尾王（空間等級 >= 4）。任何「已首通」的世界可選星級 k（0 = 正常）：
//     有效推薦戰力 = 基礎 R × 1.45^k、通關積分與戰利品 = × 1.32^k、成功通關固定掉 k 顆侵蝕結晶（升級高階基建用）。
//   run.erosion = k；dungeon.js 的 dungeonOfRun／startRun／finishRun 掛鉤，這個檔案只放純函式。

import { CONFIG } from "../data/config.js";
import { DUNGEONS } from "../data/dungeons.js";
import { CORE_TRAITS } from "../data/planeTraits.js";

const E = () => CONFIG.erosion;

export const erosionUnlocked = (state) => (state.spaceLevel ?? 1) >= E().unlockSpaceLevel;
export const erosionRMult = (k) => (k > 0 ? E().rMult ** k : 1);
export const erosionRewardMult = (k) => (k > 0 ? E().rewardMult ** k : 1);

/**
 * 目前卡著的「侵蝕升級關卡」（CONFIG.space.erosionGates，例如 Lv.6 = 第 5 章一般世界全部侵蝕 2★、Lv.7 = 任 4 個 4★）。
 * 回傳 { level, chapter, star, need, done, total, pending }；沒有關卡（等級不對或已升過）回 null。
 */
export function spaceGate(state) {
  const gate = CONFIG.space.erosionGates.find((g) => g.level === (state.spaceLevel ?? 1) + 1);
  if (!gate) return null;
  const worlds = DUNGEONS.filter((d) => d.chapter === gate.chapter && !d.boss);
  const pending = worlds.filter((d) => (state.dungeonStats?.[d.id]?.maxStar ?? 0) < gate.star);
  return { ...gate, need: gate.need ?? worlds.length, total: worlds.length, done: worlds.length - pending.length, pending };
}

/** 關卡達成就升一級，回傳新等級；沒達成回 0（舊存檔早就達成的，下一次成功通關時在這裡補升） */
export function passSpaceGate(state) {
  const gate = spaceGate(state);
  if (!gate || gate.done < gate.need) return 0;
  state.spaceLevel = gate.level;
  return gate.level;
}

/** 這個副本現在能不能打 k★？回傳 null（可以）或原因；k = 0 永遠可以 */
export function erosionBlock(state, dungeon, k) {
  if (!k) return null;
  if (!Number.isInteger(k) || k < 1 || k > E().maxStar) return `侵蝕星級要 1～${E().maxStar}`;
  if (!erosionUnlocked(state)) return `首通第 3 章尾王（空間 Lv.${E().unlockSpaceLevel}）後才解鎖位面侵蝕`;
  if ((state.dungeonStats?.[dungeon.id]?.clears ?? 0) <= 0) return "只有已首通的世界能挑戰侵蝕";
  return null;
}

/** 星級屬於哪一層："surface"（0～4★）、"deep"（深層）、"core"（核心） */
export function layerOf(k) {
  const L = E().layers;
  return k >= L.coreStar ? "core" : k >= L.deepStar ? "deep" : "surface";
}

export const LAYER_NAMES = { surface: "表層", deep: "深層", core: "核心" };

/**
 * 套上侵蝕：推薦戰力倍率；深層起把位面特性放大（traitScale），核心再掛第二條特性（planeTrait2）。
 * 回傳新物件，不動資料表。
 */
export function applyErosion(dungeon, k) {
  if (!(k > 0)) return dungeon;
  const out = { ...dungeon, recommendedPower: Math.round(dungeon.recommendedPower * erosionRMult(k)), erosion: k };
  const layer = layerOf(k);
  if (layer !== "surface" && dungeon.planeTrait) out.traitScale = E().layers.deepTraitScale;
  if (layer === "core" && CORE_TRAITS[dungeon.id]) out.planeTrait2 = CORE_TRAITS[dungeon.id];
  return out;
}
