// 位面特性：每個世界固定一種特性（有好有壞），只用現有數值。
// 數值在 CONFIG.planeTraits；規則在 src/engine/planeTraits.js。這裡只放名稱、各世界分配與世界類型。
import { worldIdOf } from "./worlds.js";

export const PLANE_TRAITS = {
  yin: { name: "陰氣重" },
  trap: { name: "機關密布" },
  chase: { name: "追逐戰" },
  heart: { name: "人心試煉" },
  grind: { name: "消耗戰" },
  peril: { name: "凶險" },
};

// 每章 6 個世界各一種（對照討論稿的分配表）。key 用規格表編號 chN_0X
const TRAIT_WORLDS = {
  yin: ["ch1_03", "ch2_02", "ch3_03", "ch4_02", "ch5_03"],
  trap: ["ch1_01", "ch2_03", "ch3_04", "ch4_01", "ch5_01"],
  chase: ["ch1_02", "ch2_05", "ch3_05", "ch4_05", "ch5_05"],
  heart: ["ch1_04", "ch2_01", "ch3_02", "ch4_04", "ch5_02"],
  grind: ["ch1_05", "ch2_04", "ch3_01", "ch4_03", "ch5_04"],
  peril: ["ch1_boss", "ch2_boss", "ch3_boss", "ch4_boss", "ch5_boss"],
};

/** 世界真實 id → 特性 id */
export const WORLD_TRAITS = Object.fromEntries(Object.entries(TRAIT_WORLDS).flatMap(([trait, worlds]) => worlds.map((w) => [worldIdOf(w), trait])));

// 核心層（8★ 起）的第二條特性：每個世界固定一種，一定和第一條不同。
// 同一種第一特性的 5 個世界，依序配到另外 5 種特性。
export const CORE_TRAITS = Object.fromEntries(
  Object.entries(TRAIT_WORLDS).flatMap(([trait, worlds]) => {
    const others = Object.keys(TRAIT_WORLDS).filter((t) => t !== trait);
    return worlds.map((w, i) => [worldIdOf(w), others[i % others.length]]);
  })
);

// 世界類型（依世界名稱與題材；「靈異」會吃到凶宅試睡員等標籤）
const GENRE_WORLDS = {
  靈異: ["ch1_03", "ch2_02", "ch2_03", "ch2_05", "ch3_01", "ch3_03", "ch4_02", "ch5_03"],
  科幻: ["ch1_01", "ch1_02", "ch1_04", "ch1_05", "ch2_04", "ch3_02", "ch3_05", "ch4_03", "ch5_02", "ch5_05"],
  奇幻: ["ch1_boss", "ch2_boss", "ch3_04", "ch3_boss", "ch4_04", "ch4_05", "ch4_boss", "ch5_01", "ch5_boss"],
  武俠: ["ch2_01"],
  仙俠: ["ch4_01", "ch5_04"],
};

/** 世界真實 id → 類型 */
export const WORLD_GENRES = Object.fromEntries(Object.entries(GENRE_WORLDS).flatMap(([genre, worlds]) => worlds.map((w) => [worldIdOf(w), genre])));
