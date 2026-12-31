// 畫面層：只負責「把 state 畫出來」跟「把玩家的點擊轉成引擎呼叫」。
// 所有遊戲規則都在 src/engine/，這裡不做任何數值計算以外的決定。

import { CONFIG, CLOUD, RANKS, INJURIES, PAUSE_EVENTS, AUTO_MODES } from "../data/config.js";
import * as cloud from "./cloud.js";
import { coverHtml } from "./cover.js";
import { leaderboardHtml } from "./leaderboard.js";
import { esc } from "./html.js";
import { LOG_CATEGORIES, LOG_BADGE, categoryOf } from "../data/logCategories.js";
import { decideHtml } from "./decide.js";
import { runsHtml } from "./runpage.js";
import { peopleGroups, peopleHtml, summaryHtml } from "./peoplepage.js";
import { initMobile, deckCardHtml, MOBILE_QUERY } from "./mobile.js";
import { buildFeed, personState, sortPeople, runHighlights, plainLine, bannerLine, dungeonTitle, BIG_TYPES, ROUTINE_TYPES } from "./feed.js";
import { createCodex } from "./codex.js";
import { buildScorePayload } from "../engine/scoreboard.js";
import { planSync } from "../engine/cloudSync.js";
import { claimTab } from "./tabGuard.js";
import { DUNGEONS, getDungeon } from "../data/dungeons.js";
import {
  createNewGame,
  currentDay,
  getSamsarite,
  upkeepOf,
  upkeepPartsOf,
  debtLimitOf,
  canAfford,
  pullGacha,
  gachaInfo,
  gachaPoolOf,
  recycle,
  recycleBlock,
  recycleMany,
  serialize,
  deserialize,
} from "../engine/core.js";
import { roomPassRate, clearChance, chanceDisplay, deathRisk, chanceAtLeast, partyPower, startRun, hasIntel, rewardTierMult, intelBonus, isUnlocked, bossGateInfo, roomCount, roomsToClear, dungeonOfRun, runRoomTotal } from "../engine/dungeon.js";
import { boardTargets, boardOf } from "../engine/board.js";
import { marketInfo, manualRefresh, lockSlot, buyMarketSlot, checkMarketBuy, intelFull } from "../engine/market.js";
import { relicInfo } from "../engine/relics.js";
import { collectionPanelHtml } from "./collectionPanel.js"; // 收集冊與成就面板（4-C）
import { setTaxRate, taxRateOf } from "../engine/wallet.js";
import { steleBonusOf } from "../engine/memorial.js";
import { levyWallets, levyPreview, checkLevy } from "../engine/levy.js";
import { pendingTension, tensionOptions, resolveTension, tensionParties, climateIndex } from "../engine/tension.js"; // A-3 階段 2：人際張力與怨氣
import { getTensionKind, CLIMATE_LEVELS } from "../data/tensionEvents.js";
import { kpiStatus, exemptOf, titheMultOf, pressureActive } from "../engine/pressure.js";
import { MANDATORY_ID, pendingMandatory, buildMandatoryDungeon } from "../engine/mandatory.js";
import { RIVAL_ID, pendingRival, buildRivalDungeon, rivalInfo } from "../engine/rivals.js";
import { erosionUnlocked, applyErosion, erosionBlock, erosionRMult, erosionRewardMult, spaceGate } from "../engine/erosion.js";
import { pendingFinale } from "../engine/ending.js";
import { facilityInfo, upgradeFacility, facilityTotal } from "../engine/facilities.js";
import { automationInfo, buyAutomation, repairModule, setRecruitTarget, automationOf, recruitCap } from "../engine/automation.js";
import { buildGossip } from "../engine/gossip.js";
import { applyAutoMode, currentAutoMode } from "../engine/autoMode.js";
import { autoFeeOf, autoFeeUnpaid } from "../engine/autoFee.js";
import { bioOf, graveBio } from "../engine/life.js";
import { traitProfile } from "../engine/personality.js";
import { transferGear } from "../engine/gearTransfer.js";
import { stockableItems, stockList, stockCount, stockTargets, buyStock, useStock, useStockMany, checkBuyStock, needKinds } from "../engine/inventory.js";
import { doseMult } from "../engine/shop.js";
import { drawGossipCard, downloadGossipPng, copyText } from "./gossipCard.js";
import { RIVAL_SQUADS } from "../data/rivals.js";
import {
  enhance as enhanceSamsarite,
  breakGene as breakSamsariteGene,
  checkEnhance,
  checkBreakGene,
  enhanceGain,
  enhanceCapOf,
  insightCapOf,
  maxGeneOf,
  geneTierOf,
} from "../engine/growth.js";
import { effectivePower, subStat, defenseChance, speedSaveChance, themeOfDay } from "../engine/tags.js";
import { isTagCollected } from "../engine/collectionBook.js";
import { shopTier, nextTierInfo, tierNeed, checkBuy, buyItem, collectionEffects, shopItemsOfTier, shopPrice } from "../engine/shop.js";
import { SHOP_KIND_LABELS, SHOP_CATEGORY_LABELS, SHOP_SLOT_LABELS, getShopItem } from "../data/shopItems.js";
import { getSpecialReward } from "../data/dungeons.js";
import { COLLECTION_FX, FX_KEYS } from "../data/collectionFx.js";
import { firstRelicOf } from "../data/relics.js";
import { getTag, getEnvTag } from "../data/tags.js";
import { step, areEnemies } from "../engine/dispatch.js";
import { pendingWishes, wishesOf, checkAccept, acceptWish, refuseWish, wishVars } from "../engine/wishes.js";
import { getWish } from "../data/wishes.js";
import { pendingGodEvent, activeMission, checkResolve, acceptGodEvent, resolveGodEvent, godVars } from "../engine/godEvents.js";
import { getGodEvent } from "../data/godEvents.js";
import { renderTemplate } from "../engine/templates.js";
import { pairSummary, moodOf, partyRelationBonus } from "../engine/relations.js";
import { parentNames } from "../engine/children.js";
import { squadUnlocked, captainOf, styleOf, candidateStyle, replacePreview, checkReplace, appointCaptain, replaceCaptain, squadMembers } from "../engine/squad.js";
import { bestowHeirloom, heirloomHeirs, speedUpPod, speedUpCost, rogueDungeon } from "../engine/lineage.js";
import { figureSvg, cloudSvg, lookOf } from "./figure.js";
import { SQUAD_STYLES, TAG_STYLE } from "../data/squadStyles.js";
import { LEVEL_LABELS, STATUS_LABELS } from "../data/relations.js";

const SAVE_KEY = "zhushen-sim-save-v1";
const $ = (id) => document.getElementById(id);

// 浮空島在主神空間上的位置（百分比）、待在上面時的小人，以及點下去開哪個面板
// action：有值的島是「建築」，點了執行同名的 actions；沒有的只是生活區。noMinis：小人不會走過去
const ROOMS = {
  dorm: { label: "宿舍", x: 2, y: 3, w: 29, h: 44, decor: [["bed", 34, 46, "--c:#9bb7d4"], ["bed", 66, 46, "--c:#e8a8a0"], ["plant", 86, 55]] },
  altar: { label: "祭壇", fn: "抽卡", action: "open-gacha", x: 35.5, y: 1, w: 29, h: 36, decor: [["pillar", 27, 38], ["pillar", 41, 33], ["pillar", 59, 33], ["pillar", 73, 38], ["crystal", 50, 46]] },
  canteen: { label: "餐廳", x: 69, y: 3, w: 29, h: 44, decor: [["stove", 52, 38], ["table", 32, 54], ["table", 70, 54]] },
  training: { label: "訓練場", fn: "強化", action: "open-train", x: 2, y: 50, w: 29, h: 46, decor: [["target", 22, 36], ["bag", 80, 36], ["anvil", 54, 42]] },
  portal: { label: "傳送門", fn: "派遣", action: "open-dispatch", x: 35.5, y: 37, w: 29, h: 36, decor: [["pad", 50, 58]], portal: true },
  shop: { label: "商店", fn: "購物", action: "open-shop", x: 69, y: 50, w: 29, h: 46, decor: [["counter-shop", 50, 42], ["potion", 18, 54], ["chest", 82, 54]] },
  memorial: { label: "紀念碑", fn: "英靈", action: "open-stele", x: 36, y: 73, w: 28, h: 27, noMinis: true, decor: [["obelisk", 50, 36]] },
};

let reloading = false; // 剛寫入雲端存檔、等重新整理：不准再存檔，免得畫面上的舊局蓋掉它
let state = loadGame();
if (!state) {
  cloud.clearMeta(); // 本機沒有讀得懂的存檔，舊的同步紀錄不能留，否則新局會默默蓋掉雲端
  state = createNewGame();
}
let timer = null;
let modal = null; // 目前開著的彈出視窗：{ name, ...參數 }
let bannerText = "";
const minis = new Map(); // 輪迴者 id → { el, room }
let dismissed = { gameOver: false }; // 結局視窗關掉後不再自動重開
let resumeAfterReports = null; // #4：副本結算彈窗之前的暫停狀態，關掉最後一場結算時還原
let dispatchHint = ""; // 派遣畫面的無效點擊提示（放假／休眠艙／鎖定／滿員／未解鎖），下一次有效操作或重新開窗時清掉
const dispatchPick = { dungeonId: null, slotId: null, party: new Set(), greedy: false, erosion: 0, firstOpen: false }; // slotId：任務榜的槽（尾王／指定任務／強制任務為 null）
let peekRunId = null; // 玩家點右側卡片、手動想看的那一場副本 id（只給畫面用，不存檔）
let lastFollowRunId = null; // 上一次鎖定對象所在的副本 id，用來偵測他進／出副本

// ───────── 雲端：封面、登入、同步、排行榜 ─────────
let coverOpen = true; // 封面開著時遊戲不跑（boot() 決定要不要顯示封面）
let account = { available: false, loginReady: false, user: null }; // available：這個網站有雲端後端；user：登入的人
let coverBoard = null; // 封面排行榜預覽的資料
const lb = { board: CLOUD.defaultBoard, data: null, loading: false }; // 排行榜面板
const syncer = cloud.createSyncer({ getUser: () => account.user, getScorePayload: () => buildScorePayload(state), onConflict: () => openSyncChoice("cloud-newer") });
syncer.onChange(() => {
  if (modal?.name === "settings") render(); // 設定頁開著時，同步狀態文字即時更新
});

// ───────── 存檔 ─────────

function loadGame() {
  try {
    const json = localStorage.getItem(SAVE_KEY);
    return json ? deserialize(json) : null;
  } catch {
    return null; // 存檔壞掉或瀏覽器不給用 localStorage：直接開新局
  }
}

function saveGame() {
  if (reloading) return;
  try {
    // 自動暫停只是暫時的：存檔時寫回「開窗前」的暫停狀態，免得重新整理後莫名停住
    const real = state.settings.paused;
    if (autoPause) state.settings.paused = autoPause.wasPaused;
    const json = serialize(state);
    state.settings.paused = real;
    localStorage.setItem(SAVE_KEY, json);
    syncer.notifySaved(json); // 登入的玩家：排程背景同步到雲端
  } catch {
    /* 存不了就算了，遊戲照常進行 */
  }
}

/** 遊戲在別的分頁開著：這個分頁停下來、不再存檔，蓋一層畫面讓玩家決定要不要接回來 */
function yieldToOtherTab() {
  reloading = true; // 不准再存檔，免得舊進度蓋掉另一個分頁
  clearTimeout(timer);
  syncer.stop();
  const cover = document.createElement("div");
  cover.id = "other-tab";
  cover.innerHTML = `<div><h3>遊戲已在另一個分頁開啟</h3><p>為了避免兩邊的進度互相覆蓋，這個分頁先停下來。</p><button class="primary">在這個分頁繼續玩</button></div>`;
  cover.querySelector("button").addEventListener("click", () => location.reload()); // 重新讀取最新的存檔
  document.body.append(cover);
}
claimTab(yieldToOtherTab);

// 切分頁、縮小視窗、關掉頁面時：先存檔，有沒傳到雲端的進度馬上傳
function saveBeforeLeaving() {
  if (coverOpen || reloading) return;
  saveGame();
  syncer.flush();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveBeforeLeaving();
});
window.addEventListener("pagehide", saveBeforeLeaving);

// ───────── 主迴圈 ─────────

function schedule() {
  clearTimeout(timer);
  if (reloading || coverOpen || state.settings.paused || state.gameOver || modal || bagShowing()) return;
  const ms = (state.runs.length ? CONFIG.roomMs / CONFIG.roomTicks : CONFIG.tickMs) / state.settings.speed; // 有副本在跑時節奏稍快（房間間隔 ÷ 每房時段數）
  timer = setTimeout(() => {
    step(state);
    afterChange();
  }, ms);
}

/** 引擎動過之後一律呼叫：處理事件（自動暫停、結算視窗）、重畫、排下一步 */
function afterChange() {
  // 鎖定的人死了、被回收（不在名單裡了）：自動解除視角鎖定
  if (state.settings.followId != null && !getSamsarite(state, state.settings.followId)) {
    state.settings.followId = null;
    saveGame();
  }
  const popEvents = [];
  for (const ev of state.events.splice(0)) {
    popEvents.push(ev);
    if (ev.type === "dayEnd") saveGame();
    if (ev.type === "gameOver") {
      modal = { name: "gameOver" };
      dismissed.gameOver = true;
    }
    const masterOff = state.settings.autoPause === false && (ev.type === "rival" || ev.type === "mandatory"); // 洲際碰撞預警與強制任務提醒受「自動暫停」總開關控制（4-F-1）
    if (state.settings.pauseOn[ev.type] && !masterOff) {
      if (ev.type === "runEnd" && resumeAfterReports === null) resumeAfterReports = state.settings.paused;
      state.settings.paused = true;
      bannerText = `⏸ ${bannerLine(ev.text)}`;
      if (ev.type === "rival" && !modal && pendingRival(state)) modal = { name: "rivalAlert" }; // 洲際碰撞預警彈窗：刷出當天與剩餘 1 天（4-F-1）
    }
  }
  // 新局第 1 天首次進入：自動彈出上崗手冊（讀過就記住，不重複打擾）
  if (!state.settings.guideSeen && !modal && !state.gameOver && currentDay(state) <= 1 && state.log.length <= 2) {
    state.settings.guideSeen = true;
    modal = { name: "guide" };
    saveGame();
  }
  // 讀到已經結局的存檔（重新整理後）：補彈一次結局視窗看評分；關掉後不再自動重開
  if (state.gameOver && !modal && !dismissed.gameOver) {
    dismissed.gameOver = true;
    modal = { name: "gameOver" };
  }
  // 主線結局（A2 第 3 步）：排在結算視窗前面，關掉後才接著看結算
  if (state.ending?.finale && !state.ending.finale.seen && !modal && !state.gameOver) modal = { name: "finale" };
  // 副本結算視窗排隊：一次只彈一個，關掉後若還有就接著彈（含重新整理讀檔後還沒看的）。關掉「副本結算」暫停就不彈、清掉佇列
  if (!state.settings.pauseOn.runEnd) state.runReports.length = 0;
  else if (!modal && !state.gameOver && state.runReports.length > 0) {
    if (resumeAfterReports === null) resumeAfterReports = state.settings.paused;
    state.settings.paused = true;
    modal = { name: "runResult" };
  }
  render();
  popEvents.forEach(popOnMinis);
  schedule();
}

// ───────── 畫面 ─────────

function render() {
  renderTopbar();
  renderStage();
  renderDecide();
  renderLog();
  renderRoster();
  renderRunPage();
  renderPeopleList();
  renderBagPage();
  renderModal();
  mobile.refresh(state.runs.length);
  codex.sync(!coverOpen); // 詞條庫懸浮球：封面時藏起來，進遊戲後永遠在最上層
  codex.setFocus(modal?.name === "detail" && modal.id != null && modal.dead == null ? modal.id : null); // 開著小人檔案頁：詞條庫自動把他的詞條置頂，關掉就取消
  watchEmoji(); // 第一次全掃一遍，之後只處理新插入／變動的節點（不再每 tick 走遍 7 個區塊的全部文字）
}

/** DESIGN.md：不用 emoji 當裝飾。畫面文字統一在這裡濾掉（小人頭上的漫畫雲是 SVG 圖形，不受影響；副本路線圖保留原樣） */
const EMOJI_RE = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu;
const EMOJI_TEST = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/u; // 判斷用（不帶 g，避免 lastIndex 跳過節點）
/** 單一文字節點去 emoji（含 data-keep-emoji 保留區判斷）；沒有 emoji 就什麼都不做，所以重複呼叫很便宜 */
function stripTextNode(n) {
  if (!EMOJI_TEST.test(n.nodeValue) || n.parentElement?.closest("[data-keep-emoji]")) return;
  const cleaned = n.nodeValue.replace(EMOJI_RE, "").replace(/^\s+/, (m) => (n.previousSibling ? m : ""));
  n.nodeValue = cleaned; // 只有圖示的按鈕會變空白，所以按鈕一定要自己寫文字
}
function stripEmoji(root) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest("[data-keep-emoji]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  const hits = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (EMOJI_TEST.test(n.nodeValue)) hits.push(n);
  for (const n of hits) stripTextNode(n);
}
/** 原本每個 tick 對 7 個區塊各跑一次 TreeWalker 全掃（連剛建好的全新節點也掃）。改成：第一次全掃，之後用 MutationObserver 只處理「新插入或文字變了」的節點；
 *  觀察者的回呼在同一個工作階段的微任務裡執行，早於瀏覽器繪製，所以畫面上不會閃過 emoji */
const EMOJI_ROOTS = ["topbar", "actions", "roster", "modal", "log", "log-people", "log-bubble", "log-decide", "banner", "run-list", "rp-runs", "rp-results", "bag-body", "people-list"];
let emojiObserver = null;
function watchEmoji() {
  if (emojiObserver) return;
  emojiObserver = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") stripTextNode(r.target);
      else for (const n of r.addedNodes) n.nodeType === 3 ? stripTextNode(n) : n.nodeType === 1 && stripEmoji(n);
    }
  });
  for (const id of EMOJI_ROOTS) {
    const el = $(id);
    if (!el) continue;
    stripEmoji(el);
    emojiObserver.observe(el, { childList: true, subtree: true, characterData: true });
  }
}

function renderTopbar() {
  $("points").textContent = state.points;
  $("points").classList.toggle("debt", state.points < 0);
  $("btn-guide").classList.toggle("pulse", !state.settings.guideSeen);
  $("tax-rate").textContent = `${Math.round(taxRateOf(state) * 100)}%`;
  $("day-label").textContent = `第 ${currentDay(state)} 天`;
  $("day-bar-fill").style.width = `${((state.tick % CONFIG.ticksPerDay) / CONFIG.ticksPerDay) * 100}%`;
  const upkeep = state.samsarites.filter((s) => s.location !== "dungeon").reduce((sum, s) => sum + upkeepOf(s, state), 0);
  $("upkeep").textContent = `-${upkeep}/天`;
  $("upkeep").hidden = upkeep === 0;
  $("space-level").textContent = `Lv.${state.spaceLevel}`;
  $("karma").textContent = `${state.karmaCrystals ?? 0}${erosionUnlocked(state) || (state.erosionCrystals ?? 0) > 0 ? ` ／ 侵蝕 ${state.erosionCrystals ?? 0}` : ""}`;
  $("karma-box").hidden = !(state.karmaCrystals > 0 || state.erosionCrystals > 0 || erosionUnlocked(state));
  // 手機頂欄只留一行：結晶改在道具分頁顯示，維持費和空間等級點公庫／天數才看
  $("bag-karma").hidden = $("karma-box").hidden;
  $("bag-karma").textContent = `結晶 ${$("karma").textContent}`;
  $("tb-detail").textContent = `每日維持費 ${upkeep} 分\n空間等級 Lv.${state.spaceLevel}`;
  $("karma").title = "因果結晶（神級抽卡）／侵蝕結晶（位面侵蝕通關掉落；高階基建、高階突破與超神級抽卡用）";

  if ($("speed-controls").dataset.key !== String(state.settings.speed)) {
    // 速度按鈕只有速度變了才重建（照 log-filter 的 dataset.key 做法）
    $("speed-controls").innerHTML = CONFIG.speeds
      .map((v) => `<button data-action="set-speed" data-value="${v}" class="${v === state.settings.speed ? "active" : ""}">${v}x</button>`)
      .join("");
    $("speed-controls").dataset.key = String(state.settings.speed);
  }
  $("btn-speed").textContent = `${state.settings.speed}x`;
  document.body.style.setProperty("--speed", state.settings.speed); // 讓小人滑動速度跟著遊戲速度變快
  $("btn-pause").textContent = state.settings.paused ? "繼續" : "暫停";
  const taxPct = Math.round(taxRateOf(state) * 100);
  document.querySelector('[data-action="tax-down"]').disabled = taxRateOf(state) <= CONFIG.tax.min + 1e-9; // #34：到上下限就 disabled，不要點了沒反應
  document.querySelector('[data-action="tax-up"]').disabled = taxRateOf(state) >= CONFIG.tax.max - 1e-9;
  $("tax-rate").classList.toggle("tax-low", taxPct <= 30); // 安撫減稅／高壓徵稅的顯眼提醒，免得調完忘記改回（4-E-8）
  $("tax-rate").classList.toggle("tax-high", taxPct >= 60);
  $("tax-rate").title = taxPct <= 30 ? "低稅安撫：在空間的人每日理智 +1，但公庫變瘦" : taxPct >= 60 ? "高壓徵稅：在空間的人每日理智下降（≥60% -2、≥80% -4）" : "";
  $("tax-rate").textContent = `${taxPct}%`;
  $("tax-open-rate").textContent = `${taxPct}%`;
  $("tax-open-rate").className = $("tax-rate").classList.contains("tax-low") ? "tax-low" : taxPct >= 60 ? "tax-high" : "";
  $("btn-pause").classList.toggle("active", state.settings.paused);

  $("banner").style.display = state.settings.paused && bannerText ? "block" : "none";
  if ($("banner").dataset.key !== bannerText) {
    $("banner").innerHTML = `${bannerText}<button type="button" class="banner-go">去處理</button><button data-action="toggle-pause">繼續</button>`;
    $("banner").dataset.key = bannerText;
  }

  const steleTotal = Math.round(steleBonusOf(state) * 100);
  $("btn-stele").textContent = `英靈碑${steleTotal > 0 ? ` +${steleTotal}%` : ""}`;
  const capt = captainOf(state);
  const capStyle = styleOf(state) ? SQUAD_STYLES[styleOf(state)] : null; // 頂欄徽章：現任隊長與流派（4-E-5）
  $("btn-squad").textContent = capt ? `${capt.name}・${capStyle?.name ?? ""}` : squadUnlocked(state) ? "隊長缺位" : "小隊";
  const mand = pendingMandatory(state);
  $("btn-mandatory").style.display = mand ? "" : "none";
  if (mand) $("btn-mandatory").textContent = `強制任務（第 ${mand.deadlineDay} 天前）`;
  const riv = pendingRival(state);
  $("btn-rival").style.display = riv ? "" : "none";
  if (riv) $("btn-rival").textContent = `洲際碰撞（第 ${riv.deadlineDay} 天前）`;
  $("btn-facility").textContent = `基建 ${facilityTotal(state)}`;

  const am = currentAutoMode(state);
  $("btn-auto").textContent = state.settings.autoDispatch ? `自動：${AUTO_MODES[am]?.label ?? "自訂"}` : "自動：關閉";
  $("btn-auto").classList.toggle("active", state.settings.autoDispatch);
  const stockTotal = Object.values(state.inventory ?? {}).reduce((n, v) => n + v, 0);
  $("btn-inventory").textContent = `物資${stockTotal ? ` (${stockTotal})` : ""}`;
}

function miniHtml(s, cloud) {
  return `<span class="mini-emoji">${cloud}</span>
    <div class="mini-figure">${figureSvg(lookOf(s))}</div>
    <div class="mini-shadow"></div><span class="mini-name">${s.name}</span>`;
}

const ROOM_EMOTE = { dorm: "sleep", canteen: "eat", training: "train", shop: "shop", portal: "wait" };
/** 小人頭頂的漫畫雲：催熟 > 受傷 > 鎖定 > 快崩潰 > 怨氣 > 心情 > 戀愛 > 怒氣 > 該房間的活動 */
function emoteOf(s, mood, room) {
  if (s.location === "pod") return "pod";
  if (s.injury > 0) return "injury";
  if (s.locked) return "lock";
  if (s.stats.sanity < CONFIG.sanity.tiers[1].min) return "sweat";
  if ((s.grudge ?? 0) >= CONFIG.tension.warnAt) return "anger";
  if (s.mood?.kind === "upset") return "upset";
  if (s.mood?.kind === "happy") return "happy";
  if (mood) return mood; // love／anger
  return ROOM_EMOTE[room] ?? null;
}
/** 房間活動的雲畫小一點，讓真正的情緒比較顯眼 */
const emoteHtml = (key) => cloudSvg(key, Object.values(ROOM_EMOTE).includes(key));

/** 劇情事件發生時，在牽涉到的小人身上跳出提示（用名字比對事件文字） */
const POP_LABELS = { death: "死亡", relation: "感情／恩怨", scheme: "陰謀", drama: "狗血", injurySevere: "重傷", lowSanity: "崩潰", clash: "內鬥", sanityCrash: "暴走", birth: "新生命" };
function popOnMinis(ev) {
  const label = POP_LABELS[ev.type];
  if (!label) return;
  for (const s of state.samsarites) {
    const m = minis.get(s.id);
    if (!m || !ev.text?.includes(s.name)) continue;
    const pop = document.createElement("span");
    pop.className = `mini-pop pop-${ev.type}`;
    pop.textContent = label;
    m.el.appendChild(pop);
    setTimeout(() => pop.remove(), 4500);
  }
}

const SPOT_X = [0.5, 0.18, 0.82]; // 同一座島的站位（橫向比例）；超過三個人就往上排第二列
const BUILDING_SPOT_X = [0.15, 0.85]; // 可以點的建築只站兩側（超過兩人往上排），中間永遠留給點擊

/** 這座島上還沒人站的第一個站位編號 */
function freeSlot(roomId, self) {
  const used = new Set([...minis.values()].filter((m) => m !== self && m.room === roomId).map((m) => m.slot));
  let n = 0;
  while (used.has(n)) n++;
  return n;
}

function spotFor(roomId, slot) {
  const r = ROOMS[roomId];
  const jitter = () => (Math.random() - 0.5) * 0.04;
  const spots = r.action ? BUILDING_SPOT_X : SPOT_X;
  const row = Math.floor(slot / spots.length);
  // 島置中在範圍裡；往上扣 7%，名牌才不會蓋住下方的建築名稱
  return { x: r.x + r.w * (spots[slot % spots.length] + jitter()), y: r.y + r.h * (0.5 + jitter()) - 7 - row * 4 };
}

function pickRoom(s) {
  if (s.location === "pod") return "dorm"; // 催熟艙的嬰兒待在宿舍
  if (s.injury > 0) return Math.random() < 0.8 ? "dorm" : "canteen"; // 受傷的人多半躺在宿舍
  const ids = Object.keys(ROOMS).filter((id) => !ROOMS[id].noMinis);
  return ids[Math.floor(Math.random() * ids.length)];
}

