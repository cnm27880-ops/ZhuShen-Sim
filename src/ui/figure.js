// 貼紙風豆形小人：粗黑線＋白邊、約 2 頭身、有手腳、無臉；情緒用頭上的漫畫雲＋圖標。
// 只回傳 SVG 字串、只讀現有資料（不改存檔）。配件分三層：背飾 → 身體 → 頭飾 → 手持物。
import { getShopItem } from "../data/shopItems.js";
import { MARKS } from "../data/marks.js";

const OL = "#2b2420";
const PALETTE = ["#c0392b", "#3d6fb6", "#4f6b3a", "#e58aa3", "#d9a21b", "#8a5ad0"];
const RANK_COLOR = { C: "#8a6a4a", B: "#3d6fb6", A: "#8a5ad0", S: "#d9a21b" };
const BASE_HEADS = ["ribbon", "catears", "beret", "tuft", null];

/** 依裝備決定手上拿什麼、背什麼、戴什麼；沒穿裝備的人用編號分配固定的頭飾，方便認人 */
export function lookOf(s) {
  const gear = (slot) => (s.gear?.[slot] ? getShopItem(s.gear[slot]) : null);
  const n = Math.abs(Number(s.id) || 0);
  const color = PALETTE[n % PALETTE.length];
  const rank = RANK_COLOR[s.rank] ?? RANK_COLOR.C;
  const weapon = gear("weapon");
  const armor = gear("armor");
  const accessory = gear("accessory");

  let hand = null;
  if (weapon) {
    const name = weapon.name;
    hand = /弓|弩/.test(name) ? "bow" : /槍|銃|砲|炮|霰彈/.test(name) ? "gun" : /杖|棍|棒|矛|戟|幡|旗/.test(name) ? "staff" : "sword";
  }
  let back = null;
  if (armor) back = /翼|羽/.test(armor.name) ? "wings" : /背包|囊|氣瓶|噴射/.test(armor.name) ? "backpack" : "cape";
  let head = BASE_HEADS[n % BASE_HEADS.length];
  if (accessory) head = /鏡|儀|盔|面罩/.test(accessory.name) ? "goggles" : "hairpin";

  const marks = (s.marks ?? []).map((m) => m.trait).filter((t) => MARK_GLYPH[t]);

  return {
    ...(marks.length ? { marks } : {}), // 位面烙印：胸口的圓徽章
    head: head && [head, accessory ? rank : color],
    hand: hand && [hand, rank],
    back: back && [back, rank],
  };
}

// halo = true 畫最底下那層白邊（同一份形狀加粗塗白），不用 SVG filter，人多也不卡
const paint = (halo, fill, cls) =>
  halo
    ? `fill="#fff" stroke="#fff" stroke-width="6.8" stroke-linejoin="round"`
    : `${cls ? `class="${cls}" ` : ""}fill="${fill}" stroke="${OL}" stroke-width="2.2" stroke-linejoin="round"`;
const stroke = (halo, d, color, width, cls = "") =>
  halo
    ? `<path d="${d}" fill="none" stroke="#fff" stroke-width="${width + 8.6}" stroke-linecap="round"/>`
    : `<path ${cls ? `class="fo" ` : ""}d="${d}" fill="none" stroke="${OL}" stroke-width="${width + 4}" stroke-linecap="round"/><path ${cls ? `class="${cls}" ` : ""}d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;

const BACK = {
  cape: (h, c) => `<path d="M-8,-25 L8,-25 L19,-5 Q0,1 -19,-5 Z" ${paint(h, c)}/>`,
  backpack: (h, c) => `<rect x="-17" y="-23" width="10" height="14" rx="3" ${paint(h, c)}/>`,
  wings: (h, c) =>
    [-1, 1]
      .map(
        (d) =>
          `<path d="M${d * 5},-23 L${d * 20},-35 L${d * 24},-25 L${d * 19},-19 L${d * 22},-13 L${d * 8},-15 Z" ${paint(h, "#fff")}/>` +
          (h ? "" : `<path d="M${d * 9},-21 L${d * 19},-29" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`),
      )
      .join(""),
};

// 頭的中心 (0,-37)、半徑 12
const HEAD = {
  ribbon: (h, c) => `<path d="M5,-47 L14,-52 L13.5,-42 Z M5,-47 L-3,-53 L-1,-43 Z" ${paint(h, c)}/><circle cx="5" cy="-47" r="2.5" ${paint(h, c)}/>`,
  catears: (h, c) =>
    [-1, 1]
      .map((d) => `<path d="M${d * 3.5},-47.6 L${d * 11},-56 L${d * 12},-42 Z" ${paint(h, "#fff", "fb")}/>` + (h ? "" : `<path d="M${d * 6.5},-47 L${d * 10},-52 L${d * 10.5},-44.5 Z" fill="${c}"/>`))
      .join(""),
  beret: (h, c) => `<ellipse cx="1.5" cy="-46.8" rx="12.5" ry="5" ${paint(h, c)}/><circle cx="1.5" cy="-52" r="1.8" ${paint(h, c)}/>`,
  tuft: (h) => stroke(h, "M0,-49 C-1,-54 3,-57 6,-55", "#fff", 1.4, "fa"),
  goggles: (h, c) =>
    `<path d="M-12,-41 Q0,-47 12,-41" fill="none" stroke="${h ? "#fff" : OL}" stroke-width="${h ? 7 : 2.6}"/>` +
    [-5.5, 5.5].map((x) => `<circle cx="${x}" cy="-44" r="4" ${paint(h, c)}/>` + (h ? "" : `<circle cx="${x - 1}" cy="-45" r="1.3" fill="#fff"/>`)).join(""),
  hairpin: (h, c) => `<path d="M8,-55 L10,-50 L15,-48 L10,-46 L8,-41 L6,-46 L1,-48 L6,-50 Z" ${paint(h, c)}/>`,
};

