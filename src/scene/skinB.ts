/**
 * PRD B 視覺皮膚：清晨曙光、擬真 PBR、電影調色。
 *
 * 只調整「視覺層」：材質參數（顏色／粗糙度／金屬感／細微紋理）、光源、環境反射、霧、後製、選取光暈。
 * 不新增、不移除、不移動任何物件，也不修改幾何、UV、法線或階層。
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { bearingToVector } from './heroEnvironment';

/** PRD B 色彩 */
export const SKIN_B = {
  paleOrange: 0xf2a65a,
  apricot: 0xf7c59f,
  warmBeige: 0xf5efe6,
  woodBrown: 0x8a6a4f,
  olive: 0x4a5240,
  charcoal: 0x1e1e1c,
};

/** 天空漸層：頂部淡鋼藍 → 藍灰 → 粉灰 → 奶油黃 → 地平線淡橘光暈（構圖與 PRD A 相同，只換色） */
export const SKIN_B_SKY_STOPS: [number, string][] = [
  [0, '#5b7391'],
  [0.45, '#7d8ea3'],
  [0.68, '#aeabb3'],
  [0.82, '#cdb9b5'],
  [0.93, '#ebd3b3'],
  [1, '#f3c999'],
];
export const SKIN_B_SKY_GROUND = '#e6d2b6';
export const SKIN_B_SUN_GLOW: [string, string, string] = [
  'rgba(255,222,186,0)',
  'rgba(255,200,150,',
  'rgba(250,180,120,',
];

/** 霧：背景最淡、最冷 */
// 森林與草丘的霧：比 PRD B 初版減半後再加回 30%（線性霧：同距離霧化程度 ×1.3）
export const SKIN_B_HAZE = { color: 0xc5cbd0, near: 16, far: 514 };
/** 城市大樓的霧化：再減 50% */
export const SKIN_B_CITY_HAZE = 1; // 大樓霧氣還原 PRD A 的設計

/**
 * 照明用的太陽（決定反光、陰影）：首頁初始畫面的前方偏右（初始鏡頭朝北偏東約 11°），
 * 讓陽台與靠陽台的籠具一開場就有曙光反光，室內外約各半；仰角 13.5°。PRD A 原本是東北東、仰角 42°。
 */
export const SKIN_B_SUN_BEARING_DEG = 19;
export const SKIN_B_SUN_ELEVATION_DEG = 13.5;

/** 畫面上看得到的太陽位置（天空曙光暈、丁達爾光束起點）：東邊、低角度 */
/** 天空與城市遠景暫時回到 PRD A 原樣（大樓霧氣不做任何調整），供比較 */
export const SKIN_B_BACKDROP_ORIGINAL = true;
export const SKIN_B_VISUAL_SUN = { bearing: 90, elevation: 12 }; // 天空曙光暈：平面圖正東、仰角 12°（首頁畫面外右側）

/** 整體亮度：取 PRD A 與 PRD B 初版的中間值 */
export const SKIN_B_EXPOSURE = 1.33;

// ---------- 光源 ----------

export function applySkinBLights(opts: {
  renderer: THREE.WebGLRenderer;
  hemi: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
}) {
  const { renderer, hemi, keyLight, rimLight } = opts;
  renderer.toneMappingExposure = SKIN_B_EXPOSURE;

  // 環境光：上冷下暖，強度低於主光
  hemi.color.setHex(0xc9d5e3);
  hemi.groundColor.setHex(0xb39a78);
  hemi.intensity = 0.5;

  // 主光：約 4000K 淡橘曙光，低角度、柔邊陰影
  keyLight.color.setHex(0xffc896);
  keyLight.intensity = 2.1;
  bearingToVector(SKIN_B_SUN_BEARING_DEG, SKIN_B_SUN_ELEVATION_DEG, keyLight.position).multiplyScalar(18);
  keyLight.shadow.radius = 5;
  keyLight.shadow.blurSamples = 12;
  keyLight.shadow.intensity = 0.54; // 陰影明顯度：-50% 後再 +20%

  // 背光側冷色天光
  rimLight.color.setHex(0xb8c6d8);
  rimLight.intensity = 0.42;
  bearingToVector(SKIN_B_SUN_BEARING_DEG + 180, 30, rimLight.position).multiplyScalar(14);
}