/** 視角鎖定的人目前所在的那一場副本（沒鎖定或他在家就是 null） */
function followedRun() {
  const id = state.settings.followId;
  return id == null ? null : state.runs.find((r) => r.partyIds.includes(id)) ?? null;
}

/**
 * 主畫面現在要看哪一場副本（null = 主神空間）。
 * 優先順序：玩家點卡片手動看的那場 > 鎖定對象所在的那場。鎖定對象進／出副本時，手動選擇會被清掉，畫面自動跟上。
 */
function viewedRun() {
  const follow = followedRun();
  const followRunId = follow?.id ?? null;
  if (followRunId !== lastFollowRunId) {
    lastFollowRunId = followRunId;
    peekRunId = null;
  }
  const peek = state.runs.find((r) => r.id === peekRunId);
  if (!peek) peekRunId = null;
  return peek ?? follow;
}

function renderStage() {
  // 預設是主神空間；鎖定的人在副本裡、或玩家點了右側卡片時，改顯示那一場副本的路線圖
  const run = viewedRun();
  $("space-map").style.display = run ? "none" : "block";
  $("dungeon-view").style.display = run ? "flex" : "none";
  $("actions").classList.toggle("no-scene", Boolean(run)); // 看副本路線圖時沒有建築可點，操作列補回按鈕
  $("stage").classList.toggle("map-runs", !run && state.runs.length > 0); // 有進行中副本時，浮空島要讓出位置給右側卡片
  renderSpace();
  if (run) renderDungeonView(run);
  renderRunList(run);
}

/** 副本路線圖：骨架每場只建一次（這樣小隊的 CSS 滑動才不會被重建打斷），之後只更新節點、位置、隊員 */
function renderDungeonView(run) {
  const view = $("dungeon-view");
  const dungeon = dungeonOfRun(run);
  const n = dungeon.rooms.length;
  const px = (i) => 10 + (i / (n - 1)) * 80; // 節點橫向位置（%）
  if (view.dataset.runId !== String(run.id)) {
    view.dataset.runId = String(run.id);
    view.className = `theme-${dungeon.id}`;
    view.innerHTML = `<h3>${dungeon.icon} ${dungeonTitle(dungeon.name)}</h3>
      <div class="dungeon-intro">${dungeon.intro ?? ""}</div>
      <div class="route ${n > 6 ? "dense" : ""}">
        <div class="route-line"></div><div class="route-progress"></div>
        ${dungeon.rooms
          .map((r, i) => `<div class="route-node" style="left:${px(i)}%" title="${r.name}">${i + 1}</div><div class="route-node-label" style="left:${px(i)}%;transform:translateX(-50%)">${r.name}</div>`)
          .join("")}
        <div class="route-party"></div>
      </div>
      <div class="dungeon-status"></div>
      <div class="dungeon-back"></div>`;
    view.dataset.party = "";
  }
  const party = run.partyIds.map((id) => getSamsarite(state, id)).filter(Boolean);

  view.querySelectorAll(".route-node").forEach((el, i) => {
    const r = run.results[i];
    el.className = `route-node ${r === true ? "pass" : r === false ? "fail" : i === run.roomIndex ? "current" : ""}`;
  });
  // 小隊位置：第 i 個房間開場時剛好站在第 i 個節點上；走完最後一個節點後停住等結算
  const frac = Math.min(1, Math.max(0, (state.tick - run.startTick) / (CONFIG.roomTicks * (n - 1))));
  view.querySelector(".route-progress").style.width = `${10 + frac * 80}%`;
  view.querySelector(".route-party").style.left = `${10 + frac * 80}%`;

  const partyKey = party.map((s) => `${s.id}:${s.injury}:${JSON.stringify(lookOf(s))}`).join(",");
  if (view.dataset.party !== partyKey) {
    view.dataset.party = partyKey;
    view.querySelector(".route-party").innerHTML = party
      .map((s) => `<div class="mini${s.injury > 0 ? " injured" : ""}">${miniHtml(s, s.injury > 0 ? cloudSvg("injury") : "")}</div>`)
      .join("");
  }

  const done = Math.min(run.roomIndex, n);
  const roomName = n > 6 && done < n ? `・下一間：${dungeon.rooms[done].name}` : ""; // 房間多時節點下方不放名字，改寫在這裡
  view.querySelector(".dungeon-status").textContent = `已走完 ${done}/${n} 間${roomName}・存活 ${party.length} 人${party.length ? "" : "（全滅，等時間到結算）"}`;
  const follow = getSamsarite(state, state.settings.followId);
  view.querySelector(".dungeon-back").innerHTML =
    peekRunId != null
      ? `<button data-action="peek-run" data-run-id="${run.id}">⬅ 返回${followedRun() ? "跟隨視角" : "主神空間"}</button>`
      : follow
        ? `<small>👁️ 跟隨中：${follow.name}（到名冊或詳情按 👁 可取消）</small>`
        : "";
}

function renderSpace() {
  const map = $("space-map");
  if (!map.dataset.built) {
    map.innerHTML = Object.entries(ROOMS)
      .map(([id, r]) => {
        const decor = r.decor.map(([kind, x, y, vars = ""]) => `<i class="f f-${kind}" style="left:${x}%;top:${y}%;${vars}"></i>`).join("");
        const portal = r.portal ? `<span class="portal-beam"></span><span class="portal-glow"></span><span class="portal-ring outer"></span><span class="portal-ring"></span>${[0, 1, 2, 3, 4, 5].map((i) => `<b class="spark" style="--i:${i}"></b>`).join("")}` : "";
        // 建築用 <button>：手機點得到，鍵盤 Tab + Enter 也能開
        const tag = r.action ? "button" : "div";
        const attrs = r.action ? ` type="button" data-action="${r.action}" aria-label="${r.label}：${r.fn}"` : "";
        // .room 是點擊範圍（會隨螢幕拉長壓扁）；.isle 固定長寬比，島和家具在任何螢幕都不變形
        return `<${tag} class="room room-${id}"${attrs} style="left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%"><span class="isle">
          <span class="isle-rock"></span><span class="isle-top"></span>${portal}${decor}
          ${id === "memorial" ? `<span class="stones"></span>` : ""}
          <span class="room-label">${r.label}${r.fn ? `<small>${r.fn}</small>` : ""}</span></span></${tag}>`;
      })
      .join("");
    map.dataset.built = "1";
  }
  renderMemorialStones(map);

  const alive = new Set(state.samsarites.map((s) => s.id));
  for (const [id, mini] of minis) {
    if (!alive.has(id)) {
      mini.el.remove();
      minis.delete(id);
    }
  }

  for (const s of state.samsarites) {
    let mini = minis.get(s.id);
    // 副本中的人不在主神空間；回來時重新從傳送門出現
    if (s.location === "dungeon") {
      mini?.el.remove();
      minis.delete(s.id);
      continue;
    }
    const isNew = !mini;
    if (isNew) {
      const el = document.createElement("div");
      el.className = "mini";
      el.dataset.action = "open-detail";
      el.dataset.id = s.id;
      el.innerHTML = miniHtml(s, "");
      // 每個小人的呼吸動畫錯開一點，才不會全部同步上下晃
      el.querySelector(".mini-figure").style.animationDelay = `${-Math.random() * 2.4}s`;
      map.appendChild(el);
      mini = { el, room: null };
      minis.set(s.id, mini);
    }
    // 新來的、或每個時段有三成機率：換一個房間（位置一改，CSS transition 就會讓小人滑過去）
    if (isNew || (!state.settings.paused && Math.random() < 0.3)) {
      mini.room = isNew ? "portal" : pickRoom(s);
      mini.slot = freeSlot(mini.room, mini);
      const spot = spotFor(mini.room, mini.slot);
      mini.el.style.left = `${spot.x}%`;
      mini.el.style.top = `${spot.y}%`;
    }
    const mood = moodOf(state, s); // 有戀人 love、在家有仇人 anger
    const emote = emoteOf(s, mood, mini.room);
    if (mini.emote !== emote) {
      mini.emote = emote;
      mini.el.querySelector(".mini-emoji").innerHTML = emoteHtml(emote);
    }
    const look = lookOf(s); // 換裝備就換配件
    const lookKey = JSON.stringify(look);
    if (mini.lookKey !== lookKey) {
      mini.lookKey = lookKey;
      mini.el.querySelector(".mini-figure").innerHTML = figureSvg(look);
    }
    mini.el.dataset.act = s.injury > 0 || s.location === "pod" ? "" : mini.room; // 活動姿勢：宿舍睡、訓練場練（見 styles.css）
    mini.el.classList.toggle("injured", s.injury > 0);
    mini.el.classList.toggle("followed", s.id === state.settings.followId);
  }
}

/** 紀念碑島上的墓碑：最近陣亡的幾個人，金色＝名字刻在英靈碑上。只讀現有的 graveyard／memorialStele，不改存檔 */
function renderMemorialStones(map) {
  const box = map.querySelector(".stones");
  const graves = state.graveyard;
  const honored = state.memorialStele ?? [];
  const last = graves.at(-1);
  const key = `${graves.length}:${last?.name}:${last?.day}:${honored.length}`;
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.innerHTML = graves
    .slice(-CONFIG.scene.memorialStones)
    .map((g) => {
      const gold = honored.some((e) => e.name === g.name && e.day === g.day);
      return `<span class="stone${gold ? " honored" : ""}" title="${esc(g.name)}・第 ${g.day} 天">${esc([...g.name][0] ?? "")}</span>`;
    })
    .join("");
}

/** 進行中副本卡片：每場一張（副本名、環境、5 個房間進度、隊員、目前通過率） */
function renderRunList(viewing = null) {
  const box = $("run-list");
  box.style.display = state.runs.length ? "flex" : "none";
  const html = state.runs
    .map((run) => {
      const dungeon = dungeonOfRun(run);
      const party = run.partyIds.map((id) => getSamsarite(state, id)).filter(Boolean);
      const nodes = dungeon.rooms
        .map((_, i) => {
          const r = run.results[i];
          const cls = r === true ? "pass" : r === false ? "fail" : i === run.roomIndex ? "current" : "";
          return `<span class="run-node ${cls}">${r === true ? "✓" : r === false ? "✕" : i + 1}</span>`;
        })
        .join("");
      const names = party.map((s) => `${s.injury > 0 ? "🩹" : "🔦"}${s.name}`).join("、") || "全滅";
      return `<div class="run-card theme-${dungeon.id} ${viewing?.id === run.id ? "viewing" : ""}" data-action="peek-run" data-run-id="${run.id}" title="點一下在主畫面查看這一場">
        <div class="run-title">${dungeon.icon} <b>${dungeonTitle(dungeon.name)}</b></div>
        <div class="run-nodes">${nodes}</div>
        <div class="run-party">${names}</div>
      </div>`;
    })
    .join("");
  if (box._html !== html) {
    box.innerHTML = html;
    box._html = html;
  }
}

// 詞條庫懸浮球：永遠在最上層，視窗可一直開著對照
const codex = createCodex({ getState: () => state, describeTag: (t) => describeTag(t) });

let logFilter = "all"; // 主神日誌目前篩選的分類（只存在畫面，不進存檔）
let peekId = null; // 日誌上方點開看近況的小人
const feedOpen = new Set(); // 展開中的區塊（一趟的過程、收起來的小事）
let feedOpenVersion = 0;

const entryKeys = new WeakMap(); // 每條紀錄給一個固定編號，畫面更新時才認得出同一個區塊
let entryKeySeq = 0;
const entryKey = (e) => {
  if (!entryKeys.has(e)) entryKeys.set(e, ++entryKeySeq);
  return entryKeys.get(e);
};

/** 日誌裡用的小人圖：還活著的照現在的裝備畫，不在名冊的（陣亡、回收）用當時記下的編號畫 */
const feedFigure = (w) => `<span class="feed-fig" title="${esc(w.name)}">${figureSvg(lookOf(getSamsarite(state, w.id) ?? w))}</span>`;
const feedFigures = (who) => (who?.length ? `<div class="feed-figs">${who.slice(0, 3).map(feedFigure).join("")}</div>` : "");
const feedMeta = (e) => `<span class="log-day">D${e.day}</span><span class="log-cat cat-${categoryOf(e.type)}">${LOG_BADGE[categoryOf(e.type)]}</span>`;
const feedLine = (e) => `<div class="feed-line type-${e.type}"><span class="log-day">D${e.day}</span>${e.text}</div>`;

const BIG_TITLE = { death: (n) => `${n}死亡`, injurySevere: (n) => `${n}重傷了`, sanityCrash: (n) => `${n}理智崩潰`, birth: () => "新生命誕生", gameOver: () => "遊戲結束", finale: () => "主線結局" };

function feedBlockHtml(b) {
  if (b.kind === "line") return feedLine(b.entry);
  if (b.kind === "card") {
    const e = b.entry;
    return `<div class="feed-card type-${e.type}">${feedFigures(e.who)}<div class="feed-body"><div>${feedMeta(e)}</div><div class="feed-text">${e.text}</div></div></div>`;
  }
  if (b.kind === "big") {
    const e = b.entry;
    const name = e.who?.[0] ? `${esc(e.who[0].name)} ` : "";
    return `<div class="feed-card feed-big type-${e.type}">${feedFigures(e.who?.slice(0, 1))}<div class="feed-body"><div class="feed-title">${BIG_TITLE[e.type](name)}</div><div class="feed-text">${e.type === "injurySevere" ? "建議先休養，別再出隊。" : e.text}</div><small>D${e.day}${e.run ? `・${esc(e.run.name)}` : ""}</small></div></div>`;
  }
  if (b.kind === "minor") {
    const open = feedOpen.has(b.key);
    return `<div class="feed-minor"><button class="feed-toggle" data-action="feed-toggle" data-key="${b.key}" aria-expanded="${open}">還有 ${b.entries.length} 件小事：${open ? "收起" : "展開"}</button>${open ? b.entries.map(feedLine).join("") : ""}</div>`;
  }
  return runCardHtml(b);
}

/** 副本卡：標題、結果、這趟發生的大事。房間過程、環境、詞綴不列（紀錄本身還在存檔裡） */
function runCardHtml(b) {
  const brief = b.done ? b.head.brief : null;
  const run = b.done ? null : state.runs.find((r) => `run${r.id}` === b.key);
  const status = b.done ? (brief?.line ?? "已結束") : `進行中${run ? ` ${run.roomIndex}/${runRoomTotal(run)} 房` : ""}`;
  const events = runHighlights(b.entries)
    .map((e) => (BIG_TYPES.has(e.type) && e.who?.[0] ? `<div class="feed-hl big">${BIG_TITLE[e.type](`${esc(e.who[0].name)} `)}</div>` : `<div class="feed-hl">${plainLine(e.text)}</div>`))
    .join("");
  const gains = (brief?.gains ?? []).map((g) => `<div class="feed-hl gain">${esc(g)}</div>`).join("");
  const body = b.done && !brief ? `<div class="feed-text">${b.head.text}</div>` : ""; // 沒有簡短結果的舊紀錄：照舊顯示原文
  const quiet = b.done && !events && !gains && !body ? `<div class="muted feed-quiet">沒出什麼大事。</div>` : "";
  return `<div class="feed-card feed-run ${b.done ? "done" : "live"}"><div class="feed-run-head">${feedFigures(b.who)}<div class="feed-body"><div class="feed-title">${esc(dungeonTitle(b.name))}</div><small>D${b.head.day}・${esc(status)}</small></div></div>
    ${body}${events}${gains}${quiet}</div>`;
}

/** 日誌上方「要你決定」：許願、主神搞事、隊員衝突（內容沒變就不重畫，點按鈕才不會被打斷） */
function renderDecide() {
  setHtml($("log-decide"), decideHtml(state));
}

let runResultsKey = null;

/** 手機「派遣」分頁：進行中的副本，下面接最近回來的三趟 */
function renderRunPage() {
  if (!mobileView.matches) return;
  setHtml($("rp-runs"), runsHtml(state));
  const last = state.log.at(-1);
  const key = `${state.log.length}|${last ? entryKey(last) : 0}`;
  if (key === runResultsKey) return;
  runResultsKey = key;
  const done = buildFeed(state.log, { keyOf: entryKey, runs: true, fold: false }).filter((b) => b.kind === "run" && b.done).slice(0, 3);
  setHtml($("rp-results"), done.map(runCardHtml).join(""));
  $("rp-results-title").hidden = done.length === 0;
}

/** 手機：日誌上方的人數一行，和「小人」分頁的分組清單 */
function renderPeopleList() {
  if (!mobileView.matches) return;
  setHtml($("people-summary"), summaryHtml(state));
  if (mobile.pressing()) return; // 手指按著時不換掉清單
  const list = $("people-list");
  const top = list.scrollTop;
  setHtml(list, peopleHtml(state));
  list.scrollTop = top;
}

/** 手機「道具」分頁看著的是哪一頁、選了誰。沿用商店／物資視窗的畫法，所以長得像一個沒跳出來的視窗 */
let bag = { name: "shop", tab: "shop", cat: "medicine", targetId: null, victimId: null };

/** 道具分頁開著嗎：開著時比照原本的商店視窗，遊戲暫停 */
function bagShowing() {
  return document.body.dataset.tab === "bag" && window.matchMedia(MOBILE_QUERY).matches;
}

function renderBagPage() {
  if (!bagShowing()) return;
  const open = modal;
  modal = bag;
  const html = bag.name === "inventory" ? inventory() : shop();
  modal = open;
  setHtml($("bag-body"), html);
  const current = bag.name === "inventory" ? "inventory" : bag.tab;
  for (const b of $("bag-page").querySelectorAll('[data-action="bag-tab"]')) b.setAttribute("aria-pressed", String(b.dataset.id === current));
}

const logView = { key: null, filter: null }; // 上次畫的內容簽章：沒變就什麼都不碰

/** 日誌「現場」版面：最新的在最上面。同一個區塊沿用原本的元素，只換有變的內容 */
function renderLog() {
  renderPeople();
  const log = $("log");
  const bar = LOG_CATEGORIES.map(([id, label]) => `<button data-action="log-filter" data-id="${id}" class="${logFilter === id ? "active" : ""}">${label}</button>`).join("");
  if ($("log-filter").dataset.key !== logFilter) {
    $("log-filter").innerHTML = bar;
    $("log-filter").dataset.key = logFilter;
  }
  const last = state.log.at(-1);
  const key = `${logFilter}|${state.log.length}|${last ? entryKey(last) : 0}|${feedOpenVersion}`;
  if (logView.key === key) return;
  const sameFilter = logView.filter === logFilter;
  logView.key = key;
  logView.filter = logFilter;

  const cur = logFilter === "all" ? state.log : state.log.filter((e) => categoryOf(e.type) === logFilter);
  const blocks = buildFeed(cur, { keyOf: entryKey, runs: logFilter === "all" || logFilter === "battle", fold: logFilter === "all" });
  // 玩家往下捲在看舊紀錄時，新內容插在上面不能讓畫面跳走：記住目前最上面那個區塊的位置
  const anchor = sameFilter && log.scrollTop > 8 ? [...log.children].find((el) => el.offsetTop + el.offsetHeight > log.scrollTop) : null;
  const anchorTop = anchor?.offsetTop;

  const old = new Map([...log.children].map((el) => [el.dataset.k, el]));
  let prev = null;
  for (const b of blocks) {
    let el = old.get(b.key);
    old.delete(b.key);
    if (!el) {
      el = document.createElement("div");
      el.className = "feed-item";
      el.dataset.k = b.key;
    }
    const html = feedBlockHtml(b);
    if (el._html !== html) {
      el.innerHTML = html;
      el._html = html;
    }
    const at = prev ? prev.nextSibling : log.firstChild;
    if (el !== at) log.insertBefore(el, at);
    prev = el;
  }
  for (const el of old.values()) el.remove();
  if (blocks.length === 0) log.innerHTML = `<div class="muted" style="padding:8px 0">這一類還沒有紀錄。</div>`;

  if (!sameFilter) log.scrollTop = 0;
  else if (anchor?.isConnected) log.scrollTop += anchor.offsetTop - anchorTop;
}

const setHtml = (el, html) => {
  if (el._html !== html) {
    const x = el.scrollLeft; // 小人列左右滑到一半時，更新後停在原位
    el.innerHTML = html;
    el.scrollLeft = x;
    el._html = html;
  }
};

/** 日誌最上面的小人列；點一下看他最近發生什麼事 */
function renderPeople() {
  const people = sortPeople(state.samsarites);
  setHtml(
    $("log-people"),
    people
      .map((s) => {
        const risky = s.injury >= 2 || s.stats.sanity < 30;
        return `<button class="person${risky ? " risky" : ""}${s.id === peekId ? " sel" : ""}" data-action="feed-person" data-id="${s.id}" aria-pressed="${s.id === peekId}">${figureSvg(lookOf(s))}<span class="person-name">${esc(s.name)}</span><span class="person-state">${personState(s, INJURIES)}</span></button>`;
      })
      .join(""),
  );

  const who = state.samsarites.find((s) => s.id === peekId);
  const bubble = $("log-bubble");
  bubble.hidden = !who;
  if (!who) return setHtml(bubble, "");
  const recent = state.log.filter((e) => !ROUTINE_TYPES.has(e.type) && (e.who?.some((w) => w.id === who.id) || e.text.includes(who.name))).slice(-3).reverse();
  setHtml(
    bubble,
    `<div class="bubble-head"><b>${esc(who.name)}</b> ${who.rank} 級・戰力 ${effectivePower(who)}・理智 ${who.stats.sanity}
      <button class="feed-toggle" data-action="open-detail" data-id="${who.id}">看詳細檔案</button></div>
    ${recent.length ? recent.map(feedLine).join("") : `<div class="muted">最近沒有他的紀錄。</div>`}`,
  );
}

function injuryLabel(s) {
  if (s.injury === 0) return "無傷";
  return `<span class="inj-${s.injury}">${INJURIES[s.injury].name}（還要休 ${s.restDaysLeft} 天）</span>`;
}

/** 心情、休假、許願中的小標示 */
function moodLabel(s) {
  const m = CONFIG.wish.moods[s.mood?.kind];
  return m ? `${m.icon} ${m.label}（${s.mood.daysLeft} 天）` : "";
}

function statusExtras(s) {
  const parts = [];
  if (s.vacationDays > 0) parts.push(`🏖️ 休假中（${s.vacationDays} 天）`);
  if (s.defyDays > 0) parts.push(`😠 抗命中（${s.defyDays} 天）`);
  const mood = moodLabel(s);
  if (mood) parts.push(mood);
  const wish = wishesOf(state, s.id)[0];
  if (wish) parts.push(`🙏 ${getWish(wish.kind).name}${wish.status === "pending" ? "（等你回覆）" : "（進行中）"}`);
  return parts.length ? `<br /><small>${parts.join("・")}</small>` : "";
}

/** 名冊卡片的位置／傷勢文字：副本中、催熟艙、或在家的傷勢 */
function locationLabel(s) {
  if (s.location === "dungeon") return "🚪 副本中";
  if (s.location === "pod") return `🍼 催熟艙（${s.podDaysLeft} 天）`;
  return injuryLabel(s);
}

/** 需要警告的人：重傷以上，或理智低於 30（帶出去戰力大減、極易戰死） */
const isRisky = (s) => s.injury >= 2 || (s.stats.sanity ?? 100) < 30;

/** 風險警告文案（list 裡有人危險才顯示） */
function riskWarning(list) {
  const risky = list.filter(isRisky);
  if (risky.length === 0) return "";
  const names = risky.map((s) => `${s.name}（${[s.injury >= 2 ? INJURIES[s.injury].name : "", s.stats.sanity < 30 ? `理智 ${s.stats.sanity}` : ""].filter(Boolean).join("＋")}）`).join("、");
  return `<div class="risk-warning">⚠️ <b>${names}</b> 出征很容易戰死，建議先休養。</div>`;
}

/** 隊員迷你狀態摘要（折疊區）：姓名、戰力、傷勢、理智；危險的人標紅 */
function statusPanel(list, title = "👥 目前在空間的隊員狀態") {
  if (list.length === 0) return "";
  const rows = list
    .map((s) => `<div class="status-row ${isRisky(s) ? "risky" : ""}">${rankBadge(s.rank)}<span class="grow">${s.name}${isRisky(s) ? " ⚠️" : ""}</span><span>⚔️ ${effectivePower(s)}</span><span>${injuryLabel(s)}</span><span>🧠 ${s.stats.sanity}</span></div>`)
    .join("");
  return `<details class="status-panel" ${list.some(isRisky) ? "open" : ""}><summary>${title}</summary>${rows}</details>${riskWarning(list)}`;
}

function rankBadge(rank) {
  return `<span class="rank rank-${rank}">${rank}</span>`;
}

/** 詞條的具體效果（由資料表欄位自動產生）：戰力／通過率／積分／傷勢減免／閃避／好感，以及任命為隊長會激活的流派（4-E-8） */
function describeTag(t) {
  const pct = (v) => `${v >= 0 ? "+" : ""}${Math.round(v * 1000) / 10}%`;
  const parts = [];
  if (t.powerPct) parts.push(`個人戰力 ${pct(t.powerPct)}`);
  if (t.passBonus) parts.push(`全隊單房通過率 ${pct(t.passBonus)}（每位成員各算一次，合計上限 ±${CONFIG.tags.tagBonusCap * 100}%）`);
  for (const [g, v] of Object.entries(t.genreBonus ?? {})) parts.push(`${g}類副本通過率 ${pct(v)}`);
  for (const [e, v] of Object.entries(t.envBonus ?? {})) parts.push(`遇到「${getEnvTag(e)?.name ?? e}」環境時通過率 ${pct(v)}`);
  if (t.rewardPct) parts.push(`通關積分 ${pct(t.rewardPct)}`);
  if (t.injuryShield) parts.push(t.injuryShield > 0 ? `受傷時 ${Math.round(t.injuryShield * 100)}% 機率少受一級` : `受傷時 ${Math.round(-t.injuryShield * 100)}% 機率多受一級`);
  if (t.dodge) parts.push(`被點名受傷時 ${Math.round(t.dodge * 100)}% 直接閃過`);
  if (t.swing) parts.push(`每個房間通過率隨機浮動 ±${Math.round(t.swing * 100)}%`);
  if (t.loveGainMult) parts.push(`自己對別人的好感獲取 ×${t.loveGainMult}`);
  const styles = Object.entries(TAG_STYLE[t.id] ?? {}).map(([k, v]) => `【${SQUAD_STYLES[k].name}】（+${v} 分）`);
  const lead = styles.length ? `若任命為隊長將傾向激活：${styles.join("、")}` : "中性詞條：任命為隊長不影響流派（沒有其他可對應詞條時預設【共生羈絆流】）";
  return { effects: parts.length ? parts.join("；") : "沒有直接數值加成（以事件／關係表現為主）", lead };
}
const tagTitle = (t) => {
  const d = describeTag(t);
  return `${t.desc}\n效果：${d.effects}\n${d.lead}`;
};

