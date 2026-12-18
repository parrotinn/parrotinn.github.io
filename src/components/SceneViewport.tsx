import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FLOOR_DIMS, INTERACTIVE_OBJECTS, OVERVIEW_CAMERA } from '../data/initialData';
import { buildParrotInnScene, type BuiltParrotInnScene } from '../scene/parrotInnScene';
import { stepShuttleCarMotion } from '../scene/shuttleCar';
import type { InteractiveObjectId } from '../types/inn';

interface SceneViewportProps {
  selectedObjectId: InteractiveObjectId | null;
  onSelectObject: (id: InteractiveObjectId) => void;
  onSceneReady?: () => void;
  onWebglError?: (msg: string) => void;
}

const _proj = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _actorPos = new THREE.Vector3();
const _clampDelta = new THREE.Vector3();

// 鏡頭可平移的合理範圍（鏡頭注視點的 X／Z 範圍，涵蓋室內、陽台與門口道路）
const PAN_LIMIT = { minX: -6.2, maxX: 7.2, minZ: -3.6, maxZ: 3.8 };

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
}: SceneViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hotspotRefs = useRef<Map<InteractiveObjectId, HTMLButtonElement>>(new Map());
  const selectedIdRef = useRef<InteractiveObjectId | null>(selectedObjectId);
  const onSelectRef = useRef(onSelectObject);
  const onReadyRef = useRef(onSceneReady);
  const onErrorRef = useRef(onWebglError);
  const transitionActiveRef = useRef(false);
  const resetViewRef = useRef<() => void>(() => {});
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
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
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
    renderer.toneMappingExposure = 0.95;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
    scene.background = new THREE.Color(0xeae0cf);
    scene.fog = new THREE.Fog(0xeae0cf, 24, 52);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
    } catch {
      // Proceed gracefully with studio lights if PMREM fails on constrained WebGL drivers
    } finally {
      roomEnv.dispose();
      pmrem.dispose();
    }

    // Camera
    const camera = new THREE.PerspectiveCamera(42, initW / Math.max(1, initH), 0.1, 80);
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
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    controls.screenSpacePanning = false; // 沿地面平移，鏡頭高度不變
    controls.enableRotate = true;
    controls.maxPolarAngle = Math.PI * 0.45;
    controls.minPolarAngle = 0.15;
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

    controls.addEventListener('start', () => {
      if (!selectedIdRef.current) {
        transitionActiveRef.current = false;
      }
    });

    // Warm / Cool Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(0xf3f7fb, 0x9b8464, 0.62);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffecc9, 1.48);
    keyLight.position.set(-7, 15, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 38;
    keyLight.shadow.camera.left = -13;
    keyLight.shadow.camera.right = 13;
    keyLight.shadow.camera.top = 11;
    keyLight.shadow.camera.bottom = -11;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xcde0f0, 0.55);
    rimLight.position.set(12, 8, -9);
    scene.add(rimLight);

    let built: BuiltParrotInnScene;
    try {
      built = buildParrotInnScene(renderer);
      scene.add(built.root);
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    } catch {
      controls.dispose();
      envRT?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      setWebglUnavailable(true);
      onErrorRef.current?.('目前瀏覽器 3D 場景載入異常，已切換為平面圖與資訊導覽模式。');
      return;
    }

    onReadyRef.current?.();

    // Raycasting for clicking 3D objects directly (throttled & skipped while orbiting)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let isPointerDown = false;
    let lastHoverRayMs = 0;
    let lastW = initW;
    let lastH = initH;

    const handlePointerDown = (e: PointerEvent) => {
      isPointerDown = true;
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerCancel = () => {
      isPointerDown = false;
    };

    const handlePointerUp = (e: PointerEvent) => {
      isPointerDown = false;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(built.interactables, true);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.interactiveObjectId as InteractiveObjectId | undefined;
        if (hitId) {
          onSelectRef.current(hitId);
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
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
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

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      const elapsedSec = now / 1000;

      // 1. Update shuttle car moving back & forth, parking cleanly at road end after 3 round-trips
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

        // Female staff (priority 1) yields strictly to male staff (priority 0)
        if (ri === 1 && built.staffRigs.length > 0) {
          if (rig.yieldTimer > 0) {
            rig.yieldTimer = Math.max(0, rig.yieldTimer - dt);
          } else {
            const male = built.staffRigs[0];
            const currDist = Math.hypot(
              rig.group.position.x - male.group.position.x,
              rig.group.position.z - male.group.position.z,
            );
            const nextDist = Math.hypot(
              nextX - male.group.position.x,
              nextZ - male.group.position.z,
            );
            if (nextDist < currDist && nextDist < 1.05) {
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
        if (rig.direction === 1 && rig.segmentT >= 1) {
          rig.segmentT = 0;
          rig.segmentIndex = (rig.segmentIndex + 1) % wpLen;
          if (rig.segmentIndex % 2 === 1) {
            rig.pauseTimer = rig.pauseDuration;
          }
        } else if (rig.direction === -1 && rig.segmentT <= 0) {
          rig.segmentT = 1;
          rig.segmentIndex = (rig.segmentIndex + wpLen - 1) % wpLen;
          if (rig.segmentIndex % 2 === 1) {
            rig.pauseTimer = rig.pauseDuration;
          }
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

      if (!activeId) {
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

      controls.update();
      if (!activeId) clampPan();
      built.update(dt, elapsedSec, camera.quaternion);
      renderer.render(scene, camera);
      const cw = container?.clientWidth || initW;
      const ch = container?.clientHeight || initH;
      updateHotspots(cw, ch);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    }

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointercancel', handlePointerCancel);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      resetViewRef.current = () => {};
      built.dispose();
      envRT?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-[#EFE8DA] p-6">
        <div className="max-w-lg text-center">
          <img
            src="/assets/parrot-inn/floorplan_exact.png"
            alt="鸚鵡客棧單層樓平面圖"
            className="mx-auto mb-4 max-h-64 rounded-lg border border-[#28221B]/15 object-contain bg-white p-2"
            referrerPolicy="no-referrer"
          />
          <p className="text-sm text-[#574E42]">
            目前裝置無法啟動 3D 畫面，請直接透過下方物件導覽探索鸚鵡客棧八大空間與服務。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F3ECE0]">
      <div
        ref={mountRef}
        className={`h-full w-full ${selectedObjectId ? 'pointer-events-none' : ''}`}
      />

      {/* 重置視角按鈕（僅在總覽模式顯示） */}
      {!selectedObjectId && (
        <button
          type="button"
          onClick={() => resetViewRef.current()}
          aria-label="重置視角"
          className="absolute bottom-4 right-4 z-20 flex items-center gap-1.5 rounded-xl border border-[#28221B]/15 bg-[#FFFDF8]/95 px-3.5 py-2 text-xs font-semibold text-[#28221B] shadow-md transition-colors hover:border-[#B84A2A] hover:bg-[#B84A2A] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B84A2A]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          重置視角
        </button>
      )}

      {/* Crisp DOM Hotspot Pins projected from exact 3D anchors */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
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
              className={`absolute left-0 top-0 flex items-center rounded-full border px-3 py-1 text-xs font-medium shadow-md transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B84A2A] ${
                isSelected
                  ? 'z-30 border-[#B84A2A] bg-[#B84A2A] text-white'
                  : isHovered
                    ? 'z-20 border-[#28221B] bg-[#28221B] text-[#FFFDF8]'
                    : 'z-10 border-[#28221B]/20 bg-[#FFFDF8]/95 text-[#28221B] hover:border-[#B84A2A] hover:bg-[#B84A2A] hover:text-white'
              }`}
            >
              <span>{obj.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
