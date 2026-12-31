// 標籤引擎：抽標籤、算標籤帶來的加成。純規則，不碰畫面。
// 這裡只「讀」src/data/tags.js 的資料表；要加標籤請改資料表，不用改這裡。

import { CONFIG } from "../data/config.js";
import { TAGS, getTag } from "../data/tags.js";
import { ACH_SETS } from "../data/achievementSets.js";
import { getShopItem, itemStat } from "../data/shopItems.js";
import { rand, randInt, weighted } from "./rng.js";
import { markStatPct, markPowerPct, markGenreBonus, markLoveMult } from "./marks.js";

function tagsOf(s) {
  return (s.tags ?? []).map(getTag).filter(Boolean);
}

/** 從某一類標籤裡，依稀有度權重抽 n 個（不重複） */
function drawKind(state, kind, n, boost) {
  const weightOf = (t) => (CONFIG.tags.rarityWeights[t.rarity] ?? 0) * (boost?.has(t.id) ? CONFIG.tags.themeWeightMult : 1);
  const pool = TAGS.filter((t) => t.kind === kind).map((t) => ({ tag: t, weight: weightOf(t) }));
  const out = [];
  for (let i = 0; i < n && pool.length > 0; i++) {
    const hit = weighted(state, pool);
    out.push(hit.tag.id);
    pool.splice(pool.indexOf(hit), 1);
  }
  return out;
}

// ───────── 主題卡池 ─────────

const THEME_SETS = ACH_SETS.filter((s) => s.kind === "tags"); // 主題分組唯一來源：成就的標籤套裝

/** 第 day 天的抽卡主題：{ set, daysLeft }。跟卡池漲價同一個週期（resetDays），照套裝順序輪替；只看天數，不抽亂數、不用存檔 */
export function themeOfDay(day) {
  const days = CONFIG.gacha.resetDays;
  const set = THEME_SETS[Math.floor((day - 1) / days) % THEME_SETS.length];
  return { set, daysLeft: days - ((day - 1) % days) };
}

/** 新輪迴者的標籤：基礎數值 2 + 性格機制 1~2 + 靈魂核心 1（計畫 3.3）。boost：抽選權重要加倍的標籤 id（Set），只有抽卡會傳 */
export function rollTags(state, boost = null) {
  const [minTrait, maxTrait] = CONFIG.tags.traitCount;
  return [
    ...drawKind(state, "stat", CONFIG.tags.statCount, boost),
    ...drawKind(state, "trait", randInt(state, minTrait, maxTrait), boost),
    ...drawKind(state, "soul", 1, boost),
  ];
}

/** 商店裝備加在某個數值（power 白值 / injuryShield / dodge）上的總和（Phase 4-B 起舊商店強化已移除） */
const WHITE_KEYS = ["power", "hp", "defense", "speed", "luck"]; // 先人遺物（4-E-4）只加成白值
export function shopBonus(s, key) {
  const heirPct = WHITE_KEYS.includes(key) ? CONFIG.lineage.heirloomPct : 0;
  const gear = Object.entries(s.gear ?? {}).reduce((n, [slot, id]) => n + itemStat(getShopItem(id), key) * (s.heirloomSlots?.[slot] ? 1 + heirPct : 1), 0);
  return gear + (s.runBuff?.[key] ?? 0); // 出征耗材的單場 buff（injuryShield／defense／speed；4-D-2）
}

/** 全隊特產裝備在「綁定世界」的單房通過率加成（加總後套用上限 CONFIG.shop.worldPassCap；4-D-2） */
export function worldPassBonus(party, dungeon) {
  let sum = 0;
  for (const s of party) {
    for (const id of Object.values(s.gear ?? {})) {
      const it = getShopItem(id);
      if (it?.worldId && it.worldId === dungeon.id) sum += it.effect?.worldPass ?? 0;
    }
  }
  return Math.min(CONFIG.shop.worldPassCap, sum);
}

/** 副屬性總值（Phase 4-C-1）：hp／defense／speed／luck = stats（初始＋強化＋頓悟）＋裝備白值；不吃基因鎖乘區 */
export function subStat(s, key) {
  const base = (s.stats?.[key] ?? 0) + shopBonus(s, key);
  const pct = markStatPct(s, key); // 位面烙印的百分比加減
  return pct ? Math.round(base * (1 + pct)) : base;
}

/** 傷勢對個人有效戰力的百分比（重傷／致命傷為負）；總 hp 夠高時懲罰減半 */
export function injuryPowerPct(s) {
  const base = CONFIG.combat.injuryPowerPct[s.injury ?? 0] ?? 0;
  return subStat(s, "hp") >= CONFIG.combat.hpHalfPenalty ? base / 2 : base;
}

/** 防禦減傷機率：受傷時有這個機率讓傷勢少 1 級 */
export function defenseChance(s) {
  const { k, max } = CONFIG.combat.defense;
  const d = Math.max(0, subStat(s, "defense"));
  return Math.min(max, d / (d + k));
}

/** 極限閃避鎖血機率：副本戰死時有這個機率免死、改落致命傷 */
export function speedSaveChance(s) {
  const { k, max } = CONFIG.combat.speed;
  const v = Math.max(0, subStat(s, "speed"));
  return Math.min(max, v / (v + k));
}

/** 每日休養的額外恢復：回傳「必定多恢復幾級」與「再多恢復 1 級的機率」（總 hp 超過 base 的部分每滿 step 點 +25%） */
export function hpRestBonus(s) {
  const { base, step, chancePerStep } = CONFIG.combat.hpRest;
  const total = Math.floor(Math.max(0, subStat(s, "hp") - base) / step) * chancePerStep;
  const sure = Math.floor(total + 1e-9);
  return { sure, chance: Math.max(0, total - sure) };
}

