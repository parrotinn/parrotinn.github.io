import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { LIGHTS, NODES, NODE_BY_ID, arrowBearing, bearingBetween, type Light, type TourNode } from './tourGraph';

/**
 * 3D導覽：第一人稱街景漫遊（三樓住宿空間＋陽台多功能空間）
 * - 每個定點是一張 360° 全景（由實拍照片依拍攝方向投影組成，未拍到的範圍以模糊渲染補滿）
 * - 地面半透明箭頭：前進／後退到相鄰定點
 * - 拖曳（手機單指）環視；不能縮放、不能自由移動
 * - 住宿空間：白天／晚上／獨立小夜燈／半夜（目前只拍了白天）；陽台：多功能陽台／雙包廂放風／大包廂放風
 * - 全景由 iPhone 1x（主）＋0.5x（補上下與缺角）環景照片投影而成，未拍到的範圍以模糊渲染補滿
 */

type Curtain = 'multi' | 'dual' | 'big';

const CURTAINS: { id: Curtain; label: string; space: string }[] = [
  { id: 'multi', label: '多功能陽台', space: '陽台多功能空間' },
  { id: 'dual', label: '雙包廂放風', space: '雙包廂放風空間' },
  { id: 'big', label: '大包廂放風', space: '大包廂放風空間' },
];

// 住宿空間已拍：白天、晚上（晚上為拍攝輔助網頁的 0.5x 照片）；陽台三種配置為白天。其他燈光尚未拍攝，先顯示白天並提示
const SHOT_LIGHTS: Light[] = ['day', 'evening'];

// 住宿空間依燈光；陽台依布簾配置
const panoUrl = (node: TourNode, light: Light, curtain: Curtain) =>
  node.space === 'balcony'
    ? `${import.meta.env.BASE_URL}tour/${node.id}_${curtain}.jpg`
    : `${import.meta.env.BASE_URL}tour/${node.id}_${SHOT_LIGHTS.includes(light) ? light : 'day'}.jpg`;

/** 某停留點的地面箭頭：每個相連的停留點一個；方向太接近時左右分開，才點得到 */
// 實景照片中實際可走的缺口方向（度）：依照片裡層架、推車、樹枝、側門的位置校正，覆蓋平面圖推算值
const PHOTO_ARROW: Record<string, number> = {
  'c1>a1': 15, // B 層架與推車之間
  'a1>c1': 195,
  'c6>a6': 15, // 中島籠與 F 樹枝之間
  'a6>c6': 185,
  'a6>a7': 78, // 東側落地門（門口開著的那一扇，不是旁邊的固定玻璃）
  'a7>a6': 260,
};

function arrowsFor(id: string): { bearing: number; target: string }[] {
  const here = NODE_BY_ID.get(id)!;
  const arrows = here.links.map((t) => ({
    bearing: PHOTO_ARROW[`${id}>${t}`] ?? arrowBearing(here, NODE_BY_ID.get(t)!),
    target: t,
  }));
  for (let i = 0; i < arrows.length; i++) {
    for (let j = i + 1; j < arrows.length; j++) {
      const diff = ((arrows[j].bearing - arrows[i].bearing + 540) % 360) - 180;
      if (Math.abs(diff) < 45) {
        const mid = arrows[i].bearing + diff / 2;
        const half = (diff >= 0 ? 45 : -45) / 2;
        arrows[i].bearing = mid - half;
        arrows[j].bearing = mid + half;
      }
    }
  }
  return arrows;
}

const EYE_HEIGHT = 1.65; // 鏡頭高度約成人站立視線
// 垂直視角：75° 廣角會讓畫面兩側明顯拉扯、照片放大後變糊；64° 接近手機原生視角
const FOV = 64;
// 全景照片實際拍到的垂直範圍約水平線 ±47°，再往上下是模糊補色
const PHOTO_HALF_SPAN = 47;
const ARROW_DIST = 2.6;
const FADE_MS = 700;

