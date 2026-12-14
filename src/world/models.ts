import * as THREE from 'three';
import { vnoise } from './noise';
import type { PBRTextureSet } from './textures';

export interface AnimalRig {
  group: THREE.Group;
  legs: THREE.Group[];
  headGroup: THREE.Group;
  tail: THREE.Object3D;
  eyeMat?: THREE.MeshStandardMaterial;
}

export interface HumanRig {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  torso: THREE.Group;
}

export type PlayerRig = HumanRig;

export interface CampfireRig {
  group: THREE.Group;
  flames: THREE.Mesh[];
  embers: THREE.Mesh;
  light: THREE.PointLight;
}

export interface GunRig {
  group: THREE.Group;
  muzzleFlash: THREE.Group;
  muzzleLight: THREE.PointLight;
}

export type RifleRig = GunRig;

export type VehicleKind = 'supercar' | 'pickup' | 'sedan' | 'police';

export interface CarRig {
  kind: VehicleKind;
  name: string;
  wheelRadius: number;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  wheelPivots: THREE.Group[];
  wheelSpinners: THREE.Group[];
  headLights: THREE.SpotLight[];
  headLensMat: THREE.MeshStandardMaterial;
  tailLensMat: THREE.MeshStandardMaterial;
  paintMat: THREE.MeshPhysicalMaterial;
  sirenRedMat?: THREE.MeshStandardMaterial;
  sirenBlueMat?: THREE.MeshStandardMaterial;
}