/** 隊伍氣運對結算積分的加成（存活成員平均 luck × 每點 0.5%，上限 +50%）。空隊伍回傳 0 */
export function luckRewardPct(party) {
  if (!party.length) return 0;
  const avg = party.reduce((n, s) => n + subStat(s, "luck"), 0) / party.length;
  const { perPoint, max } = CONFIG.combat.luckReward;
  return Math.min(max, Math.max(0, avg * perPoint));
}

/** 理智檔位（Phase 4-C-2）：sanity ≥ 70 無懲罰；30～69 戰力 -10%、內鬥 ×1.5；0～29 戰力 -25%、內鬥 ×2.5 */
function sanityTier(s) {
  const v = s.stats?.sanity ?? 100;
  return CONFIG.sanity.tiers.find((t) => v >= t.min) ?? CONFIG.sanity.tiers[CONFIG.sanity.tiers.length - 1];
}
export function sanityPowerPct(s) {
  return sanityTier(s).powerPct;
}
/** 隊內負面關係內鬥／背刺機率的倍率（兩人取理智較低的那個檔位，所以呼叫端傳兩人中較低者） */
export function sanityClashMult(s) {
  return sanityTier(s).clashMult;
}
/** 標籤對「自己對別人的好感獲取」的倍率（走火入魔 ×0.5）；沒有就 1 */
export function loveGainMultOf(s) {
  return tagsOf(s).reduce((m, t) => m * (t.loveGainMult ?? 1), 1) * markLoveMult(s);
}

/** 本體值：初始基礎 + 強化累計 + 頓悟累計（這三項都已直接累加在 stats.power）+ 子嗣繼承值 */
export function bodyPower(s) {
  return s.stats.power + (s.inheritPower ?? 0);
}

/** 基因鎖的本體戰力乘區（×1.0 ~ ×23.0）；只乘本體值，不乘裝備白值 */
export function genePowerMult(s) {
  return CONFIG.gene.tiers[s.geneLock ?? 0]?.powerMult ?? 1;
}

/**
 * 有效戰力（Phase 4-B 公式）：max(1, round((本體值 × 基因鎖乘區 + 武器防具白值) × (1 + 戰力詞條% + 心情% + 傷勢%)))（4-C-1 加入傷勢）
 * 基礎戰力 stats.power 不會被這個函式改動。
 */
export function effectivePower(s) {
  const pct = tagsOf(s).reduce((sum, t) => sum + (t.powerPct ?? 0), 0) + moodPowerPct(s) + injuryPowerPct(s) + sanityPowerPct(s) + (s.steleBonus ?? 0) + (s.relicBonus ?? 0) + (s.achBonus ?? 0) + shopBonus(s, "powerPct") + (s.captainBonus ?? 0) + (s.tempPowerPct ?? 0) + (s.facilityBonus ?? 0) + markPowerPct(s); // 血統 powerPct（4-D-2）；隊長 +8%、養殖流臨時戰力（4-E）
  return Math.max(1, Math.round((bodyPower(s) * genePowerMult(s) + shopBonus(s, "power")) * (1 + pct)));
}

/** 心情狀態（許願系統）對戰力的加成：不爽 -10% 之類，數字在 CONFIG.wish.moods */
export function moodPowerPct(s) {
  return CONFIG.wish.moods[s.mood?.kind]?.powerPct ?? 0;
}

/** 全隊心情對「單房通過率」的加成（高興 +5%／人），有上限 */
export function moodPassBonus(party) {
  const sum = party.reduce((n, s) => n + (CONFIG.wish.moods[s.mood?.kind]?.passBonus ?? 0), 0);
  return Math.max(-CONFIG.wish.moodPassCap, Math.min(CONFIG.wish.moodPassCap, sum));
}

/** 全隊標籤對「單房通過率」的加成（已套用上限）。env 是環境標籤（可為 null） */
export function tagPassBonus(party, dungeon, env = null) {
  let sum = 0;
  for (const s of party) {
    sum += markGenreBonus(s, dungeon.genre); // 位面烙印（跟標籤共用上限）
    for (const t of tagsOf(s)) {
      sum += t.passBonus ?? 0;
      sum += t.genreBonus?.[dungeon.genre] ?? 0;
      if (env) sum += t.envBonus?.[env.id] ?? 0;
    }
  }
  const cap = CONFIG.tags.tagBonusCap;
  return Math.max(-cap, Math.min(cap, sum));
}

/** 賭徒型標籤（烏鴉嘴等）每個房間的隨機浮動。會消耗亂數，所以只在真的檢定時才呼叫 */
export function tagSwing(state, party) {
  let total = 0;
  for (const s of party) {
    for (const t of tagsOf(s)) {
      if (t.swing) total += (rand(state) * 2 - 1) * t.swing;
    }
  }
  return total;
}

/** 全隊標籤對通關積分的加成（0.1 = +10%） */
export function tagRewardPct(party) {
  return party.reduce((sum, s) => sum + tagsOf(s).reduce((n, t) => n + (t.rewardPct ?? 0), 0), 0);
}

/** 這個人受傷時「少/多受一級」的機率（正數減免、負數加重） */
export function injuryShieldOf(s) {
  const v = tagsOf(s).reduce((sum, t) => sum + (t.injuryShield ?? 0), 0) + shopBonus(s, "injuryShield");
  return Math.max(-CONFIG.tags.injuryShieldMax, Math.min(CONFIG.tags.injuryShieldMax, v));
}

/** 被點名受傷時直接閃過的機率 */
export function dodgeOf(s) {
  return Math.min(CONFIG.shopDodgeMax, tagsOf(s).reduce((sum, t) => sum + (t.dodge ?? 0), 0) + shopBonus(s, "dodge"));
}