// ---------- 環境反射（清晨天空型，取代 PRD A 的室內攝影棚環境） ----------

export function createDawnEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget | null {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // 上半：冷色天空；地平線：暖色曙光；下半：帶一點綠的地面反光
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#8ea3bd');
  g.addColorStop(0.38, '#b9c0c8');
  g.addColorStop(0.5, '#f0cda6');
  g.addColorStop(0.56, '#b7a283');
  g.addColorStop(1, '#6f7458');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // 太陽方位的暖光（equirect：x = 方位角）
  const sunX = ((((SKIN_B_SUN_BEARING_DEG + 90) % 360) + 360) % 360 / 360) * W;
  for (const dx of [-W, 0, W]) {
    const rg = ctx.createRadialGradient(sunX + dx, H * 0.42, 0, sunX + dx, H * 0.42, W * 0.22);
    rg.addColorStop(0, 'rgba(255,214,170,0.95)');
    rg.addColorStop(1, 'rgba(255,214,170,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    return pmrem.fromEquirectangular(tex);
  } catch {
    return null;
  } finally {
    tex.dispose();
    pmrem.dispose();
  }
}

// ---------- 細微紋理（程式產生，可重複鋪，不改 UV） ----------

function noiseCanvas(size: number, draw: (ctx: CanvasRenderingContext2D, rnd: () => number) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  let s = 1234567;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  draw(ctx, rnd);
  return c;
}

function dataTex(canvas: HTMLCanvasElement, repeat: number, aniso: number) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** 牆面：細緻灰泥顆粒＋淡淡的不均勻（粗糙度變化） */
function createPlasterRoughness(aniso: number) {
  return dataTex(
    noiseCanvas(256, (ctx, rnd) => {
      ctx.fillStyle = 'rgb(232,232,232)';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 9000; i++) {
        const v = 200 + Math.floor(rnd() * 55);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rnd() * 256, rnd() * 256, 1.2, 1.2);
      }
      for (let i = 0; i < 14; i++) {
        const x = rnd() * 256;
        const y = rnd() * 256;
        const r = 20 + rnd() * 50;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,0.18)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 256);
      }
    }),
    3,
    aniso,
  );
}

/** 牆面：極淡的污漬與色差（乘在原色上，接近白色所以不改辨識性） */
function createPlasterTint(aniso: number) {
  const t = dataTex(
    noiseCanvas(256, (ctx, rnd) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 18; i++) {
        const x = rnd() * 256;
        const y = rnd() * 256;
        const r = 15 + rnd() * 45;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(214,200,180,0.16)');
        g.addColorStop(1, 'rgba(214,200,180,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 256);
      }
    }),
    2,
    aniso,
  );
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 木作：細木紋（只做 bump／粗糙度，不改顏色貼圖） */
function createWoodGrain(aniso: number) {
  return dataTex(
    noiseCanvas(256, (ctx, rnd) => {
      ctx.fillStyle = 'rgb(150,150,150)';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 1) {
        const v = 130 + Math.floor(Math.sin(y * 0.55 + Math.sin(y * 0.07) * 4) * 22 + rnd() * 18);
        ctx.fillStyle = `rgba(${v},${v},${v},0.55)`;
        ctx.fillRect(0, y, 256, 1);
      }
      for (let i = 0; i < 600; i++) {
        const v = 110 + Math.floor(rnd() * 60);
        ctx.fillStyle = `rgba(${v},${v},${v},0.5)`;
        ctx.fillRect(rnd() * 256, rnd() * 256, 6 + rnd() * 30, 1);
      }
    }),
    2,
    aniso,
  );
}

/**
 * 層板木紋（顏色貼圖，與材質顏色相乘）：沿板子長邊（u 方向）的平切木紋，
 * 深淺年輪帶＋細纖維（不畫節疤），只要稍微看得見紋路。
 */
