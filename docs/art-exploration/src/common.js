/* 共用假資料（三個預覽都用同一份，方便比較）。只是展示用，不接真存檔。 */
const WORLDS = [
  // [全名, 兩字簡稱, 圖騰, 章]
  ["密室殺陣","殺陣","gear",1],["喪屍危城","危城","hand",1],["猛鬼宿舍","宿舍","door",1],["絕命荒島","荒島","palm",1],["極寒列車","列車","rail",1],["骸骨巨獸島","骸骨","skull",1,1],
  ["漠北刀客行","刀客","blade",2],["血族古堡","古堡","fang",2],["黃沙古墓","古墓","pyramid",2],["蒸氣機甲城","機甲","chimney",2],["幽靈海盜灣","海盜","wave",2],["熔岩龍巢","龍巢","flame",2,1],
  ["血月霧都","霧都","moon",3],["霓虹夜城","夜城","bolt",3],["百鬼夜行京","百鬼","torii",3],["浮空奧術塔","奧術","tower",3],["異星蟲巢","蟲巢","hive",3],["雷鳴天空城","天空","spear",3,1],
  ["九州劍仙界","劍仙","sword",4],["幽冥斷界","斷界","scythe",4],["亞空間聖戰","聖戰","cross",4],["諸神黃昏庭","黃昏","tree",4],["太古凶獸荒原","凶獸","claw",4],["噬界虛空淵","虛空","vortex",4,1],
  ["因果時鐘塔","時鐘","clock",5],["黑暗森林星海","星海","star",5],["舊日幻夢境","幻夢","eye",5],["混沌封神劫","封神","taiji",5],["戴森機械神國","戴森","sun",5],["原初神座中樞","神座","origin",5,1],
].map(([name, short, motif, ch, boss], i) => ({ id: i, name, short, motif, ch, boss: !!boss }));

/* 圖騰：24×24 線條圖，全部原創簡化幾何，不用 emoji、不用外部素材 */
const MOTIFS = {
  gear:'<circle cx="12" cy="12" r="3.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="6.5"/>',
  hand:'<path d="M8 20v-8M8 12V5.5a1.5 1.5 0 0 1 3 0V11M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 6-6 6H9.5L5 15.5a1.5 1.5 0 0 1 2.2-2"/>',
  door:'<path d="M6 21V4h12v17M3 21h18"/><circle cx="15" cy="12.5" r="1"/><path d="M9 8h3"/>',
  palm:'<path d="M12 21c0-5 1-9 0-12M12 9C9 6 5 6 3 8M12 9c3-3 7-3 9-1M12 9c-1-3-4-5-7-5M12 9c1-3 4-5 7-5M7 21h10"/>',
  rail:'<path d="M7 3 4 21M17 3l3 18M5.5 8h13M5 13h14M4.4 18h15.2"/>',
  skull:'<path d="M5 11a7 7 0 1 1 14 0v4h-2v4H7v-4H5z"/><circle cx="9.5" cy="11.5" r="1.6"/><circle cx="14.5" cy="11.5" r="1.6"/><path d="M11 19v-2M13 19v-2"/>',
  blade:'<path d="M4 20 16 8l3-5-5 3L2 18M6 14l4 4"/>',
  fang:'<path d="M3 6c3 2 6 2 9 0 3 2 6 2 9 0M7 7l2 7 2-6M13 8l2 6 2-7"/>',
  pyramid:'<path d="M12 3 2 20h20zM12 3l3 17M7 12h7"/>',
  chimney:'<path d="M4 21V12l5-3v3l5-3v3l5-3v12zM15 9V4h3v5"/><path d="M16 2.5c1-1 2-1 3 0"/>',
  wave:'<path d="M2 15c2.5-3 5-3 7.5 0s5 3 7.5 0 3.5-2 5-1M2 20c2.5-3 5-3 7.5 0s5 3 7.5 0M12 4v8M8 7h8"/>',
  flame:'<path d="M12 21c-4 0-7-3-7-7 0-4 4-6 4-10 2 2 3 4 3 6 1-1 2-2 2-4 3 2 5 5 5 8 0 4-3 7-7 7z"/><path d="M12 21c-2 0-3-1.5-3-3.5S12 14 12 12c1 2 3 3.5 3 5.5S14 21 12 21z"/>',
  moon:'<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>',
  bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  torii:'<path d="M2 5c6 1 14 1 20 0M4 9h16M7 6v15M17 6v15M12 6v3"/>',
  tower:'<path d="M9 21V9l3-6 3 6v12M6 21h12M9 13h6M12 3v-1"/><circle cx="12" cy="16" r="1"/>',
  hive:'<path d="M8 4h4l2 3.5-2 3.5H8L6 7.5zM14 9h4l2 3.5-2 3.5h-4l-2-3.5zM6 13h4l2 3.5-2 3.5H6l-2-3.5z"/>',
  spear:'<path d="M12 2v20M12 2l-3 5h6zM8 12l4 2 4-2M6 6l-3 3 3 3M18 6l3 3-3 3"/>',
  sword:'<path d="M12 2v15M9 17h6M12 17v5M10 2h4"/><path d="M5 20 19 6M19 20 5 6" opacity=".35"/>',
  scythe:'<path d="M6 22 14 4M14 4c4 0 7 3 7 6-3-2-6-3-9-2"/>',
  cross:'<path d="M12 2v20M5 8h14M8 5l8 6M16 5l-8 6" />',
  tree:'<path d="M12 22V8M12 8 7 3M12 8l5-5M12 13l-6-3M12 13l6-3M12 22l-4-2M12 22l4-2"/>',
  claw:'<path d="M5 3c2 6 2 12-1 18M11 2c2 6 2 13-1 19M17 3c2 6 2 12-1 18"/>',
  vortex:'<path d="M12 12m-1 0a1 1 0 1 0 2 0 3 3 0 1 0-6 0 5 5 0 1 0 10 0 7 7 0 1 0-14 0 9 9 0 1 0 18 0"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3M12 3V1M12 23v-2"/>',
  star:'<path d="M12 2l2.5 7.5H22l-6 4.5 2.3 7.5L12 17l-6.3 4.5L8 14 2 9.5h7.5z"/>',
  eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M4 4l2 2M20 4l-2 2"/>',
  taiji:'<circle cx="12" cy="12" r="9"/><path d="M12 3a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 0 0 9"/><circle cx="12" cy="7.5" r="1"/><circle cx="12" cy="16.5" r="1"/>',
  sun:'<circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 2"/><path d="M12 1v2M12 21v2M1 12h2M21 12h2"/>',
  origin:'<rect x="5" y="5" width="14" height="14"/><rect x="9" y="9" width="6" height="6"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>',
};
const CH_NAMES = ["", "第一章", "第二章", "第三章", "第四章", "第五章"];

