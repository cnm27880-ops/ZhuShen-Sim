// 關係系統（Phase 2-B）：關係矩陣、每日互動、借刀殺人、死亡連鎖、副本內互相傷害。
// 純規則，不碰畫面。資料表在 src/data/relations.js，數字在 CONFIG.relations。
//
// 關係矩陣存在 state.relations：{ "A的id>B的id": { love, hate, status?, revenge? } }
//   love / hate：A 對 B 的好感／仇恨（0~100，有方向：A 愛 B 不代表 B 愛 A）
//   status：戀人 lover／靈魂伴侶 soulmate／死敵 nemesis（兩個方向會一起設定）
//   revenge：死者的戀人／死黨鎖定兇手；下次同隊進副本，第一個房間一定自相殘殺

import { CONFIG, INJURIES } from "../data/config.js";
import { SOCIAL_EVENTS, SCHEMES, DISCOVER_TEXTS, TAG_SPECIALS } from "../data/relations.js";
import { getTag } from "../data/tags.js";
import { rand, pick, weighted } from "./rng.js";
import { effectivePower, sanityClashMult, loveGainMultOf } from "./tags.js";
import { logText } from "./templates.js";
import { captainOf } from "./squad.js";
import { gearMult } from "./gearFx.js";
import { protectMult, isSchemer, clashRng } from "./personality.js";
import { addLife } from "./life.js"; // 一生大事記（功能 5）
import { maybeWish } from "./wishes.js";
import {
  emit,
  currentDay,
  setInjury,
  killSamsarite,
  checkGameOver,
  forgetRelations,
  announceDebtIfNew,
  debtLimitOf,
} from "./core.js";

const R = () => CONFIG.relations;
const clamp = (v) => Math.max(0, Math.min(100, v));
const ZERO = Object.freeze({ love: 0, hate: 0 });
const hasTag = (s, id) => (s.tags ?? []).includes(id);

// ───────── 關係矩陣：讀寫 ─────────

/** A 對 B 的關係（唯讀；沒有紀錄就是 0/0） */
export function getRel(state, a, b) {
  return state.relations?.[`${a.id}>${b.id}`] ?? ZERO;
}

function ensureRel(state, a, b) {
  state.relations ??= {};
  return (state.relations[`${a.id}>${b.id}`] ??= { love: 0, hate: 0 });
}

export function addLove(state, a, b, delta) {
  const r = ensureRel(state, a, b);
  if (delta > 0) delta = Math.round(delta * loveGainMultOf(a)); // 走火入魔者「自己對別人」的好感獲取減半（別人對他照常；露葵 2026-11-14 拍板）
  if (delta > 0 && captainOf(state)?.id === b.id) delta = Math.round(delta * gearMult(a, "captainLoveMult")); // 裝備被動：對隊長的好感獲取倍率（4-E-8）
  r.love = clamp(r.love + delta);
}

/** 淨好感（4-E）：A 對 B 的 love - hate（-100~100）。love／hate 各自 0~100，所以「好感 < 0」要用這個才說得通 */
export function affinity(state, a, b) {
  const r = getRel(state, a, b);
  return r.love - r.hate;
}

/** 調整 A 對 B 的淨好感：加分走 love；扣分先扣 love，扣光了剩下的轉成 hate（4-E 的「好感 -N」） */
export function shiftAffinity(state, a, b, delta) {
  if (delta >= 0) return addLove(state, a, b, delta);
  const r = ensureRel(state, a, b);
  const fromLove = Math.min(r.love, -delta);
  r.love -= fromLove;
  const left = -delta - fromLove;
  if (left > 0) addHate(state, a, b, left);
}

/** 仇恨增加；滿了就結成死敵（兩個方向都是死敵） */
export function addHate(state, a, b, delta) {
  const r = ensureRel(state, a, b);
  if (delta > 0 && captainOf(state)?.id === b.id) delta = Math.round(delta * gearMult(a, "captainHateMult")); // 裝備被動：對隊長的仇恨增長倍率（4-E-8）
  r.hate = clamp(r.hate + delta);
  if (r.hate >= R().nemesisAt && pairStatus(state, a, b) !== "nemesis") {
    setPairStatus(state, a, b, "nemesis");
    emit(state, "relation", logText(state, "nemesis", { A: a, B: b }));
  }
}

