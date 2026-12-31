/**
 * 遠景替身（impostor）：手機和電腦都把樹木、河岸草叢從立體模型換成「一張一張的圖片」。
 *
 * 做法：每一種植物先用目前場景的燈光拍一張側面照（透明背景），
 * 再用一個永遠轉向鏡頭的平面（只有 2 個三角形）貼上這張照片，放在原本每一棵的位置、大小、顏色。
 * 這樣手機每一格不用再畫幾十萬個三角形。鏡頭只在房子附近轉，植物都在 16 公尺外，看起來差異很小。
 *
 * 植物是非同步載入的（GLB），所以每隔一段時間呼叫 upgradeToImpostors 檢查有沒有新的植物可以替換。
 */
import * as THREE from 'three';

const GROUPS = ['vegetation', 'riverside'];
const SKIP = /pebble/i; // 鵝卵石平躺在地上，做成直立照片反而奇怪，維持模型

function snapshot(
  renderer: THREE.WebGLRenderer,
  lights: THREE.Light[],
  environment: THREE.Texture | null,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
) {
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const halfW = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
  const h = box.max.y - box.min.y;
  const w = halfW * 2;
  // 解析度：高的那邊 256px，寬依比例
  const texH = 256;
  const texW = Math.max(32, Math.min(256, Math.round((256 * w) / Math.max(h, 1e-3) / 8) * 8));

  const scene = new THREE.Scene();
  scene.environment = environment;
  for (const l of lights) {
    const c = l.clone() as THREE.Light;
    c.castShadow = false;
    scene.add(c);
  }
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-halfW, halfW, box.max.y, box.min.y, -halfW * 4 - 10, halfW * 4 + 10);
  cam.position.set(0, 0, halfW * 2 + 5);
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();

  const rt = new THREE.WebGLRenderTarget(texW, texH, { type: THREE.HalfFloatType, samples: 4 });
  rt.texture.generateMipmaps = true;
  rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevShadow = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  renderer.shadowMap.enabled = prevShadow;
  scene.remove(mesh);
  return { rt, w, h, minY: box.min.y };
}

/** 平面永遠繞 Y 軸轉向鏡頭（直立，不會往上下傾），大小取 instance 矩陣的 X、Y 縮放 */
function billboardMaterial(map: THREE.Texture) {
  const mat = new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, fog: true });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      vec3 ipos = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
      float isx = length(instanceMatrix[0].xyz);
      float isy = length(instanceMatrix[1].xyz);
      vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      camRight = normalize(vec3(camRight.x, 0.0, camRight.z) + vec3(1e-5, 0.0, 0.0));
      vec3 worldPos = ipos + camRight * transformed.x * isx + vec3(0.0, transformed.y * isy, 0.0);
      vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      `,
    );
  };
  return mat;
}

/** 把場景中還沒替換的植物換成照片替身；回傳這次換了幾組 */
export function upgradeToImpostors(renderer: THREE.WebGLRenderer, scene: THREE.Scene): number {
  const lights: THREE.Light[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight && !(o as THREE.Light & { isSpotLight?: boolean }).isSpotLight) lights.push(o as THREE.Light);
  });
  let count = 0;
  for (const name of GROUPS) {
    const group = scene.getObjectByName(name);
    if (!group) continue;
    const targets: THREE.InstancedMesh[] = [];
    group.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh && !im.userData.impostor && !im.userData.isImpostor && !SKIP.test(im.name)) targets.push(im);
    });
    for (const im of targets) {
      im.userData.impostor = true;
      const srcMat = Array.isArray(im.material) ? im.material[0] : im.material;
      const shot = snapshot(renderer, lights, scene.environment, im.geometry, srcMat);
      const plane = new THREE.PlaneGeometry(shot.w, shot.h);
      plane.translate(0, shot.minY + shot.h / 2, 0);
      const bb = new THREE.InstancedMesh(plane, billboardMaterial(shot.rt.texture), im.count);
      bb.name = `${im.name}-impostor`;
      bb.userData.isImpostor = true;
      bb.instanceMatrix.copy(im.instanceMatrix);
      if (im.instanceColor) bb.instanceColor = new THREE.InstancedBufferAttribute((im.instanceColor.array as Float32Array).slice(), 3);
      bb.matrix.copy(im.matrix);
      bb.matrixAutoUpdate = im.matrixAutoUpdate;
      bb.position.copy(im.position);
      bb.quaternion.copy(im.quaternion);
      bb.scale.copy(im.scale);
      bb.frustumCulled = false;
      bb.receiveShadow = false;
      bb.castShadow = false;
      im.visible = false;
      im.parent?.add(bb);
      count++;
    }
  }
  return count;
}
