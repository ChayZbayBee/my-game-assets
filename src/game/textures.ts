import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface ProceduralTextureLibrary {
  steel: PBRTextureSet;
  fabric: PBRTextureSet;
  timber: PBRTextureSet;
  bark: PBRTextureSet;
  stone: PBRTextureSet;
  leather: PBRTextureSet;
  fur: PBRTextureSet;
  soil: PBRTextureSet;
  foliage: PBRTextureSet;
  grass: PBRTextureSet;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createSteelTextures(aniso: number): PBRTextureSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(101);

  aCtx.fillStyle = '#adb4bc';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#4a4a4a';
  rCtx.fillRect(0, 0, size, size);

  // Subtle hammered dimples
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 6 + rng() * 20;
    const shade = Math.floor(155 + (rng() - 0.5) * 32);
    const g = aCtx.createRadialGradient(x, y, 1, x, y, rad);
    g.addColorStop(0, `rgba(${shade},${shade + 3},${shade + 6},0.22)`);
    g.addColorStop(1, 'rgba(160,165,172,0)');
    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();

    const bg = bCtx.createRadialGradient(x, y, 1, x, y, rad);
    bg.addColorStop(0, 'rgba(105,105,105,0.35)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = bg;
    bCtx.beginPath();
    bCtx.arc(x, y, rad, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine brushed grain & battle micro-scratches
  for (let i = 0; i < 950; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 14 + rng() * 64;
    const ang = (rng() - 0.5) * 0.35;
    const bright = rng() > 0.45 ? 215 : 115;
    aCtx.strokeStyle = `rgba(${bright},${bright + 2},${bright + 5},0.16)`;
    aCtx.lineWidth = 0.7 + rng() * 0.9;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();

    bCtx.strokeStyle = `rgba(${bright > 150 ? 175 : 90},${bright > 150 ? 175 : 90},${bright > 150 ? 175 : 90},0.24)`;
    bCtx.lineWidth = 0.8;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();

    rCtx.strokeStyle = `rgba(${bright > 150 ? 55 : 110},${bright > 150 ? 55 : 110},${bright > 150 ? 55 : 110},0.25)`;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();
  }

  // Rivet line near borders
  for (let x = 24; x < size; x += 48) {
    for (const y of [20, size - 20]) {
      aCtx.fillStyle = '#c5ccd4';
      aCtx.beginPath();
      aCtx.arc(x, y, 4.2, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = '#e5e5e5';
      bCtx.beginPath();
      bCtx.arc(x, y, 4.5, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 1, 1),
    bumpMap: finalizeTexture(bumpC, false, aniso, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, aniso, 1, 1),
  };
}

function createFabricTextures(aniso: number): PBRTextureSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(202);

  aCtx.fillStyle = '#d6d0c4';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  // Woven linen / wool twill threads
  const step = 4;
  for (let y = 0; y < size; y += step) {
    const shade = 205 + Math.floor((rng() - 0.5) * 18);
    aCtx.fillStyle = `rgb(${shade},${shade - 4},${shade - 10})`;
    aCtx.fillRect(0, y, size, 2);
    bCtx.fillStyle = '#a8a8a8';
    bCtx.fillRect(0, y, size, 2);
  }
  for (let x = 0; x < size; x += step) {
    const shade = 198 + Math.floor((rng() - 0.5) * 20);
    aCtx.fillStyle = `rgba(${shade},${shade - 5},${shade - 12},0.55)`;
    aCtx.fillRect(x, 0, 2, size);
    bCtx.fillStyle = 'rgba(190,190,190,0.5)';
    bCtx.fillRect(x, 0, 2, size);
  }

  // Subtle organic slub & wear
  for (let i = 0; i < 600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = 180 + Math.floor(rng() * 40);
    rCtx.fillStyle = `rgba(${v},${v},${v},0.25)`;
    rCtx.fillRect(x, y, 8 + rng() * 14, 3);
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 2, 2),
    bumpMap: finalizeTexture(bumpC, false, aniso, 2, 2),
    roughnessMap: finalizeTexture(roughC, false, aniso, 2, 2),
  };
}

function createTimberTextures(aniso: number): PBRTextureSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(303);

  aCtx.fillStyle = '#6f4e32';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  const plankCount = 6;
  const plankH = size / plankCount;

  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const toneShift = (rng() - 0.5) * 24;
    aCtx.fillStyle = `rgb(${112 + toneShift},${78 + toneShift * 0.7},${48 + toneShift * 0.5})`;
    aCtx.fillRect(0, y0, size, plankH);

    // Wood grain lines
    for (let g = 0; g < 65; g++) {
      const gy = y0 + rng() * plankH;
      const dark = rng() > 0.35;
      aCtx.strokeStyle = dark ? 'rgba(54,34,18,0.34)' : 'rgba(148,108,70,0.24)';
      aCtx.lineWidth = 0.8 + rng() * 1.8;
      aCtx.beginPath();
      aCtx.moveTo(0, gy);
      for (let x = 0; x <= size; x += 32) {
        aCtx.lineTo(x, gy + Math.sin(x * 0.02 + p * 2.1 + g) * 2.2);
      }
      aCtx.stroke();

      bCtx.strokeStyle = dark ? 'rgba(92,92,92,0.4)' : 'rgba(155,155,155,0.35)';
      bCtx.beginPath();
      bCtx.moveTo(0, gy);
      bCtx.lineTo(size, gy);
      bCtx.stroke();
    }

    // Occasional knot
    if (rng() > 0.35) {
      const kx = 40 + rng() * (size - 80);
      const ky = y0 + plankH * (0.25 + rng() * 0.5);
      aCtx.fillStyle = 'rgba(46,28,15,0.65)';
      aCtx.beginPath();
      aCtx.ellipse(kx, ky, 12, 6, 0.1, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = '#404040';
      bCtx.beginPath();
      bCtx.ellipse(kx, ky, 12, 6, 0.1, 0, Math.PI * 2);
      bCtx.fill();
    }

    // Plank bevel seam
    aCtx.fillStyle = 'rgba(28,17,10,0.75)';
    aCtx.fillRect(0, y0, size, 3);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y0, size, 4);
    rCtx.fillStyle = '#efefef';
    rCtx.fillRect(0, y0, size, 4);
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 2, 2),
    bumpMap: finalizeTexture(bumpC, false, aniso, 2, 2),
    roughnessMap: finalizeTexture(roughC, false, aniso, 2, 2),
  };
}

