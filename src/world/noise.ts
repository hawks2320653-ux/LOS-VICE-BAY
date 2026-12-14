export const TAU = Math.PI * 2;

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export class SeededRandom {
  private s: number;
  constructor(seed = 20240611) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s * 1664525 + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
}

export function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function vnoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  return lerp(
    lerp(hash2(xi, zi), hash2(xi + 1, zi), u),
    lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u),
    v,
  );
}

export function fbm(x: number, z: number, octaves = 4): number {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * freq, z * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

export function ridgedFbm(x: number, z: number, octaves = 4): number {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  for (let i = 0; i < octaves; i++) {
    const n = vnoise(x * freq, z * freq);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += amp * r * r;
    freq *= 2.1;
    amp *= 0.5;
  }
  return sum;
}

export const CITY_H = 4.2;
export const ROAD_XS = [-72, -24, 24] as const;
export const ROAD_ZS = [-72, -24, 24, 72] as const;
export const BRIDGE_ZS = [-24, 24] as const;
export const BRIDGE_X0 = 42;
export const BRIDGE_X1 = 98;

export const LAKE = { x: -124, z: 108, r: 28 };

export function riverX(z: number): number {
  return 68 + Math.sin((z + 190) * 0.025) * 11 + Math.cos(z * 0.04) * 3;
}

export function cityFlatFactor(x: number, z: number): number {
  // Smooth coastal plateau covering downtown & beach boulevard
  const fx = 1 - smoothstep(38, 60, Math.abs(x + 22));
  const fz = 1 - smoothstep(80, 108, Math.abs(z));
  return fx * fz;
}

export function baseH(x: number, z: number): number {
  const rolling = (fbm(x * 0.0105, z * 0.0105, 5) - 0.5) * 24;
  const micro = (fbm(x * 0.048 + 9.2, z * 0.048 - 4.1, 3) - 0.5) * 2.8;
  const detail = (vnoise(x * 0.16, z * 0.16) - 0.5) * 0.4;
  const distEdge = Math.max(Math.abs(x), Math.abs(z));
  const rimFactor = smoothstep(172, 238, distEdge);
  const mountain = rimFactor * (14 + ridgedFbm(x * 0.018 + 3.1, z * 0.018 + 7.4, 4) * 36);
  const wild = rolling + micro + detail + 3.2 + mountain;
  return lerp(wild, CITY_H, cityFlatFactor(x, z));
}

export function terrainHeightAt(x: number, z: number): number {
  let h = baseH(x, z);
  const rc = Math.max(0, 1 - Math.abs(x - riverX(z)) / 10.2);
  h -= 4.2 * rc * rc * (3 - 2 * rc);
  const lc = Math.max(0, 1 - Math.hypot(x - LAKE.x, z - LAKE.z) / LAKE.r);
  h -= 7.4 * lc * lc * (3 - 2 * lc);
  return h;
}

export function onBridge(x: number, z: number): boolean {
  if (x < BRIDGE_X0 || x > BRIDGE_X1) return false;
  return BRIDGE_ZS.some((bz) => Math.abs(z - bz) < 5.4);
}

export function bridgeHeightAt(x: number, z: number): number | null {
  if (!onBridge(x, z)) return null;
  const t = clamp((x - BRIDGE_X0) / (BRIDGE_X1 - BRIDGE_X0), 0, 1);
  return CITY_H + Math.sin(t * Math.PI) * 2.4;
}

// Stunt jump ramps in the city/coast
export interface StuntRampDef {
  x: number;
  z: number;
  yaw: number; // travel direction angle
  length: number;
  width: number;
  height: number;
}

export const STUNT_RAMPS: StuntRampDef[] = [
  { x: -24, z: -4, yaw: 0, length: 9.5, width: 5.4, height: 2.35 },
  { x: 24, z: 46, yaw: Math.PI, length: 9.5, width: 5.4, height: 2.45 },
  { x: -48, z: 72, yaw: -Math.PI / 2, length: 9.0, width: 5.2, height: 2.3 },
];

export function rampHeightAt(x: number, z: number): number | null {
  for (const r of STUNT_RAMPS) {
    const dx = x - r.x;
    const dz = z - r.z;
    const fx = -Math.sin(r.yaw);
    const fz = -Math.cos(r.yaw);
    const rx = Math.cos(r.yaw);
    const rz = -Math.sin(r.yaw);
    const along = dx * fx + dz * fz;
    const across = dx * rx + dz * rz;
    if (Math.abs(across) <= r.width * 0.5 && along >= -r.length * 0.5 && along <= r.length * 0.5) {
      const t = (along + r.length * 0.5) / r.length;
      return CITY_H + t * r.height;
    }
  }
  return null;
}

export function heightAt(x: number, z: number): number {
  const rampH = rampHeightAt(x, z);
  const brH = bridgeHeightAt(x, z);
  const groundH = terrainHeightAt(x, z);
  let h = groundH;
  if (brH !== null) h = Math.max(h, brH);
  if (rampH !== null) h = Math.max(h, rampH);
  return h;
}

export const LV = baseH(LAKE.x, LAKE.z) - 2.6;

export function isOnRoad(x: number, z: number): boolean {
  if (onBridge(x, z)) return true;
  if (x < -82 || x > 38 || z < -82 || z > 82) return false;
  for (const rx of ROAD_XS) {
    if (Math.abs(x - rx) < 5.2) return true;
  }
  for (const rz of ROAD_ZS) {
    if (Math.abs(z - rz) < 5.2) return true;
  }
  return false;
}

export function isInCityDistrict(x: number, z: number): boolean {
  return x >= -88 && x <= 42 && z >= -88 && z <= 88;
}

export function nearWater(x: number, z: number): boolean {
  if (onBridge(x, z)) return false;
  const onRiver = Math.abs(x - riverX(z)) < 4.6;
  const inLake = Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.15 && terrainHeightAt(x, z) < LV + 0.55;
  return onRiver || inLake;
}

export function waterDistance(x: number, z: number): number {
  const dRiver = Math.abs(x - riverX(z));
  const dLake = Math.max(0, Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r * 0.85);
  return Math.min(dRiver, dLake);
}