/** 詞條小標籤。clickable = true（視窗內）可點擊展開完整說明（行動端沒有滑鼠懸浮也看得到） */
function tagChips(s, clickable = false) {
  return (s.tags ?? [])
    .map(getTag)
    .filter(Boolean)
    .map((t) => `<span class="tag-chip tag-${t.rarity} ${clickable && modal?.tagId === t.id ? "picked" : ""}" ${clickable ? `data-action="show-tag" data-id="${t.id}"` : ""} title="${tagTitle(t).replace(/"/g, "&quot;")}">${t.name}</span>`)
    .join("");
}

/** 點開的詞條說明面板（modal.tagId） */
function tagPanel() {
  const t = modal?.tagId ? getTag(modal.tagId) : null;
  if (!t) return `<small class="muted">點一下詞條可以看完整效果與流派提示（滑鼠懸浮也行）。</small>`;
  const d = describeTag(t);
  return `<div class="tag-panel"><b>${t.name}</b>（${t.rarity}）${t.desc}<br />效果：${d.effects}<br />${d.lead}</div>`;
}

/** 名冊卡片的「最近在幹嘛」：取一生大事記最後一條 */
function recentOf(s) {
  const e = s.life?.[s.life.length - 1];
  return e ? `<b>第 ${e.day} 天</b>　${e.text}` : "<small>還沒發生什麼事</small>";
}

let raisedId = null; // 觸控裝置：目前點開（浮起）的卡片

const mobileView = window.matchMedia(MOBILE_QUERY);
// 手機的小人卡開著時，牌的順序固定成打開那一刻的清單順序，左右滑到一半不會因為有人出勤而跳位
let deckOrder = null;
const listOrder = () => peopleGroups(state.samsarites).flatMap((g) => g.list);
function deckList() {
  if (!deckOrder) return listOrder();
  const at = (s) => (deckOrder.indexOf(s.id) + 1 || deckOrder.length + 1) - 1; // 打開後才來的人排最後
  return [...state.samsarites].sort((a, b) => at(a) - at(b));
}
const mobile = initMobile({
  onCardOpen: () => {
    deckOrder = listOrder().map((s) => s.id);
    renderRoster();
  },
  onCardClose: () => {
    deckOrder = null;
    render();
  },
  onTab: () => {
    render();
    schedule();
  },
});
mobileView.addEventListener("change", () => {
  render(); // 轉向或拉窗寬：兩種小人卡互換
  schedule(); // 從道具分頁轉成寬版：道具頁收起來了，時間接著走
});

/** 手機的小人卡（撲克牌式） */
function deckInner(s) {
  return deckCardHtml({
    id: s.id,
    name: s.name,
    rank: s.rank,
    power: effectivePower(s),
    sanity: s.stats.sanity,
    grudge: s.grudge ?? 0,
    figure: figureSvg(lookOf(s)),
    tags: (s.tags ?? []).map(getTag).filter(Boolean).slice(0, 4),
    status: `${locationLabel(s)}${statusExtras(s)}`,
    recent: recentOf(s),
    followed: s.id === state.settings.followId,
  });
}

function cardInner(s) {
  if (mobileView.matches) return deckInner(s);
  return `<div class="card-strip">
      ${rankBadge(s.rank)}
      <div class="strip-name" title="${esc(s.name)}">${[...s.name].slice(0, 5).map((ch) => `<span>${esc(ch)}</span>`).join("")}</div>
      <div class="strip-power" title="戰力">${effectivePower(s)}</div>
    </div>
    <div class="card-rest">
      <div class="card-top"><span class="grow">${s.name}</span><span class="follow-btn ${s.id === state.settings.followId ? "on" : ""}" data-action="toggle-follow" data-id="${s.id}" title="${s.id === state.settings.followId ? "取消鎖定視角" : "鎖定視角（他下副本時畫面跟著切）"}">視角</span></div>
      <div class="card-meta"><span>戰力 <b>${effectivePower(s)}</b></span><span>理智 <b>${s.stats.sanity}</b></span></div>
      <div class="bar ${s.stats.sanity < 40 ? "low" : ""}" title="理智"><i style="width:${s.stats.sanity}%"></i></div>
      ${(s.grudge ?? 0) > 0 ? `<div class="bar grudge" title="怨氣 ${CONFIG.tension.warnAt <= s.grudge ? "（已過警戒線）" : ""}"><i style="width:${s.grudge}%"></i></div>` : ""}
      <div class="card-tags">${(s.tags ?? []).map(getTag).filter(Boolean).slice(0, 4).map((t) => `<span class="tag-dot-${t.rarity}-chip">${esc(t.name)}</span>`).join("")}</div>
      <div class="card-status">${locationLabel(s)}${statusExtras(s)}</div>
      <div class="card-recent" title="最近發生的事">${recentOf(s)}</div>
      <button class="pill card-open" data-action="open-detail" data-id="${s.id}">查看檔案</button>
    </div>`;
}

/** 堆疊卡片：卡片元素保留、只更新內容，滑過去的浮起動畫才不會被每個時間步的重繪打斷 */
// 名冊正在被手指／滾輪拖動時，不重寫卡片內容（innerHTML 被換掉，觸控滑動會被打斷或跳回開頭）；停下 0.25 秒後補畫一次
let rosterTouching = false;
let rosterBusyUntil = 0;
let rosterCatchup = null;
const rosterBusy = () => rosterTouching || performance.now() < rosterBusyUntil;
function rosterInteract(ms = 250) {
  rosterBusyUntil = performance.now() + ms;
  clearTimeout(rosterCatchup);
  rosterCatchup = setTimeout(() => (rosterBusy() ? rosterInteract(100) : renderRoster()), ms + 20);
}
{
  const rosterEl = document.getElementById("roster");
  rosterEl.addEventListener("touchstart", () => { rosterTouching = true; }, { passive: true });
  const touchEnd = () => { rosterTouching = false; rosterInteract(); };
  rosterEl.addEventListener("touchend", touchEnd, { passive: true });
  rosterEl.addEventListener("touchcancel", touchEnd, { passive: true });
  rosterEl.addEventListener("scroll", () => rosterInteract(), { passive: true });
}

/** 名冊卡的便宜版本 key：卡片內容只吃這些欄位。key 沒變就不必每個 tick 為每個人重建整張卡片的 HTML 字串（currentDay 讓每天至少強制重建一次當保險） */
function rosterKey(s) {
  const w = wishesOf(state, s.id)[0];
  const last = s.life?.[s.life.length - 1];
  const m = s.mood;
  return [
    currentDay(state), s.rank, s.name, effectivePower(s), s.stats.sanity, s.grudge ?? 0,
    (s.tags ?? []).join(","),
    s.location, s.injury, s.restDaysLeft, s.podDaysLeft, s.vacationDays, s.defyDays, m?.kind, m?.daysLeft,
    w ? `${w.kind}:${w.status}` : "", s.life?.length ?? 0, last?.day, last?.text,
    s.id === state.settings.followId ? 1 : 0,
    mobileView.matches ? JSON.stringify(s.gear ?? {}) : "stack", // 手機卡上畫著小人，換裝備要重畫；切換版面也要重畫
  ].join("|");
}

function renderRoster() {
  const root = $("roster");
  const keepLeft = root.scrollLeft;
  const busy = rosterBusy();
  if (state.samsarites.length === 0) {
    root.innerHTML = `<div class="empty">你手下一個輪迴者都沒有了。去抽卡吧。${mobileView.matches ? ` <button type="button" data-action="open-gacha">抽卡</button>` : ""}</div>`;
    return;
  }
  root.style.removeProperty("--overlap"); // 一律堆疊（人少也疊）
  const ids = new Set(state.samsarites.map((s) => String(s.id)));
  for (const c of [...root.children]) if (!ids.has(c.dataset.id)) c.remove();
  (mobileView.matches ? deckList() : state.samsarites).forEach((s, i) => {
    let el = root.querySelector(`.card[data-id="${s.id}"]`);
    if (!el) {
      el = document.createElement("div");
      el.dataset.action = "open-detail";
      el.dataset.id = String(s.id);
    }
    const cls = `card ${mobileView.matches ? "deck" : "stack"} rank-border-${s.rank} ${s.location === "dungeon" ? "away" : s.location === "pod" ? "pod" : ""}${raisedId === s.id ? " raised" : ""}`;
    if (el.className !== cls) el.className = cls;
    if (!busy || el._html === undefined) {
      const key = rosterKey(s);
      if (el._key !== key || el._html === undefined) {
        const html = cardInner(s);
        if (el._html !== html) {
          el.innerHTML = html;
          el._html = html;
        }
        el._key = key;
      }
    }
    el.style.zIndex = mobileView.matches ? "" : raisedId === s.id ? "60" : String(i + 1);
    if (root.children[i] !== el) root.insertBefore(el, root.children[i] ?? null);
  });
  // 結構有增減時瀏覽器可能把捲動位置沖掉：還原（用 instant，不吃 CSS 的 smooth）
  if (Math.abs(root.scrollLeft - keepLeft) > 1) root.scrollTo({ left: keepLeft, behavior: "instant" });
}

// 觸控裝置（沒有 hover）：點一下浮起、再點一下收回；浮起後用「查看檔案」按鈕進檔案頁
document.getElementById("roster").addEventListener(
  "click",
  (e) => {
    if (!window.matchMedia("(hover: none)").matches) return;
    const card = e.target.closest(".card.stack");
    if (!card || e.target.closest(".card-open, .follow-btn")) return;
    e.stopPropagation();
    e.preventDefault();
    const id = Number(card.dataset.id);
    raisedId = raisedId === id ? null : id;
    renderRoster();
  },
  true
);

// ───────── 彈出視窗 ─────────

function openModal(next) {
  modal = next;
  render();
  schedule(); // 視窗開著時 schedule 會直接 return，等於暫停
}

function dismissModal() {
  if (modal?.name === "finale" && state.ending?.finale) {
    state.ending.finale.seen = true; // 主線結局只彈一次（沒按關閉就重新整理的話會再彈）
    saveGame();
  }
  modal = null;
}
function closeModal() {
  dismissModal();
  render();
  schedule();
}

// 派遣頁、許願／抽卡彈窗、主神事件彈窗、小隊指揮部（任命／撤換隊長）開著時自動暫停計時，關窗後恢復原本的播放狀態與倍速（4-E-7）
const AUTO_PAUSE_MODALS = new Set(["dispatch", "gacha", "wish", "godEvent", "squad", "facility", "finale"]);
let autoPause = null; // { wasPaused, speed }：開窗前的狀態；開窗前就是手動暫停的，關窗後維持暫停

function syncAutoPause() {
  const want = Boolean(modal && AUTO_PAUSE_MODALS.has(modal.name)) && state.settings.autoPause !== false; // 設定頁「自動暫停」總開關關掉就不強制暫停（4-E-8）
  if (want && !autoPause) {
    autoPause = { wasPaused: state.settings.paused, speed: state.settings.speed };
    state.settings.paused = true;
  } else if (!want && autoPause) {
    state.settings.paused = autoPause.wasPaused;
    state.settings.speed = autoPause.speed;
    autoPause = null;
  }
}

let shownModal = null; // 上一次畫的是哪個彈窗

function renderModal() {
  syncAutoPause();
  document.body.classList.toggle("modal-open", Boolean(modal)); // 開著放大視窗時，角落的副本迷你小窗（#run-list）自動隱藏，關窗恢復（雙視窗互斥，4-E-7）
  $("modal-backdrop").style.display = modal ? "flex" : "none";
  if (!modal) {
    shownModal = null;
    return;
  }
  const builders = { tension: tensionPanel, leaderboard: leaderboardPanel, syncChoice, guide, dispatch, gacha, shop, detail, stele, train, kpi, levy: levyPanel, squad, settings, runResult, gameOver, finale: finaleModal, confirmRecycle, batchRecycle, relations, wish, godEvent, facility, gossip, rivalAlert, auto: autoPanel, inventory, collection: () => collectionPanelHtml(state, modal) };
  $("modal").innerHTML = modalTools() + builders[modal.name]();
  // 換了一個彈窗就捲回最上面（同一個彈窗重畫、切分頁則保留位置）
  const key = `${modal.name}:${modal.id ?? modal.dead ?? ""}`;
  if (key !== shownModal) $("modal").scrollTop = 0;
  shownModal = key;
  if (modal.name === "gossip") drawGossipCard($("gossip-canvas"), buildGossip(state)); // 畫報紙圖卡（Canvas，要等 innerHTML 寫完才拿得到元素）
}

/** 視窗右上角：叉叉（一定要選一個的視窗沒有）和手機用的詞條庫鈕（視窗開著時浮球會收起來，免得蓋住叉叉） */
function modalTools() {
  const closable = modal.name !== "gameOver" && !modal.forced;
  const close = modal.name === "runResult" ? "close-run-report" : "close-modal";
  return `<div class="modal-tools"><button type="button" class="modal-codex" data-action="codex-open">詞條庫</button>${closable ? `<button type="button" class="modal-x" data-action="${close}" aria-label="關閉">×</button>` : ""}</div>`;
}

/** 派遣用的副本定義：強制任務是動態副本（依當下名冊算 R），其他查資料表 */
function dungeonById(id) {
  if (id === RIVAL_ID) return pendingRival(state) ? buildRivalDungeon(state, [...dispatchPick.party]) : null; // 洲際碰撞（4-F-1）：預覽時帶目前選的隊員，才看得出肉豬策反
  return id === MANDATORY_ID ? buildMandatoryDungeon(state) : getDungeon(id);
}

/** 主神突襲任務、許願「想去副本」指定的副本：不在任務榜上也要能派（不附突變詞綴） */
function requestedDungeonIds() {
  const ids = new Set();
  const m = activeMission(state);
  if (m?.dungeonId) ids.add(m.dungeonId);
  for (const w of state.wishes ?? []) if (w.mode === "dungeon" && w.status === "active" && w.params?.dungeonId) ids.add(w.params.dungeonId);
  return [...ids];
}

function dispatch() {
  const mand = pendingMandatory(state);
  // 一律依推薦戰力 R 由低到高排列（4-E-7）：任務榜用「套上突變詞綴後的實際 R」（t.dungeon 已套）
  const targets = boardTargets(state).slice().sort((a, b) => a.dungeon.recommendedPower - b.dungeon.recommendedPower || a.slot.id - b.slot.id); // 任務榜三個槽：{ slot, dungeon（已套 R 倍率）, mutation }
  const bosses = DUNGEONS.filter((d) => d.boss && d.chapter <= state.spaceLevel + 1).sort((a, b) => a.recommendedPower - b.recommendedPower);
  const extraIds = requestedDungeonIds().filter((id) => !targets.some((t) => t.slot.dungeonId === id)).sort((a, b) => getDungeon(a).recommendedPower - getDungeon(b).recommendedPower);

  // 選擇狀態：強制任務／任務榜槽（slotId）／尾王與指定副本（slotId = null）。目標消失就重選
  let pickedTarget = dispatchPick.slotId != null ? targets.find((t) => t.slot.id === dispatchPick.slotId && !t.slot.running) : null;
  if (dispatchPick.dungeonId === MANDATORY_ID && !mand) dispatchPick.dungeonId = null;
  if (dispatchPick.dungeonId === RIVAL_ID && !pendingRival(state)) dispatchPick.dungeonId = null;
  if (dispatchPick.slotId != null && !pickedTarget) dispatchPick.slotId = dispatchPick.dungeonId = null;
  if (!dispatchPick.dungeonId) {
    const first = targets.find((t) => !t.slot.running);
    if (first) Object.assign(dispatchPick, { dungeonId: first.slot.dungeonId, slotId: first.slot.id });
    else Object.assign(dispatchPick, { dungeonId: bosses.find((d) => isUnlocked(state, d))?.id ?? DUNGEONS[0].id, slotId: null });
    pickedTarget = dispatchPick.slotId != null ? targets.find((t) => t.slot.id === dispatchPick.slotId) : null;
  }
  const isRivalPick = dispatchPick.dungeonId === RIVAL_ID;
  const isMand = dispatchPick.dungeonId === MANDATORY_ID || isRivalPick; // 動態副本（強制任務／洲際碰撞）：不吃情報、不能貪婪探索、不能侵蝕
  const baseDungeon = pickedTarget ? pickedTarget.dungeon : dungeonById(dispatchPick.dungeonId);
  // 位面侵蝕（4-F-3）：已首通的世界可選 1★～10★，有效 R ×1.45^k、積分 ×1.32^k、成功通關掉 k 顆侵蝕結晶
  const canErode = !isMand && erosionUnlocked(state) && hasIntel(state, baseDungeon);
  if (!canErode || erosionBlock(state, baseDungeon, dispatchPick.erosion)) dispatchPick.erosion = 0;
  const dungeon = applyErosion(baseDungeon, dispatchPick.erosion);
  const canGreedy = !isMand && intelFull(state, dungeon.id);
  if (!canGreedy) dispatchPick.greedy = false;

  const home = state.samsarites.filter((s) => s.location === "space");
  // 清掉無效選取（問題 7、#5）：不在主神空間、放假中、休眠艙中的人（與自動派遣的過濾條件一致）；🔒 鎖定的留著，讓玩家自己看到並取消
  for (const id of [...dispatchPick.party]) {
    const m = home.find((s) => s.id === id);
    if (!m || m.vacationDays > 0 || m.podLockDays > 0) dispatchPick.party.delete(id);
  }
  const party = home.filter((s) => dispatchPick.party.has(s.id));
  const injured = party.filter((s) => s.injury > 0);

  const pct = (v) => `${v >= 0 ? "+" : ""}${Math.round(v * 1000) / 10}%`;
  // 尾王守門提示：章節已解鎖、但該章常規關通關次數還不夠
  const gateNote = (d) => {
    const gate = bossGateInfo(state, d);
    return d.chapter <= state.spaceLevel && !gate.open
      ? `<br /><small class="bad">未開放（本章常規關通關 ${gate.have}/${gate.need}）</small>`
      : "";
  };
  const statLine = (d, mut) => {
    const st = state.dungeonStats[d.id] ?? { attempts: 0, clears: 0 };
    const rewardPct = mut?.rewardPct ?? 0;
    return `推薦戰力 ${d.recommendedPower}<br />獎勵 ${Math.round(d.reward * (1 + rewardPct))} 分${hasIntel(state, d) ? "" : ` <span class="first-chip">🎁 首通</span>`}`;
  };
  const mutChip = (mut) => (mut ? `<span class="mut-chip ${mut.id}" title="${mut.desc}">${mut.icon} ${mut.name}</span>` : "");

  const mandatoryOption = mand
    ? `<h4 class="chapter-head">主神強制任務（第 ${mand.deadlineDay} 天前，不能化解）</h4><div class="option ${isMand ? "selected" : ""}" data-action="pick-dungeon" data-id="${MANDATORY_ID}">
      <span class="grow"><b>${dungeonById(MANDATORY_ID).name}</b></span>
      <small>推薦戰力 ${dungeonById(MANDATORY_ID).recommendedPower}<br />獎勵 ${dungeonById(MANDATORY_ID).reward} 分</small>
    </div>`
    : "";

  const rv = rivalInfo(state);
  const rivalOption = rv
    ? `<h4 class="chapter-head">洲際碰撞（第 ${rv.pending.deadlineDay} 天前）</h4><div class="option ${isRivalPick ? "selected" : ""}" data-action="pick-dungeon" data-id="${RIVAL_ID}">
      <span class="grow"><b>${rv.dungeon.name}</b>${rv.defectors.length ? ` <small class="bad">對面有 ${rv.defectors.length} 名叛逃者</small>` : ""}</span>
      <small>推薦戰力 ${rv.dungeon.recommendedPower}<br />獎勵 ${rv.dungeon.reward} 分</small>
    </div>`
    : "";
  const daysToRotate = Math.max(0, boardOf(state).nextRotateDay - currentDay(state));
  const boardOptions = targets
    .map(({ slot, dungeon: d, mutation: mut }) => {
      const sel = dispatchPick.slotId === slot.id;
      return `<div class="option ${sel ? "selected" : ""}" style="${slot.running ? "opacity:.5" : ""}" data-action="pick-slot" data-id="${slot.id}">
        <span class="option-icon">${d.icon}</span>
        <span class="grow"><b>${d.name}</b> <small>第 ${d.chapter} 章</small> ${mutChip(mut)}${slot.running ? ` <small class="warn">出發中</small>` : ""}</span>
        <small>${statLine(d, mut)}</small>
      </div>`;
    })
    .join("");

  const fixedOption = (d, tag) => {
    const open = isUnlocked(state, d);
    return `<div class="option ${!dispatchPick.slotId && d.id === dungeon.id ? "selected" : ""}" style="${open ? "" : "opacity:.45"}" data-action="pick-dungeon" data-id="${d.id}">
      <span class="option-icon">${d.icon}</span>
      <span class="grow"><b>${d.name}</b> <small>第 ${d.chapter} 章${tag}</small>${d.chapter > state.spaceLevel ? ` <small>未解鎖</small>` : ""}${gateNote(d)}</span>
      <small>${statLine(d, null)}</small>
    </div>`;
  };
  const bossOptions = bosses.map((d) => fixedOption(d, "・尾王")).join("");
  const extraOptions = extraIds.map((id) => fixedOption(getDungeon(id), "・指定任務")).join("");

  const memberOptions = home.length
    ? home
        .map(
          (s) => `<div class="option ${dispatchPick.party.has(s.id) ? "selected" : ""}" data-action="toggle-member" data-id="${s.id}">
            ${rankBadge(s.rank)}<span class="grow">${s.name} ${s.locked ? "🔒" : ""}</span>
            <small>戰力 ${effectivePower(s)}・${injuryLabel(s)}${s.vacationDays > 0 ? "・休假中" : ""}${s.podLockDays > 0 ? "・休眠艙" : ""}</small>
          </div>`
        )
        .join("")
    : `<div class="empty">主神空間裡沒有人可以派。</div>`;

  let summary = "請至少選一個人。";
  let shortSummary = `已選 0/${CONFIG.partyMax} 人，先選隊員`;
  if (party.length > 0) {
    const rawChance = isMand ? chanceAtLeast(roomCount(dungeon), roomsToClear(dungeon), roomPassRate(state, party, dungeon, null, 0, 0)) : clearChance(state, party, dungeon);
    const { pct: chance, failPct, capped } = chanceDisplay(rawChance);
    const deathPct = Math.round(deathRisk(state, party, dungeon) * 100);
    const cls = chance >= 75 ? "good" : chance >= 50 ? "warn" : "bad";
    shortSummary = `已選 ${party.length}/${CONFIG.partyMax}・戰力 <b>${partyPower(party)}</b>/${dungeon.recommendedPower}・通關 <b class="${cls}">${chance}%${capped ? "＋" : ""}</b>・戰死 <b class="${deathPct >= 20 ? "bad" : deathPct >= 8 ? "warn" : "good"}">${deathPct}%</b>`;
    summary = `小隊戰力 <b>${partyPower(party)}</b> / 推薦 ${dungeon.recommendedPower}・預估通關率 <b class="${cls}">${chance}%${capped ? "＋" : ""}</b>・戰死風險 <b class="${deathPct >= 20 ? "bad" : deathPct >= 8 ? "warn" : "good"}">${deathPct}%</b>`;
    const enemyPairs = [];
    for (let i = 0; i < party.length; i++) {
      for (let j = i + 1; j < party.length; j++) if (areEnemies(state, party[i], party[j])) enemyPairs.push(`${party[i].name} × ${party[j].name}`);
    }
    if (enemyPairs.length > 0) summary += `<br /><span class="bad">隊內有仇人：${enemyPairs.join("、")}</span>`;
    if (injured.some((s) => !isRisky(s))) summary += `<br /><span class="bad">帶傷出征：${injured.filter((s) => !isRisky(s)).map((s) => s.name).join("、")}</span>`;
    summary += riskWarning(party);
  }
  // 首通獎勵卡：選到還沒通關過的副本時，寫清楚第一次打有什麼好處
  const firstClearBox = (() => {
    if (isMand || isRivalPick || !dungeon || hasIntel(state, dungeon)) return "";
    const relic = firstRelicOf(dungeon.id);
    const specials = (dungeon.specialRewards ?? []).map((r) => r.name);
    const lines = [
      `<li><b>+${Math.round(dungeon.reward * CONFIG.dungeon.firstClearBonusPct)} 分</b><small>首通額外加成（基礎獎勵 ${Math.round(CONFIG.dungeon.firstClearBonusPct * 100)}%）</small></li>`,
      relic ? `<li><b>${relic.icon} ${relic.name}</b><small>必得首通奇物：全隊戰力 +${(relic.powerPct * 100).toFixed(1)}%</small></li>` : "",
      specials.length ? `<li><b>🎁 特殊獎勵 ×1</b><small>從 ${specials.length} 件裡隨機掉一件：${specials.join("、")}</small></li>` : "",
      `<li><b>📡 解鎖副本情報</b><small>通關後情報條開始累積，之後通關率會慢慢提高</small></li>`,
      dungeon.boss && dungeon.chapter < CONFIG.space.chapters ? `<li><b>🏛️ 空間升級</b><small>首通尾王：空間等級 +1，解鎖下一章與更多商店／抽卡</small></li>` : "",
    ].join("");
    const open = dispatchPick.firstOpen;
    return `<div class="first-box"><button type="button" class="first-toggle" data-action="toggle-first" aria-expanded="${open ? "true" : "false"}"><span class="first-title">🎁 首通獎勵<small>第一次通關【${dungeon.name}】才拿得到</small></span><span class="first-arrow">${open ? "收起 ▲" : "展開 ▼"}</span></button>${open ? `<ul>${lines}</ul>` : ""}<small class="warn">⚠️ 第一次打傷勢較重，建議帶傷藥。</small></div>`;
  })();
  const erosionBox = canErode
    ? `<label class="toggle">位面侵蝕 <select data-erosion>${Array.from({ length: CONFIG.erosion.maxStar + 1 }, (_, k) => `<option value="${k}" ${k === dispatchPick.erosion ? "selected" : ""}>${k === 0 ? "無" : `${k}★`}</option>`).join("")}</select></label>`
    : "";
  const greedyBox = canGreedy
    ? `<label class="toggle"><input type="checkbox" data-greedy ${dispatchPick.greedy ? "checked" : ""} /> 貪婪探索</label>`
    : "";

  // 侵蝕升級關卡進度（A2）：停在 Lv.5、Lv.6 時才有
  const gate = spaceGate(state);
  const gateHint = gate
    ? `<div class="summary">🌌 <b>空間 Lv.${gate.level}</b>：第 ${gate.chapter} 章世界侵蝕 ${gate.star}★ 通關 <b>${gate.done}/${gate.need}</b>${gate.need < gate.total ? `（${gate.total} 個世界任 ${gate.need} 個）` : ""}<br /><small>還沒過：${gate.pending.map((d) => d.name).join("、")}</small></div>`
    : "";
  const finale = pendingFinale(state); // 主線最終戰（A2 第 3 步）
  const finaleHint = finale
    ? `<div class="summary">🌌 <b>主線最終戰</b>：尾王【${getDungeon(finale.dungeonId).name}】用位面侵蝕 <b>${finale.star}★</b> 以上通關，就是主線結局${currentDay(state) < finale.openDay ? `<br /><small>第 ${finale.openDay} 天開放，現在第 ${currentDay(state)} 天</small>` : ""}</div>`
    : "";

  return `<h3>派遣</h3>
    ${gateHint}${finaleHint}
    <div class="option-list">${mandatoryOption}${rivalOption}
      <h4 class="chapter-head">任務榜（${daysToRotate} 天後輪換）</h4>${boardOptions}
      <h4 class="chapter-head">尾王挑戰區</h4>${bossOptions}
      ${extraOptions ? `<h4 class="chapter-head">指定任務</h4>${extraOptions}` : ""}
    </div>
    ${firstClearBox}
    <h3>選擇隊員（${party.length}/${CONFIG.partyMax}）</h3>
    <div class="option-list">${memberOptions}</div>
    <div class="summary">${summary}${erosionBox || greedyBox ? `<div class="summary-opts">${erosionBox}${greedyBox}</div>` : ""}</div>
    <div class="modal-actions dispatch-actions">
      <div class="dispatch-short">${dispatchHint ? `<span class="bad">⚠ ${dispatchHint}</span>` : shortSummary}</div>
      <button class="primary" data-action="confirm-dispatch" ${party.length === 0 ? "disabled" : ""}>出發</button>
    </div>`;
}

