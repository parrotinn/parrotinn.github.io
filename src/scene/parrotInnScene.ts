import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FLOOR_DIMS, INTERACTIVE_OBJECTS } from '../data/initialData';
import type { InteractiveObjectId } from '../types/inn';
import {
  createBalconyFloorTexture,
  createBoardingFloorTexture,
  createContactShadowTexture,
  createGrassTurfTexture,
  createKnitFabricTexture,
  createMusicNoteTexture,
  createRoadTexture,
  createSignFallbackTexture,
  createWhiteBrickTexture,
  createWireGridTexture,
} from './textures';
import {
  buildShuffledSmallParrotColors,
  getSmallCageFacingYaw,
  LARGE_CAGE_SPECIES,
  type ParrotSpecies,
} from './parrotDistribution';
import { SHUTTLE_PARK_DURATION_SEC, type ShuttleCarMotionState } from './shuttleCar';

export interface StaffRig {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  waypoints: THREE.Vector3[];
  segmentIndex: number;
  segmentT: number;
  speed: number;
  bobOffset: number;
  pauseTimer: number;
  pauseDuration: number;
  yieldTimer: number;
  direction: 1 | -1;
  /** 到達這個路徑點時停下來操作電腦（只有鮑伯頭女生有） */
  workWaypoint?: number;
  workDuration?: number;
  /** 操作電腦剩餘秒數，> 0 代表正在操作，其他人會避讓 */
  workTimer: number;
  /** 操作電腦時要站的位置與面向的點 */
  workFacing?: THREE.Vector3;
  /** 每隔幾秒去用一次電腦（從開始操作算起） */
  workInterval?: number;
  /** 距離下一次去用電腦還有幾秒 */
  workCooldown?: number;
  /** 正在前往電腦的路上（途中不停留） */
  seekWork?: boolean;
}

export interface DogRig {
  group: THREE.Group;
  tail: THREE.Mesh;
  legs: THREE.Mesh[];
  waypoints: THREE.Vector3[];
  segmentIndex: number;
  segmentT: number;
  speed: number;
  bobOffset: number;
  pauseTimer: number;
  yieldTimer: number;
  direction: 1 | -1;
}

export interface BuiltParrotInnScene {
  root: THREE.Group;
  interactables: THREE.Object3D[];
  hotspotAnchors: Map<InteractiveObjectId, THREE.Object3D>;
  carGroup: THREE.Group;
  carState: ShuttleCarMotionState & {
    wheels: THREE.Mesh[];
  };
  staffRigs: StaffRig[];
  /** 參觀視角才顯示的南牆 */
  southWall: THREE.Group;
  dogRigs: DogRig[];
  /** 電腦：target 設 1 會拿出鍵盤滑鼠並亮出畫面，設 0 收回 */
  computerState: { target: number; progress: number };
  update: (dt: number, elapsedSec: number, cameraQuaternion?: THREE.Quaternion) => void;
  dispose: () => void;
}

function tagInteractive(obj: THREE.Object3D, objectId: InteractiveObjectId) {
  obj.userData.interactiveObjectId = objectId;
  obj.traverse((child) => {
    child.userData.interactiveObjectId = objectId;
  });
}

function addContactShadow(
  parent: THREE.Object3D,
  tex: THREE.CanvasTexture,
  w: number,
  d: number,
  y = 0.014,
) {
  const geo = new THREE.PlaneGeometry(w, d);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  parent.add(mesh);
  return mesh;
}

function mergeStaticGroupByMaterial(
  sourceGroup: THREE.Group,
  objectId?: InteractiveObjectId,
): THREE.Group {
  sourceGroup.updateMatrixWorld(true);
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      geos: THREE.BufferGeometry[];
    }
  >();
  const sourceGeos = new Set<THREE.BufferGeometry>();

  sourceGroup.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) return;
    const mat = child.material;
    const geo = child.geometry;
    sourceGeos.add(geo);

    const baked = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!baked.getAttribute('uv')) {
      const count = baked.getAttribute('position').count;
      baked.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    baked.applyMatrix4(child.matrixWorld);

    const key = `${mat.uuid}|${child.castShadow ? 1 : 0}|${child.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mat,
        castShadow: child.castShadow,
        receiveShadow: child.receiveShadow,
        geos: [],
      };
      buckets.set(key, bucket);
    }
    bucket.geos.push(baked);
  });

  const mergedGroup = new THREE.Group();
  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 1) {
      const mesh = new THREE.Mesh(bucket.geos[0], bucket.material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mergedGroup.add(mesh);
    } else {
      const mergedGeo = mergeGeometries(bucket.geos, false);
      bucket.geos.forEach((g) => g.dispose());
      if (mergedGeo) {
        const mesh = new THREE.Mesh(mergedGeo, bucket.material);
        mesh.castShadow = bucket.castShadow;
        mesh.receiveShadow = bucket.receiveShadow;
        mergedGroup.add(mesh);
      }
    }
  }

  sourceGeos.forEach((g) => g.dispose());
  if (objectId) {
    tagInteractive(mergedGroup, objectId);
  }
  return mergedGroup;
}

/**
 * 效能優化：把群組裡「不會各自動」的網格，依材質合併成少數幾個網格（座標留在群組本身的座標系）。
 * keep 裡的物件（例如會擺動的手腳、會轉的輪子、會換畫面的螢幕）連同子物件都保留不合併。
 * 群組本身仍可整體移動、旋轉。
 */
function mergeStaticParts(group: THREE.Object3D, keep: THREE.Object3D[] = []): void {
  group.updateMatrixWorld(true);
  const toLocal = group.matrixWorld.clone().invert();
  const keepSet = new Set<THREE.Object3D>();
  keep.forEach((k) => k.traverse((o) => keepSet.add(o)));
  const buckets = new Map<
    string,
    { material: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }
  >();
  const merged: THREE.Mesh[] = [];
  group.traverse((child) => {
    if (
      !(child instanceof THREE.Mesh) ||
      child instanceof THREE.InstancedMesh ||
      keepSet.has(child) ||
      Array.isArray(child.material)
    ) {
      return;
    }
    const src = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    const baked = new THREE.BufferGeometry();
    baked.setAttribute('position', src.getAttribute('position'));
    if (!src.getAttribute('normal')) src.computeVertexNormals();
    baked.setAttribute('normal', src.getAttribute('normal'));
    const count = src.getAttribute('position').count;
    baked.setAttribute(
      'uv',
      src.getAttribute('uv') ?? new THREE.BufferAttribute(new Float32Array(count * 2), 2),
    );
    baked.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, child.matrixWorld));
    const mat = child.material as THREE.Material;
    const key = `${mat.uuid}|${child.castShadow ? 1 : 0}|${child.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: mat, cast: child.castShadow, receive: child.receiveShadow, geos: [] };
      buckets.set(key, bucket);
    }
    bucket.geos.push(baked);
    merged.push(child);
  });
  if (merged.length < 2) return;
  for (const m of merged) m.parent?.remove(m);
  const objectId = group.userData.interactiveObjectId as InteractiveObjectId | undefined;
  for (const bucket of buckets.values()) {
    const geo = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, bucket.material);
    mesh.castShadow = bucket.cast;
    mesh.receiveShadow = bucket.receive;
    if (objectId) mesh.userData.interactiveObjectId = objectId;
    group.add(mesh);
  }
}

interface ParrotMaterialSet {
  bodyMat: THREE.MeshStandardMaterial;
  breastMat: THREE.MeshStandardMaterial;
  wingMat: THREE.MeshStandardMaterial;
  tailMat: THREE.MeshStandardMaterial;
  beakMat: THREE.MeshStandardMaterial;
  cheekMat?: THREE.MeshStandardMaterial;
  crestMat?: THREE.MeshStandardMaterial;
}

export function createParrotMesh(
  species: ParrotSpecies,
  matCache?: Map<ParrotSpecies, ParrotMaterialSet>,
  sharedBeakMat?: THREE.MeshStandardMaterial,
): THREE.Group {
  const parrot = new THREE.Group();
  const beakMat = sharedBeakMat ?? new THREE.MeshStandardMaterial({ color: 0x262628, roughness: 0.45 });

  let bodyColor = 0x469c42;
  let breastColor = 0xaed49c;
  let wingColor = 0x327532;
  let tailColor = 0x2b662b;
  let beakColor = 0x262628;
  let scale = 1.0;
  let hasCrest = false;
  let tailLen = 0.12;
  let hasWhiteCheek = false;

  if (species === 'small-yellow') {
    bodyColor = 0xf2c633;
    breastColor = 0xfbe47a;
    wingColor = 0xd9a41e;
    tailColor = 0xc79216;
  } else if (species === 'small-blue') {
    bodyColor = 0x3785cc;
    breastColor = 0xb8d7ef;
    wingColor = 0x2665a3;
    tailColor = 0x1e5388;
  } else if (species === 'small-grey') {
    bodyColor = 0x84898f;
    breastColor = 0xc2c6ca;
    wingColor = 0x646970;
    tailColor = 0x55595e;
  } else if (species === 'small-white') {
    bodyColor = 0xf5f4ef;
    breastColor = 0xffffff;
    wingColor = 0xe0dfd8;
    tailColor = 0xd6d4cc;
  } else if (species === 'small-black') {
    bodyColor = 0x26282c;
    breastColor = 0x3b3f45;
    wingColor = 0x191b1e;
    tailColor = 0x141518;
  } else if (species === 'small-brown') {
    bodyColor = 0x8d5b3a;
    breastColor = 0xc99f7c;
    wingColor = 0x6b4228;
    tailColor = 0x593620;
  } else if (species === 'small-orange') {
    bodyColor = 0xeb7426;
    breastColor = 0xf7a454;
    wingColor = 0xc95516;
    tailColor = 0xb04812;
  } else if (species === 'small-red') {
    bodyColor = 0xd6342c;
    breastColor = 0xea645a;
    wingColor = 0xa8211b;
    tailColor = 0x911a15;
  } else if (species === 'small-pink') {
    bodyColor = 0xe88ba8;
    breastColor = 0xf7bfd1;
    wingColor = 0xc96987;
    tailColor = 0xb55976;
  } else if (species === 'small-purple') {
    bodyColor = 0x7d5eb8;
    breastColor = 0xcbc0e3;
    wingColor = 0x5e4296;
    tailColor = 0x4e3580;
  } else if (species === 'grey') {
    // African Grey Parrot: charcoal grey body + iconic bright red tail
    bodyColor = 0x7a7f85;
    breastColor = 0x9aa0a6;
    wingColor = 0x5e6369;
    tailColor = 0xc8372d;
    scale = 1.48;
    tailLen = 0.11;
  } else if (species === 'macaw') {
    // Blue-and-Gold Macaw: royal blue back/wings + golden yellow breast + long tail
    bodyColor = 0x2b75c4;
    breastColor = 0xf2b72b;
    wingColor = 0x1d589c;
    tailColor = 0x1d589c;
    hasWhiteCheek = true;
    scale = 1.62;
    tailLen = 0.24;
  } else if (species === 'cockatoo') {
    // Sulphur-Crested Cockatoo: pure white body + yellow crest
    bodyColor = 0xf2f2ef;
    breastColor = 0xf7f7f4;
    wingColor = 0xe4e4de;
    tailColor = 0xe8e6dc;
    hasCrest = true;
    scale = 1.54;
    tailLen = 0.13;
  } else if (species === 'eclectus') {
    // Male Eclectus: vivid emerald green + bright orange-red beak
    bodyColor = 0x2f9b49;
    breastColor = 0x36ad52;
    wingColor = 0x255fa3;
    tailColor = 0x267f3c;
    beakColor = 0xe0582c;
    scale = 1.46;
    tailLen = 0.13;
  }

  let mats = matCache?.get(species);
  if (!mats) {
    mats = {
      bodyMat: new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.72 }),
      breastMat: new THREE.MeshStandardMaterial({ color: breastColor, roughness: 0.76 }),
      wingMat: new THREE.MeshStandardMaterial({ color: wingColor, roughness: 0.74 }),
      tailMat: new THREE.MeshStandardMaterial({ color: tailColor, roughness: 0.72 }),
      beakMat:
        beakColor === 0x262628
          ? beakMat
          : new THREE.MeshStandardMaterial({ color: beakColor, roughness: 0.42 }),
      cheekMat: hasWhiteCheek
        ? new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.8 })
        : undefined,
      crestMat: hasCrest
        ? new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.68 })
        : undefined,
    };
    matCache?.set(species, mats);
  }
  const { bodyMat, breastMat, wingMat, tailMat, beakMat: activeBeakMat, cheekMat, crestMat } = mats;

  const pBody = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), bodyMat);
  pBody.scale.set(0.84, 1.18, 0.9);
  pBody.position.set(0, 0.068, 0);
  parrot.add(pBody);

  // Characteristic chest / belly plumage patch
  const pBreast = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), breastMat);
  pBreast.scale.set(0.82, 1.05, 0.65);
  pBreast.position.set(0, 0.068, 0.028);
  parrot.add(pBreast);

  const pHead = new THREE.Mesh(new THREE.SphereGeometry(0.039, 10, 8), bodyMat);
  pHead.position.set(0, 0.142, 0.015);
  parrot.add(pHead);

  if (hasWhiteCheek && cheekMat) {
    for (const sx of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), cheekMat);
      cheek.position.set(sx * 0.025, 0.142, 0.036);
      parrot.add(cheek);
    }
  }

  if (hasCrest && crestMat) {
    for (let c = 0; c < 3; c++) {
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.065, 5), crestMat);
      feather.position.set((c - 1) * 0.012, 0.19, 0.002 - c * 0.006);
      feather.rotation.x = -0.35 - c * 0.12;
      parrot.add(feather);
    }
  }

  const pBeak = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.036, 6), activeBeakMat);
  pBeak.rotation.x = Math.PI * 0.62;
  pBeak.position.set(0, 0.136, 0.056);
  parrot.add(pBeak);

  const pTail = new THREE.Mesh(new THREE.ConeGeometry(0.022, tailLen, 6), tailMat);
  pTail.rotation.x = -Math.PI * 0.86;
  pTail.position.set(0, 0.012 - (tailLen - 0.12) * 0.35, -0.045 - (tailLen - 0.12) * 0.25);
  parrot.add(pTail);

  for (const sx of [-1, 1]) {
    const pWing = new THREE.Mesh(new THREE.SphereGeometry(0.033, 8, 6), wingMat);
    pWing.scale.set(0.42, 1.15, 0.82);
    pWing.position.set(sx * 0.043, 0.072, -0.008);
    parrot.add(pWing);

    const pEye = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 6), beakMat);
    pEye.position.set(sx * 0.021, 0.15, 0.045);
    parrot.add(pEye);
  }

  parrot.scale.setScalar(scale);
  return parrot;
}

/**
 * Builds a realistic stainless steel parrot cage group (multi-part composite mesh).
 */
/** 編織花盆貼圖：接近層板木板色的咖啡色藤編紋（共用一張） */
let wovenPotTexture: THREE.CanvasTexture | null = null;
function getWovenPotTexture() {
  if (wovenPotTexture) return wovenPotTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  // 籃編紋：橫向、直向藤條方塊交錯，深淺咖啡色（接近層板木板）
  ctx.fillStyle = '#5e4330';
  ctx.fillRect(0, 0, 128, 64);
  const cell = 16;
  for (let row = 0; row < 64 / cell; row++) {
    for (let col = 0; col < 128 / cell; col++) {
      const horizontal = (row + col) % 2 === 0;
      for (let k = 0; k < 3; k++) {
        const off = 1 + k * 5;
        const grad = horizontal
          ? ctx.createLinearGradient(0, row * cell + off, 0, row * cell + off + 4)
          : ctx.createLinearGradient(col * cell + off, 0, col * cell + off + 4, 0);
        grad.addColorStop(0, '#8a6a4c');
        grad.addColorStop(0.5, '#b08d68');
        grad.addColorStop(1, '#7d5e42');
        ctx.fillStyle = grad;
        if (horizontal) ctx.fillRect(col * cell + 1, row * cell + off, cell - 2, 4);
        else ctx.fillRect(col * cell + off, row * cell + 1, 4, cell - 2);
      }
    }
  }
  wovenPotTexture = new THREE.CanvasTexture(c);
  wovenPotTexture.colorSpace = THREE.SRGBColorSpace;
  wovenPotTexture.wrapS = THREE.RepeatWrapping;
  wovenPotTexture.repeat.set(3, 1);
  return wovenPotTexture;
}

function createSteelCage(
  w: number,
  d: number,
  h: number,
  steelMat: THREE.Material,
  wireMat: THREE.Material,
  trayMat: THREE.Material,
  perchMat: THREE.Material,
  species: ParrotSpecies,
  yaw = 0,
  parrotMatCache?: Map<ParrotSpecies, ParrotMaterialSet>,
  sharedBeakMat?: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();

  // Recessed rectangular saucer tray (~0.5cm low center plate + ~5cm raised four-sided rim)
  const trayW = w - 0.01;
  const trayD = d - 0.01;
  const trayBaseY = 0.002;
  const trayFloorH = 0.005;
  const trayRimH = 0.05;
  const trayRimT = 0.012;

  const trayFloor = new THREE.Mesh(
    new THREE.BoxGeometry(trayW - trayRimT * 2, trayFloorH, trayD - trayRimT * 2),
    trayMat,
  );
  trayFloor.position.y = trayBaseY + trayFloorH / 2;
  trayFloor.receiveShadow = true;
  g.add(trayFloor);

  const rimFBGeo = new THREE.BoxGeometry(trayW, trayRimH, trayRimT);
  const rimLRGeo = new THREE.BoxGeometry(trayRimT, trayRimH, trayD - trayRimT * 2);
  const rimCenterY = trayBaseY + trayRimH / 2;

  for (const sz of [-1, 1]) {
    const rim = new THREE.Mesh(rimFBGeo, trayMat);
    rim.position.set(0, rimCenterY, sz * (trayD / 2 - trayRimT / 2));
    rim.castShadow = true;
    rim.receiveShadow = true;
    g.add(rim);
  }
  for (const sx of [-1, 1]) {
    const rim = new THREE.Mesh(rimLRGeo, trayMat);
    rim.position.set(sx * (trayW / 2 - trayRimT / 2), rimCenterY, 0);
    rim.castShadow = true;
    rim.receiveShadow = true;
    g.add(rim);
  }

  // 四角立柱（原本粗細）、頂端圓頭、頂框；每一面的鋼線為上一版扁平設計（平面＋縱向鋼線貼圖）
  const postR = 0.0065;
  const inset = 0.008;
  const postGeo = new THREE.CylinderGeometry(postR, postR, h - 0.01, 14);
  const capGeo = new THREE.SphereGeometry(postR, 14, 8);
  const corners = [
    [-w / 2 + inset, -d / 2 + inset],
    [w / 2 - inset, -d / 2 + inset],
    [-w / 2 + inset, d / 2 - inset],
    [w / 2 - inset, d / 2 - inset],
  ];
  for (const [cx, cz] of corners) {
    const post = new THREE.Mesh(postGeo, steelMat);
    post.position.set(cx, (h - 0.01) / 2, cz);
    post.castShadow = true;
    g.add(post);
    const cap = new THREE.Mesh(capGeo, steelMat);
    cap.position.set(cx, h - 0.01, cz);
    g.add(cap);
  }
  // 頂框：四邊橫桿接在立柱頂端（與立柱同粗，轉角由球形接頭收成圓角）
  const topY = h - 0.01;
  const frameR = postR;
  const frameX = new THREE.CylinderGeometry(frameR, frameR, w - inset * 2, 10);
  const frameZ = new THREE.CylinderGeometry(frameR, frameR, d - inset * 2, 10);
  for (const sz of [-1, 1]) {
    const bar = new THREE.Mesh(frameX, steelMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, topY, sz * (d / 2 - inset));
    g.add(bar);
  }
  for (const sx of [-1, 1]) {
    const bar = new THREE.Mesh(frameZ, steelMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(sx * (w / 2 - inset), topY, 0);
    g.add(bar);
  }

  // Unified single-piece four-sided wire mesh body (vertical bars) between the four posts
  const bodyBottom = trayBaseY + trayRimH;
  const bodyH = topY - bodyBottom;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w - inset * 2, bodyH, d - inset * 2), wireMat);
  body.position.y = bodyBottom + bodyH / 2;
  g.add(body);

  // Wooden perch inside (lowered 15cm from previous height)
  const perchY = Math.max(0.08, (h + 0.1) * 0.56 - 0.15);
  const perch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, w * 0.86, 8),
    perchMat,
  );
  perch.rotation.z = Math.PI / 2;
  perch.position.set(0, perchY, 0);
  g.add(perch);

  // Species-specific parrot perched cleanly inside cage (no crystal toys)
  // 灰色小鳥改成玄鳳、黃色小鳥改成金太陽（沿用員工肩上那兩隻的模型，放大到跟其他小鸚鵡一樣大）
  let parrot: THREE.Group;
  if (species === 'small-grey' || species === 'small-yellow') {
    parrot = createPerchedBird(species === 'small-grey' ? 'cockatiel' : 'sunConure');
    parrot.scale.setScalar(1.35);
  } else {
    parrot = createParrotMesh(species, parrotMatCache, sharedBeakMat);
  }
  parrot.position.set(0, perchY + 0.01, 0);
  parrot.rotation.y = yaw;
  g.add(parrot);

  return g;
}

