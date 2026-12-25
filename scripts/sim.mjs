// 平衡模擬器（Phase 4-A 建立、4-B 升級）：用多組種子讓「模擬玩家」自己玩，統計各章尾王首通天數、死亡數、破產率。
// 用法：
//   npm run sim                         （預設 100 組種子、每局 120 天）
//   npm run sim -- --seeds=100 --days=450
//   可選：--roster=6（名冊上限）、--reserve=5（買東西後至少留幾天維持費）、--growReserve=8（養成後至少留幾天）、--trace=3（印出第 3 組種子每 10 天的狀況，除錯用；加 --events=1 連每場副本與死亡都印）
// 只讀引擎（src/engine），不碰畫面；改 src/data/config.js 的數字後再跑一次就能看到差別。
//
// 模擬玩家的決策（每天一次，在自動派遣之前）：
//   1. 補人：不在催熟艙的人數少於 TEAM_TARGET 時，抽「目前買得起、也解鎖了的最高階卡池」（遵守空間等級與結晶限制）
//   2. 裝備：核心 4 人（階級高的優先、同階級看戰力），依序換上已解鎖的最好武器、防具
//   3. 養成：核心 4 人的「強化／突破基因鎖」，每次挑全隊最便宜、買得起的那一步（所以會點滿當階強化再突破）
//   4. 剩錢：名冊還沒滿時，用買得起的最高階卡池多抽幾次（滿了就不抽、也不回收）
//   5. 人口超過軟上限（6 + 空間等級 × 2）時，回收最弱的非核心冗員（4-C-6），避免把強制任務縮短成 6 天一次
//   6. 主神強制任務：交給引擎的自動派遣（優先派最強的 4 人）；逾時被抹殺的人數另外統計
//   7. 其他（許願、主神搞事）不理會：許願會超時、主神搞事視同照辦
//   派遣交給引擎的自動派遣（通關率 ≥ CONFIG.auto.minClearChance 才出門；尾王守門由引擎處理）
//
// Phase 4-D-6 活體雙錢包經濟：副本結算先抽稅（預設 taxRate 0.40，--tax=0.5 可覆寫）入公庫，其餘由存活隊員平分成私房錢；
//   輪迴者每天自己逛街、強化（engine/shopping.js，亂數用獨立流）；派遣走 3 槽動態任務榜＋尾王區（engine/dispatch.js 的 autoTargets），
//   情報滿格且勝率 ≥ 0.75 時自動貪婪探索。機器人（玩家）只負責公庫的決策：招募、賞賜制式裝備、補助強化／突破、人口控制。
//   報表多了：公庫期末均值、輪迴者總消費（私房錢）、公庫總支出、奇物收集數。