export function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const bladeCount = 5;
  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.35;
    const ox = Math.cos(angle) * 0.08;
    const oz = Math.sin(angle) * 0.08;
    const lean = 0.16 + (b % 3) * 0.08;
    const height = 0.62 + (b % 2) * 0.22;
    const halfW = 0.045;
    const segs = 3;

    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const perpX = -dirZ;
    const perpZ = dirX;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = halfW * (1 - t * 0.92);
      const y = t * height;
      const bend = t * t * lean;
      const cx = ox + dirX * bend;
      const cz = oz + dirZ * bend;

      positions.push(cx - perpX * w, y, cz - perpZ * w);
      positions.push(cx + perpX * w, y, cz + perpZ * w);

      const nx = dirX * 0.3;
      const ny = 0.92;
      const nz = dirZ * 0.3;
      normals.push(nx, ny, nz, nx, ny, nz);

      const shade = 0.38 + t * 0.68;
      colors.push(shade * 0.92, shade, shade * 0.82);
      colors.push(shade * 0.92, shade, shade * 0.82);
    }

    for (let s = 0; s < segs; s++) {
      const a = vertOffset + s * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    vertOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createPineBoughGeometry(): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1, 1, 11, 4, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.01) {
      const ang = Math.atan2(z, x);
      const lobe = 1 + Math.sin(ang * 5) * 0.16 + (vnoise(x * 3.1 + y * 2, z * 3.1) - 0.5) * 0.25;
      const droop = -r * r * 0.18 * (1 - y);
      pos.setXYZ(i, x * lobe, y + droop, z * lobe);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function createBroadCrownGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = vnoise(x * 2.2 + 4.3, z * 2.2 + y * 1.9);
    const scale = 0.84 + n * 0.36;
    pos.setXYZ(i, x * scale, y * (0.78 + n * 0.28), z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createPalmCanopyGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const fronds = 9;
  for (let f = 0; f < fronds; f++) {
    const angle = (f / fronds) * Math.PI * 2 + (f % 2) * 0.18;
    const len = 3.1 + (f % 3) * 0.35;
    const lift = 0.72 + (f % 2) * 0.32;
    const segs = 6;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const perpX = -dirZ;
    const perpZ = dirX;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const dist = t * len;
      const y = lift * Math.sin(t * Math.PI * 0.72) - t * t * 1.15;
      const w = Math.sin(Math.pow(t, 0.7) * Math.PI) * 0.55 + 0.05;
      const cx = dirX * dist;
      const cz = dirZ * dist;

      positions.push(cx - perpX * w, y - w * 0.22, cz - perpZ * w);
      positions.push(cx, y + 0.08, cz);
      positions.push(cx + perpX * w, y - w * 0.22, cz + perpZ * w);

      for (let k = 0; k < 3; k++) {
        normals.push(0, 1, 0);
        const shade = 0.65 + (1 - Math.abs(t - 0.5)) * 0.38;
        colors.push(0.24 * shade, 0.54 * shade, 0.22 * shade);
      }
    }

    for (let s = 0; s < segs; s++) {
      const a = vertOffset + s * 3;
      const b = a + 3;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
      indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
    }
    vertOffset += (segs + 1) * 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createRockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = vnoise(x * 2.4 + 10.1, z * 2.4 + y * 1.8);
    const n2 = vnoise(x * 5.2 - 3.7, y * 5.2 + z * 3.1);
    const d = 0.78 + n1 * 0.34 + n2 * 0.12;
    const ny = y < -0.35 ? y * 0.72 : y * d;
    pos.setXYZ(i, x * d, ny, z * d);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const up = Math.max(0, nrm.getY(i));
    const moss = up > 0.58 ? (up - 0.58) * 1.4 : 0;
    const shade = 0.72 + Math.max(0, pos.getY(i)) * 0.22;
    col[i * 3] = shade * (1 - moss * 0.32);
    col[i * 3 + 1] = shade * (1 + moss * 0.08);
    col[i * 3 + 2] = shade * (1 - moss * 0.42);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function createCityBuildingGroup(
  width: number,
  depth: number,
  height: number,
  wallHex: number,
  neonHex: number,
  facadeTex: { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture },
  rockTex: PBRTextureSet,
): { group: THREE.Group; windowMat: THREE.MeshStandardMaterial; neonMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x3b4046,
    map: rockTex.map,
    normalMap: rockTex.normalMap,
    roughness: 0.85,
  });

  const wallMap = facadeTex.map.clone();
  wallMap.needsUpdate = true;
  wallMap.repeat.set(Math.max(1, Math.round(width / 6)), Math.max(1, Math.round(height / 10)));

  const emMap = facadeTex.emissiveMap.clone();
  emMap.needsUpdate = true;
  emMap.repeat.copy(wallMap.repeat);

  const windowMat = new THREE.MeshStandardMaterial({
    color: wallHex,
    map: wallMap,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: emMap,
    emissiveIntensity: 0.15,
    roughness: 0.28,
    metalness: 0.45,
  });

  const neonMat = new THREE.MeshStandardMaterial({
    color: neonHex,
    emissive: new THREE.Color(neonHex),
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1c2228,
    roughness: 0.5,
    metalness: 0.55,
  });

  // Ground-floor podium / storefront lobby
  const lobbyH = 4.2;
  const lobby = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, lobbyH, depth + 0.6), plinthMat);
  lobby.position.y = lobbyH * 0.5;
  lobby.castShadow = lobby.receiveShadow = true;
  group.add(lobby);

  // Storefront glass showcase band
  const shopGlass = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.72, 2.5, depth + 0.72),
    windowMat,
  );
  shopGlass.position.y = 1.65;
  group.add(shopGlass);

  // Vice neon perimeter marquee strip
  const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(width + 0.86, 0.28, depth + 0.86), neonMat);
  neonStrip.position.y = lobbyH + 0.14;
  group.add(neonStrip);

  // Main upper tower
  const upperH = height - lobbyH;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(width, upperH, depth), windowMat);
  tower.position.y = lobbyH + upperH * 0.5;
  tower.castShadow = tower.receiveShadow = true;
  group.add(tower);

  // Rooftop setback / parapet + HVAC + neon crown
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 0.65, depth + 0.3), trimMat);
  parapet.position.y = height + 0.3;
  parapet.castShadow = true;
  group.add(parapet);

  if (height > 20) {
    const crownNeon = new THREE.Mesh(new THREE.BoxGeometry(width + 0.38, 0.22, depth + 0.38), neonMat);
    crownNeon.position.y = height + 0.68;
    group.add(crownNeon);

    const penthouse = new THREE.Mesh(new THREE.BoxGeometry(width * 0.52, 2.8, depth * 0.52), trimMat);
    penthouse.position.y = height + 1.4;
    penthouse.castShadow = true;
    group.add(penthouse);
  } else {
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(width * 0.32, 1.1, depth * 0.28), plinthMat);
    hvac.position.set(width * 0.16, height + 0.8, -depth * 0.15);
    group.add(hvac);
  }

  return { group, windowMat, neonMat };
}

export function createPayNSprayArch(neonMatCyan: THREE.MeshStandardMaterial, neonMatPink: THREE.MeshStandardMaterial): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x242b33, roughness: 0.55, metalness: 0.65 });
  const pillarGeo = new THREE.BoxGeometry(0.9, 5.4, 1.2);

  for (const sx of [-4.2, 4.2]) {
    const p = new THREE.Mesh(pillarGeo, steelMat);
    p.position.set(sx, 2.7, 0);
    p.castShadow = true;
    group.add(p);
  }
  const gantry = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.4, 1.5), steelMat);
  gantry.position.set(0, 5.6, 0);
  gantry.castShadow = true;
  group.add(gantry);

  const barTop = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.24, 1.65), neonMatPink);
  barTop.position.set(0, 6.38, 0);
  const barBot = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.24, 1.65), neonMatCyan);
  barBot.position.set(0, 4.86, 0);
  group.add(barTop, barBot);

  // Glowing floor bay guide strips
  for (const sx of [-2.4, 2.4]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 8.2), neonMatCyan);
    strip.position.set(sx, 0.04, 0);
    group.add(strip);
  }
  return group;
}