function createBarkTextures(aniso: number): PBRTextureSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(404);

  aCtx.fillStyle = '#4a392b';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#747474';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const h = 28 + rng() * 90;
    const w = 3 + rng() * 10;
    const dark = rng() > 0.45;
    aCtx.fillStyle = dark ? 'rgba(34,24,16,0.62)' : 'rgba(98,82,64,0.42)';
    aCtx.fillRect(x, y, w, h);
    bCtx.fillStyle = dark ? 'rgba(36,36,36,0.75)' : 'rgba(182,182,182,0.55)';
    bCtx.fillRect(x, y, w, h);
  }

  // Mossy lichen patches
  for (let i = 0; i < 55; i++) {
    const x = rng() * size;
    const y = rng() * size;
    aCtx.fillStyle = 'rgba(84,104,64,0.22)';
    aCtx.beginPath();
    aCtx.ellipse(x, y, 8 + rng() * 14, 14 + rng() * 24, 0, 0, Math.PI * 2);
    aCtx.fill();
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 2, 3),
    bumpMap: finalizeTexture(bumpC, false, aniso, 2, 3),
    roughnessMap: finalizeTexture(roughC, false, aniso, 2, 3),
  };
}

function createStoneTextures(aniso: number): PBRTextureSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(505);

  // Mortar background
  aCtx.fillStyle = '#5c584e';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#2c2c2c';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e8e8e8';
  rCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    let x = r % 2 === 0 ? 0 : -44;
    while (x < size) {
      const w = 64 + Math.floor(rng() * 58);
      const v = 128 + Math.floor((rng() - 0.5) * 34);
      const warm = Math.floor((rng() - 0.4) * 14);
      aCtx.fillStyle = `rgb(${v + warm},${v + Math.floor(warm * 0.6)},${v - 6})`;
      aCtx.fillRect(x + 3, y + 3, w - 6, rowH - 6);

      bCtx.fillStyle = `rgb(${155 + Math.floor(rng() * 45)},${155 + Math.floor(rng() * 45)},${155 + Math.floor(rng() * 45)})`;
      bCtx.fillRect(x + 4, y + 4, w - 8, rowH - 8);

      rCtx.fillStyle = `rgb(${180 + Math.floor(rng() * 35)},${180 + Math.floor(rng() * 35)},${180 + Math.floor(rng() * 35)})`;
      rCtx.fillRect(x + 3, y + 3, w - 6, rowH - 6);

      // Mineral grain speckles inside block
      for (let s = 0; s < 35; s++) {
        const sx = x + 5 + rng() * Math.max(4, w - 10);
        const sy = y + 5 + rng() * (rowH - 10);
        aCtx.fillStyle = rng() > 0.5 ? 'rgba(60,56,48,0.22)' : 'rgba(218,212,196,0.22)';
        aCtx.fillRect(sx, sy, 3 + rng() * 5, 2 + rng() * 4);
      }
      x += w;
    }
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 2, 2),
    bumpMap: finalizeTexture(bumpC, false, aniso, 2, 2),
    roughnessMap: finalizeTexture(roughC, false, aniso, 2, 2),
  };
}

