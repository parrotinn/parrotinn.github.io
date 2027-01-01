---
name: 鸚鵡客棧 Parrot Inn
description: 家庭式鸚鵡住宿官網，互動式 3D 空間導覽與住宿資訊
colors:
  canvas: "#F5EFE6"
  surface: "#FFFFFF"
  surface-soft: "#FAF6EE"
  notice: "#FBF2EC"
  ink: "#3D2B1F"
  ink-body: "#4F463B"
  ink-muted: "#6B5F50"
  accent: "#A9531A"
  accent-deep: "#8A4213"
  accent-soft: "#F3E9DA"
  brown: "#3D2B1F"
  brown-warm: "#4E3829"
typography:
  caption:
    fontFamily: "Noto Sans TC, DM Sans, system-ui, sans-serif"
    fontSize: "0.8125rem"
  body:
    fontFamily: "Noto Sans TC, DM Sans, system-ui, sans-serif"
    fontSize: "0.9375rem"
    lineHeight: 1.75
components:
  button-booking:
    backgroundColor: "{colors.accent}"
    textColor: "#FFFFFF"
  button-booking-hover:
    backgroundColor: "{colors.accent-deep}"
---

## Overview

家庭式、溫暖、可信賴的鸚鵡住宿品牌。網站以 3D 空間導覽為首頁，內頁提供住宿資訊與試算。

## Colors

- **canvas `#F5EFE6`（米色背景）：品牌配色，優先保留。** 這是鸚鵡客棧既有的品牌底色，與實體店面的木質、米白裝潢一致，是刻意選擇，不是預設值。自動偵測（例如 warm cream ground／AI 預設米色）命中時，視為已核准的品牌色，不要建議更換或改色。
- surface `#FFFFFF`：白卡片、輸入框；surface-soft `#FAF6EE`：米色卡片、白卡片裡的內嵌區塊、計算機已勾選的選項（未勾選是白底）。外框一律用 `line`。
- notice `#FBF2EC`：淡粉，提醒、警告、錯誤、計算機結算區與付費標籤，不用在一般按鈕。文字用一般內文色，不用紅字。
- ink `#3D2B1F`：深棕，標題與重要文字的主要色。使用者指定要溫暖的深棕，不要改回墨色 `#28221B`；ink-body `#4F463B`：內文；ink-muted `#6B5F50`：說明小字。
- accent `#A9531A`：燒橘色，只用於主要行動（私訊預約）、價格、連結與重點；hover 用 accent-deep `#8A4213`。
- accent-soft `#F3E9DA`：圖示底、標籤底（配 brown 字；評價標籤用金棕 tag-ink `#8A5A22`）、未選取的小按鈕、次要連結按鈕（配 accent-deep 字）、按鈕滑過與選單展開中的分類。上面不放 accent 小字（只有 4.4:1，不到 AA）。
- brown `#3D2B1F`：選單標題列、標籤與外框按鈕的字、暖棕按鈕滑過。跟 ink 同一個顏色；標題與小標題的程式寫 `text-ink`，brown 留給這些元件。
- brown-warm `#4E3829`：暖棕，所有「目前選到」的項目（選單、分頁、分類）與深色按鈕。使用者指定，不要換成 brown。
- line／line-strong：ink 的 12%／20%，前者是卡片外框與分隔線，後者是輸入框與外框按鈕。
- star、refund-1～4：評價星星、退訂手續費，有特定意義，不當品牌色使用。
- 色彩變數寫在 `src/index.css` 的 `@theme`。文字、住宿優惠計算、提醒與警告、未選取的小按鈕已統一；其他元件凡是跟變數同值的都改用變數，米色類已全部改用變數；選單也已改用同一套變數。只有退訂手續費的 10 色與 3D 導覽的深色背景 `#2A2622` 仍是固定色號。
- 預設就是目前上線的 B 配色。網址加 `?skin=a` 會切回舊的 A 配色，差異寫在 `:root[data-skin='a']`（canvas `#F6F1E6`、accent 赤陶紅 `#B84A2A`、accent-deep `#9E3D21`）。

### 卡片底色怎麼選

先問「這張卡片要做什麼」，外框線一律用 `line`（提醒與推薦除外）。

1. 閱讀內容：surface 白底。主要內容、可操作的卡片。
2. 分組與補充：surface-soft。包住一組白卡片的外框、次要說明、空白提示、優惠彈窗（要比白色溫暖）。
3. 推薦與重點：accent-soft 底＋木色外框＋accent 標籤，一個畫面最多一處。
4. 提醒：notice 底＋`accent/30` 外框。
5. 本身有意義的顏色：一天作息時段、退訂手續費，只在該元件使用。

大面積不用深色底（專車表格的標題列用 brown-warm 配白字，是使用者選的例外）；
未選取的按鈕：會換頁的用白底加框，只切換同頁內容的用 accent-soft；
accent 只點綴；同色卡片不要直接疊在一起（淺米外框裡放白卡片）。

## Typography

- 說明文字至少 13px（Tailwind `text-xs` 已調成 13px）。
- 內文 15–16px（`text-sm` 已調成 15px，段落在 `sm` 以上為 16px）。
- 選單項目 14px 以上。
- 不使用 10–12px 的字。

## 選單與按鈕尺寸（全站標準）