import { CONFIG } from "../src/data/config.js";
import { DUNGEONS } from "../src/data/dungeons.js";
import { SHOP_ITEMS } from "../src/data/shopItems.js";
import { createNewGame, currentDay, canAfford, pullGacha, checkGacha, upkeepOf, recycle, getSamsarite } from "../src/engine/core.js";
import { pendingTension, tensionOptions, resolveTension } from "../src/engine/tension.js";
import { automationOf, checkAutomationBuy, buyAutomation, repairModule, repairCost, setRecruitTarget } from "../src/engine/automation.js";
import { popLimit } from "../src/engine/mandatory.js";
import { step } from "../src/engine/dispatch.js";
import { effectivePower } from "../src/engine/tags.js";
import { buyItem, checkBuy } from "../src/engine/shop.js";
import { enhance, checkEnhance, breakGene, checkBreakGene } from "../src/engine/growth.js";
import { setTaxRate } from "../src/engine/wallet.js";
import { marketOf, buyMarketSlot, checkMarketBuy, slotPrice } from "../src/engine/market.js";
import { styleOf } from "../src/engine/squad.js";
import { allAchievements, unlockedCount, achievementEffects, counterValue } from "../src/engine/globalAchievements.js";
import { getShopItem, itemStat, GEAR_SLOTS } from "../src/data/shopItems.js";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, Number(v)];
  })
);
// 校正用的「執行時覆寫」（只改這個模擬行程裡的數字，不會動資料檔；試出好數字後再手動寫回 dungeons.js／config.js）：
//   --rmult=1,1,0.8,0.8,0.7   各章「一般關」推薦戰力 R 的倍率   --bossr=1,1,1,1,1   各章「尾王」R 的倍率
//   --reward=1,1,1.2,1.2,1.2  各章通關基礎獎勵的倍率（含尾王）
//   --mpower=0.5              強制任務的 forcedMission.powerMult（預設 0.55）
//   --minClear=0.6            自動派遣的最低預估通關率  --growReserve=8   養成（強化／突破）後至少留幾天維持費
const listArg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1]?.split(",").map(Number);
const rmult = listArg("rmult");
const bossr = listArg("bossr");
const rewardMult = listArg("reward");
for (const d of DUNGEONS) {
  const rm = d.boss ? bossr : rmult;
  if (rm) d.recommendedPower = Math.round(d.recommendedPower * (rm[d.chapter - 1] ?? 1));
  if (rewardMult) d.reward = Math.round(d.reward * (rewardMult[d.chapter - 1] ?? 1));
}
if (args.upkeep) {
  // --upkeep=1.5：每日維持費倍率（個人基因鎖基準費與空間環境底費同乘；第三批決策 1 的對照模擬用）
  CONFIG.space.upkeepGene = CONFIG.space.upkeepGene.map((v) => v * args.upkeep);
  CONFIG.space.upkeepSpace = CONFIG.space.upkeepSpace.map((v) => v * args.upkeep);
}
if (args.growcost) {
  // --growcost=3：成長花費倍率（基因鎖突破費、個人強化費、四卡池基礎價與週漲價同乘；維持費與獎勵不動）。A1 調主線節奏用
  for (const t of CONFIG.gene.tiers) t.cost = Math.round(t.cost * args.growcost);
  for (const t of CONFIG.enhance.costTiers) t.cost = Math.round(t.cost * args.growcost);
  for (const p of CONFIG.gacha.pools) { p.base = Math.round(p.base * args.growcost); p.step = Math.round(p.step * args.growcost); }
}
if (args.rivalSeize !== undefined) CONFIG.personality.rivalSeize.enabled = args.rivalSeize !== 0 && args.rivalSeize !== '0'; // --rivalSeize=0：關閉野心競爭奪權（A1 對照）
if (args.achReward !== undefined) CONFIG.book.rewardScale = Number(args.achReward); // --achReward=0：成就照常解鎖但不給獎勵（對照）；預設 1
if (args.dungeonEvent !== undefined) CONFIG.dungeonEvent.enabled = args.dungeonEvent !== 0 && args.dungeonEvent !== '0'; // --dungeonEvent=0：關閉副本特殊事件（對照）
if (args.traitChance !== undefined) CONFIG.personality.eventChance = args.traitChance; // --traitChance=0：關閉個性事件（個性系統對照）
if (args.minClear) CONFIG.auto.minClearChance = args.minClear;
if (args.mpower) CONFIG.forcedMission.powerMult = args.mpower;
const TAX = args.tax ?? CONFIG.tax.default; // --tax=0.4：公庫稅率
// Phase 4-E-6：--forceStyle=communal|bond|farming|elite|mercenary 強制所有隊長都開啟同一個小隊流派（測試單一流派的極端表現）；沒傳 = 依隊長性格自然演化
// --autoStrategy=safe|balanced|aggressive：模擬時改用玩家版的自動派遣戰力門檻（預設 off = 維持既有基準曲線）
// 4-F：--facilities=0 關閉自動建設、--erosion=0 關閉自動挑戰侵蝕（預設都開，模擬「自然演化」）
const SIM_FACILITIES = args.facilities !== 0;
const SIM_EROSION = args.erosion !== 0;
// A-3：--bot=full（預設，現行機器人：每天補人／買裝備／強化／賞賜／回收）｜--bot=idle（放著不管：只開自動派遣、自動建設、自動挑戰侵蝕，不做任何手動操作）
// A-3 階段 2：--bot=casual --attention=k（idle ＋ 每天最多親手處理 k 件人際張力事件；k=1、3 模擬不同程度的玩家）；full 也處理「全部」張力事件
//   --tension=0：關閉人際張力（對照組）；--recruit=0：idle 不補人（階段 1 的舊定義）；--roster=N 掃名冊上限（4、6、8、12、16、24）
// A-3 階段 3：--autolv=調解中樞等級,人力調度處等級（機器人願意買到幾級，預設 0,0 = 不投資，與階段 2 完全相同）；
//   --repair=0 故障後機器人不維修（預設：idle 不修、casual 修（每件算 1 次關注，和張力事件共用 k）、full 全修）
const AUTOLV = listArg("autolv") ?? [0, 0];
// 診斷用：--autoUnlock=1 取消自動化的空間等級門檻、--autoCost=0.1 造價與維護費乘上倍率（只影響模擬，用來分離「機制強度」與「機器人買不起／進度不夠」）
if (args.autoUnlock) for (const m of Object.values(CONFIG.automation.modules)) m.unlockSpace = m.unlockSpace.map(() => args.autoUnlock);
if (args.autoCost) for (const m of Object.values(CONFIG.automation.modules)) { m.cost = m.cost.map((v) => Math.round(v * args.autoCost)); m.maint = m.maint.map((v) => Math.round(v * args.autoCost)); }
// A-3 Lv.1 修正：--N.minClear=0.6 --N.maxDeathRisk=0.35 --N.maxInjury=1 --N.maxTeams=2 --N.reserve=1 覆寫 CONFIG.auto.newbieRules.balanced（只限本次模擬）
for (const [k, v] of Object.entries(args)) if (k.startsWith("N.")) { if (k === "N.ratio") CONFIG.auto.strategies.balancedNewbie = v; else CONFIG.auto.newbieRules.balanced[k.slice(2)] = v; } // N.ratio = 戰力門檻倍率 balancedNewbie
const BOT = process.argv.find((a) => a.startsWith("--bot="))?.split("=")[1] ?? "full";
const ATTENTION = BOT === "full" ? Infinity : BOT === "casual" ? (args.attention ?? 1) : 0;
if (args.tension === 0) CONFIG.tension.enabled = false;
// 校準用：--T.baseChance=0.004 --T.crisisChance=0.2 --T.ignoreHate=3 … 直接覆寫 CONFIG.tension 的數字（只限一層）
for (const [k, v] of Object.entries(args)) if (k.startsWith("T.")) CONFIG.tension[k.slice(2)] = v;
// idle 機器人模擬「開著預設自動派遣就走開的玩家」，預設用玩家預設策略；full 機器人維持 off（基準曲線）
const SIM_STRATEGY = process.argv.find((a) => a.startsWith("--autoStrategy="))?.split("=")[1] ?? (BOT === "idle" || BOT === "casual" ? CONFIG.auto.defaultStrategy : "off");
const FORCE_STYLE = process.argv.find((a) => a.startsWith("--forceStyle="))?.split("=")[1] ?? null;
if (FORCE_STYLE) CONFIG.squad.forceStyle = FORCE_STYLE;
CONFIG.pressure.historyMax = 999; // sim 要看完整考核紀錄
if (args.pressure === 0) CONFIG.pressure.startLevel = 99; // --pressure=0：關閉壓力系統（A-2 基準對照）
const GROW_RESERVE_DAYS = args.growReserve ?? 8;
const SEEDS = args.seeds || 100;
const DAYS = args.days || 120;
const TEAM_TARGET = 5; // 想維持的人數（一隊 4 人 + 1 個替補）
const ROSTER_MAX = args.roster || 6; // 名冊上限（滿了就不再多抽）
const RESERVE_DAYS = args.reserve ?? 5; // 買東西後至少留幾天的維持費
const SURPLUS_RESERVE_DAYS = 10; // 「剩錢多抽」要留更多緩衝
const TRACE = args.trace || 0; // 除錯：指定一組種子，每 10 天印一次狀況
let recruitClosed = false; // idle／casual：已補滿過一次，之後不再補人
let handled = 0; // 機器人本局親手處理的張力事件數（casual 維修自動化也算 1 次）
let handledToday = 0; // 今天已經花掉的關注次數（casual 維修自動化用）
const RANK_VAL = { C: 0, B: 1, A: 2, S: 3 };

function dailyUpkeep(state) {
  return state.samsarites.filter((s) => s.location !== "dungeon").reduce((n, s) => n + upkeepOf(s, state), 0);
}

/** 花完還留得住 days 天維持費、而且不進負債才買 */
function canSpare(state, cost, days = RESERVE_DAYS) {
  return state.points - cost >= dailyUpkeep(state) * days && canAfford(state, cost);
}

function gearPower(id) {
  return itemStat(getShopItem(id), "power");
}

const alive = (state) => state.samsarites.filter((s) => s.location !== "pod");

/** 核心 4 人：階級高的優先，同階級看有效戰力（會把錢投在最有成長空間的人身上） */
function core4(state) {
  return [...alive(state)].sort((a, b) => RANK_VAL[b.rank] - RANK_VAL[a.rank] || effectivePower(b) - effectivePower(a)).slice(0, CONFIG.partyMax);
}

/** 目前買得起、也解鎖的最高階卡池（回傳 checkGacha 的結果），沒有就 null */
function bestPool(state, days = RESERVE_DAYS) {
  for (let i = CONFIG.gacha.pools.length - 1; i >= 0; i--) {
    const c = checkGacha(state, CONFIG.gacha.pools[i].id);
    if (c.ok && canSpare(state, c.cost, days)) return c;
  }
  return null;
}

