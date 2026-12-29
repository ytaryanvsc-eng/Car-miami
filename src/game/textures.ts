import * as THREE from 'three';

export interface TextureBundle {
  roadAlbedo: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  roadNormal: THREE.CanvasTexture;
  sidewalkAlbedo: THREE.CanvasTexture;
  sidewalkRoughness: THREE.CanvasTexture;
  sandAlbedo: THREE.CanvasTexture;
  decoFacades: {
    map: THREE.CanvasTexture;
    emissiveMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  }[];
  towerFacade: {
    map: THREE.CanvasTexture;
    emissiveMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  };
  contactShadow: THREE.CanvasTexture;
  signTextures: THREE.CanvasTexture[];
  coinFace: THREE.CanvasTexture;
  dollarBill: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(
  canvas: HTMLCanvasElement,
  isSRGB: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  clamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

// Fast deterministic PRNG for procedural textures
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildRoadTextures(anisotropy: number) {
  const w = 1024;
  const h = 512;
  const rand = mulberry32(4211);

  const [aCan, aCtx] = makeCanvas(w, h);
  const [rCan, rCtx] = makeCanvas(w, h);
  const [nCan, nCtx] = makeCanvas(w, h);

  // Base dark warm-cool coastal asphalt
  aCtx.fillStyle = '#232830';
  aCtx.fillRect(0, 0, w, h);

  // Base roughness
  rCtx.fillStyle = 'rgb(206,206,206)';
  rCtx.fillRect(0, 0, w, h);

  // Lane fractions matching ROAD_WIDTH = 25.4m, SHOULDER = 1.45m, LANE = 3.75m
  const shoulderFrac = 1.45 / 25.4; // ~0.057
  const laneFrac = 3.75 / 25.4;     // ~0.1476
  const laneCenters = [0, 1, 2, 3, 4, 5].map((i) => shoulderFrac + (i + 0.5) * laneFrac);

  // Tire wear tracks across all 6 lanes
  for (const lu of laneCenters) {
    const cx = lu * w;
    for (const off of [-24, 24]) {
      const grad = aCtx.createLinearGradient(cx + off - 18, 0, cx + off + 18, 0);
      grad.addColorStop(0, 'rgba(14,16,22,0)');
      grad.addColorStop(0.5, 'rgba(10,12,18,0.46)');
      grad.addColorStop(1, 'rgba(14,16,22,0)');
      aCtx.fillStyle = grad;
      aCtx.fillRect(cx + off - 18, 0, 36, h);

      const rg = rCtx.createLinearGradient(cx + off - 18, 0, cx + off + 18, 0);
      rg.addColorStop(0, 'rgba(120,120,120,0)');
      rg.addColorStop(0.5, 'rgba(120,120,120,0.45)');
      rg.addColorStop(1, 'rgba(120,120,120,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(cx + off - 18, 0, 36, h);
    }
  }

  // Asphalt aggregate noise
  const heightField = new Float32Array(w * h);
  for (let i = 0; i < 38000; i++) {
    const x = Math.floor(rand() * w);
    const y = Math.floor(rand() * h);
    const s = 1 + Math.floor(rand() * 2);
    const v = 28 + Math.floor(rand() * 34);
    aCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    aCtx.fillRect(x, y, s, s);
    const rv = 152 + Math.floor(rand() * 78);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, s, s);
    heightField[y * w + x] = rand();
  }

  // Subtle puddle patches in roughness map
  for (let i = 0; i < 24; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const rx = 34 + rand() * 72;
    const ry = 42 + rand() * 96;
    const g = rCtx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
    g.addColorStop(0, 'rgba(26,26,26,0.86)');
    g.addColorStop(0.65, 'rgba(58,58,58,0.45)');
    g.addColorStop(1, 'rgba(200,200,200,0)');
    rCtx.save();
    rCtx.translate(px, py);
    rCtx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
    rCtx.fillStyle = g;
    rCtx.beginPath();
    rCtx.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }

  // Outer shoulder solid white lines + rumble edge
  const sLeft = Math.round(shoulderFrac * w);
  const sRight = Math.round((1 - shoulderFrac) * w);
  aCtx.fillStyle = 'rgba(255,255,255,0.06)';
  aCtx.fillRect(0, 0, sLeft - 4, h);
  aCtx.fillRect(sRight + 4, 0, w - (sRight + 4), h);
  aCtx.fillStyle = '#e5eaf0';
  aCtx.fillRect(sLeft - 4, 0, 8, h);
  aCtx.fillRect(sRight - 4, 0, 8, h);

  // Center double-yellow median stripe (separates 3 oncoming vs 3 forward lanes)
  const mid = w * 0.5;
  aCtx.fillStyle = '#f5b31a';
  aCtx.fillRect(mid - 11, 0, 7, h);
  aCtx.fillRect(mid + 4, 0, 7, h);
  rCtx.fillStyle = 'rgb(95,95,95)';
  rCtx.fillRect(mid - 12, 0, 24, h);
  rCtx.fillRect(sLeft - 4, 0, 8, h);
  rCtx.fillRect(sRight - 4, 0, 8, h);

  // Crisp dashed white lane dividers for 3 oncoming + 3 forward lanes
  const dividerFracs = [
    shoulderFrac + laneFrac,
    shoulderFrac + laneFrac * 2,
    shoulderFrac + laneFrac * 4,
    shoulderFrac + laneFrac * 5,
  ];
  aCtx.fillStyle = '#edf2f7';
  for (const df of dividerFracs) {
    const dx = Math.round(df * w);
    for (let y = 18; y < h; y += 128) {
      aCtx.fillRect(dx - 3.5, y, 7, 62);
      rCtx.fillStyle = 'rgb(100,100,100)';
      rCtx.fillRect(dx - 3.5, y, 7, 62);
    }
  }

  // Painted directional lane arrows so travel direction reads immediately
  const drawArrow = (cx: number, cy: number, pointsForward: boolean) => {
    aCtx.save();
    aCtx.translate(cx, cy);
    // Note: texture v increases with -Z forward travel, canvas y=0 is top (forward)
    if (!pointsForward) aCtx.rotate(Math.PI);
    aCtx.fillStyle = 'rgba(235, 241, 248, 0.52)';
    aCtx.beginPath();
    aCtx.moveTo(0, -34);
    aCtx.lineTo(18, -6);
    aCtx.lineTo(7, -6);
    aCtx.lineTo(7, 34);
    aCtx.lineTo(-7, 34);
    aCtx.lineTo(-7, -6);
    aCtx.lineTo(-18, -6);
    aCtx.closePath();
    aCtx.fill();
    aCtx.restore();
  };
  for (let i = 0; i < 6; i++) {
    drawArrow(laneCenters[i] * w, 256, i >= 3);
  }

  // Generate tangent-space normal map from heightField
  const nImg = nCtx.createImageData(w, h);
  const strength = 2.4;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const ym = (y - 1 + h) % h;
      const yp = (y + 1) % h;
      const dx = (heightField[y * w + xp] - heightField[y * w + xm]) * strength;
      const dy = (heightField[yp * w + x] - heightField[ym * w + x]) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * w + x) * 4;
      nImg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  return {
    albedo: configureTex(aCan, true, anisotropy, 1, 1),
    roughness: configureTex(rCan, false, anisotropy, 1, 1),
    normal: configureTex(nCan, false, anisotropy, 1, 1),
  };
}

function buildSidewalkTextures(anisotropy: number) {
  const [aCan, aCtx] = makeCanvas(256, 256);
  const [rCan, rCtx] = makeCanvas(256, 256);
  const rand = mulberry32(9912);

  aCtx.fillStyle = '#d4cabd';
  aCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = 'rgb(218,218,218)';
  rCtx.fillRect(0, 0, 256, 256);

  // Terrazzo paver grid
  const step = 64;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const shade = 200 + Math.floor(rand() * 24);
      aCtx.fillStyle = `rgb(${shade + 8},${shade + 2},${shade - 10})`;
      aCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
      const rVal = 195 + Math.floor(rand() * 38);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }
  // Subtle joint lines
  aCtx.strokeStyle = 'rgba(110,102,90,0.45)';
  aCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += step) {
    aCtx.beginPath();
    aCtx.moveTo(i, 0);
    aCtx.lineTo(i, 256);
    aCtx.stroke();
    aCtx.beginPath();
    aCtx.moveTo(0, i);
    aCtx.lineTo(256, i);
    aCtx.stroke();
  }
  // Speckles
  for (let i = 0; i < 3500; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const v = 175 + Math.floor(rand() * 60);
    aCtx.fillStyle = `rgba(${v},${v - 5},${v - 12},0.35)`;
    aCtx.fillRect(x, y, 2, 2);
  }

  return {
    albedo: configureTex(aCan, true, anisotropy, 1, 1),
    roughness: configureTex(rCan, false, anisotropy, 1, 1),
  };
}