樣式在 `src/effects.css`。新增選單先從這裡選一種，不要另外寫高度、字級和圓角。手機上手指可以按到的範圍一律約 44px，外觀不用跟著變大。

| 用途 | class | 高度 | 字級 | 圓角 | 未選取 | 選到時 |
|---|---|---|---|---|---|---|
| 按了會換頁 | `ui-page` | 36 | 14 | 12 | 白底加框 | 暖棕底，直接換 |
| 同一頁切換，選一個 | `ui-pick`＋`SlideMark` | 34 | 14 | 8 | accent-soft | 暖棕底滑過去 |
| 同一頁切換，可複選 | `ui-pick`＋`DrawCheck` | 34 | 14 | 8 | accent-soft | 暖棕底，畫出勾勾 |
| 同一區的大分類 | `ui-line`＋`SlideMark line` | 44 | 14 | 無 | 只有字 | 底線拉長再縮 |
| 執行動作（複製、私訊、連結） | `btn-p`、`btn-s` | 44 以上 | 15 | 12 | 見「互動效果」 | 按下縮到 97% |
| 小圖示、3D 畫面上的按鈕 | `ui-hit` | 維持原樣 | 維持原樣 | 維持原樣 | 維持原樣 | 只加大可按範圍 |

- 手機放不下時換行；試算的天數和優惠維持左右滑動。選到的按鈕不放大（不用 `scale-105`）。
- 首頁和上方選單列在 `home/index.html`、`src/site/site.css`，原本就是 44–52px，不套這組。

## 互動效果

樣式與動畫時間在 `src/effects.css`，不使用動畫套件。訪客開了「減少動態效果」時一律不播，內容直接顯示。

- 時間：按下 120ms、滑過 180ms、展開與滑入 280ms、捲動進場 500ms；曲線一律用 `--ease-soft`。
- 捲動進場（`utils/useReveal.ts`）：只有第一屏以下的卡片淡入，每張只播一次；換頁時整頁淡入。
- 滑過：只有可以點的卡片（`fx-link`）會浮起，照片（`fx-zoom`）微放大；觸控裝置不套用。
- 按鈕：主要行動用 `btn-p`，次要用 `btn-s`，高度至少 44px，按下縮到 97%。
- 常見問題：答案一直在頁面裡，收合時加 `inert`，鍵盤不會跑進去。
- 住宿流程（`FlowTimeline`）：左邊鳥寶照片、右邊直向六步；手機照片在上。照片是 `boarding_flow.webp`。捲到哪一步才亮哪一步，每步間隔 550ms，六步約 3.5 秒。
- 住宿服務頁小動畫（`MotionParts`，2027-01-01 使用者逐題選定，速度選「俐落」220ms）：時段按鈕底色滑過去、時段圖示換到時動一次（1.1 秒）、試算平滑展開、鳥的大小底線拉長再縮、優惠勾勾畫出來、折數和省多少彈一下。日程表底色不隨時間變、照片放大維持淡入，不要改。
- 住宿服務頁三張環境照片：手機左右滑動（`fx-swipe-photos`），電腦並排；最下面的價格圖手機也保留整張（使用者選定）。
- 其他頁面只延伸兩種（2027-01-01 使用者選定）：住宿優惠計算已選的優惠標籤改變時彈一下（`fx-pop`）；首頁時段和陽台按鈕底色滑過去（`home/index.html` 的 `slide()`）。計算機的金額跑動和勾勾動畫、收合卡片平滑展開、換分類淡入、放風和環境照片左右滑都看過，不要做。
- 首頁評論牆後面的小評論蓋一層 `rgba(55,38,25,.38)`（2027-01-02 使用者從 6 種深淺選定），讓前面的白色卡片跳出來。
- 右下角「私訊預約」按鈕每 8 秒晃一次（2027-01-02 使用者要求），全站相同；樣式在 `src/site/site.css` 和 `home/index.html`，兩邊要一起改。
- 住宿價格的金額不做動畫（2027-01-02 使用者決定，防止客人看錯）：首頁價格表和住宿服務頁價格卡都直接顯示正確金額。
- 首頁「鳥寶在客棧的一天」時段圖示（2027-01-02 使用者要求）：捲到那個時段時動一次，動作和住宿服務頁日程表相同（`home/index.html` 的 `ico-*`）；兩邊圖示或動作要改時一起改。
- 左右滑動的區塊一律寫 `overflow: auto hidden`：只寫 `overflow-x: auto` 時，照片進場的位移會讓整排可以上下晃。
- 點照片放大（`Lightbox`）：用 `MediaCard` 的照片自動支援；左右鍵、滑動切換，Esc 只關照片。
- 兩種方案的比較表共用 `CompareTable`；免費／收費放風用 `FlightCompare`。
- 自助／人工接待比較表（`ReceptionCompare`）：一般格子白底、標題列 `#F8F3EB`；人工接待主打欄 accent-soft 底、木色外框、accent 標籤與木色圓底勾選圖示（主打欄雙層、「免費」單層），文字用 ink／ink-body；下方兩個接待服務預設收合；文字整理自同一頁下方說明，改規則時兩邊要一起改。

## Do's and Don'ts

- 對飼主提到他們的鳥，一律稱「鳥寶」；店家自稱「我們」。
- 標題不加驚嘆號。
- 全站的主要行動是「私訊預約」，連到 FB Messenger（`brand.messengerUrl`）。
- 電話一律做成 `tel:` 連結。
