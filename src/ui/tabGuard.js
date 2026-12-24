// 同一台裝置開了兩個分頁時，兩邊會輪流蓋掉對方的存檔。規則：最後開的那個分頁接手，舊分頁停下來。
// 做法：每個分頁開啟時在 localStorage 寫下自己的編號；別的分頁收到 storage 事件就知道自己被接手了。

export const TAB_KEY = "zhushen-active-tab";

/** 宣告「現在由我這個分頁玩」。之後別的分頁接手時呼叫 onLost（只呼叫一次） */
export function claimTab(onLost, { win = window, storage = localStorage, id = `${Date.now()}-${Math.random()}` } = {}) {
  let lost = false;
  win.addEventListener("storage", (e) => {
    if (lost || e.key !== TAB_KEY || !e.newValue || e.newValue === id) return;
    lost = true;
    onLost();
  });
  try {
    storage.setItem(TAB_KEY, id);
  } catch {
    /* 瀏覽器不給用 localStorage 就沒有兩個分頁共用存檔的問題 */
  }
}
