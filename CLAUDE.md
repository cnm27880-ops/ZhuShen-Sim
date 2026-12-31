# 主神空間主管模擬器 (ZhuShen-Sim)

養成管理模擬器：玩家扮演被主神壓榨的主神空間主管，管理輪迴者、派他們去副本送死、處理他們的八卦跟恩怨。

## 技術

- 純靜態網站：HTML + CSS + JavaScript，零外部依賴，沒有打包、沒有 build
- 存檔：localStorage 自動存檔
- 亂數：可重現亂數（seeded random）
- 測試：Node.js 測試（`npm test`）；平衡模擬（`npm run sim`）
- 部署：Cloudflare Workers（靜態網站＋`/api/*` 後端＋D1，設定在 `wrangler.jsonc`，網址 ZhuShen-Sim.yuci8660.uk）

## 省 token 規則（最重要）

- **不要掃描整個專案**。先看下面的檔案地圖，只開跟任務有關的檔案。
- 不確定要改哪裡時，先列出你打算讀／改的檔案，等我同意再動手。
- 不要讀圖片、`node_modules/`、`package-lock.json`。
- 小改動用局部編輯，不要整檔重寫。改完只回報改了哪些檔案、各一句話，不要貼整段程式碼。失敗、沒測到、以及需要我自己做的步驟一定要寫（指令要能直接複製）。
- 不要主動重構、改名、加套件或改其他沒提到的檔案。
- **每次改完一個問題就開新聊天室**，省額度。不要在一個聊天室裡連續改很多問題。

## 開發者說明

開發者是程式新手：回覆用繁體中文，步驟要具體，指令要能直接複製貼上。
專業術語首次出現附英文。

## 檔案地圖

短版，先用這份找檔案。需要欄位、函式、規則細節時，到 `docs/FILE_MAP.md` 搜尋那個檔名，只讀那一列。
新的詳細說明寫進 `docs/`，這裡一個檔案只留一行。

**頁面與資料（`src/data/`）**
- `index.html`、`styles.css`：主頁面與樣式
- `config.js`：所有可調數字
- `dungeons.js`、`worlds.js`：30 個世界的副本資料與名稱
- `worldRewards.js`、`worldRooms.js`：首通獎勵、房間文字
- `shopRaw.js`：240 件商品原始列（**改價錢、名稱、描述、白值只改這裡**）；`shopItems.js`：解析與特殊效果；`legacyItems.js`：舊存檔商品（已停售）；`shop.js`：相容用 re-export
- `tags.js`（標籤，加標籤只改這裡）、`relations.js`（關係事件）、`logs.js`（日誌句子）
- `codexTags.js`、`tagCodex.js`：詞條庫（文字可改；編號／id／稀有度／好壞色不要動）
- `logCategories.js`、`wishes.js`、`godEvents.js`、`mandatory.js`、`names.js`、`mutations.js`、`relics.js`
- `personality.js`、`traitEvents.js`（個性）、`squadStyles.js`（小隊流派）、`dramaEvents.js`（人際事件）、`tensionEvents.js`（張力事件）
- `automation.js`、`facilities.js`、`rivals.js`、`achievements.js`、`achievementSets.js`、`globalAchievements.js`
- `dungeonEvents.js`（副本特殊事件）、`collectionFx.js`（收藏效果）

**引擎（`src/engine/`，純規則、不碰 DOM）**
- `core.js`（狀態、維持費、破產、存檔遷移、抽卡、時間）、`dungeon.js`（副本結算、解鎖）、`dispatch.js`（自動派遣、主迴圈）
- `rng.js`、`templates.js`、`tags.js`（戰力計算）、`relations.js`、`growth.js`（強化、基因鎖、結晶）
- `wishes.js`、`godEvents.js`、`mandatory.js`、`sanity.js`、`memorial.js`、`children.js`、`dayChapter.js`（天數對應章節）
- `shop.js`、`market.js`（黑市）、`shopping.js`（自主逛街）、`wallet.js`、`levy.js`（強徵私房錢）、`inventory.js`、`gearFx.js`、`gearTransfer.js`
- `personality.js`、`traitEvents.js`、`squad.js`、`drama.js`、`lineage.js`、`tension.js`
- `pressure.js`（抽成與考核）、`ending.js`（結局）、`automation.js`、`autoFee.js`（三個自動功能維護費）、`facilities.js`、`erosion.js`、`rivals.js`、`gossip.js`
- `board.js`（任務榜）、`relics.js`、`marks.js`（位面烙印）、`life.js`、`alerts.js`、`autoMode.js`、`scoreboard.js`、`cloudSync.js`
- `dungeonEvents.js`、`collectionFx.js`、`collectionBook.js`、`globalAchievements.js`

**畫面（`src/ui/`）**
- `main.js`：主畫面（在 `cardInner` 加欄位時要同步加進 `rosterKey`，否則卡片不更新）
- `figure.js`：貼紙風豆形小人與漫畫雲
- `feed.js`：主神日誌卡片流的分組規則（大卡／一趟一張／小事收起），純函式
- `collectionPanel.js`、`codex.js`、`gossipCard.js`
- `cloud.js`、`cover.js`、`leaderboard.js`、`html.js`（玩家來源文字進 HTML 前先過 `esc()`）