/**
 * Builds white slotted steel rack (A: 152x51x119cm) holding stainless cages.
 */
function createSlottedRackA(
  whiteFrameMat: THREE.Material,
  woodShelfMat: THREE.Material,
  steelMat: THREE.Material,
  wireMat: THREE.Material,
  trayMat: THREE.Material,
  perchMat: THREE.Material,
  withWheels: boolean,
  withIncubator?: boolean,
  emptyStorage?: boolean,
  cageSpecies: ParrotSpecies[] = ['small-green', 'small-yellow', 'small-blue', 'small-grey'],
  facingYaw = 0,
  parrotMatCache?: Map<ParrotSpecies, ParrotMaterialSet>,
  sharedBeakMat?: THREE.MeshStandardMaterial,
  sharedWheelMat?: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const w = 1.52;
  const d = 0.51;
  const h = 1.19;
  const legStart = withWheels ? 0.08 : 0;

  // 4 slotted upright posts
  const postGeo = new THREE.BoxGeometry(0.045, h - legStart, 0.045);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, whiteFrameMat);
      post.position.set(sx * (w / 2 - 0.025), legStart + (h - legStart) / 2, sz * (d / 2 - 0.025));
      post.castShadow = true;
      g.add(post);

      if (withWheels) {
        const wheel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.036, 0.028, 10),
          sharedWheelMat ?? new THREE.MeshStandardMaterial({ color: 0x35373a, roughness: 0.7 }),
        );
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(sx * (w / 2 - 0.04), 0.04, sz * (d / 2 - 0.04));
        g.add(wheel);
      }
    }
  }

  // Two shelves（旁邊電腦層架的那座收納層架：層板與電腦層架草皮檯面同尺寸 152 x 54 cm，木板）
  // 收納層架的兩片木板：高度、厚度與電腦層架草皮層板一致（下層 0.2 m 厚 4.2 cm、上層 0.88 m 厚 5.5 cm）
  const shelfGeo = emptyStorage ? new THREE.BoxGeometry(1.52, 0.042, 0.54) : new THREE.BoxGeometry(w - 0.04, 0.035, d - 0.03);
  const lowShelf = new THREE.Mesh(shelfGeo, woodShelfMat);
  lowShelf.position.y = 0.2; // 所有層架：層高與電腦層架草皮層板一致
  lowShelf.receiveShadow = true;
  g.add(lowShelf);

  const midShelf = new THREE.Mesh(emptyStorage ? new THREE.BoxGeometry(1.52, 0.055, 0.54) : shelfGeo, woodShelfMat);
  midShelf.position.y = 0.88;
  midShelf.receiveShadow = true;
  g.add(midShelf);

  // Leave rack empty if designated for general storage (beside PC desk)
  if (emptyStorage) {
    return g;
  }

  // 層架上的鳥籠一律為設計高度 55 cm（含有輪子的中間層架）
  const RACK_CAGE_H = 0.55;
  // Two cages on top shelf facing the adjacent wide aisle
  let sIdx = 0;
  for (let i = 0; i < 2; i++) {
    const species = cageSpecies[sIdx++] ?? 'small-green';
    const cage = createSteelCage(
      0.62,
      0.44,
      RACK_CAGE_H,
      steelMat,
      wireMat,
      trayMat,
      perchMat,
      species,
      facingYaw,
      parrotMatCache,
      sharedBeakMat,
    );
    cage.position.set(i === 0 ? -0.36 : 0.36, midShelf.position.y + 0.0175, 0);
    g.add(cage);
  }

  // Lower tier: either 2 cages or 1 incubator + 1 cage (lowered 10cm)
  const lowCageH = RACK_CAGE_H;
  if (withIncubator) {
    // Hollow wood cabinet incubator facing -Z (toward the south walkway)
    const incW = 0.64;
    const incH = 0.50;
    const incD = 0.42;
    const boardT = 0.024;
    const incX = -0.36;
    const incBaseY = lowShelf.position.y + 0.018;
    const incWoodMat = new THREE.MeshStandardMaterial({ color: 0xe3cfa9, roughness: 0.64 });
    const incInnerMat = new THREE.MeshStandardMaterial({ color: 0xd6be94, roughness: 0.72 });
    const incPadMat = new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.88 });
    const incPanelMat = new THREE.MeshStandardMaterial({ color: 0x35393e, roughness: 0.42, metalness: 0.2 });
    const incLedMat = new THREE.MeshStandardMaterial({
      color: 0x4cd97b,
      emissive: 0x2fb35a,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    const incWarmBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: 0xffbe55,
      emissiveIntensity: 0.7,
      roughness: 0.2,
    });
    const acrylicDoorMat = new THREE.MeshStandardMaterial({
      color: 0xdcf1f7,
      roughness: 0.08,
      metalness: 0.08,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const incMetalTrimMat = new THREE.MeshStandardMaterial({
      color: 0xbac2c7,
      roughness: 0.32,
      metalness: 0.7,
    });

    const incGroup = new THREE.Group();
    incGroup.position.set(incX, incBaseY, 0);

    // Outer 5-sided hollow wooden board shell (top, bottom, left, right, back; open front toward -Z)
    const botBoard = new THREE.Mesh(new THREE.BoxGeometry(incW, boardT, incD), incWoodMat);
    botBoard.position.y = boardT / 2;
    botBoard.castShadow = true;
    botBoard.receiveShadow = true;
    incGroup.add(botBoard);

    const topBoard = new THREE.Mesh(new THREE.BoxGeometry(incW, boardT, incD), incWoodMat);
    topBoard.position.y = incH - boardT / 2;
    topBoard.castShadow = true;
    topBoard.receiveShadow = true;
    incGroup.add(topBoard);

    const innerH = incH - boardT * 2;
    const innerW = incW - boardT * 2;
    for (const sx of [-1, 1]) {
      const sideBoard = new THREE.Mesh(new THREE.BoxGeometry(boardT, innerH, incD), incWoodMat);
      sideBoard.position.set(sx * (incW / 2 - boardT / 2), incH / 2, 0);
      sideBoard.castShadow = true;
      sideBoard.receiveShadow = true;
      incGroup.add(sideBoard);
    }

    const backBoard = new THREE.Mesh(
      new THREE.BoxGeometry(innerW, innerH, boardT),
      incInnerMat,
    );
    backBoard.position.set(0, incH / 2, incD / 2 - boardT / 2);
    backBoard.receiveShadow = true;
    incGroup.add(backBoard);

    // Soft interior floor pad & small ceramic heat bulb visible inside the hollow cavity
    const innerPad = new THREE.Mesh(
      new THREE.BoxGeometry(innerW - 0.04, 0.016, incD - boardT - 0.06),
      incPadMat,
    );
    innerPad.position.set(0, boardT + 0.008, 0.01);
    incGroup.add(innerPad);

    const innerBulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), incWarmBulbMat);
    innerBulb.position.set(0.16, incH - boardT - 0.04, 0.08);
    incGroup.add(innerBulb);

    // Front (-Z walkway side): Top 1/4 temperature display & switch control panel
    const panelH = innerH * 0.25;
    const doorH = innerH - panelH;
    const frontZ = -incD / 2 + 0.012;
    const panelY = incH - boardT - panelH / 2;

    const topPanelBacking = new THREE.Mesh(
      new THREE.BoxGeometry(innerW, panelH, 0.022),
      incWoodMat,
    );
    topPanelBacking.position.set(0, panelY, frontZ);
    incGroup.add(topPanelBacking);

    // Digital temperature display bezel + glowing LED readout
    const tempScreenBezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, panelH * 0.56, 0.012),
      incPanelMat,
    );
    tempScreenBezel.position.set(-0.13, panelY, frontZ - 0.012);
    incGroup.add(tempScreenBezel);

    const tempLedDisplay = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, panelH * 0.34, 0.006),
      incLedMat,
    );
    tempLedDisplay.position.set(-0.13, panelY, frontZ - 0.017);
    incGroup.add(tempLedDisplay);

    // Tactile power & thermostat toggle switches on right half of top 1/4 panel
    const switchPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.086, 0.054, 0.01), // 只比三顆按鈕大一圈，黑色飾板不再佔一大片
      incPanelMat,
    );
    switchPlate.position.set(0.13, panelY, frontZ - 0.011);
    incGroup.add(switchPlate);

    // 三個白色直立長方形按鈕並排
    const incButtonMat = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.4 });
    for (const bx of [0.104, 0.13, 0.156]) { // 按鈕間距縮小（縫隙約 0.8 cm）
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.04, 0.012), incButtonMat);
      btn.position.set(bx, panelY, frontZ - 0.017);
      incGroup.add(btn);
    }

    // Bottom 3/4: Transparent acrylic double doors with visible center gap, edge trims & handles
    const doorY = boardT + doorH / 2;
    const doorGap = 0.012;
    const doorW = (innerW - doorGap) / 2;
    for (const sx of [-1, 1]) {
      const dx = sx * (doorW / 2 + doorGap / 2);
      const acrylicPane = new THREE.Mesh(
        new THREE.BoxGeometry(doorW - 0.006, doorH - 0.008, 0.012),
        acrylicDoorMat,
      );
      acrylicPane.position.set(dx, doorY, frontZ);
      incGroup.add(acrylicPane);

      // Subtle inner edge frame around each acrylic leaf so the double-door seam reads clearly
      const innerStile = new THREE.Mesh(
        new THREE.BoxGeometry(0.01, doorH - 0.008, 0.016),
        incMetalTrimMat,
      );
      innerStile.position.set(sx * (doorGap / 2 + 0.005), doorY, frontZ);
      incGroup.add(innerStile);

      // Vertical door handle flanking the center split
      const handle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.007, 0.007, 0.068, 8),
        incMetalTrimMat,
      );
      handle.position.set(sx * (doorGap / 2 + 0.024), doorY, frontZ - 0.014);
      incGroup.add(handle);

      // Top & bottom corner hinges on outer edge
      for (const hy of [-doorH * 0.36, doorH * 0.36]) {
        const hinge = new THREE.Mesh(
          new THREE.BoxGeometry(0.014, 0.024, 0.018),
          incMetalTrimMat,
        );
        hinge.position.set(sx * (innerW / 2 - 0.007), doorY + hy, frontZ - 0.003);
        incGroup.add(hinge);
      }
    }

    g.add(incGroup);


    const lowCageSpecies = cageSpecies[sIdx++] ?? 'small-yellow';
    const lowCage = createSteelCage(
      0.62,
      0.44,
      lowCageH,
      steelMat,
      wireMat,
      trayMat,
      perchMat,
      lowCageSpecies,
      facingYaw,
      parrotMatCache,
      sharedBeakMat,
    );
    lowCage.position.set(0.36, lowShelf.position.y + 0.018, 0);
    g.add(lowCage);
  } else {
    for (let i = 0; i < 2; i++) {
      const species = cageSpecies[sIdx++] ?? 'small-blue';
      const cage = createSteelCage(
        0.62,
        0.44,
        lowCageH,
        steelMat,
        wireMat,
        trayMat,
        perchMat,
        species,
        facingYaw,
        parrotMatCache,
        sharedBeakMat,
      );
      cage.position.set(i === 0 ? -0.36 : 0.36, lowShelf.position.y + 0.018, 0);
      g.add(cage);
    }
  }

  return g;
}

/**
 * 倒掛蕨類（只有植物本體、沒有花盆）：所有蕨葉從同一個根團中心長出，
 * 外圈長葉往外、往下垂；頂部再補一圈同種的短蕨葉往上拱，把中心的接點包住，葉軸不會露出空隙。
 * （全部用一般 Mesh，陽台會把同材質的網格合併成一個，效能不受影響）
 */
export function createHangingFern(fronds = 24, reach = 0.4): THREE.Group {
  const g = new THREE.Group();
  const rachisMat = new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.8 });
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x4f9a48, roughness: 0.74, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x5fae52, roughness: 0.74, side: THREE.DoubleSide }),
  ];
  const leafGeo = new THREE.PlaneGeometry(1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const coreY = -0.27; // 根團中心（原本盆口的位置）

  /** 一片蕨葉：葉軸從根團中心出發，lift > 0 往上拱、< 0 往下垂 */
  const addFrond = (a: number, r: number, lift: number, pairs: number, leafLen: number, mat: THREE.Material) => {
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(dx * 0.008, coreY, dz * 0.008),
      new THREE.Vector3(dx * r * 0.7, coreY + Math.max(0, lift) * r + 0.02, dz * r * 0.7),
      new THREE.Vector3(dx * r, coreY + lift * r, dz * r),
    );
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.0035, 4, false), rachisMat));
    const side = new THREE.Vector3(-dz, 0, dx);
    for (let i = 0; i < pairs; i++) {
      const t = 0.06 + (i / pairs) * 0.92;
      const pos = curve.getPoint(t);
      const tangent = curve.getTangent(t);
      const len = leafLen * Math.sin(Math.PI * Math.min(1, t * 1.02)) + leafLen * 0.3;
      for (const sgn of [-1, 1]) {
        const out = side.clone().multiplyScalar(sgn).addScaledVector(tangent, 0.4).normalize();
        const normal = new THREE.Vector3().crossVectors(out, tangent).normalize();
        if (normal.dot(up) < 0) normal.negate();
        const yAxis = new THREE.Vector3().crossVectors(normal, out);
        const leaf = new THREE.Mesh(leafGeo, mat);
        leaf.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(out, yAxis, normal));
        leaf.scale.set(len, 0.022, 1);
        leaf.position.copy(pos).addScaledVector(out, len / 2);
        g.add(leaf);
      }
    }
  };

  // 外圈：長蕨葉往外、往下垂（有的平展、有的垂得深）
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + ((f * 7) % 5) * 0.09;
    const r = reach * (0.62 + ((f * 13) % 7) * 0.07);
    const drop = 0.7 + ((f * 5) % 4) * 0.18;
    addFrond(a, r, -drop, 12, 0.065, leafMats[f % 2]);
  }
  // 頂部：同種短蕨葉往上拱，包住根團中心（取代原本花盆的位置）
  const crown = Math.max(8, Math.round(fronds * 0.45));
  for (let f = 0; f < crown; f++) {
    const a = (f / crown) * Math.PI * 2 + 0.2;
    const r = reach * (0.28 + (f % 3) * 0.05);
    addFrond(a, r, 0.55 + (f % 2) * 0.25, 7, 0.05, leafMats[(f + 1) % 2]);
  }
  // 中間再補幾片幾乎直立的短葉，把最中心的接點蓋住
  for (let f = 0; f < 5; f++) {
    addFrond((f / 5) * Math.PI * 2, reach * 0.14, 1.6, 5, 0.04, leafMats[f % 2]);
  }
  return g;
}

/**
 * 小藤蔓：小吊盆（withPot=false 時只有植物本體），細藤貼著窗面往下垂，沿途長小圓葉。
 * 窗面在 -X 方向（藤蔓在 YZ 平面上展開），原點在吊盆底部。
 */
export function createTrailingVine(strands = 6, withPot = true, lengthScale = 1): THREE.Group {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.045, 0.09, 12),
    new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.7 }),
  );
  if (withPot) g.add(pot);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3d6f34, roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5aa650, roughness: 0.7 });
  const leafGeo = new THREE.SphereGeometry(0.022, 8, 6);
  for (let i = 0; i < strands; i++) {
    const z0 = (i / (strands - 1) - 0.5) * 0.12;
    const len = (0.45 + ((i * 37) % 5) * 0.09) * lengthScale;
    const sway = (i % 2 === 0 ? 1 : -1) * (0.05 + (i % 3) * 0.02);
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      pts.push(new THREE.Vector3(
        -0.035 - t * 0.02, // 從盆口邊緣長出，貼近窗面
        0.04 - t * (len + 0.04),
        // 沒有花盆時所有藤從同一點長出（不會有一排各自懸空的藤頭）
        (withPot ? z0 : z0 * t) + Math.sin(t * Math.PI * 1.5) * sway + z0 * t * 1.6,
      ));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.0075, 5, false), stemMat));
    const leaves = 7 + (i % 3);
    for (let k = 0; k <= leaves; k++) {
      const p = curve.getPoint(0.08 + (k / leaves) * 0.88);
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.scale.set(0.35, 1, 1.25 - (k / leaves) * 0.35); // 扁平貼窗的小圓葉
      leaf.position.set(p.x + 0.006, p.y, p.z + (k % 2 === 0 ? 0.014 : -0.014));
      g.add(leaf);
    }
  }
  if (!withPot) {
    // 藤頭交會處用同種小圓葉補成一小叢，蓋住接點
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.scale.set(0.6, 0.8, 1.1);
      leaf.position.set(-0.04 + Math.cos(a) * 0.022, 0.035 + (k % 3) * 0.012, Math.sin(a) * 0.03);
      leaf.rotation.set(0, a, 0.4);
      g.add(leaf);
    }
  }
  return g;
}

/**
 * 站在服務人員頭上／肩膀上的小鸚鵡（Q 版），原點在腳底，面向 +Z。
 * - cockatoo 巴丹：白色身體、黃色冠羽、黑色彎嘴
 * - sunConure 金太陽：橘黃色身體、橘紅臉頰、綠色翅膀、綠藍尾羽
 * - cockatiel 玄鳳：灰色身體、黃色頭與冠羽、橘色腮紅、白色翼斑
 */
export function createPerchedBird(kind: 'cockatoo' | 'sunConure' | 'cockatiel'): THREE.Group {
  const g = new THREE.Group();
  const mat = (color: number, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness });
  const palette = {
    cockatoo: { body: 0xf6f5f0, belly: 0xffffff, head: 0xf6f5f0, wing: 0xe6e4dc, tail: 0xe8e5da, beak: 0x2a2a2c, crest: 0xf3cf3e, cheek: 0 },
    sunConure: { body: 0xf6a623, belly: 0xf8c43a, head: 0xf7b52c, wing: 0x3f9a4a, tail: 0x2f7d6b, beak: 0x2a2a2c, crest: 0, cheek: 0xef6a2a },
    cockatiel: { body: 0x8e9196, belly: 0xa7aaae, head: 0xf3dc5a, wing: 0x7a7d82, tail: 0x6f7277, beak: 0x9a9690, crest: 0xf1d64e, cheek: 0xf08a3c },
  }[kind];
  const size = kind === 'cockatoo' ? 1.15 : 1;

  // 身體、肚子、頭
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), mat(palette.body));
  body.scale.set(0.9, 1.2, 0.95);
  body.position.set(0, 0.05, 0);
  g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), mat(palette.belly));
  belly.scale.set(0.85, 1.05, 0.6);
  belly.position.set(0, 0.045, 0.02);
  g.add(belly);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), mat(palette.head));
  head.position.set(0, 0.105, 0.012);
  g.add(head);
  // 翅膀（身體兩側）
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mat(palette.wing));
    wing.scale.set(0.38, 1.25, 0.95);
    wing.position.set(sx * 0.033, 0.05, -0.006);
    wing.rotation.x = 0.25;
    g.add(wing);
    if (kind === 'cockatiel') {
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), mat(0xf2f0ea));
      patch.scale.set(0.5, 1.4, 1);
      patch.position.set(sx * 0.044, 0.06, 0.006);
      g.add(patch);
    }
  }
  // 尾羽（往後下方）
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.016, kind === 'cockatiel' ? 0.09 : 0.065, 8), mat(palette.tail));
  tail.position.set(0, 0.01, -0.045);
  tail.rotation.x = -2.2;
  g.add(tail);
  // 彎嘴
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.026, 8), mat(palette.beak, 0.45));
  beak.position.set(0, 0.098, 0.044);
  beak.rotation.x = 2.0;
  g.add(beak);
  // 眼睛
  const eyeMat = mat(0x141414, 0.3);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 6), eyeMat);
    eye.position.set(sx * 0.02, 0.112, 0.03);
    g.add(eye);
  }
  // 臉頰
  if (palette.cheek) {
    for (const sx of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), mat(palette.cheek));
      cheek.scale.set(0.5, 1, 1);
      cheek.position.set(sx * 0.026, 0.098, 0.02);
      g.add(cheek);
    }
  }
  // 冠羽
  if (palette.crest) {
    const crestMat = mat(palette.crest);
    const crests = kind === 'cockatoo' ? [-0.35, 0, 0.35] : [-0.12, 0.08];
    crests.forEach((rz, i) => {
      const len = kind === 'cockatoo' ? 0.055 - Math.abs(rz) * 0.03 : 0.06 - i * 0.012;
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.008, len, 6), crestMat);
      c.position.set(rz * 0.03, 0.135 + len * 0.35, 0.0);
      c.rotation.set(kind === 'cockatoo' ? -0.55 : -0.3, 0, rz);
      g.add(c);
    });
  }
  // 腳
  const footMat = mat(0x8a8a8a, 0.6);
  for (const sx of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.02, 6), footMat);
    foot.position.set(sx * 0.012, 0.008, 0.008);
    g.add(foot);
  }
  g.scale.setScalar(size);
  return g;
}

