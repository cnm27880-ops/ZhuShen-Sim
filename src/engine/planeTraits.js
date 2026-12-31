// 位面特性的規則（純規則，不碰畫面）。世界分配在 src/data/planeTraits.js，數字在 CONFIG.planeTraits。
// 強制任務、洲際碰撞、叛逃 Boss 沒有 planeTrait，全部函式都回傳「沒有影響」。

import { CONFIG } from "../data/config.js";
import { subStat } from "./tags.js";
import { affinity, areEnemies } from "./relations.js";

/** 看隊伍平均的特性 → 用哪個副屬性（hp 在畫面上叫「生命」） */
export const TRAIT_STAT = { trap: "luck", chase: "speed", grind: "hp" };

const byChapter = (list, chapter) => list[Math.min(list.length, Math.max(1, chapter ?? 1)) - 1];
const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

/** 放大好處與壞處的數值；門檻（理智、運氣、速度、好感、生命）不變 */
function scaled(c, scale) {
  if (scale === 1) return c;
  const out = { ...c };
  for (const key of ["powerPct", "failSanity", "passBonus", "passPenalty", "rewardPct", "injuredDeathBonus", "extraRestDays"]) if (key in out) out[key] *= scale;
  if ("slowestChance" in out) out.slowestChance = Math.min(1, out.slowestChance * scale);
  if ("enemyClashMult" in out) out.enemyClashMult = 1 + (out.enemyClashMult - 1) * scale;
  return out;
}

/** 這個副本身上的特性：[{ trait, cfg }]。一般只有一條；深層放大；核心有第二條 */
export function traitList(dungeon) {
  const list = [];
  const add = (trait, scale) => {
    const c = CONFIG.planeTraits[trait];
    if (c) list.push({ trait, cfg: scaled(c, scale) });
  };
  add(dungeon?.planeTrait, dungeon?.traitScale ?? 1);
  if (dungeon?.planeTrait2) add(dungeon.planeTrait2, CONFIG.erosion.layers.secondTraitScale);
  return list;
}

const cfgOf = (dungeon, trait) => traitList(dungeon).find((t) => t.trait === trait)?.cfg ?? null;

/** 這個特性的門檻：{ high, low }（low 只有機關密布有）。依章節放大 */
export function traitThresholds(dungeon, trait = dungeon?.planeTrait) {
  const c = cfgOf(dungeon, trait);
  if (!c) return { high: null, low: null };
  if (trait === "heart") return { high: c.affinityAt, low: null };
  if (trait === "yin") return { high: c.sanityAt, low: null };
  return { high: c.high ? byChapter(c.high, dungeon.chapter) : null, low: c.low ? byChapter(c.low, dungeon.chapter) : null };
}

/** 隊伍平均好感（雙向都算）；不到 2 人回傳 null */
export function partyAffinity(state, party) {
  const values = [];
  for (const a of party) for (const b of party) if (a.id !== b.id) values.push(affinity(state, a, b));
  return values.length ? average(values) : null;
}

export function hasEnemies(state, party) {
  return party.some((a, i) => party.slice(i + 1).some((b) => areEnemies(state, a, b)));
}

/** 隊伍目前的狀態：{ value（比門檻用的數字）, good（吃到好處）, bad（踩到壞處） } */
export function traitState(state, party, dungeon, trait = dungeon?.planeTrait) {
  const none = { value: null, good: false, bad: false };
  if (!cfgOf(dungeon, trait) || party.length === 0) return none;
  const { high, low } = traitThresholds(dungeon, trait);
  const stat = TRAIT_STAT[trait];
  if (stat) {
    const value = average(party.map((s) => subStat(s, stat)));
    return { value, good: value >= high, bad: low != null && value < low };
  }
  if (trait === "yin") {
    const value = party.filter((s) => (s.stats?.sanity ?? 0) >= high).length;
    return { value, good: value === party.length, bad: false };
  }
  if (trait === "heart") {
    const value = partyAffinity(state, party);
    return { value, good: value != null && value >= high, bad: hasEnemies(state, party) };
  }
  return { value: null, good: false, bad: party.some((s) => s.injury > 0) }; // 凶險
}

/** 單房通過率的加減（兩條特性相加） */
export function traitPassBonus(state, party, dungeon) {
  let total = 0;
  for (const { trait, cfg } of traitList(dungeon)) {
    if (!cfg.passBonus) continue;
    const { good, bad } = traitState(state, party, dungeon, trait);
    total += (good ? cfg.passBonus : 0) - (bad ? cfg.passPenalty ?? 0 : 0);
  }
  return total;
}

/** 陰氣重：理智夠高的人，個人戰力乘上去 */
export function traitPowerMult(s, dungeon) {
  const c = cfgOf(dungeon, "yin");
  if (!c) return 1;
  return (s.stats?.sanity ?? 0) >= c.sanityAt ? 1 + c.powerPct : 1;
}

export const traitFailSanity = (dungeon) => cfgOf(dungeon, "yin")?.failSanity ?? 0;
export const traitEnemyClashMult = (dungeon) => cfgOf(dungeon, "heart")?.enemyClashMult ?? 1;
export const traitRewardMult = (dungeon) => 1 + (cfgOf(dungeon, "peril")?.rewardPct ?? 0);
export const traitInjuredDeathBonus = (dungeon) => cfgOf(dungeon, "peril")?.injuredDeathBonus ?? 0;
export const traitExtraRestDays = (dungeon) => cfgOf(dungeon, "grind")?.extraRestDays ?? 0;

/** 隊裡速度最低的人（平手取排前面的） */
export function slowestOf(party) {
  return party.reduce((a, b) => (subStat(b, "speed") < subStat(a, "speed") ? b : a), party[0]);
}

/**
 * 追逐戰：房間失敗時有機率改成打中最慢的人；回傳 null = 照原本的隨機挑選。
 * roll 是呼叫端的亂數函式；不是追逐戰或只有 1 人時不呼叫（不消耗亂數）。
 */
export function traitVictim(party, dungeon, roll) {
  const c = cfgOf(dungeon, "chase");
  if (!c || party.length < 2) return null;
  return roll() < c.slowestChance ? slowestOf(party) : null;
}

/**
 * 派遣畫面用：這個人在這個副本的狀況。{ tone: "good" | "bad" | "", stat, value }
 * party = 目前已勾選的隊員（算好感、仇人、最慢時用）。
 */
export function traitMemberFit(state, s, party, dungeon, trait = dungeon?.planeTrait) {
  if (!cfgOf(dungeon, trait)) return null;
  const { high, low } = traitThresholds(dungeon, trait);
  const stat = TRAIT_STAT[trait];
  const others = party.filter((o) => o.id !== s.id);
  if (stat) {
    const value = subStat(s, stat);
    if (trait === "chase" && party.includes(s) && others.length > 0 && slowestOf(party) === s) return { tone: "bad", stat, value, slowest: true };
    return { tone: value >= high ? "good" : low != null && value < low ? "bad" : "", stat, value };
  }
  if (trait === "yin") {
    const value = s.stats.sanity;
    return { tone: value >= high ? "good" : "", stat: "sanity", value };
  }
  if (trait === "heart") {
    const enemy = others.find((o) => areEnemies(state, s, o));
    if (enemy) return { tone: "bad", stat: "enemy", value: enemy.name };
    if (!others.length) return { tone: "", stat: "affinity", value: null };
    const value = average(others.flatMap((o) => [affinity(state, s, o), affinity(state, o, s)]));
    return { tone: value >= high ? "good" : "", stat: "affinity", value };
  }
  return { tone: s.injury > 0 ? "bad" : "", stat: "injury", value: null };
}