/** 化解恩怨（耗材用）：把 a→b 的仇恨減 reduce（clear = 直接歸零，死敵狀態與復仇標記一併解除）。不動 love */
export function softenHate(state, a, b, { reduce = 0, clear = false } = {}) {
  const r = state.relations?.[`${a.id}>${b.id}`];
  if (!r) return;
  r.hate = clear ? 0 : Math.max(0, r.hate - reduce);
  const back = state.relations?.[`${b.id}>${a.id}`];
  // #13：雙方仇恨都降到死敵門檻以下（或直接清零）時，死敵狀態與復仇標記一併解除（死敵狀態是成對設的，所以兩個方向一起清）
  if (clear || (r.hate < R().nemesisAt && (back?.hate ?? 0) < R().nemesisAt)) {
    if (r.status === "nemesis") r.status = undefined;
    if (back?.status === "nemesis") back.status = undefined;
    r.revenge = false;
    if (back) back.revenge = false;
  }
}

/** 兩人的關係狀態（任一方向有就算） */
export function pairStatus(state, a, b) {
  return getRel(state, a, b).status ?? getRel(state, b, a).status;
}

function setPairStatus(state, a, b, status) {
  ensureRel(state, a, b).status = status;
  ensureRel(state, b, a).status = status;
  // 一生大事記（功能 5）：結為戀人／靈魂伴侶／死敵
  const text = { lover: "成為戀人", soulmate: "結為靈魂伴侶", nemesis: "結為死敵" }[status];
  if (text) for (const [x, y] of [[a, b], [b, a]]) addLife(state, x, status === "nemesis" ? "nemesis" : "love", `與 ${y.name} ${text}。`);
}

/** 忘情水（4-D-2）：兩人雙向的好感、仇恨歸零，戀人／靈魂伴侶／死敵狀態與復仇標記一併解除 */
export function resetPair(state, a, b) {
  for (const [x, y] of [[a, b], [b, a]]) {
    const r = state.relations?.[`${x.id}>${y.id}`];
    if (r) Object.assign(r, { love: 0, hate: 0, status: undefined, revenge: false });
  }
}

/** 兩人的關係等級：soulmate / adore / like / neutral / dislike / hate / nemesis */
export function pairLevel(state, a, b) {
  const status = pairStatus(state, a, b);
  if (status === "soulmate" || status === "nemesis") return status;
  const love = (getRel(state, a, b).love + getRel(state, b, a).love) / 2;
  const hate = Math.max(getRel(state, a, b).hate, getRel(state, b, a).hate);
  const c = R();
  if (hate >= c.hateAt) return "hate";
  if (love >= c.adoreAt) return "adore";
  if (hate >= c.dislikeAt && hate > love) return "dislike";
  if (love >= c.likeAt) return "like";
  if (hate >= c.dislikeAt) return "dislike";
  return "neutral";
}

/** 兩人是不是仇人（仇恨 80+ 或死敵）。自動派遣的保護開關用 */
export function areEnemies(state, a, b) {
  const level = pairLevel(state, a, b);
  return level === "hate" || level === "nemesis";
}

/** 戀人／靈魂伴侶（活著的那位）。沒有就回傳 undefined */
export function partnerOf(state, s) {
  return state.samsarites.find((o) => o.id !== s.id && ["lover", "soulmate"].includes(pairStatus(state, s, o)));
}

/** 全隊關係對「單房通過率」的加成（每一對人算一次，套用上限） */
export function partyRelationBonus(state, party) {
  let sum = 0;
  for (let i = 0; i < party.length; i++) {
    for (let j = i + 1; j < party.length; j++) {
      sum += R().passBonus[pairLevel(state, party[i], party[j])] ?? 0;
    }
  }
  return Math.max(-R().bonusCap, Math.min(R().bonusCap, sum));
}

/** 給畫面用：兩人關係的整理 */
export function pairSummary(state, a, b) {
  const ab = getRel(state, a, b);
  const ba = getRel(state, b, a);
  return {
    level: pairLevel(state, a, b),
    status: pairStatus(state, a, b),
    loveAB: Math.round(ab.love),
    loveBA: Math.round(ba.love),
    hateAB: Math.round(ab.hate),
    hateBA: Math.round(ba.hate),
    revenge: Boolean(ab.revenge || ba.revenge),
  };
}

