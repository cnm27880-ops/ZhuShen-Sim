// 版面操作（手機、電腦同一套）：底部分頁列、小人清單（長按或滑鼠按住開撲克牌式的卡）、通知鈴鐺、分類收合的功能頁。只管畫面，不碰遊戲規則。
import { esc } from "./html.js";
import { ISLAND } from "./runpage.js";

const FAN_MAX = 6; // 再遠的牌都看不到了，不用算下去

/** 一張牌離畫面中心幾張牌（左負右正），拿來排半弧扇形 */
export function fanOffset(cardCenter, viewCenter, step) {
  if (!step) return 0;
  return Math.max(-FAN_MAX, Math.min(FAN_MAX, (cardCenter - viewCenter) / step));
}

/** 最靠近畫面中心的是第幾張 */
export function nearestIndex(centers, viewCenter) {
  let best = 0;
  centers.forEach((c, i) => {
    if (Math.abs(c - viewCenter) < Math.abs(centers[best] - viewCenter)) best = i;
  });
  return best;
}

/** 小人卡正面。v 是 main.js 整理好的資料；figure、status、recent 是已經組好的 HTML */
export function deckCardHtml(v) {
  const corner = `<span class="rank rank-${v.rank}">${v.rank}</span>`;
  return `<div class="deck-head">${corner}<span class="deck-name">${esc(v.name)}</span><span class="deck-power"><small>戰力</small><b>${v.power}</b></span></div>
    <div class="deck-fig">${ISLAND}${v.figure}</div>
    <div class="deck-status">${v.status}</div>
    <div class="deck-sanity"><span>理智</span><div class="bar ${v.sanity < 40 ? "low" : ""}"><i style="width:${v.sanity}%"></i></div><b>${v.sanity}</b></div>
    ${v.grudge > 0 ? `<div class="deck-sanity"><span>怨氣</span><div class="bar grudge"><i style="width:${v.grudge}%"></i></div><b>${v.grudge}</b></div>` : ""}
    <div class="card-tags">${(v.marks ?? []).map((m) => `<span class="mark-chip" style="--mark:${m.color}">${esc(m.name)}</span>`).join("")}${v.tags.map((t) => `<span class="tag-dot-${t.rarity}-chip">${esc(t.name)}</span>`).join("")}</div>
    <div class="card-recent">${v.recent}</div>
    <div class="deck-actions">
      <button type="button" class="card-open" data-action="open-detail" data-id="${v.id}">查看檔案</button>
      <button type="button" class="follow-btn ${v.followed ? "on" : ""}" data-action="toggle-follow" data-id="${v.id}" aria-pressed="${v.followed}">${v.followed ? "取消鎖定" : "鎖定視角"}</button>
    </div>`;
}

/** 牌列：用瀏覽器原生的左右滑（scroll-snap，一張一張停），這裡只負責扇形位置、張數和左右鈕。
 *  每張牌外面包一個窄的 .deck-slot 當「停靠點」，牌本身用 transform 排成半弧，傾斜不會影響滑動的位置。 */