/**
 * 大葉藤蔓（像黃金葛）：幾條藤從吊點往下垂，沿途長著大片心形葉子，
 * 葉色深綠與黃綠交錯（黃金葛的斑葉感）。原點在吊點。
 */
export function createPothosVine(strands = 5, lengthScale = 1): THREE.Group {
  const g = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4f7f3a, roughness: 0.8 });
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x3f8a3a, roughness: 0.6, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x7fb24a, roughness: 0.6, side: THREE.DoubleSide }),
  ];
  // 心形葉片（尖端朝下）
  const heart = new THREE.Shape();
  heart.moveTo(0, -0.05);
  heart.bezierCurveTo(0.04, -0.02, 0.05, 0.02, 0.03, 0.035);
  heart.bezierCurveTo(0.015, 0.045, 0.003, 0.038, 0, 0.028);
  heart.bezierCurveTo(-0.003, 0.038, -0.015, 0.045, -0.03, 0.035);
  heart.bezierCurveTo(-0.05, 0.02, -0.04, -0.02, 0, -0.05);
  const leafGeo = new THREE.ShapeGeometry(heart, 6);
  for (let i = 0; i < strands; i++) {
    const a = (i / strands) * Math.PI * 2 + 0.3;
    const len = (0.4 + ((i * 11) % 4) * 0.08) * lengthScale;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(a) * 0.08, -len * 0.3, Math.sin(a) * 0.08),
      new THREE.Vector3(Math.cos(a) * 0.12, -len * 0.65, Math.sin(a) * 0.12),
      new THREE.Vector3(Math.cos(a) * 0.1, -len, Math.sin(a) * 0.1),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.006, 5, false), stemMat));
    const leaves = 6;
    for (let k = 0; k < leaves; k++) {
      const t = 0.12 + (k / leaves) * 0.85;
      const p = curve.getPoint(t);
      const leaf = new THREE.Mesh(leafGeo, leafMats[(i + k) % 2]);
      const side = k % 2 === 0 ? 1 : -1;
      leaf.position.copy(p);
      // 葉子朝外、微微下垂，左右交錯
      leaf.rotation.set(-0.35, a + side * 0.7 + Math.PI / 2, side * 0.3);
      leaf.scale.setScalar(1.15 - t * 0.35);
      g.add(leaf);
    }
  }
  return g;
}

/**
 * 開花藤蔓（像紫藤）：幾條藤從吊點往下垂，沿途有綠葉，下半段掛著一串串小花瓣。
 * 原點在吊點。
 */
export function createFlowerVine(flowerColor: number, strands = 5): THREE.Group {
  const g = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4a7a40, roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5c9e4e, roughness: 0.72 });
  const petalMat = new THREE.MeshStandardMaterial({ color: flowerColor, roughness: 0.7 });
  const petalGeo = new THREE.SphereGeometry(0.016, 6, 5);
  const leafGeo = new THREE.SphereGeometry(0.02, 6, 5);
  for (let i = 0; i < strands; i++) {
    const a = (i / strands) * Math.PI * 2;
    const len = 0.32 + ((i * 7) % 4) * 0.06;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(a) * 0.06, -len * 0.35, Math.sin(a) * 0.06),
      new THREE.Vector3(Math.cos(a) * 0.09, -len * 0.7, Math.sin(a) * 0.09),
      new THREE.Vector3(Math.cos(a) * 0.08, -len, Math.sin(a) * 0.08),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.005, 4, false), stemMat));
    for (let k = 1; k <= 4; k++) {
      const p = curve.getPoint(k * 0.12);
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.scale.set(1, 0.5, 1.4);
      leaf.position.set(p.x + (k % 2 ? 0.015 : -0.015), p.y, p.z);
      g.add(leaf);
    }
    // 下半段一串花：越往下越小
    for (let k = 0; k < 12; k++) {
      const t = 0.5 + (k / 12) * 0.5;
      const p = curve.getPoint(t);
      const spread = 0.03 * (1 - (t - 0.5) * 1.4);
      const petal = new THREE.Mesh(petalGeo, petalMat);
      const ang = k * 2.1;
      petal.position.set(p.x + Math.cos(ang) * spread, p.y, p.z + Math.sin(ang) * spread);
      petal.scale.setScalar(1 - (t - 0.5) * 0.9);
      g.add(petal);
    }
  }
  return g;
}

/**
 * 袖珍椰子小盆栽：細長葉柄從盆中叢生、往外拱彎，每片羽狀葉兩側排著細長小葉。原點在盆底。
 */
export function createParlorPalm(): THREE.Group {
  const g = new THREE.Group();
  // 咖啡色編織花盆（顏色接近層板木板）
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.065, 0.14, 24),
    new THREE.MeshStandardMaterial({ map: getWovenPotTexture(), color: 0xfefefe, roughness: 0.85 }),
  );
  pot.position.y = 0.07;
  pot.castShadow = true;
  g.add(pot);
  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.074, 0.074, 0.012, 12),
    new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.95 }),
  );
  soil.position.y = 0.137;
  g.add(soil);

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4f7d34, roughness: 0.7 });
  const leafletMats = [
    new THREE.MeshStandardMaterial({ color: 0x2f7d3b, roughness: 0.55, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x3a8c40, roughness: 0.55, side: THREE.DoubleSide }),
  ];
  // 披針形小葉（中段最寬、兩端尖），長約 11 cm、寬約 2.6 cm，像實際的袖珍椰子
  const leafletShape = new THREE.Shape();
  leafletShape.moveTo(0, 0);
  leafletShape.bezierCurveTo(0.016, 0.02, 0.013, 0.07, 0, 0.11);
  leafletShape.bezierCurveTo(-0.013, 0.07, -0.016, 0.02, 0, 0);
  const leafletGeo = new THREE.ShapeGeometry(leafletShape, 5);

  // 叢生的直立葉柄，羽狀葉往外拱彎、末端微垂
  const FRONDS = 9;
  for (let f = 0; f < FRONDS; f++) {
    const a = (f / FRONDS) * Math.PI * 2 + (f % 2) * 0.35;
    const inner = f % 3 === 0; // 中心幾片較直立、較高
    const reach = inner ? 0.12 : 0.2 + (f % 2) * 0.04;
    const rise = inner ? 0.44 : 0.3 + ((f * 5) % 3) * 0.04;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const base = new THREE.Vector3(0, 0.14, 0);
    const curve = new THREE.CatmullRomCurve3([
      base,
      base.clone().addScaledVector(dir, reach * 0.12).add(new THREE.Vector3(0, rise * 0.5, 0)),
      base.clone().addScaledVector(dir, reach * 0.6).add(new THREE.Vector3(0, rise * 0.95, 0)),
      base.clone().addScaledVector(dir, reach).add(new THREE.Vector3(0, rise * 0.78, 0)),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.004, 5, false), stemMat));
    // 葉柄上段 28%–98%：兩側成對、密集的小葉，往外斜下展開，越靠末端越短
    const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const PAIRS = 12;
    for (let k = 0; k < PAIRS; k++) {
      const t = 0.28 + (k / (PAIRS - 1)) * 0.7;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const len = 1 - (t - 0.28) * 0.75;
      for (const sgn of [-1, 1]) {
        const out = side
          .clone()
          .multiplyScalar(sgn)
          .addScaledVector(tan, 0.55)
          .add(new THREE.Vector3(0, -0.4, 0))
          .normalize();
        const leaflet = new THREE.Mesh(leafletGeo, leafletMats[(k + f) % 2]);
        const normal = new THREE.Vector3().crossVectors(out, tan).normalize();
        const xAxis = new THREE.Vector3().crossVectors(out, normal).normalize();
        leaflet.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, out, normal));
        leaflet.position.copy(p);
        leaflet.scale.setScalar(len);
        leaflet.castShadow = true;
        g.add(leaflet);
      }
    }
  }
  return g;
}

/**
 * 龜背芋盆栽：長葉柄從盆中往外撐開，頂端是有深裂口與孔洞的大片心形葉子。
 * height 為整株最高點（約到第二層鳥籠，1.2m）。原點在盆底。
 */
export function createMonstera(height = 1.2): THREE.Group {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.15, 0.36, 16),
    new THREE.MeshStandardMaterial({ color: 0xc26e48, roughness: 0.78 }),
  );
  pot.position.y = 0.18;
  pot.castShadow = true;
  g.add(pot);
  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.185, 0.185, 0.03, 16),
    new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.95 }),
  );
  soil.position.y = 0.355;
  g.add(soil);

  // 龜背芋葉形：寬大的心形，葉緣有幾道細長裂口切向中脈，靠近中脈有小孔
  const L = 0.36; // 葉長（葉基到葉尖）
  const W = 0.44; // 葉寬
  const halfWidthAt = (t: number) => (W / 2) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.92)), 0.7);
  const slitTs = [0.28, 0.45, 0.62, 0.78];
  const sidePts = (sgn: number): [number, number][] => {
    const pts: [number, number][] = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = t * L;
      const slit = slitTs.find((st) => Math.abs(t - st) < 0.5 / steps);
      if (slit !== undefined) {
        // 細長裂口：葉緣 → 往內切到一半 → 回到葉緣
        const hw = halfWidthAt(t);
        pts.push([sgn * hw, y - 0.008]);
        pts.push([sgn * hw * 0.42, y + 0.004]);
        pts.push([sgn * hw, y + 0.01]);
      } else {
        pts.push([sgn * halfWidthAt(t), y]);
      }
    }
    return pts;
  };
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0.03); // 心形凹口
  for (const [x, y] of sidePts(1)) leafShape.lineTo(x, y);
  leafShape.lineTo(0, L);
  for (const [x, y] of sidePts(-1).reverse()) leafShape.lineTo(x, y);
  leafShape.closePath();
  for (const [hx, hy] of [[0.05, 0.14], [-0.05, 0.2], [0.045, 0.26], [-0.045, 0.1]]) {
    const hole = new THREE.Path();
    hole.absellipse(hx, hy, 0.011, 0.018, 0, Math.PI * 2, false, 0);
    leafShape.holes.push(hole);
  }
  // 葉片加上一般葉子的厚度（約 3 mm），不再是單面薄片
  const LEAF_THICK = 0.01;
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: LEAF_THICK, bevelEnabled: false, curveSegments: 6 });
  leafGeo.translate(0, 0, -LEAF_THICK / 2);
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x2f6f35, roughness: 0.5, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x3d8a43, roughness: 0.5, side: THREE.DoubleSide }),
  ];
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4d8a43, roughness: 0.7 });
  const up = new THREE.Vector3(0, 1, 0);
  const k = height / 1.2;

  // [水平角度, 葉柄長, 葉柄外傾, 葉子大小]：上半部 6 片較直立往上長，下半部 4 片較矮
  const leaves: [number, number, number, number][] = [
    [0.3, 0.6, 0.22, 1.0],
    [1.35, 0.68, 0.16, 1.05],
    [2.4, 0.56, 0.26, 0.95],
    [3.45, 0.66, 0.18, 1.0],
    [4.5, 0.58, 0.24, 0.95],
    [5.5, 0.7, 0.14, 1.0],
    // 下半部：葉柄短、葉子小一點，填滿盆口上方
    [0.85, 0.22, 0.5, 0.78],
    [2.95, 0.26, 0.45, 0.8],
    [4.95, 0.2, 0.55, 0.75],
    [1.95, 0.3, 0.4, 0.82],
  ];
  leaves.forEach(([yaw, len, lean, size], i) => {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const base = new THREE.Vector3(cy * 0.04, 0.36, sy * 0.04);
    const dir = new THREE.Vector3(cy * lean, 1, sy * lean).normalize();
    const stemLen = len * k * 0.82; // 讓最高的葉尖約落在 height
    const stemGeo = new THREE.CylinderGeometry(0.008, 0.012, stemLen, 6);
    stemGeo.translate(0, stemLen / 2, 0);
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.position.copy(base);
    stem.quaternion.setFromUnitVectors(up, dir);
    g.add(stem);
    const tip = base.clone().addScaledVector(dir, stemLen);
    // 葉片從葉柄頂端往上長
    // 葉尖朝上、只微微往外；葉面朝外上方
    const outward = new THREE.Vector3(cy * 0.55, 0.85, sy * 0.55).normalize();
    const normal = new THREE.Vector3(cy, 0.45, sy);
    normal.addScaledVector(outward, -normal.dot(outward)).normalize();
    const xAxis = new THREE.Vector3().crossVectors(outward, normal).normalize();
    const leaf = new THREE.Mesh(leafGeo, leafMats[i % 2]);
    leaf.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, outward, normal));
    leaf.position.copy(tip);
    leaf.scale.setScalar(size * k);
    leaf.castShadow = true;
    g.add(leaf);
  });
  return g;
}

/**
 * 掛板鹿角蕨：一塊直立的長方形木板上，緊貼著種了一大一小兩株鹿角蕨。
 * 每株底部有貼板的圓形盾葉，鹿角狀的葉片從植株中心「往上」長、末端分岔。
 * 木板面向 +Z（房間內側），原點在木板中心。
 */
export function createStaghornBoard(): THREE.Group {
  const g = new THREE.Group();
  const boardW = 0.34;
  const boardH = 0.44;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(boardW, boardH, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x8a5e3b, roughness: 0.88 }),
  );
  board.castShadow = true;
  g.add(board);

  const shieldMat = new THREE.MeshStandardMaterial({ color: 0x8c9a4e, roughness: 0.8 });
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x4f8a43, roughness: 0.72 });
  const down = new THREE.Vector3(0, -1, 0);

  // 一片葉子：尖端在植株中心，往 dir 方向長、越長越寬，末端分岔成鹿角
  const addFrond = (origin: THREE.Vector3, angle: number, len: number, width: number) => {
    const dir = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0.28).normalize();
    const geo = new THREE.ConeGeometry(width, len, 6);
    geo.translate(0, -len / 2, 0);
    const frond = new THREE.Mesh(geo, frondMat);
    frond.scale.set(1, 1, 0.3);
    frond.position.copy(origin);
    frond.quaternion.setFromUnitVectors(down, dir);
    frond.castShadow = true;
    g.add(frond);
    const tip = origin.clone().add(dir.clone().multiplyScalar(len * 0.92));
    for (const side of [-0.4, 0.4]) {
      const forkDir = new THREE.Vector3(Math.cos(angle + side), Math.sin(angle + side), 0.2).normalize();
      const forkLen = len * 0.36;
      const fg = new THREE.ConeGeometry(width * 0.6, forkLen, 5);
      fg.translate(0, -forkLen / 2, 0);
      const fork = new THREE.Mesh(fg, frondMat);
      fork.scale.set(1, 1, 0.3);
      fork.position.copy(tip);
      fork.quaternion.setFromUnitVectors(down, forkDir);
      g.add(fork);
    }
  };

  // 一株：盾葉＋往上展開的葉片（角度集中在 45°～135°，也就是朝上）
  const addPlant = (cx: number, cy: number, size: number) => {
    const shield = new THREE.Mesh(new THREE.SphereGeometry(0.075 * size, 14, 10), shieldMat);
    shield.scale.set(1, 0.85, 0.4);
    shield.position.set(cx, cy, 0.03);
    g.add(shield);
    const origin = new THREE.Vector3(cx, cy, 0.05);
    const angles = [55, 75, 92, 110, 128];
    angles.forEach((deg, i) => {
      const k = i === 2 ? 1.15 : i === 1 || i === 3 ? 1.05 : 0.9;
      addFrond(origin, (deg * Math.PI) / 180, 0.3 * size * k, 0.05 * size);
    });
  };

  // 大株在左下、小株緊貼在右邊略高的位置
  addPlant(-0.05, -0.1, 1);
  addPlant(0.09, -0.02, 0.6);
  return g;
}

/**
 * Builds natural wooden branch play stand (F: 60x60x120cm).
 */
export function createBranchStand(woodMat: THREE.Material, matFloorColor = 0x564d44): THREE.Group {
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1e21, roughness: 0.78, metalness: 0.15 });
  const forkMat = new THREE.MeshStandardMaterial({ color: 0x43484e, roughness: 0.5, metalness: 0.55 });
  const wheelLift = 0.08;

  // 4 black caster wheels matching exact central slotted rack wheel size (radius 0.036, width 0.028)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.028, 12), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx * 0.24, 0.036, sz * 0.24);
      wheel.castShadow = true;
      g.add(wheel);

      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.044, 0.038), forkMat);
      fork.position.set(sx * 0.24, 0.058, sz * 0.24);
      g.add(fork);
    }
  }

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.025, 0.62),
    new THREE.MeshStandardMaterial({ color: matFloorColor, roughness: 0.85 }),
  );
  pad.position.y = wheelLift + 0.0125;
  pad.receiveShadow = true;
  pad.castShadow = true;
  g.add(pad);

  const trunkLen = 1.05;
  const trunkCenterY = wheelLift + 0.54;
  const trunkLean = 0.08;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.048, trunkLen, 8), woodMat);
  trunk.position.set(0, trunkCenterY, 0);
  trunk.rotation.z = trunkLean;
  trunk.castShadow = true;
  g.add(trunk);

  // 主幹上某個高度的中心點（主幹往 -X 微傾）
  const trunkPoint = (y: number) =>
    new THREE.Vector3(-Math.tan(trunkLean) * (y - trunkCenterY), y, 0);
  const up = new THREE.Vector3(0, 1, 0);
  // 從 base 點往 dir 方向長出一根樹枝，根部埋進主幹裡，接縫處加一個小節點
  const addLimb = (base: THREE.Vector3, dir: THREE.Vector3, len: number, rBase: number, rTip: number) => {
    const geo = new THREE.CylinderGeometry(rTip, rBase, len, 7);
    geo.translate(0, len / 2, 0);
    const limb = new THREE.Mesh(geo, woodMat);
    limb.position.copy(base);
    limb.quaternion.setFromUnitVectors(up, dir.clone().normalize());
    limb.castShadow = true;
    g.add(limb);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(rBase * 1.15, 8, 6), woodMat);
    knot.position.copy(base);
    g.add(knot);
    return base.clone().add(dir.clone().normalize().multiplyScalar(len));
  };

  // [高度, 水平角度, 仰角, 長度]
  const limbs: [number, number, number, number][] = [
    [0.5, 0.4, 0.35, 0.34],
    [0.66, 2.3, 0.45, 0.4],
    [0.8, -1.0, 0.4, 0.42],
    [0.92, 3.6, 0.55, 0.36],
    [1.02, 1.2, 0.7, 0.3],
  ];
  for (const [h, yaw, pitch, len] of limbs) {
    const base = trunkPoint(wheelLift + h);
    const dir = new THREE.Vector3(
      Math.cos(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.sin(yaw) * Math.cos(pitch),
    );
    const tip = addLimb(base, dir, len, 0.024, 0.016);
    // 末端分出一根小枝，像真的樹枝分岔
    const twig = new THREE.Vector3(
      Math.cos(yaw + 0.7) * Math.cos(pitch + 0.5),
      Math.sin(pitch + 0.5),
      Math.sin(yaw + 0.7) * Math.cos(pitch + 0.5),
    );
    addLimb(tip.clone().sub(dir.clone().normalize().multiplyScalar(len * 0.35)), twig, len * 0.45, 0.014, 0.01);
  }

  return g;
}