function gacha() {
  const pools = gachaInfo(state)
    .map((info) => {
      const p = info.pool;
      const odds = ["C", "B", "A", "S"].filter((r) => p.odds[r] > 0).map((r) => `${p.odds[r]}% ${r}`).join(" / ");
      const price = `${info.cost} 分${p.crystal ? ` + ${p.crystal} 結晶` : ""}${p.erosion ? ` + ${p.erosion} 侵蝕結晶` : ""}`;
      const locked = (state.spaceLevel ?? 1) < p.spaceLevel;
      return `<div class="option">
        <span class="grow"><b>${p.name}</b><br /><small>${odds}${p.pity ? `・保底 ${info.pity}/${p.pity.every - 1}` : ""}${locked ? `・<span class="bad">${info.reason}</span>` : ""}</small></span>
        <button class="primary" data-action="pull" data-id="${p.id}" ${info.ok ? "" : "disabled"} ${info.ok || locked ? "" : `title="${info.reason}"`}>抽一次（${price}）</button>
      </div>`;
    })
    .join("");
  const last = modal.lastId ? getSamsarite(state, modal.lastId) : null;
  const result = last
    ? `<div class="summary gacha-result" style="--rank-color:var(--rank-${last.rank})">${rankBadge(last.rank)}
        <b>${last.name}</b>戰力 ${last.stats.power}・維持費 ${upkeepOf(last, state)} / 天</div>`
    : "";
  const theme = themeOfDay(currentDay(state));
  const themeTags = theme.set.members
    .map(getTag)
    .map((t) => `<span class="theme-tag"><span class="tag-chip tag-${t.rarity} ${modal.tagId === t.id ? "picked" : ""}" data-action="show-tag" data-id="${t.id}" title="${tagTitle(t).replace(/"/g, "&quot;")}">${t.name}</span> <small>${isTagCollected(state, t.id) ? "已收集" : "未收集"}</small></span>`)
    .join("");
  return `<h3>抽卡</h3>
    <p>積分 <b>${state.points}</b>${state.points < 0 ? ` <span class="bad">（負債中）</span>` : ""}・因果結晶 <b>${state.karmaCrystals ?? 0}</b></p>
    <div class="summary gacha-theme">本週主題：<b>${theme.set.name}</b>（${theme.daysLeft} 天後換）<div class="theme-tags">${themeTags}</div>${tagPanel()}<small>抽卡時這三個標籤比較容易出現；階級機率、價格、保底不變。</small></div>
    <div class="option-list">${pools}</div>${result}`;
}

/** 商店：三個分頁——常駐制式商店／8 格分槽黑市／奇物圖鑑。商店與黑市都要先選「給誰用」 */
function shop() {
  const tab = modal.tab ?? "shop";
  const tier = shopTier(state);
  const next = nextTierInfo(state);
  const home = state.samsarites.filter((s) => s.location === "space");
  if (!home.some((s) => s.id === modal.targetId)) modal.targetId = home[0]?.id ?? null;
  const target = getSamsarite(state, modal.targetId);
  if (!home.some((s) => s.id === modal.victimId && s.id !== modal.targetId)) modal.victimId = home.find((s) => s.id !== modal.targetId)?.id ?? null;
  const progress = next
    ? `目前 Tier <b>${tier}</b>，<b>${tierNeed(next.tier)}</b>解鎖 Tier ${next.tier}`
    : `商店已全部解鎖（Tier ${tier}）`;

  const tabs = [["shop", "🛒 常駐制式商店"], ["market", "🕶️ 8 格黑市"], ["relics", `🏺 奇物圖鑑 ${relicInfo(state).owned}/${relicInfo(state).total}`]]
    .map(([id, label]) => `<button data-action="shop-tab" data-id="${id}" class="${tab === id ? "active" : ""}">${label}</button>`)
    .join("");

  const gearLine = (s) =>
    Object.entries(SHOP_SLOT_LABELS)
      .map(([slot, label]) => `${label}：${getShopItem(s.gear?.[slot])?.name ?? "（空）"}${s.soulbound?.[slot] ? "🔒" : ""}`)
      .join("・");
  const people = home.length
    ? home
        .map((s) => `<div class="option ${s.id === modal.targetId ? "selected" : ""}" data-action="shop-target" data-id="${s.id}">
          ${rankBadge(s.rank)}<span class="grow">${s.name}</span>
          <small>戰力 ${effectivePower(s)}・理智 ${s.stats.sanity}</small></div>`)
        .join("")
    : `<div class="empty">主神空間裡沒有人可以用。</div>`;
  const picker = modal.lockTarget
    ? `<div class="shop-lock">🎯 收件人：<b>${target ? `${target.name}` : "（沒有人）"}</b> <small>已鎖定；要換人請回去點別的小人</small></div>`
    : `<h3>要給誰用？</h3>
    <div class="option-list">${people}</div>`;

  let body = "";
  if (tab === "shop") body = shopStandardTab(tier, target);
  else if (tab === "market") body = shopMarketTab(home, target);
  else body = shopRelicTab();

  return `<h3>商店 <small>Tier ${tier}</small></h3>
    <p>公庫 <b>${state.points}</b>・${next ? `<b>${tierNeed(next.tier)}</b>解鎖 Tier ${next.tier}` : "已全部解鎖"}</p>
    <div class="tabs">${tabs}</div>
    ${tab === "relics" || (tab === "shop" && !modal.lockTarget && ["medicine", "skill", "special"].includes(modal.cat ?? "medicine")) ? "" : picker}
    ${target && (tab === "market" || (tab === "shop" && ["gear", "bloodline"].includes(modal.cat))) ? `<div class="shop-now"><b>👀 ${target.name} 現在穿的</b>${Object.entries(SHOP_SLOT_LABELS).map(([slot, label]) => { const it = getShopItem(target.gear?.[slot]); return `<div class="shop-now-row"><span class="bio-gear-slot">${label}</span><span class="${it ? "" : "muted"}">${it ? `${it.name}${target.soulbound?.[slot] ? " 🔒" : ""}` : "（空）"}</span>${it ? `<small class="good">${Object.entries(it.stats ?? {}).map(([k, v]) => `${STAT_LABEL[k]}${v >= 0 ? "+" : ""}${v}`).join(" ")}</small>` : ""}</div>`; }).join("")}<small class="muted">買同一欄的裝備會直接換掉現有的那件。</small></div>` : ""}
    ${modal.note ? `<div class="summary">${modal.note}</div>` : ""}
    ${body}
    ${modal.lockTarget ? `<div class="modal-actions"><button data-action="back-to-profile">↩ 回檔案頁</button></div>` : ""}`;
}

const STAT_LABEL = { power: "戰力", hp: "生命", defense: "防禦", speed: "速度", luck: "氣運" };
const PASSIVE_LABEL = { dailySanity: (v) => `每日理智 ${v}`, runSanity: (v) => `每次出戰理智 ${v}`, partyRunSanity: (v) => `出戰隨機扣隊友理智 ${-v}`, demonTendency: (v) => (v === "sure" ? "必帶入魔傾向" : "附入魔傾向"), captainHateMult: (v) => `對隊長仇恨增長 ×${v}`, captainLoveMult: (v) => `對隊長好感獲取 ×${v}`, coupPowerBonus: (v) => `政變奪權戰力 +${Math.round(v * 100)}%` };
/** 商品的白值與被動一行摘要（商店／黑市顯示用） */
function itemFx(item) {
  const stats = Object.entries(item.stats ?? {}).map(([k, v]) => `${STAT_LABEL[k]}${v >= 0 ? "+" : ""}${v}`).join("　");
  const passive = Object.entries(item.passive ?? {}).map(([k, v]) => PASSIVE_LABEL[k]?.(v)).filter(Boolean).join("、");
  return `${stats ? `<br /><small class="good">${stats}</small>` : ""}${passive ? `<br /><small class="warn">⚠️ ${passive}</small>` : ""}`;
}

/** 商品要放進的欄位已經有東西時，在商品旁提醒「會取代」 */
function replaceNote(item, target) {
  if (!target || item.kind !== "gear") return "";
  const cur = getShopItem(target.gear?.[item.slot]);
  if (!cur) return `<br /><small class="muted">${SHOP_SLOT_LABELS[item.slot]}目前是空的</small>`;
  return `<br /><small class="warn">⚠️ 會取代他現有的【${cur.name}】${target.soulbound?.[item.slot] ? "（🔒綁定）" : ""}</small>`;
}

const SHOP_CATS = [["medicine", "💊 藥品／消耗品"], ["bloodline", "🧬 血統"], ["gear", "⚔️ 裝備"], /* ["skill", "📖 技能"], 技能系統尚未決定實裝，分頁先藏起來（資料與程式碼保留，第三批） */ ["special", "✨ 特殊道具"]];

function shopStandardTab(tier, target) {
  const cat = modal.cat ?? "medicine"; // 預設先看常用的藥品
  const chips = SHOP_CATS.map(([id, label]) => `<button data-action="shop-cat" data-id="${id}" class="${cat === id ? "active" : ""}">${label}</button>`).join("");
  const head = `<div class="tabs" style="margin-top:6px">${chips}</div>`;
  if (cat === "medicine") return head + shopMedicineTab(tier);
  if (cat === "skill") return head + `<div class="empty">技能系統尚未開放。</div>`;
  if (cat === "special") return head + `<div class="empty">特殊道具只在黑市販售。<br /><button data-action="shop-tab" data-id="market">前往黑市</button></div>`;

  const inCat = (item) => (cat === "bloodline" ? item.slot === "bloodline" : item.kind === "gear" && item.slot !== "bloodline");
  const itemRow = (item) => {
    const locked = item.tier > tier;
    const check = locked ? { ok: false, reason: "" } : checkBuy(state, item, target);
    const slot = item.kind === "gear" ? `・${SHOP_SLOT_LABELS[item.slot]}` : "";
    const why = !locked && !check.ok ? `<br /><small class="bad">${check.reason}</small>` : "";
    return `<div class="option ${locked ? "locked" : ""}" style="${locked ? "opacity:.45" : ""}">
      <span class="option-icon">${item.icon}</span>
      <span class="grow"><b>${item.name}</b> <small>${SHOP_SLOT_LABELS[item.slot] ?? ""}</small>${itemFx(item)}${replaceNote(item, target)}${why}</span>
      <button class="primary" data-action="buy" data-id="${item.id}" ${check.ok ? "" : `disabled title="${check.reason ?? ""}"`}>${locked ? "未解鎖" : shopPrice(state, item) + " 分"}</button>
    </div>`;
  };
  const sections = [...CONFIG.shopTierBossChapter.map((_, i) => i + 1), ...Object.keys(CONFIG.shopTierSpaceLevel).map(Number)]
    .map((t) => {
      const label = t <= tier ? `Tier ${t}` : `Tier ${t}（${tierNeed(t)}解鎖）`;
      const rows = shopItemsOfTier(t).filter(inCat).map(itemRow).join("");
      return rows ? `<h3>${label}</h3><div class="option-list">${rows}</div>` : "";
    })
    .join("");
  const fx = collectionEffects(state);
  const collection = state.collection.length
    ? state.collection
        .map(getSpecialReward)
        .filter(Boolean)
        .map((r) => `<div>🎁 <b>${r.name}</b>：${r.desc}</div>`)
        .join("")
    : "（還沒有）";
  const totals = FX_KEYS.filter((k) => fx[k] > 0).map((k) => `${COLLECTION_FX[k].icon} ${COLLECTION_FX[k].name}（已套上限）：${COLLECTION_FX[k].desc(fx[k])}`);
  return `${head}${sections}
    <h3>副本特殊獎勵</h3>
    <div class="summary">${collection}${totals.length ? `<hr /><b>目前合計</b>${totals.map((t) => `<div>${t}</div>`).join("")}` : ""}</div>`;
}

/** 藥品／消耗品：買進物資倉庫（可一次買 1／5／10 份），之後到物資面板選人使用 */
function shopMedicineTab(tier) {
  const all = stockableItems();
  // 常用：目前已解鎖的最高階傷藥與最高階理智藥，放最上面
  const best = (key) => all.filter((i) => i.tier <= tier && i.effect?.[key] !== undefined).sort((x, y) => y.tier - x.tier)[0];
  const common = [best("healInjury"), best("sanity")].filter(Boolean);
  const row = (item) => {
    const locked = item.tier > tier;
    const buttons = (locked ? [1] : [1, 5, 10])
      .map((n) => {
        const c = checkBuyStock(state, item.id, n);
        return `<button class="${n === 1 ? "primary" : ""}" data-action="buy-stock" data-id="${item.id}" data-qty="${n}" ${c.ok ? "" : `disabled title="${c.reason ?? ""}"`}>${locked ? "未解鎖" : `買 ${n}（${shopPrice(state, item) * n}）`}</button>`;
      })
      .join("");
    const useBtn = modal.lockTarget && !locked ? `<button class="primary" data-action="buy-use-stock" data-id="${item.id}" ${checkBuyStock(state, item.id, 1).ok ? "" : "disabled"}>買 1 並給他用</button>` : "";
    return `<div class="option ${locked ? "locked" : ""}" style="${locked ? "opacity:.45" : ""}">
      <span class="option-icon">${item.icon}</span>
      <span class="grow"><b>${item.name}</b> <small>現有 <b>${stockCount(state, item.id)}</b></small></span>
      <span class="slot-actions">${useBtn}${buttons}</span>
    </div>`;
  };
  const rest = all.filter((i) => !common.includes(i));
  return `${common.length ? `<h3>常用</h3><div class="option-list">${common.map(row).join("")}</div>` : ""}
    <h3>全部藥品</h3><div class="option-list">${rest.map(row).join("")}</div>`;
}

/** 物資面板（功能 2）：倉庫裡有什麼；點一件物資，再點人（最需要的排最前面）直接使用 */
function inventory() {
  const list = stockList(state);
  if (!list.some((r) => r.item.id === modal.itemId)) modal.itemId = list[0]?.item.id ?? null;
  const stock = list.length
    ? list.map(({ item, count }) => `<div class="option ${item.id === modal.itemId ? "selected" : ""}" data-action="pick-stock" data-id="${item.id}"><span class="option-icon">${item.icon}</span><span class="grow"><b>${item.name}</b></span><b>×${count}</b></div>`).join("")
    : `<div class="empty">倉庫是空的。</div>`;
  const item = getShopItem(modal.itemId);
  const people = item
    ? stockTargets(state, item.id)
        .map(({ s, need, block }) => {
          const tol = Math.min(...needKinds(item).map((k) => doseMult(state, s, k)), 1);
          const tolTag = !block && tol < 1 ? `・<span class="bad">抗藥性：效果 ${Math.round(tol * 100)}%</span>` : "";
          return `<div class="option ${block ? "locked" : ""}" ${block ? `style="opacity:.55" title="${block}"` : `data-action="use-stock" data-id="${s.id}"`}>
          ${rankBadge(s.rank)}<span class="grow">${s.name}<br /><small>理智 ${s.stats.sanity}・${injuryLabel(s)}${block ? `・<span class="bad">${block}</span>` : need > 0 ? "・<span class=\"good\">需要</span>" : ""}${tolTag}</small></span>
          <small>${block ? "" : "點我使用"}</small></div>`;
        })
        .join("")
    : "";
  return `<h3>物資</h3>
    <div class="option-list">${stock}</div>
    ${item ? `<h3>給誰用【${item.name}】？</h3><div style="margin:0 0 8px"><button class="pill primary" data-action="use-stock-all">⚡ 一鍵餵給所有需要的人</button></div><div class="option-list">${people || `<div class="empty">主神空間裡沒有人。</div>`}</div>` : ""}
    ${modal.note ? `<div class="summary" style="margin-top:8px">${modal.note}</div>` : ""}
    <div class="modal-actions"><button data-action="open-shop">🛒 去商店補貨</button></div>`;
}

function shopMarketTab(home, target) {
  const info = marketInfo(state);
  const hasContra = info.slots.some((s) => s.item?.kind === "contraband" && !s.sold);
  const lockedCount = info.slots.filter((s) => s.locked && !s.sold).length;
  const victims = home.filter((s) => s.id !== modal.targetId);
  const victimPicker = hasContra
    ? `<h4 class="chapter-head">狗血黑貨的對象（使用者 = 上面選的人）</h4><div class="option-list">${
        victims.length
          ? victims.map((s) => `<div class="option ${s.id === modal.victimId ? "selected" : ""}" data-action="market-victim" data-id="${s.id}">${rankBadge(s.rank)}<span class="grow">${s.name}</span></div>`).join("")
          : `<div class="empty">沒有其他人可以當對象。</div>`
      }</div>`
    : "";
  const cards = info.slots
    .map((slot) => {
      const item = slot.item;
      if (!item) return `<div class="slot sold"><small>（這格沒有貨）</small></div>`;
      const check = slot.sold ? { ok: false, reason: "已售罄" } : checkMarketBuy(state, slot.index, modal.targetId, { victimId: modal.victimId });
      const world = item.worldId ? `<br /><small>🌐 綁定世界：${getDungeon(item.worldId)?.name ?? item.worldId}${slot.discounted ? " <b class=\"good\">・情報滿格 85 折</b>" : ""}</small>` : "";
      const priceHtml = slot.discounted ? `<s>${item.price}</s> <b class="good">${slot.price}</b> 分` : `${slot.price} 分`;
      return `<div class="slot ${slot.sold ? "sold" : ""} ${slot.locked ? "locked-slot" : ""}">
        <div class="slot-head"><span class="option-icon">${item.icon}</span><span class="grow"><b>${item.name}</b><br /><small>${SHOP_CATEGORY_LABELS[item.category]}・T${item.tier}${item.kind === "gear" ? "・" + SHOP_SLOT_LABELS[item.slot] : ""}</small></span>${slot.locked ? "🔒" : ""}</div>
        <small>${item.desc}</small>${itemFx(item)}${replaceNote(item, target)}${world}
        ${!slot.sold && !check.ok ? `<small class="bad">${check.reason}</small>` : ""}
        <div class="slot-actions">
          <button data-action="market-lock" data-id="${slot.index}" ${slot.sold || (!slot.locked && lockedCount >= info.lockLimit) ? "disabled" : ""} ${!slot.locked && lockedCount >= info.lockLimit && !slot.sold ? `title="已鎖滿 ${info.lockLimit} 格，先解除別格才能鎖這格"` : ""}>${slot.locked ? "🔓 解除鎖定" : "🔒 鎖定"}</button>
          <button class="primary" data-action="market-buy" data-id="${slot.index}" ${check.ok ? "" : "disabled"}>${slot.sold ? "售罄" : priceHtml}</button>
        </div>
      </div>`;
    })
    .join("");
  return `<div class="summary">⏳ 下次自動換貨：<b>${info.daysLeft}</b> 天後（每 ${CONFIG.market.refreshDays} 天；3 特產武防＋2 特產血統＋2 耗材＋1 黑貨，每格限購 1 次）。
    可鎖定 ${info.lockLimit} 格不被洗掉（已鎖 <b>${lockedCount}/${info.lockLimit}</b> 格）。
    <button data-action="market-refresh" ${canAfford(state, info.manualCost) ? "" : "disabled"}>🔄 手動刷新（公庫 ${info.manualCost} 分，同日遞增）</button></div>
    ${victimPicker}
    <div class="slot-grid" style="margin-top:10px">${cards}</div>
    ${target ? "" : ""}`;
}

function shopRelicTab() {
  const r = relicInfo(state);
  const byChapter = [1, 2, 3, 4, 5].map((c) => {
    const items = r.list.filter((x) => x.chapter === c).sort((a, b) => (getDungeon(a.worldId)?.recommendedPower ?? 0) - (getDungeon(b.worldId)?.recommendedPower ?? 0)); // 依世界推薦戰力由低到高（4-E-7）
    return `<h4 class="chapter-head">第 ${c} 章（${items.filter((x) => x.have).length}/${items.length}）</h4><div class="relic-grid">${items
      .map((x) => `<div class="relic ${x.have ? "have" : ""}" title="${x.desc}">${x.icon} <b>${x.name}</b><br /><small>${getDungeon(x.worldId)?.name ?? x.worldId}・${x.kind === "first" ? "首通" : "隱藏房"}</small><br /><small>${x.have ? "+" + (x.powerPct * 100).toFixed(2) + "%" : "？？？"}</small></div>`)
      .join("")}</div>`;
  });
  return `<div class="summary">奇物收集 <b>${r.owned} / ${r.total}</b>・全隊有效戰力加成 <b class="good">+${(r.bonus * 100).toFixed(2)}%</b>（原始 +${(r.raw * 100).toFixed(2)}%，硬封頂 +${r.cap * 100}%）。<br />
    首通每張副本必得「首通奇物」；情報滿格後勾選貪婪探索，通關後有機率打開隱藏房，通過掉「隱藏奇物」（重複則轉為額外積分）。</div>${byChapter.join("")}`;
}

/** 點小人／角色卡：預設打開「人物傳記」；傳記裡可切到管理（強化、突破、鎖定、回收）。墓園的人（modal.dead）只看傳記 */
function detail() {
  if (modal.dead != null) {
    const gb = graveBio(state, modal.dead);
    return gb ? bioCard(gb, null) : `<h3>查無此人</h3>`;
  }
  const who = getSamsarite(state, modal.id);
  if (who) return bioCard(bioOf(state, who), who);
  return `<h3>查無此人</h3><p>這個人已經不在了。</p>`;
}

const SLOT_ICON = { weapon: "", armor: "", accessory: "", bloodline: "" }; // 傳記不用 emoji，欄位名稱本身就夠清楚
const RANK_TITLE = { C: "新人", B: "好手", A: "精英", S: "傳奇" };
const STATUS_TONE = { bad: "bio-chip-bad", good: "bio-chip-good", "": "" };

/** 一段「這個人的故事」：用已有資料拼成幾句，讓他看起來有自己的人生，而不是一串數字 */
function bioStory(b) {
  const parts = [`${b.name}，一位${RANK_TITLE[b.rank] ?? ""}輪迴者，第 ${b.joinedDay} 天被主神召喚進主神空間${b.generation > 1 ? `（第 ${b.generation} 代，生在催熟艙${b.parentNames.length ? `，父母是${b.parentNames.join("與")}` : ""}）` : ""}。`];
  if (b.runs > 0) parts.push(`${b.alive ? "至今" : "一生"}出征 ${b.runs} 場${b.kills > 0 ? `，手上沾過 ${b.kills} 條同伴的命` : ""}。`);
  else parts.push(b.alive ? "還沒有踏進過任何一個副本。" : "沒來得及踏進任何副本。");
  const r = b.relations;
  if (r.partner) parts.push(`${r.partner.status === "soulmate" ? "與" : "心裡裝著"}${r.partner.name}${r.partner.status === "soulmate" ? "是靈魂伴侶" : "，是他的戀人"}。`);
  else if (r.likes[0]) parts.push(`最放在心上的人是${r.likes[0].name}。`);
  if (r.nemeses.length) parts.push(`和${r.nemeses.join("、")}不共戴天。`);
  if (b.children.length) parts.push(`留下了 ${b.children.length} 個孩子。`);
  if (!b.alive) parts.push(`第 ${b.deathDay} 天：${b.cause}。`);
  return parts.join("");
}

/** 每個裝備欄的一行規則（裝備欄旁邊顯示，文字要短） */
const SLOT_RULE = {
  weapon: "只能裝 1 把，買新的會換掉舊的，不能疊加",
  armor: "只能穿 1 件，買新的會換掉舊的，不能疊加",
  accessory: "只能戴 1 件，買新的會換掉舊的，不能疊加",
  bloodline: "血統只能套用一種，不能疊加（新的會覆蓋舊的）",
};

/** 人物檔案頁（功能 5，2026-11 改版）。s 有值 = 還活著；null = 墓園裡的人（只看，附復活入口） */
/** 性格側寫區塊：只顯示事件揭露過的句子與原型名稱，永遠不顯示數字（個性系統 v1a） */
function traitSection(s) {
  const p = traitProfile(s);
  const head = p.archetype ? `<b>${esc(p.archetype)}</b>` : `<span class="muted">尚未看透（再多觀察 ${Math.max(0, p.need - p.seen.length)} 次就能下定論）</span>`;
  const rows = p.seen.length
    ? p.seen.map((e) => `<div class="bio-event"><span class="bio-day">第 ${e.day} 天</span><span>${esc(e.text)}</span></div>`).join("")
    : `<div class="muted">（還沒有觀察到明顯的性格特徵）</div>`;
  return `<section class="bio-sec"><h4>🧠 性格側寫</h4><div>原型：${head}</div><div class="bio-timeline">${rows}</div></section>`;
}

