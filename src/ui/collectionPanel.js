// 收集冊與成就面板（成就系統 4-C，露葵 2026-12-04 拍板）。純函式：吃 state，回傳一段 HTML 字串，不碰 DOM、不改 state、不抽亂數。
// 畫面接線（開窗、分頁切換、關閉）在 main.js：modal = { name: "collection", tab: "book"｜"ach", cat: 收集冊類別 }。
// 劇透規則（露葵拍板）：
//   收集冊：未收集的項目一律顯示「？？？」，但保留它所屬的世界與章節（標題照常顯示）；房間只顯示世界名稱與進度，沒通過的房間名也是「？？？」。
//   成就：套裝成員顯示名稱（讓玩家知道要收集什麼），首次／次數成就顯示條件與進度。
import { CONFIG } from "../data/config.js";
import { ACH_SETS } from "../data/achievementSets.js";
import { DUNGEONS, getSpecialReward } from "../data/dungeons.js";
import { DUNGEON_EVENTS } from "../data/dungeonEvents.js";
import { getTag } from "../data/tags.js";
import { collectionSummary, collectionEntries, BOOK_CATEGORIES, BOOK_NAMES } from "../engine/collectionBook.js";
import { allAchievements, isUnlocked, unlockedCount, counterValue, achievementEffects, describeFx, FX_LABELS, fxValueText } from "../engine/globalAchievements.js";
import { esc } from "./html.js";

export const PANEL_TABS = [["book", "收集冊"], ["ach", "成就"]];
const UNKNOWN = "？？？";

const cell = (got, name, sub = "") => `<div class="book-cell ${got ? "got" : "locked"}"><b>${got ? esc(name) : UNKNOWN}</b>${got && sub ? `<br /><small>${sub}</small>` : ""}</div>`;

/** 依章節 → 世界分組；每組標題照常顯示（保留世界與章節），內容由 renderCells 決定 */
function byChapterWorld(entries, renderCells) {
  const out = [];
  for (let c = 1; c <= 5; c++) {
    const worlds = DUNGEONS.filter((d) => d.chapter === c);
    const blocks = worlds
      .map((d) => {
        const list = entries.filter((e) => e.worldId === d.id);
        if (list.length === 0) return "";
        const got = list.filter((e) => e.got).length;
        return `<div class="book-world"><div class="book-world-head">${esc(d.name)} <small>${got}/${list.length}</small></div><div class="book-grid">${renderCells(list)}</div></div>`;
      })
      .join("");
    if (blocks) out.push(`<h4 class="chapter-head">第 ${c} 章</h4>${blocks}`);
  }
  return out.join("");
}

function tagsBook(state) {
  const list = collectionEntries(state, "tags");
  const part = (kind) => list.filter((e) => e.kind === kind);
  const tagCells = part("tag").map((e) => cell(e.got, e.name, `${e.rarity ?? ""}・第 ${e.day} 天`)).join("");
  const envCells = part("env").map((e) => cell(e.got, e.name, `第 ${e.day} 天`)).join("");
  const acq = part("acquired").filter((e) => e.got);
  return `<h4 class="chapter-head">人物標籤</h4><div class="book-grid">${tagCells}</div>
    <h4 class="chapter-head">副本環境標籤 <small>進過帶該環境的副本就算</small></h4><div class="book-grid">${envCells}</div>
    ${acq.length ? `<h4 class="chapter-head">後天標籤 <small>不計入進度</small></h4><div class="book-grid">${acq.map((e) => cell(true, e.name, `${e.rarity ?? ""}・第 ${e.day} 天`)).join("")}</div>` : ""}`;
}

function itemsBook(state) {
  const list = collectionEntries(state, "items");
  const regular = list.filter((e) => !e.archived);
  const archived = list.filter((e) => e.archived);
  return (
    byChapterWorld(regular, (xs) => xs.map((e) => cell(e.got, e.name)).join("")) +
    (archived.length ? `<h4 class="chapter-head">遺珠 <small>世界不會再掉，不計入進度</small></h4><div class="book-grid">${archived.map((e) => cell(true, e.name, esc(e.dungeonName ?? ""))).join("")}</div>` : "")
  );
}

const eventsBook = (state) => byChapterWorld(collectionEntries(state, "events"), (xs) => xs.map((e) => cell(e.got, e.name, `遇到 ${e.times} 次`)).join(""));
const relicsBook = (state) => byChapterWorld(collectionEntries(state, "relics"), (xs) => xs.map((e) => cell(e.got, e.name, e.kind === "first" ? "首通奇物" : "隱藏奇物")).join(""));

function roomsBook(state) {
  const list = collectionEntries(state, "rooms");
  const out = [];
  for (let c = 1; c <= 5; c++) {
    const worlds = list.filter((e) => e.chapter === c);
    const blocks = worlds
      .map((w) => `<div class="book-world"><div class="book-world-head">${esc(w.name)} <small>${w.got}/${w.total}</small></div><div class="book-grid">${w.rooms.map((r) => cell(r.got, r.name)).join("")}</div></div>`)
      .join("");
    if (blocks) out.push(`<h4 class="chapter-head">第 ${c} 章</h4>${blocks}`);
  }
  return out.join("");
}

