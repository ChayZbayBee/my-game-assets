import { BiomeId } from './types';

export const WORLD_RADIUS = 135;
export const WATER_LEVEL = -1.35;

/**
 * Deterministic smooth value noise for natural rolling medieval terrain.
 */
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function smoothNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * (smoothNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

/**
 * Smooth continuous ground height at any world (x, z).
 * Keeps the central estate plateau (radius ~26m around 0,0) gently leveled so
 * the manor, stables, farm plots, and courtyard sit naturally without clipping.
 */
export function groundHeightAt(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Estate flat plateau factor: 0 near center, 1 outside 32m
  const plateauT = Math.max(0, Math.min(1, (distFromCenter - 19) / 20));
  const plateauEase = plateauT * plateauT * (3 - 2 * plateauT);

  // Rolling hills + biome ridges
  const broadHills = fbm2D(x * 0.014 + 4.1, z * 0.014 - 2.3, 4) * 7.5;
  const localUndulation = fbm2D(x * 0.045 - 1.2, z * 0.045 + 3.7, 3) * 1.4;

  // Northern pine highlands & northeastern iron mountain foothills rise naturally
  const northRidge = Math.max(0, (-z - 38) / 85) * 10.5;
  const eastMountains = Math.max(0, (x - 48) / 80) * Math.max(0, (-z + 25) / 95) * 11.5;

  // Southern river valley carves a gentle winding stream bed
  const riverCenterZ = 44 + Math.sin(x * 0.045) * 11;
  const distToRiver = Math.abs(z - riverCenterZ);
  const riverCarve = distToRiver < 12 ? -2.9 * Math.pow(1 - distToRiver / 12, 2) : 0;

  // Outer coastal / mountain rim keeps natural visual horizon boundary
  const outerRim = Math.max(0, (distFromCenter - 112) / 30) * 14.0;

  const rawHeight = (broadHills + localUndulation + northRidge + eastMountains) * plateauEase + riverCarve + outerRim;
  // Subtle micro-relief even in the meadow courtyard
  const courtyardSlope = Math.sin(x * 0.05) * Math.cos(z * 0.05) * 0.14;
  return rawHeight + courtyardSlope * (1 - plateauEase);
}

/**
 * Returns one of the 7 grounded medieval biomes for any world coordinate.
 */
export function biomeAt(x: number, z: number): BiomeId {
  const dist = Math.hypot(x, z);
  if (dist < 36) return 'meadowlands';

  const riverCenterZ = 44 + Math.sin(x * 0.045) * 11;
  if (Math.abs(z - riverCenterZ) < 16 && z > 20) return 'river_valley';

  if (z < -42 && x > 22) return 'iron_foothills';
  if (z < -40) return 'pine_highlands';
  if (x < -46 && z > 24) return 'salt_cliffs';
  if (x < -42) return 'mistwood';
  if (x > 40) return 'golden_plains';
  return 'meadowlands';
}

/**
 * Checks whether (x, z) lies on the packed dirt road radiating out from the estate.
 */
export function roadFactorAt(x: number, z: number): number {
  // Main north-south king's road curving gently through x ~ 0..6
  const nsCenter = Math.sin(z * 0.035) * 5.2;
  const dNS = Math.abs(x - nsCenter);

  // East-west manor lane curving near z ~ -1
  const ewCenter = -1.5 + Math.cos(x * 0.04) * 3.5;
  const dEW = Math.abs(z - ewCenter);

  const roadHalfWidth = 2.6;
  const fNS = Math.max(0, 1 - dNS / roadHalfWidth);
  const fEW = Math.max(0, 1 - dEW / roadHalfWidth);
  return Math.max(fNS, fEW);
}

/**
 * Compute surface normal at (x, z) for aligning grounded props and hooves.
 */
export function groundNormalAt(x: number, z: number): [number, number, number] {
  const eps = 0.35;
  const hL = groundHeightAt(x - eps, z);
  const hR = groundHeightAt(x + eps, z);
  const hD = groundHeightAt(x, z - eps);
  const hU = groundHeightAt(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}
