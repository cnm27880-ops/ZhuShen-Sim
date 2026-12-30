// 手機版（寬度 760px 以下）：底部分頁列＋撲克牌式的小人卡。只管畫面，不碰遊戲規則。
import { esc } from "./html.js";

export const MOBILE_QUERY = "(max-width: 760px)";

/** 一張牌離畫面中心幾張牌（-1～1），拿來算扇形的傾斜角度 */
export function fanOffset(cardCenter, viewCenter, step) {
  if (!step) return 0;
  return Math.max(-1, Math.min(1, (cardCenter - viewCenter) / step));
}

/** 最靠近畫面中心的是第幾張 */
export function nearestIndex(centers, viewCenter) {
  let best = 0;
  centers.forEach((c, i) => {
    if (Math.abs(c - viewCenter) < Math.abs(centers[best] - viewCenter)) best = i;
  });
  return best;
}

/** 手機的小人卡正面。v 是 main.js 整理好的資料；figure、status、recent 是已經組好的 HTML */
export function deckCardHtml(v) {
  const corner = `<span class="rank rank-${v.rank}">${v.rank}</span>`;
  return `<div class="deck-head">${corner}<span class="deck-name">${esc(v.name)}</span><span class="deck-power"><small>戰力</small><b>${v.power}</b></span></div>
    <div class="deck-fig">${v.figure}</div>
    <div class="deck-status">${v.status}</div>
    <div class="deck-sanity"><span>理智</span><div class="bar ${v.sanity < 40 ? "low" : ""}"><i style="width:${v.sanity}%"></i></div><b>${v.sanity}</b></div>
    ${v.grudge > 0 ? `<div class="deck-sanity"><span>怨氣</span><div class="bar grudge"><i style="width:${v.grudge}%"></i></div><b>${v.grudge}</b></div>` : ""}
    <div class="card-tags">${v.tags.map((t) => `<span class="tag-dot-${t.rarity}-chip">${esc(t.name)}</span>`).join("")}</div>
    <div class="card-recent">${v.recent}</div>
    <div class="deck-actions">
      <button type="button" class="card-open" data-action="open-detail" data-id="${v.id}">查看檔案</button>
      <button type="button" class="follow-btn ${v.followed ? "on" : ""}" data-action="toggle-follow" data-id="${v.id}" aria-pressed="${v.followed}">${v.followed ? "取消鎖定" : "鎖定視角"}</button>
    </div>`;
}

/** 牌列：用瀏覽器原生的左右滑（scroll-snap，一張一張停），這裡只負責傾斜角度、張數和左右鈕 */
function createDeck(root, nav) {
  const count = nav.querySelector("#deck-count");
  const [prev, next] = nav.querySelectorAll("[data-deck]");
  let currentId = null; // 停在中間那張的小人，切分頁回來時回到他身上
  let index = 0;
  let frame = 0;

  const cards = () => [...root.querySelectorAll(".card.deck")];
  const centerOf = (el) => el.offsetLeft + el.offsetWidth / 2; // offsetLeft 不受傾斜的 transform 影響

  function update() {
    const list = cards();
    nav.classList.toggle("empty-deck", list.length === 0);
    if (!list.length || !root.clientWidth) return; // 分頁沒開著時量不到尺寸，不要覆蓋記住的位置
    const centers = list.map(centerOf);
    const mid = root.scrollLeft + root.clientWidth / 2;
    const step = list.length > 1 ? centers[1] - centers[0] : list[0].offsetWidth;
    index = nearestIndex(centers, mid);
    currentId = list[index].dataset.id;
    list.forEach((el, i) => {
      const d = fanOffset(centers[i], mid, step);
      el.style.setProperty("--d", d.toFixed(3));
      el.style.setProperty("--ad", Math.abs(d).toFixed(3));
      el.toggleAttribute("data-current", i === index);
    });
    count.textContent = `${index + 1} / ${list.length}`;
    prev.disabled = index === 0;
    next.disabled = index === list.length - 1;
  }

  function goTo(el, behavior = "smooth") {
    if (el) root.scrollTo({ left: centerOf(el) - root.clientWidth / 2, behavior });
  }

  root.addEventListener(
    "scroll",
    () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    },
    { passive: true }
  );
  for (const b of [prev, next]) b.addEventListener("click", () => goTo(cards()[index + Number(b.dataset.deck)]));

  // 點旁邊露出來的牌 = 把它轉到中間；點中間那張 = 照一般流程開檔案
  root.addEventListener(
    "click",
    (e) => {
      const card = e.target.closest(".card.deck");
      if (!card || card.hasAttribute("data-current") || e.target.closest("button")) return;
      e.stopPropagation();
      e.preventDefault();
      goTo(card);
    },
    true
  );

  return {
    update,
    restore() {
      goTo(root.querySelector(`.card.deck[data-id="${currentId}"]`), "instant");
      update();
    },
  };
}

/** 接上分頁列和牌列。回傳的 refresh() 在每次重畫後呼叫 */
export function initMobile() {
  const $ = (id) => document.getElementById(id);
  const tabbar = $("tabbar");
  const deck = createDeck($("roster"), $("deck-nav"));

  const setTab = (tab) => {
    document.body.dataset.tab = tab;
    for (const b of tabbar.querySelectorAll("[data-tab]")) b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
    if (tab === "people") deck.restore();
  };
  for (const b of tabbar.querySelectorAll("[data-tab]")) b.addEventListener("click", () => setTab(b.dataset.tab));
  window.addEventListener("resize", () => deck.update());
  setTab("log");

  return {
    refresh() {
      deck.update();
      // 分頁上的紅點：日誌＝要你決定的事有幾件；功能＝有強制任務或洲際碰撞
      const waiting = $("log-decide").querySelectorAll(".decide-card").length;
      const urgent = ["btn-mandatory", "btn-rival"].some((id) => $(id).style.display !== "none");
      const badge = (tab, text) => {
        const el = tabbar.querySelector(`[data-tab="${tab}"] .tab-badge`);
        el.hidden = !text;
        el.textContent = text || "";
      };
      badge("log", waiting);
      badge("menu", urgent ? "!" : "");
    },
  };
}
