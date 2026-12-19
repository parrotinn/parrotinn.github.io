/** 3D導覽共用：停留點、燈光（實景照片版與室內模型版共用同一組點位） */

export type Light = 'day' | 'evening' | 'nightlight' | 'nightdim';

export interface TourNode {
  id: string;
  name: string;
  space: 'room' | 'balcony';
  /** 平面圖座標（公分）：x 由西往東、z 由北往南 */
  x: number;
  z: number;
  /** 可以用地面箭頭直接走到的停留點（只連實際有通道的方向） */
  links: string[];
}

// 停留點（依平面圖實際站位，公分；x 由西往東、z 由北往南）
// 住宿空間口字型：C1→C3→C5→C6→A6→A5→A3→A1→C1（北側走道 z≈136、南側走道 z≈360）
// A6 經東側落地門到陽台 A7；陽台 A7／A8／B7／B8／C7／C8 相鄰格子互通。
export const NODES: TourNode[] = [
  { id: 'c1', name: 'C1（入口落地門旁）', space: 'room', x: 75, z: 330, links: ['c3', 'a1'] },
  { id: 'c3', name: 'C3（南側走道）', space: 'room', x: 287, z: 360, links: ['c1', 'c5'] },
  { id: 'c5', name: 'C5（南側走道東段）', space: 'room', x: 516, z: 360, links: ['c3', 'c6'] },
  { id: 'c6', name: 'C6（東南角）', space: 'room', x: 625, z: 360, links: ['c5', 'a6'] },
  { id: 'a6', name: 'A6（東北角・側門旁）', space: 'room', x: 630, z: 136, links: ['c6', 'a5', 'a7'] },
  { id: 'a5', name: 'A5（北側走道東段）', space: 'room', x: 516, z: 136, links: ['a6', 'a3'] },
  { id: 'a3', name: 'A3（北側走道）', space: 'room', x: 287, z: 136, links: ['a5', 'a1'] },
  { id: 'a1', name: 'A1（西北角）', space: 'room', x: 120, z: 140, links: ['a3', 'c1'] },
  { id: 'a7', name: 'A7（陽台入口）', space: 'balcony', x: 745, z: 130, links: ['a6', 'a8', 'b7'] },
  { id: 'a8', name: 'A8（陽台・水槽前）', space: 'balcony', x: 850, z: 125, links: ['a7', 'b8'] },
  { id: 'b7', name: 'B7（陽台多功能空間）', space: 'balcony', x: 745, z: 240, links: ['a7', 'b8', 'c7'] },
  { id: 'b8', name: 'B8（放風區北段）', space: 'balcony', x: 870, z: 240, links: ['a8', 'b7', 'c8'] },
  { id: 'c7', name: 'C7（陽台・梯子旁）', space: 'balcony', x: 780, z: 345, links: ['b7', 'c8'] },
  { id: 'c8', name: 'C8（放風區南段）', space: 'balcony', x: 880, z: 360, links: ['b8', 'c7'] },
];

/** 兩點之間不是直線可走時的經過點（依平面圖：繞過 B 層架、F 樹枝，穿過東側落地門） */
const VIA: Record<string, [number, number]> = {
  'a1|c1': [140, 250], // B 層架與 G 推車之間
  'a6|c6': [572, 245], // 中島 A 層架與 F 樹枝之間
  'a6|a7': [688, 157], // 東側落地門
};
const viaOf = (a: string, b: string) => VIA[[a, b].sort().join('|')];

/** 地面箭頭的方向：有經過點就指向經過點（沿走道／門口），否則直指下一個停留點 */
export function arrowBearing(from: TourNode, to: TourNode): number {
  const v = viaOf(from.id, to.id);
  const tx = v ? v[0] : to.x;
  const tz = v ? v[1] : to.z;
  return (Math.atan2(tx - from.x, -(tz - from.z)) * 180) / Math.PI;
}
export const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));

export const LIGHTS: { id: Light; label: string }[] = [
  { id: 'day', label: '白天' },
  { id: 'evening', label: '晚上' },
  { id: 'nightlight', label: '獨立小夜燈' },
  { id: 'nightdim', label: '半夜' },
];

export const bearingBetween = (a: TourNode, b: TourNode) =>
  (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI;