export function StreetViewTour() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [nodeId, setNodeId] = useState('c1');
  const [light, setLight] = useState<Light>('day');
  const [curtain, setCurtain] = useState<Curtain>('multi');
  const apiRef = useRef<{
    show: (url: string, opts?: { travelBearing?: number }) => void;
    setArrows: (arrows: { bearing: number; target: string }[]) => void;
  } | null>(null);
  const onArrowRef = useRef<(target: string) => void>(() => {});

  const node = NODE_BY_ID.get(nodeId)!;

  // ---- 建立 three.js 場景（只建立一次，切換燈光／布簾／定點都只換貼圖） ----
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.cursor = 'grab';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const loader = new THREE.TextureLoader();
    const cache = new Map<string, Promise<THREE.Texture>>();
    const load = (url: string) => {
      let p = cache.get(url);
      if (!p) {
        p = loader.loadAsync(url).then((t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = maxAniso; // 俯仰時地板與天花板的斜向細節保持清楚
          return t;
        });
        cache.set(url, p);
      }
      return p;
    };

    // 兩層全景球：上層淡入新畫面，下層保留舊畫面，避免黑屏／白屏
    const sphereGeo = new THREE.SphereGeometry(50, 128, 64) // 分段加倍：直線（層架、門框）不再折彎;
    sphereGeo.scale(-1, 1, 1);
    const makeLayer = (order: number) => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.rotation.y = Math.PI / 2; // 讓全景圖左緣（北方）對準 -Z
      mesh.renderOrder = order;
      scene.add(mesh);
      return mesh;
    };
    let back = makeLayer(0);
    let front = makeLayer(1);

    // 視角（羅盤方位、俯仰角）
    let yaw = 90; // 從入口 C1 面向東（南側走道）
    let pitch = -6;
    let fadeStart = 0;
    let fading = false;
    let fovFrom = FOV;
    // 俯仰上限：畫面上下緣最多只超出實拍範圍 3°，避免整片拉進模糊區
    const pitchLimit = () => Math.max(0, PHOTO_HALF_SPAN + 3 - camera.fov / 2);

    const applyCamera = () => {
      const b = THREE.MathUtils.degToRad(yaw);
      const p = THREE.MathUtils.degToRad(pitch);
      camera.position.set(0, 0, 0);
      camera.lookAt(Math.sin(b) * Math.cos(p), Math.sin(p), -Math.cos(b) * Math.cos(p));
    };

    // 地面箭頭（白色半透明、貼在地板上，指向相鄰定點）
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.42);
    arrowShape.lineTo(0.34, 0.02);
    arrowShape.lineTo(0.16, 0.02);
    arrowShape.lineTo(0.16, -0.34);
    arrowShape.lineTo(-0.16, -0.34);
    arrowShape.lineTo(-0.16, 0.02);
    arrowShape.lineTo(-0.34, 0.02);
    arrowShape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(arrowShape);
    arrowGeo.rotateX(-Math.PI / 2); // 平躺在地面，箭頭尖端朝 -Z
    const arrowGroup = new THREE.Group();
    scene.add(arrowGroup);
    let arrowMeshes: THREE.Mesh[] = [];

    const setArrows = (arrows: { bearing: number; target: string }[]) => {
      arrowMeshes.forEach((m) => {
        arrowGroup.remove(m);
        (m.material as THREE.Material).dispose();
      });
      arrowMeshes = arrows.map(({ bearing, target }) => {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.55,
          depthTest: false,
        });
        const m = new THREE.Mesh(arrowGeo, mat);
        const b = THREE.MathUtils.degToRad(bearing);
        m.position.set(Math.sin(b) * ARROW_DIST, -EYE_HEIGHT, -Math.cos(b) * ARROW_DIST);
        m.rotation.y = -b;
        m.renderOrder = 10;
        m.userData.target = target;
        m.userData.bearing = bearing;
        arrowGroup.add(m);
        return m;
      });
    };

    const show = (url: string, opts?: { travelBearing?: number }) => {
      void load(url).then((tex) => {
        // 舊的上層變成下層，新的貼圖放上層淡入
        const tmp = back;
        back = front;
        front = tmp;
        back.renderOrder = 0;
        front.renderOrder = 1;
        (back.material as THREE.MeshBasicMaterial).opacity = 1;
        const mat = front.material as THREE.MeshBasicMaterial;
        mat.map = tex;
        mat.needsUpdate = true;
        mat.opacity = 0;
        fadeStart = performance.now();
        fading = true;
        if (opts?.travelBearing !== undefined) {
          // 換定點：往前「走」的感覺（視角收窄後回復），並轉向行進方向
          fovFrom = 58;
          yaw = opts.travelBearing;
          pitch = -6;
        } else {
          fovFrom = camera.fov;
        }
      });
    };
    apiRef.current = { show, setArrows };

    // 拖曳環視（滑鼠左鍵／手機單指）；不提供縮放
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let downX = 0;
    let downY = 0;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = downX = e.clientX;
      lastY = downY = e.clientY;
      renderer.domElement.setPointerCapture(e.pointerId);
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const k = camera.fov / Math.max(1, renderer.domElement.clientHeight);
      yaw -= (e.clientX - lastX) * k;
      pitch = THREE.MathUtils.clamp(pitch + (e.clientY - lastY) * k, -pitchLimit(), pitchLimit());
      lastX = e.clientX;
      lastY = e.clientY;
    };
    let lastTap = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    const goForward = () => {
      let best: THREE.Mesh | null = null;
      let bestDiff = 60;
      for (const m of arrowMeshes) {
        const diff = Math.abs(((((m.userData.bearing as number) - yaw) % 360) + 540) % 360 - 180);
        if (diff <= bestDiff) {
          bestDiff = diff;
          best = m;
        }
      }
      if (best) onArrowRef.current(best.userData.target as string);
    };
    const onUp = (e: PointerEvent) => {
      dragging = false;
      renderer.domElement.style.cursor = 'grab';
      // 幾乎沒拖動 → 視為點擊，檢查是否點到地面箭頭
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
        const r = renderer.domElement.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const hit = raycaster.intersectObjects(arrowMeshes, false)[0];
        if (hit) {
          onArrowRef.current(hit.object.userData.target as string);
          lastTap = 0;
          return;
        }
        // 點畫面兩下（300ms 內、位置相近）＝往前走：走向最接近目前視線方向的箭頭（±60° 內）
        const now = performance.now();
        if (now - lastTap < 300 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 40) {
          lastTap = 0;
          goForward();
        } else {
          lastTap = now;
          lastTapX = e.clientX;
          lastTapY = e.clientY;
        }
      }
    };
    const onWheel = (e: WheelEvent) => e.preventDefault(); // 禁止滾輪縮放
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointercancel', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resize = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();

    let raf = 0;
    const tick = () => {
      if (fading) {
        const t = Math.min(1, (performance.now() - fadeStart) / FADE_MS);
        const ease = t * t * (3 - 2 * t);
        (front.material as THREE.MeshBasicMaterial).opacity = ease;
        camera.fov = fovFrom + (FOV - fovFrom) * ease;
        camera.updateProjectionMatrix();
        if (t >= 1) {
          fading = false;
          (back.material as THREE.MeshBasicMaterial).opacity = 0;
        }
      }
      // 箭頭隨視角略為呼吸閃爍，提示可以點
      arrowMeshes.forEach((m) => {
        (m.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(performance.now() / 500) * 0.08;
      });
      applyCamera();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // 預先載入住宿空間的白天全景，換定點時不需等待
    NODES.filter((n) => n.space === 'room').forEach((n) => void load(panoUrl(n, 'day', 'multi')));

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointercancel', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      cache.forEach((p) => void p.then((t) => t.dispose()));
      sphereGeo.dispose();
      arrowGeo.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      apiRef.current = null;
    };
  }, []);

  // ---- 箭頭：只連到有實際通道的停留點 ----
  useEffect(() => {
    apiRef.current?.setArrows(arrowsFor(nodeId));
  }, [nodeId]);

  // ---- 顯示目前停留點＋燈光（住宿空間）／布簾配置（陽台）的全景 ----
  const travelRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    apiRef.current?.show(panoUrl(node, light, curtain), { travelBearing: travelRef.current });
    travelRef.current = undefined;
  }, [node, light, curtain]);

  onArrowRef.current = (target: string) => {
    // 移動後一律維持行進方向（往東走就繼續面東），不自動轉向；走到底就看不到箭頭，需自己轉身
    travelRef.current = bearingBetween(node, NODE_BY_ID.get(target)!);
    setNodeId(target);
  };

  const inBalcony = node.space === 'balcony';
  const notShot = !inBalcony && !SHOT_LIGHTS.includes(light);
  const lightLabel = LIGHTS.find((l) => l.id === light)!.label;

  return (
    <div
      data-no-swipe
      className="relative h-[70vh] min-h-[420px] w-full overflow-hidden rounded-2xl border border-[#28221B]/12 bg-[#2a2622]"
    >
      <div ref={mountRef} className="absolute inset-0" />

      {/* 左上：目前位置 */}
      <div className={`pointer-events-none absolute left-3 rounded-xl bg-black/45 top-14 sm:top-3 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm`}>
        {inBalcony ? CURTAINS.find((c) => c.id === curtain)!.space : '住宿空間'}・{node.name}
      </div>

      {/* 右上：住宿空間切換燈光；陽台切換布簾配置 */}
      <div className="absolute left-3 right-3 top-3 flex flex-wrap justify-end gap-1.5 sm:left-auto">
        {inBalcony
          ? CURTAINS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCurtain(c.id)}
                className={`min-h-9 whitespace-nowrap rounded-lg px-3 text-xs font-semibold backdrop-blur-sm transition-colors ${
                  curtain === c.id ? 'bg-white text-[#28221B] shadow' : 'bg-black/40 text-white hover:bg-black/55'
                }`}
              >
                {c.label}
              </button>
            ))
          : LIGHTS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLight(l.id)}
                className={`min-h-9 rounded-lg px-3 text-xs font-semibold backdrop-blur-sm transition-colors ${
                  light === l.id ? 'bg-white text-[#28221B] shadow' : 'bg-black/40 text-white hover:bg-black/55'
                }`}
              >
                {l.label}
              </button>
            ))}
      </div>

      {/* 說明：模糊區域＝待補拍 */}
      <div className="pointer-events-none absolute bottom-3 left-3 max-w-[70%] rounded-lg bg-black/40 px-2.5 py-1.5 text-xs leading-4 text-white/85 sm:max-w-xs">
        {notShot
          ? `「${lightLabel}」環景尚未拍攝，目前顯示白天`
          : '拖曳環視・點箭頭或點兩下畫面前進・模糊區域為未拍到的範圍'}
      </div>

    </div>
  );
}