// 右手握點 (13.5,-13.5)
const HAND = {
  sword: (h, c) =>
    `<rect x="12.2" y="-34" width="2.8" height="20" rx="1" ${paint(h, "#eef2f6")}/><rect x="9" y="-15" width="9.2" height="2.8" rx="1" ${paint(h, c)}/><rect x="12.6" y="-12" width="2" height="5" ${paint(h, "#5a4636")}/>`,
  staff: (h, c) => `<rect x="12.5" y="-35" width="2.2" height="33" rx="1" ${paint(h, "#8a6a4a")}/><circle cx="13.6" cy="-37" r="4" ${paint(h, c)}/>`,
  gun: (h, c) => `<path d="M10,-18 L25,-18 L25,-13.5 L17,-13.5 L16,-8 L11.5,-8 L12,-13.5 L10,-13.5 Z" ${paint(h, "#8b919e")}/>` + (h ? "" : `<rect x="13" y="-16.8" width="6" height="2" fill="${c}"/>`),
  bow: (h, c) => stroke(h, "M13,-30 Q26,-15 13,0", c, 2) + stroke(h, "M13,-30 L13,0", "#f4f4f4", 0.6),
};

// 位面烙印徽章：圓形貼紙＋白色小圖，座標以徽章中心為原點
const MARK_GLYPH = {
  yin: `<path d="M-2.3,2.4 V-.4 C-2.3,-3.6 2.3,-3.6 2.3,-.4 V2.4 L1.1,1.3 L0,2.4 L-1.1,1.3Z" fill="#fff"/>`,
  trap: `<rect x="-2.2" y="-2.2" width="4.4" height="4.4" fill="none" stroke="#fff" stroke-width="1.3"/><circle r=".9" fill="#fff"/>`,
  chase: `<path d="M.8,-3.3 L-2.2,.5 H-.2 L-.8,3.3 L2.2,-.5 H.2Z" fill="#fff"/>`,
  heart: `<path d="M0,2.7 C-4.4,-.4 -2,-3.8 0,-1.4 C2,-3.8 4.4,-.4 0,2.7Z" fill="#fff"/>`,
  grind: `<path d="M-2.6,0 H2.6 M0,-2.6 V2.6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`,
  peril: `<path d="M0,-3.4 L.9,-1 L3.4,-.9 L1.5,.7 L2.1,3.1 L0,1.7 L-2.1,3.1 L-1.5,.7 L-3.4,-.9 L-.9,-1Z" fill="#fff"/>`,
};

function badges(marks = []) {
  const xs = marks.length > 1 ? [-4.8, 4.8] : [0];
  return marks
    .slice(0, 2)
    .map((t, i) => `<g class="mark-badge" transform="translate(${xs[i]} -15.5)"><circle r="4.6" fill="${MARKS[t].color}" stroke="${OL}" stroke-width="1.3"/>${MARK_GLYPH[t]}</g>`)
    .join("");
}

function body(h) {
  const arm = (d) => stroke(h, d, "#fff", 2.2, "fa");
  return (
    `<rect x="-6.5" y="-8" width="5.2" height="8" rx="2.4" ${paint(h, "#fff", "fb")}/><rect x="1.3" y="-8" width="5.2" height="8" rx="2.4" ${paint(h, "#fff", "fb")}/>` +
    arm("M-9,-21 L-12.5,-13") +
    arm("M9,-21 L13.5,-13.5") +
    `<path d="M-7.5,-26 C-12.5,-23 -12.5,-9 -8,-6.2 Q0,-4.5 8,-6.2 C12.5,-9 12.5,-23 7.5,-26 Q0,-28.5 -7.5,-26Z" ${paint(h, "#fff", "fb")}/>` +
    `<circle cx="0" cy="-37" r="12" ${paint(h, "#fff", "fb")}/>`
  );
}