function createWoodBoardColor(aniso: number) {
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  let seed = 97531;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  ctx.fillStyle = 'rgb(255,249,240)';
  ctx.fillRect(0, 0, W, H);
  // 木紋深淺：只要稍微看得見紋路（1＝原本較深的版本）
  const K = 0.4;
  // 寬的深淺色帶（早材／晚材）
  for (let y = 0; y < H; y++) {
    const band = Math.sin(y * 0.045 + Math.sin(y * 0.011) * 3) * 0.5 + 0.5;
    const a = (0.1 + band * 0.16) * K;
    ctx.fillStyle = `rgba(150,105,65,${a.toFixed(3)})`;
    ctx.fillRect(0, y, W, 1);
  }
  // 年輪線：沿長邊起伏的深色細線
  const wave = (x: number, ph: number, amp: number) =>
    Math.sin(x * 0.006 + ph) * amp + Math.sin(x * 0.019 + ph * 2.3) * amp * 0.35;
  for (let i = 0; i < 46; i++) {
    const y0 = rnd() * H;
    const ph = rnd() * 6.28;
    const amp = 3 + rnd() * 9;
    const dark = rnd() < 0.35;
    ctx.strokeStyle = dark ? `rgba(95,60,32,${((0.5 + rnd() * 0.25) * K).toFixed(3)})` : `rgba(120,80,45,${((0.28 + rnd() * 0.2) * K).toFixed(3)})`;
    ctx.lineWidth = dark ? 1.6 + rnd() * 2.2 : 0.8 + rnd() * 1.2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 8) {
      const y = y0 + wave(x, ph, amp);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // 細纖維：短的淺／深細條
  for (let i = 0; i < 2600; i++) {
    const v = rnd() < 0.5;
    ctx.fillStyle = v ? `rgba(110,72,40,${0.18 * K})` : `rgba(255,245,230,${0.25 * K})`;
    ctx.fillRect(rnd() * W, rnd() * H, 12 + rnd() * 60, 1);
  }
  // 貼圖平均值（線性空間）：材質顏色除以它，讓木紋只改紋路、整體平均色調維持原本木色
  const px = ctx.getImageData(0, 0, W, H).data;
  const sum = [0, 0, 0];
  const toLin = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  for (let i = 0; i < px.length; i += 16) {
    sum[0] += toLin(px[i]);
    sum[1] += toLin(px[i + 1]);
    sum[2] += toLin(px[i + 2]);
  }
  const n = px.length / 16;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.colorSpace = THREE.SRGBColorSpace;
  return { texture: t, mean: [sum[0] / n, sum[1] / n, sum[2] / n] as [number, number, number] };
}

// ---------- 材質對照（依 PRD A 原始顏色辨認，只改參數） ----------

type MatRule = {
  color?: number;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  emissive?: number;
  kind?: 'plaster' | 'plasterWhite' | 'wood' | 'woodBoard' | 'glass';
};

/** 底盤三色比較：網址加 ?tray=1 / 2 / 3（畫面上目標色 #6E8276 / #84968B / #5B6E63）；材質色已依燈光校正 */
const TRAY_OPTIONS = [0x4a6a6c, 0x75928e, 0x26474a];
function trayColor() {
  try {
    const n = Number(new URLSearchParams(window.location.search).get('tray'));
    return TRAY_OPTIONS[n >= 1 && n <= 3 ? n - 1 : 1]; // 預設 2：#84968B
  } catch {
    return TRAY_OPTIONS[1];
  }
}

/** 草皮貼圖的色彩倍率（線性），讓畫面上的草皮落在原草皮與底盤的中間色 */
const TURF_TINT: [number, number, number] = [1.39, 1.14, 1.02];

/** key：PRD A 材質原色（sRGB hex） */
const RULES: Record<number, MatRule> = {
  // 牆面 → 暖米白、高粗糙度、細微紋理
  0xeae1b8: { color: 0xf1e6cf, roughness: 0.92, kind: 'plasterWhite' }, // 奶油色牆：素面，不加深淺斑紋
  0xeae1b9: { color: 0xf1e6cf, roughness: 0.92, emissive: 0x504530, kind: 'plasterWhite' }, // 東、西牆室內面（背光）：補一點亮度，和南牆同色
  0xeaeef1: { color: 0xe9f2fb, roughness: 0.9, kind: 'plasterWhite' }, // 陽台牆：冷白
  0xeaeef0: { color: 0xeef0ee, roughness: 0.9, kind: 'plasterWhite' }, // 白牆：維持原本的白色，只加細微粗糙度
  0xebe8e0: { color: 0xf2ece2, roughness: 0.7 }, // 冷氣機身
  // 木作 → 往木質棕靠攏、0.6–0.8
  0xc7a882: { color: 0xb38f69, roughness: 0.7, kind: 'woodBoard' }, // 層板：只加明顯木紋，整體色調維持原本木色
  0xb18d62: { color: 0x9c7a57, roughness: 0.68, kind: 'wood' },
  0x73523a: { color: 0x6e5039, roughness: 0.78, kind: 'wood' },
  0xe3cfa9: { color: 0xd6bf98, roughness: 0.66, kind: 'wood' }, // 保溫箱木殼
  0xd6be94: { color: 0xc8ad85, roughness: 0.72, kind: 'wood' },
  // 樹枝站架底板、鹿角蕨背板 → 跟層架同一種木板顏色
  0x564d44: { color: 0xb38f69, roughness: 0.7, kind: 'woodBoard' },
  0x8a5e3b: { color: 0xb38f69, roughness: 0.7, kind: 'woodBoard' },
  // 金屬籠具 → 金屬感 0.9、柔和反射
  0xcfd6db: { color: 0xd3d6d8, roughness: 0.44, metalness: 0.9 },
  0xbac2c7: { color: 0xc4c8ca, roughness: 0.46, metalness: 0.9 },
  0xd9dde0: { roughness: 0.42, metalness: 0.9 },
  0x6b757d: { roughness: 0.42, metalness: 0.9 },
  // 玻璃／壓克力 → 淡青灰、反射曙光
  0xc2d5d8: { color: 0xc6d6d6, roughness: 0.08, metalness: 0, kind: 'glass' },
  0xdcf1f7: { color: 0xd2e2e2, roughness: 0.06, metalness: 0, kind: 'glass' },
  // 深色材質 → 炭黑系，避免死黑
  0x1c1e21: { color: 0x22221f, roughness: 0.8 },
  0x222528: { color: 0x262624, roughness: 0.5 },
  0x35393e: { color: 0x34342f },
  // 汽車大燈 → 稍深的黃色
  0xfff8dc: { color: 0xffe08a, emissive: 0xffbf3a },
  // 鳥籠底盤（原墨綠）→ 使用者指定的淡草綠：淺墨綠：畫面上約 #6E8276（松針灰調、明度約 51%），霧面
  0x456b5b: { color: trayColor(), roughness: 0.7 },
};

/** 植栽：降飽和、往橄欖綠偏，加一點透光感（輕微自發光模擬背光） */
function oliveShift(mat: THREE.MeshStandardMaterial) {
  const hsl = { h: 0, s: 0, l: 0 };
  mat.color.getHSL(hsl);
  // 只處理綠色系（色相 0.2–0.42，有一定飽和度）
  if (hsl.h < 0.2 || hsl.h > 0.42 || hsl.s < 0.25) return false;
  mat.color.setHSL(hsl.h * 0.92 + 0.22 * 0.08, hsl.s * 0.62, hsl.l * 0.95);
  mat.roughness = Math.max(mat.roughness, 0.8);
  mat.metalness = 0;
  mat.emissive.copy(mat.color).multiplyScalar(0.06);
  return true;
}

export function applySkinBMaterials(root: THREE.Object3D, renderer: THREE.WebGLRenderer) {
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const plasterRough = createPlasterRoughness(aniso);
  const plasterTint = createPlasterTint(aniso);
  const woodGrain = createWoodGrain(aniso);
  const woodBoard = createWoodBoardColor(aniso);
  const created = [plasterRough, plasterTint, woodGrain, woodBoard.texture];
  const seen = new Set<THREE.Material>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      const mat = m as THREE.MeshStandardMaterial;

      // 人工草皮（門口地墊、電腦層架）：取原本草皮與底盤顏色的中間色
      if (mat.map && mat.color.getHex() === 0xffffff && Math.abs(mat.roughness - 0.94) < 1e-6) {
        mat.color.setRGB(TURF_TINT[0], TURF_TINT[1], TURF_TINT[2], THREE.LinearSRGBColorSpace);
        continue;
      }

      // 帶原有貼圖的牆（白磚、陽台波浪牆）：保留圖案，只加粗糙度變化、微調色溫
      if (mat.map && (mat.map.image as HTMLCanvasElement | undefined)) {
        if (mat.roughness >= 0.78 && mat.roughness <= 0.84 && !mat.transparent) {
          mat.color.setHex(0xfbf3e9);
          mat.roughness = 0.9;
          mat.roughnessMap = plasterRough;
          mat.needsUpdate = true;
        }
        continue;
      }

      const rule = RULES[mat.color.getHex()];
      if (rule) {
        if (rule.color !== undefined) mat.color.setHex(rule.color);
        if (rule.roughness !== undefined) mat.roughness = rule.roughness;
        if (rule.metalness !== undefined) mat.metalness = rule.metalness;
        if (rule.emissive !== undefined) mat.emissive.setHex(rule.emissive);
        if (rule.opacity !== undefined) {
          mat.transparent = true;
          mat.opacity = rule.opacity;
        }
        if (rule.kind === 'plaster') {
          mat.roughnessMap = plasterRough;
          mat.map = plasterTint;
          mat.bumpMap = plasterRough;
          mat.bumpScale = 0.4;
        } else if (rule.kind === 'plasterWhite') {
          mat.roughnessMap = plasterRough;
          mat.bumpMap = plasterRough;
          mat.bumpScale = 0.4;
        } else if (rule.kind === 'wood') {
          mat.roughnessMap = woodGrain;
          mat.bumpMap = woodGrain;
          mat.bumpScale = 0.6;
        } else if (rule.kind === 'woodBoard') {
          mat.map = woodBoard.texture;
          mat.color.setRGB(mat.color.r / woodBoard.mean[0], mat.color.g / woodBoard.mean[1], mat.color.b / woodBoard.mean[2]);
          mat.roughnessMap = woodGrain;
          mat.bumpMap = woodGrain;
          mat.bumpScale = 0.5;
        } else if (rule.kind === 'glass') {
          mat.envMapIntensity = 1.6;
        }
        mat.needsUpdate = true;
        continue;
      }

      if (oliveShift(mat)) continue;

      // 其他材質：避免塑膠感——過度光滑的非金屬表面稍微提高粗糙度
      if (!mat.transparent && mat.metalness < 0.3 && mat.roughness < 0.45 && mat.emissiveIntensity < 0.5) {
        mat.roughness = 0.45;
      }
    }
  });

  return () => created.forEach((t) => t.dispose());
}