/** 小人頭上的心情：有戀人 love、在家有仇人 anger、其他 null */
export function moodOf(state, s) {
  if (partnerOf(state, s)) return "love";
  const angry = state.samsarites.some((o) => o.id !== s.id && o.location === "space" && getRel(state, s, o).hate >= R().dislikeAt);
  return angry ? "anger" : null;
}

// ───────── 每日事件（在 advanceTick 跨日時呼叫）─────────

export function dailyRelations(state) {
  if (state.gameOver) return;
  decayHate(state);
  const day = currentDay(state);
  for (const [k, until] of Object.entries(state.cooldowns ?? {})) if (until <= day) delete state.cooldowns[k];

  const roll = R().dailyRoll;
  let socialToday = 0; // 全隊當天的社交互動次數（上限 R().socialDailyCap，不隨人數膨脹）
  for (const a of [...state.samsarites]) {
    if (!state.samsarites.includes(a) || a.location !== "space") continue; // 中途死了／不在家
    const r = rand(state);
    const social = r >= roll.work && r < roll.work + roll.social;
    if (r < roll.work || (social && socialToday >= R().socialDailyCap)) a.stats.sanity = Math.min(100, a.stats.sanity + R().workSanity); // 日常：健身、包紮、喝咖啡（社交額度用完也算日常）
    else if (social) {
      if (socialEvent(state, a)) socialToday += 1;
    }
    else if (!maybeWish(state, a)) specialEvent(state, a); // 特殊事件骰：先看他要不要許願（Phase 3-B）
  }
  promoteSoulmates(state);
  checkGameOver(state);
}

function decayHate(state) {
  for (const r of Object.values(state.relations ?? {})) {
    if (r.status !== "nemesis" && r.hate > 0) r.hate = Math.max(0, r.hate - R().hateDecayPerDay);
  }
}

function homeOthers(state, a) {
  return state.samsarites.filter((o) => o.id !== a.id && o.location === "space");
}

function pairKey(a, b) {
  return a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
}

/** 這個互動事件現在抽不抽得到（回傳權重，0 = 不行） */
export function socialWeight(state, ev, a, b) {
  const rel = getRel(state, a, b);
  const status = pairStatus(state, a, b);
  if ((state.cooldowns?.[`${ev.id}:${pairKey(a, b)}`] ?? 0) > currentDay(state)) return 0;
  if (ev.needStatus === "lover" && status !== "lover" && status !== "soulmate") return 0;
  if (ev.noStatus && (status || partnerOf(state, a))) return 0;
  if (ev.special === "confess" && partnerOf(state, b)) return 0; // #26：對方已有戀人，告白註定被拒，不要抽到
  if (ev.minLove !== undefined && rel.love < ev.minLove) return 0;
  if (ev.minHate !== undefined && rel.hate < ev.minHate) return 0;
  if (ev.maxHate !== undefined && rel.hate > ev.maxHate) return 0;
  let w = ev.weight;
  for (const [tag, mult] of Object.entries(ev.tagWeight ?? {})) if (hasTag(a, tag)) w *= mult;
  if (ev.hateWeight) w *= 1 + ev.hateWeight * Math.floor(rel.hate / 10);
  return w;
}

/** 挑互動對象的權重：交情／恩怨越深越容易被抓到；快要突破（接近告白線、陰謀線、死敵線）的那對再加成 */
export function partnerWeight(state, a, o) {
  const rel = getRel(state, a, o);
  let w = 1 + (rel.love + rel.hate) / 20;
  const near = (v, line) => v < line && v >= line - R().nearRange;
  const status = pairStatus(state, a, o);
  if (!status && !partnerOf(state, a) && !partnerOf(state, o) && rel.love >= R().confessLove - R().nearRange) w += R().nearBonus; // 快到（或剛過）告白線，等著告白
  if (status === "lover" && rel.love < R().soulmateAt) w += R().nearBonus; // 戀人還沒到靈魂伴侶線，優先讓他們互動
  if (near(rel.hate, R().schemeHate) || near(rel.hate, R().nemesisAt)) w += R().nearBonus; // 快到陰謀線／死敵線
  return w;
}

