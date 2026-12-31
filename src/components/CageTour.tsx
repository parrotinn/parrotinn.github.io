import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize } from 'lucide-react';
import * as THREE from 'three';
import { useTourFullscreen } from '../utils/useTourFullscreen';

/**
 * 鳥籠導覽：從四種鳥籠裡面往外看的 360° 照片
 * - 全景檔案：public/tour/360/cage-*_4k|8k.webp；先顯示 4K，電腦版再補上 8K
 */

// yaw、pitch＝打開時的角度：面向籠門
const CAGES = [
  { id: 'cage-small', label: '小籠', yaw: 1, pitch: 9 },
  { id: 'cage-2x15', label: '兩乘一點五尺籠', yaw: 0, pitch: 9 },
  { id: 'cage-medium', label: '中籠', yaw: 1.5, pitch: -5 },
  { id: 'cage-large', label: '大籠', yaw: 0, pitch: 9 },
];
type Cage = (typeof CAGES)[number];

// 籠子裡空間小，上下視角比 3D導覽 再廣一點
const FOV_WIDE = 82;
const FOV_TALL = 86;
const FADE_MS = 500;
const PITCH_LIMIT = 85;
const rad = THREE.MathUtils.degToRad;
const urlOf = (c: Cage, size: '4k' | '8k') => `${import.meta.env.BASE_URL}tour/360/${c.id}_${size}.webp`;

type Status = 'loading' | 'ready' | 'error';

export function CageTour() {
  const { rootRef, full, setFull } = useTourFullscreen();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const showRef = useRef<((c: Cage) => void) | null>(null);
  const [cage, setCage] = useState(CAGES[1]); // 預設兩乘一點五尺籠
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setStatus('error');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const el = renderer.domElement;
    el.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none';
    mount.appendChild(el);
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const sharp = !coarse && renderer.capabilities.maxTextureSize >= 8192;
    const aniso = renderer.capabilities.getMaxAnisotropy();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(FOV_WIDE, 1, 0.1, 200);
    const sphere = new THREE.SphereGeometry(50, 128, 64);
    sphere.scale(-1, 1, 1);
    const mat = new THREE.MeshBasicMaterial();
    const ball = new THREE.Mesh(sphere, mat);
    ball.visible = false;
    scene.add(ball);

    let yaw = 0;
    let pitch = 0;
    let fadeStart = 0;
    let token = 0;
    let disposed = false;

    const load = async (url: string) => {
      const t = await new THREE.TextureLoader().loadAsync(url);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = aniso;
      return t;
    };
    const setMap = (t: THREE.Texture) => {
      mat.map?.dispose();
      mat.map = t;
      mat.needsUpdate = true;
      ball.visible = true;
    };
    showRef.current = async (c) => {
      const mine = ++token;
      const stale = () => mine !== token || disposed;
      setStatus('loading');
      try {
        const tex = await load(urlOf(c, '4k'));
        if (stale()) return tex.dispose();
        setMap(tex);
        ({ yaw, pitch } = c);
        fadeStart = performance.now();
        setStatus('ready');
      } catch {
        if (!stale()) setStatus('error');
        return;
      }
      if (!sharp) return;
      const fine = await load(urlOf(c, '8k')).catch(() => null); // 補不到 8K 就維持 4K
      if (!fine) return;
      if (stale()) return fine.dispose();
      setMap(fine);
    };

    let drag: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (drag) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      const k = camera.fov / Math.max(1, el.clientHeight);
      yaw -= (e.clientX - drag.x) * k;
      pitch = THREE.MathUtils.clamp(pitch + (e.clientY - drag.y) * k, -PITCH_LIMIT, PITCH_LIMIT);
      drag.x = e.clientX;
      drag.y = e.clientY;
    };
    const onEnd = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      el.style.cursor = 'grab';
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onEnd);
    el.addEventListener('pointercancel', onEnd);

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth;
      const h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = w < h ? FOV_TALL : FOV_WIDE;
      camera.updateProjectionMatrix();
    });
    ro.observe(mount);

    renderer.setAnimationLoop(() => {
      mat.color.setScalar(Math.min(1, (performance.now() - fadeStart) / FADE_MS)); // 換籠子時由暗轉亮
      const b = rad(yaw);
      const p = rad(pitch);
      camera.lookAt(Math.sin(b) * Math.cos(p), Math.sin(p), -Math.cos(b) * Math.cos(p));
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      showRef.current = null;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      mat.map?.dispose();
      [mat, sphere, renderer].forEach((x) => x.dispose());
      el.remove();
    };
  }, []);

  useEffect(() => {
    showRef.current?.(cage);
  }, [cage]);

  return (
    <div
      ref={rootRef}
      data-no-swipe
      data-cage-tour={`${cage.id} ${status}`}
      className={`select-none overflow-hidden bg-[#2a2622] ${
        full ? 'fixed inset-0 z-[200] h-dvh w-full' : 'relative h-[70vh] min-h-[420px] w-full rounded-2xl border border-line'
      }`}
    >
      <div ref={mountRef} className="absolute inset-0" />
      <div
        role="group"
        aria-label="切換鳥籠"
        className="pointer-events-none absolute left-[max(12px,env(safe-area-inset-left))] right-[max(12px,env(safe-area-inset-right))] top-[max(12px,env(safe-area-inset-top))] flex flex-wrap gap-1.5 sm:justify-end"
      >
        {CAGES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c === cage}
            onClick={() => setCage(c)}
            className={`ui-hit relative pointer-events-auto min-h-9 whitespace-nowrap rounded-lg px-3 text-xs font-semibold backdrop-blur-sm transition-colors ${
              c === cage ? 'bg-white text-ink shadow' : 'bg-black/45 text-white hover:bg-black/60'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="pointer-events-none absolute bottom-[max(12px,env(safe-area-inset-bottom))] left-[max(12px,env(safe-area-inset-left))] max-w-[calc(100%-80px)] rounded-lg bg-black/45 px-2.5 py-1.5 text-xs leading-4 text-white">
        {status === 'loading' ? '載入中…' : status === 'error' ? '這張照片載入失敗，請重新整理' : `${cage.label}內視角・拖曳環視`}
      </div>
      <button
        type="button"
        aria-label={full ? '離開全螢幕' : '全螢幕'}
        onClick={() => setFull(!full)}
        className="absolute bottom-[max(12px,env(safe-area-inset-bottom))] right-[max(12px,env(safe-area-inset-right))] grid h-11 w-11 place-items-center rounded-lg bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/60"
      >
        {full ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
      </button>
    </div>
  );
}
