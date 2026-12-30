// 手機版「派遣」分頁：進行中的副本（場景、房間進度、隊員狀態）。
// 純函式：吃 state，回傳 HTML 字串，不碰 DOM、不改規則、不抽亂數。
import { INJURIES } from "../data/config.js";
import { getSamsarite } from "../engine/core.js";
import { dungeonOfRun, runRoomTotal, roomCount, roomsToClear } from "../engine/dungeon.js";
import { effectivePower } from "../engine/tags.js";
import { dungeonTitle } from "./feed.js";
import { figureSvg, lookOf } from "./figure.js";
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

function crewRow(s) {
  const injury = s.injury > 0 ? `<em class="inj-${s.injury}">${INJURIES[s.injury].name}</em>` : "";
  return `<li><button type="button" data-action="open-detail" data-id="${s.id}">
    <span class="rp-face">${figureSvg(lookOf(s))}</span>
    <span class="rp-who"><span class="rp-name"><span class="rank rank-${s.rank}">${s.rank}</span>${esc(s.name)}${injury}</span>
      <span class="rp-sanity">理智 <span class="bar ${s.stats.sanity < 40 ? "low" : ""}"><i style="width:${s.stats.sanity}%"></i></span><b>${s.stats.sanity}</b></span></span>
    <span class="rp-power"><small>戰力</small><b>${effectivePower(s)}</b></span>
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
      <div class="rp-party">${party.map((s) => `<span class="rp-walker${s.injury > 0 ? " hurt" : ""}">${figureSvg(lookOf(s))}<small>${esc(s.name)}</small></span>`).join("")}</div>
      <div class="rp-track"><i style="width:${(done / total) * 100}%"></i></div>
    </div>
    <ol class="rp-rooms">${rooms.map((r, i) => `<li class="${r.state}"><b>${MARK[r.state] || i + 1}</b>${esc(r.name)}</li>`).join("")}</ol>
    <p class="rp-score"><span>過了 <b>${passed}</b> 間，要過 <b>${roomsToClear(dungeon)}</b> 間才算通關</span>${followed ? `<span class="rp-follow">你鎖定的人在這隊</span>` : ""}</p>
    ${party.length ? `<ul class="rp-crew">${party.map(crewRow).join("")}</ul>` : ""}
  </article>`;
}

/** 所有進行中的副本；鎖定對象那一隊排最前面 */
export function runsHtml(state) {
  if (!state.runs.length) return `<p class="rp-empty">現在沒有隊伍在副本裡。</p>`;
  const has = (run) => Number(run.partyIds.includes(state.settings.followId));
  return [...state.runs].sort((a, b) => has(b) - has(a)).map((run) => runCard(state, run)).join("");
}
