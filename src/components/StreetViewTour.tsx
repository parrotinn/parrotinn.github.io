import { useEffect, useRef, useState } from 'react';
import { DoorOpen, Maximize, Minimize } from 'lucide-react';
import * as THREE from 'three';
import { levelOf } from '../utils/tourLevel';
import { useTourFullscreen } from '../utils/useTourFullscreen';

/**
 * 3D導覽（實景導覽、陽台導覽）：客棧住宿空間＋陽台的 360° 全景漫遊
 * - 電腦：地面箭頭跟著滑鼠，按一下走到箭頭處；手機：按畫面下方箭頭前進一格；遠方點兩下跳到最遠點
 * - 全景檔案：public/tour/360/點位_燈光（陽台再加 _布簾）_4k|8k.webp，照片正中央＝西方
 * - 先顯示 4K，停下來後自動補上清楚版：電腦 8K、手機 6K（撐不住的手機自動維持 4K）
 */

type Time = 'morning' | 'nap' | 'evening' | 'dim' | 'nightlight';
type Box = 'multi' | 'single' | 'dual' | 'big';

const TIMES: { id: Time; label: string }[] = [
  { id: 'morning', label: '早上' },
  { id: 'nap', label: '午睡' },
  { id: 'evening', label: '晚上' },
  { id: 'dim', label: '小夜燈' },
  { id: 'nightlight', label: '獨立夜燈' },
];
/** 可以進陽台的時段；午睡、夜燈沒有拍陽台，選了只跳提醒 */
const opensBalcony = (time: Time) => time === 'morning' || time === 'evening';
const NOTICE_MS = 3500;
const BOXES: { id: Box; label: string }[] = [
  { id: 'multi', label: '多功能陽台' },
  { id: 'single', label: '單包廂' },
  { id: 'dual', label: '雙包廂' },
  { id: 'big', label: '超大包廂' },
];

// 停留點座標（公分）：x 由西往東、z 由北往南
const NODES: Record<string, [number, number]> = {
  'c2-1': [143, 345], 'c3-2': [315, 345], 'c5-1': [487, 345], 'c6-1': [602, 345],
  'a6-3': [602, 115], 'a5-3': [487, 115], 'a3-4': [315, 115], 'a2-3': [143, 115],
  'a7-3': [720, 115], 'a8-3': [850, 115], 'b8-3': [850, 268], 'c8-1': [850, 345], 'c7-1': [720, 345], 'b7-3': [720, 268],
};
const LINKS = [
  'c2-1 c3-2', 'c3-2 c5-1', 'c5-1 c6-1', 'c6-1 a6-3', 'c6-1 c7-1', 'a6-3 a5-3', 'a5-3 a3-4', 'a3-4 a2-3', 'a2-3 c2-1',
  'a6-3 a7-3', 'a7-3 a8-3', 'a7-3 b7-3', 'a8-3 b8-3', 'b7-3 b8-3', 'b7-3 c7-1', 'b8-3 c8-1', 'c7-1 c8-1',
].map((s) => s.split(' '));
const DOOR_BEARING: Record<string, number> = { 'a7-3>a6-3': 260 }; // 門口實際打開的那一扇

const isBalcony = (id: string) => NODES[id][0] > 688;
const bearing = (a: string, b: string) =>
  (Math.atan2(NODES[b][0] - NODES[a][0], -(NODES[b][1] - NODES[a][1])) * 180) / Math.PI;
const meters = (a: string, b: string) => Math.hypot(NODES[b][0] - NODES[a][0], NODES[b][1] - NODES[a][1]) / 100;
const neighbors = (id: string) => LINKS.filter((l) => l.includes(id)).map((l) => (l[0] === id ? l[1] : l[0]));
/** 角度差，-180～180 */
const turn = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;
/** C6-1 與 C7-1 中間隔著玻璃，只能一格一格走，不能從遠處直接跳過去 */
const singleStep = (a: string, b: string) => [a, b].sort().join() === 'c6-1,c7-1';