function bioCard(b, s) {
  const rel = b.relations;
  const relRows = [
    rel.partner ? `<div>${rel.partner.status === "soulmate" ? "靈魂伴侶" : "戀人"}：<b>${rel.partner.name}</b></div>` : "",
    rel.likes.length ? `<div>喜歡：${rel.likes.map((x) => `${x.name}（${Math.round(x.love)}）`).join("、")}</div>` : "",
    rel.dislikes.length ? `<div>討厭：${rel.dislikes.map((x) => `${x.name}（${Math.round(x.hate)}）`).join("、")}</div>` : "",
    rel.nemeses.length ? `<div>死敵：<span class="bad">${rel.nemeses.join("、")}</span></div>` : "",
    `<div class="muted">師徒：${rel.mentor ?? "（師徒關係還沒開放）"}</div>`,
  ].filter(Boolean);
  const canMove = s && s.location === "space";
  const gearRows = Object.entries(SHOP_SLOT_LABELS)
    .map(([slot, label]) => {
      const name = b.gear[slot];
      const bound = s?.soulbound?.[slot] ? ` <span class="badge-bound">🔒綁定</span>` : "";
      const move = canMove && name ? `<button class="pill${modal.transfer?.slot === slot ? " active" : ""}" data-action="gear-pick" data-slot="${slot}">卸下並轉給…</button>` : "";
      return `<div class="bio-gear"><div class="bio-gear-main"><span class="bio-gear-slot">${label}</span><b class="${name ? "" : "muted"}">${name ?? "（空）"}</b>${bound}${move}</div><small class="slot-rule">${SLOT_RULE[slot] ?? ""}</small></div>`;
    })
    .join("");
  let transfer = "";
  if (canMove && modal.transfer) {
    const slot = modal.transfer.slot;
    const others = state.samsarites.filter((o) => o.id !== s.id && o.location === "space");
    transfer = `<div class="summary bio-transfer"><b>把${SHOP_SLOT_LABELS[slot]}【${b.gear[slot]}】轉給誰？</b><small>（卸下的人會不開心：心情「不爽」、理智下降；對方已有同欄裝備會互換）</small>
      <div class="option-list">${others.length ? others.map((o) => { const cur = getShopItem(o.gear?.[slot])?.name; return `<div class="option" data-action="gear-give" data-to="${o.id}" data-slot="${slot}">${rankBadge(o.rank)}<span class="grow">${o.name}<br /><small>${cur ? `目前：${cur}（會互換）` : "這欄是空的"}</small></span></div>`; }).join("") : `<div class="empty">空間裡沒有其他人。</div>`}</div>
      <button data-action="gear-cancel">取消</button></div>`;
  }
  const timeline = b.life.length
    ? b.life.map((e) => `<div class="bio-event bio-event-${e.kind}"><span class="bio-day">第 ${e.day} 天</span><span>${e.text}</span></div>`).join("")
    : `<div class="muted">（還沒有故事）</div>`;
  const kids = b.children.length ? b.children.map((c) => `${c.name}${c.alive ? "" : "（已逝）"}`).join("、") : "（沒有）";
  const ach = b.achievements.length ? b.achievements.map((a) => `<span class="bio-ach" title="${a.desc}">${a.name}</span>`).join("") : `<small class="muted">（還沒有成就）</small>`;
  const statuses = b.statuses.map((x) => `<span class="bio-chip ${STATUS_TONE[x.tone] ?? ""}">${x.text}</span>`).join("");
  const revive = b.alive
    ? ""
    : `<div class="summary bio-revive"><b>復活</b><br /><small>使用氪金道具可以讓他回來。道具名稱：—　價格：—（尚未決定）</small><br /><button disabled title="道具與價格還沒決定，尚未開放">使用氪金道具復活（尚未開放）</button></div>`;

  // 活著才有的區塊：成長（強化／突破直接在這裡做）、裝備買賣、操作
  let growth = "";
  let gearActions = "";
  let ops = "";
  if (s) {
    const gain = enhanceGain(s);
    const enh = checkEnhance(state, s.id);
    const brk = checkBreakGene(state, s.id);
    const cap = enhanceCapOf(s);
    const pct = cap ? Math.min(100, Math.round(((s.enhanceCount ?? 0) / cap) * 100)) : 0;
    const home = s.location === "space";
    growth = `<section class="bio-sec sec-mint"><h4>💪 成長</h4>
      <div class="bio-prog"><span>強化 <b>${s.enhanceCount ?? 0}/${cap}</b> 次</span><span class="bar"><i style="width:${pct}%"></i></span><span>基因鎖 <b>第 ${s.geneLock ?? 0} 階</b>／最高 ${maxGeneOf(s)} 階</span></div>
      <small>每次強化：戰力 +${gain.power}、生命 +${gain.hp}、防禦／速度／運氣各 +${gain.defense}（成長倍率 ×${RANKS[s.rank].growthMult}）</small>
      <div class="pill-row">
        <button class="pill primary" data-action="enhance" data-id="${s.id}" ${enh.ok ? "" : "disabled"} title="${enh.ok ? "" : enh.reason}">💪 強化${enh.cost ? `（${enh.cost} 分）` : ""}</button>
        <button class="pill primary" data-action="break-gene" data-id="${s.id}" ${brk.ok ? "" : "disabled"} title="${brk.ok ? "" : brk.reason}">🧬 突破基因鎖${brk.cost ? `（${brk.cost} 分${brk.crystals ? `＋侵蝕結晶 ${brk.crystals}` : ""}）` : ""}</button>
      </div>
      ${enh.ok ? "" : `<small class="muted">強化：${enh.reason}</small>`}${brk.ok ? "" : `<small class="muted">基因鎖：${brk.reason}</small>`}
    </section>`;
    gearActions = `<div class="pill-row">${home ? `<button class="pill primary" data-action="shop-for" data-id="${s.id}">🛒 買道具給他</button>` : `<small class="muted">人在副本或催熟艙，現在不能買東西給他。</small>`}</div>`;
    ops = `<section class="bio-sec"><h4>⚙️ 操作</h4><div class="pill-row">
      <button class="pill" data-action="toggle-lock" data-id="${s.id}">${s.locked ? "🔓 解除鎖定" : "🔒 鎖定（不自動派遣）"}</button>
      <button class="pill" data-action="toggle-follow" data-id="${s.id}">${s.id === state.settings.followId ? "👁️ 取消鎖定視角" : "👁 鎖定視角"}</button>
      <button class="pill danger" data-action="ask-recycle" data-id="${s.id}" ${home ? "" : "disabled"}>♻️ 回收（+${RANKS[s.rank].recycleRefund} 分）</button>
    </div></section>`;
  }
  return `<div class="bio ${b.alive ? "" : "bio-dead"}">
    <div class="bio-head bio-rank-${b.rank}">
      <div class="bio-avatar">${b.name.slice(0, 1)}</div>
      <div class="bio-title"><div class="bio-name">${rankBadge(b.rank)} ${b.name}${b.alive ? "" : "　<small>（已逝）</small>"}<span class="bio-name-tags">${b.tags.map((t) => `<span class="tag-chip tag-${t.rarity}" ${s ? `data-action="codex-open" data-tag="${t.id}" title="點一下到詞條庫看說明"` : `title="${tagTitle(getTag(t.id) ?? t).replace(/"/g, "&quot;")}"`}>${t.rarity}｜${t.name}</span>`).join("")}</span></div>
        <div class="bio-sub">第 ${b.generation} 代・基因鎖 ${b.geneLock} 階・出征 ${b.runs} 場</div></div>
    </div>
    ${statuses ? `<div class="bio-status">${statuses}</div>` : ""}
    <div class="bio-grid">
      <div class="sec-cream"><small>戰力</small><b>${b.power}</b></div><div class="sec-coral"><small>理智</small><b>${Math.round(b.sanity)}</b></div>
      <div class="sec-mint"><small>私房錢</small><b>${b.wallet}</b></div><div class="sec-lav"><small>階級</small><b>${b.rank}</b></div>
    </div>
    <p class="bio-story">${bioStory(b)}</p>
    ${growth}
    <section class="bio-sec sec-cream"><h4>🎒 裝備</h4><div>${gearRows}</div>${transfer}${gearActions}</section>
    ${modal.note ? `<div class="summary">${modal.note}</div>` : ""}
    ${ops}
    <section class="bio-sec"><h4>💞 關係</h4><div class="bio-rel">${relRows.join("")}</div></section>
    ${s ? traitSection(s) : ""}
    <section class="bio-sec"><h4>📜 一生大事記</h4><div class="bio-timeline">${timeline}</div></section>
    <section class="bio-sec"><h4>👶 子女與血脈</h4><div>${b.parentNames.length ? `父母：${b.parentNames.join("、")}<br />` : ""}子女：${kids}</div></section>
    <section class="bio-sec"><h4>🏆 成就</h4><div class="bio-achs">${ach}</div></section>
    ${s ? `<details class="bio-more"><summary>📊 詳細數值（生命／防禦／維持費／標籤效果…）</summary>${statsTable(s)}<h4>人際關係（雙向數字）</h4><div class="rel-list">${relationRows(s)}</div></details>` : ""}
    ${revive}
    ${s ? "" : `<div class="modal-actions"><button data-action="open-settings">↩ 回設定</button></div>`}
  </div>`;
}

/** 詳細數值表（收在檔案頁最下面的折疊區；強化／突破／鎖定／回收已搬到檔案頁各區） */
function statsTable(s) {
  const home = s.location === "space";
  const gene = geneTierOf(s);
  const gain = enhanceGain(s);
  return `<table class="stats">
      <tr><td>狀態</td><td>${s.location === "pod" ? `🍼 催熟艙（還要 ${s.podDaysLeft} 天）` : `${home ? "主神空間" : "副本中"}・${injuryLabel(s)}`}</td></tr>
      ${s.parents ? `<tr><td>家長</td><td>${parentNames(state, s).join("、") || "（已不在世）"}${s.inheritedTags?.length ? `<br /><small>繼承標籤：${s.inheritedTags.map((id) => getTag(id)?.name ?? id).join("、")}</small>` : ""}</td></tr>` : ""}
      ${s.mood || s.vacationDays > 0 || wishesOf(state, s.id).length ? `<tr><td>心情／許願</td><td>${statusExtras(s).replace("<br />", "")}</td></tr>` : ""}
      <tr><td>生命</td><td>${subStat(s, "hp")}（超過 100 的部分幫助養傷；≥ ${CONFIG.combat.hpHalfPenalty} 傷勢戰力懲罰減半）</td></tr>
      <tr><td>戰力</td><td>${effectivePower(s)}（本體 ${s.stats.power + (s.inheritPower ?? 0)} × 基因鎖 ×${gene.powerMult}，再加裝備白值、乘標籤與心情）</td></tr>
      <tr><td>基因鎖</td><td>第 ${s.geneLock ?? 0} 階【${gene.name}】・${s.rank} 級最高第 ${maxGeneOf(s)} 階</td></tr>
      <tr><td>強化</td><td>${s.enhanceCount ?? 0}/${enhanceCapOf(s)} 次・成長倍率 ×${RANKS[s.rank].growthMult}<br /><small>每次：戰力 +${gain.power}、生命 +${gain.hp}、防禦／速度／運氣各 +${gain.defense}</small></td></tr>
      <tr><td>頓悟</td><td>${s.insightCount ?? 0}/${insightCapOf(s)} 次<br /><small>副本通關時每位存活隊員 ${Math.round(CONFIG.insight.chance * 100)}% 機率頓悟（戰力 +${Math.round(CONFIG.insight.gainPower * RANKS[s.rank].growthMult)}、再隨機一項副屬性）</small></td></tr>
      <tr><td>防禦</td><td>${subStat(s, "defense")}（受傷時 ${Math.round(defenseChance(s) * 100)}% 機率少 1 級）</td></tr>
      <tr><td>速度</td><td>${subStat(s, "speed")}（副本戰死時 ${Math.round(speedSaveChance(s) * 100)}% 機率鎖血改致命傷）</td></tr>
      <tr><td>理智</td><td>${s.stats.sanity}</td></tr>
      <tr><td>運氣</td><td>${subStat(s, "luck")}（每點 +${CONFIG.combat.luckReward.perPoint * 100}% 通關積分，看隊伍平均）</td></tr>
      <tr><td>維持費</td><td>${upkeepOf(s, state)} 分 / 天${s.location === "pod" ? "（催熟艙固定費用）" : `（（基因鎖 ${upkeepPartsOf(s, state).gene} + 空間 ${upkeepPartsOf(s, state).space}）×（1 + 階級 ${Math.round(RANKS[s.rank].upkeepPct * 100)}% + 傷勢 ${Math.round(INJURIES[s.injury].upkeepPct * 100)}%））`}</td></tr>
      <tr><td>資歷</td><td>第 ${s.joinedDay} 天加入・出征 ${s.runs} 次</td></tr>
      ${squadRows(s)}
      <tr><td>私房錢</td><td>💰 <b>${s.wallet ?? 0}</b> 分<br /><small>副本結算先抽 ${Math.round(taxRateOf(state) * 100)}% 稅入公庫，其餘由存活隊員平分；他會自己逛街、強化（戰死 ${Math.round(CONFIG.wallet.deathForfeitPct * 100)}% 充公，回收 100% 歸公庫）</small></td></tr>
      <tr><td>裝備</td><td>${Object.entries(SHOP_SLOT_LABELS).map(([slot, label]) => `${label}：${getShopItem(s.gear?.[slot])?.name ?? "（空）"}${s.soulbound?.[slot] ? ' <span class="badge-bound">🔒綁定</span>' : ""}`).join("<br />")}${s.consumables?.length ? `<br />🎒 出征耗材：${s.consumables.map((id) => getShopItem(id)?.name ?? id).join("、")}` : ""}${s.podLockDays > 0 ? `<br />🛏️ 被鎖在私人休眠艙（還要 ${s.podLockDays} 天）` : ""}</td></tr>
      <tr><td>自主購買</td><td class="shop-log">${s.shopLog?.length ? s.shopLog.slice().reverse().map((l) => `第 ${l.day} 天：${l.text}`).join("<br />") : "（還沒有）"}</td></tr>
</table>`;
}

/** 一對關係的文字：等級／狀態、雙向好感、雙向仇恨 */
function relationLine(a, b) {
  const p = pairSummary(state, a, b);
  const label = p.status ? STATUS_LABELS[p.status] : LEVEL_LABELS[p.level];
  const nums = [];
  if (p.loveAB || p.loveBA) nums.push(`好感 ${p.loveAB}／${p.loveBA}`);
  if (p.hateAB || p.hateBA) nums.push(`恨意 ${p.hateAB}／${p.hateBA}`);
  const revenge = p.revenge ? ` <span class="bad">🩸 復仇鎖定</span>` : "";
  return { p, html: `<span class="rel-label">${label}</span>${nums.join("・")}${revenge}` };
}

function relationRows(s) {
  const rows = state.samsarites
    .filter((o) => o.id !== s.id)
    .map((o) => ({ o, ...relationLine(s, o) }))
    .filter(({ p }) => p.level !== "neutral" || p.status || p.loveAB + p.loveBA + p.hateAB + p.hateBA >= 10);
  if (rows.length === 0) return `<div class="empty">還沒有什麼交情或恩怨。</div>`;
  return rows
    .sort((x, y) => relationRank(y.p) - relationRank(x.p))
    .map(({ o, html }) => `<div class="rel-row"><b>${o.name}</b>${html}<small>（我→他／他→我）</small></div>`)
    .join("");
}

const relationRank = (p) => (p.status ? 100 : 0) + Math.max(p.loveAB, p.loveBA, p.hateAB, p.hateBA);

/** 關係總覽：所有有交情或恩怨的配對 */
function relations() {
  const list = state.samsarites;
  const pairs = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const { p, html } = relationLine(list[i], list[j]);
      if (p.level === "neutral" && !p.status && p.loveAB + p.loveBA + p.hateAB + p.hateBA < 10) continue;
      pairs.push({ a: list[i], b: list[j], p, html });
    }
  }
  pairs.sort((x, y) => relationRank(y.p) - relationRank(x.p));
  const body = pairs.length
    ? pairs.map(({ a, b, html }) => `<div class="rel-row"><b>${a.name}</b> ↔ <b>${b.name}</b>${html}</div>`).join("")
    : `<div class="empty">大家還不熟。等他們在主神空間待久一點，八卦就來了。</div>`;
  return `<h3>關係總覽</h3>
    <div class="rel-list">${body}</div>`;
}

/** 批量回收面板：勾選多人一次推進回收爐；隊長、綁定神裝者、副本／催熟艙中的人自動排除 */
function batchRecycle() {
  const picked = new Set(modal.picked ?? []);
  const rows = state.samsarites
    .filter((s) => s.location === "space")
    .map((s) => ({ s, block: recycleBlock(state, s) }))
    .sort((a, b) => (a.block ? 1 : 0) - (b.block ? 1 : 0) || effectivePower(a.s) - effectivePower(b.s));
  const chosen = rows.filter((r) => !r.block && picked.has(r.s.id)).map((r) => r.s);
  const refund = chosen.reduce((sum, s) => sum + RANKS[s.rank].recycleRefund, 0);
  const loss = chosen.length * CONFIG.recycle.sanityLoss;
  const left = state.samsarites.length - chosen.length;
  if (modal.confirm) {
    return `<h3>♻️ 確認批量回收</h3>
      <p>即將把以下 <b>${chosen.length}</b> 人推進回收爐，<span class="bad">他們會永久消失：</span></p>
      <div class="summary">${chosen.map((s) => `${s.rank} ${esc(s.name)}（戰力 ${effectivePower(s)}，+${RANKS[s.rank].recycleRefund} 分）`).join("<br />")}</div>
      <p>總共返還 <b>${refund}</b> 分；剩下的 ${left} 位輪迴者每人理智 <b>-${loss}</b>（每推 1 人 -${CONFIG.recycle.sanityLoss}，累加）。私房錢全歸公庫。</p>
      <div class="modal-actions"><button data-action="br-back">返回修改</button><button class="danger" data-action="br-confirm">確定推進去</button></div>`;
  }
  const list = rows
    .map(({ s, block }) => `<div class="option ${block ? "locked" : picked.has(s.id) ? "selected" : ""}" ${block ? `style="opacity:.5" title="${block}"` : `data-action="br-toggle" data-id="${s.id}"`}>
      ${rankBadge(s.rank)}<span class="grow">${esc(s.name)}<br /><small>戰力 ${effectivePower(s)}・理智 ${s.stats.sanity}・出征 ${s.runs ?? 0} 場${block ? `・<span class="bad">${block}</span>` : ""}</small></span>
      <b>${block ? "" : picked.has(s.id) ? "已選" : `+${RANKS[s.rank].recycleRefund}`}</b></div>`)
    .join("");
  return `<h3>♻️ 批量回收</h3>
    <div class="pill-row" style="margin:0 0 8px"><button class="pill" data-action="br-weakest" data-n="5">最弱 5 人</button><button class="pill" data-action="br-weakest" data-n="10">最弱 10 人</button><button class="pill" data-action="br-rank" data-rank="C">全部 C 級</button><button class="pill" data-action="br-clear">清除</button></div>
    <div class="option-list" style="max-height:46vh;overflow-y:auto">${list || `<div class="empty">主神空間裡沒有人。</div>`}</div>
    <div class="summary" style="margin-top:8px">已選 <b>${chosen.length}</b> 人・返還 <b>${refund}</b> 分・剩下 ${left} 人每人理智 <b>-${loss}</b>${left <= 1 && chosen.length ? `<br /><span class="bad">⚠️ 幾乎推光了，小心空投與破產連鎖。</span>` : ""}</div>
    <div class="modal-actions"><button class="danger" data-action="br-ask" ${chosen.length ? "" : "disabled"}>下一步：確認</button></div>`;
}

function confirmRecycle() {
  const s = getSamsarite(state, modal.id);
  return `<h3>♻️ 主神回收爐</h3>
    <p>確定要把 <b>${s.name}</b> 推進回收爐嗎？<span class="bad">這個人會永久消失。</span></p>
    <p>你會拿到 ${RANKS[s.rank].recycleRefund} 分，並省下之後的維持費；但其他所有輪迴者理智 -${CONFIG.recycle.sanityLoss}。</p>
    <div class="modal-actions">
      <button data-action="open-detail" data-id="${s.id}">算了</button>
      <button class="danger" data-action="confirm-recycle" data-id="${s.id}">推進去</button>
    </div>`;
}

// ───────── 小隊指揮部、先人遺物與空間編年史（4-E-5）─────────

const KIND_ICON = { elope: "💔", counter: "🎣", inferno: "😈", guard: "🛡️", hybrid: "🕊️", rival: "⚔️", boss: "🏆", captain: "👑", coup: "⚔️", snub: "😤", stele: "🪦", birth: "🍼", defect: "🩸", slain: "🗡️", heirloom: "🏺", drama: "🎭" };
const HEIR_KIND = { child: "子嗣", friend: "摯友", other: "" };

/** 角色詳情的「世代／小隊」資訊列：隊長、世代與父母、生死搭檔、天賦、遺物 */
function squadRows(s) {
  const parts = [];
  if (captainOf(state)?.id === s.id) parts.push(`👑 現任隊長（第 ${s.captainNo ?? 1} 任）・帶動【${SQUAD_STYLES[styleOf(state)]?.name ?? ""}】`);
  if ((s.generation ?? 1) > 1) parts.push(`🧬 第 ${s.generation} 代${parentNames(state, s).length ? `（父母：${parentNames(state, s).join("、")}）` : ""}・天賦 +${Math.round((s.talentPct ?? 0) * 100)}%（本體戰力 +${s.inheritPower ?? 0}，上限 ${Math.round(CONFIG.lineage.talentCap * 100)}%）`);
  const partner = getSamsarite(state, s.bondPartnerId);
  if (partner) parts.push(`🤝 生死搭檔：${partner.name}（同隊出征戰力各 +${Math.round(CONFIG.drama.pairPowerPct * 100)}%）`);
  const heir = Object.entries(s.heirloomSlots ?? {}).filter(([slot, v]) => v && s.gear?.[slot]).map(([slot]) => `${SHOP_SLOT_LABELS[slot]}【${getShopItem(s.gear[slot])?.name}】`);
  if (heir.length) parts.push(`🏺 穿著先人遺物：${heir.join("、")}（白值 +${Math.round(CONFIG.lineage.heirloomPct * 100)}%）`);
  return parts.length ? `<tr><td>世代／小隊</td><td>${parts.join("<br />")}</td></tr>` : "";
}

/** 小隊指揮部：指揮（隊長與任命）／遺物庫／編年史／叛逃者 四個分頁 */
function squad() {
  const tab = modal.tab ?? "command";
  const heirs = state.armoryHeirlooms ?? [];
  const rogues = state.rogueBosses ?? [];
  const tabs = [["command", "👑 指揮部"], ["armory", `🏺 遺物庫（${heirs.length}）`], ["chronicle", `📜 空間編年史（${(state.chronicles ?? []).length}）`], ["rogue", `👹 叛逃者（${rogues.length}）`]]
    .map(([id, label]) => `<button data-action="squad-tab" data-id="${id}" class="${tab === id ? "active" : ""}">${label}</button>`)
    .join("");
  const body = { command: squadCommand, armory: squadArmory, chronicle: squadChronicle, rogue: squadRogue }[tab]();
  return `<h3>👑 小隊指揮部</h3><div class="tabs">${tabs}</div>${body}`;
}

/** 五大流派完整效果對照表（指揮部頂部與上崗手冊共用） */
function styleTable() {
  return `<table class="style-table">${Object.values(SQUAD_STYLES)
    .map((st) => {
      const tags = Object.entries(TAG_STYLE).filter(([, m]) => m[st.id]).map(([id]) => getTag(id)?.name).filter(Boolean);
      return `<tr><td><b>${st.icon} ${st.name}</b></td><td>${st.desc}<br /><small class="muted">對應詞條：${tags.join("、") || "（無）"}</small></td></tr>`;
    })
    .join("")}</table>`;
}

function squadCommand() {
  if (!squadUnlocked(state)) return `<div class="empty">首通<b>第 1 章尾王</b>（空間升到 Lv.${CONFIG.squad.unlockSpaceLevel}）後，才能冊封小隊隊長、啟用五大流派。</div>`;
  const cap = captainOf(state);
  const style = styleOf(state) ? SQUAD_STYLES[styleOf(state)] : null;
  const fund = styleOf(state) === "communal" ? `・互助金 <b>${state.squad.communalFund ?? 0}</b> 分` : "";
  const head = cap
    ? `<div class="captain-card">👑 現任隊長：${rankBadge(cap.rank)} <b>${cap.name}</b>（第 ${cap.captainNo ?? 1} 任・⚔️ ${effectivePower(cap)}）<br />
        小隊流派：<span class="style-chip">${style.name}</span>${fund}</div>`
    : `<div class="captain-card">隊長缺位，任命免費。</div>`;
  const rows = squadMembers(state)
    .sort((a, b) => effectivePower(b) - effectivePower(a))
    .map((s) => {
      const cs = candidateStyle(s);
      const isCap = cap?.id === s.id;
      const pv = cap && !isCap ? replacePreview(state, s.id) : null;
      const chk = cap && !isCap ? checkReplace(state, s.id) : null;
      const action = isCap
        ? `<b>現任</b>`
        : !cap
          ? `<button class="primary" data-action="appoint-captain" data-id="${s.id}">任命（免費）</button>`
          : `<button class="danger" data-action="replace-captain" data-id="${s.id}" ${chk.ok ? "" : `disabled title="${chk.reason}"`}>撤換（${chk.cost} 分＋${chk.crystal}🔮）</button>`;
      const snub = pv?.snub.length
        ? `<div class="snub-warning">⚠️ 不服空降：他的戰力（${pv.mine}）不到隊內最強老鳥（${pv.strongest}）的 ${Math.round(CONFIG.squad.snubPowerRatio * 100)}%，${pv.snub.map((o) => o.name).join("、")} 會理智 -${CONFIG.squad.snubSanity}、對他好感 -${CONFIG.squad.snubAffinity}。</div>`
        : "";
      return `<div class="option ${isCap ? "selected" : ""}" style="flex-wrap: wrap">${rankBadge(s.rank)}<span class="grow">${s.name}
          <small>⚔️ ${effectivePower(s)}・🧠 ${s.stats.sanity}・${injuryLabel(s)}</small><br />
          <span class="style-chip">${cs.name}</span>${snub}</span>${action}</div>`;
    })
    .join("");
  const babies = state.samsarites.filter((s) => s.location === "pod");
  const pods = babies.length
    ? `<h4>🍼 催熟艙</h4>` +
      babies
        .map((b) => {
          const cost = speedUpCost(state, b);
          return `<div class="option">${rankBadge(b.rank)}<span class="grow">${b.name}（第 ${b.generation ?? 1} 代）<small>還要 ${b.podDaysLeft} 天</small></span><button data-action="speed-pod" data-id="${b.id}" ${canAfford(state, cost) ? "" : `disabled title="積分不夠"`}>加速出艙（${cost} 分${canAfford(state, cost) ? "" : "，積分不夠"}）</button></div>`;
        })
        .join("")
    : "";
  const duties = `<div class="summary"><b>隊長職責</b>：個人戰力 +${Math.round(CONFIG.squad.captainPowerPct * 100)}%；在隊出征時全隊單房失敗理智損耗 -${CONFIG.squad.captainFailSanityCut}；依<b>性格詞條</b>決定小隊流派（全隊分潤規則與專屬效果）。流派不能直接切換，選人就是選流派。${styleTable()}</div>`;
  const sw = `<p><small>撤換令：花公庫 ${CONFIG.squad.replaceBaseCost} × 空間等級 分＋${CONFIG.squad.replaceCrystal} 顆因果結晶。隊長陣亡時依原流派順延；戰力前兩名差距 &lt; ${Math.round(CONFIG.squad.coupGapPct * 100)}% 且（互相討厭或流派不同）會爆發隊長印記爭奪戰。</small></p>`;
  return `${head}<div class="option-list">${rows}</div>${pods}`;
}

