import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FLOOR_DIMS } from '../data/initialData';
import { buildParrotInnScene, type BuiltParrotInnScene } from '../scene/parrotInnScene';
import { LIGHTS, NODES, NODE_BY_ID, arrowBearing, bearingBetween, type Light } from './tourGraph';

/**
 * 3D導覽（室內模型版）：用首頁的 3D 模型做第一人稱漫遊
 * - 停留點與實景照片版相同；點地面箭頭會「真的走過去」（鏡頭平移），走完維持行進方向
 * - 拖曳環視、不能縮放；四種燈光用模型燈光模擬
 */

const { halfW, halfD, floorThickness, wallHeight, totalWidth, depth } = FLOOR_DIMS;
const EYE_Y = floorThickness + 1.6; // 成人站立視線
const WALK_MS = 1100;
const ARROW_DIST = 2.1;
const _rigPos = new THREE.Vector3();

/** 平面圖公分 → 模型世界座標（x 東、z 南） */
const worldOf = (id: string) => {
  const n = NODE_BY_ID.get(id)!;
  return new THREE.Vector3(n.x / 100 - halfW, EYE_Y, n.z / 100 - halfD);
};

function arrowsFor(id: string): { bearing: number; target: string }[] {
  const here = NODE_BY_ID.get(id)!;
  const arrows = here.links.map((t) => ({ bearing: arrowBearing(here, NODE_BY_ID.get(t)!), target: t }));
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

/** 各燈光模式的模型燈光設定 */
const LIGHT_RIG: Record<
  Light,
  { bg: number; exposure: number; env: number; hemi: number; sun: number; ceiling: number; night: number; color: number }
> = {
  day: { bg: 0xdfe8ee, exposure: 0.95, env: 1, hemi: 0.62, sun: 1.48, ceiling: 0, night: 0, color: 0xfff4e0 },
  evening: { bg: 0x1c2230, exposure: 1.0, env: 0.35, hemi: 0.12, sun: 0, ceiling: 5.5, night: 0, color: 0xffe2b8 },
  nightlight: { bg: 0x0c0f18, exposure: 1.1, env: 0.06, hemi: 0.03, sun: 0, ceiling: 0, night: 1.6, color: 0xffb871 },
  nightdim: { bg: 0x080a12, exposure: 1.0, env: 0.03, hemi: 0.02, sun: 0, ceiling: 0, night: 0.55, color: 0xff9f5a },
};

export function ModelWalkTour() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [nodeId, setNodeId] = useState('c1');
  const [light, setLight] = useState<Light>('day');
  const [failed, setFailed] = useState(false);
  const apiRef = useRef<{
    walkTo: (id: string) => void;
    setLight: (l: Light) => void;
  } | null>(null);
  const onArrowRef = useRef<(target: string) => void>(() => {});

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setFailed(true);
      return;
    }
    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = false; // 室內第一人稱不需要陰影，換取流暢度
    Object.assign(renderer.domElement.style, { display: 'block', width: '100%', height: '100%', touchAction: 'none', cursor: 'grab' });
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
    } catch {
      // 環境反射失敗時只靠燈光
    } finally {
      roomEnv.dispose();
      pmrem.dispose();
    }

    // 62°：75° 在 4.6 m 寬的室內會把兩側籠子拉得很變形
    const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 80);
    camera.position.copy(worldOf('c1'));

    // ---- 燈光 ----
    const hemi = new THREE.HemisphereLight(0xf8f0e4, 0x9b8464, 0.62) // 暖白天空光;
    const sun = new THREE.DirectionalLight(0xffe3b8, 1.48) // 主光略帶暖黃;
    sun.position.set(-7, 15, 10);
    const rim = new THREE.DirectionalLight(0xe6dccf, 0.55) // 輪廓光由冷藍改淡暖灰;
    rim.position.set(12, 8, -9);
    scene.add(hemi, sun, rim);
    // 晚上：天花板燈（住宿空間 3×2、陽台 2 盞）
    const ceilingLights: THREE.PointLight[] = [];
    for (const [x, z] of [
      [-3.6, -1.1], [-1.3, -1.1], [1.0, -1.1], [-3.6, 1.1], [-1.3, 1.1], [1.0, 1.1], [3.4, -1.2], [3.4, 1.2],
    ]) {
      const p = new THREE.PointLight(0xffe2b8, 0, 9, 1.6);
      p.position.set(x, floorThickness + wallHeight - 0.15, z);
      scene.add(p);
      ceilingLights.push(p);
    }
    // 小夜燈：低處的暖色小燈
    const nightLights: THREE.PointLight[] = [];
    for (const [x, y, z] of [
      [-3.0, 0.5, 0], [-0.5, 0.5, 0], [1.6, 0.5, 0], [3.4, 0.4, -1.6],
    ]) {
      const p = new THREE.PointLight(0xffb871, 0, 5, 1.8);
      p.position.set(x, y, z);
      scene.add(p);
      nightLights.push(p);
    }

    // 天花板（首頁鳥瞰模型沒有天花板，第一人稱時補上，避免看到天空）
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(totalWidth + 0.4, depth + 0.4),
      new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.95 }),
    );
    ceiling.rotation.x = Math.PI / 2; // 面朝下
    ceiling.position.set(0, floorThickness + wallHeight + 0.01, 0);
    scene.add(ceiling);
    // 南牆：首頁鳥瞰模型為了看進室內把南牆拿掉了，第一人稱時補回（住宿空間米色、陽台白色）
    const southWalls: THREE.Mesh[] = [
      [-halfW, FLOOR_DIMS.dividerX, 0xeae1b8],
      [FLOOR_DIMS.dividerX, halfW, 0xeaeef0],
    ].map(([x0, x1, color]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(x1 - x0, wallHeight, 0.14),
        new THREE.MeshStandardMaterial({ color, roughness: 0.85 }),
      );
      m.position.set((x0 + x1) / 2, floorThickness + wallHeight / 2, halfD + 0.07);
      scene.add(m);
      return m;
    });

    let built: BuiltParrotInnScene;
    try {
      built = buildParrotInnScene(renderer);
      scene.add(built.root);
    } catch {
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      setFailed(true);
      return;
    }

    const applyLight = (l: Light) => {
      const r = LIGHT_RIG[l];
      scene.background = new THREE.Color(r.bg);
      renderer.toneMappingExposure = r.exposure;
      scene.environmentIntensity = r.env;
      hemi.intensity = r.hemi;
      sun.intensity = r.sun;
      rim.intensity = r.sun * 0.37;
      ceilingLights.forEach((p) => {
        p.intensity = r.ceiling;
        p.color.setHex(r.color);
      });
      nightLights.forEach((p) => {
        p.intensity = r.night;
        p.color.setHex(r.color);
      });
    };
    applyLight('day');

    // ---- 視角 ----
    let yaw = 90; // 從入口 C1 面向東
    let pitch = -10;
    const applyCamera = () => {
      const b = THREE.MathUtils.degToRad(yaw);
      const p = THREE.MathUtils.degToRad(pitch);
      camera.lookAt(
        camera.position.x + Math.sin(b) * Math.cos(p),
        camera.position.y + Math.sin(p),
        camera.position.z - Math.cos(b) * Math.cos(p),
      );
    };

    // ---- 地面箭頭 ----
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.36);
    shape.lineTo(0.29, 0.02);
    shape.lineTo(0.14, 0.02);
    shape.lineTo(0.14, -0.29);
    shape.lineTo(-0.14, -0.29);
    shape.lineTo(-0.14, 0.02);
    shape.lineTo(-0.29, 0.02);
    shape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(shape);
    arrowGeo.rotateX(-Math.PI / 2);
    const arrowGroup = new THREE.Group();
    scene.add(arrowGroup);
    let arrowMeshes: THREE.Mesh[] = [];
    const setArrows = (id: string) => {
      arrowMeshes.forEach((m) => {
        arrowGroup.remove(m);
        (m.material as THREE.Material).dispose();
      });
      const at = worldOf(id);
      arrowMeshes = arrowsFor(id).map(({ bearing, target }) => {
        const m = new THREE.Mesh(
          arrowGeo,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthTest: false }),
        );
        const b = THREE.MathUtils.degToRad(bearing);
        m.position.set(at.x + Math.sin(b) * ARROW_DIST, floorThickness + 0.01, at.z - Math.cos(b) * ARROW_DIST);
        m.rotation.y = -b;
        m.renderOrder = 10;
        m.userData.target = target;
        m.userData.bearing = bearing;
        arrowGroup.add(m);
        return m;
      });
    };
    setArrows('c1');

    // ---- 走路：鏡頭平移到下一個點，視角轉向行進方向並維持 ----
    let walk: { from: THREE.Vector3; to: THREE.Vector3; yawFrom: number; yawTo: number; start: number; id: string } | null = null;
    const walkTo = (id: string) => {
      const to = worldOf(id);
      const from = camera.position.clone();
      const travel = (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
      const yawTo = yaw + ((((travel - yaw) % 360) + 540) % 360) - 180;
      walk = { from, to, yawFrom: yaw, yawTo, start: performance.now(), id };
      arrowGroup.visible = false;
    };
    apiRef.current = { walkTo, setLight: applyLight };

    // ---- 拖曳環視（不提供縮放） ----
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let downX = 0;
    let downY = 0;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const el = renderer.domElement;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = downX = e.clientX;
      lastY = downY = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const k = 75 / Math.max(1, el.clientHeight);
      yaw -= (e.clientX - lastX) * k;
      pitch = THREE.MathUtils.clamp(pitch + (e.clientY - lastY) * k, -55, 45);
      lastX = e.clientX;
      lastY = e.clientY;
    };
    let lastTap = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    const onUp = (e: PointerEvent) => {
      dragging = false;
      el.style.cursor = 'grab';
      if (walk || Math.hypot(e.clientX - downX, e.clientY - downY) >= 6) return;
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(arrowMeshes, false)[0];
      if (hit) {
        onArrowRef.current(hit.object.userData.target as string);
        lastTap = 0;
        return;
      }
      // 點畫面兩下＝往前走（走向最接近視線方向的箭頭，±60° 內）
      const now = performance.now();
      if (now - lastTap < 300 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 40) {
        lastTap = 0;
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
      } else {
        lastTap = now;
        lastTapX = e.clientX;
        lastTapY = e.clientY;
      }
    };
    const onWheel = (e: WheelEvent) => e.preventDefault();
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });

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

    const clock = new THREE.Clock();
    let raf = 0;
    const tick = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      if (walk) {
        const t = Math.min(1, (performance.now() - walk.start) / WALK_MS);
        const ease = t * t * (3 - 2 * t);
        camera.position.lerpVectors(walk.from, walk.to, ease);
        camera.position.y = EYE_Y + Math.sin(t * Math.PI * 4) * 0.012; // 走路的輕微起伏
        yaw = walk.yawFrom + (walk.yawTo - walk.yawFrom) * Math.min(1, t * 2.5);
        if (t >= 1) {
          camera.position.copy(walk.to);
          setArrows(walk.id);
          arrowGroup.visible = true;
          walk = null;
        }
      }
      arrowMeshes.forEach((m) => {
        // 米色地板上 0.55 幾乎看不到，提高到 0.8 左右
        (m.material as THREE.MeshBasicMaterial).opacity = 0.8 + Math.sin(performance.now() / 500) * 0.08;
      });
      applyCamera();
      built.update(dt, clock.elapsedTime, camera.quaternion);
      // 走動中的 Q 版人物／狗太靠近鏡頭時隱藏，不讓大頭擋住整個畫面
      for (const rig of [...built.staffRigs, ...built.dogRigs]) {
        rig.group.getWorldPosition(_rigPos);
        rig.group.visible = Math.hypot(_rigPos.x - camera.position.x, _rigPos.z - camera.position.z) > 1.4;
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel);
      built.dispose();
      envRT?.dispose();
      arrowGeo.dispose();
      ceiling.geometry.dispose();
      (ceiling.material as THREE.Material).dispose();
      southWalls.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      renderer.dispose();
      mount.removeChild(el);
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    apiRef.current?.setLight(light);
  }, [light]);

  onArrowRef.current = (target: string) => {
    apiRef.current?.walkTo(target);
    setNodeId(target);
  };

  const node = NODE_BY_ID.get(nodeId)!;
  if (failed) {
    return (
      <div className="flex h-[50vh] items-center justify-center rounded-2xl border border-[#28221B]/12 bg-[#2a2622] p-6 text-sm text-white/80">
        目前瀏覽器無法顯示 3D 模型，請改用「實景照片」版本。
      </div>
    );
  }

  return (
    <div
      data-no-swipe
      className="relative h-[70vh] min-h-[420px] w-full overflow-hidden rounded-2xl border border-[#28221B]/12 bg-[#2a2622]"
    >
      <div ref={mountRef} className="absolute inset-0" />

      <div className="pointer-events-none absolute left-3 top-14 rounded-xl bg-black/45 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm sm:top-3">
        {node.space === 'balcony' ? '陽台' : '住宿空間'}・{node.name}
      </div>

      <div className="absolute left-3 right-3 top-3 flex flex-wrap justify-end gap-1.5 sm:left-auto">
        {LIGHTS.map((l) => (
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

      <div className="pointer-events-none absolute bottom-3 left-3 max-w-[60%] rounded-lg bg-black/40 px-2.5 py-1.5 text-xs leading-4 text-white/85 sm:max-w-xs">
        室內模型・拖曳環視・點箭頭或點兩下畫面前進
      </div>
    </div>
  );
}

// 確保停留點都落在模型範圍內（開發時檢查用）
if (import.meta.env.DEV) {
  for (const n of NODES) {
    const p = worldOf(n.id);
    if (Math.abs(p.x) > halfW || Math.abs(p.z) > halfD) console.warn('[ModelWalkTour] 停留點超出模型範圍', n.id);
  }
}