const BOOK_RENDER = { tags: tagsBook, items: itemsBook, events: eventsBook, relics: relicsBook, rooms: roomsBook };

function bookTab(state, cat) {
  const sum = collectionSummary(state);
  const subs = BOOK_CATEGORIES.map((id) => `<button data-action="collection-cat" data-id="${id}" class="${cat === id ? "active" : ""}">${BOOK_NAMES[id]} ${sum[id].got}/${sum[id].total}</button>`).join("");
  const body = (BOOK_RENDER[cat] ?? tagsBook)(state);
  return `<div class="tabs">${subs}</div><div class="summary">只記錄、不給獎勵；小人死了、被回收，收集也不會消失。沒收集到的顯示「${UNKNOWN}」。</div>${body}`;
}

// ───────── 成就 ─────────

/** 套裝成員的名稱：標籤／物品／事件各查各的資料表 */
function memberName(set, id) {
  if (set.kind === "tags") return getTag(id)?.name ?? id;
  if (set.kind === "items") return getSpecialReward(id)?.name ?? id;
  if (set.kind === "events") return DUNGEON_EVENTS.find((e) => e.id === id)?.name ?? id;
  return id;
}
function memberGot(state, set, id) {
  if (set.kind === "tags") return state.collectionBook?.tags?.[id] !== undefined;
  if (set.kind === "items") return (state.collection ?? []).includes(id);
  if (set.kind === "events") return (state.dungeonEvents?.seen?.[id] ?? 0) > 0;
  return false;
}
const SET_KIND_LABEL = { tags: "標籤套裝", items: "物品套裝", events: "事件套裝" };

function achTab(state) {
  const all = allAchievements();
  const fx = achievementEffects(state);
  const caps = CONFIG.book.rewardCap;
  const totals = Object.keys(caps)
    .map((k) => `${FX_LABELS[k]} <b class="${fx[k] > 0 ? "good" : ""}">${fxValueText(k, fx[k])}</b><small>／上限 ${fxValueText(k, caps[k])}</small>`)
    .join("・");
  const sets = ACH_SETS.map((s) => {
    const done = isUnlocked(state, s.id);
    const members = s.members.map((m) => `<span class="ach-mem ${memberGot(state, s, m) ? "got" : ""}">${esc(memberName(s, m))}</span>`).join("");
    return `<div class="ach-card ${done ? "done" : ""}"><div class="ach-head"><b>${esc(s.name)}</b> <small>${SET_KIND_LABEL[s.kind] ?? ""}</small><span class="ach-state">${done ? `已解鎖・第 ${state.achievements.sets[s.id]} 天` : "未解鎖"}</span></div>
      <div class="ach-members">${members}</div><div class="ach-reward">獎勵：${describeFx(s.fx)}</div></div>`;
  }).join("");
  const rows = (list) =>
    list
      .map((g) => {
        const done = isUnlocked(state, g.id);
        const v = counterValue(state, g.counter);
        const pct = Math.min(100, Math.round((v / g.at) * 100));
        return `<div class="ach-row ${done ? "done" : ""}"><div class="ach-head"><b>${esc(g.name)}</b> <small>${esc(g.desc)}</small><span class="ach-state">${done ? `已解鎖・第 ${state.achievements.sets[g.id]} 天` : `${Math.min(v, g.at)} / ${g.at}`}</span></div>
          <div class="ach-prog"><i style="width:${done ? 100 : pct}%"></i></div><div class="ach-reward">獎勵：${describeFx(g.fx)}</div></div>`;
      })
      .join("");
  const firsts = all.filter((a) => a.type === "first");
  const counts = all.filter((a) => a.type === "count");
  const note = `<small>叛逃、戰死、生子、入碑、暴走、私奔的次數從這個版本開始記；通關場數與事件次數由紀錄推算。</small>`;
  return `<div class="summary">已解鎖 <b>${unlockedCount(state)} / ${all.length}</b><br />目前成就加成：${totals}<br />${note}</div>
    <h4 class="chapter-head">套裝成就</h4>${sets}
    <h4 class="chapter-head">首次成就</h4>${rows(firsts)}
    <h4 class="chapter-head">次數成就</h4>${rows(counts)}`;
}

/** 整個面板的 HTML。tab：book／ach；cat：收集冊類別；closeBtn 由 main.js 傳進來（沿用全站的關閉按鈕） */
export function collectionPanelHtml(state, { tab = "book", cat = "tags" } = {}, closeBtn = "") {
  const tabs = PANEL_TABS.map(([id, label]) => `<button data-action="collection-tab" data-id="${id}" class="${tab === id ? "active" : ""}">${label}</button>`).join("");
  return `<h3>收集</h3><div class="tabs">${tabs}</div>
    <div class="book-body">${tab === "ach" ? achTab(state) : bookTab(state, BOOK_CATEGORIES.includes(cat) ? cat : "tags")}</div>
    <div class="modal-actions">${closeBtn}</div>`;
}
