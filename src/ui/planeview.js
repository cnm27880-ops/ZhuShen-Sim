// 派遣畫面的「位面特性」顯示：目標列的一行、選中副本的說明框、隊員列的適合／不利標記。
// 規則與數字在 engine/planeTraits.js 和 CONFIG.planeTraits，這裡只負責文字。

import { CONFIG } from "../data/config.js";
import { PLANE_TRAITS } from "../data/planeTraits.js";
import { MARKS } from "../data/marks.js";
import { markPending, markByChance } from "../engine/marks.js";
import { TRAIT_STAT, traitList, traitThresholds, traitState, slowestOf, traitMemberFit } from "../engine/planeTraits.js";
import { layerOf, LAYER_NAMES } from "../engine/erosion.js";

const STAT_LABEL = { luck: "運氣", speed: "速度", hp: "生命", sanity: "理智", affinity: "好感" };
const pct = (v) => `${Math.round(v * 100)}%`;

/** 目標列表裡的一行：「靈異・陰氣重」 */
export function planeLine(dungeon) {
  const t = PLANE_TRAITS[dungeon.planeTrait];
  return t ? `<small class="plane-line">${dungeon.genre}・<b>${t.name}</b></small>` : "";
}

/** 這個特性的好處與壞處（文字）；深層的數值已經放大 */
export function planeRules(dungeon, trait = dungeon.planeTrait) {
  const c = traitList(dungeon).find((t) => t.trait === trait)?.cfg;
  if (!c) return null;
  const { high, low } = traitThresholds(dungeon, trait);
  switch (trait) {
    case "yin": return { good: `理智 ${high} 以上的人，戰力 +${pct(c.powerPct)}`, bad: `房間失敗時多掉 ${c.failSanity} 理智` };
    case "trap": return { good: `平均運氣 ${high} 以上，過關率 +${pct(c.passBonus)}`, bad: `平均運氣低於 ${low}，過關率 −${pct(c.passPenalty)}` };
    case "chase": return { good: `平均速度 ${high} 以上，過關率 +${pct(c.passBonus)}`, bad: `房間失敗時，${c.slowestChance > CONFIG.planeTraits.chase.slowestChance ? "多半" : "較容易"}打中最慢的人` };
    case "heart": return { good: `隊友平均好感 ${high} 以上，過關率 +${pct(c.passBonus)}`, bad: `仇人同隊，內鬥機率 ×${c.enemyClashMult}` };
    case "grind": return { good: `平均生命 ${high} 以上，過關率 +${pct(c.passBonus)}`, bad: `這場受傷的人多休 ${c.extraRestDays} 天` };
    case "peril": return { good: `獎勵 +${pct(c.rewardPct)}`, bad: `帶傷的人再被打中，死亡率 +${pct(c.injuredDeathBonus)}` };
    default: return null;
  }
}

/** 目前勾選的隊伍吃到什麼：回傳一段帶顏色的短句；沒選人回傳 "" */
function planeNow(state, party, dungeon, trait) {
  if (!party.length) return "";
  const { value, good, bad } = traitState(state, party, dungeon, trait);
  const mark = (tone, text) => `<b class="${tone}">${text}</b>`;
  if (TRAIT_STAT[trait]) {
    const label = STAT_LABEL[TRAIT_STAT[trait]];
    const verdict = good ? mark("good", "吃到加成") : bad ? mark("bad", "扣過關率") : mark("warn", "沒有加成");
    const slow = trait === "chase" && party.length > 1 ? `・最慢：${slowestOf(party).name}` : "";
    return `平均${label} ${Math.floor(value)}，${verdict}${slow}`;
  }
  if (trait === "yin") return `${party.length} 人裡 ${mark(value ? "good" : "warn", `${value} 人`)}吃到加成`;
  if (trait === "heart") {
    const affinity = value == null ? "只有 1 人，沒有加成" : `平均好感 ${Math.floor(value)}，${good ? mark("good", "吃到加成") : mark("warn", "沒有加成")}`;
    return `${affinity}${bad ? `・${mark("bad", "有仇人同隊")}` : ""}`;
  }
  const injured = party.filter((s) => s.injury > 0);
  return injured.length ? mark("bad", `帶傷：${injured.map((s) => s.name).join("、")}`) : mark("good", "沒有人帶傷");
}

/** 選中副本的特性說明框（放在「選擇隊員」上面）。核心層有兩條特性，各列一段 */
export function planeBox(state, party, dungeon) {
  const layer = layerOf(dungeon.erosion ?? 0);
  const tag = layer === "surface" ? "" : `・${LAYER_NAMES[layer]}`;
  const parts = traitList(dungeon).map(({ trait }, i) => {
    const rules = planeRules(dungeon, trait);
    const now = planeNow(state, party, dungeon, trait);
    const note = i === 0 ? `${dungeon.genre}類${tag}${(dungeon.traitScale ?? 1) > 1 ? "・效果加倍" : ""}` : "核心追加";
    return `<div class="plane-title"><b>${PLANE_TRAITS[trait].name}</b><small>${note}</small></div>
    <div><span class="plane-tag good">好</span>${rules.good}</div>
    <div><span class="plane-tag bad">壞</span>${rules.bad}</div>
    ${now ? `<div class="plane-now">目前：${now}</div>` : ""}`;
  });
  return parts.length ? `<div class="plane-box">${parts.join("\n    ")}</div>` : "";
}

/** 隊員列的小標記：「適合・運氣 42」「不利・和小明是仇人」或只列數值 */
export function planeFitChip(state, s, party, dungeon) {
  let pending = "";
  if (markPending(s, dungeon)) pending = `<span class="plane-fit mark">回來就烙印：${MARKS[dungeon.planeTrait].name}</span>`;
  else if (markByChance(s, dungeon)) pending = `<span class="plane-fit mark">回來可能烙印：${MARKS[dungeon.planeTrait].name}</span>`;
  const second = dungeon.planeTrait2 ? fitChip(state, s, party, dungeon, dungeon.planeTrait2, true) : "";
  return fitChip(state, s, party, dungeon, dungeon.planeTrait) + second + pending;
}

function fitChip(state, s, party, dungeon, trait, onlyToned = false) {
  const fit = traitMemberFit(state, s, party, dungeon, trait);
  if (!fit || (onlyToned && !fit.tone)) return "";
  let detail;
  if (fit.stat === "enemy") detail = `和${fit.value}是仇人`;
  else if (fit.stat === "injury") detail = fit.tone ? "帶傷" : "";
  else if (fit.value == null) detail = "";
  else detail = `${fit.slowest ? "最慢・" : ""}${STAT_LABEL[fit.stat]} ${Math.floor(fit.value)}`;
  const head = fit.tone === "good" ? "適合" : fit.tone === "bad" ? "不利" : "";
  const text = [head, detail].filter(Boolean).join("・");
  return text ? `<span class="plane-fit ${fit.tone}">${text}</span>` : "";
}
