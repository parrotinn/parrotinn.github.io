import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 建築主視覺環境（不含主建築本身）：黃金時刻的分層 3D 場景。
 *
 * 由遠到近：
 *   天空（無限遠，畫面背景） → 桃園遠山（900 m 環形層） → 城市剪影（520 m） → 草丘＋米白屋頂（220 m）
 *   → 近草丘（140 m） → 3D 草地地面 → 山腳以外的 3D 混植樹林（圓形闊葉樹＋椰子樹為主，穿插五種造景樹）
 *   → 60 m 內只有河流、蘆葦、灌木與草叢。
 * 模型直接放在 3D 草地上；平移、旋轉、縮放時，地面與每一層都依真實距離一起移動（近快遠慢的視差）。
 *
 * 太陽實際位置在平面圖的「東北東」（方位 67.5°），本身不入鏡，只留暖色光暈：
 * 預設鏡頭朝北偏東約 11°，太陽正好在畫面右側外 → 右亮、左暗；左側有一根特別高的尖塔；
 * 預設視角的中央偏右保持乾淨，留給主建築。
 * 世界座標：x 朝東、z 朝南（北方 = -z）。
 */

export const SUN_BEARING_DEG = 67.5; // 東北東

/** 背景繪製時使用的太陽方位（預設＝PRD A 東北東；PRD B 視覺皮膚可在建立背景前改掉） */
let activeSunBearing = SUN_BEARING_DEG;
export function setHeroSunBearing(deg: number) {
  activeSunBearing = deg;
}

/** 城市天際線的霧化程度（1＝PRD A 原樣；0.5＝霧化減半） */
let cityHaze = 1;
export function setHeroCityHaze(amount: number) {
  cityHaze = amount;
}

/** 城市天際線順時針轉動角度（度） */
const CITY_ROTATE_DEG = 10;

/** 地面霧（遠處草地與草丘自然褪成大氣色） */
export const HAZE_COLOR = 0xc4c6b2;
export const HAZE_NEAR = 20;
export const HAZE_FAR = 420;

/** 由方位角（度，0＝北、順時針）與仰角（度）求單位向量 */
export function bearingToVector(bearingDeg: number, elevationDeg: number, out = new THREE.Vector3()) {
  const b = THREE.MathUtils.degToRad(bearingDeg);
  const e = THREE.MathUtils.degToRad(elevationDeg);
  return out.set(Math.sin(b) * Math.cos(e), Math.sin(e), -Math.cos(b) * Math.cos(e));
}

// ---------- 小工具 ----------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function angDiff(a: number, b: number) {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** 0..1：越靠近太陽方位越接近 1 */
function sunWeight(bearing: number, spread = 70) {
  const d = Math.abs(angDiff(bearing, activeSunBearing)) / spread;
  return Math.exp(-d * d);
}

/** 可無縫環繞的起伏（整數頻率正弦和） */
function ridge(bearing: number, terms: [number, number, number][]) {
  const r = THREE.MathUtils.degToRad(bearing);
  let v = 0;
  for (const [freq, amp, phase] of terms) v += Math.sin(r * freq + phase) * amp;
  return v;
}

function mix(a: number[], b: number[], t: number) {
  return a.map((v, i) => v + (b[i] - v) * t);
}
function rgba(c: number[], a = 1) {
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
}

function newCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { canvas: c, ctx: c.getContext('2d') as CanvasRenderingContext2D };
}

/** 偏冷、低飽和的整體調色（只作用在已畫的像素上） */
function grade(ctx: CanvasRenderingContext2D, W: number, H: number, amount = 0.22) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = `rgba(150,160,172,${amount * 0.45})`;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// ---------- 天空（無限遠的畫面背景，只有天空） ----------

const SKY_TOP_DEG = 60;
const SKY_SPAN_DEG = 70; // +60° .. -10°

/** 天空配色（PRD B 視覺皮膚可替換；預設＝PRD A 原色） */
export interface SkyPalette {
  stops: [number, string][];
  ground: string;
  sunGlow: [string, string, string];
}
const PRD_A_SKY: SkyPalette = {
  stops: [
    [0, '#4a6585'],
    [0.45, '#6f829b'],
    [0.68, '#a3a3ae'],
    [0.82, '#c7b8b4'],
    [0.93, '#e4d2b4'],
    [1, '#eecfa0'],
  ],
  ground: '#e3d3b6',
  sunGlow: ['rgba(255,226,190,0)', 'rgba(255,214,165,', 'rgba(255,205,150,'],
};