interface View {
  at: string;
  time: Time;
  box: Box;
}
const keyOf = (v: View, id = v.at) => `${id}_${v.time}${isBalcony(id) ? `_${v.box}` : ''}`;
const canWalk = (v: View, id: string) => !isBalcony(id) || opensBalcony(v.time);
const urlOf = (key: string, size: '4k' | '8k') => `${import.meta.env.BASE_URL}tour/360/${key}_${size}.webp`;

/** 同一個方向一路走到底會經過的點，由近到遠 */
function lineOf(v: View, first: string): string[] {
  const out = [first];
  if (singleStep(v.at, first)) return out;
  const dir = bearing(v.at, first);
  let here = first;
  for (;;) {
    const next = neighbors(here).find(
      (n) =>
        n !== v.at && !out.includes(n) && canWalk(v, n) && !singleStep(here, n) && Math.abs(turn(bearing(here, n), dir)) < 25,
    );
    if (!next) return out;
    out.push(next);
    here = next;
  }
}

const EYE = 1.48; // 相機高度（公尺）
// 上下視角（些微廣角）：直的畫面 76、電腦 72；手機轉橫本來就很寬，用 64
const FOV_TALL = 76;
const FOV_DESKTOP = 72;
const FOV_TOUCH_WIDE = 64;
const FADE_MS = 700;
const PITCH_LIMIT = 85;
const REACH_ANGLE = 60; // 指的方向左右 60 度內有路才能走
const rad = THREE.MathUtils.degToRad;

// 手機停下來看時換成 6K。載入前先記一筆，成功後清掉；下次打開還留著就代表上次撐不住當掉，這支手機改回只用 4K
const PHONE_WIDTH = 6144;
const PHONE_WAIT_MS = 1200;
const SHARP_KEY = 'tour-phone-sharp';
const sharpMark = (v?: 'try' | 'off' | null) => {
  try {
    if (v === undefined) return localStorage.getItem(SHARP_KEY);
    if (v === null) localStorage.removeItem(SHARP_KEY);
    else localStorage.setItem(SHARP_KEY, v);
    return v;
  } catch {
    return 'off'; // 不能記錄就不冒險
  }
};

type Status = 'loading' | 'ready' | 'error';
interface Aim {
  to: string;
  far: string;
  way: number;
  dir: [number, number];
  reach: number;
  max: number;
  floor: boolean;
}