function createDeck(root, nav) {
  const count = nav.querySelector("#deck-count");
  const [prev, next] = nav.querySelectorAll("[data-deck]");
  let index = 0;
  let frame = 0;

  const cards = () => [...root.querySelectorAll(".card.deck")];
  const centerOf = (el) => el.parentElement.offsetLeft + el.parentElement.offsetWidth / 2; // 量停靠點，不受扇形 transform 影響

  function update() {
    const list = cards();
    nav.classList.toggle("empty-deck", list.length === 0);
    if (!list.length || !root.clientWidth) return; // 分頁沒開著時量不到尺寸，不要覆蓋記住的位置
    const centers = list.map(centerOf);
    const mid = root.scrollLeft + root.clientWidth / 2;
    const step = list.length > 1 ? centers[1] - centers[0] : list[0].parentElement.offsetWidth;
    root.classList.toggle("few", list.length <= 3); // 人少的時候扇形張開一點
    const reach = Number(getComputedStyle(root).getPropertyValue("--reach")) || FAN_MAX; // 左右各看得到幾張（CSS 依螢幕寬度決定）
    index = nearestIndex(centers, mid);
    list.forEach((el, i) => {
      const d = fanOffset(centers[i], mid, step);
      const ad = Math.abs(d);
      el.style.setProperty("--d", d.toFixed(3));
      el.style.setProperty("--ad", ad.toFixed(3));
      el.style.setProperty("--a", Math.max(-3, Math.min(3, d)).toFixed(3)); // 傾斜角度最多到第 3 張
      el.parentElement.style.zIndex = String(100 - Math.round(ad * 10)); // 中間的牌疊最上面
      el.parentElement.style.visibility = ad >= reach ? "hidden" : "";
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
    /** 直接停在這個人的牌上（從清單長按進來時用） */
    show(id) {
      goTo(root.querySelector(`.card.deck[data-id="${id}"]`), "instant");
      update();
    },
  };
}

export const LONG_PRESS_MS = 450;
export const LONG_PRESS_SLOP = 10; // 手指移動超過這麼多像素就當作在滑，不算長按

/**
 * 清單上的長按：按住一列 LONG_PRESS_MS 才打開。滑動、移開、提早放手都不算。
 * 回傳 pressing()：手指還按著時清單不要重畫，不然按到一半那一列會被換掉。
 */
function createLongPress(list, open) {
  let timer = 0;
  let row = null;
  let x = 0;
  let y = 0;
  let scrolledAt = -Infinity;
  let swallow = false; // 長按成功後，放手產生的那一下點擊不能落到剛打開的卡片上

  const cancel = () => {
    clearTimeout(timer);
    row?.classList.remove("pressing");
    row = null;
  };
  list.addEventListener("pointerdown", (e) => {
    cancel();
    const target = e.target.closest(".person-row");
    if (!target || !e.isPrimary || e.button !== 0) return;
    if (performance.now() - scrolledAt < 150) return; // 按一下把慣性滑動停住，不算長按
    row = target;
    x = e.clientX;
    y = e.clientY;
    row.classList.add("pressing");
    timer = setTimeout(() => {
      const { id } = row.dataset;
      cancel();
      swallow = true;
      open(id);
    }, LONG_PRESS_MS);
  });
  window.addEventListener("pointermove", (e) => {
    if (row && Math.hypot(e.clientX - x, e.clientY - y) > LONG_PRESS_SLOP) cancel();
  });
  window.addEventListener("pointerup", cancel);
  window.addEventListener("pointercancel", cancel); // 瀏覽器接手捲動時會送這個
  list.addEventListener(
    "scroll",
    () => {
      scrolledAt = performance.now();
      cancel();
    },
    { passive: true }
  );
  // 鍵盤（Enter／空白鍵）按一列也能開，沒有長按可用的人不會卡住
  list.addEventListener("click", (e) => {
    const target = e.target.closest(".person-row");
    if (target && e.detail === 0) open(target.dataset.id);
  });
  for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => (swallow = false), true);
  window.addEventListener(
    "click",
    (e) => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true
  );

  return { pressing: () => row !== null };
}

/** 鈴鐺上要顯示什麼。cards：待決定的卡（{ god, left }）；alerts：出現中的強制任務／洲際碰撞幾件 */
export function bellState(cards, alerts) {
  const total = cards.length + alerts;
  // 危急（鈴鐺變紅、會晃）：有強制任務／洲際碰撞、主神搞事，或哪件事剩不到 2 天
  return { total, urgent: alerts > 0 || cards.some((c) => c.god || c.left <= 1) };
}

/**
 * 接上分頁列、小人清單與牌列、鈴鐺、功能分類。回傳的 refresh(副本數) 在每次重畫後呼叫。
 * onCardOpen／onCardClose：打開、收起小人卡時通知 main.js（它要把牌照清單順序排好）
 */
export function initMobile({ onTab, onCardOpen, onCardClose } = {}) {
  const $ = (id) => document.getElementById(id);
  const tabbar = $("tabbar");
  const sheet = $("bell-sheet");
  const bell = $("btn-bell");
  const groups = $("menu-groups");
  const deck = createDeck($("roster"), $("deck-nav"));

  const closeCard = () => {
    if (!document.body.classList.contains("people-card")) return;
    document.body.classList.remove("people-card");
    onCardClose?.();
  };
  const press = createLongPress($("people-list"), (id) => {
    // 電腦版的日誌頁側欄也有小人清單：按住就跳到小人頁開卡
    if (document.body.dataset.tab !== "people") setTab("people");
    onCardOpen?.();
    document.body.classList.add("people-card");
    deck.show(id);
  });
  $("people-back").addEventListener("click", closeCard);
  // 小人頁長按不要跳出瀏覽器自己的選單
  $("people-list").closest("footer").addEventListener("contextmenu", (e) => {
    if (document.body.dataset.tab === "people") e.preventDefault();
  });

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

  // 功能分類：手機一次只打開一類；電腦版位置夠，四類全部攤開
  const wide = globalThis.matchMedia?.("(min-width: 761px)");
  const spreadGroups = () => {
    for (const h of groups.querySelectorAll(".mg-head")) {
      h.setAttribute("aria-expanded", String(Boolean(wide?.matches)));
      h.tabIndex = wide?.matches ? -1 : 0;
      h.nextElementSibling.hidden = !wide?.matches;
    }
  };
  spreadGroups();
  wide?.addEventListener("change", spreadGroups);
  for (const head of groups.querySelectorAll(".mg-head")) {
    head.addEventListener("click", () => {
      if (wide?.matches) return;
      const open = head.getAttribute("aria-expanded") !== "true";
      for (const h of groups.querySelectorAll(".mg-head")) {
        const on = h === head && open;
        h.setAttribute("aria-expanded", String(on));
        h.nextElementSibling.hidden = !on;
      }
    });
  }

  // 頂欄的兩個小彈出：點「稅」調稅率、點公庫或天數看維持費和空間等級；點旁邊就收起
  const taxBox = document.querySelector(".tax-ctl");
  const taxOpen = $("tax-open");
  const stats = document.querySelector("#topbar .tb-main");
  const detail = $("tb-detail");
  const setTax = (open) => {
    taxBox.classList.toggle("open", open);
    taxOpen.setAttribute("aria-expanded", String(open));
  };
  const setDetail = (open) => {
    detail.hidden = !open;
    stats.setAttribute("aria-expanded", String(open));
  };
  const closePops = () => {
    setTax(false);
    setDetail(false);
  };
  taxOpen.addEventListener("click", () => {
    setDetail(false);
    setTax(!taxBox.classList.contains("open"));
  });
  stats.addEventListener("click", () => {
    setTax(false);
    setDetail(detail.hidden);
  });
  stats.addEventListener("keydown", (e) => {
    if (e.key === "Enter") stats.click();
  });
  document.addEventListener("pointerdown", (e) => {
    if (!taxBox.contains(e.target)) setTax(false);
    if (!stats.contains(e.target) && !detail.contains(e.target)) setDetail(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePops();
  });

  // 公庫／天數那一塊可以點開看細節
  Object.entries({ role: "button", tabindex: "0", "aria-expanded": "false" }).forEach(([k, v]) => stats.setAttribute(k, v));

  const setTab = (tab) => {
    document.body.dataset.tab = tab;
    for (const b of tabbar.querySelectorAll("[data-tab]")) b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false");
    closeCard(); // 換分頁、或再按一次「小人」，都回到清單
  };
  for (const b of tabbar.querySelectorAll("[data-tab]")) {
    b.addEventListener("click", () => {
      setTab(b.dataset.tab);
      onTab?.(); // 道具頁要現畫、要暫停計時；離開時接著走
    });
  }
  $("people-summary").addEventListener("click", () => {
    setTab("people");
    onTab?.();
  });
  window.addEventListener("resize", () => deck.update());
  setTab("log");

  const badge = (el, n) => {
    el.hidden = !n;
    el.textContent = n || "";
  };
  return {
    pressing: press.pressing,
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