/** 在家的人之間「快要突破」的有向配對（好感接近告白線、仇恨接近陰謀線／死敵線）：[{ a, b }] */
export function nearBreakthroughPairs(state) {
  const home = state.samsarites.filter((s) => s.location === "space");
  // 效能（人多時 n³ 會卡死）：沒有任何關係紀錄的配對好感仇恨都是 0、也沒有狀態，不可能「快要突破」，
  // 所以只掃關係矩陣裡真的有紀錄的配對；再依「在家名冊順序」排好，結果與全掃 n×n 完全一樣（挑人的亂數順序不變）。
  const index = new Map(home.map((s, i) => [s.id, i]));
  const keys = new Set();
  for (const key in state.relations ?? {}) {
    const cut = key.indexOf(">");
    const ia = index.get(Number(key.slice(0, cut)));
    const ib = index.get(Number(key.slice(cut + 1)));
    if (ia === undefined || ib === undefined || ia === ib) continue;
    keys.add(ia * home.length + ib);
    keys.add(ib * home.length + ia); // 狀態（戀人等）兩個方向都讀得到，所以兩個方向都列入候選
  }
  const out = [];
  for (const k of [...keys].sort((x, y) => x - y)) {
    const a = home[Math.floor(k / home.length)];
    const b = home[k % home.length];
    if (partnerWeight(state, a, b) - baseWeight(state, a, b) > 0) out.push({ a, b });
  }
  return out;
}
const baseWeight = (state, a, o) => 1 + (getRel(state, a, o).love + getRel(state, a, o).hate) / 20;

/** 回傳這次有沒有真的發生互動（沒對象、沒事件可抽回 false，不佔當天額度） */
function socialEvent(state, a) {
  // 優先讓事件發生在快要突破的那對身上（第二批回饋 20）：以 nearPickChance 的機率直接改由該配對互動
  const near = nearBreakthroughPairs(state);
  if (near.length > 0 && rand(state) < R().nearPickChance) {
    const hit = pick(state, near);
    a = hit.a;
    var forced = hit.b; // 這次互動的對象
  }
  const others = homeOthers(state, a);
  if (others.length === 0) return false;
  // 找人互動：已經有交情（或恩怨）的人比較容易被抓到，所以愛恨情仇會越滾越大
  const b = forced ?? weighted(state, others.map((o) => ({ o, weight: partnerWeight(state, a, o) }))).o;
  const options = SOCIAL_EVENTS.map((ev) => ({ ev, weight: socialWeight(state, ev, a, b) })).filter((o) => o.weight > 0);
  if (options.length === 0) return false;
  runSocial(state, weighted(state, options).ev, a, b);
  return true;
}

/** 執行一個互動事件（測試可以直接指定事件） */
export function runSocial(state, ev, a, b) {
  state.cooldowns ??= {};
  state.cooldowns[`${ev.id}:${pairKey(a, b)}`] = currentDay(state) + R().eventCooldownDays;
  if (ev.special === "confess") return resolveConfession(state, a, b);
  addLove(state, a, b, ev.dLove[0]);
  addLove(state, b, a, ev.dLove[1]);
  if (ev.dHate[0]) addHate(state, a, b, ev.dHate[0]);
  if (ev.dHate[1]) addHate(state, b, a, ev.dHate[1]);
  // 一般日常互動靜默：好感／仇恨照算，不寫日誌（SOCIAL_EVENTS 文字留著，之後每日摘要或檔案頁可用）；關係進展（告白、戀人、死敵）在別處照寫
  if (R().socialLog) emit(state, "social", logText(state, ev.texts, { A: a, B: b }));
}

/** 告白：對方也喜歡你（好感夠、沒仇、沒有別的戀人）就成為戀人，否則被拒絕 */
export function resolveConfession(state, a, b) {
  const back = getRel(state, b, a);
  const ok = back.love >= R().confessLove && back.hate < R().dislikeAt && !partnerOf(state, b);
  if (ok) {
    setPairStatus(state, a, b, "lover");
    addLove(state, a, b, 15);
    addLove(state, b, a, 15);
    emit(state, "relation", logText(state, "confessOk", { A: a, B: b }));
  } else {
    addLove(state, a, b, -15);
    a.stats.sanity = Math.max(0, a.stats.sanity - R().confessSanityLoss);
    emit(state, "relation", logText(state, "confessFail", { A: a, B: b, san: R().confessSanityLoss }));
  }
  return ok;
}

