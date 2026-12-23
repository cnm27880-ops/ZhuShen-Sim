// 把 common.js 與第三方函式庫內嵌進每個預覽，產出可單檔打開的 HTML（不需要網路，字體除外）
import { readFileSync, writeFileSync } from "node:fs";
const dir = new URL(".", import.meta.url).pathname;
const common = readFileSync(dir + "common.js", "utf8");
const vendor = (p) => readFileSync(dir + "vendor/" + p, "utf8").replace(/\/\/# sourceMappingURL=.*$/m, "").replace(/<\/script/gi, "<\\/script");
for (const f of ["a-board", "b-night", "c-sky", "d-system", "e-void", "f-temple", "g-island", "h-pawns", "i-sticker"]) {
  let html;
  try { html = readFileSync(dir + f + ".src.html", "utf8"); } catch { continue; }
  html = html.replace("/*COMMON*/", () => common).replace(/\/\*VENDOR:([\w.-]+)\*\//g, (_, p) => vendor(p));
  writeFileSync(dir + "../" + f + ".html", html);
  console.log("built", f, html.length);
}