function buildSandTexture(anisotropy: number) {
  const [c, ctx] = makeCanvas(256, 256);
  const rand = mulberry32(7331);
  ctx.fillStyle = '#e3cfa6';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.16) * 8;
    ctx.fillStyle = `rgba(255,244,218,${0.06 + (wave + 8) * 0.004})`;
    ctx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 5000; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const v = 200 + Math.floor(rand() * 48);
    ctx.fillStyle = `rgba(${v},${v - 18},${v - 52},0.45)`;
    ctx.fillRect(x, y, 2, 2);
  }
  return configureTex(c, true, anisotropy, 4, 24);
}

function buildArtDecoFacade(
  anisotropy: number,
  seed: number,
  baseHex: string,
  trimHex: string,
  accentHex: string
) {
  const w = 256;
  const h = 512;
  const rand = mulberry32(seed);
  const [aCan, aCtx] = makeCanvas(w, h);
  const [eCan, eCtx] = makeCanvas(w, h);
  const [rCan, rCtx] = makeCanvas(w, h);

  // Stucco base
  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = 'rgb(215,215,215)';
  rCtx.fillRect(0, 0, w, h);

  // Subtle stucco grain
  for (let i = 0; i < 4200; i++) {
    const x = rand() * w;
    const y = rand() * h;
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(40,35,30,0.05)';
    aCtx.fillRect(x, y, 2, 2);
  }

  // Horizontal Art Deco banding & eyebrow ledges
  aCtx.fillStyle = trimHex;
  aCtx.fillRect(0, 0, w, 22);
  aCtx.fillRect(0, h - 96, w, 12);
  aCtx.fillStyle = accentHex;
  aCtx.fillRect(0, 22, w, 6);
  aCtx.fillRect(0, h - 84, w, 5);

  // Vertical Streamline Moderne flutes
  aCtx.fillStyle = trimHex;
  aCtx.fillRect(8, 28, 12, h - 124);
  aCtx.fillRect(w - 20, 28, 12, h - 124);
  aCtx.fillRect(w / 2 - 6, 28, 12, h - 124);

  // Subtle glowing neon vertical strip on center rib (subtle, authentic Ocean Drive)
  eCtx.fillStyle = accentHex;
  eCtx.fillRect(w / 2 - 2, 34, 4, h - 140);
  eCtx.fillRect(10, 24, w - 20, 3);

  // Windows grid (6 floors above ground lobby)
  const cols = 4;
  const rows = 7;
  const padX = 28;
  const winW = (w - padX * 2 - 24) / cols;
  for (let r = 0; r < rows; r++) {
    const wy = 48 + r * 52;
    // Eyebrow sunshade
    aCtx.fillStyle = 'rgba(0,0,0,0.16)';
    aCtx.fillRect(padX - 2, wy - 4, w - padX * 2 + 4, 4);
    aCtx.fillStyle = trimHex;
    aCtx.fillRect(padX - 2, wy - 7, w - padX * 2 + 4, 4);

    for (let c = 0; c < cols; c++) {
      const colGap = c >= 2 ? 20 : 0;
      const wx = padX + c * winW + colGap + 3;
      const ww = winW - 10;
      const wh = 32;

      // Recessed frame
      aCtx.fillStyle = '#24303e';
      aCtx.fillRect(wx, wy, ww, wh);
      // Glass reflection gradient
      const wg = aCtx.createLinearGradient(wx, wy, wx + ww, wy + wh);
      wg.addColorStop(0, '#365672');
      wg.addColorStop(0.5, '#1e3247');
      wg.addColorStop(1, '#2d4b63');
      aCtx.fillStyle = wg;
      aCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      // Glossy glass roughness
      rCtx.fillStyle = 'rgb(42,42,42)';
      rCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);

      // Mullion
      aCtx.fillStyle = trimHex;
      aCtx.fillRect(wx + ww / 2 - 1, wy + 2, 2, wh - 4);

      // Warm hotel room illumination (lit dynamically at dusk/rain/storm)
      if (rand() < 0.44) {
        const warm = rand() < 0.72;
        eCtx.fillStyle = warm ? '#ffcf86' : '#a8e4ee';
        eCtx.globalAlpha = 0.55 + rand() * 0.42;
        eCtx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
        eCtx.globalAlpha = 1.0;
      }
    }
  }

  // Ground floor lobby storefront + striped awning
  aCtx.fillStyle = '#1d2734';
  aCtx.fillRect(16, h - 72, w - 32, 68);
  eCtx.fillStyle = '#ffd59a';
  eCtx.globalAlpha = 0.65;
  eCtx.fillRect(22, h - 56, w - 44, 48);
  eCtx.globalAlpha = 1;
  rCtx.fillStyle = 'rgb(36,36,36)';
  rCtx.fillRect(20, h - 62, w - 40, 56);

  // Striped Miami canopy awning
  for (let x = 14; x < w - 14; x += 16) {
    aCtx.fillStyle = ((x / 16) | 0) % 2 === 0 ? accentHex : '#faf8f2';
    aCtx.fillRect(x, h - 80, 16, 18);
  }

  return {
    map: configureTex(aCan, true, anisotropy, 1, 1),
    emissiveMap: configureTex(eCan, true, anisotropy, 1, 1),
    roughnessMap: configureTex(rCan, false, anisotropy, 1, 1),
  };
}

