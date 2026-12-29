import * as THREE from 'three';

/**
 * 實景照片轉正（度）：拍攝時相機都歪了約 2 度，方向也各差一點，顯示時轉回來，走動時地平線才不會歪
 * 數值由照片裡的門框、牆角等直線量出來；重拍照片後要重新量
 */

/** 每個停留點的傾斜：[左右, 前後] */
const TILT: Record<string, [number, number]> = {
  'a2-3': [-0.9, -1.6],
  'a3-4': [-1.25, -1.62],
  'a5-3': [-1.5, -1.28],
  'a6-3': [-1.5, -1.38],
  'a7-3': [-1.3, -1.45],
  'a8-3': [-1.25, -1.47],
  'b7-3': [-1.35, -1.42],
  'b8-3': [-1.24, -1.45],
  'c2-1': [-1.0, -1.55],
  'c3-2': [-0.6, -1.42],
  'c5-1': [-0.57, -1.28],
  'c6-1': [-1.15, -1.45],
  'c7-1': [-1.4, -1.32],
  'c8-1': [-1.21, -1.47],
};

/** 每張照片的方向偏差 */
const HEADING: Record<string, number> = {
  'a2-3_nap': 0.8, 'a2-3_dim': 1.2, 'a2-3_morning': 0.7, 'a2-3_evening': 0.0, 'a2-3_nightlight': 1.7,
  'a3-4_nap': -0.9, 'a3-4_dim': 2.4, 'a3-4_morning': 1.2, 'a3-4_evening': 2.2, 'a3-4_nightlight': 2.2,
  'a5-3_nap': -1.5, 'a5-3_dim': -0.1, 'a5-3_morning': 0.7, 'a5-3_evening': 1.3, 'a5-3_nightlight': 0.6,
  'a6-3_nap': -3.4, 'a6-3_dim': -1.1, 'a6-3_morning': -2.9, 'a6-3_evening': -1.8, 'a6-3_nightlight': 0.3,
  'a7-3_evening_single': -1.1, 'a7-3_evening_multi': -2.4, 'a7-3_morning_single': 0.1, 'a7-3_morning_multi': 0.2, 'a7-3_morning_big': -0.3, 'a7-3_morning_dual': 0.4, 'a7-3_evening_big': -0.1, 'a7-3_evening_dual': -1.4,
  'a8-3_evening_single': -0.2, 'a8-3_evening_multi': 1.2, 'a8-3_morning_single': 1.4, 'a8-3_morning_multi': 0.8, 'a8-3_morning_big': 0.6, 'a8-3_morning_dual': 1.1, 'a8-3_evening_big': -0.5, 'a8-3_evening_dual': 1.3,
  'b7-3_evening_single': 1.2, 'b7-3_evening_multi': -0.1, 'b7-3_morning_single': -1.4, 'b7-3_morning_multi': -0.6, 'b7-3_morning_big': 2.5, 'b7-3_morning_dual': 1.8, 'b7-3_evening_big': -0.6, 'b7-3_evening_dual': -0.1,
  'b8-3_evening_single': -0.7, 'b8-3_evening_multi': 4.3, 'b8-3_morning_single': 1.4, 'b8-3_morning_multi': 2.2, 'b8-3_morning_big': -0.2, 'b8-3_morning_dual': 0.9, 'b8-3_evening_big': 2.3, 'b8-3_evening_dual': 1.8,
  'c2-1_nap': 1.0, 'c2-1_dim': 0.8, 'c2-1_morning': 2.0, 'c2-1_evening': 0.6, 'c2-1_nightlight': -0.7,
  'c3-2_nap': 1.9, 'c3-2_dim': -0.8, 'c3-2_morning': 0.8, 'c3-2_evening': -0.2, 'c3-2_nightlight': -1.1,
  'c5-1_nap': -0.8, 'c5-1_dim': -0.6, 'c5-1_morning': -1.0, 'c5-1_evening': -0.8, 'c5-1_nightlight': -0.8,
  'c6-1_nap': -0.6, 'c6-1_dim': 1.1, 'c6-1_morning': 0.0, 'c6-1_evening': -0.7, 'c6-1_nightlight': -1.4,
  'c7-1_evening_single': 0.3, 'c7-1_evening_multi': 0.6, 'c7-1_morning_single': 0.3, 'c7-1_morning_multi': 0.0, 'c7-1_morning_big': 0.9, 'c7-1_morning_dual': -0.9, 'c7-1_evening_big': -1.3, 'c7-1_evening_dual': -0.9,
  'c8-1_evening_single': 0.1, 'c8-1_evening_multi': 1.5, 'c8-1_morning_single': 2.1, 'c8-1_morning_multi': -0.6, 'c8-1_morning_big': 0.6, 'c8-1_morning_dual': -0.3, 'c8-1_evening_big': -0.8, 'c8-1_evening_dual': 0.6,
};

const { degToRad } = THREE.MathUtils;

/** 全景球要轉多少才會是正的（照片正中央＝西方） */
export function levelOf(key: string): THREE.Quaternion {
  const [side, front] = TILT[key.split('_')[0]] ?? [0, 0];
  const turn = degToRad(HEADING[key] ?? 0);
  // 照片裡真正的上方、西方在哪裡（x 東、y 上、z 南；照片右邊＝北）
  const up = new THREE.Vector3(-Math.tan(degToRad(front)), 1, -Math.tan(degToRad(side))).normalize();
  const west = new THREE.Vector3(-1, 0, 0).projectOnPlane(up).normalize().applyAxisAngle(up, -turn);
  const south = new THREE.Vector3().crossVectors(up, west);
  const photo = new THREE.Matrix4().makeBasis(west.negate(), up, south);
  return new THREE.Quaternion().setFromRotationMatrix(photo).invert();
}
