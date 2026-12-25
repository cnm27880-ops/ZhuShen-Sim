// 三個自動功能（自動派遣／自動建設／自動挑戰侵蝕）的每日維護費。只放規則，不碰畫面。
// 數字在 CONFIG.autoFee。開著且當天會運作才收；公庫付不起就不收、也不借債：
//   自動派遣降為每天最多 brokeMaxTeams 隊（不整個停掉，避免放置玩家斷收入而破產）；自動挑戰侵蝕當天停擺。
// 自動建設只在公庫高於安全水位的日子收費（facilities.js），水位遠高於費用，所以實際上不會欠費。
// 主神強制任務的自動處理不受影響（不派就是抹殺，不能被維護費擋住）。
// 存檔：state.autoFee = { unpaid: { dispatch, build, erosion } }，舊存檔沒有這欄也能直接用。

import { CONFIG } from "../data/config.js";
import { emit } from "./core.js";
import { logText } from "./templates.js";

export const AUTO_FEE_NAMES = { dispatch: "自動派遣", build: "自動建設", erosion: "自動挑戰侵蝕" };

/** 目前空間等級下，這個自動功能一天的維護費 */
export function autoFeeOf(state, id) {
  const table = CONFIG.autoFee[id];
  return table[Math.min(table.length, state.spaceLevel ?? 1) - 1] ?? 0;
}

/** 最近一次收費是不是付不出來 */
export const autoFeeUnpaid = (state, id) => !!state.autoFee?.unpaid?.[id];

/** 收今天的維護費。回傳 true = 付清（或免費），false = 公庫不夠，這次不收 */
export function payAutoFee(state, id) {
  const fee = autoFeeOf(state, id);
  const a = (state.autoFee ??= { unpaid: {} });
  if (fee <= 0 || state.points >= fee) {
    state.points -= fee;
    a.unpaid[id] = false;
    return true;
  }
  // 只在「從付得起變成付不起」時提示一次，避免每天洗版
  if (!a.unpaid[id]) emit(state, "automation", logText(state, id === "dispatch" ? "autoFeeDispatch" : "autoFeeOff", { name: AUTO_FEE_NAMES[id], fee }));
  a.unpaid[id] = true;
  return false;
}
