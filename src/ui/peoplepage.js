// 手機版「小人」分頁的分組清單（重傷、出勤、待命），和日誌上方那一行人數。
// 純函式：吃 state，回傳資料或 HTML 字串，不碰 DOM、不改規則、不抽亂數。
import { INJURIES } from "../data/config.js";
import { dungeonOfRun } from "../engine/dungeon.js";
import { dungeonTitle } from "./feed.js";
import { figureSvg, lookOf } from "./figure.js";
import { esc } from "./html.js";

/** 重傷（含致命傷）排最前面，不管人在哪；其餘看有沒有在副本裡 */
export function peopleGroups(list) {
  const groups = [
    { id: "hurt", label: "重傷", list: [] },
    { id: "out", label: "出勤", list: [] },
    { id: "idle", label: "待命", list: [] },
  ];
  for (const s of list) groups[s.injury >= 2 ? 0 : s.location === "dungeon" ? 1 : 2].list.push(s);
  return groups;
}

/** 這個人現在在哪裡 */
export function placeLabel(state, s) {
  if (s.location === "dungeon") {
    const run = state.runs.find((r) => r.partyIds.includes(s.id));
    return run ? dungeonTitle(dungeonOfRun(run).name) : "副本中";
  }
  if (s.location === "pod") return "催熟艙";
  if (s.vacationDays > 0) return "放假中";
  if (s.defyDays > 0) return "抗命中";
  return "主神空間";
}

/** 日誌上方那一行：重傷 1・出勤 2・待命 3 */
export function summaryHtml(state) {
  const parts = peopleGroups(state.samsarites).map((g) => `<span class="ps-${g.id}${g.list.length ? " some" : ""}">${g.label} ${g.list.length}</span>`);
  return `<span class="ps-counts">${parts.join("・")}</span><span class="ps-go">看小人 ›</span>`;
}

function row(state, s) {
  const injury = s.injury > 0 ? `<em class="inj-${s.injury}">${INJURIES[s.injury].name}</em>` : "";
  return `<li><button type="button" class="person-row" data-id="${s.id}">
    <span class="pr-face">${figureSvg(lookOf(s))}</span>
    <span class="pr-main">
      <span class="pr-line"><b>${esc(s.name)}</b><small>${esc(placeLabel(state, s))}</small>${injury}</span>
      <span class="pr-sanity">理智 <span class="bar ${s.stats.sanity < 40 ? "low" : ""}"><i style="width:${s.stats.sanity}%"></i></span><i class="pr-num">${s.stats.sanity}</i></span>
    </span>
  </button></li>`;
}

export function peopleHtml(state) {
  if (!state.samsarites.length) return `<p class="rp-empty">你手下一個輪迴者都沒有了。去抽卡吧。</p><button type="button" class="pr-gacha" data-action="open-gacha">抽卡</button>`;
  const groups = peopleGroups(state.samsarites)
    .filter((g) => g.list.length)
    .map((g) => `<section class="pg-group" style="--n:${g.list.length}"><h3 class="pg pg-${g.id}">${g.label} ${g.list.length}</h3><ul>${g.list.map((s) => row(state, s)).join("")}</ul></section>`)
    .join("");
  return `<p class="pr-hint">長按一列看卡片</p>${groups}`;
}