function squadArmory() {
  const list = state.armoryHeirlooms ?? [];
  if (!list.length) return `<div class="empty">還沒有先人遺物。基因鎖 ${CONFIG.lineage.heirloomMinGene} 階以上的老鳥或現任隊長在副本戰死時，身上最高階的武器／防具會刻上履歷收進這裡（最多 ${CONFIG.lineage.heirloomKeep} 件）。</div>`;
  return `<div class="option-list">${list
    .slice()
    .reverse()
    .map((h) => {
      const item = getShopItem(h.itemId);
      const heirs = heirloomHeirs(state, h).slice(0, 4);
      return `<div class="option" style="flex-wrap: wrap"><span class="option-icon">${item?.icon ?? "🏺"}</span><span class="grow"><b>${item?.name ?? h.itemId}</b>（${SHOP_SLOT_LABELS[h.slot]}・白值 +${Math.round(CONFIG.lineage.heirloomPct * 100)}%）
        <br /><small>${h.label}・第 ${h.day} 天入庫</small>
        <div class="heir-row">${heirs.length ? heirs.map(({ s, kind }) => `<button data-action="bestow-heirloom" data-id="${h.id}" data-who="${s.id}">賞賜給 ${s.name}${HEIR_KIND[kind] ? `（${HEIR_KIND[kind]}）` : ""}</button>`).join("") : "<small>空間裡沒有人可以接手</small>"}</div></span></div>`;
    })
    .join("")}</div><p><small>子嗣或好感 ≥ ${CONFIG.lineage.heirloomFriendAffinity} 的摯友穿上遺物會緬懷，理智 +${CONFIG.lineage.heirloomSanity}。賞賜後裝備綁定。</small></p>`;
}

function squadChronicle() {
  const list = state.chronicles ?? [];
  if (!list.length) return `<div class="empty">編年史還是空白的。尾王首通、隊長更迭、元老入碑、二代目誕生、叛徒出走……都會寫在這裡（最多保留最近 ${CONFIG.squad.chronicleMax} 條）。</div>`;
  return `<div class="chronicle">${list
    .slice()
    .reverse()
    .map((c) => `<div class="chronicle-row k-${c.kind}"><span class="day">第 ${c.day} 天</span><span>${KIND_ICON[c.kind] ?? "•"} ${c.text.replace(/\n/g, "<br />")}</span></div>`)
    .join("")}</div>`;
}

function squadRogue() {
  const list = state.rogueBosses ?? [];
  if (!list.length) return `<div class="empty">目前沒有叛逃者。長期被壓榨（對隊長淨好感 ≤ ${CONFIG.lineage.rogueAffinity} 且理智 &lt; ${CONFIG.lineage.rogueSanity}）的人才可能出走；隊長、對隊長有好感者、穿主神賞賜綁定裝者都不會叛逃。</div>`;
  const r = rogueDungeon(state);
  return `<p>叛逃者會在常規副本的最後一房亂入（每場 ${Math.round(CONFIG.lineage.rogueEncounter * 100)}%）。擊敗可追回賞金與機率掉因果結晶；不敵則全員帶傷撤退。目前章節推估戰力約 <b>${r.recommendedPower}</b>。</p>
    <div class="option-list">${list.map((b) => `<div class="option">${rankBadge(b.rank)}<span class="grow">${b.name}<small>第 ${b.day} 天出走・基因鎖 ${b.geneLock} 階・帶走 ${b.wallet} 分</small></span><b>👹 通緝中</b></div>`).join("")}</div>`;
}

/** 英靈碑：名單與目前的全隊戰力加成（只有前 N 名生效） */
function stele() {
  const list = state.memorialStele ?? [];
  const top = CONFIG.stele.topN;
  const rows = list.length
    ? list
        .map(
          (e, i) => `<div class="option ${i < top ? "selected" : ""}">${rankBadge(e.rank)}<span class="grow">${e.name}
            <small>第 ${e.day} 天・${e.cause}</small></span>
            <b>${i < top ? "✅ " : "💤 "}+${Math.round(e.bonus * 100)}%</b></div>`
        )
        .join("")
    : `<div class="empty">還沒有人入碑。</div>`;
  return `<h3>紀念碑</h3>
    <h4>英靈碑 <small>全隊戰力 +${Math.round(steleBonusOf(state) * 100)}%</small></h4>
    <div class="option-list">${rows}</div>
    <h4>陣亡名單 <small>共 ${state.graveyard.length} 人</small></h4>
    <div class="grave-list">${graveRows() || `<div class="empty">還沒有人死。</div>`}</div>`;
}

/** 陣亡名單（新的在上面），點一列看他的一生；設定頁和紀念碑共用 */
function graveRows() {
  return state.graveyard
    .map((g, i) => `<div class="grave-row" data-action="open-grave" data-id="${i}" title="查看他的一生">第 ${g.day} 天・${rankBadge(g.rank)} ${g.name}・${g.cause}${g.killer ? `（兇手：${g.killer}）` : ""} 📖</div>`)
    .reverse()
    .join("");
}

/** 強化（訓練場）：先挑人，再進他的管理頁按強化／突破基因鎖 */
function train() {
  const rows = state.samsarites
    .map((s) => `<div class="option" data-action="view-manage" data-id="${s.id}">${rankBadge(s.rank)}<span class="grow">${s.name}<br /><small>戰力 ${effectivePower(s)}・${injuryLabel(s)}</small></span></div>`)
    .join("");
  return `<h3>訓練場 <small>選一個人強化</small></h3>
    <div class="option-list">${rows || `<div class="empty">空間裡沒有人。</div>`}</div>`;
}

/** 處理衝突後的回覆：麻煩清單開著就寫在清單上，從日誌卡片按的就跳小提示 */
function tensionNote(text, bad) {
  if (modal?.name === "tension") modal.note = bad ? `<span class="bad">${text}</span>` : text;
  else showToast(text.replace(EMOJI_RE, "").trim());
}

/** 麻煩清單（A-3 階段 2）：輪迴者之間的人際摩擦。期限用遊戲日，暫停不消耗；無視或逾期會讓雙方怨氣上升，怨氣爆表就會叛逃、動手、政變或抗命 */
function tensionPanel() {
  const day = currentDay(state);
  const list = pendingTension(state);
  const T = CONFIG.tension;
  const cl = CLIMATE_LEVELS[climateIndex(state)];
  const rows = list
    .map((ev) => {
      const { a, b } = tensionParties(state, ev);
      if (!a || !b) return "";
      const k = getTensionKind(ev.kind);
      const o = tensionOptions(state, ev);
      const left = Math.max(0, ev.deadlineDay - day);
      const lvTxt = ["", "初起", "升級", "一觸即發"][ev.level];
      return `<div class="option tension-card lv${ev.level}">
        <span class="option-icon">${k.icon}</span>
        <span class="grow"><b>${k.name}</b>・${esc(a.name)} × ${esc(b.name)}<br />
          <small>${lvTxt}（第 ${ev.level} 級）・還剩 ${left} 天・怨氣 ${esc(a.name)} ${Math.round(a.grudge ?? 0)}／${esc(b.name)} ${Math.round(b.grudge ?? 0)}</small>
          <div class="tension-actions">
            <button data-action="tension-mediate" data-id="${ev.id}" ${o.mediate.ok ? "" : "disabled"} title="免費；成功率 ${Math.round(o.mediate.chance * 100)}%，失敗只能試一次">調停 ${o.mediate.tried ? "（已試過）" : `${Math.round(o.mediate.chance * 100)}%`}</button>
            <button data-action="tension-comp" data-id="${ev.id}" data-payee="${a.id}" ${o.compensate.ok ? "" : "disabled"} title="花公庫；受補償者怨氣大降，另一方會不平">補償 ${esc(a.name)}（${o.compensate.cost}）</button>
            <button data-action="tension-comp" data-id="${ev.id}" data-payee="${b.id}" ${o.compensate.ok ? "" : "disabled"} title="花公庫；受補償者怨氣大降，另一方會不平">補償 ${esc(b.name)}</button>
            <button data-action="tension-sep" data-id="${ev.id}" data-rest="${a.id}" ${o.separate.ok ? "" : "disabled"} title="讓他放假 ${o.separate.days} 天，這對 ${T.apart.days} 天內不容易再吵">拆開：${esc(a.name)} 放假</button>
            <button data-action="tension-sep" data-id="${ev.id}" data-rest="${b.id}" ${o.separate.ok ? "" : "disabled"}>拆開：${esc(b.name)} 放假</button>
          </div></span></div>`;
    })
    .join("");
  const angry = state.samsarites
    .filter((s) => (s.grudge ?? 0) >= T.warnAt)
    .sort((x, y) => y.grudge - x.grudge)
    .map((s) => `<div class="option"><span class="grow">${esc(s.name)}<small>怨氣 ${Math.round(s.grudge)}${s.grudge >= T.crisisAt ? "・⚠️ 隨時可能叛逃／動手／政變／抗命" : "・過了警戒線"}</small></span></div>`)
    .join("");
  return `<h3>${cl.icon} 麻煩清單 <small>空間氣氛：${cl.name}</small></h3>
    <p class="hint">人越多，吵架越多。不處理的摩擦會升級，雙方怨氣與仇恨一起漲；怨氣 ≥ ${T.crisisAt} 的人每天都有機會出大事。小事（初起）無視也行，但別讓它拖到一觸即發。期限是遊戲內日數，暫停時不會減少。<br />預防：讓合得來的人同隊、選能服眾的隊長（會自動勸架）、戀人／好友不容易吵、必要時讓人放假分開。</p>
    ${modal.note ? `<div class="summary" style="margin-bottom:8px">${modal.note}</div>` : ""}
    <div class="option-list">${rows || `<div class="empty">目前沒有待處理的摩擦。</div>`}</div>
    ${angry ? `<h4 style="margin:10px 0 4px">⚠️ 怨氣偏高的人</h4><div class="option-list">${angry}</div>` : ""}`;
}

/** 強徵私房錢面板：三檔預覽、冷卻、發動結果（手動，沒有自動版） */
function levyPanel() {
  const g = state.levy;
  const day = currentDay(state);
  const cd = Math.max(0, (g?.cooldownUntilDay ?? 0) - day);
  const rows = CONFIG.levy.tiers
    .map((t) => {
      const pv = levyPreview(state, t.id);
      const chk = checkLevy(state, t.id);
      return `<div class="option ${chk.ok ? "" : "locked"}" ${chk.ok ? `data-action="levy" data-id="${t.id}"` : `style="opacity:.55" title="${chk.reason}"`}>
        <span class="option-icon">${t.icon}</span>
        <span class="grow"><b>${t.name}</b>（徵 ${Math.round(t.pct * 100)}%）<br /><small>預估入帳約 ${pv.expected.toLocaleString()}（最多 ${pv.total.toLocaleString()}）・平均拒繳率 ${Math.round(pv.avgRefuse * 100)}%・付款者理智 -${t.sanity}${t.affinity ? `、對隊長好感 -${t.affinity}` : ""}${t.mood ? "・全員不爽 5 天" : ""}・冷卻 ${t.cooldown} 天${chk.ok ? "" : `<br /><span class="bad">${chk.reason}</span>`}</small></span>
        <small>${chk.ok ? "點我發動" : ""}</small></div>`;
    })
    .join("");
  return `<h3>🧧 強徵私房錢 <small>${cd > 0 ? `冷卻中，還要 ${cd} 天` : "可發動"}</small></h3>
    <p class="hint">主神壓榨你，你壓榨輪迴者。每人先保留保命底線，其餘按比例收進公庫（不計入考核營收）。被徵的人可能拒繳：低理智、有戀人護著、穿綁定裝備或對隊長有怨氣的人更容易拒繳，拒繳者對隊長的好感會扣更多，叛逃風險跟著升高。強徵會吃掉輪迴者逛街買裝備、強化的錢。累計 ${g?.count ?? 0} 次、收 ${(g?.collected ?? 0).toLocaleString()} 分、被拒繳 ${g?.refusals ?? 0} 人次。</p>
    <div class="option-list">${rows}</div>
    ${modal.note ? `<div class="summary" style="margin-top:8px">${modal.note}</div>` : ""}`;
}

/** 主神考核面板（A-2）：本期進度、抽成現況、近期紀錄。全自動，只看不用按 */
function kpi() {
  if (!pressureActive(state)) {
    return `<h3>📋 主神考核</h3><div class="empty">空間升到 Lv.${CONFIG.pressure.startLevel} 後，主神才會開始抽成與考核。</div>`;
  }
  const p = state.pressure;
  const st = kpiStatus(state);
  const rows = st
    ? st.items.map((i) => `<div class="option ${i.ok ? "selected" : ""}"><span class="grow">${i.label}<small>目標 ${i.key === "deaths" ? "≤ " : "≥ "}${i.target.toLocaleString()}</small></span><b>${i.ok ? "✅" : "⏳"} ${i.now.toLocaleString()}</b></div>`).join("")
    : `<div class="empty">第一期考核將在 Day ${CONFIG.pressure.startDay} 之後開始。</div>`;
  const mult = titheMultOf(state);
  const hist = (p.history ?? []).slice().reverse().map((h) => `<div class="option"><span class="grow">第 ${h.n} 期（Day ${h.day}）<small>${h.pass ? "達標" : `未達標・罰金 ${h.fine.toLocaleString()}`}</small></span><b>${h.ok}/3</b></div>`).join("");
  return `<h3>📋 主神考核 <small>${st ? `第 ${p.count} 期・剩 ${Math.max(0, st.daysLeft)} 天` : "尚未開始"}</small></h3>
    <div class="option-list">${rows}</div>
    <p class="hint">三項過兩項算達標：理智 +${CONFIG.pressure.passSanity}、下期抽成減半；全過另送 ${CONFIG.pressure.perfectFreeRefresh} 次免費黑市刷新（目前剩 ${p.freeRefresh ?? 0} 次）。未達標：罰金、理智 -${CONFIG.pressure.failSanity}、抽成加課。獎勵不含戰力。全自動結算，不會暫停。</p>
    <p class="hint">主神抽成：公庫超過 ${exemptOf(state).toLocaleString()} 的部分每日按級距抽（目前倍率 ×${mult}）。累計抽成 ${p.titheTotal.toLocaleString()}、罰金 ${p.fineTotal.toLocaleString()}。</p>
    ${hist ? `<div class="option-list">${hist}</div>` : ""}`;
}

function settings() {
  const toggles = Object.entries(PAUSE_EVENTS)
    .map(
      ([key, def]) => `<label class="option"><input type="checkbox" data-pause-key="${key}" ${state.settings.pauseOn[key] ? "checked" : ""} />
        <span class="grow">${def.label}</span></label>`
    )
    .join("");
  const graves = graveRows() || "（還沒有人死）";
  return `<h3>設定</h3>
    ${accountSection()}
    <h3>遊戲</h3>
    <label class="option"><input type="checkbox" data-setting-key="autoPause" ${state.settings.autoPause !== false ? "checked" : ""} />
      <span class="grow"><b>自動暫停（總開關）</b></span></label>
    <h4>自動暫停的事件</h4>
    <div class="option-list">${toggles}</div>
    <h3>死亡名單</h3>
    <div class="summary">${graves}</div>
    <div class="modal-actions">
      <button class="danger" data-action="reset-game">刪除存檔並重新開始</button>
    </div>`;
}

/** 自動小幫手面板（功能 4）：三種模式一鍵切換；想自己調的人展開「進階自訂」才看到全部開關 */
function autoPanel() {
  const cur = currentAutoMode(state);
  const cards = Object.entries(AUTO_MODES)
    .map(([id, m]) => `<div class="option ${cur === id ? "selected" : ""}" data-action="set-auto-mode" data-id="${id}"><span class="option-icon">${m.icon}</span><span class="grow"><b>${m.label}</b>${cur === id ? " ✅" : ""}<br /><small>${m.desc}</small></span></div>`)
    .join("");
  const note = cur === "custom" ? `<p class="warn">目前是自訂組合。</p>` : "";
  const toggles = Object.entries(PAUSE_EVENTS)
    .map(([key, def]) => `<label class="option"><input type="checkbox" data-pause-key="${key}" ${state.settings.pauseOn[key] ? "checked" : ""} /><span class="grow">${def.label}</span></label>`)
    .join("");
  const advanced = modal.advanced
    ? `<div class="summary" style="margin-top:8px">
        <label class="option"><input type="checkbox" id="auto-dispatch" ${state.settings.autoDispatch ? "checked" : ""} /><span class="grow"><b>🤖 自動派遣</b>${autoFeeNote("dispatch", state.settings.autoDispatch)}</span></label>
        <label class="option"><span class="grow"><b>派遣策略</b></span>
          <select id="auto-strategy"><option value="safe" ${state.autoStrategy === "safe" ? "selected" : ""}>穩健</option><option value="balanced" ${(state.autoStrategy ?? "balanced") === "balanced" ? "selected" : ""}>均衡</option><option value="aggressive" ${state.autoStrategy === "aggressive" ? "selected" : ""}>激進</option></select></label>
        <label class="option"><input type="checkbox" id="auto-erosion" ${state.autoErosion ? "checked" : ""} ${erosionUnlocked(state) ? "" : "disabled"} /><span class="grow">自動挑戰侵蝕${erosionUnlocked(state) ? autoFeeNote("erosion", state.autoErosion) : ""}</span></label>
        <label class="option"><input type="checkbox" id="protect-injured" ${state.settings.protect.noInjured ? "checked" : ""} /><span class="grow">禁止自動派遣受傷人員</span></label>
        <label class="option"><input type="checkbox" id="protect-enemies" ${state.settings.protect.noEnemies ? "checked" : ""} /><span class="grow">禁止仇恨／死敵同隊</span></label>
        <h4>自動暫停的事件</h4><div class="option-list">${toggles}</div></div>`
    : "";
  const on = !!state.settings.autoDispatch;
  const master = `<div class="option ${on ? "selected" : ""}" data-action="toggle-auto-dispatch"><span class="option-icon">${on ? "🟢" : "⏹️"}</span><span class="grow"><b>自動派遣：${on ? "開啟中" : "已關閉"}</b><br /><small>${on ? "點一下關閉，之後所有派遣都由你自己下（暫停事件設定不變）。" : "點一下重新開啟自動派遣。"}</small>${autoFeeNote("dispatch", on)}</span></div>`;
  return `<h3>自動小幫手</h3>
    <div class="option-list">${master}${cards}</div>${note}
    <div style="margin-top:8px"><button data-action="toggle-auto-advanced">${modal.advanced ? "▲ 收起進階自訂" : "▼ 進階自訂（展開全部開關）"}</button></div>
    ${advanced}`;
}

/** 自動功能的維護費小字（engine/autoFee.js）：開著又欠費時標紅說明後果 */
function autoFeeNote(id, on) {
  const fee = autoFeeOf(state, id);
  if (!fee) return `<br /><small>目前空間等級免維護費</small>`;
  if (on && autoFeeUnpaid(state, id)) return `<br /><small class="bad">付不出維護費 ${fee} 分：${id === "dispatch" ? "每天最多只派 1 隊" : "今天停擺"}</small>`;
  return `<br /><small>開著時維護費 ${fee} 分／天${id === "build" ? "（公庫超過安全水位才收）" : ""}</small>`;
}

/** 洲際碰撞預警彈窗（4-F-1）：刷出當天與剩餘 1 天；可立即編隊，或稍後處理（逾時主神自動徵召精銳） */
function rivalAlert() {
  const rv = rivalInfo(state);
  if (!rv) return `<h3>⚔️ 洲際碰撞</h3><p>這場碰撞已經處理完了。</p>`;
  const left = rv.pending.deadlineDay - currentDay(state);
  return `<h3>⚔️ 洲際碰撞預警：${rv.squad.icon} ${rv.squad.name}</h3>
    <div class="summary"><b>${rv.squad.intro}</b><br />${rv.squad.desc}<br />
      推薦戰力 <b>${rv.dungeon.recommendedPower}</b>（×${rv.dungeon.rival.rMult.toFixed(2)}${rv.squad.lockedR ? "・硬鎖" : ""}）・基礎獎勵 ${rv.dungeon.reward} 分 ×${rv.squad.rewardMult}<br />
      期限：第 ${rv.pending.deadlineDay} 天前（剩 ${left} 天），逾時主神會自動徵召戰力最高的 ${CONFIG.rival.draftSize} 人迎戰。<br />
      <span class="bad">落敗：公庫 -${Math.round(CONFIG.rival.lossPointsPct * 100)}%（公庫為負不扣）、參戰者重傷＋理智 -${CONFIG.rival.lossSanity}，對隊長怨氣深的人可能跟敵隊私奔。</span>
      ${rv.defectors.length ? `<br /><span class="bad">💔 敵隊裡有 ${rv.defectors.length} 名我方叛逃者：${rv.defectors.map((d) => d.name).join("、")}</span>` : ""}</div>
    <div class="modal-actions"><button class="primary" data-action="open-rival">立即編隊</button></div>`;
}

/** 主神空間基建面板（4-F-3）：5 座永久設施、侵蝕結晶、自動建設與自動挑戰侵蝕開關 */
function facility() {
  const cards = facilityInfo(state)
    .map((f) => {
      const c = f.check;
      const maxed = f.lv >= f.max;
      const bar = `<div class="fac-bar"><div class="fac-fill" style="width:${(f.lv / f.max) * 100}%"></div></div>`;
      const next = maxed
        ? `<small class="good">已滿級</small>`
        : `<small>下一級 <b>${c.pay ?? c.cost}</b> 分${c.crystals ? `＋結晶 <b>${c.crystals}</b>` : ""}</small>`;
      return `<div class="option" style="cursor:default">
        <span class="option-icon">${f.icon}</span>
        <span class="grow"><b>${f.name}</b> <small>Lv.${f.lv} / ${f.max}</small>${bar}${next}${!maxed && !c.ok ? `<br /><small class="bad">${c.reason}</small>` : ""}</span>
        <button class="primary" data-action="upgrade-facility" data-id="${f.id}" ${maxed || !c.ok ? "disabled" : ""}>升級</button>
      </div>`;
    })
    .join("");
  const autoCards = automationInfo(state)
    .map((m) => {
      const c = m.buy;
      const maxed = m.lv >= m.max;
      const status = m.lv === 0 ? "" : m.broken ? `<br /><small class="bad">💥 故障中，要維修才會運作</small>` : m.unpaid ? `<br /><small class="bad">🔌 公庫付不出維護費，今天停擺</small>` : `<br /><small class="good">運作中・維護費 ${m.maint} 分／天</small>`;
      const next = maxed ? `<small class="good">已滿級</small>` : `<small>下一級 <b>${c.cost}</b> 分</small>${!c.ok ? `<br /><small class="bad">${c.reason}</small>` : ""}`;
      const target = m.id === "recruit" && m.lv > 0 ? `<br /><small>名冊目標 <input type="number" min="1" max="${recruitCap(state)}" value="${automationOf(state).recruitTarget}" data-auto-target style="width:3em" />（上限 ${recruitCap(state)}）</small>` : "";
      return `<div class="option" style="cursor:default">
        <span class="option-icon">${m.icon}</span>
        <span class="grow"><b>${m.name}</b> <small>Lv.${m.lv} / ${m.max}</small><br /><small>${m.desc}</small>${status}${target}<br />${next}</span>
        ${m.broken ? `<button data-action="repair-automation" data-id="${m.id}">維修 ${m.repair} 分</button>` : ""}
        <button class="primary" data-action="buy-automation" data-id="${m.id}" ${maxed || !c.ok ? "disabled" : ""}>${m.lv === 0 ? "建造" : "升級"}</button>
      </div>`;
    })
    .join("");
  return `<h3>基建 <small>公庫 ${state.points}・侵蝕結晶 ${state.erosionCrystals ?? 0}</small></h3>
    <div class="option-list">${cards}</div>
    <h3>⚙️ 自動化中樞 <small>要花錢蓋、每天吃維護費、會故障，放著不管遲早壞光</small></h3>
    <div class="option-list">${autoCards}</div>
    <label class="option"><input type="checkbox" data-state-key="autoUpgradeFacilities" ${state.autoUpgradeFacilities ? "checked" : ""} /><span class="grow">自動建設${autoFeeNote("build", state.autoUpgradeFacilities)}</span></label>
    <label class="option"><input type="checkbox" data-state-key="autoErosion" ${state.autoErosion ? "checked" : ""} ${erosionUnlocked(state) ? "" : "disabled"} /><span class="grow">自動挑戰侵蝕${erosionUnlocked(state) ? autoFeeNote("erosion", state.autoErosion) : ""}</span></label>`;
}
const squadStyleHint = () => (state.squad?.style === "communal" ? "<br /><small>🤝 共產互助流：互助金超過軟上限的部分，升級最多可折抵 30% 造價。</small>" : "");

/** 《主神八卦日報》預覽彈窗（4-F-4）：Canvas 圖卡在 renderModal 裡畫 */
function gossip() {
  const cfg = CONFIG.gossip;
  return `<h3>📰 主神八卦日報</h3>
    <div style="text-align:center"><canvas id="gossip-canvas" width="${cfg.width}" height="${cfg.height}" style="width:min(100%,${Math.round(cfg.width / 2)}px);height:auto;border:1px solid #888;border-radius:4px"></canvas></div>
    <div class="summary" style="margin-top:8px">本局種子碼：<b id="gossip-seed">${state.seed ?? "（舊存檔無種子碼）"}</b>${modal?.note ? `　<span class="good">${modal.note}</span>` : ""}</div>
    <div class="modal-actions">
      <button data-action="gossip-copy" ${state.seed == null ? `disabled title="舊存檔無種子碼，無法複製"` : ""}>📋 複製種子碼</button>
      <button class="primary" data-action="gossip-download">💾 下載 PNG 圖卡</button>
    </div>`;
}