// ---------- 後製：輕微 Bloom、暖色 LUT、降藍、陰影帶綠、暗角、顆粒 ----------

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrain: { value: 0.022 },
    uVignette: { value: 0.16 },
    uLift: { value: 0.32 }, // 暗部實測約 +25%
    uResolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uLift;
    uniform vec2 uResolution;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = src.rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // 降低藍色飽和度（只壓偏藍的像素）
      float blueness = clamp((c.b - max(c.r, c.g)) * 3.0, 0.0, 1.0);
      c = mix(c, vec3(luma), blueness * 0.35);
      // 暖色調：亮部偏淡橘
      c *= mix(vec3(1.0), vec3(1.035, 1.005, 0.955), smoothstep(0.25, 0.9, luma));
      // 陰影帶輕微綠色
      float shadow = 1.0 - smoothstep(0.0, 0.42, luma);
      c += vec3(-0.006, 0.012, -0.004) * shadow;
      // 中等對比
      c = (c - 0.5) * 1.05 + 0.5;
      // 暗部提亮：越暗的地方提得越多（最暗處約 +25%），亮部不變
      float l2 = dot(max(c, 0.0), vec3(0.2126, 0.7152, 0.0722));
      float darkW = 1.0 - smoothstep(0.2, 0.72, l2);
      c = c * (1.0 + uLift * darkW) + 0.012 * uLift * darkW;
      // 輕微暗角
      vec2 d = vUv - 0.5;
      d.x *= uResolution.x / max(1.0, uResolution.y);
      c *= 1.0 - uVignette * smoothstep(0.35, 0.95, length(d));
      // 極輕微膠片顆粒
      c += (hash(vUv * uResolution + fract(uTime) * 91.7) - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
    }
  `,
};

/**
 * 山丘上的晨光朦朧：一個包住整個可操作視角範圍的空氣層，
 * 視線穿過越長越霧，帶暖色。固定在世界座標，不隨視角移動；不新增任何物件。
 * 強度為先前丁達爾光束的約 25%，邊界有 2.5 公尺的柔和過渡。
 */
const ModelHazeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uInvProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    // 涵蓋整個可操作視角的山丘範圍（平移範圍＋最遠縮放距離）
    uBoxMin: { value: new THREE.Vector3(-17, -0.5, -15) },
    uBoxMax: { value: new THREE.Vector3(18, 3.5, 19) },
    uStrength: { value: 0.035 }, // 朦朧感再減半
    // 遠景（天空、遠山、城市：深度 = 1）改用 A 版曝光 0.97，大樓顏色跟 A 版一樣清楚
    tDepth: { value: null as THREE.Texture | null },
    uBackdropScale: { value: 0.97 / SKIN_B_EXPOSURE },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform mat4 uInvProj;
    uniform mat4 uCamWorld;
    uniform vec3 uCamPos;
    uniform vec3 uBoxMin;
    uniform vec3 uBoxMax;
    uniform float uStrength;
    uniform sampler2D tDepth;
    uniform float uBackdropScale;
    varying vec2 vUv;
    const float FEATHER = 2.5; // 朦朧與正常畫面的過渡距離（公尺）
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float isFar = step(0.99999, texture2D(tDepth, vUv).r);
      base.rgb *= mix(1.0, uBackdropScale, isFar);
      vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
      vec3 rd = normalize((uCamWorld * vec4(vp.xyz / vp.w, 0.0)).xyz);
      // 外擴 FEATHER 公尺的柔邊範圍，在範圍內取樣，密度從模型邊界往外慢慢淡出
      vec3 bmin = uBoxMin - vec3(FEATHER);
      vec3 bmax = uBoxMax + vec3(FEATHER);
      vec3 inv = 1.0 / (rd + vec3(1e-6));
      vec3 ta = (bmin - uCamPos) * inv;
      vec3 tb = (bmax - uCamPos) * inv;
      vec3 tmn = min(ta, tb);
      vec3 tmx = max(ta, tb);
      float t0 = max(max(max(tmn.x, tmn.y), tmn.z), 0.0);
      float t1 = min(min(tmx.x, tmx.y), tmx.z);
      float acc = 0.0;
      if (t1 > t0) {
        const int N = 12; // 12 步已足夠平滑，比 24 步省一半運算
        float dt = (t1 - t0) / float(N);
        for (int i = 0; i < N; i++) {
          vec3 p = uCamPos + rd * (t0 + (float(i) + 0.5) * dt);
          vec3 out3 = max(max(uBoxMin - p, p - uBoxMax), 0.0); // 在模型範圍內為 0，往外遞增
          float edge = 1.0 - smoothstep(0.0, FEATHER, length(out3));
          acc += edge * dt;
        }
      }
      float amount = uStrength * (1.0 - exp(-acc / 3.0));
      gl_FragColor = vec4(base.rgb + amount * vec3(1.0, 0.82, 0.6), base.a);
    }
  `,
};

