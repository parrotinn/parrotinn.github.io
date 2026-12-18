import * as THREE from 'three';

function configureTexture(
  tex: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isColor = true,
) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createBoardingFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d7be92';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle glossy epoxy tonal variation
  for (let i = 0; i < 600; i++) {
    const x = (i * 73) % 512;
    const y = (i * 151) % 512;
    const r = 10 + (i % 24);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,248,225,0.06)' : 'rgba(130,100,55,0.05)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(new THREE.CanvasTexture(canvas), 3, 2, maxAnisotropy);
}

export function createBalconyFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b9c0c4';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 240; i++) {
    const x = (i * 59) % 256;
    const y = (i * 97) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(70,80,88,0.06)';
    ctx.fillRect(x, y, 16, 16);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), 2, 3, maxAnisotropy);
}

export function createWhiteBrickTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Mortar background
  ctx.fillStyle = '#a89f92';
  ctx.fillRect(0, 0, 512, 512);

  const brickH = 32;
  const brickW = 96;
  const gap = 5;

  for (let row = 0; row < 512 / brickH; row++) {
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    for (let col = -1; col < 512 / brickW + 1; col++) {
      const shade = 224 + (((row * 17 + col * 31) % 20) - 10);
      ctx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade - 10})`;
      ctx.fillRect(col * brickW + offset + gap / 2, row * brickH + gap / 2, brickW - gap, brickH - gap);

      // Subtle bevel line
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(col * brickW + offset + gap / 2, row * brickH + gap / 2, brickW - gap, 2);
    }
  }

  return configureTexture(new THREE.CanvasTexture(canvas), 4, 2, maxAnisotropy);
}

export function createBalconyWaveWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Upper white wall
  ctx.fillStyle = '#eaeeef';
  ctx.fillRect(0, 0, 512, 256);

  // Grey wavy baseboard mural inspired by IMG_0408_2dcaa466
  ctx.fillStyle = '#7e868c';
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(0, 172);
  const waves = [
    [40, 168, 70, 128, 95, 165],
    [120, 200, 150, 150, 185, 172],
    [215, 192, 240, 118, 275, 162],
    [305, 198, 340, 145, 375, 170],
    [405, 194, 435, 128, 468, 168],
    [490, 190, 512, 165, 512, 172],
  ];
  for (const [cx1, cy1, cx2, cy2, x, y] of waves) {
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x, y);
  }
  ctx.lineTo(512, 256);
  ctx.closePath();
  ctx.fill();

  return configureTexture(new THREE.CanvasTexture(canvas), 1, 1, maxAnisotropy);
}

export function createGrassTurfTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3e6e36';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2400; i++) {
    const x = (i * 47) % 256;
    const y = (i * 83) % 256;
    ctx.fillStyle =
      i % 3 === 0 ? '#4d8241' : i % 3 === 1 ? '#2f5a29' : '#619650';
    ctx.fillRect(x, y, 2, 5);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), 2, 1, maxAnisotropy);
}

export function createRoadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#484b4f';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle asphalt grain
  for (let i = 0; i < 1600; i++) {
    const x = (i * 61) % 256;
    const y = (i * 109) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Edge white lines
  ctx.fillStyle = '#e5e2d9';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(234, 0, 8, 512);

  // Three equal, evenly spaced center dashed yellow lines along the road
  ctx.fillStyle = '#e4bd5a';
  const dashW = 14;
  const dashX = (256 - dashW) / 2;
  const dashLen = 104;
  const dashGap = 68;
  const startY = 32;
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(dashX, startY + i * (dashLen + dashGap), dashW, dashLen);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), 1, 1, maxAnisotropy);
}

export function createWireGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(206, 212, 218, 1)';
  ctx.lineWidth = 4;

  // Fine vertical bars at 1/2 previous count (evenly spaced, no horizontal crossbars)
  const barCount = 10;
  for (let k = 1; k <= barCount; k++) {
    const x = Math.round((k / (barCount + 1)) * 256);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  const tex = configureTexture(new THREE.CanvasTexture(canvas), 1, 1, maxAnisotropy);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(38, 30, 20, 0.42)');
  grad.addColorStop(0.55, 'rgba(38, 30, 20, 0.16)');
  grad.addColorStop(1, 'rgba(38, 30, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignFallbackTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#fff0c9';
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = '#382f25';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 484, 292);

  ctx.fillStyle = '#221c15';
  ctx.font = 'bold 68px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('鸚鵡客棧', 256, 138);

  ctx.fillStyle = '#b84a2a';
  ctx.fillRect(110, 166, 292, 4);

  ctx.fillStyle = '#333b42';
  ctx.font = '600 32px sans-serif';
  ctx.fillText('Parrot Inn', 256, 224);
  ctx.font = '500 24px sans-serif';
  ctx.fillText('Since 2019', 256, 266);

  return configureTexture(new THREE.CanvasTexture(canvas), 1, 1, maxAnisotropy);
}

export function createKnitFabricTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f1ece3';
  ctx.fillRect(0, 0, 256, 256);

  // Fine woven knit stitches (subtle warm ivory & pale oat heather)
  const colStep = 8;
  const rowStep = 6;
  for (let row = 0; row < 256 / rowStep; row++) {
    const y = row * rowStep;
    const offset = row % 2 === 0 ? 0 : colStep / 2;
    for (let col = -1; col < 256 / colStep + 1; col++) {
      const x = col * colStep + offset;
      const hash = (row * 37 + col * 19) % 5;
      ctx.fillStyle =
        hash === 0 ? '#faf7f0' : hash === 1 ? '#e2dbd0' : hash === 2 ? '#ede7dc' : '#f5f0e7';
      // Left & right V-stitch knit loops
      ctx.fillRect(x, y + 1, 3, 4);
      ctx.fillStyle = hash % 2 === 0 ? '#dcd4c8' : '#e8e1d5';
      ctx.fillRect(x + 4, y + 2, 3, 3);
    }
  }

  return configureTexture(new THREE.CanvasTexture(canvas), 4, 4, maxAnisotropy);
}

export function createMusicNoteTexture(
  variant: 'single' | 'double',
  fillColor: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  const fillCol = fillColor; // Light coffee to light grey tones per spec
  const strokeCol = '#fffdf9'; // Crisp cream-white Q-version outline
  const shineCol = 'rgba(255, 252, 245, 0.85)'; // Cute Q-version highlight dot

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawChibiNotehead = (cx: number, cy: number, rx: number, ry: number, rot: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    // Cream outline
    ctx.fillStyle = strokeCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx + 5, ry + 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Main chubby notehead
    ctx.fillStyle = fillCol;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cute highlight bubble
    ctx.fillStyle = shineCol;
    ctx.beginPath();
    ctx.ellipse(-rx * 0.28, -ry * 0.26, rx * 0.24, ry * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  if (variant === 'single') {
    // Cream outline behind stem & bouncy Q-flag
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(64, 88);
    ctx.lineTo(64, 30);
    ctx.quadraticCurveTo(96, 36, 92, 62);
    ctx.stroke();

    // Main stem & rounded flag
    ctx.strokeStyle = fillCol;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(64, 88);
    ctx.lineTo(64, 30);
    ctx.quadraticCurveTo(96, 36, 92, 62);
    ctx.stroke();

    drawChibiNotehead(49, 90, 20, 15, -0.35);
  } else {
    // Paired Q-version beamed eighth notes
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 19;
    ctx.beginPath();
    ctx.moveTo(46, 88);
    ctx.lineTo(46, 38);
    ctx.quadraticCurveTo(70, 30, 96, 34);
    ctx.lineTo(96, 82);
    ctx.stroke();

    ctx.strokeStyle = fillCol;
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(46, 88);
    ctx.lineTo(46, 38);
    ctx.quadraticCurveTo(70, 30, 96, 34);
    ctx.lineTo(96, 82);
    ctx.stroke();

    // Slightly thicker rounded top beam
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(46, 38);
    ctx.quadraticCurveTo(70, 30, 96, 34);
    ctx.stroke();

    drawChibiNotehead(34, 90, 17, 13, -0.32);
    drawChibiNotehead(84, 84, 17, 13, -0.32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}