export function createStuntRampModel(): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-4.75, 0);
  shape.lineTo(4.75, 0);
  shape.lineTo(4.75, 2.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: 5.4, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-2.7, 0, 0);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.85, metalness: 0.2 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf5b324,
    emissive: new THREE.Color(0xd98212),
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });

  const wedge = new THREE.Mesh(geo, bodyMat);
  wedge.castShadow = wedge.receiveShadow = true;
  group.add(wedge);

  for (const sx of [-2.35, 2.35]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 9.6), stripeMat);
    rail.position.set(sx, 1.24, 0);
    rail.rotation.x = 0.243;
    group.add(rail);
  }
  return group;
}

export function createStreetLampModel(): { group: THREE.Group; bulbMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x22272c, metalness: 0.72, roughness: 0.42 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: new THREE.Color(0xffb86b),
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 6.2, 8), poleMat);
  pole.position.y = 3.1;
  pole.castShadow = true;
  group.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.75), poleMat);
  arm.position.set(0, 6.15, 0.8);
  group.add(arm);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.62), poleMat);
  head.position.set(0, 6.14, 1.55);
  group.add(head);

  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.46), bulbMat);
  bulb.position.set(0, 6.06, 1.55);
  group.add(bulb);

  return { group, bulbMat };
}

export function createCashBundleModel(): THREE.Group {
  const group = new THREE.Group();
  const billMat = new THREE.MeshStandardMaterial({
    color: 0x39a853,
    emissive: new THREE.Color(0x1e6b32),
    emissiveIntensity: 0.45,
    roughness: 0.55,
  });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf4e8c1, roughness: 0.5 });
  const stack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.24), billMat);
  stack.position.y = 0.25;
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.17, 0.25), bandMat);
  band.position.y = 0.25;
  group.add(stack, band);
  return group;
}

export function createCabinGroup(
  timberTex: PBRTextureSet,
  rockTex: PBRTextureSet,
): { group: THREE.Group; windowMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x797a73,
    map: rockTex.map,
    normalMap: rockTex.normalMap,
    roughness: 0.94,
  });
  const logMat = new THREE.MeshStandardMaterial({
    color: 0x8d6c4d,
    map: timberTex.map,
    normalMap: timberTex.normalMap,
    roughness: 0.88,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x4b3828,
    roughness: 0.86,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x383e36,
    map: rockTex.map,
    normalMap: rockTex.normalMap,
    roughness: 0.9,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x2a3338,
    emissive: new THREE.Color(0xffa448),
    emissiveIntensity: 0.15,
    roughness: 0.15,
    metalness: 0.25,
  });

  const foundation = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.75, 7.6), stoneMat);
  foundation.position.y = 0.35;
  foundation.castShadow = foundation.receiveShadow = true;
  group.add(foundation);

  const porch = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.3, 2.2), trimMat);
  porch.position.set(0, 0.55, 4.7);
  porch.castShadow = porch.receiveShadow = true;
  group.add(porch);

  const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 0.8), trimMat);
  step.position.set(0, 0.25, 6.0);
  step.castShadow = step.receiveShadow = true;
  group.add(step);

  const logGeoFB = new THREE.CylinderGeometry(0.24, 0.24, 8.6, 8);
  logGeoFB.rotateZ(Math.PI / 2);
  const logGeoLR = new THREE.CylinderGeometry(0.24, 0.24, 7.6, 8);
  logGeoLR.rotateX(Math.PI / 2);

  for (let i = 0; i < 9; i++) {
    const y = 0.9 + i * 0.44;
    const front = new THREE.Mesh(logGeoFB, logMat);
    front.position.set(0, y, 3.55);
    front.castShadow = front.receiveShadow = true;
    const back = front.clone();
    back.position.z = -3.55;
    group.add(front, back);

    const left = new THREE.Mesh(logGeoLR, logMat);
    left.position.set(-4.05, y + 0.2, 0);
    left.castShadow = left.receiveShadow = true;
    const right = left.clone();
    right.position.x = 4.05;
    group.add(left, right);
  }

  const core = new THREE.Mesh(new THREE.BoxGeometry(7.8, 4.1, 6.8), trimMat);
  core.position.y = 2.6;
  core.castShadow = core.receiveShadow = true;
  group.add(core);

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.7, 0.3), trimMat);
  doorFrame.position.set(0, 2.0, 3.62);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.45, 0.35), logMat);
  door.position.set(0, 1.9, 3.65);
  group.add(doorFrame, door);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-4.2, 0);
  gableShape.lineTo(4.2, 0);
  gableShape.lineTo(0, 2.8);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 7.4, bevelEnabled: false });
  gableGeo.translate(0, 4.6, -3.7);
  const gable = new THREE.Mesh(gableGeo, logMat);
  gable.castShadow = gable.receiveShadow = true;
  group.add(gable);

  const roofSlopeGeo = new THREE.BoxGeometry(5.5, 0.24, 8.8);
  const slopeAngle = Math.atan2(2.8, 4.2);
  const leftSlope = new THREE.Mesh(roofSlopeGeo, roofMat);
  leftSlope.position.set(-2.35, 5.95, 0);
  leftSlope.rotation.z = slopeAngle;
  leftSlope.castShadow = leftSlope.receiveShadow = true;
  const rightSlope = new THREE.Mesh(roofSlopeGeo, roofMat);
  rightSlope.position.set(2.35, 5.95, 0);
  rightSlope.rotation.z = -slopeAngle;
  rightSlope.castShadow = rightSlope.receiveShadow = true;
  group.add(leftSlope, rightSlope);

  const winSpecs: [number, number, number, number][] = [
    [-2.35, 2.6, 3.68, 0],
    [2.35, 2.6, 3.68, 0],
  ];
  for (const [wx, wy, wz, ry] of winSpecs) {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = ry;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.14, 0.18), trimMat);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.92, 0.2), windowMat);
    wg.add(frame, pane);
    group.add(wg);
  }

  return { group, windowMat };
}