function buildTowerFacade(anisotropy: number) {
  const w = 256;
  const h = 512;
  const rand = mulberry32(5512);
  const [aCan, aCtx] = makeCanvas(w, h);
  const [eCan, eCtx] = makeCanvas(w, h);
  const [rCan, rCtx] = makeCanvas(w, h);

  aCtx.fillStyle = '#1f364a';
  aCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = 'rgb(48,48,48)';
  rCtx.fillRect(0, 0, w, h);

  // Glass curtain wall floors
  for (let y = 0; y < h; y += 16) {
    // Slab edge
    aCtx.fillStyle = '#8aa1b5';
    aCtx.fillRect(0, y, w, 3);
    rCtx.fillStyle = 'rgb(170,170,170)';
    rCtx.fillRect(0, y, w, 3);

    for (let x = 0; x < w; x += 16) {
      const shade = 25 + Math.floor(rand() * 28);
      aCtx.fillStyle = `rgb(${shade},${shade + 26},${shade + 48})`;
      aCtx.fillRect(x + 1, y + 3, 14, 13);
      if (rand() < 0.28) {
        eCtx.fillStyle = rand() < 0.68 ? '#ffd69a' : '#8fd8ee';
        eCtx.globalAlpha = 0.4 + rand() * 0.5;
        eCtx.fillRect(x + 2, y + 4, 12, 10);
        eCtx.globalAlpha = 1;
      }
    }
  }

  return {
    map: configureTex(aCan, true, anisotropy, 1, 2),
    emissiveMap: configureTex(eCan, true, anisotropy, 1, 2),
    roughnessMap: configureTex(rCan, false, anisotropy, 1, 2),
  };
}

