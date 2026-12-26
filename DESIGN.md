---
name: 鸚鵡客棧 Parrot Inn
description: 家庭式鸚鵡住宿官網，互動式 3D 空間導覽與住宿資訊
colors:
  canvas: "#F5EFE6"
  surface: "#FFFFFF"
  surface-soft: "#FAF6EE"
  notice: "#FBF2EC"
  tag: "#F7EFE3"
  ink: "#28221B"
  ink-body: "#4F463B"
  ink-muted: "#6B5F50"
  accent: "#A9531A"
  accent-deep: "#8A4213"
  accent-soft: "#F3E9DA"
  brown: "#3D2B1F"
  olive: "#56684F"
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
- notice `#FBF2EC`：淡粉，提醒、警告、錯誤與計算機結算區。文字用一般內文色，不用紅字。
- tag `#F7EFE3`：標籤底。
- ink `#28221B`：標題與重要文字；ink-body `#4F463B`：內文；ink-muted `#6B5F50`：說明小字。
- accent `#A9531A`：燒橘色，只用於主要行動（私訊預約）、價格、連結與重點；hover 用 accent-deep `#8A4213`。
- accent-soft `#F3E9DA`：圖示底、未選取的小按鈕。上面不放 accent 小字（只有 4.4:1，不到 AA）。
- brown `#3D2B1F`：次要導覽按鈕、小標題。
- olive `#56684F`：植物綠，點綴用。
- line／line-strong：ink 的 12%／20%，前者是卡片外框與分隔線，後者是輸入框與外框按鈕。
- star、refund-1～4：評價星星、退訂手續費，有特定意義，不當品牌色使用。
- 色彩變數寫在 `src/index.css` 的 `@theme`。文字、住宿優惠計算、提醒與警告、未選取的小按鈕已統一；其他元件凡是跟變數同值的都改用變數，少數米色底、標籤底與選單的原色仍是固定色號，尚未統一。
- 預設就是目前上線的 B 配色。網址加 `?skin=a` 會切回舊的 A 配色，差異寫在 `:root[data-skin='a']`（canvas `#F6F1E6`、accent 赤陶紅 `#B84A2A`、accent-deep `#9E3D21`）。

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
