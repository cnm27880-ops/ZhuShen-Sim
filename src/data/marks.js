// 位面烙印：名稱、徽章顏色、好壞兩句說明。每種位面特性對一種烙印。
// 數值在 CONFIG.marks；規則在 src/engine/marks.js。
import { CONFIG } from "./config.js";

export const MARKS = {
  yin: { name: "陰氣纏身", color: "#7a68c9" },
  trap: { name: "機關直覺", color: "#c8901a" },
  chase: { name: "逃命本能", color: "#e0702f" },
  heart: { name: "看透人心", color: "#d94a74" },
  grind: { name: "硬撐體質", color: "#3f8a52" },
  peril: { name: "死裡逃生", color: "#b8362b" },
};

const STAT_NAME = { hp: "生命", defense: "防禦", speed: "速度", luck: "運氣" };
const pct = (v) => `${Math.round(Math.abs(v) * 100)}%`;

/** 這種烙印的好處與壞處（文字跟著 CONFIG 的數字走） */
export function markRules(trait) {
  const c = CONFIG.marks.effects[trait];
  if (!c) return null;
  const good = [];
  const bad = [];
  for (const [key, v] of Object.entries(c.stat ?? {})) (v > 0 ? good : bad).push(`${STAT_NAME[key]} ${v > 0 ? "+" : "−"}${pct(v)}`);
  if (c.genrePass) good.push(`${c.genre}世界過關率 +${pct(c.genrePass)}`);
  if (c.powerPct) good.push(`戰力 +${pct(c.powerPct)}`);
  if (c.failSanity) bad.push(`房間失敗時多掉 ${c.failSanity} 理智`);
  if (c.loveGainMult) bad.push(`跟人親近得慢（好感增加 −${pct(1 - c.loveGainMult)}）`);
  if (c.extraRestDays) bad.push(`受傷時多休 ${c.extraRestDays} 天`);
  if (c.postRunSanity) bad.push(`每趟副本回來掉 ${-c.postRunSanity} 理智`);
  return { good: good.join("、"), bad: bad.join("、") };
}
