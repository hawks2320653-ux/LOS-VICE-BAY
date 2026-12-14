import * as THREE from 'three';
import { fbm, hash2, vnoise, clamp } from './noise';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function heightToNormalTexture(
  heights: Float32Array,
  size: number,
  strength: number,
  repeat: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = at(x - 1, y);
      const hR = at(x + 1, y);
      const hD = at(x, y - 1);
      const hU = at(x, y + 1);
      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function tileableNoise(x: number, y: number, size: number, scale: number, seedOffset: number): number {
  const nx = Math.cos((x / size) * Math.PI * 2) * scale + seedOffset;
  const ny = Math.sin((x / size) * Math.PI * 2) * scale + seedOffset;
  const nz = Math.cos((y / size) * Math.PI * 2) * scale + seedOffset * 0.7;
  const nw = Math.sin((y / size) * Math.PI * 2) * scale + seedOffset * 1.3;
  return (fbm(nx + nz * 0.5, ny + nw * 0.5, 4) + vnoise(nx * 2.1, nw * 2.1) * 0.4) / 1.4;
}

export function createGrassTextures(repeat: number, maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = tileableNoise(x, y, size, 2.5, 11.3);
      const n2 = tileableNoise(x, y, size, 7.0, 41.7);
      const grain = Math.sin(x * 0.8 + n2 * 6) * 0.5 + 0.5;
      const h = n1 * 0.55 + n2 * 0.3 + grain * 0.15;
      heights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const r = clamp(Math.round(78 + h * 52 + n2 * 18), 0, 255);
      const g = clamp(Math.round(108 + h * 58 + grain * 14), 0, 255);
      const b = clamp(Math.round(52 + h * 30), 0, 255);
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  for (let i = 0; i < 1400; i++) {
    const px = Math.random() * size;
    const py = Math.random() * size;
    const shade = Math.random() > 0.4 ? 'rgba(130,158,74,0.22)' : 'rgba(42,60,28,0.22)';
    ctx.strokeStyle = shade;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + (Math.random() - 0.5) * 4, py - 3 - Math.random() * 6);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(repeat, repeat);
  map.anisotropy = maxAnisotropy;

  const normalMap = heightToNormalTexture(heights, size, 3.8, repeat, maxAnisotropy);
  return { map, normalMap };
}

export function createAsphaltTextures(repeatX: number, repeatY: number, maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grit = vnoise(x * 0.72, y * 0.72);
      const patch = tileableNoise(x, y, size, 3.2, 62.5);
      // Subtle lane tire-track polishing
      const u = x / size;
      const track = Math.exp(-Math.pow((u - 0.28) * 11, 2)) + Math.exp(-Math.pow((u - 0.72) * 11, 2));
      const h = clamp(0.45 + grit * 0.35 + (patch - 0.5) * 0.25, 0, 1);
      heights[y * size + x] = h;

      const base = 36 + grit * 20 + patch * 12 - track * 7;
      const idx = (y * size + x) * 4;
      img.data[idx] = clamp(Math.round(base), 0, 255);
      img.data[idx + 1] = clamp(Math.round(base + 1), 0, 255);
      img.data[idx + 2] = clamp(Math.round(base + 4), 0, 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Double yellow center line & crisp white shoulder stripes
  ctx.fillStyle = '#d49d2a';
  ctx.fillRect(size * 0.478, 0, size * 0.016, size);
  ctx.fillRect(size * 0.506, 0, size * 0.016, size);
  ctx.fillStyle = 'rgba(232, 236, 240, 0.75)';
  ctx.fillRect(size * 0.04, 0, size * 0.02, size);
  ctx.fillRect(size * 0.94, 0, size * 0.02, size);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAnisotropy;

  const normalMap = heightToNormalTexture(heights, size, 3.4, 1, maxAnisotropy);
  normalMap.repeat.set(repeatX, repeatY);
  return { map, normalMap };
}

export function createSidewalkTextures(repeatX: number, repeatY: number, maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = tileableNoise(x, y, size, 3.5, 19.8);
      const gx = x % 64;
      const gy = y % 64;
      const seam = gx < 2 || gy < 2 ? -0.35 : 0;
      const h = clamp(0.6 + (n - 0.5) * 0.2 + seam, 0, 1);
      heights[y * size + x] = h;

      const c = 148 + n * 28 + seam * 60;
      const idx = (y * size + x) * 4;
      img.data[idx] = clamp(Math.round(c + 4), 0, 255);
      img.data[idx + 1] = clamp(Math.round(c + 2), 0, 255);
      img.data[idx + 2] = clamp(Math.round(c - 4), 0, 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAnisotropy;

  const normalMap = heightToNormalTexture(heights, size, 2.8, 1, maxAnisotropy);
  normalMap.repeat.set(repeatX, repeatY);
  return { map, normalMap };
}

export function createBuildingFacadeTexture(
  wallHex: string,
  litColor: string,
  maxAnisotropy: number,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const [emCanvas, emCtx] = makeCanvas(size);

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, size, size);
  emCtx.fillStyle = '#000000';
  emCtx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 12;
  const cw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = hash2(c * 13.7 + r * 5.3, r * 29.1) > 0.42;
      const x = c * cw + 4;
      const y = r * rh + 4;
      const w = cw - 8;
      const h = rh - 7;
      ctx.fillStyle = lit ? '#6e94aa' : '#1b2833';
      ctx.fillRect(x, y, w, h);

      if (lit) {
        emCtx.fillStyle = litColor;
        emCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
      }
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

export function createRockTextures(repeat: number, maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = tileableNoise(x, y, size, 2.0, 23.4);
      const n2 = tileableNoise(x, y, size, 6.5, 79.1);
      const crack = Math.abs(n2 - 0.5) < 0.045 ? -0.25 : 0;
      const h = clamp(n1 * 0.65 + n2 * 0.35 + crack, 0, 1);
      heights[y * size + x] = h;

      const base = 95 + h * 75;
      const idx = (y * size + x) * 4;
      img.data[idx] = clamp(Math.round(base + 5), 0, 255);
      img.data[idx + 1] = clamp(Math.round(base + 3), 0, 255);
      img.data[idx + 2] = clamp(Math.round(base - 4), 0, 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(repeat, repeat);
  map.anisotropy = maxAnisotropy;

  const normalMap = heightToNormalTexture(heights, size, 5.2, repeat, maxAnisotropy);
  return { map, normalMap };
}

export function createBarkTextures(repeatX: number, repeatY: number, maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const furrow = Math.sin((x / size) * Math.PI * 20 + vnoise(x * 0.08, y * 0.03) * 4.5);
      const grain = tileableNoise(x, y, size, 4.0, 5.5);
      const h = clamp(0.5 + furrow * 0.32 + (grain - 0.5) * 0.35, 0, 1);
      heights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      img.data[idx] = clamp(Math.round(68 + h * 54), 0, 255);
      img.data[idx + 1] = clamp(Math.round(50 + h * 40), 0, 255);
      img.data[idx + 2] = clamp(Math.round(37 + h * 28), 0, 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAnisotropy;

  const normalMap = heightToNormalTexture(heights, size, 4.6, 1, maxAnisotropy);
  normalMap.repeat.set(repeatX, repeatY);
  return { map, normalMap };
}

export function createTimberTextures(maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const plank = Math.floor((y / size) * 6);
      const seam = ((y / size) * 6) % 1;
      const seamDip = seam < 0.06 || seam > 0.94 ? -0.35 : 0;
      const grain = Math.sin((y + plank * 19) * 0.4 + vnoise(x * 0.05, y * 0.25) * 5);
      const h = clamp(0.55 + grain * 0.16 + seamDip + (vnoise(x * 0.15, y * 0.15) - 0.5) * 0.2, 0, 1);
      heights[y * size + x] = h;

      const tint = 0.92 + (plank % 3) * 0.05;
      const idx = (y * size + x) * 4;
      img.data[idx] = clamp(Math.round((88 + h * 55) * tint), 0, 255);
      img.data[idx + 1] = clamp(Math.round((64 + h * 40) * tint), 0, 255);
      img.data[idx + 2] = clamp(Math.round((43 + h * 26) * tint), 0, 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const normalMap = heightToNormalTexture(heights, size, 4.0, 1, maxAnisotropy);
  return { map, normalMap };
}

export function createWaterNormalTexture(repeat: number, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const w1 = Math.sin(u * 2 + v * 3) * 0.35;
      const w2 = Math.cos(u * 5 - v * 2) * 0.25;
      const w3 = Math.sin(u * 8 + v * 7) * 0.15;
      const n = tileableNoise(x, y, size, 3.0, 91.2) * 0.25;
      heights[y * size + x] = 0.5 + (w1 + w2 + w3) * 0.35 + n * 0.25;
    }
  }
  return heightToNormalTexture(heights, size, 3.2, repeat, maxAnisotropy);
}

export function createCloudTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.42, 'rgba(246,249,252,0.58)');
  grad.addColorStop(0.76, 'rgba(235,241,246,0.18)');
  grad.addColorStop(1, 'rgba(235,241,246,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
