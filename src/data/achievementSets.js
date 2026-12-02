// 套裝成就（成就系統 B 步，露葵 2026-12 拍板）：收集冊裡湊齊指定成員就解鎖，獎勵是永久全局加成。
// 成就與收集是兩個分開的系統：成就讀收集冊（標籤）、state.collection（物品）、state.dungeonEvents.seen（事件）判定，自己存 state.achievements。
// kind：tags 標籤 id／items 特殊物品 id／events 副本特殊事件 id。fx 只能用 7 種 key（見 CONFIG.book.rewardCap）：
//   powerPct 戰力／shopDiscount 商店價格／upkeepCut 維持費／rewardPct 通關積分／intelGain 情報／sanityRegen 每日理智回復／insightChance 頓悟機率。
// **成就獎勵絕對不用通過率。數字是暫定值，需 sim 校正。**
export const ACH_SETS = [
  { id: "set_ghost_hunt", name: "捉鬼小隊", kind: "tags", members: ["horror_fool", "haunted_sleeper", "schrodinger_courage"], fx: { intelGain: 0.02 } },
  { id: "set_iron_body", name: "鐵打的身體", kind: "tags", members: ["thick_skin", "nimble", "emergency_ration"], fx: { upkeepCut: 0.015 } },
  { id: "set_violence", name: "暴力美學", kind: "tags", members: ["born_strong", "pain_convert", "backstabber"], fx: { powerPct: 0.004 } },
  { id: "set_rich", name: "發財大隊", kind: "tags", members: ["light_fingers", "doomsday_hoarder", "scam_lecturer"], fx: { rewardPct: 0.015 } },
  { id: "set_shura", name: "修羅場製造機", kind: "tags", members: ["green_tea", "mad_matchmaker", "lecturer"], fx: { shopDiscount: 0.01 } },
  { id: "set_unlucky", name: "倒楣三人組", kind: "tags", members: ["crow_mouth", "flag_architect", "bad_direction"], fx: { insightChance: 0.005 } },
  // 事件套裝：密室殺陣（ch1_01）的 3 個特殊事件
  { id: "set_escape_room", name: "密室逃脫達人", kind: "events", members: ["ev_ch1_01_a", "ev_ch1_01_b", "ev_ch1_01_c"], fx: { sanityRegen: 0.25 } },
  // 物品套裝：ghost_village（= ch1_01 密室殺陣，舊名霧隱荒村）的 3 件特殊物品（名稱改「密室殺陣・珍藏」，露葵 2026-12-02）
  { id: "set_ghost_items", name: "密室殺陣・珍藏", kind: "items", members: ["ghost_talisman", "ghost_seal", "yin_yang_eye"], fx: { powerPct: 0.002 } },
];
