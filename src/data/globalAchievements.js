// 首次／次數成就（成就系統 B 步，露葵 2026-12-02 拍板分配表）。套裝成就在 achievementSets.js。
// 每個成就：counter（計數器 key）＋ at（達標次數）＋ fx（獎勵，只用 7 種 key，**絕不用通過率**）。
// 計數器分兩種：
//   存起來的（state.achievements.counts）：defect 叛逃／death 戰死／birth 生子／stele 入英靈碑／rampage 暴走／elope 私奔——舊存檔不回填，從此版本開始記
//   直接推導的（不另存，見 engine/globalAchievements.js counterValue）：clears 累計通關場數／events 遇到事件次數／bossChapters 首通過尾王的章數
// **數字是暫定值，需 sim 校正。** 全部成就加總的上限在 CONFIG.book.rewardCap。
export const GLOBAL_ACHIEVEMENTS = [
  // ── 首次成就（獎勵約為套裝單位的一半）──
  { id: "first_defect", name: "第一次叛逃", desc: "有人受不了離開了主神空間", counter: "defect", at: 1, fx: { upkeepCut: 0.0075 } },
  { id: "first_death", name: "第一次戰死", desc: "第一位輪迴者倒在路上", counter: "death", at: 1, fx: { powerPct: 0.002 } },
  { id: "first_birth", name: "第一次生子", desc: "催熟艙裡有了新生命", counter: "birth", at: 1, fx: { insightChance: 0.0025 } },
  { id: "first_stele", name: "第一次入英靈碑", desc: "有人的名字刻上了碑", counter: "stele", at: 1, fx: { powerPct: 0.002 } },
  { id: "first_rampage", name: "第一次理智歸零暴走", desc: "有人崩潰了", counter: "rampage", at: 1, fx: { sanityRegen: 0.25 } },
  { id: "first_elope", name: "第一次私奔", desc: "有人跟著敵隊跑了", counter: "elope", at: 1, fx: { shopDiscount: 0.005 } },
  { id: "first_boss", name: "第一次首通尾王", desc: "首通任一章的尾王", counter: "bossChapters", at: 1, fx: { rewardPct: 0.0075 } },
  { id: "first_event", name: "第一次遇到特殊事件", desc: "副本裡發生了意料之外的事", counter: "events", at: 1, fx: { intelGain: 0.01 } },
  // ── 次數成就 ──
  { id: "defect_5", name: "叛逃 5 人", desc: "累計 5 人叛逃", counter: "defect", at: 5, fx: { upkeepCut: 0.0025 } },
  { id: "defect_10", name: "叛逃 10 人", desc: "累計 10 人叛逃", counter: "defect", at: 10, fx: { upkeepCut: 0.005 } },
  { id: "defect_100", name: "叛逃 100 人", desc: "累計 100 人叛逃", counter: "defect", at: 100, fx: { upkeepCut: 0.01 } },
  { id: "death_10", name: "累計戰死 10 人", desc: "累計 10 人戰死", counter: "death", at: 10, fx: { powerPct: 0.001 } },
  { id: "death_50", name: "累計戰死 50 人", desc: "累計 50 人戰死", counter: "death", at: 50, fx: { powerPct: 0.002 } },
  { id: "death_200", name: "累計戰死 200 人", desc: "累計 200 人戰死", counter: "death", at: 200, fx: { powerPct: 0.004 } },
  { id: "clears_10", name: "累計通關 10 場", desc: "累計通關 10 場", counter: "clears", at: 10, fx: { rewardPct: 0.0025 } },
  { id: "clears_50", name: "累計通關 50 場", desc: "累計通關 50 場", counter: "clears", at: 50, fx: { rewardPct: 0.005 } },
  { id: "clears_100", name: "累計通關 100 場", desc: "累計通關 100 場", counter: "clears", at: 100, fx: { rewardPct: 0.0075 } },
  { id: "clears_250", name: "累計通關 250 場", desc: "累計通關 250 場", counter: "clears", at: 250, fx: { rewardPct: 0.01 } },
  { id: "events_10", name: "遇到特殊事件 10 次", desc: "累計遇到 10 次副本特殊事件", counter: "events", at: 10, fx: { intelGain: 0.01 } },
  { id: "events_30", name: "遇到特殊事件 30 次", desc: "累計遇到 30 次副本特殊事件", counter: "events", at: 30, fx: { intelGain: 0.02 } },
  { id: "events_100", name: "遇到特殊事件 100 次", desc: "累計遇到 100 次副本特殊事件", counter: "events", at: 100, fx: { intelGain: 0.03 } },
  { id: "birth_5", name: "生子 5 次", desc: "累計生子 5 次", counter: "birth", at: 5, fx: { insightChance: 0.0025 } },
  { id: "birth_10", name: "生子 10 次", desc: "累計生子 10 次", counter: "birth", at: 10, fx: { insightChance: 0.005 } },
  { id: "birth_30", name: "生子 30 次", desc: "累計生子 30 次", counter: "birth", at: 30, fx: { insightChance: 0.01 } },
  { id: "rampage_5", name: "暴走 5 次", desc: "累計理智歸零暴走 5 次", counter: "rampage", at: 5, fx: { sanityRegen: 0.25 } },
  { id: "rampage_20", name: "暴走 20 次", desc: "累計理智歸零暴走 20 次", counter: "rampage", at: 20, fx: { sanityRegen: 0.25 } },
];
export const STORED_COUNTERS = ["defect", "death", "birth", "stele", "rampage", "elope"];