function buildContactShadow(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  const g = ctx.createRadialGradient(64, 128, 10, 64, 128, 118);
  g.addColorStop(0, 'rgba(4,6,12,0.82)');
  g.addColorStop(0.55, 'rgba(4,6,12,0.46)');
  g.addColorStop(0.85, 'rgba(4,6,12,0.12)');
  g.addColorStop(1, 'rgba(4,6,12,0)');
  ctx.fillStyle = g;
  ctx.scale(1, 2);
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSignTexture(anisotropy: number, title: string, subtitle: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = '#0d604e';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f2f5f7';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 66);
  ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#d1fae5';
  ctx.fillText(subtitle, 256, 116);
  return configureTex(c, true, anisotropy, 1, 1, true);
}

function buildCoinFaceTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  g.addColorStop(0, '#fff3b0');
  g.addColorStop(0.55, '#f59e0b');
  g.addColorStop(0.88, '#b45309');
  g.addColorStop(1, '#fcd34d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Inner stamped rim
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 102, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp embossed '$' symbol
  ctx.font = 'bold 138px "Oxanium", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#78350f';
  ctx.fillText('$', 132, 134);
  ctx.fillStyle = '#fef9c3';
  ctx.fillText('$', 128, 130);

  return configureTex(c, true, anisotropy, 1, 1, true);
}

function buildDollarBillTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  // Crisp mint-green US currency stock
  ctx.fillStyle = '#d1fae5';
  ctx.fillRect(0, 0, 512, 256);

  // Outer emerald currency border
  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 22);
  ctx.fillRect(0, 234, 512, 22);
  ctx.fillRect(0, 0, 22, 256);
  ctx.fillRect(490, 0, 22, 256);

  // Fine inner border
  ctx.strokeStyle = '#047857';
  ctx.lineWidth = 6;
  ctx.strokeRect(32, 32, 448, 192);

  // Center seal oval
  ctx.fillStyle = '#a7f3d0';
  ctx.beginPath();
  ctx.ellipse(256, 128, 72, 82, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#065f46';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.font = 'bold 74px "Oxanium", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#064e3b';
  ctx.fillText('$', 256, 132);

  // Corner denominations
  ctx.font = 'bold 42px "Oxanium", sans-serif';
  ctx.fillStyle = '#065f46';
  ctx.fillText('100', 78, 66);
  ctx.fillText('100', 434, 66);
  ctx.fillText('100', 78, 194);
  ctx.fillText('100', 434, 194);

  // Gold paper strap wrapping middle
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(228, 0, 56, 256);
  ctx.fillStyle = '#78350f';
  ctx.font = 'bold 26px "Oxanium", sans-serif';
  ctx.fillText('$500', 256, 128);

  return configureTex(c, true, anisotropy, 1, 1, true);
}