/**
 * Builds Q-version staff character strictly adhering to PRD attire:
 * Male（犬犬）: grey sleeveless shirt, silver chain, short spiky hair, black shorts, light grey shoes.
 * Female: white short-sleeve tee, light denim jeans, white shoes.
 */
export function createChibiStaff(
  variant: 'male' | 'female' | 'bob',
  shadowTex: THREE.CanvasTexture,
  waypoints: THREE.Vector3[],
): StaffRig {
  const group = new THREE.Group();
  // 'bob'：短鮑伯頭女生（米白上衣＋咖啡色圍裙＋藍灰裙子＋咖啡色鞋），對應團隊成員第三位插圖
  const isBob = variant === 'bob';
  // 造型：「圓潤公仔」——膠囊身體、大頭、眼睛反光與腮紅（2026-12-23 使用者選定）
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cfb0, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({
    color: variant === 'male' ? 0x1f1c1a : isBob ? 0x5a3a2a : 0x3b2a22,
    roughness: 0.6,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    // 男生照團隊成員第二位插圖（犬犬）：灰色無袖上衣
    color: variant === 'male' ? 0x7e7f86 : isBob ? 0xf7f1e5 : 0xf7f7f5,
    roughness: 0.7,
  });
  const bottomMat = new THREE.MeshStandardMaterial({
    color: variant === 'male' ? 0x33363b : isBob ? 0x4a5a6b : 0x7ea6c8,
    roughness: 0.7,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: isBob ? 0x7a4e3a : variant === 'male' ? 0xcfd3d6 : 0xf4f4f2,
    roughness: 0.5,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 0.25 });
  const shineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const blushMat = new THREE.MeshStandardMaterial({ color: 0xf2a3a0, roughness: 0.8 });

  addContactShadow(group, shadowTex, 0.5, 0.5, 0.015);

  const part = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };

  // 腿：支點在髖部（幾何往下移），走路時以髖部為軸擺動；鞋子掛在腿上一起動
  const HIP_Y = 0.28;
  const legGeo = new THREE.CapsuleGeometry(0.055, 0.14, 6, 12);
  legGeo.translate(0, -0.125, 0);
  const legMat = variant === 'female' ? bottomMat : skinMat;
  const leftLeg = part(legGeo, legMat, -0.075, HIP_Y);
  const rightLeg = part(legGeo, legMat, 0.075, HIP_Y);
  for (const leg of [leftLeg, rightLeg]) {
    const shoe = part(new THREE.SphereGeometry(0.07, 16, 12), shoeMat, 0, -0.235, 0.025, leg);
    shoe.scale.set(1, 0.65, 1.35);
  }

  // 男生短褲的褲管：掛在腿上，走路時跟著擺動
  if (variant === 'male') {
    const cuffGeo = new THREE.CylinderGeometry(0.07, 0.076, 0.13, 18);
    for (const leg of [leftLeg, rightLeg]) part(cuffGeo, bottomMat, 0, -0.065, 0, leg);
  }

  // 褲子／裙子
  if (isBob) part(new THREE.CylinderGeometry(0.15, 0.22, 0.2, 24), bottomMat, 0, 0.33);
  else part(new THREE.CapsuleGeometry(0.14, 0.04, 6, 20), bottomMat, 0, 0.33);

  // 身體
  part(new THREE.CapsuleGeometry(0.15, 0.16, 8, 24), shirtMat, 0, 0.5);

  if (isBob) {
    // 咖啡色圍裙：貼著身體的前片＋腰帶＋背後蝴蝶結
    const apronMat = new THREE.MeshStandardMaterial({ color: 0x9c6b4e, roughness: 0.8, side: THREE.DoubleSide });
    const apronDark = new THREE.MeshStandardMaterial({ color: 0x7e5238, roughness: 0.85 });
    part(new THREE.CylinderGeometry(0.158, 0.2, 0.34, 24, 1, true, -0.7, 1.4), apronMat, 0, 0.43);
    const band = part(new THREE.TorusGeometry(0.158, 0.01, 6, 28), apronDark, 0, 0.47);
    band.rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) {
      const loop = part(new THREE.SphereGeometry(0.026, 8, 6), apronDark, sx * 0.03, 0.47, -0.16);
      loop.scale.set(1.3, 0.8, 0.5);
    }
    // 掛脖帶：從圍裙上緣沿著胸口往上，繞到脖子後面
    const strapPath = (pts: [number, number, number][]) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = new THREE.Vector3(...pts[i]);
        const b = new THREE.Vector3(...pts[i + 1]);
        const len = a.distanceTo(b);
        const seg = part(new THREE.CylinderGeometry(0.009, 0.009, len + 0.008, 6), apronDark);
        seg.position.copy(a).add(b).multiplyScalar(0.5);
        seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        if (i > 0) part(new THREE.SphereGeometry(0.0095, 8, 6), apronDark, a.x, a.y, a.z); // 轉折處接順
      }
    };
    for (const sx of [-1, 1]) {
      strapPath([
        [sx * 0.062, 0.595, 0.153],
        [sx * 0.058, 0.655, 0.133],
        [sx * 0.05, 0.705, 0.085],
        [sx * 0.045, 0.725, 0.0],
      ]);
    }
    // 胸前口袋
    part(new THREE.BoxGeometry(0.08, 0.05, 0.01), apronDark, 0, 0.4, 0.19).rotation.x = -0.12;
  }

  // 手臂：支點在肩膀（走路擺手、打字往前伸都以肩膀為軸）
  const SHOULDER_Y = 0.62;
  const armGeo = new THREE.CapsuleGeometry(0.045, 0.16, 6, 12);
  armGeo.translate(0, -0.1, 0);
  const leftArm = part(armGeo, skinMat, -0.185, SHOULDER_Y);
  const rightArm = part(armGeo, skinMat, 0.185, SHOULDER_Y);
  leftArm.rotation.z = -0.18;
  rightArm.rotation.z = 0.18;
  for (const arm of [leftArm, rightArm]) {
    // 打字時手臂位置不變，只往前轉（SceneViewport 讀這兩個值）
    arm.userData.restPos = arm.position.clone();
    arm.userData.workPos = arm.position.clone();
    if (variant !== 'male') part(new THREE.SphereGeometry(0.06, 14, 10), shirtMat, 0, -0.01, 0, arm);
  }

  // 大頭＋頭髮
  part(new THREE.SphereGeometry(0.27, 32, 24), skinMat, 0, 0.97);
  if (variant !== 'male') {
    // 髮片微微後傾，瀏海下緣露出眉毛
    part(new THREE.SphereGeometry(0.285, 48, 28, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat, 0, 0.985, -0.012).rotation.x = -0.33;
  }

  if (variant === 'male') {
    // 往上抓的刺短髮：髮片往後傾，露出額頭，兩側推短
    const TILT = -0.42;
    const cap = part(new THREE.SphereGeometry(0.284, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), hairMat, 0, 0.97, -0.004);
    cap.rotation.x = TILT;
    const up = new THREE.Vector3(0, 1, 0);
    const spikeGeos: THREE.BufferGeometry[] = [];
    for (const [count, polar, len] of [[1, 0, 0.07], [7, 0.36, 0.075], [13, 0.74, 0.075], [18, 1.12, 0.06]]) {
      for (let k = 0; k < count; k++) {
        const a = ((k + (polar > 1 ? 0.5 : 0)) / count) * Math.PI * 2;
        const dir = new THREE.Vector3(Math.sin(polar) * Math.sin(a), Math.cos(polar), Math.sin(polar) * Math.cos(a));
        dir.applyAxisAngle(new THREE.Vector3(1, 0, 0), TILT);
        const root = dir.clone().multiplyScalar(0.268 + len / 2);
        // 尖端再往上翹一點，像用髮蠟抓過
        const lean = dir.clone().add(new THREE.Vector3(0, 0.45, 0)).normalize();
        const cone = new THREE.ConeGeometry(0.052, len, 7);
        cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, lean));
        cone.translate(root.x, root.y + 0.97, root.z);
        spikeGeos.push(cone);
      }
    }
    part(mergeGeometries(spikeGeos), hairMat);

    // 耳朵
    for (const sx of [-1, 1]) {
      part(new THREE.SphereGeometry(0.045, 14, 10), skinMat, sx * 0.272, 0.93, 0).scale.set(0.7, 1, 1);
    }

    // 銀色粗鍊：一節一節的鍊環，貼著脖子繞一圈、前面微微垂下
    const chainMat = new THREE.MeshStandardMaterial({ color: 0xc3c8ce, roughness: 0.25, metalness: 0.6 });
    const LINKS = 22;
    const chainPoint = (a: number) => {
      const y = 0.712 - 0.064 * ((1 + Math.cos(a)) / 2) ** 1.5;
      const r = Math.sqrt(0.15 * 0.15 - Math.max(0, y - 0.58) ** 2) + 0.008;
      return new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    };
    const linkGeos: THREE.BufferGeometry[] = [];
    for (let k = 0; k < LINKS; k++) {
      const a = (k / LINKS) * Math.PI * 2;
      const tangent = chainPoint(a + 0.05).sub(chainPoint(a - 0.05)).normalize();
      const link = new THREE.TorusGeometry(0.0105, 0.0045, 6, 12);
      link.scale(1.35, 1, 1);
      if (k % 2) link.rotateX(Math.PI / 2);
      link.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), tangent));
      const p = chainPoint(a);
      link.translate(p.x, p.y, p.z);
      linkGeos.push(link);
    }
    part(mergeGeometries(linkGeos), chainMat);

    // 頭上站著的巴丹鸚鵡
    const cockatoo = createPerchedBird('cockatoo');
    cockatoo.position.set(0.06, 1.22, 0.0);
    cockatoo.scale.setScalar(1.45);
    group.add(cockatoo);
  }
  if (variant === 'female') {
    // 馬尾
    const tail = part(new THREE.SphereGeometry(0.1, 16, 12), hairMat, 0, 0.98, -0.3);
    tail.scale.set(0.9, 1.4, 0.9);
    // 右肩（角色面向 +Z，右手邊是 -X）站著金太陽
    const conure = createPerchedBird('sunConure');
    conure.position.set(-0.24, 0.66, 0.02);
    conure.scale.setScalar(1.45);
    group.add(conure);
  }
  if (isBob) {
    // 鮑伯頭：包住兩側與後腦
    part(new THREE.SphereGeometry(0.3, 32, 20, Math.PI * 0.7, Math.PI * 1.6, 0, Math.PI * 0.68), hairMat, 0, 0.97, -0.01);
    // 左肩站著玄鳳（右手操作滑鼠，不擋到）
    const tiel = createPerchedBird('cockatiel');
    tiel.position.set(0.24, 0.66, 0.02);
    tiel.scale.setScalar(1.45);
    group.add(tiel);
  }

  // 眉毛＋微笑：男生眉毛粗一點，女生細一點、用髮色
  const isMale = variant === 'male';
  const browMat = new THREE.MeshStandardMaterial({ color: isMale ? 0x1f1c1a : isBob ? 0x4a2e20 : 0x33241d, roughness: 0.7 });
  // 場景是暖色黃昏光，會把顏色照亮照橘，所以比插圖的 #8A4A3A 再深一些
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x4a2820, roughness: 0.9 });
  for (const sx of [-1, 1]) {
    const brow = part(
      new THREE.TorusGeometry(0.055, isMale ? 0.011 : 0.007, 6, 12, Math.PI * 0.36),
      browMat,
      sx * 0.09,
      isMale ? 0.982 : 0.97,
      isMale ? 0.254 : 0.258,
    );
    brow.rotation.set(-0.2, sx * 0.3, Math.PI * 0.32);
  }
  const smile = part(new THREE.TorusGeometry(0.038, isMale ? 0.009 : 0.008, 6, 16, Math.PI * 0.64), mouthMat, 0, 0.9, 0.258);
  smile.rotation.set(0.3, 0, -Math.PI * 0.82);

  // 眼睛（含反光）＋腮紅，面向 +Z
  for (const sx of [-1, 1]) {
    part(new THREE.SphereGeometry(0.034, 14, 10), eyeMat, sx * 0.09, 0.95, 0.245);
    part(new THREE.SphereGeometry(0.011, 8, 6), shineMat, sx * 0.09 + 0.01, 0.965, 0.275);
    const blush = part(new THREE.SphereGeometry(0.035, 12, 8), blushMat, sx * 0.16, 0.89, 0.2);
    blush.scale.set(1, 0.55, 0.4);
  }

  group.position.copy(waypoints[0]);

  return {
    group,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    waypoints,
    segmentIndex: 0,
    segmentT: 0,
    speed: variant === 'male' ? 0.62 : isBob ? 0.46 : 0.5,
    bobOffset: variant === 'male' ? 0 : isBob ? Math.PI * 0.5 : Math.PI,
    pauseTimer: 0,
    pauseDuration: variant === 'male' ? 1.5 : isBob ? 2.2 : 1.9,
    yieldTimer: 0,
    workTimer: 0,
    direction: 1,
  };
}

/**
 * Builds a rounded compact white hatchback (matching user's Nissan March reference photo).
 */
function createShuttleCar(shadowTex: THREE.CanvasTexture) {
  const carGroup = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xf7f5f0,
    roughness: 0.24,
    metalness: 0.22,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e12,
    roughness: 0.08,
    metalness: 0.32,
  });
  const grilleMat = new THREE.MeshStandardMaterial({ color: 0x2d3033, roughness: 0.65 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x232528, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.28, metalness: 0.85 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffe8b0,
    emissiveIntensity: 0.6,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xd63628,
    emissive: 0xb02218,
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });

  addContactShadow(carGroup, shadowTex, 1.8, 2.85, 0.02);

  // Smooth rounded hatchback side profile extruded along X with generous bevels
  const shape = new THREE.Shape();
  shape.moveTo(-1.05, 0.24);
  shape.quadraticCurveTo(-1.14, 0.42, -1.04, 0.66); // Rounded rear bumper
  shape.quadraticCurveTo(-0.92, 1.0, -0.56, 1.08);  // Curved rear hatch
  shape.lineTo(0.14, 1.09);                          // Smooth roofline
  shape.quadraticCurveTo(0.45, 1.06, 0.64, 0.72);   // Sloped windshield
  shape.quadraticCurveTo(1.04, 0.66, 1.12, 0.42);   // Cute rounded hood & nose
  shape.quadraticCurveTo(1.14, 0.24, 0.98, 0.24);   // Lower front bumper
  shape.lineTo(-1.05, 0.24);

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.94,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.13,
    bevelThickness: 0.14,
  });
  // Center along Z and rotate so +Z is the car front (+X in shape -> +Z in world)
  bodyGeo.translate(0, 0, -0.47);
  bodyGeo.rotateY(-Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  carGroup.add(bodyMesh);

  // Rounded dark window band extruded slightly proud of cabin sides
  const winShape = new THREE.Shape();
  winShape.moveTo(-0.82, 0.7);
  winShape.quadraticCurveTo(-0.74, 0.96, -0.48, 0.99);
  winShape.lineTo(0.1, 0.99);
  winShape.quadraticCurveTo(0.36, 0.97, 0.54, 0.7);
  winShape.lineTo(-0.82, 0.7);

  const winGeo = new THREE.ExtrudeGeometry(winShape, {
    depth: 1.08,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.03,
    bevelThickness: 0.075,
  });
  winGeo.translate(0, 0, -0.54);
  winGeo.rotateY(-Math.PI / 2);
  const winMesh = new THREE.Mesh(winGeo, glassMat);
  carGroup.add(winMesh);

  // Rounded front grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.06), grilleMat);
  grille.position.set(0, 0.37, 1.22);
  carGroup.add(grille);

  // Teardrop rounded headlights & smooth taillights
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), headlightMat);
    hl.scale.set(1.05, 0.72, 0.85);
    hl.position.set(sx * 0.42, 0.52, 1.13);
    carGroup.add(hl);

    const tl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), taillightMat);
    tl.scale.set(0.85, 1.05, 0.65);
    tl.position.set(sx * 0.42, 0.62, -1.16);
    carGroup.add(tl);

    // Cute rounded side mirrors
    const mirror = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), bodyMat);
    mirror.scale.set(1.25, 0.75, 0.9);
    mirror.position.set(sx * 0.64, 0.74, 0.36);
    carGroup.add(mirror);
  }

  // Explicit deep-black front & rear windshield panels seated clearly OUTSIDE the beveled curved cabin faces
  const frontWindshield = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.38, 0.1), glassMat);
  frontWindshield.position.set(0, 0.89, 0.67);
  frontWindshield.rotation.x = -0.68;
  carGroup.add(frontWindshield);

  const rearWindshield = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.38, 0.12), glassMat);
  rearWindshield.position.set(0, 0.86, -1.03);
  rearWindshield.rotation.x = 0.42;
  carGroup.add(rearWindshield);

  // Antenna removed per user feedback (avoid looking like a black line connecting the hotspot label to the car)

  // Rounded wheels + alloy rims
  const wheels: THREE.Mesh[] = [];
  const wheelPositions: [number, number, number][] = [
    [-0.56, 0.22, 0.68],
    [0.56, 0.22, 0.68],
    [-0.56, 0.22, -0.68],
    [0.56, 0.22, -0.68],
  ];
  for (const [wx, wy, wz] of wheelPositions) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.16, 18), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, wy, wz);
    wheel.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.175, 12), rimMat);
    wheel.add(rim);
    carGroup.add(wheel);
    wheels.push(wheel);
  }

  return { carGroup, wheels };
}

