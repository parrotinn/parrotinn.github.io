---
name: 鸚鵡客棧 Parrot Inn
description: 家庭式鸚鵡住宿官網，互動式 3D 空間導覽與住宿資訊
colors:
  canvas: "#F5EFE6"
  surface: "#FFFDF8"
  surface-muted: "#EDE5D4"
  ink: "#28221B"
  ink-muted: "#665C4E"
  brown: "#3D2B1F"
  accent: "#A9531A"
  accent-deep: "#8A4213"
  accent-soft: "#F2A65A"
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
- surface `#FFFDF8`、surface-muted `#EDE5D4`：卡片與次要底色。
- ink `#28221B`、ink-muted `#665C4E`：文字。
- brown `#3D2B1F`：深咖啡，用於次要按鈕與標題。
- accent `#A9531A`：燒橘色，只用於主要行動（私訊預約）、價格與重點；hover 用 accent-deep `#8A4213`。
- accent-soft `#F2A65A`：淡橘，只用於光暈與互動提示，不用在文字。
- 以上是目前上線的 B 配色（`src/index.css` 的 `:root[data-skin='b']`）。網址加 `?skin=a` 會切回舊的 A 配色（canvas `#F6F1E6`、accent 赤陶紅 `#B84A2A`、accent-deep `#9E3D21`）。

## Typography

- 說明文字至少 13px（Tailwind `text-xs` 已調成 13px）。
- 內文 15–16px（`text-sm` 已調成 15px，段落在 `sm` 以上為 16px）。
- 選單項目 14px 以上。
- 不使用 10–12px 的字。

## Do's and Don'ts

- 對飼主提到他們的鳥，一律稱「鳥寶」；店家自稱「我們」。
- 標題不加驚嘆號。
- 全站的主要行動是「私訊預約」，連到 FB Messenger（`brand.messengerUrl`）。
- 電話一律做成 `tel:` 連結。