export function createTextureBundle(anisotropy: number): TextureBundle {
  const road = buildRoadTextures(anisotropy);
  const sidewalk = buildSidewalkTextures(anisotropy);
  const sandAlbedo = buildSandTexture(anisotropy);
  const coinFace = buildCoinFaceTexture(anisotropy);
  const dollarBill = buildDollarBillTexture(anisotropy);

  const decoFacades = [
    buildArtDecoFacade(anisotropy, 101, '#f4d9ce', '#fff9f2', '#e05b4d'), // pastel coral
    buildArtDecoFacade(anisotropy, 202, '#cde8e2', '#f7fdfb', '#179b9c'), // seafoam mint
    buildArtDecoFacade(anisotropy, 303, '#f7ebd1', '#fffdf7', '#d88e25'), // cream gold
    buildArtDecoFacade(anisotropy, 404, '#f2d3de', '#fff7fa', '#cf4f82'), // flamingo pink
    buildArtDecoFacade(anisotropy, 505, '#d5e4f0', '#f6fafe', '#2972b6'), // bay blue
  ];

  const towerFacade = buildTowerFacade(anisotropy);
  const contactShadow = buildContactShadow();

  const signTextures = [
    buildSignTexture(anisotropy, 'OCEAN DRIVE', '6-LANE EXPRESS  ↓'),
    buildSignTexture(anisotropy, 'BISCAYNE BLVD', 'DOWNTOWN MIAMI  ↓'),
    buildSignTexture(anisotropy, 'COLLINS AVE', 'SOUTH BEACH  ↓'),
    buildSignTexture(anisotropy, 'KEY BISCAYNE', 'CAUSEWAY  ↓'),
  ];

  return {
    roadAlbedo: road.albedo,
    roadRoughness: road.roughness,
    roadNormal: road.normal,
    sidewalkAlbedo: sidewalk.albedo,
    sidewalkRoughness: sidewalk.roughness,
    sandAlbedo,
    decoFacades,
    towerFacade,
    contactShadow,
    signTextures,
    coinFace,
    dollarBill,
    dispose() {
      road.albedo.dispose();
      road.roughness.dispose();
      road.normal.dispose();
      sidewalk.albedo.dispose();
      sidewalk.roughness.dispose();
      sandAlbedo.dispose();
      coinFace.dispose();
      dollarBill.dispose();
      decoFacades.forEach((f) => {
        f.map.dispose();
        f.emissiveMap.dispose();
        f.roughnessMap.dispose();
      });
      towerFacade.map.dispose();
      towerFacade.emissiveMap.dispose();
      towerFacade.roughnessMap.dispose();
      contactShadow.dispose();
      signTextures.forEach((s) => s.dispose());
    },
  };
}