export function createAnimal(kind: 'deer' | 'wolf', hasAntlers = true): AnimalRig {
  const group = new THREE.Group();
  const isDeer = kind === 'deer';
  const k = isDeer ? 1.0 : 0.82;

  const coatMat = new THREE.MeshStandardMaterial({
    color: isDeer ? 0x865936 : 0x5c5e63,
    roughness: 0.92,
  });
  const underMat = new THREE.MeshStandardMaterial({
    color: isDeer ? 0xcab89d : 0x8f9296,
    roughness: 0.95,
  });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x242220, roughness: 0.55 });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: isDeer ? 0x161210 : 0xd8a830,
    emissive: isDeer ? new THREE.Color(0x000000) : new THREE.Color(0xffb830),
    emissiveIntensity: isDeer ? 0 : 0.25,
    roughness: 0.12,
  });

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.34 * k, 0.65 * k, 6, 12), coatMat);
  chest.rotation.x = Math.PI / 2;
  chest.position.set(0, 1.08 * k, 0.15 * k);
  chest.scale.set(0.88, 1.05, 1.05);
  chest.castShadow = true;
  group.add(chest);

  const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.33 * k, 10, 8), coatMat);
  haunch.position.set(0, 1.07 * k, -0.38 * k);
  haunch.scale.set(0.88, 1.02, 1.15);
  haunch.castShadow = true;
  group.add(haunch);

  const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.24 * k, 0.55 * k, 5, 10), underMat);
  belly.rotation.x = Math.PI / 2;
  belly.position.set(0, 0.92 * k, 0);
  group.add(belly);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.24 * k, 0.56 * k);
  group.add(headGroup);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13 * k, 0.21 * k, isDeer ? 0.68 : 0.45, 9),
    coatMat,
  );
  neck.position.set(0, isDeer ? 0.28 : 0.12, isDeer ? 0.14 : 0.18);
  neck.rotation.x = isDeer ? 0.42 : 0.85;
  neck.castShadow = true;
  headGroup.add(neck);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.18 * k, 10, 8), coatMat);
  skull.position.set(0, isDeer ? 0.58 : 0.26, isDeer ? 0.34 : 0.42);
  skull.scale.set(0.88, 0.92, 1.25);
  skull.castShadow = true;
  headGroup.add(skull);

  const muzzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065 * k, 0.115 * k, isDeer ? 0.28 : 0.32, 8),
    isDeer ? coatMat : underMat,
  );
  muzzle.rotation.x = Math.PI / 2 + 0.15;
  muzzle.position.set(0, isDeer ? 0.52 : 0.22, isDeer ? 0.56 : 0.64);
  muzzle.castShadow = true;
  headGroup.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045 * k, 6, 6), hoofMat);
  nose.position.set(0, isDeer ? 0.5 : 0.2, isDeer ? 0.7 : 0.8);
  headGroup.add(nose);

  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032 * k, 6, 6), eyeMat);
    eye.position.set(sx * 0.115 * k, isDeer ? 0.61 : 0.3, isDeer ? 0.44 : 0.52);
    headGroup.add(eye);

    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055 * k, isDeer ? 0.2 : 0.16, 6), coatMat);
    ear.position.set(sx * 0.12 * k, isDeer ? 0.72 : 0.4, isDeer ? 0.26 : 0.32);
    ear.rotation.set(-0.2, 0, -sx * 0.45);
    headGroup.add(ear);
  }

  if (isDeer && hasAntlers) {
    const antlerMat = new THREE.MeshStandardMaterial({ color: 0xb9a88e, roughness: 0.7 });
    for (const sx of [-1, 1]) {
      const mainBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.026, 0.52, 6), antlerMat);
      mainBeam.position.set(sx * 0.1, 0.9, 0.28);
      mainBeam.rotation.set(-0.35, 0, -sx * 0.35);
      mainBeam.castShadow = true;
      headGroup.add(mainBeam);
    }
  }

  const tail = new THREE.Mesh(
    isDeer ? new THREE.ConeGeometry(0.08, 0.22, 6) : new THREE.CylinderGeometry(0.04, 0.08, 0.55, 7),
    isDeer ? underMat : coatMat,
  );
  tail.position.set(0, isDeer ? 1.12 : 0.98 * k, isDeer ? -0.7 : -0.78 * k);
  tail.rotation.x = isDeer ? -0.7 : 0.85;
  tail.castShadow = true;
  group.add(tail);

  const legSpecs: [number, number][] = [
    [-0.2, 0.42],
    [0.2, 0.42],
    [-0.2, -0.44],
    [0.2, -0.44],
  ];
  const legs = legSpecs.map(([lx, lz]) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx * k, 0.92 * k, lz * k);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * k, 0.06 * k, 0.48 * k, 7), coatMat);
    upper.position.y = -0.22 * k;
    upper.castShadow = true;
    legPivot.add(upper);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * k, 0.042 * k, 0.46 * k, 7), coatMat);
    shin.position.y = -0.66 * k;
    shin.castShadow = true;
    legPivot.add(shin);

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * k, 0.052 * k, 0.08 * k, 7), hoofMat);
    foot.position.y = -0.89 * k;
    legPivot.add(foot);

    group.add(legPivot);
    return legPivot;
  });

  return { group, legs, headGroup, tail, eyeMat };
}