function runResult() {
  const r = state.runReports[0];
  if (!r) return `<h3>副本結算</h3><p>沒有待看的結算。</p>`;
  const waiting = state.runReports.length - 1;
  const survivors = r.survivors.length
    ? r.survivors.map((s) => `${s.name}${s.injury > 0 ? `（${INJURIES[s.injury].name}）` : ""}`).join("、")
    : "無";
  const nextSteps = r.success ? "" : (() => {
    const tips = [];
    if (r.survivors.some((s) => s.injury > 0)) tips.push("受傷的人先休養，帶傷出征更容易戰死。");
    tips.push("到祭壇抽新人，湊滿人數戰力更高。");
    tips.push("到訓練場強化隊員，或挑推薦戰力較低的副本。");
    return `<div class="next-steps"><b>接下來可以</b><ul>${tips.map((t) => `<li>${t}</li>`).join("")}</ul></div>`;
  })();
  return `<h3>${r.success ? "🏆 通關" : "💀 失敗"}：${r.dungeonName}</h3>
    <div class="summary">
      通過 ${r.passedCount}/${r.rooms ?? r.results.length} 房・<b class="${r.success ? "good" : "bad"}">+${r.reward} 分</b><br />
      ${r.hidden ? `🔍 貪婪探索：隱藏房 <b class="${r.hidden === "passed" ? "good" : "bad"}">${r.hidden === "passed" ? "闖過了" : "失敗"}</b><br />` : r.greedy ? "🔍 貪婪探索：這次沒有開出隱藏房<br />" : ""}
      ${r.events?.length ? r.events.map((e) => `✨ ${esc(e.line)}<br />`).join("") : ""}
      ${r.relics?.length ? `🏺 奇物：<b class="good">${r.relics.map((x) => `${x.name}（${x.kind === "first" ? "首通" : "隱藏"}${x.dup ? "・已擁有，轉為積分" : ""}）`).join("、")}</b><br />` : ""}
      ${r.levelUp ? `🏛️ <b class="good">主神空間升到 Lv.${r.levelUp}，${r.levelUp > CONFIG.space.chapters ? gateUnlockText(r.levelUp) : `第 ${r.levelUp} 章解鎖`}！</b><br />` : ""}
      ${r.specialReward ? `🎁 特殊獎勵：<b class="good">${r.specialReward}</b>（已永久生效）<br />` : ""}
      ${r.erosion ? `🌌 位面侵蝕 <b>${r.erosion}★</b>${r.erosionCrystals ? `：侵蝕結晶 <b class="good">+${r.erosionCrystals}</b> 顆（持有 ${state.erosionCrystals ?? 0} 顆）` : "（失敗，沒有結晶）"}<br />` : ""}
      ${r.rival ? `⚔️ 洲際碰撞：${r.rival.icon} ${r.rival.name} <b class="${r.rival.win ? "good" : "bad"}">${r.rival.win ? "戰勝" : "落敗"}</b>${r.rival.revolt ? "（肉豬策反）" : ""}${r.rival.notes.length ? `<br />　${r.rival.notes.join("、")}` : ""}<br />` : ""}
      ${r.karma ? `🔮 因果結晶 <b class="good">+${r.karma}</b> 顆（持有 ${state.karmaCrystals ?? 0} 顆）<br />` : ""}
      ${r.insights?.length ? `💡 頓悟：<b class="good">${r.insights.map((i) => `${i.name}（戰力 +${i.power}）`).join("、")}</b><br />` : ""}
      生還：${survivors}<br />
      ${r.deaths.length ? `<br />死亡：<span class="bad">${r.deaths.join("、")}</span>` : ""}
      ${waiting > 0 ? `<br /><small>還有 ${waiting} 場副本結算排隊中</small>` : ""}
    </div>
    ${nextSteps}
    <div class="modal-actions"><button class="primary" data-action="close-run-report">${waiting > 0 ? "下一場" : "知道了"}</button></div>`;
}

/** 進行中（已答應）的許願清單：誰許的、要什麼、期限剩幾天；剩 1 天以內標紅 */
function activeWishList() {
  const day = currentDay(state);
  const rows = (state.wishes ?? [])
    .filter((x) => x.status === "active")
    .map((x) => {
      const who = getSamsarite(state, x.samsariteId);
      const def = getWish(x.kind);
      const isRest = x.mode === "rest";
      const left = isRest ? (who?.vacationDays ?? 0) : x.deadlineDay - day;
      const urgent = !isRest && left <= 1;
      const what = renderTemplate(def.doneDesc, wishVars(state, x));
      const time = isRest ? `放假中，還剩 ${left} 天` : `期限第 ${x.deadlineDay} 天前，還剩 ${Math.max(0, left)} 天`;
      return { left: isRest ? 999 : left, html: `<li class="wish-row${urgent ? " urgent" : ""}"><b>${def.icon} ${esc(who?.name ?? "?")}</b>：${esc(def.name)}<br /><small>${esc(what)}</small><br /><span class="wish-time${urgent ? " bad" : ""}">${urgent ? "⚠️ 快到期！" : "⏳"} ${time}</span></li>` };
    })
    .sort((a, b) => a.left - b.left);
  if (rows.length === 0) return `<p class="muted">目前沒有進行中的許願。</p>`;
  return `<ul class="wish-list">${rows.map((r) => r.html).join("")}</ul>`;
}

function wish() {
  const list = pendingWishes(state);
  const w = list.find((x) => x.id === modal.id) ?? list[0]; // 從卡片點「詳細」會指定是哪一個
  if (!w) return `<h3>🙏 許願</h3><h4>進行中的許願</h4>${activeWishList()}`;
  const s = getSamsarite(state, w.samsariteId);
  const def = getWish(w.kind);
  const vars = wishVars(state, w);
  const check = checkAccept(state, w);
  const left = w.deadlineDay - currentDay(state);
  const home = state.samsarites.filter((s) => s.location === "space");
  const mh = CONFIG.wish.moods.happy;
  const mu = CONFIG.wish.moods.upset;
  return `<h3>${def.icon} ${s.name} 的願望：${def.name}</h3>
    <p>${w.text}</p>
    <div class="summary">
      ${renderTemplate(def.costDesc, vars)}<br />
      完成條件：${renderTemplate(def.doneDesc, vars)}<br />
      期限：第 ${w.deadlineDay} 天前（還剩 ${left} 天，超時算失敗）<br />
      <span class="good">完成 → ${mh.icon} ${mh.label} ${mh.days} 天（隊伍通過率 +${Math.round(mh.passBonus * 100)}%／人）</span><br />
      <span class="bad">拒絕或超時 → ${mu.icon} ${mu.label} ${mu.days} 天（戰力 ${Math.round(mu.powerPct * 100)}%、理智 -${mu.sanityLoss}）</span>
      ${check.ok ? "" : `<br /><span class="bad">現在答應不了：${check.reason}</span>`}
      ${list.length > 1 ? `<br /><small>還有 ${list.length - 1} 個許願排隊中</small>` : ""}
    </div>
    ${statusPanel([s, ...home.filter((x) => x.id !== s.id)].filter((x) => x.location === "space"))}
    <h4>進行中的許願</h4>${activeWishList()}
    <div class="modal-actions">
      <button class="danger" data-action="refuse-wish" data-id="${w.id}">拒絕</button>
      <button class="primary" data-action="accept-wish" data-id="${w.id}" ${check.ok ? "" : "disabled"}>答應</button>
    </div>`;
}

function godEvent() {
  const ev = pendingGodEvent(state);
  if (!ev) {
    const m = activeMission(state);
    if (!m) return `<h3>👁 主神搞事</h3><p>主神暫時沒有新花樣。</p>`;
    const s = getSamsarite(state, m.samsariteId);
    return `<h3>🚨 突襲任務進行中</h3>
      <div class="summary">
        對象：${s.name}<br />
        目標：通關「${getDungeon(m.dungeonId).name}」<br />
        期限：第 ${m.deadlineDay} 天前（還剩 ${m.deadlineDay - currentDay(state)} 天）<br />
        <span class="good">完成 → +${m.reward} 分，${s.name} 高興</span><br />
        <span class="bad">逾期 → 扣 ${m.penalty ?? CONFIG.godEvent.kinds.raid.penaltyPoints} 分，${s.name} 不爽</span>
      </div>`;
  }
  const def = getGodEvent(ev.kind);
  const vars = godVars(state, ev);
  const check = checkResolve(state);
  const left = ev.deadlineDay - currentDay(state);
  return `<h3>${def.icon} 主神搞事：${def.name}</h3>
    <p>${ev.text}</p>
    <div class="summary">
      ${renderTemplate(def.acceptDesc, vars)}<br />
      ${renderTemplate(def.payDesc, vars)}<br />
      <span class="bad">${left} 天內沒回覆 → ${renderTemplate(def.ignoreDesc, vars)}</span>
      ${check.ok ? "" : `<br /><span class="bad">現在花不起積分化解：${check.reason}</span>`}
    </div>
    ${statusPanel(state.samsarites.filter((x) => x.location === "space"))}
    <div class="modal-actions">
      <button class="danger" data-action="accept-god">${ev.mode === "raid" ? "接下任務" : "照辦"}</button>
      <button class="primary" data-action="resolve-god" ${check.ok ? "" : "disabled"}>花 ${vars.cost} 分化解</button>
    </div>`;
}

/** 新任主神上崗手冊：雙分頁（🌱 新手上崗教學〔預設〕／💼 進階社畜手冊），文字保持精簡直白（4-E-8 收尾） */
const GUIDE_PAGES = {
  newbie: [
    ["1. 🌌 你是誰？怎麼贏？", "你是「主神空間」的新任主管！目標是**招募輪迴者、派去幻想世界闖關賺積分**，培養神級強者擊敗各章尾王升級空間，順便吃瓜看他們談戀愛或內鬥。"],
    ["2. ⚔️ 第一步：派人打工", "按**【派遣】**（手機在下方「派遣」分頁，電腦版也可以點空島上的傳送門），挑一個推薦戰力與隊伍相當的世界，勾選健康隊員送進去，他們就會自動戰鬥並帶回積分與戰利品。"],
    ["3. 💰 第二步：收稅與逛街", "獎金會按稅率分給**「主神公庫」與「隊員私房錢」**。隊員每晚會自己花私房錢買藥換裝；公庫則用來**抽卡招募新人、付維持費，或買神裝賞賜愛將**。"],
    ["4. 🧬 第三步：開鎖推尾王", "隊員換上好裝、解開**「基因鎖」**戰力暴漲後，即可挑戰章節**【尾王關卡】**！首通尾王就能升級主神空間，解鎖新章節、更高階的商品與小隊隊長。"],
    ["5. ⏯️ 第四步：控場與掛機", "按鍵盤 **`Space`（空白鍵）或上方的暫停鈕可隨時暫停／繼續**，上方也能調倍速。想掛機就按**【自動】**（手機在「功能」的「管理」裡）打開自動小幫手、開啟自動派遣，你只需在主神事件或定期強制大考時出手決策！"],
  ],
  advanced: [
    ["🛡️ 保護心血愛將不暴斃", "點小人打開人物檔案，按**「🔒 鎖定（不自動派遣）」**就不會亂跑送頭；公庫賞賜裝備自帶靈魂綁定（加理智且不被亂換），黑市有時會賣**替死道具**（例如護身玉符）可以保命。"],
    ["🩸 應對血腥／強制大考", "看到強制任務倒數時，**先把主力鎖起來養傷補狀態**，在倒數歸零前手動派最強 4 人輾壓；千萬別拖到超時讓系統硬抓人上陣。"],
    ["⚖️ 稅率微操與赤字抵債", "全隊快發瘋時**調低稅率（`<=30%`）每日回理智**，記得之後調回來！若公庫不幸負債，系統結算會臨時抽 75% 稅優先幫你還債。"],
    ["👑 隊長五大流派（Lv.2）", "任命隊長會依其性格決定全隊分錢與作戰畫風（共產互助、羈絆擋刀、養殖吸血、菁英強攻、傭兵發財）；隊長死後若雙強不合還會爆發**奪權政變**！"],
    ["🍉 黑市、生娃與叛逃", "黑市每 3 天刷新禁忌猛貨；高好感伴侶會孕育**高天賦二代子嗣**；但若把隊員壓榨到恨透隊長且精神崩潰，小心他**叛逃變成副本野生 Boss**！"],
  ],
};
// 「系統說明」頁：各面板拿掉的說明文字都集中在這裡（數字讀 CONFIG，改設定不用回來改文案）
GUIDE_PAGES.rules = [
  ["派遣與任務榜", () => `任務榜 ${CONFIG.board.slots} 槽，每 ${CONFIG.board.rotateDays} 天輪換，每槽帶一個**突變詞綴**（吊橋效應、斷電黑夜、分贓誘惑、血月狂躁、濃霧走散、風平浪靜）。尾王常駐，要先把該章常規關累計通關 ${CONFIG.bossGate.requiredClears} 次。**首次開荒**傷勢較重，首通多拿 ${Math.round(CONFIG.dungeon.firstClearBonusPct * 100)}% 獎勵與一件首通奇物；尾王首通讓主神空間升級。通關率是樂觀估計，沒算途中有人受傷戰死；帶傷出征死亡率更高。隊內有仇人，每個房間都可能先打起來。`],
  ["貪婪探索與位面侵蝕", () => `副本**情報滿格**後可勾選貪婪探索：通關最後一房後有 ${Math.round(CONFIG.relic.greedyChance * 100)}% 機率追加一間 R×${CONFIG.relic.hiddenRMult} 的高危隱藏房，通過掉隱藏奇物。空間 Lv.${CONFIG.erosion.unlockSpaceLevel} 後，已首通的世界可選 1★～10★ **位面侵蝕**：推薦戰力 ×1.45^k、積分 ×1.32^k、成功掉 k 顆侵蝕結晶（不計入尾王守門次數）。第 5 章通關後空間停在 Lv.${CONFIG.space.chapters}，再往上要打第 5 章一般世界的侵蝕星級：${CONFIG.space.erosionGates.map((g) => `${g.need ? `任 ${g.need} 個` : "全部"}通關 **${g.star}★** 升 Lv.${g.level}（${gateUnlockText(g.level)}）`).join("；")}。新的基因鎖階只有 S 級能突破，要侵蝕結晶。升到 Lv.${CONFIG.ending.finale.spaceLevel}、第 ${CONFIG.ending.finale.openDay} 天起，用 **${CONFIG.ending.finale.star}★** 以上侵蝕打贏尾王【${getDungeon(CONFIG.ending.finale.dungeonId).name}】就是**主線結局**（不給戰力，遊戲可以繼續）。`],
  ["抽卡", () => `${CONFIG.gacha.pools.length} 個卡池依空間等級解鎖，每 ${CONFIG.gacha.resetDays} 天重置「本週抽數」與漲價，保底計數不會重置。每週另有一套**主題**（成就的標籤套裝輪流上），抽卡時那三個標籤的抽選權重 ×${CONFIG.tags.themeWeightMult}。積分不夠可向主神借，最多借到 ${debtLimitOf(state)} 分。神級池每抽消耗 1 顆**因果結晶**；超神級池（空間 Lv.7）每抽消耗 ${gachaPoolOf("super").erosion} 顆**侵蝕結晶**。`],
  ["商店與物資", () => `公庫買裝備＝**賞賜**：綁定（自己逛街時不會被換掉）且理智 +${CONFIG.wallet.giftSanity}。輪迴者也會用私房錢自己逛街。商店階級看章節進度：打通第 N 章尾王，開 Tier N+1；空間 Lv.6 開 Tier 7、Lv.7 開 Tier 8（最高；黑市最高只進到 Tier ${CONFIG.market.topTier}）。常駐商店賣制式武防、血統與常備藥；藥品買進**物資倉庫**，到物資面板點物資再點人使用，最缺的人排最前面。世界特產、出征耗材、黑貨只在 8 格黑市，每 3 天換貨。`],
  ["基建", () => `基建是全隊永久加成，升一次永遠有效。高階等級要侵蝕結晶（打位面侵蝕才掉）。**自動建設**：每天結算時公庫高於 ${CONFIG.facility.safeWaterPerLevel} × 空間等級才動用超出的部分，優先升最便宜的。**自動挑戰侵蝕**：主線卡關或全通後，改打已通關世界的侵蝕星級；有升級條件沒達成時，先打還沒過關的第 5 章世界。`],
  ["自動功能維護費", () => `**自動派遣、自動建設、自動挑戰侵蝕**開著時，每天各收一次維護費（公庫），空間 Lv.1 免費。依空間等級：${[["派遣", "dispatch"], ["建設", "build"], ["侵蝕", "erosion"]].map(([n, k]) => `${n} ${CONFIG.autoFee[k].map((v, i) => [v, i + 1]).filter(([v]) => v > 0).map(([v, lv]) => `Lv.${lv} ${v}`).join("／")}`).join("；")}（分／天）。自動建設只在公庫高於安全水位（當天會動工）時才收。付不出來不會借債：自動派遣降為每天最多 ${CONFIG.autoFee.brokeMaxTeams} 隊，自動挑戰侵蝕當天停擺。主神強制任務的自動處理不受影響。`],
  ["自動派遣策略", () => `穩健＝通關率 85%、每天 1 隊、留 2 人在家、不派傷員；均衡＝75%／2 隊／留 1 人／可接受輕傷；激進＝60%／不限隊數／不留人／受傷也派。空間 Lv.1 新手期的均衡放寬到通關率 60%。勾了「禁止自動派遣受傷人員」時，任何策略都不派傷員。`],
  ["英靈碑與小隊", () => `基因鎖 ${CONFIG.stele.minGene} 階以上或出征滿 ${CONFIG.stele.minRuns} 場的人，戰死在副本或被主神抹殺會入碑；碑上加成最高的前 ${CONFIG.stele.topN} 名生效。隊長個人戰力 +${Math.round(CONFIG.squad.captainPowerPct * 100)}%，**流派由隊長的性格詞條決定**，不能直接切換。撤換令要花公庫與因果結晶。隊長陣亡時依原流派順延；戰力前兩名太接近且互相討厭會爆發爭奪戰。陣亡名單人數不限，但只有最近 ${CONFIG.graveyard.fullBios} 位保留完整傳記，更早的只留摘要。`],
  ["登入與雲端存檔", () => `用 Google 登入後，存檔會自動同步到雲端（最快每 ${CLOUD.saveIntervalMs / 60000} 分鐘一次），換裝置登入同一個帳號就能繼續玩。訪客模式的存檔只留在這台裝置。第一次登入時，如果雲端與這台裝置都有存檔，遊戲會問你要用哪一份，**不會自己覆蓋**。切到別的分頁或縮小視窗時會馬上補傳；直接關掉頁面時最後一段可能來不及上傳，下次在這台裝置打開會自動補傳（換裝置玩之前，先切走畫面一下再關比較保險）。同一台裝置開兩個分頁時，只有最後開的那個能玩。到設定可以按「立即同步」或登出。`],
  ["排行榜", () => `四個榜單：**空間等級**、**副本通關**（每個通關過的副本 1 分，再加上它打過的最高侵蝕星級，所以通關 3★ 比只通關 1★ 的人高；重打不重複算）、**最強輪迴者**（歷來最高戰力的一位）、**最長壽輪迴者**（存活天數最長的一位）。每項都記錄歷來最高，重開新局不會洗掉。名次變化是跟昨天比。榜上只顯示匿名代號，不會公開你的 Google 名稱和頭像。想隱藏自己，到設定勾「不上排行榜」。`],
  ["暫停與自動暫停", () => `設定裡的「自動暫停」總開關開著時，派遣、抽卡、許願、主神事件、小隊指揮部的視窗開著會自動暫停，關窗後恢復原本的播放狀態與倍速。`],
  ["關係", () => `一起出戰的單房通過率加成（全隊上限 ±${Math.round(CONFIG.relations.bonusCap * 100)}%）：${Object.entries(CONFIG.relations.passBonus).map(([k, v]) => `${LEVEL_LABELS[k]} ${v > 0 ? "+" : ""}${Math.round(v * 100)}%`).join("・")}。關係總覽的數字是「甲→乙／乙→甲」的好感與仇恨。`],
];
/** 侵蝕升級關卡解鎖了什麼（數字全部讀 CONFIG） */
function gateUnlockText(level) {
  const gene = CONFIG.gene.tiers.findIndex((t) => t.spaceLevel === level);
  const tier = Object.keys(CONFIG.shopTierSpaceLevel).find((t) => CONFIG.shopTierSpaceLevel[t] === level);
  const pool = CONFIG.gacha.pools.find((p) => p.spaceLevel === level);
  const finale = CONFIG.ending.finale.spaceLevel === level ? "主線最終戰" : "";
  return [`基因鎖第 ${gene} 階`, `商店 Tier ${tier}`, pool ? pool.name : "", finale].filter(Boolean).join("、") + "解鎖";
}
const md = (t) => t.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`(.+?)`/g, "<code>$1</code>");

function guide() {
  const tab = modal?.tab ?? "newbie";
  const tabs = [["newbie", "新手上崗"], ["advanced", "進階手冊"], ["rules", "系統說明"]]
    .map(([id, label]) => `<button data-action="guide-tab" data-id="${id}" class="${tab === id ? "active" : ""}">${label}</button>`)
    .join("");
  return `<h3>❓ 新任主神上崗手冊</h3>
    <div class="tabs">${tabs}</div>
    ${GUIDE_PAGES[tab].map(([title, body]) => `<div class="guide-card"><h4>${title}</h4>${md(typeof body === "function" ? body() : body)}</div>`).join("")}
    <div class="modal-actions"><button class="primary" data-action="close-modal">我知道了，開始上班</button></div>`;
}

function gameOver() {
  const r = state.ending?.result;
  const reason = r?.type === "debt" ? "公庫觸底、債務壓到破產線，主神的耐心用完了。" : "手下沒有任何輪迴者，連最便宜的抽卡都付不起。";
  const rows = (r?.items ?? []).map((it) => `<tr><td>${esc(it.label)}（${esc(it.value)}）</td><td><b>+${esc(it.points)}</b></td></tr>`).join("");
  return `<h3>🕳️ 你被主神換掉了</h3>
    <p>${reason}撐了 ${currentDay(state)} 天，送走了 ${state.graveyard.length} 個人。</p>
    ${r ? `<p>結局評分：<b>${esc(r.total)}</b>・稱號「${esc(r.title)}」</p>
    <table class="stats"><tbody>${rows}</tbody></table>` : ""}
    <div class="modal-actions"><button class="primary" data-action="reset-game">重新開始</button></div>`;
}

function finaleModal() {
  const f = state.ending.finale;
  const boss = getDungeon(CONFIG.ending.finale.dungeonId);
  return `<h3>🌌 主線結局</h3>
    <p>第 ${f.day} 天，${f.party.map(esc).join("、")} 打穿了侵蝕 ${f.star}★ 的【${boss.name}】。</p>
    <p>初代系統主宰的座位空了下來。純白的核心安靜了很久，然後彈出一行新公告：「主管職缺已由現任人員遞補。」</p>
    <p>所有人一起看向你。明天的維持費照扣，任務榜照常輪換。</p>
    <p class="muted">主線到此完結。遊戲可以繼續經營，結局不會附帶任何戰力加成。</p>
    <div class="modal-actions"><button class="primary" data-action="close-modal">回去上班</button></div>`;
}

// ───────── 雲端：面板、同步、封面 ─────────

