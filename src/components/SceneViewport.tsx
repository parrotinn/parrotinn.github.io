import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { upgradeToImpostors } from '../scene/impostors';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FLOOR_DIMS, INTERACTIVE_OBJECTS, OVERVIEW_CAMERA } from '../data/initialData';
import { buildParrotInnScene, type BuiltParrotInnScene } from '../scene/parrotInnScene';
import {
  bearingToVector,
  createHeroEnvironment,
  HAZE_COLOR,
  HAZE_FAR,
  HAZE_NEAR,
  setHeroCityHaze,
  setHeroSunBearing,
  SUN_BEARING_DEG,
} from '../scene/heroEnvironment';
import { stepShuttleCarMotion } from '../scene/shuttleCar';
import {
  applySkinBLights,
  applySkinBMaterials,
  collectInteractiveMeshes,
  createDawnEnvironment,
  createSkinBPipeline,
  SKIN_B_HAZE,
  SKIN_B_SKY_GROUND,
  SKIN_B_SKY_STOPS,
  SKIN_B_CITY_HAZE,
  SKIN_B_SUN_GLOW,
  SKIN_B_VISUAL_SUN,
  SKIN_B_BACKDROP_ORIGINAL,
  type SkinBPipeline,
} from '../scene/skinB';
import { createWalkTour } from '../scene/walkTour';
import { VISUAL_SKIN } from '../visualSkin';
import type { InteractiveObjectId } from '../types/inn';

interface SceneViewportProps {
  selectedObjectId: InteractiveObjectId | null;
  /** 沒有給就只顯示模型：不放物件標籤，點模型也不會換頁 */
  onSelectObject?: (id: InteractiveObjectId) => void;
  onSceneReady?: () => void;
  onWebglError?: (msg: string) => void;
  /** 每次數字改變就把鏡頭平滑重置回初始視角（左上角 Logo 觸發） */
  resetViewSignal?: number;
  /** 展示模式：隱藏物件按鈕，以首頁初始俯角逆時針環繞 */
  showcase?: boolean;
  /** 參觀視角：第一人稱從大門走進去，陽台看一圈再繞回來 */
  walk?: boolean;
}

const _proj = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _actorPos = new THREE.Vector3();
const _clampDelta = new THREE.Vector3();
const _lensDir = new THREE.Vector3();
/** 低角度主視覺構圖時的垂直移軸量（NDC，0.15 ≈ 畫面高度 7%），讓模型落在初始畫面中間偏下 */
const LENS_SHIFT_NDC = 0.15;
// 內頁頂部固定按鈕列的高度（top padding 16～20px + 按鈕 44px）
const FOCUS_HEADER_PX = 64;

// 鏡頭可平移的合理範圍（鏡頭注視點的 X／Z 範圍，涵蓋室內、陽台與門口道路）
const PAN_LIMIT = { minX: -6.2, maxX: 7.2, minZ: -3.6, maxZ: 3.8 };