/** from='balcony'：直接站在陽台（A7-3），朝 C8 牆角看 */
export function StreetViewTour({ from }: { from?: 'balcony' } = {}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const { rootRef, full, setFull } = useTourFullscreen();
  const [view, setView] = useState<View>({ at: from === 'balcony' ? 'a7-3' : 'c2-1', time: 'morning', box: 'multi' });
  const [status, setStatus] = useState<Status>('loading');
  const [touch, setTouch] = useState(false);
  const [notice, setNotice] = useState<{ time: Time; inside: boolean; n: number } | null>(null);
  const [noticeOn, setNoticeOn] = useState(false);
  const travelRef = useRef<number | undefined>(undefined);
  const goRef = useRef<(from: View, to: string) => void>(() => {});
  const showRef = useRef<((v: View, travel?: number) => void) | null>(null);

  /** 午睡、夜燈不能進陽台：畫面中間跳提醒，幾秒後自動消失。inside＝人已經在陽台 */
  const warn = (time: Time, inside: boolean) => {
    setNotice((o) => ({ time, inside, n: (o?.n ?? 0) + 1 }));
    setNoticeOn(true);
  };
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNoticeOn(false), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => setNoticeOn(false), [view]);

  goRef.current = (from, to) => {
    if (!canWalk(from, to)) return warn(from.time, false);
    travelRef.current = bearing(from.at, to); // 移動後面向行進方向
    setView({ ...from, at: to });
  };

  // 場景只建立一次，切換燈光／布簾／停留點都只換貼圖
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const el = renderer.domElement;
    el.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none';
    mount.appendChild(el);
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    let fov = coarse ? FOV_TALL : FOV_DESKTOP;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 200);
    const aniso = renderer.capabilities.getMaxAnisotropy();
    const sharp = !coarse && renderer.capabilities.maxTextureSize >= 8192;
    if (coarse && sharpMark() === 'try') sharpMark('off');
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    let phoneSharp =
      coarse && !saveData && renderer.capabilities.maxTextureSize >= PHONE_WIDTH && 'createImageBitmap' in window && sharpMark() !== 'off';
    const clearTry = () => {
      if (sharpMark() === 'try') sharpMark(null);
    };
    window.addEventListener('pagehide', clearTry);

    // 兩層全景球：上層淡入新畫面，下層保留舊畫面，避免黑屏
    const sphere = new THREE.SphereGeometry(50, 128, 64);
    sphere.scale(-1, 1, 1);
    const makeLayer = () => {
      const m = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      scene.add(m);
      return m;
    };
    let back = makeLayer();
    let front = makeLayer();

    // 貼在地面的圖案：電腦是跟著滑鼠的圓盤，手機是畫面下方的白色箭頭
    const paint = (draw: (g: CanvasRenderingContext2D) => void) => {
      const c = document.createElement('canvas');
      c.width = c.height = 512;
      const g = c.getContext('2d')!;
      g.lineCap = g.lineJoin = 'round';
      draw(g);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = aniso;
      return t;
    };
    const vee = (g: CanvasRenderingContext2D, width: number, color: string) => {
      g.lineWidth = width;
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(146, 308);
      g.lineTo(256, 198);
      g.lineTo(366, 308);
      g.stroke();
    };
    const discTex = paint((g) => {
      g.beginPath();
      g.arc(256, 256, 212, 0, 7);
      g.fillStyle = 'rgba(225,225,222,.5)';
      g.fill();
      g.lineWidth = 20;
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.stroke();
      vee(g, 44, 'rgba(52,50,47,.92)');
    });
    const arrowTex = paint((g) => {
      g.shadowColor = 'rgba(0,0,0,.75)';
      g.shadowBlur = 24;
      g.shadowOffsetY = 26;
      vee(g, 54, '#fff');
    });
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    const markMat = new THREE.MeshBasicMaterial({ map: discTex, transparent: true, depthTest: false, depthWrite: false });
    const mark = new THREE.Mesh(plane, markMat);
    mark.renderOrder = 10;
    mark.visible = false;
    scene.add(mark);

    let current: View | null = null;
    let ways: { to: string; deg: number }[] = [];
    let yaw = from === 'balcony' ? 148 : 90;
    let pitch = -6;
    let fading = false;
    let fadeStart = 0;
    let fovFrom = fov;
    let busy = false; // 移動中不再接受點擊，點兩下的第二下才不會多走一次
    let markOn = false;
    let isTouch = coarse;
    let mouse: THREE.Vector2 | null = null;
    let aim: Aim | null = null;
    let token = 0;
    let disposed = false;
    setTouch(coarse);

    // 只快取下載好的檔案，貼圖用完就釋放，手機記憶體才夠
    const blobs = new Map<string, Promise<Blob>>();
    const grab = (url: string) => {
      let p = blobs.get(url);
      if (!p) {
        p = fetch(url).then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.blob();
        });
        p.catch(() => blobs.delete(url));
        blobs.set(url, p);
        if (blobs.size > 24) blobs.delete(blobs.keys().next().value!);
      }
      return p;
    };
    const load = async (url: string) => {
      const src = URL.createObjectURL(await grab(url));
      try {
        const t = await new THREE.TextureLoader().loadAsync(src);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = aniso;
        return t;
      } finally {
        URL.revokeObjectURL(src);
      }
    };

    const loadPhone = async (url: string) => {
      const img = await createImageBitmap(await grab(url), {
        resizeWidth: PHONE_WIDTH,
        resizeHeight: PHONE_WIDTH / 2,
        resizeQuality: 'high',
      });
      if (img.width !== PHONE_WIDTH) {
        img.close();
        throw new Error('resize'); // 舊瀏覽器不支援縮圖
      }
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = aniso;
      t.flipY = false; // ImageBitmap 不會自動上下翻，改用貼圖座標翻
      t.repeat.y = -1;
      t.offset.y = 1;
      t.addEventListener('dispose', () => img.close());
      t.needsUpdate = true;
      return t;
    };

    showRef.current = async (v, travel) => {
      const mine = ++token;
      const key = keyOf(v);
      current = v;
      setStatus('loading');
      busy = true;
      try {
        const tex = await load(urlOf(key, '4k'));
        if (mine !== token || disposed) return tex.dispose();
        [back, front] = [front, back];
        back.renderOrder = 0;
        front.renderOrder = 1;
        if (back.material.map) back.material.opacity = 1;
        const setMap = (t: THREE.Texture) => {
          front.material.map?.dispose();
          front.material.map = t;
          front.material.needsUpdate = true;
        };
        setMap(tex);
        front.quaternion.copy(levelOf(key));
        front.material.opacity = 0;
        fovFrom = camera.fov;
        if (travel !== undefined) {
          yaw = travel;
          pitch = -6;
          fovFrom = fov - 6; // 往前「走」的感覺
        }
        fadeStart = performance.now();
        fading = true;
        // 陽台方向一律留著箭頭；時段不能進的，按了會跳提醒
        ways = neighbors(v.at)
          .map((to) => ({ to, deg: DOOR_BEARING[`${v.at}>${to}`] ?? bearing(v.at, to) }));
        setStatus('ready');
        // 先把隔壁停留點抓好，走過去才不用等
        ways.filter((w) => canWalk(v, w.to)).forEach((w) => void grab(urlOf(keyOf(v, w.to), '4k')).catch(() => {}));
        if (!sharp && !phoneSharp) return;
        await new Promise((r) => setTimeout(r, FADE_MS + (sharp ? 200 : PHONE_WAIT_MS)));
        if (mine !== token || disposed) return;
        if (phoneSharp) {
          sharpMark('try');
          const fine = await loadPhone(urlOf(key, '8k')).catch(() => null);
          if (!fine || mine !== token || disposed) {
            fine?.dispose();
            if (!fine) phoneSharp = false;
            clearTry();
            return;
          }
          setMap(fine);
          setTimeout(clearTry, 3000);
          return;
        }
        const fine = await load(urlOf(key, '8k')).catch(() => null); // 補不到 8K 就維持 4K
        if (!fine) return;
        if (mine !== token || disposed) return fine.dispose();
        setMap(fine);
      } catch {
        if (mine === token && !disposed) {
          busy = false;
          setStatus('error');
        }
      }
    };

    /** 畫面上某一點指到哪裡：floor＝指到走得到的地面，否則算遠方（最遠的點） */
    const raycaster = new THREE.Raycaster();
    const pick = (p: THREE.Vector2): Aim | null => {
      if (!current || !ways.length) return null;
      raycaster.setFromCamera(p, camera);
      const d = raycaster.ray.direction;
      const flat = Math.hypot(d.x, d.z) || 1e-6;
      const deg = (Math.atan2(d.x, -d.z) * 180) / Math.PI;
      const way = ways.reduce((a, b) => (Math.abs(turn(b.deg, deg)) < Math.abs(turn(a.deg, deg)) ? b : a));
      const off = Math.abs(turn(way.deg, deg));
      if (off > REACH_ANGLE) return null;
      const v = current;
      const reach = d.y < -0.01 ? (EYE * flat) / -d.y : Infinity;
      const line = lineOf(v, way.to);
      const far = line[line.length - 1];
      const max = Math.max(3, meters(v.at, far));
      const along = reach * Math.cos(rad(off));
      const passed = line.filter((id) => meters(v.at, id) <= along + 0.4);
      const to = reach > max + 1 ? far : (passed[passed.length - 1] ?? line[0]);
      return { to, far, way: way.deg, dir: [d.x / flat, d.z / flat], reach, max, floor: reach <= max + 1 };
    };
    const below = new THREE.Vector2(0, -0.62);
    const placeMark = () => {
      const p = isTouch ? below : mouse;
      aim = p && !busy ? pick(p) : null; // 沒路的方向不顯示圖案
      mark.visible = !!aim;
      if (!aim) {
        markOn = false;
        return;
      }
      if (isTouch) {
        const { way } = aim;
        aim.to = ways.find((w) => w.deg === way)!.to;
      }
      const r = THREE.MathUtils.clamp(aim.reach, isTouch ? 1.2 : 0.5, isTouch ? 3.4 : aim.max);
      mark.position.set(aim.dir[0] * r, -EYE, aim.dir[1] * r);
      const want = -rad(aim.way) - mark.rotation.y;
      mark.rotation.y += Math.atan2(Math.sin(want), Math.cos(want)) * (markOn ? 0.25 : 1);
      markOn = true;
      mark.scale.setScalar(isTouch ? 0.62 : 0.8 * Math.max(1, r / 4));
      markMat.map = isTouch ? arrowTex : discTex;
    };

    // 拖曳環視（滑鼠／手機單指）；不提供縮放
    const toNdc = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    };
    /** 手機：手指有沒有按在箭頭上（範圍放寬，比較好按） */
    const onMark = (e: MouseEvent) => {
      if (!mark.visible) return false;
      const v = mark.position.clone().project(camera);
      const r = el.getBoundingClientRect();
      return (
        Math.abs(((v.x + 1) / 2) * r.width + r.left - e.clientX) < 64 &&
        Math.abs(((1 - v.y) / 2) * r.height + r.top - e.clientY) < 44
      );
    };
    const track = (e: PointerEvent) => {
      const t = e.pointerType === 'touch';
      if (t !== isTouch) setTouch(t);
      isTouch = t;
      mouse = t ? null : toNdc(e);
    };
    let drag: { id: number; x: number; y: number; x0: number; y0: number } | null = null;
    let tap = { t: 0, x: 0, y: 0 };
    const onDown = (e: PointerEvent) => {
      track(e);
      if (drag) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      track(e);
      if (drag?.id !== e.pointerId) return;
      const k = camera.fov / Math.max(1, el.clientHeight);
      yaw -= (e.clientX - drag.x) * k;
      pitch = THREE.MathUtils.clamp(pitch + (e.clientY - drag.y) * k, -PITCH_LIMIT, PITCH_LIMIT);
      drag.x = e.clientX;
      drag.y = e.clientY;
    };
    const onCancel = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      el.style.cursor = 'grab';
    };
    const onLeave = () => {
      mouse = null;
    };
    const go = (to: string) => {
      busy = canWalk(current!, to);
      tap.t = 0;
      goRef.current(current!, to);
    };
    const onUp = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      const d = drag;
      onCancel(e);
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= 6 || busy) return;
      placeMark();
      if (aim && (isTouch ? onMark(e) : aim.floor)) return go(aim.to);
      const now = performance.now();
      if (now - tap.t < 350 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 40) {
        tap.t = 0;
        const k = pick(toNdc(e));
        if (k) go(k.to);
      } else tap = { t: now, x: e.clientX, y: e.clientY };
    };
    const onWheel = (e: WheelEvent) => e.preventDefault();
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onCancel);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('wheel', onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth;
      const h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      fov = w < h ? FOV_TALL : coarse ? FOV_TOUCH_WIDE : FOV_DESKTOP;
      if (!fading) camera.fov = fov;
      camera.updateProjectionMatrix();
    });
    ro.observe(mount);

    renderer.setAnimationLoop(() => {
      if (fading) {
        const t = Math.min(1, (performance.now() - fadeStart) / FADE_MS);
        const ease = t * t * (3 - 2 * t);
        front.material.opacity = ease;
        camera.fov = fovFrom + (fov - fovFrom) * ease;
        camera.updateProjectionMatrix();
        if (t >= 1) {
          fading = false;
          busy = false;
          back.material.opacity = 0;
        }
      }
      const b = rad(yaw);
      const p = rad(pitch);
      camera.lookAt(Math.sin(b) * Math.cos(p), Math.sin(p), -Math.cos(b) * Math.cos(p));
      camera.updateMatrixWorld();
      placeMark();
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      window.removeEventListener('pagehide', clearTry);
      clearTry();
      showRef.current = null;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      [back, front].forEach((m) => {
        m.material.map?.dispose();
        m.material.dispose();
      });
      [discTex, arrowTex, markMat, plane, sphere, renderer].forEach((x) => x.dispose());
      el.remove();
    };
  }, []);

  useEffect(() => {
    showRef.current?.(view, travelRef.current);
    travelRef.current = undefined;
  }, [view]);

  const balcony = isBalcony(view.at);
  const group = <T extends string>(label: string, items: { id: T; label: string }[], now: T, pickItem: (id: T) => void, door?: (id: T) => boolean) => (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 sm:justify-end sm:gap-1.5">
      {items.map((i) => (
        <button
          key={i.id}
          type="button"
          aria-pressed={i.id === now}
          onClick={() => pickItem(i.id)}
          className={`ui-hit relative pointer-events-auto inline-flex min-h-9 items-center gap-0.5 whitespace-nowrap rounded-lg px-2 text-xs sm:px-3 font-semibold backdrop-blur-sm transition-colors ${
            i.id === now ? 'bg-white text-ink shadow' : 'bg-black/45 text-white hover:bg-black/60'
          }`}
        >
          {door?.(i.id) && <DoorOpen aria-hidden className={`h-3.5 w-3.5 ${i.id === now ? 'text-[#A86A00]' : 'text-[#F2C14E]'}`} />}
          {i.label}
        </button>
      ))}
    </div>
  );

  return (
    <div
      ref={rootRef}
      data-no-swipe
      data-tour={`${keyOf(view)} ${status}`}
      className={`select-none overflow-hidden bg-[#2a2622] ${
        full ? 'fixed inset-0 z-[200] h-dvh w-full' : 'relative h-[70vh] min-h-[420px] w-full rounded-2xl border border-line'
      }`}
    >
      <div ref={mountRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute left-[max(12px,env(safe-area-inset-left))] right-[max(12px,env(safe-area-inset-right))] top-[max(12px,env(safe-area-inset-top))] flex flex-col items-start gap-1.5 sm:items-end">
        {group(
          '切換時間或燈光（有門的時段可以進陽台）',
          TIMES,
          view.time,
          (time) => (balcony && !opensBalcony(time) ? warn(time, true) : setView({ ...view, time })),
          opensBalcony,
        )}
        {balcony && group('切換包廂', BOXES, view.box, (box) => setView({ ...view, box }))}
      </div>
      <div
        role="status"
        className={`pointer-events-none absolute left-1/2 top-1/2 w-max max-w-[min(340px,calc(100%-48px))] -translate-x-1/2 -translate-y-1/2 text-balance rounded-2xl bg-[#1e1a16]/90 px-6 py-5 text-center text-white transition-[opacity,visibility] duration-300 motion-reduce:transition-none ${
          noticeOn ? 'visible opacity-100' : 'invisible opacity-0'
        }`}
      >
        {notice && (
          <>
            <b className="block text-lg leading-normal">「{TIMES.find((t) => t.id === notice.time)!.label}」時段不能進入陽台</b>
            <span className="mt-1.5 block text-sm leading-relaxed text-white/90">
              陽台光線太亮，
              <br />
              突然切換會讓你的眼睛不舒服。
              <br />
              {notice.inside ? '請先回到室內，再切換到這個時段。' : '請先切換到「早上」或「晚上」再進入。'}
            </span>
          </>
        )}
      </div>
      <div className="pointer-events-none absolute bottom-[max(12px,env(safe-area-inset-bottom))] left-[max(12px,env(safe-area-inset-left))] max-w-[calc(100%-80px)] rounded-lg bg-black/45 px-2.5 py-1.5 text-xs leading-4 text-white">
        {status === 'loading'
          ? '載入中…'
          : status === 'error'
            ? '這張照片載入失敗，請重新整理'
            : touch
              ? '按箭頭前進・點兩下到遠方'
              : '拖曳環視・按地上的箭頭走過去，遠方點兩下直接過去'}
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
