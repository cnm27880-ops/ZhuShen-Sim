// 「要你決定」卡片（位面／UI 第 2 步；電腦版在日誌最上面，手機版收在通知鈴鐺裡）：許願、主神搞事、隊員衝突的按鈕直接放在卡片上。
// 純函式：吃 state，回傳 HTML 字串，不碰 DOM、不改規則、不抽亂數。按鈕的 data-action 沿用原本彈窗的那一套（main.js 處理）。
import { CONFIG } from "../data/config.js";
import { getWish } from "../data/wishes.js";
import { getTensionKind, CLIMATE_LEVELS } from "../data/tensionEvents.js";
import { currentDay, getSamsarite } from "../engine/core.js";
import { pendingWishes, checkAccept, wishVars } from "../engine/wishes.js";
import { pendingGodEvent, activeMission, checkResolve, godVars, getGodEvent } from "../engine/godEvents.js";
import { pendingTension, tensionOptions, tensionParties, compensateCost, climateIndex } from "../engine/tension.js";
import { renderTemplate } from "../engine/templates.js";
import { figureSvg, lookOf } from "./figure.js";
import { esc } from "./html.js";

const LEVEL_NAMES = ["", "初起", "升級", "一觸即發"];

const figures = (...who) => {
  const list = who.filter(Boolean);
  return list.length ? `<span class="feed-figs">${list.map((s) => `<span class="feed-fig">${figureSvg(lookOf(s))}</span>`).join("")}</span>` : "";
};

const card = (kind, who, title, left, lines, buttons) =>
  `<div class="decide-card ${kind}" data-left="${Math.max(0, left)}"><div class="decide-head">${who}<b>${title}</b><small>剩 ${Math.max(0, left)} 天</small></div>${lines.join("")}<div class="decide-actions">${buttons.join("")}</div></div>`;

const button = (action, label, { cls = "", ok = true, data = "", title = "" } = {}) =>
  `<button${cls ? ` class="${cls}"` : ""} data-action="${action}"${data}${title ? ` title="${esc(title)}"` : ""}${ok ? "" : " disabled"}>${label}</button>`;

function godCard(state) {
  const ev = pendingGodEvent(state);
  if (!ev) return "";
  const def = getGodEvent(ev.kind);
  const vars = godVars(state, ev);
  const check = checkResolve(state);
  const extra = CONFIG.godEvent.kinds[ev.kind].resolveSanityAll; // 化解本身還有代價（理智）才多寫一行
  return card(
    "god",
    figures(vars.A),
    `主神搞事：${def.name}`,
    ev.deadlineDay - currentDay(state),
    [
      `<div>${renderTemplate(def.acceptDesc, vars)}</div>`,
      extra ? `<div>${renderTemplate(def.payDesc, vars)}</div>` : "",
      `<div class="decide-sub">沒回覆：${renderTemplate(def.ignoreDesc, vars)}</div>`,
      check.ok ? "" : `<div class="decide-warn">現在花不起積分化解：${check.reason}</div>`,
    ],
    [button("accept-god", ev.mode === "raid" ? "接下任務" : "照辦", { cls: "danger" }), button("resolve-god", `花 ${vars.cost} 分化解`, { cls: "primary", ok: check.ok }), button("open-god", "詳細", { cls: "plain" })],
  );
}

function wishCard(state, w) {
  const s = getSamsarite(state, w.samsariteId);
  if (!s) return "";
  const def = getWish(w.kind);
  const vars = wishVars(state, w);
  const check = checkAccept(state, w);
  const upset = CONFIG.wish.moods.upset;
  return card(
    "wish",
    figures(s),
    `${esc(s.name)} 許願：${def.name}`,
    w.deadlineDay - currentDay(state),
    [
      `<div>${renderTemplate(def.costDesc, vars)}</div>`,
      w.mode === "pay" ? "" : `<div>完成條件：${renderTemplate(def.doneDesc, vars)}</div>`,
      `<div class="decide-sub">拒絕或超時：${upset.label} ${upset.days} 天</div>`,
      check.ok ? "" : `<div class="decide-warn">現在答應不了：${check.reason}</div>`,
    ],
    [
      button("refuse-wish", "拒絕", { cls: "danger", data: ` data-id="${w.id}"` }),
      button("accept-wish", "答應", { cls: "primary", ok: check.ok, data: ` data-id="${w.id}"` }),
      button("open-wishes", "詳細", { cls: "plain", data: ` data-id="${w.id}"` }),
    ],
  );
}

function tensionCard(state, ev) {
  const { a, b } = tensionParties(state, ev);
  if (!a || !b) return "";
  const o = tensionOptions(state, ev);
  const comp = (who) => {
    const cost = compensateCost(state, ev, who.id);
    return button("tension-comp", `補償 ${esc(who.name)}（${cost}）`, { ok: o.compensate.ok, data: ` data-id="${ev.id}" data-payee="${who.id}"`, title: "花公庫；受補償者怨氣大降，另一方會不平" });
  };
  const rest = (who) => button("tension-sep", `讓 ${esc(who.name)} 放假`, { ok: o.separate.ok, data: ` data-id="${ev.id}" data-rest="${who.id}"`, title: `拆開兩人：放假 ${o.separate.days} 天` });
  const chance = Math.round(o.mediate.chance * 100);
  return card(
    "tension",
    figures(a, b),
    `${getTensionKind(ev.kind).name}：${esc(a.name)} × ${esc(b.name)}`,
    ev.deadlineDay - currentDay(state),
    [`<div class="decide-sub">${LEVEL_NAMES[ev.level] ?? ""}・不處理，兩人怨氣會上升</div>`],
    [
      button("tension-mediate", o.mediate.tried ? "調停（已試過）" : `調停 ${chance}%`, { cls: "primary", ok: o.mediate.ok, data: ` data-id="${ev.id}"`, title: `免費；成功率 ${chance}%，失敗只能試一次` }),
      comp(a),
      comp(b),
      rest(a),
      rest(b),
    ],
  );
}

/** 已經回覆、還在進行中的事（沒有東西要決定，但要能點進去看清單） */
function ongoingRow(state) {
  const items = [];
  const wishes = (state.wishes ?? []).filter((w) => w.status === "active").length;
  if (wishes) items.push(button("open-wishes", `進行中的許願 ${wishes}`, { cls: "plain" }));
  if (!pendingGodEvent(state) && activeMission(state)) items.push(button("open-god", "突襲任務進行中", { cls: "plain" }));
  const climate = climateIndex(state);
  if (climate > 0 || pendingTension(state).length > 0) items.push(button("open-tension", `麻煩清單・${CLIMATE_LEVELS[climate].name}`, { cls: climate > 1 ? "plain hot" : "plain" }));
  return items.length ? `<div class="decide-more">${items.join("")}</div>` : "";
}

/** 整塊「要你決定」：主神搞事 → 許願 → 隊員衝突（快到期的在前）→ 進行中的捷徑 */
export function decideHtml(state) {
  if (state.gameOver) return "";
  return godCard(state) + pendingWishes(state).map((w) => wishCard(state, w)).join("") + pendingTension(state).map((ev) => tensionCard(state, ev)).join("") + ongoingRow(state);
}