/** 戀人雙方好感都達標 = 靈魂伴侶 */
function promoteSoulmates(state) {
  const list = state.samsarites;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      if (pairStatus(state, a, b) !== "lover") continue;
      if (getRel(state, a, b).love >= R().soulmateAt && getRel(state, b, a).love >= R().soulmateAt) {
        setPairStatus(state, a, b, "soulmate");
        emit(state, "relation", logText(state, "soulmate", { A: a, B: b }));
      }
    }
  }
}

// ───────── 特殊事件：借刀殺人、直接動手、標籤事件 ─────────

function specialEvent(state, a) {
  const others = homeOthers(state, a);
  if (others.length === 0) return;
  const targets = others.filter((b) => getRel(state, a, b).hate >= R().schemeHate);
  if (targets.length > 0) {
    const b = targets.reduce((best, o) => (getRel(state, a, o).hate > getRel(state, a, best).hate ? o : best));
    if (getRel(state, a, b).hate >= R().directKillHate && rand(state) < R().directKillChance) return directAttack(state, a, b);
    const options = SCHEMES.map((s) => ({ s, weight: s.weight * Object.entries(s.tagWeight ?? {}).reduce((m, [t, x]) => (hasTag(a, t) ? m * x : m), 1) }));
    return runScheme(state, weighted(state, options).s, a, b);
  }
  const specials = TAG_SPECIALS.filter((t) => hasTag(a, t.tag));
  if (specials.length > 0 && others.length >= 2) {
    const sp = pick(state, specials);
    const b = pick(state, others);
    const c = pick(state, others.filter((o) => o.id !== b.id));
    addLove(state, b, c, sp.dLove);
    addLove(state, c, b, sp.dLove);
    if (sp.dHate) {
      addHate(state, b, c, sp.dHate);
      addHate(state, c, b, sp.dHate);
    }
    emit(state, "social", logText(state, sp.texts, { A: a, B: b, C: c }));
  }
}

/** 執行一個陰謀（借刀殺人）。主神空間裡只能耍陰招，不能直接動手 */
export function runScheme(state, scheme, a, b) {
  if (scheme.id === "frame") b.stats.sanity = Math.max(0, b.stats.sanity - R().frameSanityLoss);
  else if (scheme.id === "sabotage") b.sabotaged = true;
  else if (scheme.id === "poison") {
    if (b.injury < INJURIES.length - 1) setInjury(b, b.injury + 1);
  } else if (scheme.id === "rumor") {
    for (const c of state.samsarites) {
      if (c.id === a.id || c.id === b.id || c.location !== "space") continue;
      addLove(state, c, b, R().rumorLove);
      addHate(state, c, b, R().rumorHate);
    }
  }
  emit(state, "scheme", logText(state, scheme.texts, { A: a, B: b }));
  if (rand(state) < R().discoverChance) {
    addHate(state, b, a, R().discoverHate);
    addLove(state, b, a, -10);
    emit(state, "scheme", logText(state, DISCOVER_TEXTS, { A: a, B: b }));
  }
}

/** 直接動手殺人：不管有沒有殺成，主神都會懲罰動手的人 */
export function directAttack(state, a, b) {
  emit(state, "relation", logText(state, "attack", { A: a, B: b }));
  const pa = effectivePower(a);
  const pb = effectivePower(b);
  if (rand(state) < pa / (pa + pb)) {
    killSamsarite(state, b, `在主神空間被 ${a.name} 當場殺害`, a);
    afterDeath(state, b, a);
  } else {
    setInjury(b, Math.min(INJURIES.length - 1, b.injury + R().directInjury));
    addHate(state, b, a, R().attackHate);
    emit(state, "relation", logText(state, "attackSurvive", { A: a, B: b }));
  }
  punish(state, a);
}