export interface SkinBPipeline {
  render: (elapsedSec: number) => void;
  setSize: (w: number, h: number) => void;
  setSelected: (objects: THREE.Object3D[]) => void;
  dispose: () => void;
}

export function createSkinBPipeline(opts: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  isMobile: boolean;
}): SkinBPipeline {
  const { renderer, scene, camera, isMobile } = opts;
  const size = new THREE.Vector2(opts.width, opts.height);
  // MSAA 的 HDR 緩衝，保留原本的抗鋸齒
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: isMobile ? 0 : 4,
    depthTexture: new THREE.DepthTexture(size.x, size.y),
  });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(size.x, size.y);

  composer.addPass(new RenderPass(scene, camera));

  // 選取光暈：淡橘描邊（只在有選取物件時啟用）
  const outline = new OutlinePass(size.clone(), scene, camera, []);
  outline.visibleEdgeColor.setHex(SKIN_B.paleOrange);
  outline.hiddenEdgeColor.setHex(0x8a5a2e);
  outline.edgeStrength = 3.2;
  outline.edgeGlow = 0.7;
  outline.edgeThickness = 1.6;
  outline.pulsePeriod = 0;
  outline.enabled = false;
  composer.addPass(outline);

  // 輕微 Bloom：門檻高，只讓燈與強反光發光
  const bloom = new UnrealBloomPass(size.clone(), 0.05, 0.4, 0.92); // 反光光暈再減半
  bloom.enabled = true; // 手機也開，讓曙光反光一致（效能於驗收階段實測）
  composer.addPass(bloom);

  const haze = new ShaderPass(ModelHazeShader);
  composer.addPass(haze);

  composer.addPass(new OutputPass());

  // 抗鋸齒補強：動態降畫質（解析度倍率往下調）或手機沒有 MSAA 時，加一道 FXAA 把邊緣鋸齒抹平；
  // 放在顆粒雜訊之前，避免把顆粒也抹糊。最高畫質時關閉，不多花效能。
  const initialPixelRatio = renderer.getPixelRatio();
  const fxaa = new FXAAPass();
  const updateFxaa = () => {
    // 手機在 2 倍以上解析度時不加 FXAA（FXAA 會讓畫面略糊），降下來才補上
    const ratio = renderer.getPixelRatio();
    fxaa.enabled = ratio < initialPixelRatio || (isMobile && ratio < 2);
  };
  updateFxaa();
  composer.addPass(fxaa);

  const grade = new ShaderPass(GradeShader);
  grade.uniforms.uGrain.value = isMobile ? 0 : 0.022;
  grade.uniforms.uResolution.value.copy(size);
  composer.addPass(grade);

  return {
    render(elapsedSec) {
      grade.uniforms.uTime.value = elapsedSec;
      camera.updateMatrixWorld();
      haze.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      haze.uniforms.uCamWorld.value.copy(camera.matrixWorld);
      haze.uniforms.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      // RenderPass 畫進當下的 readBuffer；朦朧 pass 讀它（寫到另一個 buffer），用它的深度判斷遠景，不會形成讀寫循環
      haze.uniforms.tDepth.value = composer.readBuffer.depthTexture;
      composer.render();
    },
    setSize(w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      updateFxaa();
      size.set(w, h);
      grade.uniforms.uResolution.value.set(w, h);
    },
    setSelected(objects) {
      outline.selectedObjects = objects;
      outline.enabled = objects.length > 0;
    },
    dispose() {
      composer.dispose();
      outline.dispose();
      bloom.dispose();
      fxaa.dispose();
      rt.dispose();
    },
  };
}

/** 依 PRD A 原本的 interactiveObjectId 標記，找出某個可點擊物件的所有網格（不改任何標記） */
export function collectInteractiveMeshes(root: THREE.Object3D, id: string | null): THREE.Object3D[] {
  if (!id) return [];
  const out: THREE.Object3D[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.userData.interactiveObjectId === id && o.visible) out.push(o);
  });
  return out;
}