export function figureSvg(look) {
  const layer = (table, part, halo) => (part ? table[part[0]](halo, part[1]) : "");
  const all = (halo) => layer(BACK, look.back, halo) + body(halo) + layer(HEAD, look.head, halo) + (halo ? "" : badges(look.marks)) + layer(HAND, look.hand, halo);
  return `<svg class="mini-svg" viewBox="-28 -61 56 64" aria-hidden="true">${all(true)}${all(false)}</svg>`;
}

// ───────── 漫畫雲＋圖標 ─────────

const line = (d, color = OL, w = 2.2) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

export const EMOTES = {
  love: { label: "戀愛", icon: `<circle cx="-3" cy="-2.5" r="3.6" fill="#e0533a"/><circle cx="3" cy="-2.5" r="3.6" fill="#e0533a"/><path d="M-6.5,-1.2 L6.5,-1.2 L0,6.2Z" fill="#e0533a"/>` },
  anger: { label: "生氣", icon: line("M-7,-2 Q-2,-2 -2,-7 M2,-7 Q2,-2 7,-2 M7,2 Q2,2 2,7 M-2,7 Q-2,2 -7,2", "#d42a2a", 2.6) },
  injury: { label: "受傷", icon: `<rect x="-8" y="-3.5" width="16" height="7" rx="3.5" fill="#f2c9a0" stroke="${OL}" stroke-width="1.4" transform="rotate(-35)"/>` + line("M-1.6,-1.2 L1.6,1.2 M1.6,-1.2 L-1.6,1.2", "#b0473a", 1.4) },
  sweat: { label: "快崩潰", icon: `<circle cx="0" cy="2.5" r="3.8" fill="#6fb3dc"/><path d="M-3.5,1.2 L0,-6 L3.5,1.2Z" fill="#6fb3dc"/>` },
  happy: { label: "高興", icon: `<path d="M0,-8 L2,-2 L8,0 L2,2 L0,8 L-2,2 L-8,0 L-2,-2Z" fill="#e0a41c"/>` },
  upset: { label: "不爽", icon: line("M-7,1 C-7,-6 4,-6 3,0 C2,5 -4,3 -2,-1 C0,-5 8,-3 7,3", OL, 1.8) },
  lock: { label: "鎖定", icon: `<rect x="-5" y="-1" width="10" height="8" rx="1.5" fill="${OL}"/>` + line("M-3,-1 V-3.5 A3,3 0 0 1 3,-3.5 V-1", OL, 1.8) },
  pod: { label: "催熟中", icon: `<path d="M0,-8 C5,-8 6.5,0 6.5,2 C6.5,9 -6.5,9 -6.5,2 C-6.5,0 -5,-8 0,-8Z" fill="#ffe9b8" stroke="${OL}" stroke-width="1.6"/>` },
  sleep: { label: "睡覺", icon: line("M-7,0 H-1 L-7,6 H-1 M1,-7 H7 L1,-1 H7", "#4a5a8a", 2) },
  eat: { label: "吃飯", icon: `<path d="M-8,0 H8 Q7,7 0,7 Q-7,7 -8,0Z" fill="#e58a5a" stroke="${OL}" stroke-width="1.5"/>` + line("M-3,-3 q-2,-2 0,-4 M3,-3 q-2,-2 0,-4", "#8a8f9c", 1.4) },
  train: { label: "訓練", icon: line("M-4,0 H4", OL, 2.4) + `<rect x="-8" y="-5" width="4" height="10" rx="1.2" fill="${OL}"/><rect x="4" y="-5" width="4" height="10" rx="1.2" fill="${OL}"/>` },
  shop: { label: "逛街", icon: `<path d="M-6.5,-2 H6.5 L5.5,7 H-5.5Z" fill="#7fb37a" stroke="${OL}" stroke-width="1.5"/>` + line("M-3,-2 V-4 A3,3 0 0 1 3,-4 V-2", OL, 1.6) },
  wait: { label: "待命", icon: [-5, 0, 5].map((x) => `<circle cx="${x}" cy="1" r="1.7" fill="${OL}"/>`).join("") },
};

export function cloudSvg(key, small = false) {
  const emote = EMOTES[key];
  if (!emote) return "";
  const puffs = [[-9, 0, 9], [0, -5, 10], [9, 0, 9], [0, 4, 9]];
  const tail = [[-9, 15, 2.2], [-13, 21, 1.2]];
  const circles = [...puffs, ...tail];
  return (
    `<svg class="cloud${small ? " cloud-act" : ""}" viewBox="-21 -18 42 43" role="img" aria-label="${emote.label}">` +
    circles.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + 1.6}" fill="${OL}" fill-opacity=".45"/>`).join("") +
    circles.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`).join("") +
    emote.icon +
    `</svg>`
  );
}
