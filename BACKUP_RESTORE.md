# 優化前備份與還原步驟（2026-12-21）

優化前的完整工作目錄（含尚未 commit 的修改與新檔案）已存成 git 分支：
`backup/pre-optimize-20261221`（commit b651a74）

## 查看優化改了哪些地方
    git diff backup/pre-optimize-20261221 -- src index.html

## 全部還原成優化前
    git checkout backup/pre-optimize-20261221 -- .
    rm -rf public/assets/optimized public/models blender

## 只還原單一檔案（例如選單）
    git checkout backup/pre-optimize-20261221 -- src/components/NavMenu.tsx

## 確認還原後可正常執行
    npm run lint && npm run dev

原始大圖仍保留在 public/assets/aistudio/，沒有刪除。

## 第二輪（場景植栽與照片整理）
- 刪除的 35 個未使用檔案，都能在 `官網素材/` 找到（其中 9 個另外複製到 `官網素材/網站移出的照片/`）。
- 樹木、灌木、蘆葦模型：`blender/build_scenery.py` → `public/models/scenery-v001.glb`
  重新產生：`blender --background --factory-startup --python blender/build_scenery.py -- --out public/models/scenery-v001.glb`
- 只還原場景（舊的圓球樹、無河流）：`git checkout backup/pre-optimize-20261221 -- src/scene/heroEnvironment.ts`
- 還原首頁模型位置（移軸 0.15 → 0.55）：`git checkout backup/pre-optimize-20261221 -- src/components/SceneViewport.tsx`

## 第三輪（山丘、城市轉向、牆角圓角）
- 山丘、河流位置、城市順時針轉 10°：都在 `src/scene/heroEnvironment.ts`（`HILL_HEIGHT`、`RIVER_COURSE`、`CITY_ROTATE_DEG`）
- 牆角圓角、頂蓋齊平、門口地板圓角：`src/scene/parrotInnScene.ts`
  只還原模型：`git checkout backup/pre-optimize-20261221 -- src/scene/parrotInnScene.ts`