**其他**
- `test/`：測試；`scripts/sim.mjs`：平衡模擬；`server.mjs`：本機預覽（`npm start` → http://localhost:5173）
- `worker/`：雲端後端（密鑰只放 Cloudflare 後台，不進 git；設定見 `docs/CLOUD_SETUP.md`）
- `docs/GAME_DESIGN_PLAN.md`（完整設計）、`docs/CORE_DESIGN.md`（規格與數字）、`docs/DEV_HISTORY.md`（開發紀錄）、`docs/TAG_TRANSLATION.md`、`docs/COLLECTION_EFFECTS.md`
- `README.md`：專案說明（內容偏舊）

## 慣例與注意

- UI 文字一律繁體中文。
- 所有可調數字都放在 `src/data/config.js`，不要寫死在引擎裡面。
- 引擎（`src/engine/`）是純規則，不碰 DOM，方便測試。畫面邏輯全部放在 `src/ui/`。
- 擴充標籤、副本時，只改 `src/data/` 裡面的資料表，不要改引擎。
- 迷你小人是貼紙風豆形（`src/ui/figure.js`），用 CSS transition 滑動，不要做複雜動畫。配件與情緒用 CSS／SVG 圖形，不要用 emoji（`ui/main.js` 會把畫面文字的 emoji 濾掉）。
- 主神空間是浮空島主題，功能是場景裡的建築（露葵 2026-12 選定，之後的物品圖也走貼紙風）；其他畫面維持白色扁平。迷你小人統一顏色，靠配件跟服飾區分。
- 看到疑似 bug 的地方，先問是不是刻意設計，不要直接當 bug 改。
- 檔案操作前先盤點、逐一驗證，刪除或移動前先確認範圍。

## 核心設計

改玩法規則或數值前，先到 `docs/CORE_DESIGN.md` 讀相關段落。完整設計在 `docs/GAME_DESIGN_PLAN.md`。

- 養成管理模擬器：時間自動跑，玩家看小人、做管理決策。
- 一般副本沒有強制期限；例外是主神強制血腥任務。壓力來自每日維持費與主神搞事。
- 空間 Lv.1～5，首通各章尾王升級；尾王要先累計通關該章常規關才開放。
- 主神空間直接殺人會被懲罰，間接借刀殺人允許，副本裡隨便殺。
- 「好感」一律指淨好感 `affinity = love - hate`。
- 副本特殊事件、收藏物品、全局成就都**絕不加副本通過率**；事件與收藏物品也不加戰力。

## 開發紀錄

已完成的階段與 2026-11 修復紀錄在 `docs/DEV_HISTORY.md`。裡面有幾項「待露葵確認」的設計與暫定值；改到尾王守門、商店階級累積、副本中維持費時先查。

## 驗收指令

```bash
npm test
```

675 項測試都要通過。改到數值時再跑 `npm run sim` 看各章首通天數。改到畫面（`index.html`、`styles.css`、`src/ui/`）時，再用 Chromium 實際操作一輪（手動派遣 → 副本 → 結算 → 抽卡 → 鎖定 → 回收 → 自動派遣 → 許願彈窗 → 主神搞事彈窗 → 重新整理讀檔），確認沒有主控台錯誤。

## 不可違反的規則

1. 這是獨立專案，與舊 AI-TRPG 專案無關；舊專案的規則（六維十技能、Prompt 快取契約等）不適用。
2. 不要破壞現有測試。改完程式碼後一定要跑 `npm test`，675 項都要通過。
3. 所有可調數字都要放在 `src/data/config.js`，不要寫死在引擎裡。
4. 引擎不要碰 DOM，畫面邏輯不要寫進引擎。
5. 機密（Token、金鑰）永遠不能進 git。

## 部署檢查清單

- 推上 `main` ＝ Cloudflare Workers 自動建置並執行 `npx wrangler deploy`（建置指令留空、根目錄 `/`，後台設定不要改）。合併前先確認 `npm test` 都過。
- `wrangler.jsonc`：assets 目錄是專案根目錄，所以 `.assetsignore` 負責把 `worker/`、`test/`、`docs/`、`CLAUDE.md` 等非網站內容擋掉；**新增遊戲需要的檔案時不要被它誤擋**（`index.html`、`styles.css`、`src/` 必須能被讀到）。`keep_vars: true` 讓後台填的 `GOOGLE_CLIENT_ID`／`PUBLIC_ORIGIN` 不會被部署洗掉；`GOOGLE_CLIENT_SECRET` 只能在後台用 Secret 類型填，**不進 git**。
- 本機完整預覽（真的 Worker＋本機 D1，不用 Cloudflare 帳號）：`npx wrangler d1 execute zhushen-sim --local --file worker/schema.sql`，然後 `npx wrangler dev --port 8799`。
- 部署前確認 `npm test` 675 項全過。

## 還沒做（現在不要做，除非我明確要求）

**Phase 4-G～4-J（還沒做）**：主神即時干預、子嗣繼承值接上、事件引擎重構、小黑屋／信徒／事件鏈／叛逃 Boss、修羅場等、吃瓜 UI、標籤庫擴充（編號待露葵重排）。
**Phase 3（還沒做）**：員工合同（含副本 NPC 與跟 NPC 生小孩）；商店的血統／瞳術／技藝／技能；事件冷卻記憶、事件鏈；更多許願種類與主神搞事種類（見 docs 計畫書 §9、§12、§13）。

**不做**：複雜動畫、音效、背景音樂（MVP 先不要）。

---

*這個檔案是給 Claude Code（小克）看的專案說明。設計有任何問題，先問開發者（露葵），不要自己猜。*