/** 主神的懲罰：扣積分／洗掉一個標籤／直接抹殺 */
export function punish(state, a, type = weighted(state, R().punish.weights).type) {
  if (type === "tag" && (a.tags ?? []).length === 0) type = "points";
  if (type === "points") {
    const wasInDebt = state.points < 0;
    state.points = Math.max(debtLimitOf(state), state.points - R().punish.points);
    emit(state, "relation", logText(state, "punishPoints", { A: a, points: R().punish.points }));
    announceDebtIfNew(state, wasInDebt);
  } else if (type === "tag") {
    const id = pick(state, a.tags);
    a.tags = a.tags.filter((t) => t !== id);
    emit(state, "relation", logText(state, "punishTag", { A: a, tag: getTag(id)?.name ?? id }));
  } else {
    emit(state, "relation", logText(state, "punishErase", { A: a }));
    killSamsarite(state, a, "因為在主神空間動手殺人，被主神抹殺", null, "purge");
    afterDeath(state, a, null);
  }
  return type;
}

// ───────── 死亡連鎖（計畫 6.4）─────────

const MOURN_KEYS = { breakthrough: "mournBreakthrough", broken: "mournBroken", demon: "mournDemon" };

function scaleStats(s, mult) {
  for (const k of ["hp", "power", "defense", "speed", "luck"]) s.stats[k] = Math.max(1, Math.round(s.stats[k] * mult));
}

function gainTag(s, id) {
  s.tags ??= [];
  if (!s.tags.includes(id)) s.tags.push(id);
}

/**
 * 有人死了之後的連鎖反應。dead 已經從名單移除；killer 是被隊友／同伴害死時的兇手（怪物殺的就是 null）。
 *  - 死者的戀人／死黨：頓悟突破／道心破碎／走火入魔（靈魂伴侶只會崩潰或黑化）
 *  - 兇手是同伴：死者的戀人／死黨鎖定兇手（變死敵，下次同隊第一個房間自相殘殺）
 *  - 功德無量笑面虎：偷遺產，全屬性永久 +10%，沒人喜歡他
 *  - 其他人：害怕下一個死的是自己
 */
export function afterDeath(state, dead, killer = null, teammates = null) {
  const living = state.samsarites;
  for (const m of living) {
    if (killer && m.id === killer.id) continue;
    const status = pairStatus(state, m, dead);
    const isLover = status === "lover" || status === "soulmate";
    if (!isLover && getRel(state, m, dead).love < R().mournLove) continue;

    const type = weighted(state, status === "soulmate" ? R().soulmateRoll : R().mournerRoll).type;
    let logKey = MOURN_KEYS[type];
    if (type === "breakthrough") {
      // 有上限，否則長局反覆喪偶會讓屬性無限疊乘；舊存檔沒有這個欄位 = 0 次（已經加上去的屬性不回收）
      const used = m.mournBreakthroughs ?? 0;
      if (used < R().breakthroughMax) {
        scaleStats(m, R().breakthroughMult);
        m.mournBreakthroughs = used + 1;
      } else logKey = "mournSteady";
    } else if (type === "broken") {
      scaleStats(m, R().brokenMult);
      gainTag(m, "broken_heart");
      m.stats.sanity = Math.max(0, m.stats.sanity - R().brokenSanityLoss);
    } else {
      gainTag(m, "demon_path");
      m.stats.sanity = Math.max(0, m.stats.sanity - R().demonSanityLoss);
    }
    emit(state, "relation", logText(state, logKey, { D: dead, B: m }));

    if (killer) {
      const r = ensureRel(state, m, killer);
      r.hate = 100;
      r.revenge = true;
      setPairStatus(state, m, killer, "nemesis");
      emit(state, "relation", logText(state, "revengeLock", { A: killer, B: m }));
    }
  }

  for (const t of living) {
    if (!hasTag(t, "smiling_tiger")) continue;
    // 有上限，否則長局每死一人就再乘一次；舊存檔沒有這個欄位 = 0 次（已經加上去的屬性不回收）
    const used = t.inheritBonuses ?? 0;
    const gains = used < R().inheritMax;
    if (gains) {
      scaleStats(t, R().inheritMult);
      t.inheritBonuses = used + 1;
    }
    for (const o of living) if (o.id !== t.id) addLove(state, o, t, R().inheritLove);
    emit(state, "relation", logText(state, gains ? "inherit" : "inheritSteady", { A: t, D: dead }));
  }

  if (teammates) {
    // 副本內戰死（4-C-2）：同隊其他隊員理智大跌，留在空間的人沒親眼看到
    for (const o of teammates) o.stats.sanity = Math.max(0, o.stats.sanity - CONFIG.sanity.teammateDeathLoss);
  } else {
    for (const o of living) o.stats.sanity = Math.max(0, o.stats.sanity - R().deathFearSanity);
  }
  forgetRelations(state, dead.id);
}

