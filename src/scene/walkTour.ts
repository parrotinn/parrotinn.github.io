import * as THREE from 'three';

/**
 * 模型導覽的「參觀視角」：用人的高度從大門進去，一直走到使用者按停止。
 * 進門 → 走室內半圈到陽台門口 → 進陽台正中央看一圈 → 走回室內，走另外半圈回到大門內側
 * → 接回剛進門的那條走道，重複同一段路（每一輪＝室內一圈＋陽台一圈）
 */
const EYE = 1.6; // 含 10 公分地板
const SPEED = 0.9; // 公尺／秒
const FLY_SEC = 2.8;
const TURN_SEC = 16;
const GLANCE = 1.7; // 進陽台最後幾公尺，邊走邊把視線轉向北邊，之後往右看一圈剛好面向回程的門
type P = [number, number];
const curve = (pts: P[]) =>
  new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, EYE, z)), false, 'centripetal');

const ENTER: P[] = [[-6.1, 1.5], [-4.7, 1.5], [-3.5, 1.28]];
const SOUTH: P[] = [[-1.1, 1.22], [0.5, 1.2]]; // 南側走道，往東
const EAST: P[] = [[0.98, 0.75], [1.0, -0.35]]; // 陽台門前，往北
const NORTH: P[] = [[0.5, -1.08], [-1.45, -1.08], [-2.9, -1.05]]; // 北側走道，往西
const WEST: P[] = [[-3.45, -0.6], [-3.5, 0.4], [-3.1, 1.08]]; // 櫃台前，往南
const INTO_BALCONY: P[] = [[1.4, -0.8], [2.14, -0.85], [2.9, -0.62], [3.44, 0]];
const OUT_OF_BALCONY: P[] = [[3.44, 0], [2.95, -0.65], [2.14, -0.85], [1.4, -0.98]];

const FIRST = curve([...ENTER, ...SOUTH, ...EAST, ...INTO_BALCONY]);
const AGAIN = curve([...OUT_OF_BALCONY, ...NORTH, ...WEST, ...SOUTH, ...EAST, ...INTO_BALCONY]);
for (const c of [FIRST, AGAIN]) c.arcLengthDivisions = 1200; // 路線長，取樣要夠密，走起來速度才會一致

export type WalkTour = ReturnType<typeof createWalkTour>;

export function createWalkTour() {
  let phase: 'fly' | 'walk' | 'look' = 'fly';
  let path = FIRST;
  let t = 0;
  let dist = 0;
  let speed = 0;
  let yaw = 0;
  let turnFrom = 0;
  let turnBy = 0;
  const p0 = new THREE.Vector3();
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  /** 相機朝 -z，所以朝 (dx, dz) 走時的方向角 */
  const heading = (c: THREE.CatmullRomCurve3, d: number) => {
    const len = c.getLength();
    c.getPointAt(Math.min(1, d / len), pos);
    if (d + 0.05 >= len) c.getTangentAt(1, dir);
    else c.getPointAt(Math.min(1, (d + 0.7) / len), dir).sub(pos);
    return Math.atan2(-dir.x, -dir.z);
  };
  const smooth = (x: number) => x * x * (3 - 2 * x);

  return {
    start(camera: THREE.Camera) {
      phase = 'fly';
      path = FIRST;
      t = dist = speed = 0;
      p0.copy(camera.position);
      q0.copy(camera.quaternion);
      yaw = heading(FIRST, 0);
    },
    /** 走一格；look＝使用者拖曳多看的角度（弧度） */
    step(dt: number, camera: THREE.Camera, look: { x: number; y: number }) {
      t += dt;
      if (phase === 'fly') {
        const k = smooth(Math.min(1, t / FLY_SEC));
        path.getPointAt(0, pos);
        camera.position.lerpVectors(p0, pos, k);
        q1.setFromEuler(euler.set(-0.04, yaw, 0));
        camera.quaternion.slerpQuaternions(q0, q1, k);
        if (t >= FLY_SEC) phase = 'walk';
        return;
      }
      if (phase === 'walk') {
        const len = path.getLength();
        const left = len - dist;
        speed = Math.min(SPEED, speed + dt * 0.6, Math.sqrt(Math.max(0, left)) + 0.04);
        dist = Math.min(len, dist + speed * dt);
        const ahead = near(heading(path, dist));
        const want = left < GLANCE ? ahead * (1 - smooth(1 - left / GLANCE)) : ahead;
        yaw += near(want - yaw) * (1 - Math.exp(-2.6 * dt));
        path.getPointAt(dist / len, camera.position);
        if (left < 0.01) {
          phase = 'look';
          t = 0;
          turnFrom = yaw;
          // 往右看一圈，停在回程的門那一面（只轉一圈，不再多轉）
          turnBy = near(heading(AGAIN, 0) - yaw) - Math.PI * 2;
        }
      } else {
        const k = Math.min(1, t / TURN_SEC);
        yaw = turnFrom + turnBy * (0.75 * k + 0.25 * smooth(k));
        if (k >= 1) {
          phase = 'walk';
          path = AGAIN;
          dist = speed = 0;
        }
      }
      camera.quaternion.setFromEuler(euler.set(-0.04 + look.y, yaw + look.x, 0));
    },
  };
}