function createLeatherTextures(aniso: number): PBRTextureSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(606);

  aCtx.fillStyle = '#5c3921';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#9e9e9e';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1.2 + rng() * 2.4;
    aCtx.fillStyle = rng() > 0.5 ? 'rgba(112,72,42,0.28)' : 'rgba(42,22,12,0.28)';
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    bCtx.fillStyle = rng() > 0.5 ? 'rgba(165,165,165,0.4)' : 'rgba(95,95,95,0.4)';
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 2, 2),
    bumpMap: finalizeTexture(bumpC, false, aniso, 2, 2),
    roughnessMap: finalizeTexture(roughC, false, aniso, 2, 2),
  };
}

function createFurTextures(aniso: number): PBRTextureSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(707);

  aCtx.fillStyle = '#d4cec4';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7e7e7e';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  // Directional animal hair / coat strands
  for (let i = 0; i < 2200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 5 + rng() * 11;
    const v = 180 + Math.floor((rng() - 0.5) * 56);
    aCtx.strokeStyle = `rgba(${v},${v - 4},${v - 8},0.48)`;
    aCtx.lineWidth = 1.1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + (rng() - 0.5) * 3, y + len);
    aCtx.stroke();

    const bv = rng() > 0.5 ? 168 : 92;
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x, y + len);
    bCtx.stroke();
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 3, 3),
    bumpMap: finalizeTexture(bumpC, false, aniso, 3, 3),
    roughnessMap: finalizeTexture(roughC, false, aniso, 3, 3),
  };
}

function createSoilTextures(aniso: number): PBRTextureSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(808);

  aCtx.fillStyle = '#4c3825';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#767676';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  // Plowed furrows
  for (let y = 0; y < size; y += 16) {
    aCtx.fillStyle = 'rgba(32,22,12,0.55)';
    aCtx.fillRect(0, y, size, 6);
    aCtx.fillStyle = 'rgba(98,74,48,0.45)';
    aCtx.fillRect(0, y + 6, size, 8);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, y, size, 6);
    bCtx.fillStyle = '#b4b4b4';
    bCtx.fillRect(0, y + 6, size, 8);
  }
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    aCtx.fillStyle = rng() > 0.5 ? 'rgba(116,88,58,0.35)' : 'rgba(28,18,10,0.4)';
    aCtx.beginPath();
    aCtx.arc(x, y, 1.5 + rng() * 3, 0, Math.PI * 2);
    aCtx.fill();
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 2, 2),
    bumpMap: finalizeTexture(bumpC, false, aniso, 2, 2),
    roughnessMap: finalizeTexture(roughC, false, aniso, 2, 2),
  };
}