export function createHumanRig(
  jacketHex: number,
  pantsHex: number,
  role: 'player' | 'npc' | 'cop' = 'npc',
): HumanRig {
  const group = new THREE.Group();
  const jacketMat = new THREE.MeshStandardMaterial({ color: jacketHex, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.88 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4a582, roughness: 0.72 });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: role === 'cop' ? 0x16181c : 0xe4e8eb,
    roughness: 0.55,
  });

  const torso = new THREE.Group();
  torso.position.y = 0.95;
  group.add(torso);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 5, 10), jacketMat);
  chest.position.y = 0.25;
  chest.scale.set(1.12, 1, 0.8);
  chest.castShadow = true;
  torso.add(chest);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 10, 8), skinMat);
  head.position.set(0, 0.72, 0);
  head.castShadow = true;
  torso.add(head);

  if (role === 'cop') {
    const capMat = new THREE.MeshStandardMaterial({ color: 0x172236, roughness: 0.65 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.14, 10), capMat);
    cap.position.set(0, 0.84, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.03, 0.14), shoeMat);
    visor.position.set(0, 0.79, -0.15);
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.09, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xe2c055, metalness: 0.9, roughness: 0.2 }),
    );
    badge.position.set(0.11, 0.34, -0.18);
    torso.add(cap, visor, badge);
  } else if (role === 'player') {
    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.08), shoeMat);
    shades.material = new THREE.MeshStandardMaterial({ color: 0x111418, metalness: 0.7, roughness: 0.15 });
    shades.position.set(0, 0.74, -0.14);
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.174, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      new THREE.MeshStandardMaterial({ color: 0x1c1714, roughness: 0.85 }),
    );
    hair.position.set(0, 0.74, 0.01);
    torso.add(shades, hair);
  } else {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.172, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.9 }),
    );
    hair.position.set(0, 0.74, 0.01);
    torso.add(hair);
  }

  const mkLimb = (x: number, y: number, w: number, len: number, mat: THREE.Material, hasShoe: boolean) => {
    const p = new THREE.Group();
    p.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(w, len, 4, 8), mat);
    m.position.y = -len * 0.55;
    m.castShadow = true;
    p.add(m);
    if (hasShoe) {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.22), shoeMat);
      shoe.position.set(0, -len - 0.06, -0.04);
      shoe.castShadow = true;
      p.add(shoe);
    }
    return p;
  };

  const leftLeg = mkLimb(-0.12, 0.85, 0.08, 0.65, pantsMat, true);
  const rightLeg = mkLimb(0.12, 0.85, 0.08, 0.65, pantsMat, true);
  const leftArm = mkLimb(-0.3, 1.38, 0.06, 0.5, jacketMat, false);
  const rightArm = mkLimb(0.3, 1.38, 0.06, 0.5, jacketMat, false);
  group.add(leftLeg, rightLeg, leftArm, rightArm);

  return { group, leftLeg, rightLeg, leftArm, rightArm, torso };
}

