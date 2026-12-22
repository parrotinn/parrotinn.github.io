/**
 * 視覺皮膚切換（PRD B 視覺移植草稿）
 * - 'a'：PRD A 原始視覺（網址加 ?skin=a）
 * - 'b'：PRD B 清晨曙光擬真風格（預設）
 * 只影響顏色、材質、光影、後製；模型形狀、位置、互動完全相同。
 */
export type VisualSkin = 'a' | 'b';

function readSkin(): VisualSkin {
  try {
    return new URLSearchParams(window.location.search).get('skin') === 'a' ? 'a' : 'b';
  } catch {
    return 'b';
  }
}

export const VISUAL_SKIN: VisualSkin = readSkin();

if (typeof document !== 'undefined') {
  document.documentElement.dataset.skin = VISUAL_SKIN;
}