function createFoliageTextures(aniso: number): PBRTextureSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(909);

  aCtx.fillStyle = '#3d5e2d';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#b0b0b0';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 620; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rot = rng() * Math.PI * 2;
    const g = 88 + Math.floor(rng() * 58);
    const r = Math.floor(g * (0.58 + rng() * 0.2));
    const b = Math.floor(g * 0.42);
    aCtx.save();
    aCtx.translate(x, y);
    aCtx.rotate(rot);
    aCtx.fillStyle = `rgb(${r},${g},${b})`;
    aCtx.beginPath();
    aCtx.ellipse(0, 0, 7 + rng() * 6, 3 + rng() * 3, 0, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.restore();

    bCtx.save();
    bCtx.translate(x, y);
    bCtx.rotate(rot);
    bCtx.fillStyle = rng() > 0.4 ? '#b8b8b8' : '#555555';
    bCtx.beginPath();
    bCtx.ellipse(0, 0, 7, 3, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 2, 2),
    bumpMap: finalizeTexture(bumpC, false, aniso, 2, 2),
    roughnessMap: finalizeTexture(roughC, false, aniso, 2, 2),
  };
}

function createGrassTerrainTextures(aniso: number): PBRTextureSet {
  const size = 512;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rng = seededRand(1111);

  aCtx.fillStyle = '#bfc4ad';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  // Soft soil/moss patches
  for (let i = 0; i < 180; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 28;
    const v = 165 + Math.floor((rng() - 0.5) * 44);
    const g = aCtx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, `rgba(${v},${v + 8},${v - 12},0.22)`);
    g.addColorStop(1, 'rgba(180,185,165,0)');
    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Fine high-density organic meadow grass strokes
  for (let i = 0; i < 9000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 3 + rng() * 8;
    const lean = (rng() - 0.5) * 3.5;
    const v = 168 + Math.floor((rng() - 0.5) * 70);
    aCtx.strokeStyle = `rgba(${v - 4},${v + 12},${v - 16},0.42)`;
    aCtx.lineWidth = 0.9 + rng() * 0.8;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + lean, y - len);
    aCtx.stroke();

    const bv = 95 + Math.floor(rng() * 95);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.4)`;
    bCtx.lineWidth = 1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + lean, y - len);
    bCtx.stroke();
  }

  return {
    map: finalizeTexture(albedoC, true, aniso, 68, 68),
    bumpMap: finalizeTexture(bumpC, false, aniso, 68, 68),
    roughnessMap: finalizeTexture(roughC, false, aniso, 68, 68),
  };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 8, 6, 0.62)');
  grad.addColorStop(0.55, 'rgba(10, 8, 6, 0.26)');
  grad.addColorStop(1, 'rgba(10, 8, 6, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureLibrary(renderer: THREE.WebGLRenderer): ProceduralTextureLibrary {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const lib: ProceduralTextureLibrary = {
    steel: createSteelTextures(aniso),
    fabric: createFabricTextures(aniso),
    timber: createTimberTextures(aniso),
    bark: createBarkTextures(aniso),
    stone: createStoneTextures(aniso),
    leather: createLeatherTextures(aniso),
    fur: createFurTextures(aniso),
    soil: createSoilTextures(aniso),
    foliage: createFoliageTextures(aniso),
    grass: createGrassTerrainTextures(aniso),
    contactShadow: createContactShadowTexture(),
    dispose() {
      const sets = [
        this.steel,
        this.fabric,
        this.timber,
        this.bark,
        this.stone,
        this.leather,
        this.fur,
        this.soil,
        this.foliage,
        this.grass,
      ];
      sets.forEach((s) => {
        s.map.dispose();
        s.bumpMap.dispose();
        s.roughnessMap.dispose();
      });
      this.contactShadow.dispose();
    },
  };
  return lib;
}