function paintSky(W: number, H: number, palette: SkyPalette = PRD_A_SKY) {
  const { canvas, ctx } = newCanvas(W, H);
  const horizon = H * (SKY_TOP_DEG / SKY_SPAN_DEG);
  const pxPerDeg = W / 360;
  const degPx = H / SKY_SPAN_DEG;

  // 頂部鋼藍 → 藍灰 → 粉灰 → 奶油黃 → 地平線蜜桃金
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  for (const [at, col] of palette.stops) sky.addColorStop(at, col);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, horizon);
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, horizon, W, H - horizon);

  // 太陽光暈（太陽在畫面外，只留暖光）
  for (let x = 0; x < W; x += 2) {
    const b = x / pxPerDeg;
    const w = sunWeight(b, 55);
    const wide = sunWeight(b, 120);
    if (wide < 0.01) continue;
    const g = ctx.createLinearGradient(0, horizon - 40 * degPx, 0, horizon);
    g.addColorStop(0, palette.sunGlow[0]);
    g.addColorStop(0.6, `${palette.sunGlow[1]}${0.24 * w + 0.05 * wide})`);
    g.addColorStop(1, `${palette.sunGlow[2]}${0.5 * w + 0.12 * wide})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 2, horizon + 2);
  }
  // 背光側（西南西）壓暗
  for (let x = 0; x < W; x += 2) {
    const away = sunWeight(x / pxPerDeg + 180, 90);
    if (away < 0.02) continue;
    ctx.fillStyle = `rgba(38,52,74,${0.2 * away})`;
    ctx.fillRect(x, 0, 2, H);
  }
  // 幾乎無雲：兩三道極淡的高空薄雲
  for (const [b, elev, len] of [
    [-40, 22, 26],
    [95, 30, 34],
    [190, 18, 22],
  ] as const) {
    const cx = (((b % 360) + 360) % 360) * pxPerDeg;
    const cy = horizon - elev * degPx;
    for (const dx of [-W, 0, W]) {
      ctx.save();
      ctx.translate(cx + dx, cy);
      ctx.scale(1, 0.06);
      const r = len * pxPerDeg * 0.5;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, 'rgba(236,226,220,0.16)');
      g.addColorStop(1, 'rgba(236,226,220,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }
  }
  return canvas;
}

// ---------- 環形分層（面向內側的圓柱，貼圖橫向 = 方位 0..360） ----------

interface LayerSpec {
  radius: number;
  yBot: number;
  yTop: number;
  W: number;
  H: number;
  fog: boolean;
  order: number;
  paint: (ctx: CanvasRenderingContext2D, W: number, H: number, yOf: (m: number) => number) => void;
}

function makeLayer(spec: LayerSpec) {
  const { canvas, ctx } = newCanvas(spec.W, spec.H);
  const span = spec.yTop - spec.yBot;
  const yOf = (m: number) => ((spec.yTop - m) / span) * spec.H; // 公尺高度 → 貼圖 y
  spec.paint(ctx, spec.W, spec.H, yOf);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  // CylinderGeometry 的 u=0 在南方、逆著方位增加；翻轉後 u = 方位/360
  tex.repeat.x = -1;
  tex.offset.x = 0.5;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    side: THREE.BackSide,
    fog: spec.fog,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(spec.radius, spec.radius, span, 180, 1, true), mat);
  mesh.position.y = (spec.yBot + spec.yTop) / 2;
  mesh.renderOrder = spec.order;
  mesh.frustumCulled = false;
  return { mesh, tex, mat };
}

/** 逐欄填色的起伏剪影 */
function fillRidge(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  topY: (bearing: number) => number,
  color: (bearing: number, y: number, slope: number) => string | CanvasGradient,
) {
  const pxPerDeg = W / 360;
  for (let x = 0; x < W; x += 2) {
    const b = x / pxPerDeg;
    const y = topY(b);
    const slope = (topY(b + 0.4) - topY(b - 0.4)) / (0.8 * pxPerDeg);
    ctx.fillStyle = color(b, y, slope);
    ctx.fillRect(x, y, 2, H - y);
  }
}

/** 草丘受光：朝太陽的坡面黃綠、背光坡面橄欖綠 */
function hillShade(b: number, slope: number, lit: number[], shade: number[]) {
  const toSun = angDiff(activeSunBearing, b) > 0 ? 1 : -1;
  const facing = THREE.MathUtils.clamp(0.55 - slope * toSun * 5, 0, 1);
  return mix(shade, lit, facing * (0.55 + 0.45 * sunWeight(b, 80)));
}

function buildLayers(isMobile: boolean) {
  const big = isMobile ? 4096 : 8192;
  const rand = mulberry32(20261220);

  // 桃園遠山
  const mountains = makeLayer({
    radius: 900,
    yBot: -40,
    yTop: 110,
    W: 4096,
    H: 256,
    fog: false,
    order: -40,
    paint: (ctx, W, H, yOf) => {
      const range = (
        base: number,
        amp: number,
        terms: [number, number, number][],
        far: number[],
        lit: number[],
        a: number,
      ) =>
        fillRidge(
          ctx,
          W,
          H,
          (b) => yOf(base + (ridge(b, terms) * 0.5 + 0.5) * amp),
          (b) => rgba(mix(far, lit, sunWeight(b, 60)), a),
        );
      range(14, 58, [[3, 0.55, 0.4], [7, 0.25, 1.9], [13, 0.12, 0.7], [29, 0.05, 2.2]], [150, 160, 175], [214, 198, 180], 0.8);
      range(4, 32, [[5, 0.5, 2.6], [11, 0.3, 0.3], [23, 0.12, 1.4], [47, 0.04, 0.9]], [134, 146, 162], [202, 188, 174], 0.85);
      // 山腳融入地平線的奶油色霧
      ctx.globalCompositeOperation = 'source-atop';
      const g = ctx.createLinearGradient(0, yOf(30), 0, yOf(-5));
      g.addColorStop(0, 'rgba(230,218,198,0)');
      g.addColorStop(1, 'rgba(230,218,198,0.85)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    },
  });

  // 城市天際線剪影（去飽和藍灰、細長、柔邊、細節極少）＋左側高尖塔
  const city = makeLayer({
    radius: 520,
    yBot: -20,
    yTop: 190,
    W: big,
    H: isMobile ? 320 : 640,
    fog: false,
    order: -39,
    paint: (ctx, W, H, yOf) => {
      const pxPerDeg = W / 360;
      const mPerDeg = (520 * Math.PI) / 180;
      const xOf = (b: number) => (((b % 360) + 360) % 360) * pxPerDeg;
      const tower = (b: number, wM: number, hM: number, col: number[], a: number) => {
        const x = xOf(b);
        const w = Math.max(2, (wM / mPerDeg) * pxPerDeg);
        const top = yOf(hM);
        for (const dx of [-W, 0, W]) {
          const cx = x + dx;
          if (cx + w < 0 || cx - w > W) continue;
          ctx.fillStyle = rgba(col, a * 0.35);
          ctx.fillRect(cx - w / 2 - 1.5, top - 1.5, w + 3, H - top);
          const g = ctx.createLinearGradient(0, top, 0, yOf(0));
          g.addColorStop(0, rgba(col, a * 0.75));
          g.addColorStop(1, rgba(col, a));
          ctx.fillStyle = g;
          ctx.fillRect(cx - w / 2, top, w, H - top);
        }
      };
      const towers: { b: number; w: number; h: number }[] = [];
      for (const [c, half, n, maxH] of [
        [-22, 16, 34, 62],
        [2, 10, 22, 50],
        [27, 13, 12, 18],
        [52, 10, 14, 34],
        [140, 18, 20, 38],
        [215, 22, 24, 46],
        [290, 16, 16, 34],
      ] as const) {
        for (let i = 0; i < n; i++) {
          const u = rand() * 2 - 1;
          towers.push({ b: c + u * half, w: 2.5 + rand() * 4, h: (14 + rand() * maxH * 1.3) * (1 - Math.abs(u) * 0.5) });
        }
      }
      towers.sort((a, b) => b.h - a.h);
      // 霧化減少時：剪影更不透明、顏色往較深的本色靠
      const clear = 1 - cityHaze;
      const op = (a: number) => 1 - (1 - a) * cityHaze;
      const deepen = (c: number[]) => mix(c, [c[0] * 0.78, c[1] * 0.8, c[2] * 0.84], clear);
      for (const t of towers)
        tower(t.b, t.w, t.h, deepen(mix([138, 150, 166], [198, 188, 180], sunWeight(t.b, 50))), op(0.8));
      // 特別高的尖塔（預設視角左側）
      const sp = deepen([126, 139, 157]);
      tower(-14, 6, 78, sp, op(0.85));
      tower(-14, 4, 90, sp, op(0.85));
      tower(-14, 2.4, 100, sp, op(0.82));
      const x = xOf(-14);
      ctx.fillStyle = rgba(sp, op(0.78));
      ctx.beginPath();
      ctx.moveTo(x - 2, yOf(100));
      ctx.lineTo(x, yOf(128));
      ctx.lineTo(x + 2, yOf(100));
      ctx.fill();
      // 底部大氣霧化
      ctx.globalCompositeOperation = 'source-atop';
      const g = ctx.createLinearGradient(0, yOf(60), 0, yOf(0));
      g.addColorStop(0, 'rgba(228,216,198,0)');
      g.addColorStop(1, `rgba(228,216,198,${0.8 * cityHaze})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      grade(ctx, W, H);
    },
  });

  // 遠草丘＋只露屋頂的低矮米白色建築
  const hillsFar = makeLayer({
    radius: 220,
    yBot: -10,
    yTop: 24,
    W: big,
    H: isMobile ? 160 : 320,
    fog: true,
    order: -38,
    paint: (ctx, W, H, yOf) => {
      const pxPerDeg = W / 360;
      const mPerDeg = (220 * Math.PI) / 180;
      const crest = (b: number) => 4 + ridge(b, [[4, 2, 1.1], [9, 1.3, 2.7], [17, 0.6, 0.2]]);
      // 屋頂（先畫，草丘蓋住下半）
      for (let i = 0; i < 80; i++) {
        let b = rand() * 360;
        if (Math.abs(angDiff(b, 27)) < 12) b += 24; // 中央偏右保持乾淨
        b %= 360;
        const x = b * pxPerDeg;
        const w = ((8 + rand() * 16) / mPerDeg) * pxPerDeg;
        const top = yOf(crest(b) + 1.5 + rand() * 2.5);
        const lit = sunWeight(b, 70);
        for (const dx of [-W, 0, W]) {
          ctx.fillStyle = rgba(mix([200, 198, 190], [238, 228, 210], lit));
          ctx.fillRect(x + dx - w / 2, top, w, H - top);
          ctx.fillStyle = 'rgba(140,140,136,0.4)';
          ctx.fillRect(x + dx - w / 2, top + (yOf(0) - top) * 0.22, w, 2);
        }
      }
      fillRidge(ctx, W, H, (b) => yOf(crest(b)), (b, y, slope) => {
        const top = hillShade(b, slope, [176, 186, 116], [112, 124, 78]);
        const g = ctx.createLinearGradient(0, y, 0, yOf(0));
        g.addColorStop(0, rgba(top));
        g.addColorStop(1, rgba([112, 126, 78]));
        return g;
      });
      grade(ctx, W, H, 0.3);
    },
  });

  // 近草丘（與 3D 草地相接）
  const hillsNear = makeLayer({
    radius: 175,
    yBot: -8,
    yTop: 16,
    W: big,
    H: isMobile ? 128 : 256,
    fog: true,
    order: -37,
    paint: (ctx, W, H, yOf) => {
      const crest = (b: number) => 3.2 + ridge(b, [[3, 2.6, 0.5], [7, 1.6, 2.0], [13, 0.6, 1.2]]);
      fillRidge(ctx, W, H, (b) => yOf(crest(b)), (b, y, slope) => {
        const top = hillShade(b, slope, [164, 178, 104], [98, 112, 66]);
        const g = ctx.createLinearGradient(0, y, 0, yOf(0));
        g.addColorStop(0, rgba(top));
        g.addColorStop(1, rgba([108, 122, 72]));
        return g;
      });
      grade(ctx, W, H, 0.3);
    },
  });

  // 森林剪影（接在 3D 森林外圈，霧化後過渡到草丘）
  const forest = makeLayer({
    radius: 145,
    yBot: -6,
    yTop: 16,
    W: big,
    H: isMobile ? 128 : 256,
    fog: true,
    order: -36,
    paint: (ctx, W, H, yOf) => {
      const pxPerDeg = W / 360;
      const mPerDeg = (145 * Math.PI) / 180;
      const pxPerM = pxPerDeg / mPerDeg;
      const base = yOf(0);
      // 樹冠：大量重疊的圓
      const crowns: { x: number; y: number; r: number; lit: number }[] = [];
      for (let x = 0; x < W; x += pxPerM * 2.2) {
        const b = x / pxPerDeg;
        const h = 6 + ridge(b, [[5, 1.6, 0.3], [13, 1.0, 1.7], [31, 0.5, 2.2]]) + rand() * 3;
        const r = (2.2 + rand() * 1.6) * pxPerM;
        crowns.push({ x: x + (rand() - 0.5) * pxPerM, y: yOf(h) + r, r, lit: sunWeight(b, 70) });
      }
      for (const cr of crowns) {
        // 與 3D 造景樹同一色系：灰綠為主，偶爾穿插淺卡其（青楓）與暖卡其（落羽松）
        const pick = rand();
        const lo = pick < 0.07 ? [82, 80, 66] : pick < 0.17 ? [80, 78, 60] : [64, 72, 58];
        const hi = pick < 0.07 ? [124, 120, 100] : pick < 0.17 ? [120, 116, 90] : [104, 112, 88];
        const col = mix(lo, hi, cr.lit * 0.8);
        for (const dx of [-W, 0, W]) {
          ctx.fillStyle = rgba(col);
          ctx.beginPath();
          ctx.arc(cr.x + dx, cr.y, cr.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(cr.x + dx - cr.r, cr.y, cr.r * 2, H - cr.y);
        }
      }
      // 林下較暗
      ctx.globalCompositeOperation = 'source-atop';
      const g = ctx.createLinearGradient(0, yOf(8), 0, base);
      g.addColorStop(0, 'rgba(30,38,30,0)');
      g.addColorStop(1, 'rgba(30,38,30,0.45)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      grade(ctx, W, H, 0.25);
    },
  });

  // 城市天際線整體順時針轉動，讓主要的高樓群佔預設畫面約 2/3 寬（three.js 繞 y 軸正向為逆時針）
  city.mesh.rotation.y -= THREE.MathUtils.degToRad(CITY_ROTATE_DEG);

  return [mountains, city, hillsFar, hillsNear, forest];
}

// ---------- 3D 地面、環形車道、車燈、樹 ----------

/** 平面圖建築群的中心（含陽台與門口道路） */
const SITE_CENTER = new THREE.Vector2(1.0, 0);

/**
 * 店面所在的山丘：模型與鏡頭維持原座標，改把周圍地面、河流、植栽與遠景分層一起下移 HILL_HEIGHT，
 * 視覺上等同把店面抬上 15 m 高的山頂（鏡頭角度不變，遠方大樓在畫面中往下移、低樓層不再被林線遮住）。
 */
export const HILL_HEIGHT = 15;
/** 模型中心半徑 15 m 內不放任何植物（草、灌木、蘆葦、樹） */
const MODEL_CLEAR_RADIUS = 15;
const HILL_PLATEAU = 10; // 山頂平台半徑（涵蓋建築、陽台、門口道路與車道）
const HILL_RADIUS = 48; // 山腳半徑（不規則起伏 ±12%）

/** 地形高度：山頂平台為 0，往外以平滑坡度降到 -HILL_HEIGHT */
export function terrainY(x: number, z: number) {
  const dx = x - SITE_CENTER.x;
  const dz = z - SITE_CENTER.y;
  const d = Math.hypot(dx, dz);
  if (d <= HILL_PLATEAU) return 0;
  const a = Math.atan2(dz, dx);
  const foot = HILL_RADIUS * (1 + 0.08 * Math.sin(3 * a + 0.7) + 0.04 * Math.sin(5 * a + 2.1));
  const t = THREE.MathUtils.clamp((d - HILL_PLATEAU) / (foot - HILL_PLATEAU), 0, 1);
  return -HILL_HEIGHT * t * t * (3 - 2 * t);
}

/** 極座標地形網格：中心細、外圍粗，頂點高度取自 terrainY；uv 以公尺 / 8 平鋪 */
function terrainGeometry(radius: number, segments: number) {
  const radii: number[] = [0];
  for (let r = 0; r < radius; ) {
    r += r < 70 ? 1.2 : r < 120 ? 3 : 8;
    radii.push(Math.min(r, radius));
  }
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < radii.length; i++) {
    for (let k = 0; k < segments; k++) {
      const a = (k / segments) * Math.PI * 2;
      const x = SITE_CENTER.x + Math.cos(a) * radii[i];
      const z = SITE_CENTER.y + Math.sin(a) * radii[i];
      pos.push(x, terrainY(x, z), z);
      uv.push(x / 8, z / 8);
    }
  }
  for (let i = 0; i < radii.length - 1; i++) {
    for (let k = 0; k < segments; k++) {
      const a = i * segments + k;
      const b = i * segments + ((k + 1) % segments);
      const c = a + segments;
      const d = b + segments;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const n = geo.getAttribute('normal');
  if (n.getY(n.count - 1) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  return geo;
}

function buildGround(isMobile: boolean) {
  const { canvas, ctx } = newCanvas(512, 512);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 512);
  const rnd = mulberry32(7);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const r = 6 + rnd() * 26;
    const tone = rnd() > 0.5 ? '255,250,215' : '150,165,140';
    // 上下左右相鄰位置各畫一次，重複鋪設時沒有接縫
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        const cx = x + ox;
        const cy = y + oy;
        if (cx + r < 0 || cx - r > 512 || cy + r < 0 || cy - r > 512) continue;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, `rgba(${tone},0.16)`);
        g.addColorStop(1, `rgba(${tone},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = isMobile ? 4 : 8;
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a5434, map: tex, roughness: 1 });
  const mesh = new THREE.Mesh(terrainGeometry(240, isMobile ? 96 : 160), mat);
  mesh.position.y = -0.004;
  mesh.receiveShadow = true;
  return { mesh, tex, mat };
}

// ---------- 植栽與河流 ----------

/** Blender 產生（blender/build_scenery.py）：圓形樹冠闊葉樹、遠景樹、椰子樹、灌木、蘆葦 */
const SCENERY_MODEL_URL = import.meta.env.BASE_URL + 'models/scenery-v001.glb';
type VegKind = 'TreeA' | 'TreeB' | 'TreeFar' | 'Palm' | 'ShrubA' | 'ShrubB' | 'Reeds' | 'Grass';

/**
 * 造景樹（程式產生）：全場景的樹都用這五種＋椰子樹混植。
 * 風格是雙色扁平化：樹幹一色、樹冠一色（只用 ±8% 的明度差交代上下層次），平面著色、不做葉脈與漸層；
 * 細節放在「輪廓」——分枝、樹冠團塊、層片與羽狀層次，而不是表面紋理。
 * 色調統一降飽和、降對比，當作「氛圍底景」而不是視覺焦點。
 */
type StyKind = 'Maple' | 'Terminalia' | 'Cypress' | 'Olive' | 'Pine';
const STY_KINDS: StyKind[] = ['Maple', 'Terminalia', 'Cypress', 'Olive', 'Pine'];

/** 統一色系：每種樹的樹冠色盤（低彩度）與樹幹色盤 */
const STY_PALETTE: Record<StyKind, { crown: number[]; trunk: number[] }> = {
  // 青楓／雞爪槭：灰綠、鼠尾草綠、淺卡其（原本的淡霧紅改成淺卡其）
  Maple: { crown: [0x8f9a7c, 0x9aa588, 0xb3ab8e, 0xa39a82], trunk: [0x6e5f52, 0x75665a] },
  // 小葉欖仁：水平分層，乾淨的淺灰綠
  Terminalia: { crown: [0x93a080, 0x8b997a, 0x9fa98a], trunk: [0x7a6f62, 0x83786a] },
  // 落羽松：卡其綠、暖棕、霧橘
  Cypress: { crown: [0x9c9f78, 0xa38e70, 0xb2937a, 0x949a76], trunk: [0x6f5a4a, 0x76614f] },
  // 橄欖／銀葉樹系：灰綠、粉綠
  Olive: { crown: [0xa0a894, 0xabb4a2, 0x96a290], trunk: [0x857d72, 0x8d8579] },
  // 松樹（簡化）：沉穩的霧綠
  Pine: { crown: [0x76836e, 0x7f8a74, 0x87917a], trunk: [0x6a5a4c, 0x726252] },
};
/** 椰子樹沿用 GLB 模型，套同一色系的灰綠調 */
const PALM_TINTS = [0xa4ab92, 0x9ca48a, 0xaeac92];
/** 圓形樹冠的闊葉樹（GLB）同一色系 */
const ROUND_TREE_TINTS = [0x8f9a7c, 0x9aa588, 0x93a080, 0xa0a894];
/** 場景有環境光（IBL）＋強日光，色票直接用會偏白；壓低明度讓樹與草地、林線的明度差不大 */
const STY_CROWN_GAIN = 0.4;
const STY_TRUNK_GAIN = 0.5;

const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();

/** 依座標決定的偽隨機位移：相同座標的頂點位移相同，扭曲後網格不會裂開 */
function jitter(g: THREE.BufferGeometry, amt: number, seed: number) {
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  const h = (x: number) => {
    const s = Math.sin(x * 127.1 + seed * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = Math.round(v.x * 1000) * 7 + Math.round(v.y * 1000) * 13 + Math.round(v.z * 1000) * 17;
    pos.setXYZ(i, v.x + h(k) * amt, v.y + h(k + 1) * amt, v.z + h(k + 2) * amt);
  }
}

/** 轉成非索引、刪除 uv、填入單一明度的頂點色（合併時屬性一致） */
function finish(g: THREE.BufferGeometry, shade: number) {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  out.deleteAttribute('uv');
  const n = out.getAttribute('position').count;
  out.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(shade), 3));
  return out;
}

/** 一團樹冠：低面數球體，壓扁＋不規則扭曲 */
function clump(
  r: number,
  pos: [number, number, number],
  squash: [number, number, number],
  shade: number,
  detail: number,
  seed: number,
) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  jitter(g, r * 0.16, seed);
  g.scale(...squash);
  g.rotateY(seed * 1.7);
  g.translate(...pos);
  return finish(g, shade);
}

/** 兩點之間的枝幹（錐狀圓柱） */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(_q.setFromUnitVectors(_up, dir.normalize()));
  g.translate(a.x, a.y, a.z);
  return finish(g, 1);
}

/** 沿曲線的彎曲樹幹 */
function bentTrunk(pts: THREE.Vector3[], r: number, sides = 6) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, r, sides, false);
  return finish(g, 1);
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * 建立各樹種幾何（單位：公尺，原點在樹基部）。
 * lod 0：近景細緻版（分枝、多團塊樹冠）；lod 1：遠景簡化版（輪廓相同、面數約 1/6）。
 */
function buildStylizedTree(kind: StyKind, lod: 0 | 1): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const trunk: THREE.BufferGeometry[] = [];
  const crown: THREE.BufferGeometry[] = [];
  const fine = lod === 0;
  const d = fine ? 1 : 0;
  switch (kind) {
    case 'Maple': {
      // 青楓：短主幹在 1.6 m 處分成三支斜向上的主枝，樹冠是一圈圈相疊的圓團（下層寬、上層收）
      trunk.push(limb(V(0, 0, 0), V(0.05, 1.7, 0), 0.2, 0.15));
      const forks = [V(1.2, 3.3, 0.4), V(-1.0, 3.4, 0.6), V(0.1, 3.7, -1.0)];
      forks.forEach((f) => trunk.push(limb(V(0.05, 1.6, 0), f, 0.13, 0.06)));
      if (fine) {
        forks.forEach((f, i) => trunk.push(limb(f, f.clone().add(V(Math.cos(i * 2.1) * 0.7, 0.8, Math.sin(i * 2.1) * 0.7)), 0.06, 0.025, 5)));
        const ring = 7;
        for (let i = 0; i < ring; i++) {
          const a = (i / ring) * Math.PI * 2;
          crown.push(clump(0.95, [Math.cos(a) * 1.55, 3.4 + (i % 2) * 0.2, Math.sin(a) * 1.55], [1.15, 0.72, 1.15], 0.92, d, i + 1));
        }
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.4;
          crown.push(clump(0.85, [Math.cos(a) * 0.85, 4.25, Math.sin(a) * 0.85], [1.1, 0.75, 1.1], 1.0, d, i + 11));
        }
        crown.push(clump(0.75, [0.1, 4.95, 0], [1.1, 0.75, 1.1], 1.06, d, 21));
        crown.push(clump(1.1, [0, 3.7, 0], [1.2, 0.8, 1.2], 0.96, d, 22)); // 填滿中心，避免從縫隙看到天空
      } else {
        crown.push(
          clump(1.9, [0, 3.8, 0], [1.15, 0.72, 1.05], 0.96, 0, 1),
          clump(1.3, [1.2, 3.4, 0.4], [1, 0.7, 1], 0.92, 0, 2),
          clump(1.2, [-1.1, 3.5, -0.5], [1, 0.75, 1], 0.92, 0, 3),
          clump(1.0, [0.2, 4.7, -0.3], [1, 0.7, 1], 1.05, 0, 4),
        );
      }
      break;
    }
    case 'Terminalia': {
      // 小葉欖仁：筆直主幹，每層 5 支水平枝向外輻射，枝端是薄薄的葉片層，層與層之間留出空隙（招牌的水平分層）
      trunk.push(limb(V(0, 0, 0), V(0, 7.4, 0), 0.17, 0.06));
      const tiers: [number, number][] = fine
        ? [[2.4, 2.9], [3.4, 2.6], [4.3, 2.2], [5.2, 1.7], [6.1, 1.25], [6.9, 0.75]]
        : [[2.6, 2.7], [3.9, 2.2], [5.1, 1.6], [6.3, 1.0]];
      tiers.forEach(([y, R], ti) => {
        const spokes = fine ? 5 : 3;
        const rot = ti * 2.4; // 黃金角錯開，每層枝向不同
        const shade = 0.9 + (ti / tiers.length) * 0.16;
        if (fine) {
          for (let k = 0; k < spokes; k++) {
            const a = rot + (k / spokes) * Math.PI * 2;
            const tip = V(Math.cos(a) * R * 0.85, y + 0.12, Math.sin(a) * R * 0.85);
            trunk.push(limb(V(0, y - 0.05, 0), tip, 0.05, 0.02, 5));
            crown.push(clump(R * 0.42, [tip.x, y + 0.14, tip.z], [1, 0.16, 1], shade, 1, ti * 10 + k));
          }
          crown.push(clump(R * 0.5, [0, y + 0.1, 0], [1, 0.14, 1], shade, 1, ti * 10 + 9));
        } else {
          const g = new THREE.CylinderGeometry(R, R * 0.92, 0.26, 7);
          g.rotateY(rot);
          g.translate(0, y, 0);
          crown.push(finish(g, shade));
        }
      });
      break;
    }
    case 'Cypress': {
      // 落羽松：基部板根外擴，樹冠由多層扭曲的圓錐堆疊成窄塔形，邊緣呈羽狀的鋸齒
      trunk.push(limb(V(0, 0, 0), V(0, 0.6, 0), 0.48, 0.22, 7));
      trunk.push(limb(V(0, 0.5, 0), V(0, 2.2, 0), 0.22, 0.16));
      const layers = fine ? 7 : 3;
      for (let i = 0; i < layers; i++) {
        const t = i / (layers - 1);
        const r = 1.95 - t * 1.55;
        const h = fine ? 1.9 : 3.4;
        const g = new THREE.ConeGeometry(r, h, fine ? 9 : 7, fine ? 2 : 1);
        if (fine) jitter(g, 0.13, i + 3);
        g.rotateY(i * 0.7);
        g.translate((i % 2 ? 0.08 : -0.06), 1.5 + t * (fine ? 6.0 : 5.0) + h / 2, (i % 3) * 0.05);
        crown.push(finish(g, 0.9 + t * 0.16));
      }
      break;
    }
    case 'Olive': {
      // 橄欖：扭曲的雙分叉樹幹，寬而低、透氣的樹冠由許多小團塊組成（團塊之間留縫）
      trunk.push(bentTrunk([V(0, 0, 0), V(0.22, 0.7, 0.05), V(-0.05, 1.3, -0.05), V(0.12, 1.9, 0.08)], 0.2));
      const arms = [V(1.5, 2.9, 0.4), V(-1.3, 3.0, -0.3), V(0.3, 3.3, -1.2), V(-0.2, 3.2, 1.2)];
      (fine ? arms : arms.slice(0, 2)).forEach((a) => trunk.push(limb(V(0.12, 1.85, 0.08), a, 0.12, 0.05)));
      if (fine) {
        const spots: [number, number, number, number][] = [
          [1.6, 3.1, 0.4, 0.8], [-1.4, 3.2, -0.3, 0.8], [0.3, 3.5, -1.3, 0.75], [-0.2, 3.4, 1.3, 0.75],
          [0.8, 3.7, -0.4, 0.7], [-0.7, 3.75, 0.5, 0.7], [0.1, 4.05, 0.1, 0.65], [2.2, 2.85, -0.4, 0.55],
          [-2.0, 2.9, 0.6, 0.55], [1.0, 3.3, 1.0, 0.6], [-1.0, 3.35, -1.0, 0.6],
        ];
        spots.forEach(([x, y, z, r], i) => crown.push(clump(r, [x, y, z], [1.35, 0.55, 1.2], 0.92 + (y - 2.8) * 0.12, 1, i + 30)));
      } else {
        crown.push(
          clump(1.6, [0.7, 3.1, 0.1], [1.3, 0.6, 1.1], 0.95, 0, 1),
          clump(1.4, [-0.6, 3.2, -0.2], [1.2, 0.62, 1.1], 0.95, 0, 2),
          clump(1.1, [0.1, 3.7, 0.4], [1.2, 0.6, 1], 1.04, 0, 3),
        );
      }
      break;
    }
    case 'Pine': {
      // 松樹（簡化）：微彎斜的主幹，幾支水平枝托著扁平的雲片狀針葉團，留白多、姿態靜
      trunk.push(bentTrunk([V(0, 0, 0), V(0.15, 2.0, 0.05), V(0.45, 3.9, 0.12), V(0.6, 5.5, 0.2)], 0.17));
      const pads: [number, number, number, number][] = fine
        ? [[-1.6, 3.0, 0.3, 1.25], [1.8, 3.7, -0.4, 1.2], [-0.9, 4.4, -0.7, 1.0], [1.3, 4.9, 0.7, 0.95], [0.6, 5.7, 0.2, 0.9]]
        : [[-1.4, 3.2, 0.2, 1.3], [1.6, 4.0, -0.3, 1.2], [0.6, 5.5, 0.2, 1.0]];
      pads.forEach(([x, y, z, r], i) => {
        const base = V(0.15 + (y / 5.5) * 0.45, y - 0.25, 0.05 + (y / 5.5) * 0.15);
        trunk.push(limb(base, V(x * 0.75, y - 0.05, z * 0.75), 0.07, 0.035, 5));
        const shade = 0.9 + (y - 3) * 0.06;
        if (fine) {
          // 每片雲由 3 團壓扁的球組成，輪廓呈波浪狀
          crown.push(
            clump(r * 0.75, [x, y, z], [1.2, 0.36, 1.05], shade, 1, i * 3 + 40),
            clump(r * 0.55, [x + r * 0.55, y - 0.05, z + r * 0.2], [1.2, 0.36, 1.05], shade, 1, i * 3 + 41),
            clump(r * 0.55, [x - r * 0.45, y + 0.04, z - r * 0.3], [1.2, 0.36, 1.05], shade, 1, i * 3 + 42),
          );
        } else {
          crown.push(clump(r, [x, y, z], [1.3, 0.38, 1.1], shade, 0, i + 40));
        }
      });
      break;
    }
  }
  const merge = (list: THREE.BufferGeometry[]) => {
    const g = mergeGeometries(list)!;
    list.forEach((x) => x.dispose());
    g.computeVertexNormals();
    return g;
  };
  return { trunk: merge(trunk), crown: merge(crown) };
}

/**
 * 河道：以預設鏡頭視角為鐘面（12 點＝鏡頭正前方、6 點＝鏡頭方向），
 * 從 8 點鐘方向的遠處流入，沿山腳繞過模型左側（9–10 點），往 11 點鐘方向的遠處流去。
 * [鐘點, 與模型中心距離 m]
 */
const RIVER_COURSE: [number, number][] = [
  [8.0, 170], [8.0, 100], [8.3, 74], [8.8, 63], [9.4, 60], [10.0, 62],
  [10.6, 72], [11.0, 100], [11.0, 170],
];
const RIVER_BASE_HALF_WIDTH = 2.2;

/** 不規則的寬度變化（不同頻率正弦疊加，左右岸各自不同） */
function wobble(s: number, phase: number) {
  return 0.3 * Math.sin(0.085 * s + phase) + 0.18 * Math.sin(0.23 * s + phase * 2.3) + 0.1 * Math.sin(0.57 * s + phase * 4.1);
}

interface RiverSample {
  p: THREE.Vector2; // 中心線
  n: THREE.Vector2; // 往左岸的法向
  s: number; // 沿河長
  wl: number; // 左岸水面半寬
  wr: number; // 右岸水面半寬
  bl: number; // 左岸泥灘額外寬度
  br: number; // 右岸泥灘額外寬度
}

function createRiverPath(initialCamera: { position: [number, number, number]; target: [number, number, number] }) {
  const f = new THREE.Vector2(
    initialCamera.target[0] - initialCamera.position[0],
    initialCamera.target[2] - initialCamera.position[2],
  ).normalize();
  const right = new THREE.Vector2(-f.y, f.x); // 鏡頭畫面的右方（x 東、z 南）
  const ctrl = RIVER_COURSE.map(([hour, d]) => {
    const th = THREE.MathUtils.degToRad(hour * 30);
    const u = Math.sin(th) * d;
    const v = Math.cos(th) * d;
    return new THREE.Vector3(SITE_CENTER.x + f.x * v + right.x * u, 0, SITE_CENTER.y + f.y * v + right.y * u);
  });
  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  const len = curve.getLength();
  const n = Math.ceil(len / 0.8);
  const samples: RiverSample[] = [];
  const t3 = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p3 = curve.getPointAt(u);
    curve.getTangentAt(u, t3);
    const s = u * len;
    const t = new THREE.Vector2(t3.x, t3.z).normalize();
    samples.push({
      p: new THREE.Vector2(p3.x, p3.z),
      n: new THREE.Vector2(t.y, -t.x),
      s,
      wl: RIVER_BASE_HALF_WIDTH * (1 + wobble(s, 0.4)),
      wr: RIVER_BASE_HALF_WIDTH * (1 + wobble(s, 2.1)),
      bl: 0.5 + 1.4 * (0.5 + 0.5 * Math.sin(0.11 * s + 1.0) * Math.cos(0.037 * s)),
      br: 0.5 + 1.4 * (0.5 + 0.5 * Math.sin(0.13 * s + 3.0) * Math.cos(0.029 * s + 1)),
    });
  }
  /** 點到河道的距離減去該處（含泥灘）的半寬；< 0 代表在河道或泥灘內 */
  const clearance = (x: number, z: number) => {
    let best = Infinity;
    let edge = 0;
    for (let i = 0; i < samples.length; i += 2) {
      const sm = samples[i];
      const d = Math.hypot(x - sm.p.x, z - sm.p.y);
      if (d < best) {
        best = d;
        edge = Math.max(sm.wl + sm.bl, sm.wr + sm.br);
      }
    }
    return best - edge;
  };
  return { samples, clearance };
}

type RiverPath = ReturnType<typeof createRiverPath>;

/** 沿河道產生平鋪在地面的帶狀網格（左右寬度逐點不同）；u 沿河長（公尺），v 橫跨河寬 0..1 */
function riverRibbon(samples: RiverSample[], y: number, left: (s: RiverSample) => number, right: (s: RiverSample) => number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  samples.forEach((sm, i) => {
    const l = left(sm);
    const r = right(sm);
    pos.push(sm.p.x + sm.n.x * l, y, sm.p.y + sm.n.y * l, sm.p.x - sm.n.x * r, y, sm.p.y - sm.n.y * r);
    uv.push(sm.s, 0, sm.s, 1);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // 繞序依路徑方向而定；確保法線朝上（否則會被背面剔除）
  const nrm = geo.getAttribute('normal');
  if (nrm.count > 0 && nrm.getY(0) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  return geo;
}

/** 可平鋪的細碎水波法線貼圖（由正弦波高度場求導） */
function paintRippleNormals(size: number) {
  const { canvas, ctx } = newCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const waves: [number, number, number, number][] = [];
  const rnd = mulberry32(21);
  for (let i = 0; i < 9; i++) {
    // 整數頻率才能無縫平鋪
    waves.push([1 + Math.floor(rnd() * 6), Math.floor(rnd() * 9) - 4, rnd() * Math.PI * 2, 0.5 + rnd()]);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0;
      let dy = 0;
      for (const [fx, fy, ph, amp] of waves) {
        const t = ((x * fx + y * fy) / size) * Math.PI * 2 + ph;
        const d = Math.cos(t) * amp;
        dx += d * fx;
        dy += d * fy;
      }
      const nx = -dx * 0.035;
      const ny = -dy * 0.035;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const o = (y * size + x) * 4;
      img.data[o] = (nx * inv * 0.5 + 0.5) * 255;
      img.data[o + 1] = (ny * inv * 0.5 + 0.5) * 255;
      img.data[o + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function buildRiver(isMobile: boolean, path: RiverPath) {
  // 河岸：比水面寬一圈的濕泥土帶
  const bankGeo = riverRibbon(path.samples, -HILL_HEIGHT, (sm) => sm.wl + sm.bl, (sm) => sm.wr + sm.br);
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x5c5440, roughness: 1 });
  const bank = new THREE.Mesh(bankGeo, bankMat);
  bank.receiveShadow = true;
  bank.renderOrder = 1;
  bankMat.polygonOffset = true;
  bankMat.polygonOffsetFactor = -1;
  bankMat.polygonOffsetUnits = -1;

  const normals = new THREE.CanvasTexture(paintRippleNormals(isMobile ? 128 : 256));
  normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
  normals.repeat.set(1 / 6, 0.6);
  const waterGeo = riverRibbon(path.samples, -HILL_HEIGHT + 0.02, (sm) => sm.wl, (sm) => sm.wr);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x4f6e6a,
    roughness: 0.12,
    metalness: 0.0,
    normalMap: normals,
    normalScale: new THREE.Vector2(0.22, 0.22),
    envMapIntensity: 1.2,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.name = 'river-water';
  water.receiveShadow = true;
  water.renderOrder = 2;
  waterMat.polygonOffset = true;
  waterMat.polygonOffsetFactor = -2;
  waterMat.polygonOffsetUnits = -2;

  return {
    bank,
    water,
    disposables: [bankGeo, bankMat, waterGeo, waterMat, normals] as { dispose: () => void }[],
    /** 水流方向：沿 +u 緩慢流動 */
    flow: (dt: number) => {
      normals.offset.x = (normals.offset.x + dt * 0.05) % 1;
    },
  };
}

// ---------- 河岸造景：鵝卵石、甜根子草、蘆葦 ----------

/**
 * 河岸植物的頂點色：沿用森林造景樹的設定——取同一套低彩度色盤（STY_PALETTE），
 * 葉片用樹冠的明度倍率、莖用樹幹的倍率；花穗只比葉片略亮一點，不做顯眼的白色。
 */
function rsColor(hex: number, gain: number): [number, number, number] {
  const c = new THREE.Color(hex).multiplyScalar(gain);
  return [c.r, c.g, c.b];
}
const RS_LEAF = rsColor(0x9aa588, STY_CROWN_GAIN * 1.1); // 鼠尾草綠（同青楓樹冠）
const RS_LEAF_DRY = rsColor(0xa39a82, STY_CROWN_GAIN * 1.1); // 淺卡其（同青楓樹冠）
const RS_STALK = rsColor(0x857d72, STY_TRUNK_GAIN); // 灰褐（同橄欖樹幹）
const RS_SILK = rsColor(0xb3ab8e, STY_CROWN_GAIN * 1.35); // 甜根子草花穗：淺卡其灰，不用白色
const RS_REED_PLUME = rsColor(0xa38e70, STY_CROWN_GAIN * 1.15); // 蘆葦花穗：暖棕（同落羽松樹冠）

/** 轉成非索引、刪除 uv、整個幾何填同一個頂點色（合併時屬性一致） */
function paint(g: THREE.BufferGeometry, rgb: [number, number, number]) {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  if (out.getAttribute('uv')) out.deleteAttribute('uv');
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  const n = out.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return out;
}

/**
 * 一片彎曲的細長葉（或花穗絲）：從 base 出發，往 yaw 方向傾斜 lean、末端下垂 droop；寬度由 width 漸縮到尖端
 */
function ribbon(
  base: THREE.Vector3,
  len: number,
  width: number,
  yaw: number,
  lean: number,
  droop: number,
  rgb: [number, number, number],
  seg = 5,
) {
  const dir = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    // 中心線：先往上長，越往尖端越往外倒、往下垂
    const c = base
      .clone()
      .addScaledVector(_up, len * t * (1 - lean * 0.55 * t) - len * droop * t * t)
      .addScaledVector(dir, len * lean * t * t + len * 0.08 * t);
    const w = (width * (1 - t * 0.92)) / 2;
    pos.push(c.x - side.x * w, c.y, c.z - side.z * w, c.x + side.x * w, c.y, c.z + side.z * w);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return paint(g, rgb);
}

/** 細莖：底部到頂端（略彎） */
function culm(base: THREE.Vector3, top: THREE.Vector3, r: number) {
  const dir = new THREE.Vector3().subVectors(top, base);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r * 0.6, r, len, 4, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(_q.setFromUnitVectors(_up, dir.normalize()));
  g.translate(base.x, base.y, base.z);
  return paint(g, RS_STALK);
}

/**
 * 甜根子草（Saccharum spontaneum）：一叢細長葉 1.1–1.5 m，
 * 幾支直立花莖 1.8–2.3 m，頂端是蓬鬆的銀白色絲狀花穗（往四周散開、略下垂）。
 */
function buildSaccharum(seed: number, fan = false) {
  const rnd = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const o = new THREE.Vector3();
  for (let i = 0; i < 16; i++) {
    const yaw = rnd() * Math.PI * 2;
    const b = o.clone(); // 這個尺寸的叢：所有葉片收在同一個生長點
    parts.push(ribbon(b, 1.0 + rnd() * 0.5, 0.035, yaw, (fan ? 0.6 : 0.35) + rnd() * 0.4, 0.15 + rnd() * 0.2, rnd() < 0.25 ? RS_LEAF_DRY : RS_LEAF));
  }
  const stems = fan ? 7 + Math.floor(rnd() * 3) : 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < stems; i++) {
    // fan：所有花莖從同一個生長點往四周散射（平均分配方位，傾斜較大）
    const yaw = fan ? ((i + rnd() * 0.6) / stems) * Math.PI * 2 : rnd() * Math.PI * 2;
    const tilt = fan ? 0.22 + rnd() * 0.3 : 0.06 + rnd() * 0.12;
    const h = (fan ? 1.6 : 1.8) + rnd() * 0.5;
    const b = new THREE.Vector3(); // 花莖也從同一個生長點長出
    const top = new THREE.Vector3(Math.cos(yaw) * h * tilt, h, Math.sin(yaw) * h * tilt);
    parts.push(culm(b, top, 0.009));
    // 花穗：從莖頂往上、往外散開的一束絲
    const plumeLen = 0.45 + rnd() * 0.15;
    for (let k = 0; k < 9; k++) {
      const py = yaw + (k / 9) * Math.PI * 2 + rnd() * 0.4;
      const start = top.clone().addScaledVector(_up, -plumeLen * 0.55 * (k % 3) / 3);
      parts.push(ribbon(start, plumeLen, 0.07, py, 0.22 + rnd() * 0.25, 0.12 + rnd() * 0.12, RS_SILK, 4));
    }
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

/**
 * 蘆葦（Phragmites）：較高的直立莖 2.2–2.9 m，莖節上斜伸出長葉，
 * 頂端是往同一側下垂的褐紫色羽狀花穗。
 */
function buildReed(seed: number, fan = false) {
  const rnd = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const windYaw = rnd() * Math.PI * 2; // 花穗與葉片整體往同一側倒
  const stems = 6 + Math.floor(rnd() * 3);
  for (let i = 0; i < stems; i++) {
    const yaw = fan ? ((i + rnd() * 0.6) / stems) * Math.PI * 2 : rnd() * Math.PI * 2;
    const tilt = fan ? 0.2 + rnd() * 0.28 : 0.04 + rnd() * 0.08;
    const h = (fan ? 2.0 : 2.2) + rnd() * 0.7;
    // 所有莖都從同一個生長點長出；fan＝往四周散射，一般＝整體往風向倒
    const b = new THREE.Vector3();
    const lean = fan ? yaw : windYaw;
    const top = b.clone().add(new THREE.Vector3(Math.cos(lean) * h * tilt, h, Math.sin(lean) * h * tilt));
    parts.push(culm(b, top, 0.012));
    // 莖節上的葉片（互生，斜上再下垂）
    const nodes = 5;
    for (let k = 1; k <= nodes; k++) {
      const t = k / (nodes + 1.3);
      const at = b.clone().lerp(top, t);
      const ly = (k % 2 ? 0 : Math.PI) + yaw + rnd() * 0.6;
      parts.push(ribbon(at, 0.45 + rnd() * 0.2, 0.045, ly, 0.75, 0.45 + rnd() * 0.2, RS_LEAF, 4));
    }
    // 花穗：往風向一側下垂的羽狀穗
    const plumeLen = 0.4 + rnd() * 0.12;
    for (let k = 0; k < 6; k++) {
      const py = lean + (rnd() - 0.5) * 1.1;
      const start = top.clone().addScaledVector(_up, -0.05 * k);
      parts.push(ribbon(start, plumeLen, 0.075, py, 0.5 + rnd() * 0.3, 0.35 + rnd() * 0.2, RS_REED_PLUME, 4));
    }
  }
  // 基部的低矮葉叢
  for (let i = 0; i < 8; i++) {
    const yaw = rnd() * Math.PI * 2;
    parts.push(ribbon(new THREE.Vector3(0, 0, 0), 0.7 + rnd() * 0.3, 0.04, yaw, 0.55, 0.3, rnd() < 0.3 ? RS_LEAF_DRY : RS_LEAF, 4));
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

/** 鵝卵石：壓扁、不規則的低面數圓石 */
function buildPebble() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  jitter(g, 0.12, 5);
  g.scale(1, 0.42, 0.78);
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/**
 * 沿河兩岸配置鵝卵石、甜根子草、蘆葦。
 * 至少保留一半以上的河道可見：
 * - 高的蘆葦／甜根子草主要種在「遠岸」（離店面較遠那一側，只會擋到河後方的地面，不擋水面）；
 * - 「近岸」（靠店面、鏡頭這一側）只放鵝卵石和零星的矮叢甜根子草，叢與叢之間留很長的空隙；
 * - 每一側都是「一段成叢、一段空著」交錯，不連成一整排。
 */
/**
 * 河岸成叢的疏密（長度單位：公尺，[最小, 最大] 之間隨機）：run＝一叢沿河長度、gap＝叢與叢的空隙、
 * perMeter＝每公尺平均株數、back＝這一叢離水邊的距離、clumpScale＝這一叢的大小倍率、reedShare＝蘆葦平均比例。
 * 目標：預設與常用視角下約 60% 的河道水面仍可看見。
 */
const RIVERSIDE_CLUMPS = {
  far: { run: [1.5, 11], gap: [0.5, 7], perMeter: 6, back: [0.2, 3], clumpScale: [0.65, 1.35], reedShare: 0.5 },
  near: { run: [1.2, 8], gap: [0.5, 5], perMeter: 10, back: [0.15, 2], clumpScale: [0.65, 1.3], reedShare: 0.5 },
} as const;

function buildRiverside(isMobile: boolean, path: RiverPath) {
  const rand = mulberry32(4242);
  const group = new THREE.Group();
  group.name = 'riverside';
  const disposables: { dispose: () => void }[] = [];
  const near = path.samples.filter((sm) => sm.p.distanceTo(SITE_CENTER) < 115);
  // 草叢數量手機與電腦相同（手機會換成照片替身，見 impostors.ts）；鵝卵石仍是立體模型，手機只放 1/4
  const density = 1;
  const pebbleDensity = isMobile ? 0.25 : 1;

  type P = { x: number; z: number; s: number; yaw: number; tint: number };
  const sacc: P[][] = [[], [], []];
  const reed: P[][] = [[], [], []];
  const pebbles: P[] = [];

  /** 取得沿河長 s 處、某一側、離水邊 off 公尺的位置 */
  const at = (i: number, inner: boolean, off: number) => {
    const sm = near[i];
    const toC = new THREE.Vector2().subVectors(SITE_CENTER, sm.p);
    const leftInner = sm.n.dot(toC) > 0;
    const left = inner === leftInner;
    const w = left ? sm.wl : sm.wr;
    const b = left ? sm.bl : sm.br;
    const sign = left ? 1 : -1;
    return { x: sm.p.x + sm.n.x * (w + off) * sign, z: sm.p.y + sm.n.y * (w + off) * sign, w, b };
  };
  const step = near.length > 1 ? near[1].s - near[0].s : 0.8;

  for (const inner of [false, true]) {
    // 不規則成叢（兩岸都有）：每一叢的長度、空隙、離水距離、大小、疏密各自隨機；
    // 叢的中段較密、兩端漸疏，邊緣不會切齊。參數見 RIVERSIDE_CLUMPS
    const cfg = inner ? RIVERSIDE_CLUMPS.near : RIVERSIDE_CLUMPS.far;
    const lerp = (r: readonly number[], t: number) => r[0] + t * (r[1] - r[0]);
    let i = Math.floor(rand() * 6);
    while (i < near.length) {
      const run = lerp(cfg.run, rand() ** 1.6); // 偏短的叢多、偶爾一長段
      const gap = lerp(cfg.gap, rand() ** 1.8); // 多數小空隙、偶爾大空檔
      const back = lerp(cfg.back, rand() ** 1.4); // 這一叢離水邊多遠
      const clumpScale = lerp(cfg.clumpScale, rand());
      const n0 = Math.max(1, Math.round(run / step));
      const count = Math.max(1, Math.round(run * cfg.perMeter * lerp([0.55, 1.45], rand()) * density));
      const reedShare = cfg.reedShare + (rand() - 0.5) * 0.6; // 有的叢幾乎全是蘆葦、有的幾乎全是甜根子草
      for (let k = 0; k < count; k++) {
        const u = (rand() + rand()) / 2; // 三角分布：中段密、兩端疏
        const s = i + Math.floor(u * n0);
        if (s >= near.length) continue;
        const spread = (rand() - 0.5) * (0.6 + 0.8 * (1 - Math.abs(u - 0.5) * 2)); // 中段較寬
        const off = Math.max(0.1, back + spread);
        const p = at(s, inner, off);
        const tall = rand() < reedShare;
        const edge = 1 - Math.abs(u - 0.5) * 0.7; // 兩端略矮
        const scale = clumpScale * edge * lerp([0.8, 1.15], rand());
        const item = { x: p.x, z: p.z, s: scale, yaw: rand() * Math.PI * 2, tint: rand() };
        // 40% 從同一點散射生長（第 2 組），其餘分兩種一般叢型
        const r = rand();
        (tall ? reed : sacc)[r < 0.4 ? 2 : r < 0.7 ? 0 : 1].push(item);
      }
      i += n0 + Math.max(1, Math.round(gap / step));
    }
  }

  // 鵝卵石：兩岸泥灘上、靠水邊較密，少數落在淺水邊
  const pebbleCount = Math.round(near.length * 2 * 4.8 * pebbleDensity);
  for (let n = 0; n < pebbleCount; n++) {
    const i = Math.floor(rand() * near.length);
    const inner = rand() < 0.5;
    const r0 = rand();
    const p = at(i, inner, 0);
    const off = -0.35 + r0 * r0 * (p.b + 0.5); // 靠水邊較密
    const q = at(i, inner, off);
    pebbles.push({ x: q.x, z: q.z, s: 0.06 + rand() * rand() * 0.28, yaw: rand() * Math.PI * 2, tint: rand() });
  }

  const plantMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  const stoneMat = new THREE.MeshStandardMaterial({ roughness: 0.82 });
  disposables.push(plantMat, stoneMat);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sV = new THREE.Vector3();
  const pV = new THREE.Vector3();
  const c = new THREE.Color();
  const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, list: P[], name: string, cast: boolean, color?: (t: P) => THREE.Color) => {
    disposables.push(geo);
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    im.name = name;
    im.castShadow = cast;
    im.receiveShadow = true;
    list.forEach((t, k) => {
      q.setFromAxisAngle(_up, t.yaw);
      m.compose(pV.set(t.x, terrainY(t.x, t.z), t.z), q, sV.setScalar(t.s));
      im.setMatrixAt(k, m);
      if (color) im.setColorAt(k, color(t));
    });
    im.computeBoundingSphere();
    group.add(im);
    disposables.push({ dispose: () => im.dispose() });
  };
  const plantTint = (t: P) => c.setScalar(0.9 + t.tint * 0.2);
  addInstanced(buildSaccharum(11), plantMat, sacc[0], 'riverside-saccharum-a', false, plantTint);
  addInstanced(buildSaccharum(23), plantMat, sacc[1], 'riverside-saccharum-b', false, plantTint);
  addInstanced(buildReed(31), plantMat, reed[0], 'riverside-reed-a', false, plantTint);
  addInstanced(buildReed(47), plantMat, reed[1], 'riverside-reed-b', false, plantTint);
  addInstanced(buildSaccharum(59, true), plantMat, sacc[2], 'riverside-saccharum-fan', false, plantTint);
  addInstanced(buildReed(67, true), plantMat, reed[2], 'riverside-reed-fan', false, plantTint);
  // 鵝卵石：灰、米灰、淺褐灰
  const STONES = [0x8e8a82, 0xa39d92, 0x7d7a74, 0x9a8e7e, 0xb3aca0];
  addInstanced(buildPebble(), stoneMat, pebbles, 'riverside-pebbles', false, (t) =>
    c.setHex(STONES[Math.floor(t.tint * STONES.length) % STONES.length]).multiplyScalar(0.62),
  );

  return { group, disposables };
}

export interface HeroEnvironment {
  /** 加進場景的所有 3D 分層（地面、樹林、森林剪影、遠景環） */
  group: THREE.Group;
  /** 天空貼圖（設為 scene.background） */
  skyTexture: THREE.CanvasTexture;
  /** 每幀呼叫：天空跟著鏡頭方位與俯仰角 */
  update: (camera: THREE.PerspectiveCamera, dt: number) => void;
  /**
   * 分批建造的步驟（由內往外：地面 → 河流河岸 → 近景樹木草叢 → 遠景樹林 → 遠山城市剪影 → 清晰天空）。
   * 模型先顯示，之後每一格畫面執行一步，手機不用等全部建好才看到 3D。
   */
  stages: (() => void)[];
  dispose: () => void;
}

export function createHeroEnvironment(
  isMobile: boolean,
  initialCamera: { position: [number, number, number]; target: [number, number, number] },
  skyPalette?: SkyPalette,
): HeroEnvironment {
  const group = new THREE.Group();
  group.name = 'hero-environment';
  const disposables: { dispose: () => void }[] = [];

  const stages: (() => void)[] = [];

  // 天空：先用低解析度的版本（很快），最後一步再換成清晰版
  const skyTexture = new THREE.CanvasTexture(paintSky(256, 96, skyPalette));
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  skyTexture.wrapS = THREE.RepeatWrapping;
  skyTexture.wrapT = THREE.ClampToEdgeWrapping;
  skyTexture.generateMipmaps = false;
  skyTexture.minFilter = THREE.LinearFilter;
  disposables.push(skyTexture);

  // ---------- 第 1 步：地面 ----------
  stages.push(() => {
    const ground = buildGround(isMobile);
    group.add(ground.mesh);
    disposables.push(ground.tex, ground.mat, ground.mesh.geometry);
  });

  // ---------- 第 2 步：河流（從 8 點鐘方向流入，經模型左側，往 11 點鐘方向流出）與河岸 ----------
  const riverPath = createRiverPath(initialCamera);
  let river: ReturnType<typeof buildRiver> | null = null;
  stages.push(() => {
    river = buildRiver(isMobile, riverPath);
    group.add(river.bank, river.water);
    disposables.push(...river.disposables);
    // 河岸造景：鵝卵石、甜根子草、蘆葦（遠岸成叢、近岸稀疏，保留一半以上的河道可見）
    const riverside = buildRiverside(isMobile, riverPath);
    group.add(riverside.group);
    disposables.push(...riverside.disposables);
  });

  // ---------- 植栽（Blender 製作的 GLB，InstancedMesh 重複使用；第 3–5 步分批建） ----------
  // 山坡上是草叢與小灌木；山腳以外所有有樹的地方都混植（圓形闊葉樹＋椰子樹為主，穿插五種造景樹）。
  const rand = mulberry32(99);
  const camXZ = new THREE.Vector2(initialCamera.position[0], initialCamera.position[2]);
  type Inst = { x: number; z: number; s: number; yaw: number; tint: number };
  // 造景樹分近景（細緻版）與遠景（簡化版，鍵名加 Far）
  const placed: Record<string, Inst[]> = {
    TreeA: [], TreeB: [], TreeFar: [], Palm: [], ShrubA: [], ShrubB: [], Reeds: [], Grass: [],
    ...Object.fromEntries(STY_KINDS.flatMap((sk) => [[sk, []], [`${sk}Far`, []]])),
  };
  const solid: { x: number; z: number; r: number }[] = [];
  const free = (x: number, z: number, r: number, k = 1) =>
    !solid.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * k);
  const scatter = (
    kind: string,
    count: number,
    minD: number,
    maxD: number,
    scale: () => number,
    footprint: number,
    riverGap: number,
    spacing = 1,
  ) => {
    let n = 0;
    let guard = 0;
    while (n < count && guard++ < count * 40) {
      const a = rand() * Math.PI * 2;
      const dist = minD + Math.sqrt(rand()) * (maxD - minD); // 面積均勻
      const x = SITE_CENTER.x + Math.cos(a) * dist;
      const z = SITE_CENTER.y + Math.sin(a) * dist;
      const s = scale();
      const r = footprint * s;
      if (dist < MODEL_CLEAR_RADIUS + r) continue; // 模型周圍保持淨空
      if (riverPath.clearance(x, z) < riverGap + r) continue;
      if (Math.hypot(x - camXZ.x, z - camXZ.y) < 16 + r) continue; // 鏡頭前保持淨空
      if (spacing > 0 && !free(x, z, r, spacing)) continue;
      if (spacing > 0) solid.push({ x, z, r });
      placed[kind].push({ x, z, s, yaw: rand() * Math.PI * 2, tint: rand() });
      n++;
    }
  };
  const k = 1; // 手機樹木數量與電腦相同（手機會換成照片替身，見 impostors.ts）
  /**
   * 所有有樹的地方都混植：以圓形樹冠的闊葉樹（GLB TreeA／TreeB）和椰子樹為主，
   * 再穿插青楓、小葉欖仁、落羽松、橄欖、松樹各一棵。逐輪交錯放置，避免同種成片。
   * 每輪：圓形樹 4、椰子樹 2、五種造景樹各 1（遠景圈：圓形遠景樹 4、造景樹簡化版各 1）。
   */
  const mixScatter = (
    rounds: number,
    minD: number,
    maxD: number,
    opts: { far?: boolean; scale: () => number; spacing: number },
  ) => {
    for (let r = 0; r < rounds; r++) {
      if (opts.far) {
        for (let i = 0; i < 4; i++) scatter('TreeFar', 1, minD, maxD, () => 1.0 + rand() * 0.6, 1.8, 3, opts.spacing);
      } else {
        for (let i = 0; i < 4; i++) scatter(i % 2 ? 'TreeB' : 'TreeA', 1, minD, maxD, opts.scale, 1.65, 3, opts.spacing);
        for (let i = 0; i < 2; i++) scatter('Palm', 1, minD, maxD, () => 0.85 + rand() * 0.3, 1.2, 3, opts.spacing);
      }
      for (const sk of STY_KINDS) scatter(opts.far ? `${sk}Far` : sk, 1, minD, maxD, opts.scale, 1.8, 3, opts.spacing);
    }
  };
  const vegetation = new THREE.Group();
  vegetation.name = 'vegetation';
  group.add(vegetation);
  const vegMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  // 葉片／蘆葦是單層面片，兩面都要畫
  const vegMatDouble = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  disposables.push(vegMat, vegMatDouble);

  // 扁平化造景樹：樹幹與樹冠各一個 InstancedMesh（平面著色＝大塊輪廓、不做漸層）
  // 頂點色只帶 ±8% 的上下層明度差，主色由每棵樹的 instance 色決定
  const styMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true, vertexColors: true });
  disposables.push(styMat);
  const buildStylizedTrees = (onlyLod: 0 | 1) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sV = new THREE.Vector3();
    const pV = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    for (const [kind, lod] of STY_KINDS.map((sk) => [sk, onlyLod] as [StyKind, 0 | 1])) {
      const key = lod ? `${kind}Far` : kind;
      const list = placed[key];
      if (list.length === 0) continue;
      const geo = buildStylizedTree(kind, lod);
      const pal = STY_PALETTE[kind];
      const farDim = lod ? 0.9 : 1; // 遠景略暗、偏灰，與森林剪影層銜接
      const trunkIm = new THREE.InstancedMesh(geo.trunk, styMat, list.length);
      const crownIm = new THREE.InstancedMesh(geo.crown, styMat, list.length);
      trunkIm.name = `veg-${key}-trunk`;
      crownIm.name = `veg-${key}-crown`;
      crownIm.castShadow = trunkIm.castShadow = !lod && !isMobile; // 手機不畫樹影，省掉一整輪陰影繪製
      crownIm.receiveShadow = trunkIm.receiveShadow = true;
      list.forEach((t, i) => {
        q.setFromAxisAngle(up, t.yaw);
        const y = terrainY(t.x, t.z);
        const onSlope = y < -0.01 && y > -HILL_HEIGHT + 0.01;
        // 高矮胖瘦略有差異（寬 ±8%、高 ±10%），同種樹也不會像複製貼上
        const wobble = 0.92 + t.tint * 0.16;
        m.compose(pV.set(t.x, y - (onSlope ? 0.3 : 0), t.z), q, sV.set(t.s * wobble, t.s * (1.1 - t.tint * 0.2), t.s * (2 - wobble)));
        trunkIm.setMatrixAt(i, m);
        crownIm.setMatrixAt(i, m);
        crownIm.setColorAt(i, c.setHex(pal.crown[Math.floor(t.tint * pal.crown.length) % pal.crown.length]).multiplyScalar(STY_CROWN_GAIN * farDim));
        trunkIm.setColorAt(i, c.setHex(pal.trunk[i % pal.trunk.length]).multiplyScalar(STY_TRUNK_GAIN * farDim));
      });
      trunkIm.computeBoundingSphere();
      crownIm.computeBoundingSphere();
      vegetation.add(trunkIm, crownIm);
      disposables.push(geo.trunk, geo.crown, { dispose: () => { trunkIm.dispose(); crownIm.dispose(); } });
    }
  };

  let disposed = false;
  const loadScenery = () => new GLTFLoader().load(SCENERY_MODEL_URL, (gltf) => {
    if (disposed) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sV = new THREE.Vector3();
    const pV = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    (['TreeA', 'TreeB', 'TreeFar', 'Palm', 'ShrubA', 'ShrubB', 'Reeds', 'Grass'] as VegKind[]).forEach((kind) => {
      const list = placed[kind];
      const src = gltf.scene.getObjectByName(kind === 'Grass' ? 'Reeds' : kind) as THREE.Mesh | undefined;
      if (!src || list.length === 0) return;
      const geo = src.geometry;
      const thin = kind === 'Palm' || kind === 'Reeds' || kind === 'Grass';
      const im = new THREE.InstancedMesh(geo, thin ? vegMatDouble : vegMat, list.length);
      im.name = `veg-${kind}`;
      im.castShadow = kind !== 'Grass' && !isMobile;
      im.receiveShadow = true;
      list.forEach((t, i) => {
        q.setFromAxisAngle(up, t.yaw);
        m.compose(pV.set(t.x, terrainY(t.x, t.z) - (terrainY(t.x, t.z) < -0.01 && terrainY(t.x, t.z) > -HILL_HEIGHT + 0.01 ? 0.25 * t.s : 0), t.z), q, sV.setScalar(t.s));
        im.setMatrixAt(i, m);
        if (kind === 'Palm') {
          // 椰子樹套同一色系的灰綠調
          c.setHex(PALM_TINTS[Math.floor(t.tint * PALM_TINTS.length) % PALM_TINTS.length]).multiplyScalar(0.85);
        } else if (kind === 'TreeA' || kind === 'TreeB' || kind === 'TreeFar') {
          // 圓形樹冠的闊葉樹：灰綠／鼠尾草綠，明度接近原本；遠景略暗、偏灰，與森林剪影層銜接
          c.setHex(ROUND_TREE_TINTS[Math.floor(t.tint * ROUND_TREE_TINTS.length) % ROUND_TREE_TINTS.length])
            .multiplyScalar(kind === 'TreeFar' ? 0.84 : 0.95);
        } else {
          // 灌木、蘆葦、草：每棵色調略有差異
          c.setRGB(0.3 + t.tint * 0.08, 0.34 + t.tint * 0.08, 0.28 + t.tint * 0.06);
        }
        im.setColorAt(i, c);
      });
      im.computeBoundingSphere();
      vegetation.add(im);
      disposables.push({ dispose: () => im.dispose() });
    });
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        disposables.push(mesh.geometry);
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((mt) => mt.dispose());
      }
    });
  });
  disposables.push({ dispose: () => { disposed = true; } });

  // 第 3 步：決定所有植栽的位置（擺放順序和以前一樣，樹的位置不變），開始下載樹木草叢模型；
  // 下載完成後近景灌木、草、蘆葦、圓形樹一起出現
  stages.push(() => {
    // 種植密度為上一版的 1.5 倍
    // 森林（80 m 外，越遠越密）：80–104 m 用細緻版；100–138 m 用簡化版，接上森林剪影層
    mixScatter(Math.round(26 * k), 80, 104, { scale: () => 0.85 + rand() * 0.45, spacing: 0.75 });
    mixScatter(Math.round(67 * k), 100, 138, { far: true, scale: () => 1.0 + rand() * 0.6, spacing: 0.55 });
    // 近景低矮植物（模型周圍 15 m 內保持淨空）
    scatter('ShrubA', Math.round(110 * k), 7, 82, () => 0.7 + rand() * 0.7, 0.7, 0.4);
    scatter('ShrubB', Math.round(140 * k), 7, 82, () => 0.6 + rand() * 0.8, 0.5, 0.4);
    scatter('Grass', Math.round(680 * k), 6, 82, () => 0.18 + rand() * 0.16, 0, 0.1, 0);
    // 山坡下（山腳 ≈ 44–58 m 到森林 80 m 之間）：椰子樹與扁平化造景樹混合擺放，逐輪交錯放置避免同種成片
    mixScatter(Math.round(13 * k), 50, 80, { scale: () => 0.8 + rand() * 0.45, spacing: 0.85 });
    // 山坡上（平台邊緣 10 m 到山腳）：加密的小型灌木與草（上一版的 3 倍）
    scatter('ShrubA', Math.round(210 * k), 10, 48, () => 0.4 + rand() * 0.35, 0.45, 0.4);
    scatter('ShrubB', Math.round(270 * k), 10, 48, () => 0.35 + rand() * 0.4, 0.35, 0.4);
    scatter('Grass', Math.round(1560 * k), 9, 48, () => 0.16 + rand() * 0.14, 0, 0.1, 0);
    // 蘆葦：沿兩岸泥灘邊緣成叢
    const banks = riverPath.samples.filter((sm) => sm.p.distanceTo(SITE_CENTER) < 95);
    let reeds = 0;
    let reedGuard = 0;
    while (reeds < Math.round(170 * k) && reedGuard++ < 4000) {
      const sm = banks[Math.floor(rand() * banks.length)];
      const left = rand() > 0.5;
      const off = (left ? sm.wl : sm.wr) + 0.15 + rand() * ((left ? sm.bl : sm.br) + 0.4);
      const x = sm.p.x + sm.n.x * off * (left ? 1 : -1);
      const z = sm.p.y + sm.n.y * off * (left ? 1 : -1);
      if (Math.hypot(x - SITE_CENTER.x, z - SITE_CENTER.y) < MODEL_CLEAR_RADIUS) continue;
      if (Math.hypot(x - camXZ.x, z - camXZ.y) < 12) continue;
      placed.Reeds.push({ x, z, s: 0.7 + rand() * 0.6, yaw: rand() * Math.PI * 2, tint: rand() });
      reeds++;
    }
    loadScenery();
  });
  // 第 4 步：近景造景樹；第 5 步：遠景造景樹
  stages.push(() => buildStylizedTrees(0));
  stages.push(() => buildStylizedTrees(1));
  // 第 6 步：遠山、城市、森林剪影環
  stages.push(() => {
    for (const layer of buildLayers(isMobile)) {
      layer.mesh.position.y -= HILL_HEIGHT;
      group.add(layer.mesh);
      disposables.push(layer.tex, layer.mat, layer.mesh.geometry);
    }
  });
  // 第 7 步：換成清晰的天空
  stages.push(() => {
    skyTexture.image = paintSky(2048, 768, skyPalette);
    skyTexture.needsUpdate = true;
  });

  // ---------- 每幀更新 ----------
  const dir = new THREE.Vector3();
  const far = new THREE.Vector3();
  const skyHorizonV = 1 - SKY_TOP_DEG / SKY_SPAN_DEG;
  const update = (camera: THREE.PerspectiveCamera, _dt: number) => {
    // 天空：方位與真實地平線都跟著鏡頭（已含移軸）
    camera.getWorldDirection(dir);
    const bearing = THREE.MathUtils.radToDeg(Math.atan2(dir.x, -dir.z));
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFovDeg = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(vFov / 2) * camera.aspect));
    const repX = hFovDeg / 360;
    const repY = camera.fov / SKY_SPAN_DEG;
    const hl = Math.hypot(dir.x, dir.z) || 1e-6;
    far
      .set(camera.position.x + (dir.x / hl) * 1e4, camera.position.y, camera.position.z + (dir.z / hl) * 1e4)
      .project(camera);
    skyTexture.repeat.set(repX, repY);
    skyTexture.offset.set((bearing - hFovDeg / 2) / 360, skyHorizonV - ((far.y + 1) / 2) * repY);
    river?.flow(_dt);


  };

  return {
    group,
    skyTexture,
    update,
    stages,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