const localSummary = () => ({ day: currentDay(state), roster: state.samsarites.length });
const hasLocalProgress = () => currentDay(state) > 1 || state.totalSpent > 0;
const timeText = (ms) => new Date(ms).toLocaleString("zh-TW", { hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

let toastTimer = null;
function showToast(text) {
  const el = $("toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4500);
}

function renderCover() {
  const el = $("cover");
  el.style.display = coverOpen ? "flex" : "none";
  if (coverOpen) el.innerHTML = coverHtml({ loading: coverLoading, available: account.available, loginReady: account.loginReady, board: CLOUD.defaultBoard, boardData: coverBoard });
}
let coverLoading = true;

async function loadBoard() {
  lb.loading = true;
  render();
  const requested = lb.board;
  const data = await cloud.fetchBoard(requested);
  if (lb.board !== requested) return; // 玩家已經切到別的榜單
  lb.data = data;
  lb.loading = false;
  render();
}

function leaderboardPanel() {
  return leaderboardHtml({ board: lb.board, data: lb.data, loading: lb.loading, available: account.available, loggedIn: Boolean(account.user), hidden: Boolean(account.user?.hidden) });
}

const SYNC_TEXT = { idle: "尚未同步（下次自動存檔時上傳）", syncing: "同步中…", error: "同步失敗，稍後會自動重試", conflict: "雲端存檔有衝突，請按「立即同步」處理" };
function accountSection() {
  if (!account.available) return `<h3>帳號</h3><p>這個版本還沒有連上雲端，存檔只留在這台裝置。</p>`;
  if (!account.user) return `<h3>帳號</h3><p>訪客模式：存檔只留在這台裝置。</p>${account.loginReady ? `<div class="modal-actions" style="justify-content:flex-start"><a class="g-btn" href="${cloud.LOGIN_URL}">使用 Google 登入</a></div>` : `<p>Google 登入還在設定中。</p>`}`;
  const u = account.user;
  const status = syncer.status === "ok" && syncer.lastOkAt ? `已同步（${timeText(syncer.lastOkAt)}）` : SYNC_TEXT[syncer.status] ?? SYNC_TEXT.idle;
  return `<h3>帳號</h3>
    <div class="option-list"><div class="option" style="cursor:default" data-keep-emoji>${typeof u.picture === "string" && u.picture.startsWith("https://") ? `<img class="lb-avatar" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer" />` : ""}<span class="grow"><b>${esc(u.name)}</b><br /><small>${status}</small></span></div>
    <label class="option"><input type="checkbox" id="lb-hidden" ${u.hidden ? "checked" : ""} /><span class="grow">不上排行榜</span></label></div>
    <div class="modal-actions" style="justify-content:flex-start"><button data-action="sync-now">立即同步</button><button data-action="do-logout">登出</button></div>`;
}

/** 本機存檔與雲端存檔對不上時，由玩家決定（絕不自己覆蓋） */
function syncChoice() {
  const c = modal.cloud;
  const l = localSummary();
  const line = (label, s) => `<div class="option" style="cursor:default"><span class="grow"><b>${label}</b></span><small>第 ${s.day} 天・${s.roster} 位輪迴者${s.updatedAt ? `・${timeText(s.updatedAt)}` : ""}</small></div>`;
  if (modal.reason === "offer-upload") {
    return `<h3>要把這台裝置的存檔上傳到雲端嗎？</h3>
      <div class="option-list">${line("這台裝置", l)}</div>
      <div class="modal-actions"><button data-action="sync-skip">先不要</button><button class="primary" data-action="sync-upload">上傳</button></div>`;
  }
  return `<h3>${modal.reason === "cloud-newer" ? "雲端存檔比這台裝置新" : "雲端已經有一份存檔"}</h3>
    <div class="option-list">${c ? line("雲端", c) : ""}${line("這台裝置", l)}</div>
    <div class="modal-actions"><button data-action="sync-skip">先不同步</button><button class="danger" data-action="sync-upload">用這台裝置覆蓋雲端</button><button class="primary" data-action="sync-load">載入雲端存檔</button></div>`;
}

async function openSyncChoice(reason) {
  if (modal) {
    showToast("雲端存檔有衝突，請到「設定」按「立即同步」處理");
    return;
  }
  const r = await cloud.fetchCloudSave(false);
  let summary = null;
  if (r.ok && r.save) {
    try {
      const s = deserialize(r.save.data);
      summary = { day: currentDay(s), roster: s.samsarites.length, updatedAt: r.save.updatedAt };
    } catch {
      /* 雲端存檔讀不懂：只顯示本機那邊 */
    }
  }
  modal = { name: "syncChoice", reason, cloud: summary, forced: true };
  afterChange();
}

/** 把雲端存檔寫進本機並重新載入頁面（最單純，不用處理畫面上殘留的舊小人） */
async function adoptCloudSave() {
  const r = await cloud.fetchCloudSave(false);
  if (!r.ok || !r.save) {
    showToast("讀取雲端存檔失敗，請重新整理再試");
    return;
  }
  try {
    deserialize(r.save.data); // 先確認讀得懂，免得壞檔蓋掉本機
    localStorage.setItem(SAVE_KEY, r.save.data);
    cloud.setMeta(account.user.id, r.save.updatedAt, cloud.fingerprint(r.save.data));
    reloading = true;
    location.reload();
  } catch {
    showToast("雲端存檔格式不對，已保留這台裝置的存檔");
  }
}

/** 開遊戲（或剛登入）時比對本機與雲端存檔 */
async function startupSync() {
  const user = account.user;
  const res = await cloud.fetchCloudSave(true);
  if (!res.ok) return; // 後端暫時有問題：之後存檔時會再試
  let exists = false;
  try {
    exists = localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    /* 沒有 localStorage 就當作沒有本機存檔 */
  }
  let meta = cloud.getMeta();
  // 上次關頁前傳出去、沒收到回覆的那一份：認回來，不要當成「別台裝置更新過」
  if (res.save && meta?.uid === user.id && meta.base !== res.save.updatedAt && (await cloud.adoptOwnUpload(user.id))) meta = cloud.getMeta();
  const plan = planSync({ userId: user.id, local: { exists, hasProgress: hasLocalProgress() }, cloud: res.save, meta });
  if (plan.action === "adopt-cloud") {
    syncer.blocked = true; // 萬一載入失敗，也不能把這局空白的遊戲傳上去
    await adoptCloudSave();
  } else if (plan.action === "offer-upload" || plan.action === "conflict") {
    syncer.blocked = true; // 玩家決定之前不自動上傳
    await openSyncChoice(plan.action === "offer-upload" ? "offer-upload" : plan.reason);
  } else if (res.save && meta?.fp && cloud.fingerprint(localStorage.getItem(SAVE_KEY) ?? "") !== meta.fp) {
    saveGame(); // 雲端版本沒被別人動過，但本機有上次沒傳上去的進度：現在補傳
  }
}

/** 開機流程：先問後端有沒有登入，再決定要不要顯示封面，最後才讓遊戲開始跑 */
async function boot() {
  coverLoading = true;
  renderCover();
  const params = new URLSearchParams(location.search);
  const loginResult = params.get("login");
  if (loginResult) history.replaceState(null, "", location.pathname);
  try {
    account = await cloud.loadMe();
    if (account.user) {
      cloud.setGuest(false);
      coverOpen = false;
      if (loginResult === "ok") showToast(`歡迎回來，${account.user.name}`);
      await startupSync();
    } else if (cloud.isGuest() && !loginResult) {
      coverOpen = false;
    } else {
      if (account.available) coverBoard = await cloud.fetchBoard(CLOUD.defaultBoard);
      if (loginResult === "failed") showToast("登入失敗，請再試一次");
      else if (loginResult === "cancelled") showToast("已取消登入");
    }
  } catch {
    coverOpen = false; // 雲端流程出任何問題都不能擋住遊戲
  } finally {
    coverLoading = false;
    renderCover();
    afterChange();
  }
}

// ───────── 玩家操作 ─────────

const actions = {
  "cover-guest"() {
    cloud.setGuest(true);
    coverOpen = false;
    renderCover();
  },
  "open-leaderboard"() {
    modal = { name: "leaderboard" };
    loadBoard();
  },
  "lb-tab"(el) {
    lb.board = el.dataset.id;
    lb.data = null;
    loadBoard();
  },
  "sync-upload"() {
    modal = null;
    syncer.blocked = false;
    saveGame();
    syncer.pushNow({ force: true }).then((ok) => {
      showToast(ok ? "已上傳到雲端" : "上傳失敗，稍後會自動重試");
      afterChange();
    });
  },
  "sync-load"() {
    adoptCloudSave();
  },
  "sync-skip"() {
    modal = null;
    syncer.blocked = true;
    showToast("這次先不同步，之後可以到「設定」按「立即同步」");
  },
  "sync-now"() {
    if (syncer.blocked) {
      modal = null;
      openSyncChoice("cloud-newer");
      return;
    }
    saveGame();
    syncer.pushNow().then(() => afterChange());
  },
  "do-logout"() {
    saveGame();
    cloud.logout().then(() => {
      reloading = true; // 已登出：關頁時不要再存檔上傳
      syncer.stop();
      cloud.clearMeta();
      cloud.setGuest(false);
      location.reload();
    });
  },
  "toggle-more"() {
    $("more-menu").hidden = !$("more-menu").hidden;
  },
  "toggle-pause"() {
    state.settings.paused = !state.settings.paused;
    bannerText = "";
  },
  "codex-open"(el) {
    // 點檔案頁上的某個詞條：開詞條庫並標出那個詞條（檔案頁開著時，這個小人的詞條會自動置頂）
    codex.open({ tagId: el.dataset.tag || null });
  },
  "log-filter"(el) {
    logFilter = el.dataset.id;
  },
  "feed-person"(el) {
    const id = Number(el.dataset.id);
    peekId = peekId === id ? null : id;
  },
  "feed-toggle"(el) {
    const { key } = el.dataset;
    if (!feedOpen.delete(key)) feedOpen.add(key);
    feedOpenVersion++;
  },
  "set-speed"(el) {
    state.settings.speed = Number(el.dataset.value);
  },
  "cycle-speed"() {
    state.settings.speed = CONFIG.speeds[(CONFIG.speeds.indexOf(state.settings.speed) + 1) % CONFIG.speeds.length];
  },
  "open-dispatch"() {
    dispatchHint = "";
    modal = { name: "dispatch" };
  },
  "open-mandatory"() {
    dispatchHint = "";
    dispatchPick.dungeonId = MANDATORY_ID; // 直接跳到強制任務的派遣畫面
    dispatchPick.slotId = null;
    modal = { name: "dispatch" };
  },
  "open-rival"() {
    dispatchHint = "";
    dispatchPick.dungeonId = RIVAL_ID; // 直接跳到洲際碰撞的派遣畫面（4-F-1）
    dispatchPick.slotId = null;
    modal = { name: "dispatch" };
  },
  "open-facility"() {
    modal = { name: "facility" };
  },
  "upgrade-facility"(el) {
    const r = upgradeFacility(state, el.dataset.id);
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "buy-automation"(el) {
    const r = buyAutomation(state, el.dataset.id);
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "repair-automation"(el) {
    const r = repairModule(state, el.dataset.id);
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "open-gossip"() {
    modal = { name: "gossip", note: "" };
  },
  async "gossip-download"() {
    const ok = await downloadGossipPng($("gossip-canvas"), `主神八卦日報_第${currentDay(state)}天_${state.seed ?? "seed"}.png`);
    if (modal?.name === "gossip") modal.note = ok ? "✅ 已下載 PNG 圖卡" : "❌ 匯出失敗（瀏覽器不支援？）";
    renderModal();
  },
  async "gossip-copy"() {
    if (state.seed == null) { // #33：舊存檔沒有種子碼，不要複製空字串還說成功
      if (modal?.name === "gossip") modal.note = "舊存檔無種子碼，無法複製";
      return renderModal();
    }
    const ok = await copyText(String(state.seed));
    if (modal?.name === "gossip") modal.note = ok ? `✅ 已複製種子碼 ${state.seed}` : "❌ 複製失敗，請手動選取種子碼";
    renderModal();
  },
  "open-guide"() {
    modal = { name: "guide" };
    state.settings.guideSeen = true; // 讀過就記住，不再自動彈出
    saveGame();
  },
  "open-gacha"() {
    modal = { name: "gacha" };
  },
  "open-shop"() {
    modal = { name: "shop", tab: "shop", cat: modal?.cat ?? "medicine", targetId: modal?.targetId ?? null, victimId: modal?.victimId ?? null };
  },
  "bag-tab"(el) {
    const id = el.dataset.id;
    modal = { cat: "medicine", ...modal, name: id === "inventory" ? "inventory" : "shop", tab: id, note: "" };
    $("bag-body").scrollTop = 0;
  },
  "shop-tab"(el) {
    modal.tab = el.dataset.id;
  },
  "shop-cat"(el) {
    modal.cat = el.dataset.id;
  },
  "buy-stock"(el) {
    const r = buyStock(state, el.dataset.id, Number(el.dataset.qty));
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "open-inventory"() {
    modal = { name: "inventory", itemId: modal?.itemId ?? null, note: "" };
  },
  "pick-stock"(el) {
    modal.itemId = el.dataset.id;
    modal.note = "";
  },
  "use-stock"(el) {
    const r = useStock(state, modal.itemId, Number(el.dataset.id));
    const who = getSamsarite(state, Number(el.dataset.id));
    modal.note = r.ok ? `✅ ${who?.name ?? ""}：${r.note}` : `<span class="bad">${r.reason}</span>`;
    saveGame();
  },
  "market-victim"(el) {
    modal.victimId = Number(el.dataset.id);
  },
  "market-buy"(el) {
    const r = buyMarketSlot(state, Number(el.dataset.id), modal.targetId, { victimId: modal.victimId });
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "market-lock"(el) {
    const idx = Number(el.dataset.id);
    const r = lockSlot(state, idx, !marketInfo(state).slots[idx]?.locked);
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "market-refresh"() {
    const r = manualRefresh(state);
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "tax-up"() {
    setTaxRate(state, taxRateOf(state) + CONFIG.tax.step);
    saveGame();
  },
  "tax-down"() {
    setTaxRate(state, taxRateOf(state) - CONFIG.tax.step);
    saveGame();
  },
  "shop-target"(el) {
    if (modal.lockTarget) return; // 從小人檔案頁進來的商店：收件人鎖定，不能在這裡換人
    modal.targetId = Number(el.dataset.id);
  },
  "shop-for"(el) {
    // 小人檔案頁 →「買道具給他」：收件人固定，預設先看裝備
    modal = { name: "shop", tab: "shop", cat: "gear", targetId: Number(el.dataset.id), victimId: null, lockTarget: true, fromId: Number(el.dataset.id) };
  },
  "back-to-profile"() {
    modal = { name: "detail", id: modal.fromId, view: "bio" };
  },
  "buy-use-stock"(el) {
    // 鎖定收件人時買藥：買 1 份直接用在他身上
    const b = buyStock(state, el.dataset.id, 1);
    if (!b.ok) return void alert(b.reason);
    const u = useStock(state, el.dataset.id, modal.targetId);
    modal.note = u.ok ? `✅ ${u.note}` : `<span class="bad">${u.reason}（已先放進倉庫）</span>`;
    saveGame();
  },
  buy(el) {
    const result = buyItem(state, el.dataset.id, modal.targetId);
    if (!result.ok) alert(result.reason);
    saveGame();
  },
  "open-wishes"(el) {
    modal = { name: "wish", id: el.dataset.id ? Number(el.dataset.id) : undefined };
  },
  "accept-wish"(el) {
    const result = acceptWish(state, Number(el.dataset.id));
    if (!result.ok) alert(result.reason);
    if (pendingWishes(state).length === 0) modal = null;
    saveGame();
  },
  "refuse-wish"(el) {
    refuseWish(state, Number(el.dataset.id));
    if (pendingWishes(state).length === 0) modal = null;
    saveGame();
  },
  "open-tension"() {
    modal = { name: "tension" };
  },
  "tension-mediate"(el) {
    const r = resolveTension(state, Number(el.dataset.id), "mediate");
    tensionNote(r.ok && r.success ? "🕊️ 調停成功，雙方暫時休戰。" : r.ok ? "🕊️ 調停失敗，兩人更火大了（這件事只能再靠補償或拆開）。" : r.reason, !(r.ok && r.success));
    saveGame();
  },
  "tension-comp"(el) {
    const r = resolveTension(state, Number(el.dataset.id), "compensate", { payeeId: Number(el.dataset.payee) });
    tensionNote(r.ok ? `💰 花了 ${r.cost} 分安撫對方；另一方心裡不太平衡。` : r.reason, !r.ok);
    saveGame();
  },
  "tension-sep"(el) {
    const r = resolveTension(state, Number(el.dataset.id), "separate", { restId: Number(el.dataset.rest) });
    tensionNote(r.ok ? "🧳 已安排放假，兩人暫時分開。" : r.reason, !r.ok);
    saveGame();
  },
  "open-levy"() {
    modal = { name: "levy" };
  },
  levy(el) {
    const r = levyWallets(state, el.dataset.id);
    modal.note = r.ok
      ? `✅ 【${r.tier.name}】收了 ${r.collected.toLocaleString()} 分（${r.payers.length} 人繳納）${r.refusers.length ? `；<span class="bad">${r.refusers.map((x) => x.name).join("、")} 拒繳</span>` : ""}。`
      : `<span class="bad">${r.reason}</span>`;
    saveGame();
  },
  "open-kpi"() {
    modal = { name: "kpi" };
  },
  "open-train"() {
    modal = { name: "train" };
  },
  "open-stele"() {
    modal = { name: "stele" };
  },
  "open-collection"() {
    modal = { name: "collection", tab: "book", cat: "tags" };
  },
  "collection-tab"(el) {
    modal.tab = el.dataset.id;
  },
  "collection-cat"(el) {
    modal.cat = el.dataset.id;
  },
  "guide-tab"(el) {
    modal.tab = el.dataset.id;
  },
  "toggle-first"() {
    dispatchPick.firstOpen = !dispatchPick.firstOpen;
  },
  "show-tag"(el) {
    modal.tagId = modal.tagId === el.dataset.id ? null : el.dataset.id; // 再點一次收起
  },
  "open-squad"() {
    modal = { name: "squad", tab: "command" };
  },
  "squad-tab"(el) {
    modal.tab = el.dataset.id;
  },
  "appoint-captain"(el) {
    const r = appointCaptain(state, Number(el.dataset.id));
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "replace-captain"(el) {
    const id = Number(el.dataset.id);
    const pv = replacePreview(state, id);
    const warn = pv.snub.length ? `\n\n⚠️ 不服空降：${pv.snub.map((o) => o.name).join("、")} 會理智 -${CONFIG.squad.snubSanity}、對新隊長好感 -${CONFIG.squad.snubAffinity}。` : "";
    if (!confirm(`主神強行撤換令：花 ${pv.cost} 分＋${pv.crystal} 顆因果結晶，任命開啟【${pv.style.name}】。${warn}\n\n確定嗎？`)) return;
    const r = replaceCaptain(state, id);
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "bestow-heirloom"(el) {
    const r = bestowHeirloom(state, el.dataset.id, Number(el.dataset.who));
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "speed-pod"(el) {
    const r = speedUpPod(state, Number(el.dataset.id));
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "open-god"() {
    modal = { name: "godEvent" };
  },
  "accept-god"() {
    const result = acceptGodEvent(state);
    if (!result.ok) alert(result.reason);
    modal = null;
    saveGame();
  },
  "resolve-god"() {
    const result = resolveGodEvent(state);
    if (!result.ok) alert(result.reason);
    else modal = null;
    saveGame();
  },
  "open-auto"() {
    modal = { name: "auto", advanced: false };
  },
  "toggle-auto-dispatch"() {
    state.settings.autoDispatch = !state.settings.autoDispatch;
    saveGame();
  },
  "set-auto-mode"(el) {
    applyAutoMode(state, el.dataset.id);
    saveGame();
  },
  "toggle-auto-advanced"() {
    modal.advanced = !modal.advanced;
  },
  "open-settings"() {
    modal = { name: "settings" };
  },
  "open-relations"() {
    modal = { name: "relations" };
  },
  "open-detail"(el) {
    modal = { name: "detail", id: Number(el.dataset.id), view: "bio" };
  },
  "view-bio"(el) {
    modal = { name: "detail", id: Number(el.dataset.id), view: "bio" };
  },
  "view-manage"(el) {
    modal = { name: "detail", id: Number(el.dataset.id), view: "manage" };
  },
  "open-grave"(el) {
    modal = { name: "detail", dead: Number(el.dataset.id) };
  },
  "gear-pick"(el) {
    modal.transfer = { slot: el.dataset.slot };
    modal.note = "";
  },
  "gear-cancel"() {
    modal.transfer = null;
  },
  "gear-give"(el) {
    const r = transferGear(state, modal.id, el.dataset.slot, Number(el.dataset.to));
    modal.transfer = null;
    modal.note = r.ok ? `✅ 轉移完成${r.swap ? "（雙方互換）" : ""}。` : `<span class="bad">${r.reason}</span>`;
    saveGame();
  },
  "close-modal"() {
    dismissModal();
  },
  "close-run-report"() {
    state.runReports.shift();
    modal = null; // afterChange 會自動接著彈下一場
    if (state.runReports.length === 0 && resumeAfterReports !== null) { // #4：最後一場結算看完，還原成結算前的暫停狀態
      state.settings.paused = resumeAfterReports;
      resumeAfterReports = null;
    }
  },
  "pick-dungeon"(el) {
    if (el.dataset.id !== MANDATORY_ID && el.dataset.id !== RIVAL_ID && !isUnlocked(state, getDungeon(el.dataset.id))) return void (dispatchHint = "這個副本還沒解鎖，只能看不能選。"); // 還沒解鎖的章節只能看不能選
    dispatchHint = "";
    dispatchPick.dungeonId = el.dataset.id;
    dispatchPick.slotId = null;
  },
  "pick-slot"(el) {
    const slot = boardOf(state).slots.find((s) => s.id === Number(el.dataset.id));
    if (!slot || slot.running) return void (dispatchHint = "這個任務已經有隊伍出發了，不能再接。"); // 已經有隊伍出發的槽不能再接
    dispatchHint = "";
    dispatchPick.dungeonId = slot.dungeonId;
    dispatchPick.slotId = slot.id;
  },
  "toggle-member"(el) {
    const id = Number(el.dataset.id);
    dispatchHint = "";
    if (dispatchPick.party.has(id)) return void dispatchPick.party.delete(id); // 取消選取：任何狀態都能取消（問題 7 的修法 1）
    const m = getSamsarite(state, id);
    if (m?.vacationDays > 0) return void (dispatchHint = `${m.name} 正在放假（還要 ${m.vacationDays} 天），不能派。`);
    if (m?.podLockDays > 0) return void (dispatchHint = `${m.name} 被鎖在休眠艙裡（還要 ${m.podLockDays} 天），不能派。`);
    if (m?.locked) return void (dispatchHint = `${m.name} 已鎖定（🔒），要先在他的資料頁解除鎖定才能派。`);
    if (dispatchPick.party.size >= CONFIG.partyMax) return void (dispatchHint = `一隊最多 ${CONFIG.partyMax} 人，先取消別人再選。`);
    dispatchPick.party.add(id);
  },
  "confirm-dispatch"() {
    const result = startRun(state, dispatchPick.dungeonId, [...dispatchPick.party], { slotId: dispatchPick.slotId, greedy: dispatchPick.greedy, erosion: dispatchPick.erosion });
    if (!result.ok) return alert(result.reason);
    dispatchPick.party.clear();
    dispatchPick.dungeonId = dispatchPick.slotId = null; // 那一槽出發了，下次開派遣畫面重選
    dispatchPick.greedy = false;
    dispatchPick.erosion = 0;
    // 出發 = 遊戲進入進行中。先作廢「開窗前的暫停狀態」，否則關窗時 syncAutoPause 會把暫停蓋回去，右上角顯示跟實際狀態脫節
    if (autoPause) {
      state.settings.speed = autoPause.speed;
      autoPause = null;
    }
    modal = null;
    state.settings.paused = false;
    bannerText = "";
  },
  pull(el) {
    const s = pullGacha(state, el.dataset.id);
    modal = { name: "gacha", lastId: s?.id };
    saveGame();
  },
  enhance(el) {
    const r = enhanceSamsarite(state, Number(el.dataset.id));
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "break-gene"(el) {
    const r = breakSamsariteGene(state, Number(el.dataset.id));
    if (!r.ok) alert(r.reason);
    saveGame();
  },
  "toggle-lock"(el) {
    const s = getSamsarite(state, Number(el.dataset.id));
    if (s) s.locked = !s.locked;
  },
  "toggle-follow"(el) {
    // 同時只能鎖定一個人；再按一次同一個人 = 取消
    const id = Number(el.dataset.id);
    state.settings.followId = state.settings.followId === id ? null : id;
    peekRunId = null;
    saveGame();
  },
  "peek-run"(el) {
    const id = Number(el.dataset.runId);
    peekRunId = peekRunId === id ? null : id;
  },
  "open-batch-recycle"() {
    modal = { name: "batchRecycle", picked: [], confirm: false };
  },
  "br-toggle"(el) {
    const id = Number(el.dataset.id);
    const set = new Set(modal.picked);
    set.has(id) ? set.delete(id) : set.add(id);
    modal.picked = [...set];
  },
  "br-weakest"(el) {
    const n = Number(el.dataset.n);
    modal.picked = state.samsarites
      .filter((s) => !recycleBlock(state, s))
      .sort((a, b) => effectivePower(a) - effectivePower(b))
      .slice(0, n)
      .map((s) => s.id);
  },
  "br-rank"(el) {
    modal.picked = state.samsarites.filter((s) => s.rank === el.dataset.rank && !recycleBlock(state, s)).map((s) => s.id);
  },
  "br-clear"() {
    modal.picked = [];
  },
  "br-ask"() {
    modal.confirm = true;
  },
  "br-back"() {
    modal.confirm = false;
  },
  "br-confirm"() {
    const r = recycleMany(state, modal.picked);
    modal = null;
    saveGame();
    showToast(`♻️ 已回收 ${r.done.length} 人，返還 ${r.refund} 分${r.skipped.length ? `（跳過 ${r.skipped.length} 人）` : ""}`);
  },
  "use-stock-all"() {
    const r = useStockMany(state, modal.itemId);
    modal.note = r.fed.length ? `✅ 已餵給 ${r.fed.length} 人：${r.fed.join("、")}（剩 ${r.left} 份）` : `<span class="bad">沒有需要這件物資的人，或庫存不足</span>`;
    saveGame();
  },
  "ask-recycle"(el) {
    modal = { name: "confirmRecycle", id: Number(el.dataset.id) };
  },
  "confirm-recycle"(el) {
    recycle(state, Number(el.dataset.id));
    modal = null;
    saveGame();
  },
  "reset-game"() {
    if (!state.gameOver && !confirm(account.user ? "確定要刪除存檔、重新開始嗎？\n（你已登入，雲端存檔之後也會被新的一局取代）" : "確定要刪除存檔、重新開始嗎？")) return;
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* 忽略 */
    }
    for (const mini of minis.values()) mini.el.remove();
    minis.clear();
    state = createNewGame();
    modal = null;
    bannerText = "";
    dispatchPick.party.clear(); // #6：舊局的派遣選取不能漏進新局
    dispatchPick.dungeonId = dispatchPick.slotId = null;
    dispatchPick.greedy = false;
    dispatchPick.erosion = 0;
    peekRunId = null;
    dispatchHint = "";
    dismissed = { gameOver: false };
    resumeAfterReports = null;
  },
};

// 手機沒有滑鼠懸浮：點「有說明但沒有動作」的東西，或按不下去的按鈕，把 title 說明跳成提示
document.addEventListener("click", (event) => {
  if (!window.matchMedia("(hover: none)").matches) return;
  // 按不下去的按鈕不收點擊（styles.css 設了 pointer-events: none），改用座標找
  const dead = [...document.querySelectorAll("button:disabled[title]")].find((b) => {
    if (!event.target.contains(b)) return false; // 只算真的點到的那一層，不抓被彈窗蓋住的按鈕
    const r = b.getBoundingClientRect();
    return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
  });
  let text = dead?.title;
  if (!text && !event.target.closest("[data-action], button, a, input, select, label")) text = event.target.closest("[title]")?.title;
  if (text) showToast(text);
});

document.addEventListener("click", (event) => {
  // 點到視窗外面的暗色區域 = 關閉（遊戲結束視窗除外）
  if (event.target.id === "modal-backdrop" && modal?.name !== "gameOver" && !modal?.forced) return closeModal();
  const el = event.target.closest("[data-action]");
  if (!el || el.disabled) return;
  if (el.dataset.action !== "toggle-more") $("more-menu").hidden = true; // 點了選單內任何功能（或選單外的按鈕）就收起「更多」
  // 道具分頁上的按鈕：借用視窗那套動作，做完把狀態收回 bag，不真的開視窗
  const inBag = !modal && Boolean(el.closest("#bag-page"));
  if (inBag) modal = bag;
  actions[el.dataset.action]?.(el);
  if (inBag && (modal?.name === "shop" || modal?.name === "inventory")) {
    bag = modal;
    modal = null;
  }
  afterChange();
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".more-wrap")) $("more-menu").hidden = true;
});

document.addEventListener("change", (event) => {
  const el = event.target;
  if (el.id === "lb-hidden") {
    if (account.user) account.user.hidden = el.checked;
    cloud.setHidden(el.checked);
  } else if (el.id === "auto-dispatch") state.settings.autoDispatch = el.checked;
  else if (el.id === "protect-injured") state.settings.protect.noInjured = el.checked;
  else if (el.id === "protect-enemies") state.settings.protect.noEnemies = el.checked;
  else if (el.dataset.pauseKey) state.settings.pauseOn[el.dataset.pauseKey] = el.checked;
  else if (el.dataset.settingKey) {
    state.settings[el.dataset.settingKey] = el.checked;
    if (el.dataset.settingKey === "autoPause") syncAutoPause(); // 關掉總開關時，若目前正因彈窗暫停就立刻恢復
  } else if (el.id === "auto-strategy") state.autoStrategy = el.value;
  else if (el.id === "auto-erosion") state.autoErosion = el.checked;
  else if ("autoTarget" in el.dataset) setRecruitTarget(state, el.value); // 人力調度處的名冊目標
  else if (el.dataset.stateKey) state[el.dataset.stateKey] = el.checked; // 基建面板的「自動建設」等直接掛在 state 上的開關
  else if ("erosion" in el.dataset) {
    dispatchPick.erosion = Number(el.value);
    render();
    return;
  } else if ("greedy" in el.dataset) {
    dispatchPick.greedy = el.checked;
    render();
    return;
  } else return;
  saveGame();
  render(); // 自動小幫手面板與頂欄的模式標籤要跟著刷新（改了進階開關就變「自訂」）
});

// 鍵盤快捷鍵（4-E-8）：空白鍵 = 暫停／繼續；數字鍵 1～5 = 倍速（0.5x／1x／2x／5x／10x）
document.addEventListener("keydown", (e) => {
  const el = document.activeElement;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable)) return; // 輸入中不攔截
  if (modal || coverOpen || reloading) return; // 彈窗或封面開著（自動暫停中）不切換，免得和關窗恢復打架
  if (e.code === "Space") {
    e.preventDefault(); // 防止空白鍵同時觸發已聚焦按鈕的 click
    if (el && el !== document.body && typeof el.blur === "function") el.blur();
    actions["toggle-pause"]();
    afterChange();
  } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    // 左右方向鍵：流速降／升一檔，到最慢或最快就不動
    e.preventDefault();
    const i = CONFIG.speeds.indexOf(state.settings.speed);
    const next = Math.max(0, Math.min(CONFIG.speeds.length - 1, (i < 0 ? CONFIG.speeds.indexOf(1) : i) + (e.key === "ArrowRight" ? 1 : -1)));
    state.settings.speed = CONFIG.speeds[next];
    afterChange();
  } else if (/^[1-5]$/.test(e.key) && CONFIG.speeds[Number(e.key) - 1] !== undefined) {
    state.settings.speed = CONFIG.speeds[Number(e.key) - 1];
    afterChange();
  }
});

// 給除錯與自動化測試用：在瀏覽器主控台輸入 zhushen.state 可以看到整個遊戲狀態
window.zhushen = {
  get state() {
    return state;
  },
};

boot();