// 展示模式（雙擊 Logo）：維持首頁初始視角的俯角與距離，只繞注視點水平旋轉，約 32 秒轉一圈（鏡頭從上方看為順時針繞行）
const SHOWCASE = (() => {
  const [px, py, pz] = OVERVIEW_CAMERA.position;
  const [tx, ty, tz] = OVERVIEW_CAMERA.target;
  return {
    target: [tx, ty, tz] as [number, number, number],
    horiz: Math.hypot(px - tx, pz - tz),
    height: py - ty,
    speed: (Math.PI * 2) / 32,
  };
})();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function SceneViewport({
  selectedObjectId,
  onSelectObject,
  onSceneReady,
  onWebglError,
  resetViewSignal = 0,
  showcase = false,
  walk = false,
}: SceneViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hotspotRefs = useRef<Map<InteractiveObjectId, HTMLButtonElement>>(new Map());
  const selectedIdRef = useRef<InteractiveObjectId | null>(selectedObjectId);
  const onSelectRef = useRef(onSelectObject);
  const onReadyRef = useRef(onSceneReady);
  const onErrorRef = useRef(onWebglError);
  const transitionActiveRef = useRef(false);
  const resetViewRef = useRef<() => void>(() => {});
  const showcaseRef = useRef(showcase);
  showcaseRef.current = showcase;
  const walkRef = useRef(walk);
  walkRef.current = walk;
  const [hoveredId, setHoveredId] = useState<InteractiveObjectId | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  onSelectRef.current = onSelectObject;
  onReadyRef.current = onSceneReady;
  onErrorRef.current = onWebglError;

  useEffect(() => {
    selectedIdRef.current = selectedObjectId;
    transitionActiveRef.current = true;
  }, [selectedObjectId]);

  useEffect(() => {
    if (resetViewSignal > 0) resetViewRef.current();
  }, [resetViewSignal]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    // 手機／平板（觸控為主）：陰影貼圖縮小，畫面更順
    const isMobileDevice = window.matchMedia('(pointer: coarse)').matches;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      onErrorRef.current?.('目前瀏覽器無法啟用 WebGL 3D 渲染，已切換為平面圖與資訊導覽模式。');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.97;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2), // 手機也用 2 倍；變卡時下方的自動降畫質會往下調
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    // PCFSoftShadowMap 在新版 three.js 已移除（會自動退回 PCF），直接用 PCF 避免每次啟動的警告
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'parrot-inn-canvas');

    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    renderer.setSize(initW, initH);
    container.appendChild(renderer.domElement);

    // Environment reflections & Three.js scene initialization wrapped safely
    const scene = new THREE.Scene();
    // 建築主視覺背景：黃金時刻天空＋桃園遠山＋城市剪影＋草丘＋前景樹影（太陽在東北東、畫面外）
    // 模型直接放在分層 3D 場景的地面上：平移／旋轉時地面、樹、車道與遠景依距離一起移動
    const skinB = VISUAL_SKIN === 'b';
    const skinBSky = skinB && !SKIN_B_BACKDROP_ORIGINAL;
    setHeroSunBearing(skinBSky ? SKIN_B_VISUAL_SUN.bearing : SUN_BEARING_DEG);
    setHeroCityHaze(skinB ? SKIN_B_CITY_HAZE : 1);
    const backdrop = createHeroEnvironment(
      isMobileDevice,
      OVERVIEW_CAMERA,
      skinBSky ? { stops: SKIN_B_SKY_STOPS, ground: SKIN_B_SKY_GROUND, sunGlow: SKIN_B_SUN_GLOW } : undefined,
    );
    scene.add(backdrop.group);
    scene.background = backdrop.skyTexture;
    scene.fog = skinB
      ? new THREE.Fog(SKIN_B_HAZE.color, SKIN_B_HAZE.near, SKIN_B_HAZE.far)
      : new THREE.Fog(HAZE_COLOR, HAZE_NEAR, HAZE_FAR);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      envRT = (skinB ? createDawnEnvironment(renderer) : null) ?? pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
    } catch {
      // Proceed gracefully with studio lights if PMREM fails on constrained WebGL drivers
    } finally {
      roomEnv.dispose();
      pmrem.dispose();
    }

    // Camera
    const camera = new THREE.PerspectiveCamera(42, initW / Math.max(1, initH), 0.1, 2000);
    camera.position.set(...OVERVIEW_CAMERA.position);

    // 鏡頭操作（鳥瞰總覽模式）：
    // - 一般左鍵拖曳／手機單指拖曳：只平移畫面，俯視角度與水平角度保持固定
    // - 滾輪／手機雙指捏合：縮放
    // - Command ⌘（Windows 為 Ctrl）＋左鍵拖曳、手機雙指移動：改變視角
    //   （上下＝俯視角度 Tilt、左右＝水平旋轉 Rotate）
    //   OrbitControls 在左鍵設為 PAN 時，按住 ⌘／Ctrl 拖曳會改為旋轉，放開後下一次拖曳即恢復平移。
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...OVERVIEW_CAMERA.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: null };
    // 雙指交給下方自訂的手勢處理（OrbitControls 的雙指旋轉是「雙指一起拖」，不是轉動手指）
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: -1 as unknown as THREE.TOUCH };
    controls.screenSpacePanning = false; // 沿地面平移，鏡頭高度不變
    controls.enableRotate = true;
    controls.maxPolarAngle = Math.PI / 2; // 可壓到 0°（平視，從側邊看模型）
    controls.minPolarAngle = 0.15;
    // 僅本機開發模式：讓截圖腳本可以設定鏡頭（正式打包不會包含）
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__parrotDebug = { camera, controls, scene, renderer, THREE };
    controls.minDistance = 4.2;
    controls.maxDistance = 22;
    controls.update();

    // 「重置視角」：平滑回到最初的鏡頭位置、俯視角度與縮放比例
    resetViewRef.current = () => {
      if (!selectedIdRef.current) transitionActiveRef.current = true;
    };

    // 平移範圍限制：注視點超出範圍時，把鏡頭與注視點一起推回（不改變角度與距離）
    const clampPan = () => {
      const t = controls.target;
      _clampDelta.set(
        THREE.MathUtils.clamp(t.x, PAN_LIMIT.minX, PAN_LIMIT.maxX) - t.x,
        0,
        THREE.MathUtils.clamp(t.z, PAN_LIMIT.minZ, PAN_LIMIT.maxZ) - t.z,
      );
      if (_clampDelta.lengthSq() > 0) {
        t.add(_clampDelta);
        camera.position.add(_clampDelta);
      }
    };

    // 手機雙指手勢（以目前畫面中心為軸）：
    // - 兩指轉動：水平旋轉整個場景
    // - 兩指捏合／張開：縮放
    // - 兩指一起上下滑：改變俯視角度
    const touchPts = new Map<number, { x: number; y: number }>();
    let twoPrev: { angle: number; dist: number; midY: number } | null = null;
    const _sph = new THREE.Spherical();
    const _off = new THREE.Vector3();
    const twoFingerState = () => {
      const [a, b] = [...touchPts.values()];
      return {
        angle: Math.atan2(b.y - a.y, b.x - a.x),
        dist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        midY: (a.y + b.y) / 2,
      };
    };
    const onTouchPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPts.size === 2) {
        twoPrev = twoFingerState();
        if (!selectedIdRef.current) transitionActiveRef.current = false;
      }
    };
    const onTouchPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !touchPts.has(e.pointerId)) return;
      touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPts.size !== 2 || !twoPrev || !controls.enabled) return;
      const now = twoFingerState();
      let dAngle = now.angle - twoPrev.angle;
      if (dAngle > Math.PI) dAngle -= Math.PI * 2;
      if (dAngle < -Math.PI) dAngle += Math.PI * 2;
      const zoom = twoPrev.dist / now.dist;
      const dTilt = ((now.midY - twoPrev.midY) / Math.max(1, renderer.domElement.clientHeight)) * Math.PI;
      twoPrev = now;
      _off.copy(camera.position).sub(controls.target);
      _sph.setFromVector3(_off);
      _sph.theta += dAngle; // 手指順時針轉，畫面也順時針轉
      _sph.phi = THREE.MathUtils.clamp(_sph.phi - dTilt, controls.minPolarAngle, controls.maxPolarAngle);
      _sph.radius = THREE.MathUtils.clamp(_sph.radius * zoom, controls.minDistance, controls.maxDistance);
      _off.setFromSpherical(_sph);
      camera.position.copy(controls.target).add(_off);
      camera.lookAt(controls.target);
    };
    const onTouchPointerUp = (e: PointerEvent) => {
      touchPts.delete(e.pointerId);
      if (touchPts.size < 2) twoPrev = null;
    };
    renderer.domElement.addEventListener('pointerdown', onTouchPointerDown);
    renderer.domElement.addEventListener('pointermove', onTouchPointerMove);
    renderer.domElement.addEventListener('pointerup', onTouchPointerUp);
    renderer.domElement.addEventListener('pointercancel', onTouchPointerUp);

    controls.addEventListener('start', () => {
      if (!selectedIdRef.current) {
        transitionActiveRef.current = false;
      }
    });

    // Warm / Cool Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(0xe6e9ec, 0x8f8a68, 0.6) // 偏冷的天空光＋草地反光;
    scene.add(hemi);

    // 主光＝太陽：來自東北東（平面圖實際方位）的黃金時刻暖光。
    // 仰角取 42°：比真實黃金時刻略高，避免牆面把室內整片遮成陰影。
    const keyLight = new THREE.DirectionalLight(0xffd9a8, 1.55);
    bearingToVector(SUN_BEARING_DEG, 42, keyLight.position).multiplyScalar(18);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(isMobileDevice ? 512 : 1024, isMobileDevice ? 512 : 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 38;
    keyLight.shadow.camera.left = -13;
    keyLight.shadow.camera.right = 13;
    keyLight.shadow.camera.top = 11;
    keyLight.shadow.camera.bottom = -11;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    // 背光側（西南西）補一點冷色天空光
    const rimLight = new THREE.DirectionalLight(0xc9d4e2, 0.4);
    bearingToVector(SUN_BEARING_DEG + 180, 30, rimLight.position).multiplyScalar(14);
    scene.add(rimLight);
    if (skinB) applySkinBLights({ renderer, hemi, keyLight, rimLight });

    let built: BuiltParrotInnScene;
    let disposeSkinTextures: (() => void) | null = null;
    try {
      built = buildParrotInnScene(renderer);
      scene.add(built.root);
      if (skinB) disposeSkinTextures = applySkinBMaterials(scene, renderer);
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    } catch {
      controls.dispose();
      backdrop.dispose();
      envRT?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      setWebglUnavailable(true);
      onErrorRef.current?.('目前瀏覽器 3D 場景載入異常，已切換為平面圖與資訊導覽模式。');
      return;
    }

    // PRD B 後製管線（軟體繪圖時不啟用，維持原本的直接渲染）
    let pipeline: SkinBPipeline | null = null;
    let outlinedId: InteractiveObjectId | null = null;
    if (skinB && !isSoftwareGl) {
      try {
        pipeline = createSkinBPipeline({ renderer, scene, camera, width: initW, height: initH, isMobile: isMobileDevice });
      } catch {
        pipeline = null;
      }
    }

    // Raycasting for clicking 3D objects directly (throttled & skipped while orbiting)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let isPointerDown = false;
    // 參觀視角：拖曳可以多看左右上下，放開後慢慢轉回前進方向
    let lookX = 0;
    let lookY = 0;
    const look = { x: 0, y: 0 };
    let lastHoverRayMs = 0;
    let lastW = initW;
    let lensShift = LENS_SHIFT_NDC; // 開場就是主視覺構圖，不從 0 漸變
    let lastH = initH;

    const handlePointerDown = (e: PointerEvent) => {
      isPointerDown = true;
      lookX = e.clientX;
      lookY = e.clientY;
      if (walkRef.current) renderer.domElement.setPointerCapture(e.pointerId);
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerCancel = () => {
      isPointerDown = false;
    };

    const handlePointerUp = (e: PointerEvent) => {
      isPointerDown = false;
      if (!onSelectRef.current || walkRef.current) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(built.interactables, true);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.interactiveObjectId as InteractiveObjectId | undefined;
        if (hitId) {
          onSelectRef.current?.(hitId);
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (selectedIdRef.current) {
        renderer.domElement.style.cursor = 'default';
        return;
      }
      if (isPointerDown) {
        renderer.domElement.style.cursor = 'grabbing';
        if (walkRef.current) {
          const k = THREE.MathUtils.degToRad(camera.fov) / Math.max(1, lastH);
          look.x += (e.clientX - lookX) * k;
          look.y = THREE.MathUtils.clamp(look.y + (e.clientY - lookY) * k, -1.1, 1.1);
          lookX = e.clientX;
          lookY = e.clientY;
        }
        return;
      }
      if (!onSelectRef.current || walkRef.current) {
        renderer.domElement.style.cursor = 'grab';
        return;
      }
      const now = performance.now();
      if (now - lastHoverRayMs < 75) return;
      lastHoverRayMs = now;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(built.interactables, true);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointercancel', handlePointerCancel);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);

    // Resize observer handles both viewport resize and top/bottom split height transitions
    const resetPixelRatioRef = { current: () => {} };
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      resetPixelRatioRef.current(); // 視窗大小改了：重新從最高解析度開始，再依效能往下調
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      pipeline?.setSize(w, h);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Context loss handler
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // Animation loop with hardened software-WebGL afterDraw() pacing
    let disposed = false;
    let rafId = 0;
    // 3D 畫面捲出視窗就暫停繪圖（offscreen），捲回來再接著畫；loopIdle 代表迴圈已經停下來等待重新啟動
    let offscreen = false;
    let loopIdle = false;
    let timerId = 0;
    let lastTime = performance.now();
    const lastHotspotPos = new Map<InteractiveObjectId, { x: number; y: number; visible: boolean }>();

    function updateHotspots(width: number, height: number) {
      for (const cfg of INTERACTIVE_OBJECTS) {
        const el = hotspotRefs.current.get(cfg.id);
        const anchor = built.hotspotAnchors.get(cfg.id);
        if (!el || !anchor) continue;

        anchor.getWorldPosition(_proj);
        _proj.project(camera);

        const inFront = _proj.z >= -1 && _proj.z <= 1;
        const x = (_proj.x * 0.5 + 0.5) * width;
        const y = (-_proj.y * 0.5 + 0.5) * height;
        const isVisible =
          inFront && x > 18 && x < width - 18 && y > 18 && y < height - 18;

        const prev = lastHotspotPos.get(cfg.id);
        if (
          prev &&
          prev.visible === isVisible &&
          (!isVisible || (Math.abs(x - prev.x) < 0.25 && Math.abs(y - prev.y) < 0.25))
        ) {
          continue;
        }
        if (prev) {
          prev.x = x;
          prev.y = y;
          prev.visible = isVisible;
        } else {
          lastHotspotPos.set(cfg.id, { x, y, visible: isVisible });
        }

        if (isVisible) {
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        } else {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      }
    }

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext | WebGLRenderingContext | null;
      if (
        !gl ||
        gl.isContextLost() ||
        !('fenceSync' in gl) ||
        typeof gl.fenceSync !== 'function'
      ) {
        timerId = window.setTimeout(cb, 80);
        return;
      }
      const gl2 = gl as WebGL2RenderingContext;
      const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl2.flush();
      if (!sync) {
        timerId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed || gl2.isContextLost()) {
          try {
            gl2.deleteSync(sync);
          } catch {
            // Ignore cleanup errors when context is already lost
          }
          return;
        }
        const state = gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
        if (state === gl2.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          gl2.deleteSync(sync);
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    }

    let readySent = false;

    let showcaseAngle = 0;
    let wasShowcase = false;
    const walkTour = createWalkTour();
    let wasWalk = false;
    const BASE_FOV = camera.fov;

    // 動態解析度：畫面跟不上螢幕更新率時降低解析度倍率，讓更新率不掉下來。
    // - 剛開始渲染的前 4 秒（載入貼圖、編譯著色器，本來就會頓）不判斷，避免一開場就被降到最低。
    // - 螢幕更新間隔 refreshMs 只用開始前量到的中位數，不再用「看過的最短間隔」修正
    //   （iPhone 影格間隔會抖動，偶爾一格很短就會讓程式誤以為一直跟不上，順順的也被降畫質）。
    // - 降下來後若連續 3 秒都很順，會往上加回一階；加回去又變卡，就以那一階為上限，不再反覆試。
    // 視窗大小改變時重新從最高倍率開始。網址加 ?debug=1 會在左下角顯示目前倍率。
    const maxPixelRatio = renderer.getPixelRatio();
    const minPixelRatio = Math.min(1, maxPixelRatio);
    let pixelRatio = maxPixelRatio;
    let ceilingRatio = maxPixelRatio;
    let lastRatioChange = 0;
    let lastRaise = -Infinity;
    let smoothSince = 0;
    let renderStart = 0;
    let refreshMs = 1000 / 60;
    let frameSum = 0;
    let frameCount = 0;
    const dbgQ = new URLSearchParams(window.location.search);
    const useImpostors = !isSoftwareGl && dbgQ.get('impostor') !== '0';
    let impostorTick = 0;
    const debugEl = dbgQ.has('debug')
      ? Object.assign(document.createElement('div'), {
          style: 'position:absolute;left:8px;bottom:8px;z-index:50;padding:4px 8px;border-radius:6px;background:rgba(0,0,0,.6);color:#fff;font:12px monospace;pointer-events:none',
        })
      : null;
    if (debugEl) {
      container.appendChild(debugEl);
      renderer.info.autoReset = false; // 一整格（含後製每一道）的 draw call 合計
      Object.assign(window, { __scene: scene, __camera: camera }); // 除錯用：在主控台檢查場景
    }
    const applyRatio = (r: number, now: number) => {
      pixelRatio = r;
      lastRatioChange = now;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(lastW, lastH);
      pipeline?.setSize(lastW, lastH);
    };
    let dbgFrames = 0;
    let dbgSince = 0;
    // 手機：靜止時用最高倍率（2 倍）；手指拖動或鏡頭移動時鎖 30fps，
    // 2 倍跑不到 30fps 就改用 1.5 倍（之後轉動都用 1.5 倍）。停下來約 0.4 秒後回到 2 倍。
    const mobileMode = isMobileDevice && !isSoftwareGl;
    const MOBILE_FPS = 30;
    const mobileFloor = Math.min(1.5, maxPixelRatio);
    let movingRatio = maxPixelRatio;
    let lastMoveAt = -Infinity;
    let moveSum = 0;
    let moveCount = 0;
    const lastCam = new THREE.Matrix4();
    const adaptMobile = (now: number, intervalMs: number) => {
      camera.updateMatrixWorld();
      // 鏡頭阻尼會無限趨近停止，所以變化小於 0.0005（約半公釐）就算停了
      const e1 = camera.matrixWorld.elements;
      const e0 = lastCam.elements;
      let diff = 0;
      for (let i = 0; i < 16; i++) diff = Math.max(diff, Math.abs(e1[i] - e0[i]));
      if (touchPts.size > 0 || diff > 5e-4) lastMoveAt = now;
      lastCam.copy(camera.matrixWorld);
      const moving = now - lastMoveAt < 400;
      const want = moving ? movingRatio : maxPixelRatio;
      if (want !== pixelRatio) {
        applyRatio(want, now);
        moveSum = 0;
        moveCount = 0;
        return;
      }
      // 轉動中量 2 倍時的實際更新率（切換後的前 3 格不算）
      if (!moving || movingRatio <= mobileFloor || intervalMs <= 0 || intervalMs > 200) return;
      if (now - lastRatioChange < 150) return;
      moveSum += intervalMs;
      moveCount++;
      if (moveCount >= 15) {
        if (moveSum / moveCount > (1000 / MOBILE_FPS) * 1.15) {
          movingRatio = mobileFloor;
          applyRatio(movingRatio, now);
        }
        moveSum = 0;
        moveCount = 0;
      }
    };
    const adaptResolution = (now: number, intervalMs: number) => {
      if (debugEl) {
        const frameCalls = renderer.info.render.calls;
        const frameTris = renderer.info.render.triangles;
        renderer.info.reset();
        dbgFrames++;
        if (!dbgSince) dbgSince = now;
        if (now - dbgSince > 1000) {
          debugEl.textContent = `倍率 ${pixelRatio.toFixed(2)}／${mobileMode ? `轉動 ${movingRatio.toFixed(1)}・${now - lastMoveAt < 400 ? '轉動中' : '靜止'}` : `上限 ${ceilingRatio.toFixed(2)}`}｜${Math.round((dbgFrames * 1000) / (now - dbgSince))} fps（螢幕 ${(1000 / refreshMs).toFixed(0)}）｜draw ${frameCalls}｜三角形 ${Math.round(frameTris / 1000)}k`;
          dbgFrames = 0;
          dbgSince = now;
        }
      }
      if (mobileMode) return adaptMobile(now, intervalMs);
      if (isSoftwareGl || intervalMs <= 0 || intervalMs > 100) return; // 分頁切走、卡頓的影格不算
      if (!renderStart) renderStart = now;
      if (now - renderStart < 4000) return;
      frameSum += intervalMs;
      frameCount++;
      if (frameCount < 30 || now - lastRatioChange < 1000) return;
      const avg = frameSum / frameCount;
      frameSum = 0;
      frameCount = 0;
      if (avg > refreshMs * 1.25 && pixelRatio > minPixelRatio) {
        if (now - lastRaise < 3000) ceilingRatio = pixelRatio - 0.25; // 剛加回去就變卡：這階太高
        smoothSince = 0;
        applyRatio(Math.max(minPixelRatio, pixelRatio - 0.25), now);
      } else if (avg < refreshMs * 1.08 && pixelRatio < ceilingRatio) {
        if (!smoothSince) smoothSince = now;
        if (now - smoothSince > 3000) {
          smoothSince = 0;
          lastRaise = now;
          applyRatio(Math.min(ceilingRatio, pixelRatio + 0.25), now);
        }
      } else {
        smoothSince = 0;
      }
    };
    resetPixelRatioRef.current = () => {
      movingRatio = maxPixelRatio;
      pixelRatio = maxPixelRatio;
      ceilingRatio = maxPixelRatio;
      renderer.setPixelRatio(pixelRatio);
      frameSum = 0;
      frameCount = 0;
      smoothSince = 0;
      lastRatioChange = performance.now();
    };

    function tick() {
      if (disposed) return;
      if (offscreen) {
        loopIdle = true;
        return;
      }

      const now = performance.now();
      // 手機鎖 30fps：離上一格還不到 1/30 秒（扣掉半個螢幕更新間隔的誤差）就等下一次
      if (mobileMode && now - lastTime < 1000 / MOBILE_FPS - refreshMs / 2) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      adaptResolution(now, now - lastTime);
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      const elapsedSec = now / 1000;

      // 1. Update shuttle car moving back & forth, parking 5s after every 5 one-way runs
      const car = built.carState;
      const traveled = stepShuttleCarMotion(car, dt);
      built.carGroup.position.z = car.z;
      built.carGroup.rotation.y = car.dir === 1 ? 0 : Math.PI;
      if (traveled > 0) {
        for (const wheel of car.wheels) {
          wheel.rotation.x += (traveled / Math.max(0.01, car.speed)) * car.speed * 2.8;
        }
      }

      // 2. Update Q-version male & female staff walking animations with strict priority:
      //    maleStaff (0) > femaleStaff (1) > blackDog (2) > shibaDog (3)
      const floorTopY = FLOOR_DIMS.floorThickness;
      for (let ri = 0; ri < built.staffRigs.length; ri++) {
        const rig = built.staffRigs[ri];
        // 用電腦的計時：時間到就沿路線（選比較近的方向）走去電腦，途中不停留
        if (rig.workInterval && rig.workWaypoint !== undefined) {
          rig.workCooldown = (rig.workCooldown ?? rig.workInterval) - dt;
          if (rig.workCooldown <= 0 && rig.workTimer <= 0 && !rig.seekWork) {
            rig.seekWork = true;
            rig.pauseTimer = 0;
            const n = rig.waypoints.length;
            const next = (rig.segmentIndex + 1) % n;
            const fwd = (rig.workWaypoint - next + n) % n;
            const back = (rig.segmentIndex - rig.workWaypoint + n) % n;
            rig.direction = back < fwd ? -1 : 1;
          }
        }
        // 操作電腦中：站定面向螢幕，雙手打字；時間到就把鍵盤滑鼠收回
        if (rig.workTimer > 0) {
          rig.workTimer = Math.max(0, rig.workTimer - dt);
          rig.group.position.y = floorTopY;
          if (rig.workFacing) {
            rig.group.lookAt(rig.workFacing.x, rig.group.position.y, rig.workFacing.z);
          }
          rig.leftLeg.rotation.x *= 0.8;
          rig.rightLeg.rotation.x *= 0.8;
          // 手臂以肩膀為支點往前伸（位置由人物模型的 userData 提供）
          rig.leftArm.rotation.x = -1.05 + Math.sin(elapsedSec * 17) * 0.07;
          rig.rightArm.rotation.x = -1.05 + Math.sin(elapsedSec * 17 + 1.6) * 0.07;
          rig.leftArm.position.copy(rig.leftArm.userData.workPos);
          rig.rightArm.position.copy(rig.rightArm.userData.workPos);
          if (rig.workTimer === 0) {
            rig.leftArm.position.copy(rig.leftArm.userData.restPos);
            rig.rightArm.position.copy(rig.rightArm.userData.restPos);
            built.computerState.target = 0;
            rig.pauseTimer = 0.9; // 等鍵盤滑鼠收好再離開
          }
          continue;
        }
        if (rig.pauseTimer > 0) {
          rig.pauseTimer -= dt;
          rig.group.position.y = floorTopY;
          rig.leftLeg.rotation.x *= 0.85;
          rig.rightLeg.rotation.x *= 0.85;
          rig.leftArm.rotation.x *= 0.85;
          rig.rightArm.rotation.x *= 0.85;
          rig.group.rotation.y += Math.sin(elapsedSec * 2.1 + rig.bobOffset) * 0.008;
          continue;
        }

        const wpLen = rig.waypoints.length;
        const from = rig.waypoints[rig.segmentIndex];
        const to = rig.waypoints[(rig.segmentIndex + 1) % wpLen];
        const dist = Math.max(0.01, from.distanceTo(to));
        const nextT = Math.max(0, Math.min(1, rig.segmentT + ((rig.speed * dt) / dist) * rig.direction));
        const nextX = from.x + (to.x - from.x) * nextT;
        const nextZ = from.z + (to.z - from.z) * nextT;

        // 後面的人讓前面的人：女生(1) 讓男生(0)，鮑伯頭女生(2) 讓男生與女生；
        // 有人在操作電腦時，所有人都讓她
        const someoneWorking = built.staffRigs.some((o, oi) => oi !== ri && o.workTimer > 0);
        if (ri >= 1 || someoneWorking) {
          if (rig.yieldTimer > 0) {
            rig.yieldTimer = Math.max(0, rig.yieldTimer - dt);
          } else {
            let mustYield = false;
            for (let oi = 0; oi < built.staffRigs.length; oi++) {
              const other = built.staffRigs[oi];
              // 只讓前面順位的人，或正在操作電腦的人
              if (oi === ri || (oi > ri && other.workTimer <= 0)) continue;
              const currDist = Math.hypot(
                rig.group.position.x - other.group.position.x,
                rig.group.position.z - other.group.position.z,
              );
              const nextDist = Math.hypot(
                nextX - other.group.position.x,
                nextZ - other.group.position.z,
              );
              if (nextDist < currDist && nextDist < 1.05) {
                mustYield = true;
                break;
              }
            }
            if (mustYield) {
              rig.direction = rig.direction === 1 ? -1 : 1;
              rig.yieldTimer = 1.2;
              const target = rig.direction === 1 ? to : from;
              rig.group.lookAt(target.x, rig.group.position.y, target.z);
              rig.pauseTimer = 0.16;
              continue;
            }
          }
        }

        rig.segmentT = nextT;
        let arrivedAt = -1;
        if (rig.direction === 1 && rig.segmentT >= 1) {
          rig.segmentT = 0;
          rig.segmentIndex = (rig.segmentIndex + 1) % wpLen;
          arrivedAt = rig.segmentIndex;
          if (rig.segmentIndex % 2 === 1) {
            rig.pauseTimer = rig.pauseDuration;
          }
        } else if (rig.direction === -1 && rig.segmentT <= 0) {
          arrivedAt = rig.segmentIndex;
          rig.segmentT = 1;
          rig.segmentIndex = (rig.segmentIndex + wpLen - 1) % wpLen;
          if (rig.segmentIndex % 2 === 1) {
            rig.pauseTimer = rig.pauseDuration;
          }
        }
        if (rig.seekWork && arrivedAt >= 0) rig.pauseTimer = 0;
        if (arrivedAt >= 0 && arrivedAt === rig.workWaypoint && rig.seekWork) {
          rig.seekWork = false;
          rig.workCooldown = rig.workInterval ?? 40;
          // 走到電腦前：拿出鍵盤滑鼠，開始操作
          rig.workTimer = rig.workDuration ?? 10;
          rig.pauseTimer = 0;
          built.computerState.target = 1;
          const at = rig.waypoints[arrivedAt];
          rig.group.position.set(at.x, floorTopY, at.z);
          continue;
        }
        const a = rig.waypoints[rig.segmentIndex];
        const b = rig.waypoints[(rig.segmentIndex + 1) % wpLen];
        rig.group.position.lerpVectors(a, b, rig.segmentT);
        rig.group.position.y = floorTopY + Math.abs(Math.sin(elapsedSec * 6.5 + rig.bobOffset)) * 0.025;
        const lookTarget = rig.direction === 1 ? b : a;
        rig.group.lookAt(lookTarget.x, rig.group.position.y, lookTarget.z);

        const swing = Math.sin(elapsedSec * 6.5 + rig.bobOffset) * 0.45;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = -swing * 0.7;
        rig.rightArm.rotation.x = swing * 0.7;
      }

      // 2b. Animate exterior porch dogs:
      //     Black dog (priority 2) yields to Male & Female staff.
      //     Yellow Shiba dog (priority 3) yields to Male staff, Female staff & Black dog.
      for (let di = 0; di < built.dogRigs.length; di++) {
        const dog = built.dogRigs[di];
        dog.tail.rotation.z = Math.sin(elapsedSec * 8.5 + dog.bobOffset) * 0.32;
        if (dog.pauseTimer > 0) {
          dog.pauseTimer -= dt;
          dog.group.position.y = floorTopY;
          for (const leg of dog.legs) leg.rotation.x *= 0.8;
          continue;
        }
        const wpLen = dog.waypoints.length;
        const from = dog.waypoints[dog.segmentIndex];
        const to = dog.waypoints[(dog.segmentIndex + 1) % wpLen];
        const dist = Math.max(0.01, from.distanceTo(to));
        const nextT = Math.max(0, Math.min(1, dog.segmentT + ((dog.speed * dt) / dist) * dog.direction));
        const nextX = from.x + (to.x - from.x) * nextT;
        const nextZ = from.z + (to.z - from.z) * nextT;

        if (dog.yieldTimer > 0) {
          dog.yieldTimer = Math.max(0, dog.yieldTimer - dt);
        } else {
          // Zero-allocation proximity check against higher-priority actors
          let shouldYield = false;
          for (let si = 0; si < built.staffRigs.length; si++) {
            const sx = built.staffRigs[si].group.position.x;
            const sz = built.staffRigs[si].group.position.z;
            const currDist = Math.hypot(dog.group.position.x - sx, dog.group.position.z - sz);
            const nextDist = Math.hypot(nextX - sx, nextZ - sz);
            if (nextDist < currDist && nextDist < 0.96) {
              shouldYield = true;
              break;
            }
          }
          if (!shouldYield && di === 1 && built.dogRigs.length > 0) {
            const bx = built.dogRigs[0].group.position.x;
            const bz = built.dogRigs[0].group.position.z;
            const currDist = Math.hypot(dog.group.position.x - bx, dog.group.position.z - bz);
            const nextDist = Math.hypot(nextX - bx, nextZ - bz);
            if (nextDist < currDist && nextDist < 0.9) {
              shouldYield = true;
            }
          }

          if (shouldYield) {
            dog.direction = dog.direction === 1 ? -1 : 1;
            dog.yieldTimer = 1.25;
            const target = dog.direction === 1 ? to : from;
            dog.group.lookAt(target.x, dog.group.position.y, target.z);
            dog.pauseTimer = 0.14;
            continue;
          }
        }

        dog.segmentT = nextT;
        if (dog.direction === 1 && dog.segmentT >= 1) {
          dog.segmentT = 0;
          dog.segmentIndex = (dog.segmentIndex + 1) % wpLen;
          if (dog.segmentIndex % 2 === 0) {
            dog.pauseTimer = 1.1;
          }
        } else if (dog.direction === -1 && dog.segmentT <= 0) {
          dog.segmentT = 1;
          dog.segmentIndex = (dog.segmentIndex + wpLen - 1) % wpLen;
          if (dog.segmentIndex % 2 === 0) {
            dog.pauseTimer = 1.1;
          }
        }
        const a = dog.waypoints[dog.segmentIndex];
        const b = dog.waypoints[(dog.segmentIndex + 1) % wpLen];
        dog.group.position.lerpVectors(a, b, dog.segmentT);
        dog.group.position.y = floorTopY + Math.abs(Math.sin(elapsedSec * 8 + dog.bobOffset)) * 0.015;
        const lookTarget = dog.direction === 1 ? b : a;
        dog.group.lookAt(lookTarget.x, dog.group.position.y, lookTarget.z);
        const dogSwing = Math.sin(elapsedSec * 8 + dog.bobOffset) * 0.38;
        if (dog.legs.length === 4) {
          dog.legs[0].rotation.x = dogSwing;
          dog.legs[3].rotation.x = dogSwing;
          dog.legs[1].rotation.x = -dogSwing;
          dog.legs[2].rotation.x = -dogSwing;
        }
      }

      // 3. Camera mode control (Free orbit in overview; Locked smooth focus / tracking in focus mode)
      const activeId = selectedIdRef.current;
      const dampLambda = isSoftwareGl ? 10 : 5.5;
      const alpha = 1 - Math.exp(-dampLambda * dt);

      const inWalk = walkRef.current && !activeId;
      const inShowcase = showcaseRef.current && !activeId && !inWalk;
      if (inWalk !== wasWalk) {
        // 走道不寬：參觀時先請走動的人和狗離開，才不會穿過去
        for (const r of [...built.staffRigs, ...built.dogRigs]) r.group.visible = !inWalk;
        built.southWall.visible = inWalk;
        look.x = look.y = 0;
        if (inWalk) walkTour.start(camera);
        else {
          // 停止參觀：從現在看的方向接回鳥瞰視角
          camera.getWorldDirection(_lensDir);
          controls.target.copy(camera.position).addScaledVector(_lensDir, 5);
          controls.target.y = Math.min(controls.target.y, camera.position.y - 0.05);
          transitionActiveRef.current = true;
        }
        wasWalk = inWalk;
      }
      const wantFov = inWalk ? (lastW < lastH ? 76 : 66) : BASE_FOV;
      if (Math.abs(camera.fov - wantFov) > 0.01) {
        camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-2.2 * dt));
        if (Math.abs(camera.fov - wantFov) < 0.05) camera.fov = wantFov;
        camera.updateProjectionMatrix();
      }
      if (inWalk) {
        controls.enabled = false;
        renderer.domElement.style.touchAction = 'none';
        if (!isPointerDown) {
          const back = Math.exp(-0.9 * dt);
          look.x *= back;
          look.y *= back;
        }
        walkTour.step(dt, camera, look);
      } else if (inShowcase) {
        // 展示模式：從目前方位開始，以首頁初始俯角，鏡頭繞模型順時針（俯視）旋轉
        controls.enabled = false;
        const [stx, sty, stz] = SHOWCASE.target;
        if (!wasShowcase) {
          showcaseAngle = Math.atan2(camera.position.x - stx, camera.position.z - stz);
        }
        showcaseAngle -= SHOWCASE.speed * dt;
        _targetCamPos.set(
          stx + Math.sin(showcaseAngle) * SHOWCASE.horiz,
          sty + SHOWCASE.height,
          stz + Math.cos(showcaseAngle) * SHOWCASE.horiz,
        );
        _targetLookAt.set(stx, sty, stz);
        const a = 1 - Math.exp(-2.5 * dt);
        camera.position.lerp(_targetCamPos, a);
        controls.target.lerp(_targetLookAt, a);
        camera.lookAt(controls.target);
      } else if (!activeId) {
        if (wasShowcase) transitionActiveRef.current = true; // 離開展示模式：平滑回到初始視角
        controls.enabled = true;
        renderer.domElement.style.touchAction = 'none';
        if (transitionActiveRef.current) {
          _targetCamPos.set(...OVERVIEW_CAMERA.position);
          _targetLookAt.set(...OVERVIEW_CAMERA.target);
          camera.position.lerp(_targetCamPos, alpha);
          controls.target.lerp(_targetLookAt, alpha);
          if (
            camera.position.distanceTo(_targetCamPos) < 0.06 &&
            controls.target.distanceTo(_targetLookAt) < 0.06
          ) {
            transitionActiveRef.current = false;
          }
        }
      } else {
        // Focus mode: strictly disable free rotation & release wheel/touch so the whole page scrolls smoothly
        controls.enabled = false;
        renderer.domElement.style.touchAction = 'pan-y';
        const cfg = INTERACTIVE_OBJECTS.find((item) => item.id === activeId);
        if (cfg) {
          if (cfg.followTarget === 'car') {
            built.carGroup.getWorldPosition(_actorPos);
            _targetLookAt.set(_actorPos.x, _actorPos.y + 0.65, _actorPos.z);
            const zOffset = car.dir === 1 ? -3.4 : 3.4;
            _targetCamPos.set(_actorPos.x + 4.8, 3.2, _actorPos.z + zOffset);
          } else if (cfg.followTarget === 'staff') {
            built.staffRigs[0].group.getWorldPosition(_actorPos);
            _targetLookAt.set(_actorPos.x, 0.75, _actorPos.z);
            _targetCamPos.set(_actorPos.x + 2.2, 2.75, _actorPos.z + 3.4);
          } else {
            _targetCamPos.set(...cfg.cameraPosition);
            _targetLookAt.set(...cfg.cameraTarget);
          }
          camera.position.lerp(_targetCamPos, alpha);
          controls.target.lerp(_targetLookAt, alpha);
        }
      }

      // 仰拍時鏡頭低於注視點（超出 OrbitControls 的俯角限制），回到上方之前先不交給 controls，避免畫面跳動
      if (inWalk) {
        // 參觀視角自己控制鏡頭
      } else if (!inShowcase && camera.position.y >= controls.target.y) {
        controls.update();
        if (!activeId) clampPan();
      } else if (!inShowcase) {
        camera.lookAt(controls.target);
      }
      wasShowcase = inShowcase;

      // 建築攝影式「移軸」：低角度時把成像往下移，地平線落在畫面上方約 1/3、模型在中下方；
      // 俯角越大（> 35°）或點選物件對焦時，移軸逐漸歸零
      {
        camera.getWorldDirection(_lensDir);
        const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(-THREE.MathUtils.clamp(_lensDir.y, -1, 1)));
        // 0°～12° 平視時移軸逐漸歸零（地平線回到畫面中央，模型不會被推到畫面下緣）
        // 對焦物件時（內頁橫幅）：頂部固定按鈕列約佔 64px，把成像往下移半個按鈕列高度，
        // 讓物件落在按鈕下方可見區域的正中間
        const want = inWalk
          ? 0
          : activeId
          ? FOCUS_HEADER_PX / Math.max(1, lastH)
          : LENS_SHIFT_NDC *
            THREE.MathUtils.clamp((35 - pitchDeg) / 20, 0, 1) *
            THREE.MathUtils.clamp(pitchDeg / 12, 0, 1);
        lensShift += (want - lensShift) * alpha;
        if (Math.abs(lensShift) < 1e-4) {
          if (camera.view) camera.clearViewOffset();
        } else {
          const vw = lastW;
          const vh = lastH;
          camera.setViewOffset(vw, vh, 0, -lensShift * vh * 0.5, vw, vh);
        }
      }
      built.update(dt, elapsedSec, camera.quaternion);
      backdrop.update(camera, dt);
      // 手機和電腦：樹木、河岸草叢換成照片替身（植物是陸續載入的，每 30 格檢查一次）；網址 ?impostor=0 關閉
      if (useImpostors && ++impostorTick % 30 === 0) upgradeToImpostors(renderer, scene);
      if (debugEl) {
        // 除錯開關（只在 ?debug=1 時有效）：&noveg 隱藏樹、&noriver 隱藏河岸草叢、&noshadow 關影子、&nofx 關後製
        const veg = scene.getObjectByName('vegetation');
        if (veg && dbgQ.has('noveg')) veg.visible = false;
        const rs = scene.getObjectByName('riverside');
        if (rs && dbgQ.has('noriver')) rs.visible = false;
        if (dbgQ.has('noshadow')) renderer.shadowMap.enabled = false;
      }
      if (pipeline && !(debugEl && dbgQ.has('nofx'))) {
        if (selectedIdRef.current !== outlinedId) {
          outlinedId = selectedIdRef.current;
          pipeline.setSelected(collectInteractiveMeshes(built.root, outlinedId));
        }
        pipeline.render(elapsedSec);
      } else {
        renderer.render(scene, camera);
      }
      const cw = container?.clientWidth || initW;
      const ch = container?.clientHeight || initH;
      if (onSelectRef.current) updateHotspots(cw, ch);

      // 第一格模型畫好就收起載入畫面，不等外圍的樹木
      if (!readySent) {
        readySent = true;
        onReadyRef.current?.();
      }

      // 由內往外分批建外圍環境：模型已經先畫出來了，之後每畫一格再補上一批（地面 → 河流 → 樹木草叢 → 遠山 → 清晰天空）
      const nextStage = backdrop.stages.shift();
      if (nextStage) nextStage();

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    // 先跑幾個空白影格量螢幕更新率，再開始渲染
    {
      const stamps: number[] = [];
      const probe = (t: number) => {
        if (disposed) return;
        stamps.push(t);
        if (stamps.length < 10) {
          rafId = requestAnimationFrame(probe);
          return;
        }
        const gaps = stamps.slice(1).map((v, i) => v - stamps[i]).sort((a, b) => a - b);
        refreshMs = Math.max(4, gaps[Math.floor(gaps.length / 2)]);
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(probe);
    }

    // 看不到 3D 畫面（捲到下面看內容）時暫停繪圖，手機捲動才不會卡；上下各多留 100px，快捲回來時先開始畫
    const visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        offscreen = !entry.isIntersecting;
        if (!offscreen && loopIdle && !disposed) {
          loopIdle = false;
          lastTime = performance.now(); // 從暫停的地方接著動，不會一次跳一大段
          rafId = requestAnimationFrame(tick);
        }
      },
      { rootMargin: '100px 0px' },
    );
    visibilityObserver.observe(container);

    return () => {
      disposed = true;
      visibilityObserver.disconnect();
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      debugEl?.remove();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointercancel', handlePointerCancel);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointerdown', onTouchPointerDown);
      renderer.domElement.removeEventListener('pointermove', onTouchPointerMove);
      renderer.domElement.removeEventListener('pointerup', onTouchPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onTouchPointerUp);
      controls.dispose();
      resetViewRef.current = () => {};
      built.dispose();
      backdrop.dispose();
      envRT?.dispose();
      pipeline?.dispose();
      disposeSkinTextures?.();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-canvas p-6">
        <div className="max-w-lg text-center">
          <img
            src={import.meta.env.BASE_URL + "assets/photos/brand_room_day.jpg"}
            alt="鸚鵡客棧住宿空間白天實景"
            className="mx-auto mb-4 max-h-64 rounded-lg border border-line-strong object-cover"
            referrerPolicy="no-referrer"
          />
          <p className="text-sm text-ink-body">
            目前裝置無法啟動 3D 畫面，請直接透過右上角導覽選單探索鸚鵡客棧八大空間與服務。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-canvas">
      <div
        ref={mountRef}
        className={`h-full w-full ${selectedObjectId ? 'pointer-events-none' : ''}`}
      />
      {/* 主視覺前景：畫面下三分之一輕微壓暗（電影感） */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[38%]"
        style={{ background: 'linear-gradient(to bottom, rgba(16,22,20,0), rgba(16,22,20,0.34))' }}
      />


      {/* Crisp DOM Hotspot Pins projected from exact 3D anchors（展示模式時隱藏） */}
      {onSelectObject && <div className={`pointer-events-none absolute inset-0 overflow-hidden ${showcase ? 'hidden' : ''}`}>
        {INTERACTIVE_OBJECTS.map((obj) => {
          const isSelected = selectedObjectId === obj.id;
          const isHovered = hoveredId === obj.id;
          return (
            <button
              key={obj.id}
              ref={(node) => {
                if (node) hotspotRefs.current.set(obj.id, node);
                else hotspotRefs.current.delete(obj.id);
              }}
              type="button"
              onClick={() => onSelectObject(obj.id)}
              onMouseEnter={() => setHoveredId(obj.id)}
              onMouseLeave={() => setHoveredId(null)}
              aria-label={`聚焦物件 ${obj.shortLabel}`}
              style={{ opacity: 0 }}
              // 玻璃感標籤：底色只有 25% 不透明＋強背景模糊與提飽和；細白邊、柔和陰影與文字光暈維持辨識度
              className={`hotspot-pin absolute left-0 top-0 flex items-center rounded-full border px-3 py-1 text-xs font-semibold whitespace-nowrap backdrop-blur-xl backdrop-saturate-[1.8] shadow-[0_4px_14px_rgba(28,22,16,0.22),inset_0_1px_0_rgba(255,255,255,0.6)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                isSelected
                  ? 'z-30 border-white/45 bg-accent/25 text-white [text-shadow:0_1px_3px_rgba(60,20,10,0.75)]'
                  : isHovered
                    ? 'z-20 border-white/40 bg-ink/25 text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.75)]'
                    : 'z-10 border-white/70 bg-surface/25 text-ink [text-shadow:0_0_4px_rgba(255,253,248,0.95),0_0_10px_rgba(255,253,248,0.8)] hover:border-white/45 hover:bg-accent/25 hover:text-white hover:[text-shadow:0_1px_3px_rgba(60,20,10,0.75)]'
              }`}
            >
              <span>{obj.shortLabel}</span>
            </button>
          );
        })}
      </div>}
    </div>
  );
}