/** idle／casual 玩家唯一會做的手動操作：補人到 --roster（不買裝備、不養成、不回收） */
function recruitDay(state) {
  // 放著不管的玩家只會「一次補滿」：第一次達到 --roster 就收手（死人、叛逃不再補），或超過 --recruitDays（預設 60）天仍沒補滿也收手
  if (recruitClosed) return;
  if (alive(state).length >= ROSTER_MAX || currentDay(state) > (args.recruitDays ?? 60)) {
    recruitClosed = true;
    return;
  }
  if (alive(state).length === 0) {
    for (const pool of CONFIG.gacha.pools) if (checkGacha(state, pool.id).ok && pullGacha(state, pool.id)) break;
  }
  for (let guard = 0; alive(state).length < ROSTER_MAX && guard < 30; guard++) {
    const c = bestPool(state, alive(state).length < TEAM_TARGET ? RESERVE_DAYS : SURPLUS_RESERVE_DAYS);
    if (!c || !pullGacha(state, c.pool.id)) break;
  }
}

/**
 * 人際張力的處理策略（A-3 階段 2）：每天依期限由近到遠最多處理 k 件。像個懂分流的玩家：
 *   1. 先調停（免費）；
 *   2. 失敗或已試過：公庫寬裕（補償費 <= 公庫 5%，且花完仍留 20 天維持費）才補償怨氣較高的那位；
 *   3. 否則只有「名冊 >= 6 人」且「事情已升級（等級 >= 2）」才讓戰力較弱的人放假（小隊少一個人會更弱、更窮）；
 *   4. 還是不行就放著（等級 1 的小事無視是合理的分流）。
 * 一件事不論用幾招都只算 1 次關注。
 */
function handleTension(state, k) {
  let n = 0;
  for (const ev of pendingTension(state)) {
    if (n >= k) break;
    n += 1;
    handled += 1;
    const r = resolveTension(state, ev.id, "mediate");
    if (r.ok && r.success) continue;
    const a = getSamsarite(state, ev.aId);
    const b = getSamsarite(state, ev.bId);
    if (!a || !b) continue;
    const o = tensionOptions(state, ev);
    if (o.compensate.ok && o.compensate.cost <= state.points * 0.05 && canSpare(state, o.compensate.cost, 20)) {
      resolveTension(state, ev.id, "compensate", { payeeId: (a.grudge ?? 0) >= (b.grudge ?? 0) ? a.id : b.id });
      continue;
    }
    if (alive(state).length >= 6 && ev.level >= 2) {
      const [weak, strong] = effectivePower(a) <= effectivePower(b) ? [a, b] : [b, a];
      if (!resolveTension(state, ev.id, "separate", { restId: weak.id }).ok) resolveTension(state, ev.id, "separate", { restId: strong.id });
    }
  }
}

/** 自動化中樞的投資與維修：機器人像玩家一樣，公庫寬裕（花完仍留 20 天維持費）才買；idle 不修、casual 每件修理算 1 次關注、full 全修 */
function automationDay(state) {
  if (!AUTOLV[0] && !AUTOLV[1]) return;
  ["mediate", "recruit"].forEach((id, i) => {
    for (let guard = 0; guard < 3 && automationOf(state).levels[id] < AUTOLV[i]; guard++) {
      const c = checkAutomationBuy(state, id);
      if (!c.ok || !canSpare(state, c.cost, 20)) break;
      buyAutomation(state, id);
    }
  });
  if ((automationOf(state).levels.recruit ?? 0) > 0) setRecruitTarget(state, ROSTER_MAX);
  if (args.repair === 0 || BOT === "idle") return;
  let budget = BOT === "casual" ? Math.max(0, ATTENTION - handledToday) : Infinity;
  for (const id of ["mediate", "recruit"]) {
    if (budget <= 0) break;
    if (automationOf(state).broken[id] && canSpare(state, repairCost(state, id), 10) && repairModule(state, id).ok) {
      budget -= 1;
      handled += 1;
    }
  }
}

function botDay(state) {
  let lgP = state.points; // 流水帳細分（--ledger=1）：每個步驟的公庫差額
  const lg = (tag) => {
    if (args.ledger && state.points !== lgP) console.log(`    [BOT D${currentDay(state)}] ${tag} ${Math.round(state.points - lgP)}`);
    lgP = state.points;
  };
  // 0. 名冊歸零：真人玩家會借債抽最便宜的卡翻身（A-3：空投取消後，沒有這步機器人會永遠卡在負債邊緣）
  if (alive(state).length === 0) {
    for (const pool of CONFIG.gacha.pools) {
      if (checkGacha(state, pool.id).ok && pullGacha(state, pool.id)) break;
    }
  }
  lg("0 歸零抽卡");
  // 1. 補人
  for (let guard = 0; alive(state).length < TEAM_TARGET && guard < 10; guard++) {
    const c = bestPool(state);
    if (!c || !pullGacha(state, c.pool.id)) break;
  }
  lg("1 補人抽卡");
  // 2. 裝備（只幫在家的核心 4 人買）
  const home = core4(state).filter((s) => s.location === "space");
  const gear = SHOP_ITEMS.filter((i) => i.kind === "gear" && i.category === "standard").sort((a, b) => itemStat(b, "power") - itemStat(a, "power"));
  for (const s of home) {
    for (const slot of GEAR_SLOTS) {
      const best = gear.find((i) => i.slot === slot && checkBuy(state, i, s).ok && canSpare(state, i.price));
      if (best && gearPower(best.id) > gearPower(s.gear?.[slot])) {
        if (args.ledger) console.log(`      [GEAR D${currentDay(state)}] ${s.name} ${slot}: ${s.gear?.[slot] ?? "空"} → ${best.id}(${best.price}) 戰力 ${gearPower(s.gear?.[slot])}→${gearPower(best.id)} 階 ${s.rank} 世代 ${s.generation ?? 0}`);
        buyItem(state, best.id, s.id);
      }
    }
  }
  lg("2 裝備");
  // 2.5 黑市賞賜：公庫替核心 4 人買黑市的特產武防／血統（比身上的強才買；賞賜會綁定）
  const slotValue = (item) => (item ? itemStat(item, "power") : -1);
  for (const s of home) {
    marketOf(state).slots.forEach((slot, index) => {
      const item = getShopItem(slot.itemId);
      if (!item || slot.sold || item.kind !== "gear" || item.category !== "specialty") return; // 公庫只賞賜世界特產（黑貨裝備有副作用，不送）
      if (slotValue(item) <= slotValue(getShopItem(s.gear?.[item.slot]))) return;
      if (checkMarketBuy(state, index, s.id).ok && canSpare(state, slotPrice(state, slot).price)) buyMarketSlot(state, index, s.id);
    });
  }
  lg("2.5 黑市賞賜");
  // 3. 養成：每次挑「最便宜、買得起」的一步（強化或突破基因鎖），直到沒有為止
  for (let guard = 0; guard < 200; guard++) {
    let pick = null;
    for (const s of core4(state).filter((x) => x.location === "space")) {
      for (const [kind, check] of [["enhance", checkEnhance(state, s.id)], ["breakGene", checkBreakGene(state, s.id)]]) {
        if (check.ok && canSpare(state, check.cost, GROW_RESERVE_DAYS) && (!pick || check.cost < pick.cost)) pick = { kind, id: s.id, cost: check.cost };
      }
    }
    if (!pick) break;
    (pick.kind === "enhance" ? enhance : breakGene)(state, pick.id);
  }
  lg("3 養成");
  // 3.5 人口超標：回收最弱的非核心冗員（階級低、戰力低的先走）
  for (let guard = 0; guard < 10 && alive(state).length > Math.max(popLimit(state), ROSTER_MAX); guard++) { // A-3 階段 2：--roster 大於人口軟上限時不回收（掃名冊用）
    const core = new Set(core4(state).map((s) => s.id));
    const spare = alive(state).filter((s) => !core.has(s.id) && s.location === "space");
    spare.sort((a, b) => RANK_VAL[a.rank] - RANK_VAL[b.rank] || effectivePower(a) - effectivePower(b));
    if (!spare[0] || !recycle(state, spare[0].id)) break;
  }
  lg("3.5 回收");
  // 4. 剩錢：名冊還沒滿時，用「買得起的最高階卡池」多抽（不再抽了就回收，避免無謂的抽卡損耗）
  for (let guard = 0; alive(state).length < ROSTER_MAX && guard < 10; guard++) {
    const c = bestPool(state, SURPLUS_RESERVE_DAYS);
    if (!c || !pullGacha(state, c.pool.id)) break;
  }
  lg("4 剩錢抽卡");
}

