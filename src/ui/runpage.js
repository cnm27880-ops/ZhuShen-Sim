// 手機版「派遣」分頁：進行中的副本（場景、房間進度、隊員狀態）。
// 純函式：吃 state，回傳 HTML 字串，不碰 DOM、不改規則、不抽亂數。
import { INJURIES } from "../data/config.js";
import { getSamsarite } from "../engine/core.js";
import { dungeonOfRun, runRoomTotal, roomCount, roomsToClear } from "../engine/dungeon.js";
import { effectivePower } from "../engine/tags.js";
import { dungeonTitle } from "./feed.js";
import { cloudSvg, figureSvg, lookOf } from "./figure.js";
import { esc } from "./html.js";

/** 每一間的狀態：pass／fail／now／todo。貪婪探索開出的隱藏房接在最後面 */
export function roomStates(run, dungeon) {
  const names = dungeon.rooms.map((r) => r.name);
  if (run.hidden) names.push("隱藏房");
  return names.map((name, i) => {
    const r = i < roomCount(dungeon) ? run.results[i] : run.hidden?.passed;
    return { name, state: r === true ? "pass" : r === false ? "fail" : i === run.roomIndex ? "now" : "todo" };
  });
}

const MARK = { pass: "✓", fail: "✕", now: "●", todo: "" };

// 浮空島：隊員站的地方。先畫深色、再畫白色的粗邊，疊出跟小人一樣的模切貼紙邊
const SOIL = "M26,18 C36,42 66,40 90,54 C108,66 128,50 150,63 C170,73 190,54 216,57 C246,60 282,40 294,18 Z";
const GRASS = "M12,16 C14,4 90,2 160,2 C230,2 306,4 308,16 C308,23 299,26 290,25 C286,34 272,34 268,26 C240,29 220,30 200,29 C196,38 182,38 178,29 C140,30 112,30 94,28 C89,37 75,36 72,27 C48,26 14,27 12,16 Z";
const ROCKS = "M40,54 l11,-5 9,7 -8,8 -10,-3 Z M264,52 l9,-4 7,6 -6,7 -9,-3 Z";
export const ISLAND = `<svg class="rp-island" viewBox="0 0 320 74" aria-hidden="true">
  <path d="${SOIL} ${GRASS} ${ROCKS}" fill="#2b2420" stroke="#2b2420" stroke-width="12" stroke-linejoin="round"/>
  <path d="${SOIL} ${GRASS} ${ROCKS}" fill="#fff" stroke="#fff" stroke-width="9" stroke-linejoin="round"/>
  <g stroke="#2b2420" stroke-width="1.8" stroke-linejoin="round">
    <path d="${SOIL}" fill="#c98b5a"/><path d="${ROCKS}" fill="#c98b5a"/><path d="${GRASS}" fill="#8fd08a"/>
  </g>
  <path d="M84,46 q8,-5 16,0 M196,48 q9,-5 18,1 M140,52 q6,-4 12,0" fill="none" stroke="#a06a40" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M34,16 l4,-6 3,6 4,-5 M270,15 l3,-6 4,6 3,-4" fill="none" stroke="#4f9a5a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function walker(s) {
  const hurt = s.injury > 0;
  return `<span class="rp-walker${hurt ? " hurt" : ""}">${hurt ? cloudSvg("injury", true) : ""}${figureSvg(lookOf(s))}<small>${esc(s.name)}</small></span>`;
}

function crewRow(s) {
  const injury = s.injury > 0 ? `<em class="inj-${s.injury}">${INJURIES[s.injury].name}</em>` : "";
  return `<li><button type="button" data-action="open-detail" data-id="${s.id}">
    <span class="rp-name"><span class="rank rank-${s.rank}">${s.rank}</span>${esc(s.name)}</span>
    <span class="rp-stat"><span class="rp-power">戰力 <b>${effectivePower(s)}</b></span>${injury}</span>
    <span class="rp-sanity">理智 <span class="bar ${s.stats.sanity < 40 ? "low" : ""}"><i style="width:${s.stats.sanity}%"></i></span><b>${s.stats.sanity}</b></span>
  </button></li>`;
}

function runCard(state, run) {
  const dungeon = dungeonOfRun(run);
  const total = runRoomTotal(run);
  const rooms = roomStates(run, dungeon);
  const party = run.partyIds.map((id) => getSamsarite(state, id)).filter(Boolean);
  const done = Math.min(run.roomIndex, total);
  const passed = run.results.filter(Boolean).length;
  const now = !party.length ? "全滅了，等時間到結算" : done < total ? rooms[done].name : "走完了，等結算";
  const followed = state.settings.followId != null && run.partyIds.includes(state.settings.followId);
  return `<article class="rp-card${followed ? " followed" : ""}">
    <div class="rp-scene theme-${dungeon.id}">
      <div class="rp-title"><b>${esc(dungeonTitle(dungeon.name))}</b><small>${done} / ${total} 間</small></div>
      <div class="rp-now"><small>${party.length && done < total ? "現在走到" : "狀況"}</small>${esc(now)}</div>
      <div class="rp-stage"><div class="rp-party">${party.map(walker).join("")}</div>${ISLAND}</div>
    </div>
    <ol class="rp-rooms">${rooms.map((r, i) => `<li class="${r.state}"><b>${MARK[r.state] || i + 1}</b><span>${esc(r.name)}</span></li>`).join("")}</ol>
    <p class="rp-score"><span>過了 <b>${passed}</b> 間，要過 <b>${roomsToClear(dungeon)}</b> 間才算通關</span>${followed ? `<span class="rp-follow">你鎖定的人在這隊</span>` : ""}</p>
    ${party.length ? `<ul class="rp-crew">${party.map(crewRow).join("")}</ul>` : ""}
  </article>`;
}

/** 所有進行中的副本；鎖定對象那一隊排最前面 */
export function runsHtml(state) {
  if (!state.runs.length) return `<div class="rp-empty">${ISLAND}<p>現在沒有隊伍在副本裡。</p></div>`;
  const has = (run) => Number(run.partyIds.includes(state.settings.followId));
  return [...state.runs].sort((a, b) => has(b) - has(a)).map((run) => runCard(state, run)).join("");
}