export function createPlayerBody(): PlayerRig {
  return createHumanRig(0x1f262e, 0x2a3c52, 'player');
}

function attachMuzzleFlash(group: THREE.Group, zPos: number, scale = 1): { muzzleFlash: THREE.Group; muzzleLight: THREE.PointLight } {
  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.set(0, 0.025, zPos);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffc855,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  for (let i = 0; i < 4; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.042 * scale, 0.2 * scale, 5), flashMat);
    cone.rotation.x = -Math.PI / 2;
    cone.rotation.z = (i * Math.PI) / 4;
    cone.position.z = -0.08 * scale;
    muzzleFlash.add(cone);
  }
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffb448, 0, 12, 1.5);
  muzzleLight.position.set(0, 0.04, zPos - 0.04);
  group.add(muzzleLight);
  return { muzzleFlash, muzzleLight };
}

export function createPistolModel(): GunRig {
  const group = new THREE.Group();
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.78 });
  const slideMat = new THREE.MeshStandardMaterial({ color: 0x3b4249, metalness: 0.88, roughness: 0.22 });

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.055), gripMat);
  grip.position.set(0, -0.045, 0.035);
  grip.rotation.x = 0.24;
  group.add(grip);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.028, 0.22), gripMat);
  frame.position.set(0, 0.01, -0.04);
  group.add(frame);

  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.042, 0.24), slideMat);
  slide.position.set(0, 0.038, -0.04);
  group.add(slide);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.04, 8), slideMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.034, -0.17);
  group.add(barrel);

  const { muzzleFlash, muzzleLight } = attachMuzzleFlash(group, -0.19, 0.72);
  group.position.set(0.24, -0.22, -0.42);
  return { group, muzzleFlash, muzzleLight };
}

export function createAssaultRifleModel(): GunRig {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1b1e22, metalness: 0.65, roughness: 0.42 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c3238, metalness: 0.88, roughness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x453b2f, roughness: 0.65 });

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.11, 0.25), accentMat);
  stock.position.set(0, -0.018, 0.2);
  group.add(stock);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.072, 0.26), bodyMat);
  receiver.position.set(0, 0.015, -0.02);
  group.add(receiver);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.045), bodyMat);
  grip.position.set(0, -0.055, 0.06);
  grip.rotation.x = 0.28;
  group.add(grip);

  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.15, 0.06), steelMat);
  mag.position.set(0, -0.08, -0.05);
  mag.rotation.x = -0.18;
  group.add(mag);

  const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.056, 0.28), bodyMat);
  handguard.position.set(0, 0.02, -0.27);
  group.add(handguard);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.26, 8), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025, -0.5);
  group.add(barrel);

  const holoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.038, 0.065), bodyMat);
  holoFrame.position.set(0, 0.068, -0.02);
  const holoDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.005, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
  );
  holoDot.position.set(0, 0.07, -0.02);
  group.add(holoFrame, holoDot);

  const { muzzleFlash, muzzleLight } = attachMuzzleFlash(group, -0.64, 0.95);
  group.position.set(0.26, -0.22, -0.42);
  return { group, muzzleFlash, muzzleLight };
}

export function createRifleModel(timberTex: PBRTextureSet): RifleRig {
  const group = new THREE.Group();

  const walnutMat = new THREE.MeshStandardMaterial({
    color: 0x5c3620,
    map: timberTex.map,
    normalMap: timberTex.normalMap,
    roughness: 0.56,
    metalness: 0.05,
  });
  const bluedSteelMat = new THREE.MeshStandardMaterial({ color: 0x262b30, metalness: 0.88, roughness: 0.24 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x181b1f, metalness: 0.72, roughness: 0.42 });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x2b5c7a,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    reflectivity: 0.95,
  });

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.115, 0.36), walnutMat);
  stock.position.set(0, -0.028, 0.24);
  stock.rotation.x = 0.08;
  group.add(stock);

  const forend = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.055, 0.44), walnutMat);
  forend.position.set(0, -0.015, -0.18);
  group.add(forend);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.065, 0.22), bluedSteelMat);
  receiver.position.set(0, 0.02, -0.02);
  group.add(receiver);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.017, 0.78, 10), bluedSteelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.028, -0.51);
  group.add(barrel);

  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.016, 0.055, 10), darkMetalMat);
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.set(0, 0.028, -0.9);
  group.add(muzzleBrake);

  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.28, 12), darkMetalMat);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.076, -0.02);
  group.add(scopeTube);

  const rearLens = new THREE.Mesh(new THREE.CircleGeometry(0.021, 12), lensMat);
  rearLens.position.set(0, 0.076, 0.13);
  group.add(rearLens);

  const { muzzleFlash, muzzleLight } = attachMuzzleFlash(group, -0.94, 1.05);
  group.position.set(0.28, -0.24, -0.45);
  return { group, muzzleFlash, muzzleLight };
}