// ───────── 副本內：互相傷害、擋刀 ─────────

/**
 * 這個房間有沒有人內鬥？回傳 { attacker, victim, kind } 或 null。
 *  revenge：死者的戀人鎖定兇手，第一個房間一定動手
 *  enemy：隊裡有仇人／死敵，每個房間有機率互相攻擊
 *  backstab：背刺成癮者
 * 沒有仇人、沒有背刺標籤時完全不消耗亂數。
 */
/** mult：突變詞綴（分贓誘惑）的內鬥／背刺機率倍率，預設 1（4-D-4） */
export function pickClash(state, party, roomIndex, mult = 1, enemyMult = 1) {
  for (let i = 0; i < party.length; i++) {
    for (let j = 0; j < party.length; j++) {
      if (i !== j && roomIndex === 0 && getRel(state, party[i], party[j]).revenge) {
        return { attacker: party[i], victim: party[j], kind: "revenge" };
      }
    }
  }
  for (let i = 0; i < party.length; i++) {
    for (let j = i + 1; j < party.length; j++) {
      const level = pairLevel(state, party[i], party[j]);
      const base = R().infightChance[level];
      const lower = (party[i].stats.sanity ?? 100) <= (party[j].stats.sanity ?? 100) ? party[i] : party[j];
      const chance = base ? Math.min(1, base * sanityClashMult(lower) * mult * enemyMult) : 0; // 理智低 → 內鬥更容易發生（4-C-2）
      if (chance && rand(state) < chance) {
        const iHates = getRel(state, party[i], party[j]).hate >= getRel(state, party[j], party[i]).hate;
        return { attacker: iHates ? party[i] : party[j], victim: iHates ? party[j] : party[i], kind: "enemy" };
      }
    }
  }
  if (party.length > 1) {
    for (const s of party) {
      if (hasTag(s, "backstabber") && rand(state) < Math.min(1, R().backstabChance * sanityClashMult(s) * mult)) {
        return { attacker: s, victim: pick(state, party.filter((o) => o.id !== s.id)), kind: "backstab" };
      }
    }
    // 個性 v2：沒有背刺詞條的「陰謀者」（利他低＋野心高）也可能背刺；用獨立亂數流，放在原判定之後，不動主亂數
    for (const s of party) {
      if (!hasTag(s, "backstabber") && isSchemer(s)) {
        const rng = clashRng(state);
        if (rand(rng) < Math.min(1, R().backstabChance * CONFIG.personality.v2.schemer.mult * sanityClashMult(s) * mult)) {
          return { attacker: s, victim: pick(rng, party.filter((o) => o.id !== s.id)), kind: "backstab" };
        }
      }
    }
  }
  return null;
}

export function clashText(state, clash) {
  const { attacker: a, victim: v, kind } = clash;
  const key = kind === "revenge" ? "clashRevenge" : kind === "backstab" ? "clashBackstab" : "clashEnemy";
  return logText(state, key, { A: a, B: v });
}

/** 內鬥發生後的關係變化：被打的人對兇手仇恨上升，復仇完成 */
export function afterClash(state, clash) {
  const { attacker: a, victim: v } = clash;
  const r = state.relations?.[`${a.id}>${v.id}`];
  if (r) r.revenge = false;
  addHate(state, v, a, R().attackHate);
}

/** 愛慕／靈魂伴侶的隊友有機會替被點名的人擋下一擊。沒有這種隊友時不消耗亂數 */
export function findProtector(state, party, victim) {
  const guards = party.filter((o) => o.id !== victim.id && ["adore", "soulmate"].includes(pairLevel(state, o, victim)));
  if (guards.length === 0) return null;
  for (const guard of guards) {
    // #25：每位守護者各擲一次，第一位成功的出手；個性 v2：利他／膽識影響擋刀機率（擲骰次數不變）
    const m = protectMult(guard);
    const chance = m === 1 ? R().protectChance : Math.min(CONFIG.personality.v2.protect.cap, R().protectChance * m);
    if (rand(state) < chance) return guard;
  }
  return null;
}
