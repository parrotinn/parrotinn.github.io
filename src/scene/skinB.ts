/**
 * PRD B 視覺皮膚：清晨曙光、擬真 PBR、電影調色。
 *
 * 只調整「視覺層」：材質參數（顏色／粗糙度／金屬感／細微紋理）、光源、環境反射、霧、後製、選取光暈。
 * 不新增、不移除、不移動任何物件，也不修改幾何、UV、法線或階層。
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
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
export const SKIN_B_VISUAL_SUN = { bearing: 90, elevation: 12 }; // 平面圖正東、仰角 12°（首頁畫面外右側）
/** 丁達爾光束要射向的位置：陽台門口反光處（世界座標） */
export const SKIN_B_RAY_TARGET: [number, number, number] = [2.4, 0.3, 0.5];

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
  keyLight.shadow.intensity = 0.9; // 陰影保留細節，避免死黑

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

// ---------- 材質對照（依 PRD A 原始顏色辨認，只改參數） ----------

type MatRule = {
  color?: number;
  roughness?: number;
  metalness?: number;
  kind?: 'plaster' | 'wood' | 'glass';
};

/** key：PRD A 材質原色（sRGB hex） */
const RULES: Record<number, MatRule> = {
  // 牆面 → 暖米白、高粗糙度、細微紋理
  0xeae1b8: { color: 0xf1e6cf, roughness: 0.92, kind: 'plaster' }, // 奶油色牆（保留偏黃辨識）
  0xeaeef0: { color: 0xf5efe6, roughness: 0.9, kind: 'plaster' }, // 白牆
  0xebe8e0: { color: 0xf2ece2, roughness: 0.7 }, // 冷氣機身
  // 木作 → 往木質棕靠攏、0.6–0.8
  0xc7a882: { color: 0xb38f69, roughness: 0.7, kind: 'wood' },
  0xb18d62: { color: 0x9c7a57, roughness: 0.68, kind: 'wood' },
  0x73523a: { color: 0x6e5039, roughness: 0.78, kind: 'wood' },
  0xe3cfa9: { color: 0xd6bf98, roughness: 0.66, kind: 'wood' }, // 保溫箱木殼
  0xd6be94: { color: 0xc8ad85, roughness: 0.72, kind: 'wood' },
  // 金屬籠具 → 金屬感 0.9、柔和反射
  0xcfd6db: { color: 0xd3d6d8, roughness: 0.32, metalness: 0.9 },
  0xbac2c7: { color: 0xc4c8ca, roughness: 0.34, metalness: 0.9 },
  0xd9dde0: { roughness: 0.3, metalness: 0.9 },
  0x6b757d: { roughness: 0.3, metalness: 0.9 },
  // 玻璃／壓克力 → 淡青灰、反射曙光
  0xc2d5d8: { color: 0xc6d6d6, roughness: 0.08, metalness: 0, kind: 'glass' },
  0xdcf1f7: { color: 0xd2e2e2, roughness: 0.06, metalness: 0, kind: 'glass' },
  // 深色材質 → 炭黑系，避免死黑
  0x1c1e21: { color: 0x22221f, roughness: 0.8 },
  0x222528: { color: 0x262624, roughness: 0.5 },
  0x35393e: { color: 0x34342f },
  // 鳥籠底盤（原墨綠）→ 使用者指定的淡草綠：材質 #5C9C62，經燈光與調色後畫面上約 #82AA6C，霧面
  0x456b5b: { color: 0x5c9c62, roughness: 0.7 },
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
  const created = [plasterRough, plasterTint, woodGrain];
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
        if (rule.kind === 'plaster') {
          mat.roughnessMap = plasterRough;
          mat.map = plasterTint;
          mat.bumpMap = plasterRough;
          mat.bumpScale = 0.4;
        } else if (rule.kind === 'wood') {
          mat.roughnessMap = woodGrain;
          mat.bumpMap = woodGrain;
          mat.bumpScale = 0.6;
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
 * 輕微丁達爾效應：從太陽在畫面上的位置散出柔和、不規則的光束，淡淡疊在空氣中。
 * 不取樣畫面亮部（避免反光被拖成條紋），也不新增任何 3D 物件。
 */
const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uInvProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uTarget: { value: new THREE.Vector3() },
    uStrength: { value: 0.9 },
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
    uniform vec3 uSunDir;
    uniform vec3 uTarget;
    uniform float uStrength;
    varying vec2 vUv;
    const float SHAFT_LEN = 10.0;   // 光柱從反光處往太陽方向延伸的長度（公尺）
    const float HALF_W = 2.2;      // 水平半寬
    const float HALF_H = 1.8;      // 垂直半高
    float density(vec3 p, vec3 e1, vec3 e2) {
      vec3 v = p - uTarget;
      float along = dot(v, uSunDir);              // 往太陽方向為正
      float u = dot(v, e1);                        // 水平橫向
      float w = dot(v, e2);                        // 垂直橫向
      float shape = (1.0 - smoothstep(HALF_W * 0.5, HALF_W, abs(u)))
                  * (1.0 - smoothstep(HALF_H * 0.4, HALF_H, abs(w)));
      // 3～4 道寬光束，間距不規則
      // 4 根與陽光平行的柔邊光柱（固定在世界座標，從任何角度看都是直的）
      vec2 q = vec2(u, w);
      float beams = 0.0;
      beams += 1.00 * exp(-dot(q - vec2(-1.25, 0.95), q - vec2(-1.25, 0.95)) / 0.10);
      beams += 0.80 * exp(-dot(q - vec2(0.15, 1.35), q - vec2(0.15, 1.35)) / 0.14);
      beams += 0.90 * exp(-dot(q - vec2(1.05, 0.30), q - vec2(1.05, 0.30)) / 0.09);
      beams += 0.70 * exp(-dot(q - vec2(-0.35, -0.05), q - vec2(-0.35, -0.05)) / 0.12);
      // 靠近反光處最亮，往太陽方向漸淡；過了反光處很快消失
      float fade = smoothstep(-0.6, 0.4, along) * (1.0 - smoothstep(SHAFT_LEN * 0.35, SHAFT_LEN, along));
      return shape * beams * fade;
    }
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      // 由畫面座標還原世界空間的視線
      vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
      vec3 rd = normalize((uCamWorld * vec4(vp.xyz / vp.w, 0.0)).xyz);
      vec3 e1 = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
      vec3 e2 = cross(e1, uSunDir);
      // 視線轉到光柱的區域座標（along, u, w），與光柱的長方體精確相交，取樣點只落在光柱內
      vec3 o = uCamPos - uTarget;
      vec3 lo = vec3(dot(o, uSunDir), dot(o, e1), dot(o, e2));
      vec3 ld = vec3(dot(rd, uSunDir), dot(rd, e1), dot(rd, e2));
      vec3 bmin = vec3(-0.6, -HALF_W, -HALF_H);
      vec3 bmax = vec3(SHAFT_LEN, HALF_W, HALF_H);
      vec3 inv = 1.0 / (ld + vec3(1e-6));
      vec3 ta = (bmin - lo) * inv;
      vec3 tb = (bmax - lo) * inv;
      vec3 tmn = min(ta, tb);
      vec3 tmx = max(ta, tb);
      float t0 = max(max(max(tmn.x, tmn.y), tmn.z), 0.0);
      float t1 = min(min(tmx.x, tmx.y), tmx.z);
      float amount = 0.0;
      if (t1 > t0) {
        const int N = 40;
        float dt = (t1 - t0) / float(N);
        float acc = 0.0;
        for (int i = 0; i < N; i++) {
          acc += density(uCamPos + rd * (t0 + (float(i) + 0.5) * dt), e1, e2) * dt;
        }
        // 柔性飽和：順著光柱看時不會累積成一團亮斑
        amount = uStrength * 0.2 * (1.0 - exp(-5.0 * acc / (2.0 * HALF_W)));
      }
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
  const bloom = new UnrealBloomPass(size.clone(), 0.1, 0.4, 0.92); // 光暈強度比初版 -45%
  bloom.enabled = true; // 手機也開，讓曙光反光一致（效能於驗收階段實測）
  composer.addPass(bloom);

  const rays = new ShaderPass(GodRaysShader);
  composer.addPass(rays);
  // 丁達爾光柱固定在模型的世界座標上（不隨視角移動）
  rays.uniforms.uSunDir.value.copy(bearingToVector(SKIN_B_VISUAL_SUN.bearing, SKIN_B_VISUAL_SUN.elevation));
  rays.uniforms.uTarget.value.set(...SKIN_B_RAY_TARGET);

  composer.addPass(new OutputPass());

  const grade = new ShaderPass(GradeShader);
  grade.uniforms.uGrain.value = isMobile ? 0 : 0.022;
  grade.uniforms.uResolution.value.copy(size);
  composer.addPass(grade);

  return {
    render(elapsedSec) {
      grade.uniforms.uTime.value = elapsedSec;
      camera.updateMatrixWorld();
      rays.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
      rays.uniforms.uCamWorld.value.copy(camera.matrixWorld);
      rays.uniforms.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
      composer.render();
    },
    setSize(w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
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