function playOne(seed) {
  handled = 0;
  recruitClosed = false;
  const state = createNewGame(seed);
  setTaxRate(state, TAX);
  state.settings.autoDispatch = true;
  state.autoStrategy = SIM_STRATEGY;
  state.autoUpgradeFacilities = SIM_FACILITIES;
  state.autoErosion = SIM_EROSION;
  const botTick = CONFIG.auto.dispatchAtTick - 1; // 自動派遣前一個時段做決策
  let bankruptDay = null;
  let lowestPoints = state.points;
  let income = 0;
  let walletSpent = 0; // 輪迴者自己逛街、強化花掉的私房錢（step 內 totalSpent 的增量；機器人自己的公庫支出不算）
  let botSpent = 0; // 機器人（玩家）的公庫支出
  let seenReport = null;
  const byChapter = {}; // { 章: { runs, wins, deaths } }
  const rivalRuns = { runs: 0, wins: 0, deaths: 0 }; // 洲際碰撞（4-F）
  let traitEvents = 0; // 個性事件次數（個性系統 v1a，只記錄）
  const eroRuns = { runs: 0, wins: 0 }; // 位面侵蝕出征
  const mand = { runs: 0, wins: 0, deaths: 0 }; // 強制任務
  const styleDays = {}; // 每個流派在位的天數（4-E-6）
  let lastDay = 0;
  let lowDay = null; // 存活（名冊不含催熟艙）第一次降到 <= 2 人的遊戲日（崩壞定義 A′ 的一半）
  let ledgerBot = 0; // 流水帳（--ledger=1 + --trace）：當天機器人動作造成的公庫變化
  let ledgerStep = 0; // 流水帳：當天每日結算（step）造成的公庫變化（含收入、維持費、自動建設等）
  const pointsAt = {}; // 公庫走勢：Day 100／200／300／450／900 第一次到達時的公庫（--json 的 perSeed.pointsAt；沒撐到的局沒有）
  const ctrAt = {}; // 成就計數器走勢（只進文字報表，不進 --json）：各檢查點第一次到達時的計數器值
  while (currentDay(state) <= DAYS && !state.gameOver) {
    for (const d of [100, 200, 300, 450, 900]) if (currentDay(state) >= d && pointsAt[d] === undefined) pointsAt[d] = state.points;
    for (const d of [100, 450, 900, 1500, 2000, 3000]) {
      if (currentDay(state) >= d && ctrAt[d] === undefined) {
        ctrAt[d] = Object.fromEntries(["clears", "events", "death", "defect", "birth", "stele", "rampage", "elope", "bossChapters"].map((k) => [k, counterValue(state, k)]));
        ctrAt[d].ach = unlockedCount(state);
      }
    }
    if (state.tick % CONFIG.ticksPerDay === botTick) {
      const before = state.totalSpent;
      const ptsBefore = state.points; // 流水帳：機器人動作前的公庫
      if (BOT === "full") botDay(state);
      else if (args.recruit !== 0) recruitDay(state);
      const handledBefore = handled;
      if (ATTENTION > 0) handleTension(state, ATTENTION);
      handledToday = handled - handledBefore;
      automationDay(state);
      botSpent += state.totalSpent - before;
      ledgerBot += state.points - ptsBefore;
    }
    const spentBefore = state.totalSpent;
    const ptsStep = state.points; // 流水帳：每日結算（step）前的公庫
    step(state);
    ledgerStep += state.points - ptsStep;
    walletSpent += state.totalSpent - spentBefore; // 輪迴者自主逛街發生在跨日結算（沒有別的花費會在 step 裡發生）
    lowestPoints = Math.min(lowestPoints, state.points);
    if (lowDay === null && alive(state).length <= 2) lowDay = currentDay(state);
    if (currentDay(state) !== lastDay) {
      if (seed === TRACE && args.ledger) console.log(`  [LEDGER D${lastDay}] 公庫期末 ${Math.round(state.points)}・機器人動作 ${Math.round(ledgerBot)}・每日結算 ${Math.round(ledgerStep)}`);
      ledgerBot = 0;
      ledgerStep = 0;
      lastDay = currentDay(state);
      const st = styleOf(state);
      if (st) styleDays[st] = (styleDays[st] ?? 0) + 1;
    }
    if (seed === TRACE && args.events) {
      for (const ev of state.events) if (["runStart", "runEnd", "death", "gacha"].includes(ev.type)) console.log(`  [D${currentDay(state)}] ${ev.text.split("\n")[0].slice(0, 110)}`);
    }
    if (state.lastRun && state.lastRun !== seenReport) {
      // 同一個 step 可能結算好幾場，lastRun 只留最後一場；所以改看 runReports 佇列（上限 runReportMax，這裡每步清空）
    }
    for (const r of state.runReports.splice(0)) {
      if (r.rival) {
        rivalRuns.runs += 1;
        if (r.success) rivalRuns.wins += 1;
        rivalRuns.deaths += r.deaths.length;
        income += r.reward;
        continue;
      }
      if (r.erosion > 0) {
        eroRuns.runs += 1;
        if (r.success) eroRuns.wins += 1;
      }
      if (r.mandatory) {
        mand.runs += 1;
        if (r.success) mand.wins += 1;
        mand.deaths += r.deaths.length;
        income += r.reward;
        continue; // 強制任務不算在各章統計裡
      }
      const ch = DUNGEONS.find((d) => d.id === r.dungeonId)?.chapter ?? 0;
      const c = (byChapter[ch] ??= { runs: 0, wins: 0, deaths: 0 });
      c.runs += 1;
      if (r.success) c.wins += 1;
      c.deaths += r.deaths.length;
      income += r.reward;
    }
    seenReport = state.lastRun;
    for (const ev of state.events) if (ev.type === "trait") traitEvents += 1;
    state.events.length = 0; // 模擬不看畫面事件，順手清掉避免越積越多
    if (seed === TRACE && state.tick % (CONFIG.ticksPerDay * 10) === 0) {
      const who = alive(state).map((s) => `${s.rank}${s.geneLock}g${s.enhanceCount}e${s.insightCount}i/${effectivePower(s)}${s.location === "dungeon" ? "⚔" : s.injury ? "🩹" : ""}`).join(" ");
      console.log(`Day ${String(currentDay(state)).padStart(3)} Lv.${state.spaceLevel} 積分 ${String(state.points).padStart(7)} 結晶 ${state.karmaCrystals} 守門 ${JSON.stringify(state.chapterClears)} 死亡 ${state.graveyard.length} | ${who}`);
    }
  }
  if (state.gameOver) bankruptDay = currentDay(state);
  const stats = Object.values(state.dungeonStats);
  const people = alive(state);
  return {
    clearDay: state.chapterClearDay,
    pointsAt,
    bankruptDay,
    ending: state.ending?.result ?? null, // 團滅結局（A-3）：{ type, day, total, title, ... }
    finaleDay: state.ending?.finale?.day ?? null, // 主線最終戰（A2 第 3 步）打贏的日子
    finalDay: currentDay(state),
    lowDay,
    // 崩壞天數 A′（露葵拍板）：存活 <= 2 人的第一天，或遊戲結局（破產／死光）那天，取較早者；都沒發生為 null
    collapseDay: [lowDay, state.ending?.result?.day ?? null].filter((d) => d !== null).reduce((m, d) => (m === null || d < m ? d : m), null),
    reliefUsed: state.ending?.reliefUsed ?? false,
    emptyRoster: !state.ending && alive(state).length === 0, // 名冊歸零、但積分還抽得起卡所以沒有結局（機器人不抽卡 = 實質崩壞）
    deaths: state.graveyard.filter((g) => !g.cause.includes("回收爐")).length,
    deathDays: state.graveyard.filter((g) => !g.cause.includes("回收爐")).map((g) => g.day), // 每位死者的死亡日（Lv.1 對照用）
    purged: state.graveyard.filter((g) => g.cause.includes("抹殺")).length, // 被主神抹殺（強制任務逾期等）
    mand,
    rivalRuns,
    traitEvents,
    tension: state.tension?.stats ?? {}, // 人際張力統計（A-3 階段 2）
    tensionHandled: handled,
    automation: state.automation?.stats ?? {}, // 自動化中樞統計（A-3 階段 3）
    autoLevels: { ...(state.automation?.levels ?? {}) },
    maxGrudge: Math.max(0, ...state.samsarites.map((x) => x.grudge ?? 0)),
    eroRuns,
    facilities: { ...state.facilities },
    erosionLeft: state.erosionCrystals ?? 0,
    maxErosion: state.maxErosion ?? 0,
    rivalStats: state.rivals?.stats ?? {},
    stele: state.memorialStele.length,
    pressure: state.pressure,
    alive: state.samsarites.length,
    points: state.points,
    lowestPoints,
    level: state.spaceLevel,
    attempts: stats.reduce((n, d) => n + d.attempts, 0),
    clears: stats.reduce((n, d) => n + d.clears, 0),
    totalSpent: state.totalSpent,
    crystals: state.karmaCrystals,
    income,
    walletSpent,
    botSpent,
    relics: state.relicCodex.length,
    achIds: Object.keys(state.achievements?.sets ?? {}), // 成就解鎖（B 步；只進文字報表，不進 --json，維持與改動前逐位元組相同）
    achFx: achievementEffects(state),
    achDays: { ...(state.achievements?.sets ?? {}) }, // 成就 id → 解鎖天數
    ctrAt,
    counters: state.squad.counters ?? {}, // 政變／叛逃／討伐／子嗣／遺物／人際事件（4-E-6）
    styleDays,
    fund: state.squad.communalFund ?? 0,
    captainChanges: state.squad.captainSeq ?? 0,
    heirloomsLeft: state.armoryHeirlooms.length,
    rogueLeft: state.rogueBosses.length,
    gen2: state.samsarites.filter((s) => (s.generation ?? 1) > 1).length,
    maxGen: Math.max(1, ...state.samsarites.map((s) => s.generation ?? 1)),
    chronicles: state.chronicles.length,
    wallets: state.samsarites.reduce((n, s) => n + (s.wallet ?? 0), 0),
    byChapter,
    topPower: Math.max(0, ...people.map(effectivePower)),
    maxGene: Math.max(0, ...people.map((s) => s.geneLock ?? 0)),
    ranks: people.reduce((m, s) => ((m[s.rank] = (m[s.rank] ?? 0) + 1), m), {}),
  };
}