export function buildParrotInnScene(
  renderer: THREE.WebGLRenderer,
  onLogoLoaded?: () => void,
): BuiltParrotInnScene {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const hotspotAnchors = new Map<InteractiveObjectId, THREE.Object3D>();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const textures: THREE.Texture[] = [];
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const boardingFloorTex = trackTex(createBoardingFloorTexture(maxAniso));
  const balconyFloorTex = trackTex(createBalconyFloorTexture(maxAniso));
  const brickTex = trackTex(createWhiteBrickTexture(maxAniso));
  const turfTex = trackTex(createGrassTurfTexture(maxAniso));
  const roadTex = trackTex(createRoadTexture(maxAniso));
  const wireTex = trackTex(createWireGridTexture(maxAniso));
  const shadowTex = trackTex(createContactShadowTexture());
  const signFallbackTex = trackTex(createSignFallbackTexture(maxAniso));

  // Shared PBR Materials
  const wallCreamMat = new THREE.MeshStandardMaterial({ color: 0xeae1b8, roughness: 0.88 });
  const wallBrickMat = new THREE.MeshStandardMaterial({ map: brickTex, color: 0xffffff, roughness: 0.82 });
  // 東、西牆朝室內的那一面：背光，用稍亮的同色奶油，看起來才會和南牆一樣乾淨（顏色在 skinB.ts 的 RULES）
  const wallCreamSideMat = new THREE.MeshStandardMaterial({ color: 0xeae1b9, roughness: 0.88 });
  // 陽台北、東、南牆：冷白底＋深灰水滴狀波浪（addMural）；陽台西牆維持 wallWhiteMat
  const wallBalconyMat = new THREE.MeshStandardMaterial({ color: 0xeaeef1, roughness: 0.78 });
  const muralMat = new THREE.MeshStandardMaterial({ color: 0x646e77, roughness: 0.86 });
  const wallWhiteMat = new THREE.MeshStandardMaterial({ color: 0xeaeef0, roughness: 0.78 });
  const darkFrameMat = new THREE.MeshStandardMaterial({ color: 0x3a2c24, roughness: 0.5, metalness: 0.2 });
  const whiteFrameMat = new THREE.MeshStandardMaterial({ color: 0xecedeb, roughness: 0.52, metalness: 0.12 });
  const glassDoorMat = new THREE.MeshStandardMaterial({
    color: 0xc2d5d8,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const woodShelfMat = new THREE.MeshStandardMaterial({ color: 0xc7a882, roughness: 0.72 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x73523a, roughness: 0.88 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcfd6db, roughness: 0.28, metalness: 0.82 });
  const wireMat = new THREE.MeshStandardMaterial({
    map: wireTex,
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.75,
    transparent: true,
    alphaTest: 0.18,
    side: THREE.DoubleSide,
  });
  const trayMat = new THREE.MeshStandardMaterial({ color: 0x456b5b, roughness: 0.62 });
  const yellowBasketMat = new THREE.MeshStandardMaterial({ color: 0xe5be3a, roughness: 0.6 });

  const { totalWidth, boardingWidth, balconyWidth, depth, wallHeight, floorThickness, halfW, halfD, dividerX } = FLOOR_DIMS;
  const floorTopY = floorThickness;
  const floorCenterY = floorThickness / 2;

  // --- GROUND & UNIFIED 10 CM FLOOR SLABS (flush at top = 0.10m, bottom = 0.00m) ---
  // 外部草地、遠景分層與樹木都在 heroEnvironment.ts（模型直接放在那片 3D 地面上）

  // Exterior front porch dimensions (1.5x previous 1.05m width = 1.575m)
  const t = 0.14;
  const porchW = 1.05 * 1.5;
  const porchSpanW = porchW + t;

  // Boarding room floor (688 x 460 cm, unified 10 cm slab)
  const boardingFloor = new THREE.Mesh(
    new THREE.BoxGeometry(boardingWidth, floorThickness, depth),
    new THREE.MeshStandardMaterial({ map: boardingFloorTex, color: 0xf4e8d2, roughness: 0.44, metalness: 0.04 }),
  );
  boardingFloor.position.set(-halfW + boardingWidth / 2, floorCenterY, 0);
  boardingFloor.receiveShadow = true;
  root.add(boardingFloor);

  // Balcony floor (260 x 460 cm, unified 10 cm slab)
  const balconyFloor = new THREE.Mesh(
    new THREE.BoxGeometry(balconyWidth, floorThickness, depth),
    new THREE.MeshStandardMaterial({ map: balconyFloorTex, color: 0xe6ecee, roughness: 0.46, metalness: 0.05 }),
  );
  balconyFloor.position.set(dividerX + balconyWidth / 2, floorCenterY, 0);
  balconyFloor.receiveShadow = true;
  root.add(balconyFloor);

  // --- EXTERIOR WALLS ---
  const capMat = new THREE.MeshStandardMaterial({ color: 0x5d5346, roughness: 0.8 });

  // 圓角牆角：以圓柱扇形補滿外牆角／牆端（theta 0 指向 +z、π/2 指向 +x；扇形含上下封面）
  const addRoundPiece = (
    parent: THREE.Object3D,
    x: number,
    z: number,
    yMin: number,
    yMax: number,
    radius: number,
    thetaStart: number,
    thetaLength: number,
    mat: THREE.Material,
  ) => {
    const h = yMax - yMin;
    const piece = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, h, 20, 1, false, thetaStart, thetaLength), mat);
    piece.position.set(x, yMin + h / 2, z);
    piece.castShadow = true;
    piece.receiveShadow = true;
    parent.add(piece);
    return piece;
  };

  // 單一圓角的一體窗框：平面左上角為圓弧，其餘三個外角與內孔皆為直角；在 XY 平面、沿 z 厚度置中
  const seCornerFrameGeometry = (
    outerW: number,
    outerH: number,
    innerW: number,
    innerH: number,
    depth: number,
    cornerR: number,
  ) => {
    const x0 = -outerW / 2;
    const x1 = outerW / 2;
    const y0 = -outerH / 2;
    const y1 = outerH / 2;
    const shape = new THREE.Shape();
    shape.moveTo(x0, y0);
    shape.lineTo(x1, y0);
    shape.lineTo(x1, y1);
    shape.lineTo(x0 + cornerR, y1);
    shape.quadraticCurveTo(x0, y1, x0, y1 - cornerR);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-innerW / 2, -innerH / 2);
    hole.lineTo(-innerW / 2, innerH / 2);
    hole.lineTo(innerW / 2, innerH / 2);
    hole.lineTo(innerW / 2, -innerH / 2);
    hole.closePath();
    shape.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 });
    geo.translate(0, 0, -depth / 2);
    return geo;
  };

  // Boarding North (Top) brick wall with real open window cutouts & consistent world-space brick UVs
  const addNorthWallSeg = (xMin: number, xMax: number, yMin: number, yMax: number, mat: THREE.Material | THREE.Material[]) => {
    const w = xMax - xMin;
    const h = yMax - yMin;
    const geo = new THREE.BoxGeometry(w, h, t);
    // Align UVs in world meters so brick size & mortar lines match across pillars, sills, and lintels
    const brickScaleX = 0.38;
    const brickScaleY = 0.55;
    const uvAttr = geo.attributes.uv;
    const normAttr = geo.attributes.normal;
    const posAttr = geo.attributes.position;
    const cx = (xMin + xMax) / 2;
    const cy = (yMin + yMax) / 2;
    for (let i = 0; i < uvAttr.count; i++) {
      const nz = Math.abs(normAttr.getZ(i));
      const nx = Math.abs(normAttr.getX(i));
      if (nz > 0.5) {
        const wx = cx + posAttr.getX(i);
        const wy = cy + posAttr.getY(i);
        uvAttr.setXY(i, (wx + halfW) * brickScaleX, wy * brickScaleY);
      } else if (nx > 0.5) {
        const wz = posAttr.getZ(i);
        const wy = cy + posAttr.getY(i);
        uvAttr.setXY(i, wz * brickScaleX, wy * brickScaleY);
      }
    }
    uvAttr.needsUpdate = true;
    const seg = new THREE.Mesh(geo, mat);
    seg.position.set(cx, cy, -halfD - t / 2);
    seg.castShadow = true;
    seg.receiveShadow = true;
    root.add(seg);
  };
  // Cutouts for windows at wx = -2.55 (width 1.17 -> -3.135..-1.965) & wx = 0.22 (-0.365..0.805), y = 0.98..2.06
  addNorthWallSeg(-halfW, -3.135, 0, wallHeight, wallBrickMat);
  addNorthWallSeg(-3.135, -1.965, 0, 0.98, wallBrickMat);
  addNorthWallSeg(-3.135, -1.965, 2.06, wallHeight, wallBrickMat);
  addNorthWallSeg(-1.965, -0.365, 0, wallHeight, wallBrickMat);
  addNorthWallSeg(-0.365, 0.805, 0, 0.98, wallBrickMat);
  addNorthWallSeg(-0.365, 0.805, 2.06, wallHeight, wallBrickMat);
  addNorthWallSeg(0.805, dividerX, 0, wallHeight, wallBrickMat);

  const northBoardingCap = new THREE.Mesh(new THREE.BoxGeometry(boardingWidth, 0.04, t), capMat);
  northBoardingCap.position.set(-halfW + boardingWidth / 2, wallHeight + 0.02, -halfD - t / 2);
  root.add(northBoardingCap);

  // Two dark-brown windows on north brick wall (117cm each per blueprint)
  // Non-overlapping layered frame/glass/mullion construction prevents exterior z-fighting flicker
  const exhaustFanMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f1, roughness: 0.5 });
  const exhaustHoodMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ea, roughness: 0.48, metalness: 0.08 });
  const exhaustDarkMat = new THREE.MeshStandardMaterial({ color: 0x35393e, roughness: 0.62 });
  const exhaustBladeMat = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, roughness: 0.42, metalness: 0.35 });
  const fanRotors: THREE.Group[] = [];
  // 之後會整組合併成少數網格的靜態群組（效能優化）
  const staticGroups: THREE.Object3D[] = [];
  // 室內面：白色浮雕扇葉，後方底色略灰，讓立體感更明顯
  const exhaustRecessMat = new THREE.MeshStandardMaterial({ color: 0xd9d7d1, roughness: 0.75 });
  const exhaustBladeFaceMat = new THREE.MeshStandardMaterial({ color: 0xfbfaf7, roughness: 0.42 });
  // 室內面扇葉的形狀：從中心往外、尾端圓弧並略微彎曲的葉片
  const fanBladeShape = new THREE.Shape();
  fanBladeShape.moveTo(0.022, -0.012);
  fanBladeShape.quadraticCurveTo(0.07, -0.03, 0.098, -0.006);
  fanBladeShape.quadraticCurveTo(0.104, 0.022, 0.078, 0.034);
  fanBladeShape.quadraticCurveTo(0.05, 0.026, 0.022, 0.012);
  fanBladeShape.closePath();
  // 浮雕扇葉：有厚度、邊緣圓角，從底面微微凸起
  const fanBladeFaceGeo = new THREE.ExtrudeGeometry(fanBladeShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 4,
    curveSegments: 8,
  });
  const windWisps: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseX: number;
    baseY: number;
    baseZ: number;
    swayAmpX: number;
    swayAmpY: number;
    travelDist: number;
    riseY: number;
    speed: number;
    phase: number;
    rollSpeed: number;
    maxOpacity: number;
  }[] = [];

  // Flush in the upper-right corner of each north window frame (top inner edge y=1.98, right inner edge wx+0.505)
  const fanSize = 0.26;
  const fanY = 1.98 - fanSize / 2; // 1.85 -> flush with top frame bottom edge
  for (const wx of [-2.55, 0.22]) {
    const winGroup = new THREE.Group();
    // Outer frame extends cleanly past wall front/back faces
    const topF = new THREE.Mesh(new THREE.BoxGeometry(1.17, 0.08, 0.22), darkFrameMat);
    topF.position.y = 0.5;
    winGroup.add(topF);
    const botF = new THREE.Mesh(new THREE.BoxGeometry(1.17, 0.08, 0.22), darkFrameMat);
    botF.position.y = -0.5;
    winGroup.add(botF);
    const leftF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.22), darkFrameMat);
    leftF.position.x = -0.545;
    winGroup.add(leftF);
    const rightF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.22), darkFrameMat);
    rightF.position.x = 0.545;
    winGroup.add(rightF);
    // Recessed glass pane (does not overlap frame faces)
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.01, 0.92, 0.05), glassDoorMat);
    winGroup.add(pane);
    // Center mullion sits proud of glass
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.92, 0.14), darkFrameMat);
    winGroup.add(mullion);
    winGroup.position.set(wx, 1.52, -halfD - t / 2);
    root.add(winGroup);
    staticGroups.push(winGroup);

    // Uniform square through-window exhaust fan flush in the upper-right corner (no round sleeve)
    const fanX = wx + 0.505 - fanSize / 2; // wx + 0.375 -> flush with right frame inner edge
    const fanGroup = new THREE.Group();
    fanGroup.position.set(fanX, fanY, -halfD - t / 2);

    // Uniform 0.26 x 0.26 square through-window duct walls spanning indoor (+0.095) to outdoor (-0.145)
    const housingDepth = 0.24;
    const wallT = 0.018;
    const sqHorizGeo = new THREE.BoxGeometry(fanSize, wallT, housingDepth);
    const sqVertGeo = new THREE.BoxGeometry(wallT, fanSize - wallT * 2, housingDepth);
    for (const sy of [-1, 1]) {
      const hBar = new THREE.Mesh(sqHorizGeo, exhaustHoodMat);
      hBar.position.set(0, sy * (fanSize / 2 - wallT / 2), -0.025);
      hBar.castShadow = true;
      fanGroup.add(hBar);
    }
    for (const sx of [-1, 1]) {
      const vBar = new THREE.Mesh(sqVertGeo, exhaustHoodMat);
      vBar.position.set(sx * (fanSize / 2 - wallT / 2), 0, -0.025);
      vBar.castShadow = true;
      fanGroup.add(vBar);
    }

    // Inner dark square throat backing behind slats/blades
    const squareThroat = new THREE.Mesh(
      new THREE.BoxGeometry(fanSize - wallT * 2 - 0.004, fanSize - wallT * 2 - 0.004, 0.02),
      exhaustDarkMat,
    );
    squareThroat.position.z = -0.02;
    fanGroup.add(squareThroat);

    // Slim square indoor bezel + protective slats (+Z room side)
    const indoorBezel = new THREE.Mesh(new THREE.BoxGeometry(fanSize, fanSize, 0.024), exhaustFanMat);
    indoorBezel.position.z = 0.09;
    fanGroup.add(indoorBezel);

    // 室內面：內嵌的圓形凹槽＋白色扇葉紋路（靜態，不轉動）
    const recess = new THREE.Mesh(new THREE.CircleGeometry(0.108, 32), exhaustRecessMat);
    recess.position.z = 0.1025;
    fanGroup.add(recess);
    // 軸心：圓潤的浮雕凸起
    const fanHubFace = new THREE.Mesh(new THREE.SphereGeometry(0.028, 20, 10), exhaustBladeFaceMat);
    fanHubFace.scale.set(1, 1, 0.55);
    fanHubFace.position.z = 0.1035;
    fanGroup.add(fanHubFace);
    for (let b = 0; b < 5; b++) {
      const blade = new THREE.Mesh(fanBladeFaceGeo, exhaustBladeFaceMat);
      blade.rotation.z = (b / 5) * Math.PI * 2;
      blade.position.z = 0.1028;
      fanGroup.add(blade);
    }

    // Slim square outdoor trim & rain lip (-Z exterior face, exact same 0.26 x 0.26 footprint)
    const exteriorTrim = new THREE.Mesh(new THREE.BoxGeometry(fanSize, fanSize, 0.028), exhaustFanMat);
    exteriorTrim.position.z = -0.145;
    exteriorTrim.castShadow = true;
    fanGroup.add(exteriorTrim);

    const rainLip = new THREE.Mesh(new THREE.BoxGeometry(fanSize + 0.01, 0.016, 0.065), exhaustFanMat);
    rainLip.position.set(0, fanSize / 2 + 0.004, -0.15);
    rainLip.rotation.x = 0.18;
    fanGroup.add(rainLip);

    const rearAperture = new THREE.Mesh(
      new THREE.BoxGeometry(fanSize - wallT * 2, fanSize - wallT * 2, 0.026),
      exhaustDarkMat,
    );
    rearAperture.position.z = -0.152;
    fanGroup.add(rearAperture);

    for (const ly of [-0.06, 0, 0.06]) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.013, 0.022), exhaustFanMat);
      louver.position.set(0, ly, -0.168);
      louver.rotation.x = 0.3;
      fanGroup.add(louver);
    }

    // Compact 5-blade rotor inside square frame
    const rotor = new THREE.Group();
    rotor.position.z = -0.136;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.028, 12), exhaustBladeMat);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);
    for (let b = 0; b < 5; b++) {
      const angle = (b / 5) * Math.PI * 2;
      const bladePivot = new THREE.Group();
      bladePivot.rotation.z = angle;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.03, 0.006), exhaustBladeMat);
      blade.position.x = 0.048;
      blade.rotation.x = 0.35;
      bladePivot.add(blade);
      rotor.add(bladePivot);
    }
    fanGroup.add(rotor);

    root.add(fanGroup);
    staticGroups.push(fanGroup);

    // Finer, light-blue pig-tail corkscrew airflow spirals (count halved: 2 per fan)
    const extStartZ = -halfD - t - 0.14;
    const wispPalette = [0x5eb8f5, 0x7cc8fa];
    const streamOffsets = [
      { ox: -0.045, oy: 0.035, travel: 0.64, rise: 0.12, speed: 0.36, phase: 0.0, len: 0.34, rad: 0.0098, curlR: 0.036, turns: 2.0, dir: 1, roll: 2.8, op: 0.88 },
      { ox: 0.048, oy: -0.025, travel: 0.6, rise: 0.08, speed: 0.32, phase: 0.48, len: 0.32, rad: 0.0092, curlR: 0.033, turns: 1.85, dir: -1, roll: -2.5, op: 0.84 },
    ];
    for (let si = 0; si < streamOffsets.length; si++) {
      const cfg = streamOffsets[si];
      const pts: THREE.Vector3[] = [];
      const segs = 22;
      for (let k = 0; k <= segs; k++) {
        const u = k / segs;
        const theta = u * Math.PI * 2 * cfg.turns * cfg.dir;
        const r = cfg.curlR * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.72);
        pts.push(
          new THREE.Vector3(
            Math.cos(theta) * r,
            Math.sin(theta) * r + u * 0.025,
            -u * cfg.len,
          ),
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const streamGeo = new THREE.TubeGeometry(curve, 26, cfg.rad, 6, false);
      const streamMat = new THREE.MeshBasicMaterial({
        color: wispPalette[si % wispPalette.length],
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const streamMesh = new THREE.Mesh(streamGeo, streamMat);
      const bx = fanX + cfg.ox;
      const by = fanY + cfg.oy;
      streamMesh.position.set(bx, by, extStartZ);
      root.add(streamMesh);
      windWisps.push({
        mesh: streamMesh,
        mat: streamMat,
        baseX: bx,
        baseY: by,
        baseZ: extStartZ,
        swayAmpX: 0.024 * cfg.dir,
        swayAmpY: 0.018,
        travelDist: cfg.travel,
        riseY: cfg.rise,
        speed: cfg.speed,
        phase: cfg.phase,
        rollSpeed: cfg.roll,
        maxOpacity: cfg.op,
      });
    }
  }

  // Round matte knit wall speaker centered between the two windows, lowered 10cm to y = 2.12 (no front ring)
  const speakerX = (-1.965 + -0.365) / 2;
  const speakerY = 2.12;
  const speakerGroup = new THREE.Group();
  speakerGroup.position.set(speakerX, speakerY, -halfD);

  const knitTex = trackTex(createKnitFabricTexture(maxAniso));
  const speakerMountMat = new THREE.MeshStandardMaterial({
    color: 0xd5cec4,
    roughness: 0.95,
    metalness: 0.0,
  });
  const speakerKnitMat = new THREE.MeshStandardMaterial({
    map: knitTex,
    bumpMap: knitTex,
    bumpScale: 0.012,
    color: 0xfbf8f2,
    roughness: 0.98,
    metalness: 0.0,
  });

  // Thin flush wall mount collar
  const spkCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.09, 0.006, 24),
    speakerMountMat,
  );
  spkCollar.rotation.x = Math.PI / 2;
  spkCollar.position.z = 0.003;
  speakerGroup.add(spkCollar);

  // Clean smooth round matte knit hemisphere speaker (no ring on face)
  const spkDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.086, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
    speakerKnitMat,
  );
  spkDome.rotation.x = Math.PI / 2;
  spkDome.position.z = 0.005;
  spkDome.castShadow = true;
  speakerGroup.add(spkDome);

  root.add(speakerGroup);

  // Halved count (3 notes) in light-coffee to light-grey tones, spreading farther & wider, never below horizontal
  const NOTE_LIFESPAN = 3.6;
  const notePalette = ['#a6866a', '#9e978e', '#a9aeb3'];
  const noteTextures = notePalette.map((hex, idx) =>
    trackTex(createMusicNoteTexture(idx % 2 === 0 ? 'single' : 'double', hex, maxAniso)),
  );
  const notePlaneGeo = new THREE.PlaneGeometry(0.28, 0.28);
  const noteEmitterOrigin = new THREE.Vector3(speakerX, speakerY + 0.02, -halfD + 0.1);
  const noteTrajectories = [
    { driftX: -0.76, driftZ: 0.46, riseY: 0.18, phase: 0.3 },
    { driftX: 0.04, driftZ: 0.88, riseY: 0.52, phase: 2.3 },
    { driftX: 0.74, driftZ: 0.5, riseY: 0.26, phase: 4.4 },
  ];
  const floatingNotes: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    driftX: number;
    driftZ: number;
    riseY: number;
    phase: number;
  }[] = [];

  for (let ni = 0; ni < noteTrajectories.length; ni++) {
    const traj = noteTrajectories[ni];
    const mat = new THREE.MeshBasicMaterial({
      map: noteTextures[ni % noteTextures.length],
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const noteMesh = new THREE.Mesh(notePlaneGeo, mat);
    noteMesh.position.copy(noteEmitterOrigin);
    root.add(noteMesh);
    floatingNotes.push({
      mesh: noteMesh,
      mat,
      age: (ni / noteTrajectories.length) * NOTE_LIFESPAN,
      driftX: traj.driftX,
      driftZ: traj.driftZ,
      riseY: traj.riseY,
      phase: traj.phase,
    });
  }

  const westMats = [wallCreamSideMat, wallCreamMat, wallCreamMat, wallCreamMat, wallCreamMat, wallCreamMat]; // +x 是室內面
  // West (Left) boarding wall with 落地門 大門 (156cm at bottom)
  const westUpperWall = new THREE.Mesh(new THREE.BoxGeometry(t, wallHeight, 3.04), westMats);
  westUpperWall.position.set(-halfW - t / 2, wallHeight / 2, -halfD + 1.52);
  westUpperWall.castShadow = true;
  westUpperWall.receiveShadow = true;
  root.add(westUpperWall);

  const westCap = new THREE.Mesh(new THREE.BoxGeometry(t, 0.04, 3.04), capMat);
  westCap.position.set(-halfW - t / 2, wallHeight + 0.02, -halfD + 1.52);
  root.add(westCap);

  // 西北外牆角：補滿北牆與西牆之間的缺角，外緣做成半徑＝牆厚的圓角（頂蓋同形）
  addRoundPiece(root, -halfW, -halfD, 0, wallHeight, t, Math.PI, Math.PI / 2, wallCreamMat);
  addRoundPiece(root, -halfW, -halfD, wallHeight, wallHeight + 0.04, t, Math.PI, Math.PI / 2, capMat);

  // Entrance sliding door frame
  const entranceFrame = new THREE.Group();
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 1.56), darkFrameMat);
  topBar.position.y = 2.16;
  entranceFrame.add(topBar);
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 1.48), glassDoorMat);
  doorGlass.position.y = 1.06;
  entranceFrame.add(doorGlass);
  const postS = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.1), darkFrameMat);
  postS.position.set(0, 1.1, 0.74);
  entranceFrame.add(postS);
  const postN = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.1), darkFrameMat);
  postN.position.set(0, 1.1, -0.74);
  entranceFrame.add(postN);
  entranceFrame.position.set(-halfW - t / 2, 0, halfD - 0.78);
  root.add(entranceFrame);

  // Shared green artificial turf material (used by entrance doormat, computer rack B, and ceiling foliage)
  const turfMat = new THREE.MeshStandardMaterial({ map: turfTex, color: 0xffffff, roughness: 0.94 });

  // Missing wall header above main entrance door frame (closes gap up to wallHeight)
  const westDoorHeader = new THREE.Mesh(
    new THREE.BoxGeometry(t, 0.34, 1.56 - t / 2),
    westMats,
  );
  westDoorHeader.position.set(-halfW - t / 2, 2.38, halfD - 0.78 - t / 4);
  westDoorHeader.castShadow = true;
  westDoorHeader.receiveShadow = true;
  root.add(westDoorHeader);
  // 大門上方牆體的前端（剖面側）做半圓收邊，與其他牆端一致
  addRoundPiece(root, -halfW - t / 2, halfD - t / 2, 2.21, wallHeight, t / 2, -Math.PI / 2, Math.PI, wallCreamMat);

  const westDoorHeaderCap = new THREE.Mesh(
    new THREE.BoxGeometry(t, 0.04, 1.56 - t / 2),
    capMat,
  );
  westDoorHeaderCap.position.set(-halfW - t / 2, wallHeight + 0.02, halfD - 0.78 - t / 4);
  root.add(westDoorHeaderCap);
  addRoundPiece(root, -halfW - t / 2, halfD - t / 2, wallHeight, wallHeight + 0.04, t / 2, -Math.PI / 2, Math.PI, capMat);

  // Artificial grass doormat right inside the main entrance doorway (flush on 10cm floor)
  const entryDoormat = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.016, 1.35),
    turfMat,
  );
  entryDoormat.position.set(-halfW + 0.52, floorTopY + 0.008, halfD - 0.78);
  entryDoormat.receiveShadow = true;
  root.add(entryDoormat);

  // 門口進門右手邊（+Z 側）：龜背芋盆栽，高度約到第二層鳥籠（~1.2m）
  const entryPlantGroup = createMonstera(1.2);
  entryPlantGroup.position.set(-halfW + 0.39, floorTopY, halfD - 0.28);
  root.add(entryPlantGroup);
  staticGroups.push(entryPlantGroup);

  // 陽台東牆只有朝裡面的那一面換成冷白（Box 面順序 +x, -x, +y, -y, +z, -z）
  const balEastMats = [wallWhiteMat, wallBalconyMat, wallWhiteMat, wallWhiteMat, wallWhiteMat, wallWhiteMat];
  // 陽台水滴狀波浪：貼在牆面前 2 公釐的平面；頭尾同高，轉角才接得起來。length＝牆長，rotY＝面向（0 朝 +z）
  const WAVE: [number, number][] = [
    [0, 0.34], [0.07, 0.36], [0.15, 0.12], [0.235, 0.3], [0.31, 0.2], [0.4, 0.66], [0.495, 0.14],
    [0.58, 0.34], [0.66, 0.22], [0.735, 0.54], [0.82, 0.12], [0.905, 0.38], [1, 0.34],
  ];
  const addMural = (parent: THREE.Object3D, length: number, x: number, z: number, rotY: number) => {
    const shape = new THREE.Shape();
    shape.moveTo(-length / 2, 0);
    WAVE.forEach(([u, y], i) => {
      const px = (u - 0.5) * length;
      const py = y * 1.05;
      if (!i) return shape.lineTo(px, py);
      const [u0, y0] = WAVE[i - 1];
      const qx = (u0 - 0.5) * length;
      const d = px - qx;
      shape.bezierCurveTo(qx + d * 0.8, y0 * 1.05, qx + d * 0.2, py, px, py); // 圓頭圓底、側邊較直
    });
    shape.lineTo(length / 2, 0);
    shape.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape, 14), muralMat);
    m.position.set(x, 0, z);
    m.rotation.y = rotY;
    m.receiveShadow = true;
    parent.add(m);
  };

  // 南牆：鳥瞰時拿掉才看得到裡面；「參觀視角」走進室內時才補上（SceneViewport 控制 visible）
  // 住宿區是素面奶油色牆（上緣咖啡色蓋板）；陽台是冷白牆＋水滴狀波浪，照現場沒有咖啡色上緣
  const southWall = new THREE.Group();
  const addSouth = (x0: number, x1: number, y0: number, y1: number, mat: THREE.Material | THREE.Material[], z0 = halfD, z1 = halfD + t) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.receiveShadow = true; // 不投影，室內亮度才會和鳥瞰時一樣
    southWall.add(m);
  };
  addSouth(-halfW - t, dividerX, 0, wallHeight, wallCreamMat);
  addSouth(dividerX, halfW + t, 0, wallHeight, [wallWhiteMat, wallWhiteMat, wallBalconyMat, wallWhiteMat, wallWhiteMat, wallBalconyMat]);
  addSouth(-halfW - t, dividerX, wallHeight, wallHeight + 0.04, capMat);
  // 鳥瞰時牆端是半圓，和南牆相接會留下凹槽：參觀時用方塊補滿
  const e = 0.001;
  addSouth(-halfW - t - e, -halfW + e, 2.21, wallHeight, westMats, halfD - t / 2, halfD); // 大門上方
  addSouth(-halfW - t - e, -halfW + e, wallHeight, wallHeight + 0.04 + e, capMat, halfD - t / 2, halfD);
  addSouth(dividerX - t / 2 - e, dividerX + t / 2 + e, 0, wallHeight, [wallWhiteMat, wallCreamSideMat, wallWhiteMat, wallWhiteMat, wallWhiteMat, wallWhiteMat], halfD - t / 2, halfD);
  addSouth(halfW - e, halfW + t + e, 0, 1.05, balEastMats, halfD - t / 2, halfD);
  addMural(southWall, halfW - dividerX - t / 2, (dividerX + t / 2 + halfW) / 2, halfD - 0.002, Math.PI);
  southWall.visible = false;
  root.add(southWall);

  // Divider wall between Boarding Room & Balcony with sliding glass side door (落地門側門)
  // 室內那一面（-X，朝住宿區）改用與西牆（資訊工具那面牆）相同的奶油色；Box 面順序 +x, -x, +y, -y, +z, -z
  const dividerMats = [wallWhiteMat, wallCreamSideMat, wallWhiteMat, wallWhiteMat, wallWhiteMat, wallWhiteMat];
  const divUpper = new THREE.Mesh(new THREE.BoxGeometry(t, wallHeight, 1.05), dividerMats);
  divUpper.position.set(dividerX, wallHeight / 2, -halfD + 0.525);
  divUpper.castShadow = true;
  root.add(divUpper);

  // 前端（剖面側）縮短半個牆厚，接半圓牆端，牆角不再是直角
  const divLower = new THREE.Mesh(new THREE.BoxGeometry(t, wallHeight, 1.15 - t / 2), dividerMats);
  divLower.position.set(dividerX, wallHeight / 2, halfD - 0.575 - t / 4);
  divLower.castShadow = true;
  root.add(divLower);
  addRoundPiece(root, dividerX, halfD - t / 2, 0, wallHeight, t / 2, -Math.PI / 2, Math.PI, wallWhiteMat);

  const divHeader = new THREE.Mesh(new THREE.BoxGeometry(t, 0.42, 2.4), dividerMats);
  divHeader.position.set(dividerX, wallHeight - 0.21, -0.05);
  root.add(divHeader);

  // Dark-brown framed 3-panel sliding glass side door connecting boarding room & balcony
  const sideDoor = new THREE.Group();
  sideDoor.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.12, 2.36), glassDoorMat));
  const sdTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 2.4), darkFrameMat);
  sdTop.position.y = 1.04;
  sideDoor.add(sdTop);
  const sdBot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 2.4), darkFrameMat);
  sdBot.position.y = -1.04;
  sideDoor.add(sdBot);
  // 2 intermediate vertical mullions dividing door into 3 glass panels
  for (const mz of [-0.39, 0.39]) {
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.1, 0.075), darkFrameMat);
    mull.position.z = mz;
    sideDoor.add(mull);
  }
  sideDoor.position.set(dividerX, 1.06, -0.05);
  root.add(sideDoor);

  // Balcony North wall with real full-height cutout above sink (x: 3.28..4.70, y: 1.05..2.55)
  // 只有朝陽台裡面的那一面換成冷白；室外維持原本的白色、沒有波浪（Box 面順序 +x, -x, +y, -y, +z, -z）
  const balNorthMats = [wallWhiteMat, wallWhiteMat, wallWhiteMat, wallWhiteMat, wallBalconyMat, wallWhiteMat];
  addNorthWallSeg(dividerX, 3.28, 0, wallHeight, balNorthMats);
  addNorthWallSeg(3.28, halfW, 0, 1.05, balNorthMats);
  addNorthWallSeg(4.7, halfW, 1.05, wallHeight, balNorthMats);
  addMural(root, halfW - dividerX - t / 2, (dividerX + t / 2 + halfW) / 2, -halfD + 0.002, 0);
  // 東北外牆角：補滿缺角並做圓角
  addRoundPiece(root, halfW, -halfD, 0, wallHeight, t, Math.PI / 2, Math.PI / 2, wallWhiteMat);

  // Balcony North window above sink extending all the way to ceiling (y=1.05..2.55) with clear transparent glass
  const nbWinGroup = new THREE.Group();
  const nbTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.2), whiteFrameMat);
  nbTop.position.y = 0.71;
  nbWinGroup.add(nbTop);
  const nbBot = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.2), whiteFrameMat);
  nbBot.position.y = -0.71;
  nbWinGroup.add(nbBot);
  const nbLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.34, 0.2), whiteFrameMat);
  nbLeft.position.x = -0.67;
  nbWinGroup.add(nbLeft);
  const nbRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.34, 0.2), whiteFrameMat);
  nbRight.position.x = 0.67;
  nbWinGroup.add(nbRight);
  const nbGlass = new THREE.Mesh(new THREE.BoxGeometry(1.26, 1.34, 0.045), glassDoorMat);
  nbWinGroup.add(nbGlass);
  const nbMull = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.34, 0.11), whiteFrameMat);
  nbWinGroup.add(nbMull);
  nbWinGroup.position.set(dividerX + 1.85, 1.8, -halfD - t / 2);
  root.add(nbWinGroup);

  // Balcony East (Right) wall with grey wavy baseboard mural + 3 sliding frosted windows (153cm each)
  const balconyGroup = new THREE.Group();
  const eastBalWall = new THREE.Mesh(new THREE.BoxGeometry(t, 1.05, depth - t / 2), balEastMats);
  eastBalWall.position.set(halfW + t / 2, 0.525, -t / 4);
  eastBalWall.castShadow = true;
  eastBalWall.receiveShadow = true;
  root.add(eastBalWall); // 每面顏色不同，不能放進會合併零件的 balconyGroup
  addMural(root, depth, halfW - 0.002, 0, -Math.PI / 2);
  // 前端（剖面側）半圓牆端
  addRoundPiece(balconyGroup, halfW + t / 2, halfD - t / 2, 0, 1.05, t / 2, -Math.PI / 2, Math.PI, wallWhiteMat);

  // Three full-height sliding frosted windows extending cleanly from lower wall (y=1.05) to ceiling (y=2.55)
  // Non-overlapping frame/glass/mullion layers eliminate exterior flickering
  for (let i = 0; i < 3; i++) {
    const wz = -halfD + 0.765 + i * 1.53;
    const ewGroup = new THREE.Group();
    if (i === 2) {
      // 東南角那扇：同尺寸一體窗框，只有建築東南角上緣（南側上角）做圓角，其餘維持直角
      const ewFrame = new THREE.Mesh(seCornerFrameGeometry(1.52, 1.5, 1.37, 1.34, 0.18, 0.12), whiteFrameMat);
      ewFrame.rotation.y = Math.PI / 2; // 平面 x → 世界 -z，故平面左上角＝南側上角
      ewGroup.add(ewFrame);
    } else {
      const ewTop = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 1.52), whiteFrameMat);
      ewTop.position.y = 0.71;
      ewGroup.add(ewTop);
      const ewBot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 1.52), whiteFrameMat);
      ewBot.position.y = -0.71;
      ewGroup.add(ewBot);
      const ewL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.34, 0.075), whiteFrameMat);
      ewL.position.z = -0.7225;
      ewGroup.add(ewL);
      const ewR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.34, 0.075), whiteFrameMat);
      ewR.position.z = 0.7225;
      ewGroup.add(ewR);
    }
    const ewGlass = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.34, 1.37), glassDoorMat);
    ewGroup.add(ewGlass);
    const ewMull = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.34, 0.055), whiteFrameMat);
    ewGroup.add(ewMull);
    ewGroup.position.set(halfW + t / 2, 1.8, wz);
    balconyGroup.add(ewGroup);
  }

  // Balcony recessed double sink E (131 x 85 x 85 cm) — hollow basins instead of solid tabletop
  const sinkGroup = new THREE.Group();
  const basinInnerMat = new THREE.MeshStandardMaterial({ color: 0x6b757d, roughness: 0.3, metalness: 0.8 });

  // Four stainless legs + lower storage shelf
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.6, 8), steelMat);
      leg.position.set(sx * 0.56, 0.3, sz * 0.32);
      leg.castShadow = true;
      sinkGroup.add(leg);
    }
  }
  const sinkShelf = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.03, 0.68), steelMat);
  sinkShelf.position.y = 0.22;
  sinkGroup.add(sinkShelf);

  // Recessed basin bottom plate
  const basinFloor = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.04, 0.7), basinInnerMat);
  basinFloor.position.y = 0.59;
  sinkGroup.add(basinFloor);

  // Hollow perimeter rim walls + center divider creating two recessed wash basins
  const rimFront = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.28, 0.06), steelMat);
  rimFront.position.set(0, 0.72, 0.35);
  rimFront.castShadow = true;
  sinkGroup.add(rimFront);

  const rimBack = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.38, 0.08), steelMat);
  rimBack.position.set(0, 0.77, -0.34);
  rimBack.castShadow = true;
  sinkGroup.add(rimBack);

  const rimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.76), steelMat);
  rimLeft.position.set(-0.59, 0.72, 0);
  sinkGroup.add(rimLeft);

  const rimRight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.76), steelMat);
  rimRight.position.set(0.59, 0.72, 0);
  sinkGroup.add(rimRight);

  // Large single recessed sink basin (大單槽) — no center divider

  // Tall sink faucet + spout
  const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.32, 8), steelMat);
  faucet.position.set(0, 1.06, -0.3);
  sinkGroup.add(faucet);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 8), steelMat);
  spout.rotation.x = Math.PI / 2;
  spout.position.set(0, 1.2, -0.2);
  sinkGroup.add(spout);

  sinkGroup.position.set(dividerX + 1.35, floorTopY, -halfD + 0.45);
  balconyGroup.add(sinkGroup);

  // 鹿角蕨：長方形木板上緊貼著一大一小兩株，掛在水槽上方的北側窗前
  const staghorn = createStaghornBoard();
  staghorn.position.set(dividerX + 1.5, 1.6, -halfD + 0.08);
  balconyGroup.add(staghorn);

  // 陽台吊掛綠植（參考 IMG_0416）
  // 1. 右側（東窗邊）：小藤蔓（不含吊盆），細藤貼著窗戶往下垂
  const balVine = createTrailingVine(6, false);
  balVine.rotation.y = Math.PI; // 藤朝窗戶那一側垂
  balVine.position.set(halfW - 0.085, 2.24, -0.01);
  balconyGroup.add(balVine);
  // 2. 中間：拱形下垂的蕨類（不含花盆）
  const balFernMid = createHangingFern(26, 0.42);
  balFernMid.position.set(halfW - 0.69, 2.4, -0.08);
  balconyGroup.add(balFernMid);
  // 3. 下方（南側）：蕨類（不含花盆）
  const balFernSouth = createHangingFern(24, 0.4);
  balFernSouth.position.set(halfW - 0.69, 2.4, 1.35);
  balconyGroup.add(balFernSouth);

  // Two balcony tall storage racks D (76 x 46 x 181 cm) rotated longitudinally (along Z) flanking the sink
  for (const dx of [dividerX + 0.36, halfW - 0.36]) {
    const dRack = new THREE.Group();
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.78, 0.036), steelMat);
        post.position.set(sx * 0.34, 0.89, sz * 0.2);
        dRack.add(post);
      }
    }
    for (const sy of [0.22, 0.72, 1.22, 1.72]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.03, 0.44), woodShelfMat);
      sh.position.y = sy;
      dRack.add(sh);
    }
    // Yellow storage baskets ONLY on the right-hand rack beside the sink (left rack stays empty)
    if (dx === halfW - 0.36) {
      for (const by of [0.83, 1.33]) {
        const basket = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.2, 0.36), yellowBasketMat);
        basket.position.y = by;
        dRack.add(basket);
      }
    }
    dRack.rotation.y = Math.PI / 2;
    dRack.position.set(dx, floorTopY, -halfD + 0.44);
    balconyGroup.add(dRack);
  }

  // Clear PVC strip curtain placed HORIZONTALLY along X axis, 30 cm away from bottom wall
  const curtainMat = new THREE.MeshStandardMaterial({
    color: 0xeaf4f7,
    roughness: 0.14,
    metalness: 0.1,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const curtainZ = halfD - 0.3; // exactly 30 cm from bottom wall
  // 同樣 1.45 m 寬，加上直向褶皺（沿 X 的波浪，每道約 24 cm、波峰到波谷約 7 cm）
  const curtainGeo = new THREE.PlaneGeometry(1.45, 2.2, 96, 1);
  const cPos = curtainGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    cPos.setZ(i, 0.035 * Math.sin((x / 0.24) * Math.PI * 2) + 0.01 * Math.sin((x / 0.55) * Math.PI * 2 + 1.3));
  }
  curtainGeo.computeVertexNormals();
  const curtainWall = new THREE.Mesh(curtainGeo, curtainMat);
  curtainWall.position.set(halfW - 0.725, floorTopY + 1.1, curtainZ);
  balconyGroup.add(curtainWall);

  const curtainTrack = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.06), steelMat);
  curtainTrack.position.set(halfW - 0.725, floorTopY + 2.22, curtainZ);
  balconyGroup.add(curtainTrack);

  // Stainless steel ladder (48cm wide, 25cm from dividing wall) leaning toward bottom wall (+Z)
  const ladder = new THREE.Group();
  for (const lx of [-0.24, 0.24]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.0272, 0.0272, 2.65, 10), steelMat); // 鋼管粗細：加粗後再 ×0.8
    rail.position.set(lx, 1.3, 0);
    ladder.add(rail);
  }
  for (let r = 0; r < 7; r++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.0176, 0.0176, 0.48, 10), steelMat); // 鋼管粗細：加粗後再 ×0.8
    rung.rotation.z = Math.PI / 2;
    rung.position.y = 0.28 + r * 0.35;
    ladder.add(rung);
  }
  ladder.rotation.x = 0.22;
  ladder.position.set(dividerX + 0.49, floorTopY, halfD - 0.56);
  balconyGroup.add(ladder);

  const mergedBalcony = mergeStaticGroupByMaterial(balconyGroup, 'obj-03-balcony');
  root.add(mergedBalcony);
  interactables.push(mergedBalcony);

  // --- OBJECT 02: CAGES (7 Large C + Center 2x2 A + South Wall 4x A + North-West 1x A) ---
  const cageCluster = new THREE.Group();
  const parrotMatCache = new Map<ParrotSpecies, ParrotMaterialSet>();
  const sharedBeakMat = new THREE.MeshStandardMaterial({ color: 0x262628, roughness: 0.45 });
  const sharedWheelMat = new THREE.MeshStandardMaterial({ color: 0x35373a, roughness: 0.7 });

  // 7 Large stainless cages (C: 65x65x120cm, lowered 10cm) along north brick wall facing North wide aisle (+Z):
  // Ordered left-to-right per user spec: rightmost is Macaw, then leftward Macaw, Cockatoo, Grey, Grey, Grey, Eclectus
  for (let i = 0; i < LARGE_CAGE_SPECIES.length; i++) {
    const cx = -2.85 + i * 0.78;
    const cage = createSteelCage(
      0.65,
      0.65,
      1.2,
      steelMat,
      wireMat,
      trayMat,
      darkWoodMat,
      LARGE_CAGE_SPECIES[i],
      0,
      parrotMatCache,
      sharedBeakMat,
    );
    cage.position.set(cx, floorTopY, -halfD + 0.42);
    cageCluster.add(cage);
  }

  // Shuffled 11-color distribution across all 31 smaller cages, all facing the 2 wide aisles
  const smallColorPlan = buildShuffledSmallParrotColors(31);
  let smallIdx = 0;

  // Center island: 2x2 mobile white slotted racks (A)
  // North row (iz = -0.18) faces -Z (North wide aisle); South row (iz = +0.36) faces +Z (South wide aisle)
  const islandCoords: [number, number][] = [
    [-1.92, -0.18],
    [-0.36, -0.18],
    [-1.92, 0.36],
    [-0.36, 0.36],
  ];
  for (const [ix, iz] of islandCoords) {
    const rackSpecies = smallColorPlan.slice(smallIdx, smallIdx + 4);
    smallIdx += 4;
    const yaw = getSmallCageFacingYaw(iz < 0 ? 'island-north' : 'island-south');
    const rack = createSlottedRackA(
      whiteFrameMat,
      woodShelfMat,
      steelMat,
      wireMat,
      trayMat,
      darkWoodMat,
      true,
      false,
      false,
      rackSpecies,
      yaw,
      parrotMatCache,
      sharedBeakMat,
      sharedWheelMat,
    );
    rack.position.set(ix, floorTopY, iz);
    cageCluster.add(rack);
  }

  // Bottom wall row: 4 racks (A) facing -Z into the South wide aisle
  const southRackXs = [-3.35, -1.82, -0.29, 1.24];
  const southYaw = getSmallCageFacingYaw('south-wall');
  southRackXs.forEach((rx, i) => {
    const hasInc = i === 0;
    const needed = hasInc ? 3 : 4;
    const rackSpecies = smallColorPlan.slice(smallIdx, smallIdx + needed);
    smallIdx += needed;
    const rack = createSlottedRackA(
      whiteFrameMat,
      woodShelfMat,
      steelMat,
      wireMat,
      trayMat,
      darkWoodMat,
      false,
      hasInc, // Incubator box closest to right-hand side of entrance door matching IMG_0396!
      false,
      rackSpecies,
      southYaw,
      parrotMatCache,
      sharedBeakMat,
      sharedWheelMat,
    );
    rack.position.set(rx, floorTopY, halfD - 0.32);
    cageCluster.add(rack);
  });

  // Top-left wall rack A beside computer desk — empty storage rack (no cages per user note)
  const westRackA = createSlottedRackA(
    whiteFrameMat,
    woodShelfMat,
    steelMat,
    wireMat,
    trayMat,
    darkWoodMat,
    false,
    false,
    true,
  );
  westRackA.rotation.y = Math.PI / 2;
  // 與電腦層架同一條中心線（x = -halfW + 0.36），層板不再錯位
  westRackA.position.set(-halfW + 0.36, floorTopY, -1.42);
  // 不屬於「住宿服務」：直接放在場景，不加入鳥籠群組（選取住宿服務時不會亮起）
  root.add(westRackA);

  // Two wooden branch play-stands F (60x60x120cm) with ~10cm gap between bases (0.72 center-to-center - 0.62 base = 0.10m)
  const branch1 = createBranchStand(darkWoodMat);
  branch1.position.set(1.56, floorTopY, 0.13);
  cageCluster.add(branch1);

  const branch2 = createBranchStand(darkWoodMat);
  branch2.position.set(1.56, floorTopY, 0.85);
  cageCluster.add(branch2);

  const mergedCages = mergeStaticGroupByMaterial(cageCluster, 'obj-02-cage');
  root.add(mergedCages);
  interactables.push(mergedCages);

  // --- OBJECT 06: 黑色手推車 (G: 70x48x85cm on left end of center A island) ---
  const cartGroup = new THREE.Group();
  const blackMetalMat = new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.46, metalness: 0.6 });
  addContactShadow(cartGroup, shadowTex, 0.72, 0.9, 0.015);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.78, 8), blackMetalMat);
      leg.position.set(sx * 0.21, 0.42, sz * 0.32);
      cartGroup.add(leg);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 10), blackMetalMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx * 0.21, 0.036, sz * 0.32);
      cartGroup.add(wheel);
    }
  }
  for (const ty of [0.16, 0.46, 0.76]) {
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.68), blackMetalMat);
    tray.position.y = ty;
    tray.castShadow = true;
    cartGroup.add(tray);
  }
  // Water dispenser jug on top (matching IMG_0390!)
  const jug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.26, 12),
    new THREE.MeshStandardMaterial({ color: 0xcde4eb, roughness: 0.15, transparent: true, opacity: 0.72 }),
  );
  jug.position.set(0.05, 0.92, -0.1);
  cartGroup.add(jug);

  // Small product box + yellow baskets inside cart tiers
  const cartBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.14, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.7 }),
  );
  cartBox.position.set(-0.04, 0.86, 0.18);
  cartGroup.add(cartBox);

  const basketMid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.46), yellowBasketMat);
  basketMid.position.y = 0.56;
  cartGroup.add(basketMid);

  const basketLow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.46), yellowBasketMat);
  basketLow.position.y = 0.26;
  cartGroup.add(basketLow);

  cartGroup.position.set(-2.96, floorTopY, 0.09);
  tagInteractive(cartGroup, 'obj-06-cart');
  root.add(cartGroup);
  interactables.push(cartGroup);

  // --- OBJECT 07: 含電腦的整個層架 (B: 152x51x119cm with green artificial turf top & lower shelf) ---
  const pcRackGroup = new THREE.Group();

  // White steel rack frame
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // 與旁邊收納層架（A 型）同尺寸：152 x 51 x 119 cm，立柱 4.5 cm
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.19, 0.045), whiteFrameMat);
      post.position.set(sx * 0.23, 0.595, sz * 0.735);
      post.castShadow = true;
      pcRackGroup.add(post);
    }
  }
  const pcLowShelf = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.042, 1.52), turfMat);
  pcLowShelf.position.y = 0.2;
  pcLowShelf.receiveShadow = true;
  pcRackGroup.add(pcLowShelf);

  const pcDeskTop = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.055, 1.52), turfMat);
  pcDeskTop.position.y = 0.88;
  pcDeskTop.receiveShadow = true;
  pcRackGroup.add(pcDeskTop);

  // When facing the computer (looking -X toward the west wall), LEFT is +Z and RIGHT is -Z

  const monitor = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.36, 0.58),
    new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.3 }),
  );
  monitor.position.set(-0.06, 1.27, 0.34); // 底部離收納盒約 10 公分
  monitor.castShadow = true;
  pcRackGroup.add(monitor);

  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.3),
    new THREE.MeshStandardMaterial({
      color: 0xdff0ed,
      emissive: 0x6ea8a1,
      emissiveIntensity: 0.4,
      roughness: 0.2,
    }),
  );
  screen.rotation.y = Math.PI / 2;
  screen.position.set(-0.038, 1.27, 0.34);
  pcRackGroup.add(screen);
  const screenIdleMat = screen.material as THREE.Material;

  // 操作電腦時的畫面：「Parrot Inn 客棧優點」圖片（置中、白底）
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1040;
  screenCanvas.height = 600;
  const screenTex = trackTex(new THREE.CanvasTexture(screenCanvas));
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenActiveMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
  {
    const ctx = screenCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, screenCanvas.width, screenCanvas.height);
    }
    const img = new Image();
    img.onload = () => {
      if (!ctx) return;
      const s = Math.min(screenCanvas.width / img.width, screenCanvas.height / img.height);
      const w = img.width * s;
      const h = img.height * s;
      ctx.drawImage(img, (screenCanvas.width - w) / 2, (screenCanvas.height - h) / 2, w, h);
      screenTex.needsUpdate = true;
    };
    img.src = import.meta.env.BASE_URL + 'assets/photos/text_advantages.png';
  }

  // 螢幕正下方的黑色收納盒，同時當作螢幕底座（螢幕直接放在盒子上）
  const storageBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.0825, 0.54),
    new THREE.MeshStandardMaterial({ color: 0x1c1e21, roughness: 0.45 }),
  );
  storageBox.position.set(-0.01, 0.94875, 0.34);
  storageBox.castShadow = true;
  pcRackGroup.add(storageBox);
  // 螢幕支架：盒子上的底板＋約 10 公分高的支柱
  const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.2), blackMetalMat);
  standBase.position.set(-0.05, 0.996, 0.34);
  pcRackGroup.add(standBase);
  const standNeck = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.06), blackMetalMat);
  standNeck.position.set(-0.075, 1.05, 0.34);
  standNeck.castShadow = true;
  pcRackGroup.add(standNeck);

  // 收納盒正面的開口（鍵盤滑鼠從這裡拿出）
  const boxSlot = new THREE.Mesh(
    new THREE.BoxGeometry(0.004, 0.03, 0.44),
    new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.8 }),
  );
  boxSlot.position.set(0.0915, 0.948, 0.34);
  pcRackGroup.add(boxSlot);

  // 鍵盤、滑鼠：平常收在盒子裡，操作時拿出來放到桌面前緣
  const keyboard = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.018, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.5 }),
  );
  const mouse = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.45 }),
  );
  mouse.scale.set(1.2, 0.55, 0.85);
  keyboard.visible = false;
  mouse.visible = false;
  pcRackGroup.add(keyboard, mouse);
  const kbStored = new THREE.Vector3(0.0, 0.948, 0.34);
  const kbOut = new THREE.Vector3(0.2, 0.917, 0.34);
  const mouseStored = new THREE.Vector3(0.0, 0.948, 0.2);
  const mouseOut = new THREE.Vector3(0.2, 0.92, 0.1);
  const computerState = { target: 0, progress: 0 };
  const updateComputer = (dt: number) => {
    const step = dt / 0.8; // 拿出／收回約 0.8 秒
    if (computerState.progress < computerState.target) {
      computerState.progress = Math.min(computerState.target, computerState.progress + step);
    } else if (computerState.progress > computerState.target) {
      computerState.progress = Math.max(computerState.target, computerState.progress - step);
    }
    const p = computerState.progress;
    const lift = 0; // 從盒子正面開口直接滑出／滑入
    keyboard.visible = mouse.visible = p > 0.3; // 還在盒子裡時藏起來
    keyboard.position.lerpVectors(kbStored, kbOut, p);
    keyboard.position.y += lift;
    mouse.position.lerpVectors(mouseStored, mouseOut, p);
    mouse.position.y += lift;
    (screen as THREE.Mesh).material = computerState.target === 1 && p > 0.6 ? screenActiveMat : screenIdleMat;
  };

  // 袖珍椰子盆栽（面向電腦時的右側 -Z）
  const parlorPalm = createParlorPalm();
  // 靠牆擺放：花盆外緣離西牆 10 cm（盆半徑 8 cm → 盆中心離牆 18 cm）
  parlorPalm.position.set(0.18 - 0.36, 0.9, -0.52);
  pcRackGroup.add(parlorPalm);

  pcRackGroup.position.set(-halfW + 0.36, floorTopY, 0.1);
  tagInteractive(pcRackGroup, 'obj-07-computer');
  root.add(pcRackGroup);
  interactables.push(pcRackGroup);

  // --- CEILING FOLIAGE & FLOWERS (airy hanging vines & wisteria clusters, no solid slab blocking overview) ---
  const ceilingFoliage = new THREE.Group();

  // 只保留植物本體（不放吊桿）：縱向兩兩一組，前後兩盆在 z = ±0.32
  const FOLIAGE_ORIGIN_X = -1.14;
  const PLANT_Z = 0.32;

  // 每排 3 叢（左、中、右）：前排 3-2-3 株、後排 2-3-2 株（共 15 株）
  // 花只有 6 串：每一叢（3 叢 × 前後 2 排）的中間位置放一串，粉、紫、白輪流；其餘為綠色藤蔓
  const clusterCenters = [-0.95, 0, 0.95];
  const rowCounts = [
    [3, 2, 3],
    [2, 3, 2],
  ];
  const spotsFor = (c: number, n: number) => (n === 3 ? [c - 0.15, c, c + 0.15] : [c - 0.1, c + 0.1]);
  const flowerColors = [0xf2a9c4, 0xb79ad6, 0xf4efe6];
  let plantIdx = 0;
  let greenIdx = 0;
  let flowerIdx = 0;
  rowCounts.forEach((counts, row) => {
    const fz = row === 0 ? -PLANT_Z : PLANT_Z;
    clusterCenters.forEach((c, ci) => {
      const spots = spotsFor(c, counts[ci]);
      // 3 株的叢：花在正中間；2 株的叢：花在左右交錯的一側
      const flowerSpot = spots.length === 3 ? 1 : (ci + row) % 2;
      spots.forEach((fx, si) => {
        let plant: THREE.Group;
        if (si === flowerSpot) {
          plant = createFlowerVine(flowerColors[flowerIdx % 3]);
          plant.rotation.y = plantIdx * 0.7;
          flowerIdx++;
        } else if (greenIdx++ % 2 === 0) {
          plant = createTrailingVine(5, false, 0.6);
          plant.rotation.y = (plantIdx * 1.3) % Math.PI;
        } else {
          plant = createPothosVine(5, 0.75);
          plant.rotation.y = plantIdx * 0.9;
        }
        plant.position.set(fx, -0.02, fz);
        ceilingFoliage.add(plant);
        plantIdx++;
      });
    });
  });
  // Aligned directly above the central 2x2 mobile rack island (-1.92..-0.36, -0.18..+0.36)
  ceilingFoliage.position.set(FOLIAGE_ORIGIN_X, 2.46, 0.09);
  // 植物由大量小網格組成，合併成少數幾個網格以維持流暢
  root.add(mergeStaticGroupByMaterial(ceilingFoliage));

  // --- OBJECT 08: 空調設備 (Longitudinal ducted AC shifted +30cm right and +20cm up) ---
  const acGroup = new THREE.Group();
  const acBodyMat = new THREE.MeshStandardMaterial({ color: 0xebe8e0, roughness: 0.55 });
  const acVentMat = new THREE.MeshStandardMaterial({ color: 0x454a4f, roughness: 0.65 });

  // Compact soffit rotated longitudinally (along Z)
  // 圓角機身
  const soffit = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.14, 0.56, 4, 0.04), acBodyMat);
  soffit.position.set(0, 0, 0);
  soffit.castShadow = true;
  acGroup.add(soffit);

  // Proportional directional vent louvers
  const vent1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.14), acVentMat);
  vent1.position.set(-0.24, -0.07, 0.08);
  acGroup.add(vent1);
  const vent2 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.14), acVentMat);
  vent2.position.set(0.24, -0.07, -0.08);
  acGroup.add(vent2);

  // Decorative wood slat on compact soffit
  const woodPanelMat = new THREE.MeshStandardMaterial({ color: 0xb18d62, roughness: 0.72 });
  const slat = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.04, 0.38, 3, 0.015), woodPanelMat); // 圓角
  slat.position.set(0, 0.08, 0);
  acGroup.add(slat);

  // Longitudinal along Z (rotation.y = PI/2), shifted +30cm right, +20cm up, and 50cm toward north windows (z: 1.52 -> 1.02)
  acGroup.rotation.y = Math.PI / 2;
  acGroup.position.set(-3.62, 2.68, 1.02);
  tagInteractive(acGroup, 'obj-08-ac');
  root.add(acGroup);
  interactables.push(acGroup);

  // --- OBJECT 01: 店面招牌 (Rounded corners, thin <5cm dark grey rim, suspended outside balcony) ---
  const signGroup = new THREE.Group();
  const makeRoundedRectShape = (w: number, h: number, r: number) => {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };

  // Thin dark-grey rounded outer housing (border thickness ~0.035m < 5cm)
  const signFrameGeo = new THREE.ExtrudeGeometry(makeRoundedRectShape(1.42, 0.88, 0.12), {
    depth: 0.09,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.012,
    bevelThickness: 0.012,
  });
  signFrameGeo.translate(0, 0, -0.045);
  signFrameGeo.rotateY(Math.PI / 2);
  const signFrame = new THREE.Mesh(
    signFrameGeo,
    new THREE.MeshStandardMaterial({ color: 0x45494e, roughness: 0.48, metalness: 0.25 }),
  );
  signFrame.castShadow = true;
  signGroup.add(signFrame);

  // Rounded inner display face (leaving ~3.5cm dark grey border)
  const faceGeo = new THREE.ShapeGeometry(makeRoundedRectShape(1.35, 0.81, 0.095), 16);
  // Normalize UVs across [0..1] for full crisp logo framing
  const posAttr = faceGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    uvArr[i * 2] = (posAttr.getX(i) + 0.675) / 1.35;
    uvArr[i * 2 + 1] = (posAttr.getY(i) + 0.405) / 0.81;
  }
  faceGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));

  const signFaceMat = new THREE.MeshStandardMaterial({
    map: signFallbackTex,
    color: 0xffffff,
    roughness: 0.45,
  });
  const faceR = new THREE.Mesh(faceGeo, signFaceMat);
  faceR.rotation.y = Math.PI / 2;
  faceR.position.x = 0.06;
  signGroup.add(faceR);

  const faceL = new THREE.Mesh(faceGeo, signFaceMat);
  faceL.rotation.y = -Math.PI / 2;
  faceL.position.x = -0.06;
  signGroup.add(faceL);

  // Load real official logo PNG asynchronously onto the suspended signboard
  const texLoader = new THREE.TextureLoader();
  texLoader.load(
    import.meta.env.BASE_URL + 'assets/parrot-inn/logo_parrot_inn.png',
    (logoTex) => {
      logoTex.colorSpace = THREE.SRGBColorSpace;
      logoTex.anisotropy = Math.min(8, maxAniso);
      signFaceMat.map = logoTex;
      signFaceMat.needsUpdate = true;
      textures.push(logoTex);
      onLogoLoaded?.();
    },
    undefined,
    () => {
      // Keep clean procedural fallback sign if asset fails
    },
  );

  // Mounted flat on exterior LEFT side of main entrance wall (facing -X), shifted ~15cm right from corner;
  // top edge aligned flush with top of entrance door frame (y = 2.21; center y = 1.758)
  signGroup.position.set(-halfW - t - 0.058, 1.758, -1.30);
  tagInteractive(signGroup, 'obj-01-sign');
  root.add(signGroup);
  interactables.push(signGroup);

  // --- EXTERIOR ROAD + OBJECT 05: 汽車 (Unified 10 cm road slab flush with floor slabs) ---
  const roadX = 6.23;
  const roadEdgeMat = new THREE.MeshStandardMaterial({ color: 0x484b4f, roughness: 0.9 });
  const roadTopMat = new THREE.MeshStandardMaterial({ map: roadTex, color: 0xffffff, roughness: 0.9 });
  const roadMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.75, floorThickness, depth),
    [roadEdgeMat, roadEdgeMat, roadTopMat, roadEdgeMat, roadEdgeMat, roadEdgeMat],
  );
  roadMesh.position.set(roadX, floorCenterY, 0);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  const { carGroup, wheels } = createShuttleCar(shadowTex);
  carGroup.position.set(roadX, floorTopY + 0.008, 0.0);
  tagInteractive(carGroup, 'obj-05-car');
  root.add(carGroup);
  interactables.push(carGroup);

  // --- OBJECT 04: 移動中的人物 (O-corridor + balcony via north side door + exterior dog porch via main entrance) ---
  const porchWalkX = -halfW - t - porchW / 2;
  const maleRig = createChibiStaff('male', shadowTex, [
    new THREE.Vector3(-3.35, floorTopY, 1.22),          // South corridor west
    new THREE.Vector3(-1.1, floorTopY, 1.22),           // South corridor center
    new THREE.Vector3(0.95, floorTopY, 1.22),           // South corridor east
    new THREE.Vector3(0.95, floorTopY, -0.82),          // East wide aisle heading north
    new THREE.Vector3(2.14, floorTopY, -0.85),          // Through north side-door leaf (closest to sink)
    new THREE.Vector3(3.15, floorTopY, -0.82),          // Balcony near sink
    new THREE.Vector3(3.85, floorTopY, -0.15),          // Balcony middle-right open zone
    new THREE.Vector3(3.55, floorTopY, 1.05),           // Balcony south-right open zone
    new THREE.Vector3(2.95, floorTopY, -0.25),          // Balcony inner loop back
    new THREE.Vector3(2.14, floorTopY, -0.85),          // Exit north side-door leaf
    new THREE.Vector3(0.92, floorTopY, -1.08),          // North corridor east
    new THREE.Vector3(-1.45, floorTopY, -1.08),         // North corridor center
    new THREE.Vector3(-3.55, floorTopY, -1.02),         // North corridor west
    new THREE.Vector3(-3.72, floorTopY, 1.48),          // West aisle toward main entrance
    new THREE.Vector3(porchWalkX, floorTopY, 1.48),     // Step outside main entrance onto dog porch
    new THREE.Vector3(porchWalkX - 0.12, floorTopY, -0.85), // Stroll north along exterior porch
    new THREE.Vector3(porchWalkX + 0.15, floorTopY, 1.48),  // Return to main entrance doorway
    new THREE.Vector3(-3.72, floorTopY, 1.48),          // Enter back inside boarding room
  ]);
  const femaleRig = createChibiStaff('female', shadowTex, [
    new THREE.Vector3(-1.85, floorTopY, -1.02),         // North corridor mid-west
    new THREE.Vector3(-3.55, floorTopY, -0.85),         // West aisle top
    new THREE.Vector3(-3.55, floorTopY, 1.48),          // West aisle near main entrance
    new THREE.Vector3(porchWalkX, floorTopY, 1.48),     // Step outside main entrance onto dog porch
    new THREE.Vector3(porchWalkX + 0.22, floorTopY, -1.15), // Check exterior porch north
    new THREE.Vector3(porchWalkX - 0.2, floorTopY, 0.65),   // Exterior porch south-west
    new THREE.Vector3(porchWalkX, floorTopY, 1.48),     // Back to main entrance
    new THREE.Vector3(-3.55, floorTopY, 1.48),          // Enter back inside
    new THREE.Vector3(-0.35, floorTopY, 1.12),          // South corridor mid-east
    new THREE.Vector3(0.85, floorTopY, 0.45),           // East wide aisle beside island
    new THREE.Vector3(0.85, floorTopY, -0.92),          // East wide aisle near north door
    new THREE.Vector3(2.14, floorTopY, -0.85),          // Enter balcony via north side-door leaf
    new THREE.Vector3(3.65, floorTopY, -0.55),          // Balcony sink-right open zone
    new THREE.Vector3(3.88, floorTopY, 0.85),           // Balcony play area east
    new THREE.Vector3(3.15, floorTopY, 0.72),           // Balcony inner side
    new THREE.Vector3(2.14, floorTopY, -0.85),          // Exit via north side-door leaf
    new THREE.Vector3(0.72, floorTopY, -1.05),          // North corridor east
  ]);
  // 第三位：鮑伯頭女生。活動範圍比原本的女生小（不進陽台、不到東側），比狗狗大：
  // 門口露台＋住宿區西側走道與南北走道西段
  const bobRig = createChibiStaff('bob', shadowTex, [
    new THREE.Vector3(-3.5, floorTopY, 0.35),           // West aisle middle
    new THREE.Vector3(-3.5, floorTopY, 1.48),           // West aisle near main entrance
    new THREE.Vector3(porchWalkX, floorTopY, 1.48),     // Step outside onto dog porch
    new THREE.Vector3(porchWalkX + 0.18, floorTopY, 0.2),   // Porch middle
    new THREE.Vector3(porchWalkX, floorTopY, 1.48),     // Back to entrance
    new THREE.Vector3(-3.5, floorTopY, 1.48),           // Enter inside
    new THREE.Vector3(-2.2, floorTopY, 1.2),            // South corridor west
    new THREE.Vector3(-3.5, floorTopY, 1.2),            // Back to west aisle
    new THREE.Vector3(-3.85, floorTopY, 0.44),          // 站在電腦前操作 10 秒
    new THREE.Vector3(-3.5, floorTopY, -0.9),           // West aisle north
    new THREE.Vector3(-2.3, floorTopY, -1.02),          // North corridor west
    new THREE.Vector3(-3.5, floorTopY, -0.9),           // Back
  ]);
  bobRig.workWaypoint = 8;
  bobRig.workDuration = 10;
  bobRig.workInterval = 40; // 很喜歡用電腦：每 40 秒用 10 秒
  bobRig.workCooldown = 8; // 開場不久就會去用一次
  bobRig.workFacing = new THREE.Vector3(-4.6, floorTopY, 0.44); // 面向西牆的螢幕
  const staffCluster = new THREE.Group();
  staffCluster.add(maleRig.group, femaleRig.group, bobRig.group);
  tagInteractive(staffCluster, 'obj-04-staff');
  root.add(staffCluster);
  interactables.push(staffCluster);

  // --- HOTSPOT ANCHORS (DOM overlay buttons project from these 3D points) ---
  for (const cfg of INTERACTIVE_OBJECTS) {
    const anchor = new THREE.Object3D();
    if (cfg.id === 'obj-05-car') {
      anchor.position.set(0, 1.48, 0);
      carGroup.add(anchor);
    } else if (cfg.id === 'obj-04-staff') {
      anchor.position.set(0, 1.55, 0);
      maleRig.group.add(anchor);
    } else if (cfg.id === 'obj-07-computer') {
      // 資訊工具：錨點放在電腦螢幕正上方約 10 公分（螢幕外框高 36 公分 → 中心往上 18＋10 公分）
      root.updateMatrixWorld(true);
      monitor.localToWorld(anchor.position.set(0, 0.18 + 0.1, 0));
      root.worldToLocal(anchor.position);
      root.add(anchor);
    } else {
      anchor.position.set(cfg.scenePosition[0], cfg.scenePosition[1], cfg.scenePosition[2]);
      root.add(anchor);
    }
    hotspotAnchors.set(cfg.id, anchor);
  }

  // --- EXTERIOR FRONT PORCH (1.5x width, exact same 10 cm height & thickness as boarding room floor, zero tier/step) ---
  // 門口地板（狗狗活動區）：外側兩個角做圓角，靠建築側保持直角與牆面密接
  const porchCornerR = 0.32;
  const porchX0 = -halfW - porchSpanW;
  const porchX1 = -halfW;
  const porchShape = new THREE.Shape();
  // 形狀座標的 y 對應世界 -z：這一端是北側（後方）。延伸 14 cm，與後方（北）外牆外側對齊
  const porchFrontZ = halfD + 0.14;
  porchShape.moveTo(porchX1, -halfD);
  porchShape.lineTo(porchX1, porchFrontZ);
  porchShape.lineTo(porchX0 + porchCornerR, porchFrontZ);
  porchShape.quadraticCurveTo(porchX0, porchFrontZ, porchX0, porchFrontZ - porchCornerR);
  porchShape.lineTo(porchX0, -halfD + porchCornerR);
  porchShape.quadraticCurveTo(porchX0, -halfD, porchX0 + porchCornerR, -halfD);
  porchShape.closePath();
  const porchGeo = new THREE.ExtrudeGeometry(porchShape, { depth: floorThickness, bevelEnabled: false, curveSegments: 12 });
  porchGeo.rotateX(-Math.PI / 2); // 平面 (x, y) → 世界 (x, -z)，擠出方向 → +y
  const porchSlab = new THREE.Mesh(
    porchGeo,
    new THREE.MeshStandardMaterial({ color: 0xc9c3b8, roughness: 0.88, metalness: 0.04 }),
  );
  porchSlab.receiveShadow = true;
  root.add(porchSlab);

  // Smooth, rounded Q-style 3D dogs (capsule body/legs/ears & spherical head/snout/cheeks, strictly on exterior porch)
  const createPetDog = (
    variant: 'black' | 'shiba',
    waypoints: THREE.Vector3[],
  ): DogRig => {
    const group = new THREE.Group();
    const isBlack = variant === 'black';
    const coatMat = new THREE.MeshStandardMaterial({
      color: isBlack ? 0x222326 : 0xc99559,
      roughness: 0.9,
    });
    const snoutMat = new THREE.MeshStandardMaterial({
      color: isBlack ? 0x5c5b59 : 0xf2e8d7,
      roughness: 0.9,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: isBlack ? 0x7c2d2d : 0x4e5942,
      roughness: 0.65,
    });
    const tagMat = new THREE.MeshStandardMaterial({
      color: 0xd0d4d8,
      metalness: 0.75,
      roughness: 0.3,
    });
    const noseMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.4 });

    addContactShadow(group, shadowTex, 0.42, 0.62, 0.005);

    // Smooth capsule torso (no boxy edges)
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.112, 0.19, 8, 14), coatMat);
    body.rotation.x = Math.PI / 2;
    body.scale.set(1.06, 1.0, 0.96);
    body.position.set(0, 0.23, 0);
    body.castShadow = true;
    group.add(body);

    // Fluffy rounded chest ruff (black dog fuller ruff; Shiba cream chest)
    const chest = new THREE.Mesh(
      new THREE.SphereGeometry(isBlack ? 0.138 : 0.12, 14, 12),
      isBlack ? coatMat : snoutMat,
    );
    chest.position.set(0, 0.232, 0.125);
    chest.scale.set(0.95, 0.92, 0.88);
    chest.castShadow = true;
    group.add(chest);

    // Explicit rounded neck bridging chest to head so collar sits snugly around the neck
    const neckTilt = 0.42;
    const neckRadius = isBlack ? 0.084 : 0.074;
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(neckRadius * 0.94, neckRadius * 1.05, 0.135, 14),
      coatMat,
    );
    neck.position.set(0, 0.325, 0.175);
    neck.rotation.x = neckTilt;
    neck.castShadow = true;
    group.add(neck);

    // Collar + attached medal tag aligned perpendicular to the neck axis
    const collarR = neckRadius + 0.008;
    const collarGroup = new THREE.Group();
    collarGroup.position.set(0, 0.328, 0.178);
    collarGroup.rotation.x = neckTilt;

    const collar = new THREE.Mesh(new THREE.TorusGeometry(collarR, 0.02, 10, 18), collarMat);
    collar.rotation.x = Math.PI / 2;
    collarGroup.add(collar);

    const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 12), tagMat);
    tag.rotation.x = Math.PI / 2;
    tag.position.set(0, -0.022, collarR + 0.02);
    collarGroup.add(tag);
    group.add(collarGroup);

    // Smooth rounded head + puffy cheeks seated cleanly on top of neck
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.108, 16, 14), coatMat);
    head.scale.set(1.02, 0.95, 1.02);
    head.position.set(0, 0.41, 0.22);
    head.castShadow = true;
    group.add(head);

    // Rounded muzzle / snout (cream cheeks for Shiba; soft charcoal for black dog)
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), snoutMat);
    snout.scale.set(0.96, 0.78, 1.15);
    snout.position.set(0, 0.375, 0.32);
    group.add(snout);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), noseMat);
    nose.scale.set(1.1, 0.85, 0.9);
    nose.position.set(0, 0.392, 0.377);
    group.add(nose);

    // Eyes
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), noseMat);
      eye.position.set(sx * 0.052, 0.435, 0.31);
      group.add(eye);
    }

    // Softly rounded ears: rounded floppy capsules for black dog, rounded triangular cones for Shiba Inu
    for (const sx of [-1, 1]) {
      if (isBlack) {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.055, 6, 10), coatMat);
        ear.position.set(sx * 0.1, 0.4, 0.205);
        ear.rotation.z = sx * 0.32;
        ear.rotation.x = 0.15;
        group.add(ear);
      } else {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.09, 12), coatMat);
        ear.position.set(sx * 0.068, 0.505, 0.2);
        ear.rotation.z = -sx * 0.2;
        group.add(ear);
      }
    }

    // Smooth curved rounded tail
    const tail = new THREE.Mesh(
      new THREE.CapsuleGeometry(isBlack ? 0.028 : 0.026, 0.13, 6, 10),
      coatMat,
    );
    tail.position.set(0, 0.33, -0.21);
    tail.rotation.x = isBlack ? -0.68 : -1.05;
    group.add(tail);

    // 4 Smooth rounded capsule legs + round paws
    const legs: THREE.Mesh[] = [];
    const legOffsets: [number, number][] = [
      [-0.072, 0.125],
      [0.072, 0.125],
      [-0.072, -0.125],
      [0.072, -0.125],
    ];
    for (const [lx, lz] of legOffsets) {
      const legMat = isBlack ? coatMat : snoutMat;
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.09, 6, 10), legMat);
      leg.position.set(lx, 0.082, lz);
      leg.castShadow = true;
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), legMat);
      paw.scale.set(1, 0.72, 1.2);
      paw.position.set(0, -0.056, 0.012);
      leg.add(paw);
      group.add(leg);
      legs.push(leg);
    }

    // Black dog is 1.5x the size of the yellow/Shiba dog (feet remain grounded at local y=0)
    if (isBlack) {
      group.scale.setScalar(1.5);
    }

    group.position.copy(waypoints[0]);
    root.add(group);
    return {
      group,
      tail,
      legs,
      waypoints,
      segmentIndex: 0,
      segmentT: 0,
      speed: isBlack ? 0.42 : 0.52,
      bobOffset: isBlack ? 0 : Math.PI * 0.7,
      pauseTimer: 0,
      yieldTimer: 0,
      direction: 1,
    };
  };

  // Both dogs confined strictly to the widened exterior front porch (never enter boarding room)
  const porchCenterX = -halfW - t - porchW / 2;
  const blackDog = createPetDog('black', [
    new THREE.Vector3(porchCenterX - 0.34, floorTopY, 1.45),
    new THREE.Vector3(porchCenterX + 0.24, floorTopY, 0.25),
    new THREE.Vector3(porchCenterX - 0.3, floorTopY, -1.25),
    new THREE.Vector3(porchCenterX + 0.24, floorTopY, -1.75),
    new THREE.Vector3(porchCenterX + 0.2, floorTopY, 0.85),
  ]);
  const shibaDog = createPetDog('shiba', [
    new THREE.Vector3(porchCenterX + 0.32, floorTopY, -1.05),
    new THREE.Vector3(porchCenterX - 0.36, floorTopY, -0.1),
    new THREE.Vector3(porchCenterX + 0.28, floorTopY, 1.65),
    new THREE.Vector3(porchCenterX - 0.28, floorTopY, 1.15),
    new THREE.Vector3(porchCenterX - 0.34, floorTopY, -1.65),
  ]);

  // --- 效能優化：靜態部分合併成少數網格（手機上明顯更順） ---
  for (const g of staticGroups) mergeStaticParts(g);
  for (const rig of [maleRig, femaleRig, bobRig]) {
    mergeStaticParts(rig.group, [rig.leftLeg, rig.rightLeg, rig.leftArm, rig.rightArm]);
  }
  tagInteractive(staffCluster, 'obj-04-staff');
  for (const dog of [blackDog, shibaDog]) mergeStaticParts(dog.group, [dog.tail, ...dog.legs]);
  mergeStaticParts(carGroup, wheels);
  mergeStaticParts(cartGroup);
  mergeStaticParts(pcRackGroup, [keyboard, mouse, screen]);

  // 會動的物件統一命名：拍載入畫面靜態圖（scripts/capture-loading.ts）時用名稱隱藏
  carGroup.name = 'moving-car';
  for (const rig of [maleRig, femaleRig, bobRig]) rig.group.name = 'moving-staff';
  for (const dog of [blackDog, shibaDog]) dog.group.name = 'moving-dog';
  for (const w of windWisps) w.mesh.name = 'moving-wind';
  for (const n of floatingNotes) n.mesh.name = 'moving-note';

  return {
    root,
    interactables,
    hotspotAnchors,
    carGroup,
    carState: {
      // 一開始先停在道路一端 5 秒，再出發
      z: -1.15,
      dir: 1,
      minZ: -1.15,
      maxZ: 1.15,
      speed: 1.15,
      halfTrips: 0,
      parkTimer: SHUTTLE_PARK_DURATION_SEC,
      wheels,
    },
    staffRigs: [maleRig, femaleRig, bobRig],
    southWall,
    computerState,
    dogRigs: [blackDog, shibaDog],
    update: (dt: number, elapsedSec: number, cameraQuaternion?: THREE.Quaternion) => {
      updateComputer(dt);
      // Gentle fan blade spin (both north window exhaust fans & ceiling circular circulation fans)
      for (const rotor of fanRotors) {
        rotor.rotation.z -= dt * 2.8;
      }

      // Livelier curly exterior airflow ribbons emerging outside exhaust fans (-Z)
      for (const w of windWisps) {
        w.phase = (w.phase + dt * w.speed) % 1;
        const p = w.phase;
        w.mesh.position.set(
          w.baseX + Math.sin(p * Math.PI * 3 + elapsedSec * 2.2) * w.swayAmpX,
          w.baseY + p * w.riseY + Math.sin(p * Math.PI * 2.5 + elapsedSec * 1.8) * w.swayAmpY,
          w.baseZ - p * w.travelDist,
        );
        w.mesh.rotation.z += dt * w.rollSpeed;
        const grow = 0.78 + 0.38 * Math.sin(p * Math.PI);
        w.mesh.scale.set(grow, grow, 0.85 + p * 0.45);
        w.mat.opacity = Math.sin(p * Math.PI) * w.maxOpacity;
      }

      // Larger Q-version musical notes fanning out across farther directions, never dropping below horizontal
      for (const n of floatingNotes) {
        n.age = (n.age + dt) % NOTE_LIFESPAN;
        const u = n.age / NOTE_LIFESPAN;
        const waveY = Math.abs(Math.sin(u * Math.PI * 1.6 + n.phase)) * 0.032;
        const posY = Math.max(
          noteEmitterOrigin.y,
          noteEmitterOrigin.y + n.riseY * u + waveY,
        );
        n.mesh.position.set(
          noteEmitterOrigin.x + n.driftX * u + Math.sin(u * Math.PI * 2.0 + n.phase) * 0.055,
          posY,
          noteEmitterOrigin.z + n.driftZ * u,
        );
        const fadeIn = u < 0.14 ? u / 0.14 : 1;
        const fadeOut = u > 0.58 ? 1 - (u - 0.58) / 0.42 : 1;
        n.mat.opacity = Math.max(0, Math.min(1, fadeIn * fadeOut)) * 0.94;
        const s = 0.76 + 0.38 * Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.5);
        n.mesh.scale.setScalar(s);
        if (cameraQuaternion) {
          n.mesh.quaternion.copy(cameraQuaternion);
        }
        n.mesh.rotateZ(Math.sin(u * Math.PI * 2.0 + n.phase) * 0.16);
      }
    },
    dispose: () => {
      textures.forEach((t) => t.dispose());
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else if (mat) {
          mat.dispose();
        }
      });
    },
  };
}
