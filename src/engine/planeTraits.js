// 位面特性的規則（純規則，不碰畫面）。世界分配在 src/data/planeTraits.js，數字在 CONFIG.planeTraits。
// 強制任務、洲際碰撞、叛逃 Boss 沒有 planeTrait，全部函式都回傳「沒有影響」。

import { CONFIG } from "../data/config.js";
import { subStat } from "./tags.js";
import { affinity, areEnemies } from "./relations.js";

/** 看隊伍平均的特性 → 用哪個副屬性（hp 在畫面上叫「生命」） */
export const TRAIT_STAT = { trap: "luck", chase: "speed", grind: "hp" };

const cfgOf = (dungeon) => CONFIG.planeTraits[dungeon?.planeTrait] ?? null;
const is = (dungeon, trait) => dungeon?.planeTrait === trait;
const byChapter = (list, chapter) => list[Math.min(list.length, Math.max(1, chapter ?? 1)) - 1];
const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

/** 這個副本的門檻：{ high, low }（low 只有機關密布有）。依章節放大 */
export function traitThresholds(dungeon) {
  const c = cfgOf(dungeon);
  if (!c) return { high: null, low: null };
  if (is(dungeon, "heart")) return { high: c.affinityAt, low: null };
  if (is(dungeon, "yin")) return { high: c.sanityAt, low: null };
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
export function traitState(state, party, dungeon) {
  const none = { value: null, good: false, bad: false };
  if (!cfgOf(dungeon) || party.length === 0) return none;
  const { high, low } = traitThresholds(dungeon);
  const stat = TRAIT_STAT[dungeon.planeTrait];
  if (stat) {
    const value = average(party.map((s) => subStat(s, stat)));
    return { value, good: value >= high, bad: low != null && value < low };
  }
  if (is(dungeon, "yin")) {
    const value = party.filter((s) => (s.stats?.sanity ?? 0) >= high).length;
    return { value, good: value === party.length, bad: false };
  }
  if (is(dungeon, "heart")) {
    const value = partyAffinity(state, party);
    return { value, good: value != null && value >= high, bad: hasEnemies(state, party) };
  }
  return { value: null, good: false, bad: party.some((s) => s.injury > 0) }; // 凶險
}

/** 單房通過率的加減 */
export function traitPassBonus(state, party, dungeon) {
  const c = cfgOf(dungeon);
  if (!c?.passBonus) return 0;
  const { good, bad } = traitState(state, party, dungeon);
  return (good ? c.passBonus : 0) - (bad ? c.passPenalty ?? 0 : 0);
}

/** 陰氣重：理智夠高的人，個人戰力乘上去 */
export function traitPowerMult(s, dungeon) {
  if (!is(dungeon, "yin")) return 1;
  const c = cfgOf(dungeon);
  return (s.stats?.sanity ?? 0) >= c.sanityAt ? 1 + c.powerPct : 1;
}

export const traitFailSanity = (dungeon) => (is(dungeon, "yin") ? cfgOf(dungeon).failSanity : 0);
export const traitEnemyClashMult = (dungeon) => (is(dungeon, "heart") ? cfgOf(dungeon).enemyClashMult : 1);
export const traitRewardMult = (dungeon) => (is(dungeon, "peril") ? 1 + cfgOf(dungeon).rewardPct : 1);
export const traitInjuredDeathBonus = (dungeon) => (is(dungeon, "peril") ? cfgOf(dungeon).injuredDeathBonus : 0);
export const traitExtraRestDays = (dungeon) => (is(dungeon, "grind") ? cfgOf(dungeon).extraRestDays : 0);

/** 隊裡速度最低的人（平手取排前面的） */
export function slowestOf(party) {
  return party.reduce((a, b) => (subStat(b, "speed") < subStat(a, "speed") ? b : a), party[0]);
}

/**
 * 追逐戰：房間失敗時有機率改成打中最慢的人；回傳 null = 照原本的隨機挑選。
 * roll 是呼叫端的亂數函式；不是追逐戰或只有 1 人時不呼叫（不消耗亂數）。
 */
export function traitVictim(party, dungeon, roll) {
  if (!is(dungeon, "chase") || party.length < 2) return null;
  return roll() < cfgOf(dungeon).slowestChance ? slowestOf(party) : null;
}

/**
 * 派遣畫面用：這個人在這個副本的狀況。{ tone: "good" | "bad" | "", stat, value }
 * party = 目前已勾選的隊員（算好感、仇人、最慢時用）。
 */
export function traitMemberFit(state, s, party, dungeon) {
  if (!cfgOf(dungeon)) return null;
  const { high, low } = traitThresholds(dungeon);
  const stat = TRAIT_STAT[dungeon.planeTrait];
  const others = party.filter((o) => o.id !== s.id);
  if (stat) {
    const value = subStat(s, stat);
    if (is(dungeon, "chase") && party.includes(s) && others.length > 0 && slowestOf(party) === s) return { tone: "bad", stat, value, slowest: true };
    return { tone: value >= high ? "good" : low != null && value < low ? "bad" : "", stat, value };
  }
  if (is(dungeon, "yin")) {
    const value = s.stats.sanity;
    return { tone: value >= high ? "good" : "", stat: "sanity", value };
  }
  if (is(dungeon, "heart")) {
    const enemy = others.find((o) => areEnemies(state, s, o));
    if (enemy) return { tone: "bad", stat: "enemy", value: enemy.name };
    if (!others.length) return { tone: "", stat: "affinity", value: null };
    const value = average(others.flatMap((o) => [affinity(state, s, o), affinity(state, o, s)]));
    return { tone: value >= high ? "good" : "", stat: "affinity", value };
  }
  return { tone: s.injury > 0 ? "bad" : "", stat: "injury", value: null };
}