const pctl = (arr, p) => {
  if (!arr.length) return "-";
  const sorted = [...arr].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
};
// 崩壞天數摘要：沒崩壞的局當作 Infinity（= 超過模擬天數），只用來排序算百分位，不進平均；百分位落在未崩壞區間時回傳 null
const collapseSummary = (rs) => {
  const sorted = rs.map((r) => r.collapseDay ?? Infinity).sort((a, b) => a - b);
  const at = (p) => { const v = sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]; return Number.isFinite(v) ? v : null; };
  const within = (d) => sorted.filter((v) => v <= d).length;
  return { n: sorted.length, median: at(0.5), p25: at(0.25), p75: at(0.75), le60: within(60), le100: within(100), le150: within(150), uncollapsed: sorted.filter((v) => !Number.isFinite(v)).length };
};
const avg = (arr) => (arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1) : "-");

const t0 = Date.now();
const results = [];
const SEED_FROM = args.seedFrom || 1; // 平行跑時用：從第幾組種子開始（--seedFrom=4 --seeds=3 → 種子 4,5,6）
for (let seed = SEED_FROM; seed < SEED_FROM + SEEDS; seed++) results.push(playOne(seed));

const TARGET = { 1: 30, 2: 80, 3: 165, 4: 300, 5: 450 }; // 露葵 2026-11-14 定的錨點（誤差 ±20% 內算達標）
if (args.perseed) {
  // 除錯：每組種子的各章首通天數、最終狀態
  results.forEach((r, i) => console.log(`seed ${i + 1}: 首通 ${JSON.stringify(r.clearDay)} Lv.${r.level} 存活 ${r.alive} 最強 ${r.topPower} 基因 ${r.maxGene} 積分 ${r.points} 死亡 ${r.deaths}`));
}
if (args.json) {
  // 機器可讀輸出（給自動校正腳本用）：各章尾王首通比例與中位數、整體統計
  const chapters = [1, 2, 3, 4, 5].map((ch) => {
    const days = results.map((r) => r.clearDay[ch]).filter(Boolean);
    return { ch, frac: days.length / SEEDS, median: days.length ? pctl(days, 0.5) : null, p25: days.length ? pctl(days, 0.25) : null, p75: days.length ? pctl(days, 0.75) : null };
  });
  console.log(JSON.stringify({ perSeed: results.map((r) => ({ end: r.ending?.type ?? null, endDay: r.ending?.day ?? null, alive: r.alive, deaths: r.deaths, level: r.level, ch1: r.clearDay[1] ?? null, clearDay: r.clearDay, pointsAt: r.pointsAt, deathsByDay: r.deathDays, lowDay: r.lowDay, collapseDay: r.collapseDay })), collapse: collapseSummary(results), attrition: avg(results.map((r) => (r.tension?.outcomes?.defect ?? 0) + (r.tension?.outcomes?.kill ?? 0) + (r.tension?.outcomes?.coup ?? 0))), overdue: avg(results.map((r) => r.tension?.expired ?? 0)), bankruptDays: results.map((r) => r.bankruptDay), clearDays: [1, 2, 3, 4, 5].map((ch) => results.map((r) => r.clearDay[ch]).filter(Boolean)), seeds: SEEDS, collapsed: results.filter((r) => r.ending || r.emptyRoster).length, wiped: results.filter((r) => r.ending || r.alive <= 2).length, ended: results.filter((r) => r.ending).length, endTypes: { roster: results.filter((r) => r.ending?.type === 'roster').length, debt: results.filter((r) => r.ending?.type === 'debt').length, empty: results.filter((r) => r.emptyRoster).length }, finalAlive: avg(results.map((r) => r.alive)), deaths: avg(results.map((r) => r.deaths)), clears: avg(results.map((r) => r.clears)), level: avg(results.map((r) => r.level)), points: avg(results.map((r) => r.points)), tensionSum: results.reduce((m, r) => { for (const [k, v] of Object.entries(r.tension ?? {})) if (typeof v === 'number') m[k] = (m[k] ?? 0) + v; for (const [k, v] of Object.entries(r.tension?.outcomes ?? {})) m['o_' + k] = (m['o_' + k] ?? 0) + v; return m; }, {}), handled: avg(results.map((r) => r.tensionHandled)), automation: ["handled", "ok", "fail", "recruits", "faults", "repairs", "offDays", "maintPaid"].reduce((m, k) => ((m[k] = avg(results.map((r) => r.automation?.[k] ?? 0))), m), {}), chapters, purged: avg(results.map((r) => r.purged)), mandRuns: avg(results.map((r) => r.mand.runs)), mandWinRate: results.reduce((n, r) => n + r.mand.wins, 0) / Math.max(1, results.reduce((n, r) => n + r.mand.runs, 0)), alive: avg(results.map((r) => r.alive)), deaths: avg(results.map((r) => r.deaths)), income: avg(results.map((r) => r.income / DAYS)), points: avg(results.map((r) => r.points)), walletSpent: avg(results.map((r) => r.walletSpent)), relics: avg(results.map((r) => r.relics)), bankrupt: results.filter((r) => r.bankruptDay).length / SEEDS, bot: BOT, emptyRoster: results.filter((r) => r.emptyRoster).length, endings: { roster: results.filter((r) => r.ending?.type === "roster").length, debt: results.filter((r) => r.ending?.type === "debt").length, medianDay: pctl(results.filter((r) => r.ending).map((r) => r.ending.day), 0.5), avgScore: avg(results.map((r) => r.ending?.total ?? 0)) } }));
  process.exit(0);
}
console.log(`\n主神空間平衡模擬：${SEEDS} 組種子 × 最多 ${DAYS} 天（${((Date.now() - t0) / 1000).toFixed(1)} 秒）・機器人 ${BOT}\n`);
console.log("章節 | 首通尾王比例 | 天數 P25 / 中位數 / P75 | 目標天數 | 中位數偏差");
for (let ch = 1; ch <= 5; ch++) {
  const days = results.map((r) => r.clearDay[ch]).filter(Boolean);
  const med = pctl(days, 0.5);
  const diffPct = typeof med === "number" ? Math.round(((med - TARGET[ch]) / TARGET[ch]) * 100) : null;
  const diff = diffPct === null ? "-" : `${diffPct > 0 ? "+" : ""}${diffPct}%${Math.abs(diffPct) <= 20 ? " ✅" : ""}`;
  console.log(`第 ${ch} 章 | ${String(Math.round((days.length / SEEDS) * 100)).padStart(3)}% | ${pctl(days, 0.25)} / ${med} / ${pctl(days, 0.75)} | Day ${TARGET[ch]} | ${diff}`);
}
const bankrupt = results.filter((r) => r.bankruptDay);
console.log(`\n遊戲結束（團滅）：${bankrupt.length}/${SEEDS} 局${bankrupt.length ? `，中位數第 ${pctl(bankrupt.map((r) => r.bankruptDay), 0.5)} 天` : ""}`);
{
  const ended = results.filter((r) => r.ending);
  const byType = (t) => ended.filter((r) => r.ending.type === t).length;
  console.log(`  結局分類（A-3）：死光 ${byType("roster")}・破產 ${byType("debt")}${ended.length ? `・結局平均評分 ${avg(ended.map((r) => r.ending.total))}` : ""}・新手救濟用掉 ${results.filter((r) => r.reliefUsed).length} 局・名冊歸零但未結局（實質崩壞）${results.filter((r) => r.emptyRoster).length} 局・沒結束的局平均撐到 Day ${avg(results.filter((r) => !r.ending).map((r) => r.finalDay))}`);
}
{
  // A-3 階段 2：崩壞（結局＋實質崩壞）與人際張力統計
  const collapsed = results.filter((r) => r.ending || r.emptyRoster).length;
  const wiped = results.filter((r) => r.ending || r.alive <= 2).length; // 實質團滅：結局，或期末存活 <= 2 人（隊伍已經湊不出一支能打的隊）
  const T = (k) => avg(results.map((r) => r.tension?.[k] ?? 0));
  const O = (k) => avg(results.map((r) => r.tension?.outcomes?.[k] ?? 0));
  // 主指標（露葵 2026-11 拍板）：張力造成的人員流失（叛逃＋互殺＋政變）與逾期事件數；總團滅率只當次要指標（idle／casual 約一半是 Lv.1 經濟性團滅，會蓋住張力效果）
  const attr = (r) => (r.tension?.outcomes?.defect ?? 0) + (r.tension?.outcomes?.kill ?? 0) + (r.tension?.outcomes?.coup ?? 0);
  console.log(`★主指標：張力人員流失 ${avg(results.map(attr))} 人／局（叛逃＋互殺＋政變）・逾期事件 ${T("expired")} 件／局・合計 ${avg(results.map((r) => attr(r) + (r.tension?.expired ?? 0)))}・機器人 ${BOT}${BOT === "casual" ? ` k=${ATTENTION}` : ""}・名冊上限 ${ROSTER_MAX}`);
  console.log(`(次要) 崩壞（結局＋實質崩壞）：${collapsed}/${SEEDS} 局（${Math.round((collapsed / SEEDS) * 100)}%）・實質團滅（含期末存活 ≤2 人）${wiped}/${SEEDS}・機器人 ${BOT}${BOT === "casual" ? ` k=${ATTENTION}` : ""}・名冊上限 ${ROSTER_MAX}・張力 ${CONFIG.tension.enabled ? "開" : "關"}`);
  {
    const c = collapseSummary(results);
    const d = (v) => (v === null ? `>${DAYS}` : `Day ${v}`);
    console.log(`★崩壞天數（A′＝存活 ≤2 人或結局，先到者）：中位數 ${d(c.median)}・P25 ${d(c.p25)}／P75 ${d(c.p75)}・≤60 天 ${c.le60}／≤100 天 ${c.le100}／≤150 天 ${c.le150}（共 ${c.n} 局）・未崩壞 ${c.uncollapsed} 局（算作 >${DAYS} 天，不進平均）`);
  }
  console.log(`  人際張力（每局平均）：產生 ${T("created")}・逾期 ${T("expired")}・爆發 ${T("booms")}・機器人處理 ${avg(results.map((r) => r.tensionHandled))}（調停成功 ${T("mediateOk")}／失敗 ${T("mediateFail")}・補償 ${T("compensate")}・拆開 ${T("separate")}）・隊長自動調停 ${T("auto")}`);
  if (AUTOLV[0] || AUTOLV[1]) {
    const Au = (k) => avg(results.map((r) => r.automation?.[k] ?? 0));
    console.log(`  自動化中樞（A-3 階段 3，目標 Lv.${AUTOLV.join("／Lv.")}，${args.repair === 0 || BOT === "idle" ? "不維修" : "會維修"}，每局平均）：期末等級 調解 ${avg(results.map((r) => r.autoLevels.mediate))}／補人 ${avg(results.map((r) => r.autoLevels.recruit))}・自動調停 ${Au("handled")} 件（成功 ${Au("ok")}／失敗 ${Au("fail")}）・自動補人 ${Au("recruits")} 人・故障 ${Au("faults")} 次／維修 ${Au("repairs")} 次（維修費 ${Au("repairSpent")}）・停擺（付不起維護費）${Au("offDays")} 天・維護費總額 ${Au("maintPaid")}`);
  }
  console.log(`  怨氣後果（每局平均）：叛逃 ${O("defect")}・互殺 ${O("kill")}・政變 ${O("coup")}・抗命 ${O("defy")}　期末最高怨氣均值 ${avg(results.map((r) => r.maxGrudge))}`);
}
console.log(`曾經負債的局：${results.filter((r) => r.lowestPoints < 0).length}/${SEEDS}`);
console.log(`平均死亡人數：${avg(results.map((r) => r.deaths))}　平均存活：${avg(results.map((r) => r.alive))}　平均最終積分：${avg(results.map((r) => r.points))}`);
console.log(`平均出征場數：${avg(results.map((r) => r.attempts))}　平均通關場數：${avg(results.map((r) => r.clears))}　平均累積花費：${avg(results.map((r) => r.totalSpent))}`);
console.log(`最終空間等級分布：${[1, 2, 3, 4, 5, 6, 7].map((lv) => `Lv.${lv}×${results.filter((r) => r.level === lv).length}`).join("　")}`);
if (results.some((r) => r.level >= CONFIG.ending.finale.spaceLevel)) {
  const days = results.map((r) => r.finaleDay).filter(Boolean);
  console.log(`主線最終戰（尾王侵蝕 ${CONFIG.ending.finale.star}★）：打贏 ${days.length}/${SEEDS} 局${days.length ? `，中位數第 ${pctl(days, 0.5)} 天` : ""}`);
}
console.log(`最終最高基因鎖分布：${[0, 1, 2, 3, 4, 5, 6].map((g) => `${g}階×${results.filter((r) => r.maxGene === g).length}`).join("　")}`);
console.log(`平均最強戰力：${avg(results.map((r) => r.topPower))}　平均剩餘因果結晶：${avg(results.map((r) => r.crystals))}`);
console.log(`平均總收入（副本獎勵）：${avg(results.map((r) => r.income))}　每天約 ${avg(results.map((r) => r.income / DAYS))}`);
{
  const pr = results.map((r) => r.pressure);
  const hist = pr.flatMap((p) => p.history);
  for (let lv = 2; lv <= CONFIG.space.maxLevel; lv++) {
    const h = hist.filter((x) => x.level === lv);
    if (!h.length) continue;
    const med = (k) => pctl(h.map((x) => x.got[k]), 0.5);
    const p25 = (k) => pctl(h.map((x) => x.got[k]), 0.25);
    console.log(`  考核 Lv.${lv}：${h.length} 期・達標 ${Math.round((h.filter((x) => x.pass).length / h.length) * 100)}%・通關 P25/中位 ${p25("clears")}/${med("clears")}・入帳 ${p25("earned")}/${med("earned")}・戰死 中位 ${med("deaths")}`);
  }
  console.log(`壓力系統（A-2，每局平均）：抽成累計 ${avg(pr.map((p) => p.titheTotal))}・罰金累計 ${avg(pr.map((p) => p.fineTotal))}・考核 ${(hist.length / SEEDS).toFixed(1)} 期、達標率 ${hist.length ? Math.round((hist.filter((h) => h.pass).length / hist.length) * 100) : 0}%、全過率 ${hist.length ? Math.round((hist.filter((h) => h.perfect).length / hist.length) * 100) : 0}%・期末連敗均值 ${avg(pr.map((p) => p.streak))}`);
}
console.log(`雙錢包（稅率 ${TAX}）：公庫期末均值 ${avg(results.map((r) => r.points))}（中位數 ${pctl(results.map((r) => r.points), 0.5)}）・輪迴者總消費 ${avg(results.map((r) => r.walletSpent))}・公庫（機器人）總支出 ${avg(results.map((r) => r.botSpent))}・期末私房錢合計 ${avg(results.map((r) => r.wallets))}`);
{
  const total = allAchievements().length;
  const counts = results.map((r) => r.achIds.length);
  const bucket = (lo, hi) => counts.filter((n) => n >= lo && n <= hi).length;
  console.log(`成就解鎖數分布（共 ${total} 個，獎勵倍率 ×${CONFIG.book.rewardScale}）：平均 ${avg(counts)}・中位數 ${pctl(counts, 0.5)}・0～4 個 ${bucket(0, 4)} 局・5～9 個 ${bucket(5, 9)} 局・10～14 個 ${bucket(10, 14)} 局・15～19 個 ${bucket(15, 19)} 局・20 個以上 ${bucket(20, 99)} 局`);
  const rate = allAchievements().map((a) => [a.name, results.filter((r) => r.achIds.includes(a.id)).length]).sort((x, y) => y[1] - x[1]);
  console.log(`  各成就達成局數：${rate.map(([n, c]) => `${n} ${c}`).join("・")}`);
  const fx = Object.keys(CONFIG.book.rewardCap).map((k) => `${k} ${(results.reduce((n, r) => n + (r.achFx?.[k] ?? 0), 0) / results.length).toFixed(4)}`);
  console.log(`  期末成就獎勵平均：${fx.join("・")}`);
  // 成就節奏（露葵 2026-12 拍板方向：前期容易、後期變慢、撐不到 Day 3000 就往後加）：各檢查點的計數器中位數與解鎖數
  const cps = [100, 450, 900, 1500, 2000, 3000].filter((d) => results.some((r) => r.ctrAt?.[d]));
  for (const d of cps) {
    const rs = results.filter((r) => r.ctrAt?.[d]);
    const med = (k) => pctl(rs.map((r) => r.ctrAt[d][k]), 0.5);
    console.log(`  成就節奏 Day ${d}（${rs.length} 局撐到）：解鎖中位 ${med("ach")}・通關 ${med("clears")}・事件 ${med("events")}・戰死 ${med("death")}・叛逃 ${med("defect")}・生子 ${med("birth")}・入碑 ${med("stele")}・暴走 ${med("rampage")}・私奔 ${med("elope")}・尾王章 ${med("bossChapters")}`);
  }
  const days = allAchievements().map((a) => {
    const ds = results.map((r) => r.achDays?.[a.id]).filter((x) => x !== undefined);
    return [a.name, ds.length, ds.length ? pctl(ds, 0.5) : null];
  }).filter((x) => x[1] > 0).sort((x, y) => x[2] - y[2]);
  console.log(`  各成就解鎖天數中位（局數）：${days.map(([n, c, m]) => `${n} Day${m}(${c})`).join("・")}`);
}
console.log(`奇物收集：平均 ${avg(results.map((r) => r.relics))} / 60（中位數 ${pctl(results.map((r) => r.relics), 0.5)}）`);
const mandRuns = results.reduce((n, r) => n + r.mand.runs, 0);
console.log(`強制任務（每局平均）：出征 ${(mandRuns / SEEDS).toFixed(1)} 場 / 通關率 ${mandRuns ? Math.round((results.reduce((n, r) => n + r.mand.wins, 0) / mandRuns) * 100) : 0}% / 戰死 ${avg(results.map((r) => r.mand.deaths))} 人；被主神抹殺 ${avg(results.map((r) => r.purged))} 人；英靈碑 ${avg(results.map((r) => r.stele))} 筆`);
console.log("各章（每局平均）：出征場數 / 通關率 / 死亡人數");
for (let ch = 1; ch <= 5; ch++) {
  const rows = results.map((r) => r.byChapter[ch] ?? { runs: 0, wins: 0, deaths: 0 });
  const runs = rows.reduce((n, r) => n + r.runs, 0);
  const wins = rows.reduce((n, r) => n + r.wins, 0);
  console.log(`  第 ${ch} 章：${(runs / SEEDS).toFixed(1)} 場 / ${runs ? Math.round((wins / runs) * 100) : 0}% / ${(rows.reduce((n, r) => n + r.deaths, 0) / SEEDS).toFixed(1)} 人`);
}
{
  const sum = (key) => results.reduce((n, r) => n + (r.counters[key] ?? 0), 0) / SEEDS;
  const totalDays = results.reduce((n, r) => n + Object.values(r.styleDays).reduce((a, b) => a + b, 0), 0) || 1;
  const dist = ["communal", "bond", "farming", "elite", "mercenary"].map((k) => `${k} ${Math.round((results.reduce((n, r) => n + (r.styleDays[k] ?? 0), 0) / totalDays) * 100)}%`).join("　");
  console.log(`\n小隊（4-E${FORCE_STYLE ? `，強制流派 ${FORCE_STYLE}` : "，自然演化"}，每局平均）：隊長異動 ${avg(results.map((r) => r.captainChanges))} 次・政變 ${sum("coup").toFixed(1)}（野心競爭：標記 ${sum("rivalMark").toFixed(2)} 次、促成奪權 ${sum("rivalSeize").toFixed(2)}）・空降不服 ${sum("snub").toFixed(1)}・叛逃 ${sum("defect").toFixed(2)}（${results.filter((r) => (r.counters.defect ?? 0) > 0).length}/${SEEDS} 局發生）・討伐叛徒 ${sum("slain").toFixed(2)}・子嗣 ${sum("birth").toFixed(1)}（其中催生黑貨 ${sum("birthItem").toFixed(1)}）（期末二代以上 ${avg(results.map((r) => r.gen2))} 人、最高第 ${avg(results.map((r) => r.maxGen))} 代）・遺物 ${sum("heirloom").toFixed(1)}（期末庫存 ${avg(results.map((r) => r.heirloomsLeft))}）・人際事件 ${sum("drama").toFixed(1)}・互助金期末 ${avg(results.map((r) => r.fund))}`);
  console.log(`流派分佈（占有隊長的天數）：${dist}`);
}
{
  const sumR = (key) => results.reduce((n, r) => n + (r.rivalStats[key] ?? 0), 0) / SEEDS;
  const fl = (id) => avg(results.map((r) => r.facilities[id]));
  console.log(`\n基建（4-F-3，${SIM_FACILITIES ? "自動建設開" : "關"}）期末平均等級：重力 ${fl("gravity")}／10・溫養艙 ${fl("pods")}／10・共鳴碑 ${fl("stele")}／10・育嬰堂 ${fl("nursery")}／5・觀測樞 ${fl("radar")}／5`);
  console.log(`位面侵蝕（${SIM_EROSION ? "自動挑戰開" : "關"}，每局平均）：出征 ${avg(results.map((r) => r.eroRuns.runs))} 場 / 通關 ${avg(results.map((r) => r.eroRuns.wins))} 場・最高星級均值 ${avg(results.map((r) => r.maxErosion))}★・期末剩餘侵蝕結晶 ${avg(results.map((r) => r.erosionLeft))}`);
  console.log(`個性事件（每局平均）：${avg(results.map((r) => r.traitEvents))} 次`);
  const rr = results.reduce((n, r) => n + r.rivalRuns.runs, 0);
  console.log(`洲際碰撞（每局平均）：出征 ${(rr / SEEDS).toFixed(1)} 場 / 勝率 ${rr ? Math.round((results.reduce((n, r) => n + r.rivalRuns.wins, 0) / rr) * 100) : 0}% / 戰死 ${avg(results.map((r) => r.rivalRuns.deaths))} 人・私奔 ${sumR("elopes").toFixed(2)}・反拐 ${sumR("counters").toFixed(2)}・混血子嗣 ${sumR("hybrids").toFixed(2)}・肉豬策反 ${sumR("revolts").toFixed(2)}`);
}
console.log(`平均名冊階級：${["C", "B", "A", "S"].map((k) => `${k}×${avg(results.map((r) => r.ranks[k] ?? 0))}`).join("　")}\n`);