export function createVehicleModel(
  kind: VehicleKind,
  colorHex: number,
  timberTex?: PBRTextureSet,
): CarRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const isPolice = kind === 'police';
  const isSuper = kind === 'supercar';
  const isPickup = kind === 'pickup';
  const wheelRadius = isPickup ? 0.45 : 0.36;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: isPolice ? 0x16191e : colorHex,
    roughness: 0.22,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });
  const whiteDoorMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f4f7,
    roughness: 0.24,
    metalness: 0.25,
    clearcoat: 0.9,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.7, metalness: 0.35 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc8cfd6, metalness: 0.92, roughness: 0.16 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9, metalness: 0.05 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x121d24,
    roughness: 0.06,
    metalness: 0.15,
    transparent: true,
    opacity: 0.66,
    clearcoat: 1.0,
  });
  const headLensMat = new THREE.MeshStandardMaterial({
    color: 0xf6f8ef,
    emissive: new THREE.Color(0xfff1cc),
    emissiveIntensity: 0.4,
    roughness: 0.15,
  });
  const tailLensMat = new THREE.MeshStandardMaterial({
    color: 0x7a1616,
    emissive: new THREE.Color(0xff2211),
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });

  let sirenRedMat: THREE.MeshStandardMaterial | undefined;
  let sirenBlueMat: THREE.MeshStandardMaterial | undefined;

  if (isSuper) {
    // Low-slung GTA Banshee / Cheetah Sports Supercar
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.2, 4.45), trimMat);
    chassis.position.set(0, 0.38, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.42, 4.4), paintMat);
    body.position.set(0, 0.66, 0);
    body.castShadow = body.receiveShadow = true;
    bodyGroup.add(body);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 1.65), paintMat);
    hood.position.set(0, 0.86, -1.25);
    hood.rotation.x = 0.09;
    hood.castShadow = true;
    bodyGroup.add(hood);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.46, 1.8), glassMat);
    canopy.position.set(0, 1.04, 0.05);
    bodyGroup.add(canopy);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.1, 1.15), paintMat);
    roof.position.set(0, 1.28, 0.15);
    roof.castShadow = true;
    bodyGroup.add(roof);

    // Carbon rear GT wing
    for (const sx of [-0.62, 0.62]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.18), trimMat);
      strut.position.set(sx, 0.98, 1.98);
      bodyGroup.add(strut);
    }
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.07, 0.32), trimMat);
    spoiler.position.set(0, 1.14, 2.02);
    spoiler.rotation.x = -0.1;
    spoiler.castShadow = true;
    bodyGroup.add(spoiler);

    // Twin chrome exhausts
    for (const sx of [-0.5, 0.5]) {
      const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), chromeMat);
      ex.rotation.x = Math.PI / 2;
      ex.position.set(sx, 0.42, 2.22);
      bodyGroup.add(ex);
    }
  } else if (isPickup) {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.24, 4.4), trimMat);
    chassis.position.set(0, 0.56, 0);
    chassis.castShadow = true;
    bodyGroup.add(chassis);

    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.52, 4.46), paintMat);
    lowerBody.position.set(0, 0.9, 0);
    lowerBody.castShadow = lowerBody.receiveShadow = true;
    bodyGroup.add(lowerBody);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.26, 1.48), paintMat);
    hood.position.set(0, 1.24, -1.46);
    hood.rotation.x = 0.05;
    bodyGroup.add(hood);

    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.14, 1.65), paintMat);
    cabRoof.position.set(0, 1.94, -0.08);
    cabRoof.castShadow = true;
    bodyGroup.add(cabRoof);

    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.62, 1.32), glassMat);
    cabGlass.position.set(0, 1.56, -0.05);
    bodyGroup.add(cabGlass);

    const bullBar = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.045, 6, 14, Math.PI), chromeMat);
    bullBar.position.set(0, 0.78, -2.35);
    bodyGroup.add(bullBar);

    if (timberTex) {
      const cargoCrate = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.46, 0.65),
        new THREE.MeshStandardMaterial({
          color: 0x7c5f41,
          map: timberTex.map,
          normalMap: timberTex.normalMap,
          roughness: 0.86,
        }),
      );
      cargoCrate.position.set(-0.32, 1.38, 1.35);
      bodyGroup.add(cargoCrate);
    }
  } else {
    // Urban Sedan or Police Interceptor Cruiser
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.2, 4.35), trimMat);
    chassis.position.set(0, 0.4, 0);
    bodyGroup.add(chassis);

    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.5, 4.38), paintMat);
    lowerBody.position.set(0, 0.74, 0);
    lowerBody.castShadow = lowerBody.receiveShadow = true;
    bodyGroup.add(lowerBody);

    if (isPolice) {
      // Classic black-and-white police doors + white roof
      const doors = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.48, 1.8), whiteDoorMat);
      doors.position.set(0, 0.75, -0.05);
      bodyGroup.add(doors);

      const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.36, 0.16), trimMat);
      pushBar.position.set(0, 0.68, -2.28);
      bodyGroup.add(pushBar);

      sirenRedMat = new THREE.MeshStandardMaterial({
        color: 0xff2233,
        emissive: new THREE.Color(0xff1e2d),
        emissiveIntensity: 0.3,
        roughness: 0.15,
      });
      sirenBlueMat = new THREE.MeshStandardMaterial({
        color: 0x2277ff,
        emissive: new THREE.Color(0x1f6fff),
        emissiveIntensity: 0.3,
        roughness: 0.15,
      });

      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 0.28), trimMat);
      barBase.position.set(0, 1.48, -0.05);
      const redPod = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.24), sirenRedMat);
      redPod.position.set(-0.32, 1.56, -0.05);
      const bluePod = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.24), sirenBlueMat);
      bluePod.position.set(0.32, 1.56, -0.05);
      bodyGroup.add(barBase, redPod, bluePod);
    }

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.5, 2.0), glassMat);
    cabin.position.set(0, 1.18, 0.05);
    bodyGroup.add(cabin);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.11, 1.5),
      isPolice ? whiteDoorMat : paintMat,
    );
    roof.position.set(0, 1.44, 0.05);
    roof.castShadow = true;
    bodyGroup.add(roof);
  }

  // Headlights & Taillights
  const frontZ = isPickup ? -2.23 : -2.2;
  const backZ = isPickup ? 2.23 : 2.19;
  const lightY = isSuper ? 0.68 : isPickup ? 1.0 : 0.78;
  const headLights: THREE.SpotLight[] = [];

  for (const sx of [-0.74, 0.74]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), headLensMat);
    hl.position.set(sx, lightY, frontZ);
    bodyGroup.add(hl);

    const spot = new THREE.SpotLight(0xfff0cc, 0, 56, Math.PI / 5, 0.55, 1.3);
    spot.position.set(sx, lightY + 0.05, frontZ - 0.05);
    const target = new THREE.Object3D();
    target.position.set(sx * 0.7, 0.1, -18);
    bodyGroup.add(target);
    spot.target = target;
    bodyGroup.add(spot);
    headLights.push(spot);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), tailLensMat);
    tl.position.set(sx, lightY, backZ);
    bodyGroup.add(tl);
  }

  // 4 Articulated Wheels
  const wheelPivots: THREE.Group[] = [];
  const wheelSpinners: THREE.Group[] = [];
  const trackX = isPickup ? 1.04 : 0.94;
  const wheelPos: [number, number, number][] = [
    [-trackX, wheelRadius, -1.42],
    [trackX, wheelRadius, -1.42],
    [-trackX, wheelRadius, 1.38],
    [trackX, wheelRadius, 1.38],
  ];

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.28, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.58, wheelRadius * 0.58, 0.3, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.32, 8);
  hubGeo.rotateZ(Math.PI / 2);

  for (const [wx, wy, wz] of wheelPos) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);
    const spinner = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, rubberMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    const hub = new THREE.Mesh(hubGeo, trimMat);
    spinner.add(tire, rim, hub);
    pivot.add(spinner);
    group.add(pivot);
    wheelPivots.push(pivot);
    wheelSpinners.push(spinner);
  }

  const name =
    kind === 'supercar'
      ? 'BANSHEE GT · Sports'
      : kind === 'pickup'
        ? 'SANDKING 4x4 · Off-Road'
        : kind === 'police'
          ? 'VCPD CRUISER · Emergency'
          : 'PREMIER · Sedan';

  return {
    kind,
    name,
    wheelRadius,
    group,
    bodyGroup,
    wheelPivots,
    wheelSpinners,
    headLights,
    headLensMat,
    tailLensMat,
    paintMat,
    sirenRedMat,
    sirenBlueMat,
  };
}

export function createAmmoCrateModel(timberTex: PBRTextureSet): THREE.Group {
  const group = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0x2c363e,
    map: timberTex.map,
    normalMap: timberTex.normalMap,
    roughness: 0.65,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xe69f28,
    emissive: new THREE.Color(0xc27710),
    emissiveIntensity: 0.45,
    metalness: 0.6,
    roughness: 0.3,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.44, 0.55), boxMat);
  base.position.y = 0.22;
  base.castShadow = base.receiveShadow = true;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.09, 0.59), boxMat);
  lid.position.y = 0.47;
  lid.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 0.57), accentMat);
  stripe.position.y = 0.34;
  group.add(base, lid, stripe);
  return group;
}
