// 手機版（寬度 760px 以下）：底部分頁列、撲克牌式的小人卡、通知鈴鐺、分類收合的功能頁。只管畫面，不碰遊戲規則。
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

/** 鈴鐺上要顯示什麼。cards：待決定的卡（{ god, left }）；alerts：出現中的強制任務／洲際碰撞幾件 */
export function bellState(cards, alerts) {
  const total = cards.length + alerts;
  // 危急（鈴鐺變紅、會晃）：有強制任務／洲際碰撞、主神搞事，或哪件事剩不到 2 天
  return { total, urgent: alerts > 0 || cards.some((c) => c.god || c.left <= 1) };
}

/** 把電腦版版面上的東西搬進手機的容器；原位留記號，拉寬回電腦版時原封不動放回去 */
function createMover() {
  const moved = [];
  return {
    move(node, target) {
      const mark = document.createComment("mobile");
      node.before(mark);
      moved.push([node, mark]);
      target.appendChild(node);
    },
    restore() {
      while (moved.length) {
        const [node, mark] = moved.pop();
        mark.replaceWith(node);
      }
    },
  };
}

/** 接上分頁列、牌列、鈴鐺、功能分類。回傳的 refresh(副本數) 在每次重畫後呼叫 */
export function initMobile({ onTab } = {}) {
  const $ = (id) => document.getElementById(id);
  const tabbar = $("tabbar");
  const sheet = $("bell-sheet");
  const bell = $("btn-bell");
  const groups = $("menu-groups");
  const deck = createDeck($("roster"), $("deck-nav"));
  const mover = createMover();
  const view = window.matchMedia(MOBILE_QUERY);

  const setBell = (open) => {
    sheet.hidden = !open;
    document.body.classList.toggle("bell-open", open);
    bell.setAttribute("aria-expanded", String(open));
  };
  bell.addEventListener("click", () => setBell(sheet.hidden));
  sheet.addEventListener("click", (e) => {
    if (e.target === sheet || e.target.closest(".bell-close")) setBell(false);
  });
  $("banner").addEventListener("click", (e) => {
    if (e.target.closest(".banner-go")) setBell(true);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.body.classList.contains("modal-open")) setBell(false);
  });

  // 功能分類：一次只打開一類
  for (const head of groups.querySelectorAll(".mg-head")) {
    head.addEventListener("click", () => {
      const open = head.getAttribute("aria-expanded") !== "true";
      for (const h of groups.querySelectorAll(".mg-head")) {
        const on = h === head && open;
        h.setAttribute("aria-expanded", String(on));
        h.nextElementSibling.hidden = !on;
      }
    });
  }

  function arrange() {
    mover.restore();
    setBell(false);
    if (!view.matches) return;
    const actions = $("actions");
    for (const box of groups.querySelectorAll("[data-take]")) {
      for (const name of box.dataset.take.split(" ")) {
        const source = actions.querySelector(`.act-main [data-action="${name}"], .act-sub [data-action="${name}"]`);
        const own = box.querySelector(`[data-action="${name}"]`);
        if (source) mover.move(source, box);
        else if (own) box.appendChild(own); // 手機才有的按鈕（訓練場、設定）照清單順序排
      }
    }
    mover.move(actions.querySelector(".act-alert"), $("bell-body"));
    mover.move($("log-decide"), $("bell-body"));
  }
  view.addEventListener("change", arrange);
  arrange();

  const setTab = (tab) => {
    document.body.dataset.tab = tab;
    for (const b of tabbar.querySelectorAll("[data-tab]")) b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
    if (tab === "people") deck.restore();
  };
  for (const b of tabbar.querySelectorAll("[data-tab]")) {
    b.addEventListener("click", () => {
      setTab(b.dataset.tab);
      onTab?.(); // 道具頁要現畫、要暫停計時；離開時接著走
    });
  }
  window.addEventListener("resize", () => deck.update());
  setTab("log");

  const badge = (el, n) => {
    el.hidden = !n;
    el.textContent = n || "";
  };
  return {
    refresh(runCount = 0) {
      deck.update();
      const cards = [...$("log-decide").querySelectorAll(".decide-card")].map((el) => ({ god: el.classList.contains("god"), left: Number(el.dataset.left) }));
      const alerts = ["btn-mandatory", "btn-rival"].filter((id) => $(id).style.display !== "none").length;
      const { total, urgent } = bellState(cards, alerts);
      badge(bell.querySelector(".tab-badge"), total);
      bell.classList.toggle("urgent", urgent);
      bell.setAttribute("aria-label", total ? `通知，${total} 件事要你決定` : "通知");
      document.body.classList.toggle("has-todo", total > 0);
      sheet.querySelector(".bell-empty").hidden = total > 0 || Boolean($("log-decide").querySelector(".decide-more"));
      badge(tabbar.querySelector(".tab-badge.runs"), runCount);
    },
  };
}