const CREW = [
  { name:"林曉夏", rank:"S", pow:128, san:72, room:"training", tag:"劍術", st:"待命" },
  { name:"周子衡", rank:"A", pow:81, san:55, room:"dorm", tag:"狙擊", st:"休息" },
  { name:"陳默",   rank:"A", pow:74, san:38, room:"canteen", tag:"醫療", st:"吃飯" },
  { name:"蘇芷晴", rank:"B", pow:51, san:90, room:"shop", tag:"情報", st:"逛街" },
  { name:"黎昊",   rank:"B", pow:47, san:61, room:"training", tag:"盾衛", st:"訓練" },
  { name:"方小滿", rank:"C", pow:39, san:83, room:"dorm", tag:"幸運", st:"睡覺" },
  { name:"葉知秋", rank:"B", pow:49, san:24, room:"canteen", tag:"爆破", st:"發呆", hurt:true },
  { name:"沈一白", rank:"C", pow:36, san:70, room:"portal", tag:"偵查", st:"待命" },
];
const ROOMS = [
  { id:"dorm", label:"宿舍" }, { id:"canteen", label:"餐廳" }, { id:"training", label:"訓練場" },
  { id:"shop", label:"商店" }, { id:"portal", label:"傳送門" },
];
const LOG = [
  ["system","第 47 天，主神打卡上班。今日維持費 1,240 已扣款。"],
  ["runStart","林曉夏、黎昊、沈一白 進入〔猛鬼宿舍〕。"],
  ["roomPass","午夜走廊：腳步聲在身後響起時，小隊集體停步、不回頭。"],
  ["social","陳默在餐廳替葉知秋包紮，兩人一句話都沒說。"],
  ["roomFail","公共浴室：黎昊聽見有人叫自己的名字，被鏡子裡的手拽了一下。"],
  ["relation","周子衡 與 蘇芷晴 的關係變成「互相欠人情」。"],
  ["gacha","公開招募：A 級 周子衡 簽下合約。"],
  ["drama","方小滿 在宿舍偷偷把積分換成了糖果。"],
  ["roomPass","舍監室：翻出舊名冊，把該燒的那一頁燒了。"],
  ["runEnd","〔猛鬼宿舍〕通關！帶回 312 積分，稅後入公庫 187。"],
  ["injury","葉知秋 理智跌到 24，需要休息 2 天。"],
  ["death","〔血族古堡〕回報：一名外派輪迴者失聯。"],
];
const LOG_LABEL = { system:"系統", runStart:"出發", roomPass:"通過", roomFail:"受傷", social:"日常", relation:"關係", gacha:"招募", drama:"八卦", runEnd:"結算", injury:"傷勢", death:"死亡" };
const RECRUITS = [
  { name:"白夜", rank:"S", tag:"空間系", line:"「這裡比我上一個世界安靜多了。」" },
  { name:"江遙", rank:"A", tag:"弓術", line:"「先說好，我只接有加班費的副本。」" },
  { name:"羅小魚", rank:"B", tag:"治療", line:"「我會盡量不哭的。」" },
];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const motifSvg = (m, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MOTIFS[m] || ""}</svg>`;

/* 簡易 FPS 量測（給「效能取捨」面板用） */
function fpsMeter(el) {
  let n = 0, t0 = performance.now();
  (function loop(t) { n++; if (t - t0 > 1000) { el.textContent = Math.round((n * 1000) / (t - t0)) + " fps"; n = 0; t0 = t; } requestAnimationFrame(loop); })(t0);
}
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