/**
 * Custom GLSL atmospheric sky dome with sun disk, clouds, and weather blending.
 */
export function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uCloudCover: { value: number };
    uCloudTint: { value: THREE.Color };
    uTime: { value: number };
    uLightning: { value: number };
  };
} {
  const uniforms = {
    uZenithColor: { value: new THREE.Color('#1f6fd1') },
    uHorizonColor: { value: new THREE.Color('#b6ddf5') },
    uSunColor: { value: new THREE.Color('#fff2cf') },
    uSunDir: { value: new THREE.Vector3(0.45, 0.34, -0.82).normalize() },
    uCloudCover: { value: 0.25 },
    uCloudTint: { value: new THREE.Color('#ffffff') },
    uTime: { value: 0 },
    uLightning: { value: 0 },
  };

  const geo = new THREE.SphereGeometry(950, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uCloudCover;
      uniform vec3 uCloudTint;
      uniform float uTime;
      uniform float uLightning;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        float grad = pow(h, 0.55);
        vec3 col = mix(uHorizonColor, uZenithColor, grad);

        // Warm Mie sun halo & crisp solar disk
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunDot, 12.0) * 0.28 * (1.0 - uCloudCover * 0.65);
        col += uSunColor * smoothstep(0.9965, 0.9991, sunDot) * 1.45 * (1.0 - uCloudCover * 0.85);

        // Soft layered clouds above horizon
        if (dir.y > 0.02) {
          vec2 uv = dir.xz / (dir.y + 0.16) * 1.65 + vec2(uTime * 0.012, uTime * 0.008);
          float n = fbm(uv);
          float thresh = mix(0.68, 0.30, uCloudCover);
          float cloud = smoothstep(thresh, thresh + 0.26, n) * smoothstep(0.02, 0.18, dir.y);
          float shade = 0.72 + 0.28 * n;
          vec3 cCol = uCloudTint * shade + uSunColor * pow(sunDot, 6.0) * 0.22;
          col = mix(col, cCol, cloud * (0.55 + uCloudCover * 0.35));
        }

        // Lightning flash in tropical storm
        col += vec3(0.65, 0.78, 1.0) * uLightning * (0.35 + (1.0 - h) * 0.5);

        // Below horizon mirror tint
        if (dir.y < 0.0) {
          col = mix(uHorizonColor, uZenithColor * 0.45, clamp(-dir.y * 2.5, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

/**
 * Animated Biscayne Bay ocean shader with real-time planar water reflections, sun glint, and shoreline foam.
 */
export function createOceanMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: {
    uTime: { value: number };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    tReflection: { value: THREE.Texture | null };
    uHasReflection: { value: number };
  };
} {
  const uniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color('#0a4d6d') },
    uShallowColor: { value: new THREE.Color('#18919e') },
    uSkyColor: { value: new THREE.Color('#8ecae6') },
    uSunColor: { value: new THREE.Color('#fff2cf') },
    uSunDir: { value: new THREE.Vector3(0.45, 0.34, -0.82).normalize() },
    uFogColor: { value: new THREE.Color('#b6ddf5') },
    uFogDensity: { value: 0.0018 },
    tReflection: { value: null as THREE.Texture | null },
    uHasReflection: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec4 vClipPos;
      varying float vWave;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w = sin(wp.z * 0.08 + uTime * 1.4) * 0.12 +
                  cos(wp.x * 0.14 - uTime * 1.1) * 0.09 +
                  sin((wp.x + wp.z) * 0.22 + uTime * 2.1) * 0.04;
        wp.y += w;
        vWorldPos = wp.xyz;
        vWave = w;
        vClipPos = projectionMatrix * viewMatrix * wp;
        gl_Position = vClipPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform sampler2D tReflection;
      uniform float uHasReflection;
      varying vec3 vWorldPos;
      varying vec4 vClipPos;
      varying float vWave;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(vec3(
          cos(vWorldPos.x * 0.34 + uTime * 1.6) * 0.10 + sin(vWorldPos.z * 0.58 - uTime * 2.0) * 0.05,
          1.0,
          sin(vWorldPos.z * 0.30 + uTime * 1.8) * 0.10 + cos(vWorldPos.x * 0.50 + uTime * 2.3) * 0.05
        ));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
        float shallow = 1.0 - smoothstep(0.0, 0.18, vUv.x);
        vec3 baseCol = mix(uDeepColor, uShallowColor, shallow);

        // Real-time planar water reflection perturbed by wave normals
        vec3 envRefl = uSkyColor;
        if (uHasReflection > 0.5) {
          vec2 ndc = (vClipPos.xy / max(0.0001, vClipPos.w)) * 0.5 + 0.5;
          vec2 ripple = vec2(N.x, N.z) * 0.036;
          vec2 reflUv = clamp(vec2(ndc.x, 1.0 - ndc.y) + ripple, 0.002, 0.998);
          vec3 planar = texture2D(tReflection, reflUv).rgb;
          envRefl = mix(uSkyColor, planar, 0.92);
        }

        // Animated shoreline foam
        float foamLine = sin(vWorldPos.z * 0.15 + uTime * 2.2) * 0.012 + 0.022;
        float foam = smoothstep(foamLine + 0.014, foamLine - 0.009, vUv.x) * (0.65 + 0.35 * sin(vWorldPos.z * 0.8 + uTime * 3.0));
        float reflStrength = clamp(0.18 + fresnel * 0.78, 0.0, 0.88);
        vec3 col = mix(baseCol, envRefl, reflStrength);

        float spec = pow(max(dot(N, H), 0.0), 96.0);
        col += uSunColor * spec * 1.4;
        col = mix(col, vec3(0.92, 0.96, 0.98), clamp(foam, 0.0, 0.85));

        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return { material, uniforms };
}
