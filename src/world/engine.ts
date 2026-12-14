import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BRIDGE_X0,
  BRIDGE_X1,
  BRIDGE_ZS,
  CITY_H,
  LAKE,
  LV,
  ROAD_XS,
  ROAD_ZS,
  STUNT_RAMPS,
  SeededRandom,
  TAU,
  baseH,
  bridgeHeightAt,
  clamp,
  heightAt,
  isInCityDistrict,
  isOnRoad,
  lerp,
  nearWater,
  riverX,
  terrainHeightAt,
  vnoise,
  waterDistance,
} from './noise';
import {
  createAsphaltTextures,
  createBarkTextures,
  createBuildingFacadeTexture,
  createCloudTexture,
  createGrassTextures,
  createParticleTexture,
  createRockTextures,
  createSidewalkTextures,
  createTimberTextures,
  createWaterNormalTexture,
} from './textures';
import {
  type AnimalRig,
  type CarRig,
  type GunRig,
  type HumanRig,
  type VehicleKind,
  createAmmoCrateModel,
  createAnimal,
  createAssaultRifleModel,
  createBroadCrownGeometry,
  createCashBundleModel,
  createCityBuildingGroup,
  createGrassTuftGeometry,
  createHumanRig,
  createPalmCanopyGeometry,
  createPayNSprayArch,
  createPineBoughGeometry,
  createPistolModel,
  createPlayerBody,
  createRifleModel,
  createRockGeometry,
  createStreetLampModel,
  createStuntRampModel,
  createVehicleModel,
} from './models';
import { WildernessAudio } from './audio';

export type WeaponSlot = 'fist' | 'pistol' | 'assault' | 'sniper';

export interface AmmoInventory {
  pistol: number;
  assault: number;
  sniper: number;
}

export interface RadarBlip {
  x: number;
  z: number;
  kind: 'car' | 'cop' | 'npc' | 'paynspray' | 'ammo' | 'ramp';
}

export interface HudSnapshot {
  hp: number;
  armor: number;
  st: number;
  cash: number;
  wanted: number;
  wantedBlink: boolean;
  weapon: WeaponSlot;
  ammo: AmmoInventory;
  aiming: boolean;
  driving: boolean;
  vehicleName: string;
  speedKmh: number;
  headlights: boolean;
  sirenOn: boolean;
  radioName: string;
  thirdPerson: boolean;
  day: number;
  timeStr: string;
  isNight: boolean;
  posX: number;
  posZ: number;
  yawDeg: number;
  districtName: string;
  promptText: string;
  objectiveText: string;
  isTouch: boolean;
  running: boolean;
  damageFlash: boolean;
  nightFactor: number;
  radarBlips: RadarBlip[];
}

export interface EngineCallbacks {
  onHud: (hud: HudSnapshot) => void;
  onToast: (msg: string) => void;
  onDead: (cashLost: number, wantedPeak: number, takedowns: number) => void;
  onContextLost: (lost: boolean) => void;
}

interface WorldObject {
  k: 'tree' | 'rock';
  x: number;
  z: number;
  y: number;
  r: number;
}

interface BuildingCollider {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

interface VehicleEntity {
  id: number;
  rig: CarRig;
  x: number;
  y: number;
  z: number;
  yv: number;
  yaw: number;
  speed: number;
  steer: number;
  pitch: number;
  roll: number;
  wheelSpin: number;
  lightsOn: boolean;
  sirenOn: boolean;
  aiMode: 'parked' | 'traffic' | 'police';
  aiDir: number; // 0=+Z, 1=-Z, 2=+X, 3=-X
  aiAxisCoord: number;
  hp: number;
  airTime: number;
}

interface HumanEntity {
  role: 'npc' | 'cop';
  rig: HumanRig;
  x: number;
  z: number;
  hp: number;
  tx: number;
  tz: number;
  t: number;
  ph: number;
  panicT: number;
  atkCd: number;
}

interface AnimalEntity {
  kind: 'deer';
  rig: AnimalRig;
  x: number;
  z: number;
  hp: number;
  tx: number;
  tz: number;
  t: number;
  sp: number;
  ph: number;
  fleeT: number;
}

interface CashDrop {
  x: number;
  z: number;
  amount: number;
  mesh: THREE.Group;
  life: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

const DAY_LEN = 480;
const VICE_CAR_COLORS = [0xe84a5f, 0x2694d4, 0xf2b729, 0x3ec7a7, 0xd9dde2, 0x7e4ae8, 0x242930];

export class OpenWorldEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private isTouch = false;
  private disposed = false;
  private frameId = 0;

  private audio = new WildernessAudio();
  private rng = new SeededRandom(20260526);

  // Atmosphere & city lights
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private skyMat!: THREE.ShaderMaterial;
  private sky!: THREE.Mesh;
  private stars!: THREE.Points;
  private clouds: THREE.Group[] = [];
  private buildingWindowMats: THREE.MeshStandardMaterial[] = [];
  private buildingNeonMats: THREE.MeshStandardMaterial[] = [];
  private streetBulbMats: THREE.MeshStandardMaterial[] = [];

  private windUniforms: Array<{ value: number }> = [];
  private waterUniforms: Array<{ value: number }> = [];

  // World & collisions
  private grid = new Map<number, WorldObject[]>();
  private buildings: BuildingCollider[] = [];
  private vehicles: VehicleEntity[] = [];
  private npcs: HumanEntity[] = [];
  private cops: HumanEntity[] = [];
  private deer: AnimalEntity[] = [];
  private cashDrops: CashDrop[] = [];
  private timberTex!: ReturnType<typeof createTimberTextures>;

  // Particles & tracers
  private particles: Particle[] = [];
  private particlePoints!: THREE.Points;
  private particlePosAttr!: THREE.BufferAttribute;
  private particleColAttr!: THREE.BufferAttribute;
  private tracerLine!: THREE.Line;
  private tracerMat!: THREE.LineBasicMaterial;
  private tracerPosAttr!: THREE.BufferAttribute;

  // Player & weapons
  private playerRig!: HumanRig;
  private pistolRig!: GunRig;
  private assaultRig!: GunRig;
  private sniperRig!: GunRig;

  private P = {
    x: -11,
    z: 9,
    y: 0,
    yv: 0,
    yaw: 0.45,
    pitch: 0.05,
    third: true,
    hp: 100,
    armor: 50,
    st: 100,
    run: false,
  };

  private cash = 500;
  private wanted = 0;
  private wantedPeak = 0;
  private wantedLoseT = 0;
  private takedowns = 0;
  private stuntDone = false;

  private weapon: WeaponSlot = 'assault';
  private ammo: AmmoInventory = { pistol: 64, assault: 150, sniper: 24 };
  private aiming = false;
  private firing = false;
  private activeCar: VehicleEntity | null = null;
  private wasThirdBeforeCar = true;

  private ammoCrate = { x: -12, z: -9, ready: true, t: 0 };
  private ammoCrateMesh!: THREE.Group;
  private payNSpray = { x: -48, z: -24, cooldown: 0 };

  private started = false;
  private dead = false;
  private locked = false;
  private dayT = 45; // Start at bright sunny morning/afternoon
  private dl = 1;
  private phase = 0;
  private atkCd = 0;
  private swing = 0;
  private muzzleFlashT = 0;
  private recoilKick = 0;
  private recoilPitch = 0;
  private tracerT = 0;
  private stepT = 0;
  private ttime = 0;
  private hudT = 0;
  private dmgFlashT = 0;
  private walkPhase = 0;
  private promptKind: 'none' | 'car' | 'ammo' = 'none';
  private promptCar: VehicleEntity | null = null;

  // Input
  private keys: Record<string, boolean> = {};
  private joy = { x: 0, y: 0 };
  private jumpQ = false;

  // GC-free helpers
  private readonly _dummy = new THREE.Object3D();
  private readonly _sd = new THREE.Vector3();
  private readonly _ldir = new THREE.Vector3();
  private readonly _targetVec = new THREE.Vector3();
  private readonly _camGoal = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _rayOrig = new THREE.Vector3();
  private readonly _muzzleWorld = new THREE.Vector3();
  private readonly _endPoint = new THREE.Vector3();
  private readonly _cNt = new THREE.Color(0x090b1d);
  private readonly _cDt = new THREE.Color(0x286bc4);
  private readonly _cNh = new THREE.Color(0x1f1936);
  private readonly _cDh = new THREE.Color(0xb9d6e8);
  private readonly _cDusk = new THREE.Color(0xf27d63); // Vice sunset coral/amber

  private clock = new THREE.Clock();
  private cleanupFns: Array<() => void> = [];

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isTouch = window.matchMedia('(pointer:coarse)').matches;
    this.detectSoftwareGl();
    this.initScene();
    this.buildTerrainAndWater();
    this.buildSky();
    this.buildCityAndScenery();
    this.buildParticles();
    this.buildActors();
    this.bindEvents();
    this.applyTime();
    this.emitHud();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.audio.startAmbienceLoop(() => ({ started: this.started, dl: this.dl }));
    this.startLoop();
  }

  private detectSoftwareGl(): void {
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) {
        this.isSoftwareGl = true;
        return;
      }
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      this.isSoftwareGl = false;
    }
  }

  private initScene(): void {
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isTouch,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.isTouch ? 1.5 : 2),
    );
    this.renderer.setSize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xadc7d6, 0.0028);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.52;
    pmrem.dispose();

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.1, 950);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.hemi = new THREE.HemisphereLight(0xd9efff, 0x3b482e, 0.95);
    this.sun = new THREE.DirectionalLight(0xffe6c0, 3.0);
    this.sun.castShadow = !this.isSoftwareGl;
    const shadowRes = this.isTouch ? 1024 : 2048;
    this.sun.shadow.mapSize.set(shadowRes, shadowRes);
    Object.assign(this.sun.shadow.camera, {
      left: -82,
      right: 82,
      top: 82,
      bottom: -82,
      near: 1,
      far: 400,
    });
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.hemi, this.sun, this.sun.target);
  }

  private buildTerrainAndWater(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const grassTex = createGrassTextures(84, maxAniso);
    const rockTex = createRockTextures(38, maxAniso);

    const groundMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: grassTex.map,
      normalMap: grassTex.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.95,
      metalness: 0.0,
    });

    groundMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRockMap = { value: rockTex.map };
      shader.uniforms.uLakeLv = { value: LV };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vWorldPos;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vWorldPos;
           uniform sampler2D uRockMap;
           uniform float uLakeLv;
           float hash21(vec2 p) {
             p = fract(p * vec2(123.34, 456.21));
             p += dot(p, p + 45.32);
             return fract(p.x * p.y);
           }
           float vNoise2(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             vec2 u = f * f * (3.0 - 2.0 * f);
             return mix(
               mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
               u.y
             );
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float macroA = vNoise2(vWorldPos.xz * 0.045);
           vec3 rockDetail = texture2D(uRockMap, vWorldPos.xz * 0.14).rgb;
           diffuseColor.rgb *= (0.88 + macroA * 0.22);
           float wetBand = 1.0 - smoothstep(uLakeLv - 0.5, uLakeLv + 0.85, vWorldPos.y);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.58 + rockDetail * 0.24, wetBand * 0.65);`,
        );
    };

    const SZ = 480;
    const SEG = 230;
    const geo = new THREE.PlaneGeometry(SZ, SZ, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, terrainHeightAt(pos.getX(i), pos.getZ(i)));
    }
    geo.computeVertexNormals();

    const nrm = geo.attributes.normal;
    const cForest = new THREE.Color(0x4b6e35);
    const cMeadow = new THREE.Color(0x748d46);
    const cUrbanPark = new THREE.Color(0x628044);
    const cRock = new THREE.Color(0x706e67);
    const cShore = new THREE.Color(0xc2b289); // warm coastal sand!
    const cPeak = new THREE.Color(0x8a8b87);
    const tc = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = pos.getY(i);
      const slope = 1 - nrm.getY(i);

      tc.copy(cForest).lerp(cMeadow, vnoise(x * 0.08, z * 0.08));
      if (isInCityDistrict(x, z)) {
        tc.lerp(cUrbanPark, 0.72);
      }
      if (slope > 0.08) tc.lerp(cRock, clamp((slope - 0.08) * 5.8, 0, 1));
      const wd = waterDistance(x, z);
      if (h < LV + 1.0 || wd < 6.4) {
        tc.lerp(cShore, clamp(1 - wd / 6.4, 0.3, 0.85));
      }
      if (h > 10.5) tc.lerp(cRock, clamp((h - 10.5) / 5.5, 0, 0.88));
      if (h > 22) tc.lerp(cPeak, clamp((h - 22) / 14, 0, 0.75));

      col[i * 3] = tc.r;
      col[i * 3 + 1] = tc.g;
      col[i * 3 + 2] = tc.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

    const land = new THREE.Mesh(geo, groundMat);
    land.receiveShadow = true;
    this.scene.add(land);

    // Coastal turquoise-teal water
    const waterNormal = createWaterNormalTexture(10, maxAniso);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a7280,
      roughness: 0.06,
      metalness: 0.1,
      ior: 1.333,
      reflectivity: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });

    waterMat.onBeforeCompile = (shader) => {
      const uTime = { value: 0 };
      this.waterUniforms.push(uTime);
      shader.uniforms.uWaterTime = uTime;
      shader.uniforms.uNormalTex = { value: waterNormal };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;
           varying vec3 vWaterWorld;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float wave = sin(position.x * 1.4 + uWaterTime * 1.7) * 0.025 + cos(position.z * 1.8 - uWaterTime * 1.4) * 0.02;
           transformed.y += wave;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
           vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;
           uniform sampler2D uNormalTex;
           varying vec3 vWaterWorld;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           vec2 uvA = vWaterWorld.xz * 0.075 + vec2(uWaterTime * 0.032, uWaterTime * 0.055);
           vec2 uvB = vWaterWorld.xz * 0.13 + vec2(-uWaterTime * 0.04, uWaterTime * 0.025);
           vec3 nA = texture2D(uNormalTex, uvA).xyz * 2.0 - 1.0;
           vec3 nB = texture2D(uNormalTex, uvB).xyz * 2.0 - 1.0;
           vec3 worldPerturb = vec3((nA.x + nB.x) * 0.24, 0.0, (nA.y + nB.y) * 0.24);
           vec3 viewPerturb = (viewMatrix * vec4(worldPerturb, 0.0)).xyz;
           normal = normalize(normal + viewPerturb);`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec3 viewVec = normalize(cameraPosition - vWaterWorld);
           float fresnel = pow(1.0 - max(dot(viewVec, vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
           vec3 deepTint = vec3(0.06, 0.34, 0.42);
           vec3 skyTint = vec3(0.54, 0.78, 0.84);
           diffuseColor.rgb = mix(deepTint, skyTint, fresnel * 0.58);`,
        );
    };

    const rv: number[] = [];
    const ruv: number[] = [];
    const rix: number[] = [];
    for (let i = 0; i <= 76; i++) {
      const z = -225 + i * 6.0;
      const x = riverX(z);
      const y = baseH(x, z) - 1.3;
      rv.push(x - 5.2, y, z, x + 5.2, y, z);
      ruv.push(0, i * 0.5, 1, i * 0.5);
    }
    for (let i = 0; i < 76; i++) {
      const a = i * 2;
      rix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3));
    rg.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2));
    rg.setIndex(rix);
    rg.computeVertexNormals();
    const riverMesh = new THREE.Mesh(rg, waterMat);
    riverMesh.receiveShadow = true;
    this.scene.add(riverMesh);

    const lakeGeo = new THREE.CircleGeometry(LAKE.r * 1.18, 56);
    lakeGeo.rotateX(-Math.PI / 2);
    const lake = new THREE.Mesh(lakeGeo, waterMat);
    lake.position.set(LAKE.x, LV, LAKE.z);
    lake.receiveShadow = true;
    this.scene.add(lake);
  }

  private buildSky(): void {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        hor: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunC: { value: new THREE.Color() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 top, hor, sunC, sunDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(hor, top, pow(h, 0.5));
          float sunDot = max(dot(d, normalize(sunDir)), 0.0);
          float disc = smoothstep(0.99935, 0.99975, sunDot) * 4.5;
          float halo = pow(sunDot, 160.0) * 1.15 + pow(sunDot, 10.0) * 0.3;
          col += sunC * (disc + halo);
          float mist = pow(1.0 - abs(d.y), 9.0);
          col = mix(col, hor, mist * 0.45);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(620, 32, 16), this.skyMat);
    this.sky.renderOrder = -2;
    this.scene.add(this.sky);

    const starPos: number[] = [];
    const starCol: number[] = [];
    for (let i = 0; i < 950; i++) {
      const a = Math.random() * TAU;
      const b = Math.random() * 1.42 + 0.08;
      starPos.push(
        Math.cos(a) * Math.cos(b) * 560,
        Math.sin(b) * 560,
        Math.sin(a) * Math.cos(b) * 560,
      );
      const bright = 0.55 + Math.random() * 0.45;
      starCol.push(bright * 0.95, bright * 0.94, bright);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.Float32BufferAttribute(starCol, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({
        size: 2.2,
        sizeAttenuation: false,
        vertexColors: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
      }),
    );
    this.scene.add(this.stars);

    const cloudTex = createCloudTexture();
    for (let i = 0; i < 18; i++) {
      const cg = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const s = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: cloudTex,
            transparent: true,
            opacity: 0.62,
            depthWrite: false,
            fog: false,
          }),
        );
        s.scale.set(90 + Math.random() * 70, 28 + Math.random() * 18, 1);
        s.position.set((p - 1) * 32, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 18);
        cg.add(s);
      }
      cg.position.set((Math.random() - 0.5) * 760, 140 + Math.random() * 50, (Math.random() - 0.5) * 760);
      this.scene.add(cg);
      this.clouds.push(cg);
    }
  }

  private gridKey(x: number, z: number): number {
    return ((x + 220) >> 3) * 100 + ((z + 220) >> 3);
  }

  private gridAdd(o: WorldObject): void {
    const k = this.gridKey(o.x, o.z);
    const list = this.grid.get(k);
    if (list) list.push(o);
    else this.grid.set(k, [o]);
  }

  private near(x: number, z: number, cb: (o: WorldObject) => void): void {
    const cx = (x + 220) >> 3;
    const cz = (z + 220) >> 3;
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const list = this.grid.get((cx + a) * 100 + cz + b);
        if (list) {
          for (const o of list) cb(o);
        }
      }
    }
  }

  private setInst(
    mesh: THREE.InstancedMesh,
    i: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    ry = 0,
    rx = 0,
    rz = 0,
  ): void {
    this._dummy.position.set(x, y, z);
    this._dummy.rotation.set(rx, ry, rz);
    this._dummy.scale.set(sx, sy, sz);
    this._dummy.updateMatrix();
    mesh.setMatrixAt(i, this._dummy.matrix);
  }

  private addWindSway(mat: THREE.MeshStandardMaterial, amplitude: number, heightScale = 1): void {
    const uTime = { value: 0 };
    this.windUniforms.push(uTime);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWindTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 instPos = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             instPos = instanceMatrix * instPos;
           #endif
           float swayFactor = clamp(transformed.y * ${heightScale.toFixed(2)}, 0.0, 1.5);
           float gust = sin(uWindTime * 1.9 + instPos.x * 0.14 + instPos.z * 0.11);
           transformed.x += gust * ${amplitude.toFixed(3)} * swayFactor;`,
        );
    };
  }

  private buildCityAndScenery(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const barkTex = createBarkTextures(1, 3, maxAniso);
    const rockTex = createRockTextures(2, maxAniso);
    this.timberTex = createTimberTextures(maxAniso);

    // ---- 1. Asphalt Road Grid & Concrete Sidewalk City Blocks ----
    const roadTexNS = createAsphaltTextures(1, 14, maxAniso);
    const roadMatNS = new THREE.MeshStandardMaterial({
      map: roadTexNS.map,
      normalMap: roadTexNS.normalMap,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const roadTexEW = createAsphaltTextures(1, 12, maxAniso);
    const roadMatEW = new THREE.MeshStandardMaterial({
      map: roadTexEW.map,
      normalMap: roadTexEW.normalMap,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1.5,
      polygonOffsetUnits: -1.5,
    });

    // North-South Avenues
    for (const rx of ROAD_XS) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 166), roadMatNS);
      road.rotation.x = -Math.PI / 2;
      road.position.set(rx, CITY_H + 0.03, 0);
      road.receiveShadow = true;
      this.scene.add(road);
    }

    // East-West Avenues
    for (const rz of ROAD_ZS) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(126, 10.4), roadMatEW);
      road.rotation.x = -Math.PI / 2;
      road.rotation.z = Math.PI / 2;
      road.position.set(-20, CITY_H + 0.045, rz);
      road.receiveShadow = true;
      this.scene.add(road);
    }

    // Concrete Sidewalk Plazas inside each city block
    const swTex = createSidewalkTextures(4, 4, maxAniso);
    const swMat = new THREE.MeshStandardMaterial({
      map: swTex.map,
      normalMap: swTex.normalMap,
      roughness: 0.88,
    });

    const blockBounds: Array<[number, number, number, number]> = [
      [-66.5, -29.5, -66.5, -29.5],
      [-18.5, 18.5, -66.5, -29.5],
      [-66.5, -29.5, -18.5, 18.5],
      [-18.5, 18.5, -18.5, 18.5],
      [-66.5, -29.5, 29.5, 66.5],
      [-18.5, 18.5, 29.5, 66.5],
    ];

    for (const [x0, x1, z0, z1] of blockBounds) {
      const w = x1 - x0;
      const d = z1 - z0;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), swMat);
      pad.position.set((x0 + x1) * 0.5, CITY_H + 0.04, (z0 + z1) * 0.5);
      pad.receiveShadow = true;
      this.scene.add(pad);
    }

    // ---- 2. Concrete Arched Bridges Over River ----
    const bridgeDeckMat = new THREE.MeshStandardMaterial({
      map: roadTexNS.map,
      normalMap: roadTexNS.normalMap,
      roughness: 0.78,
    });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xb7c0c7, roughness: 0.55, metalness: 0.35 });
    const bridgeSegs = 14;
    const segLen = (BRIDGE_X1 - BRIDGE_X0) / bridgeSegs;

    for (const bz of BRIDGE_ZS) {
      for (let i = 0; i < bridgeSegs; i++) {
        const sx0 = BRIDGE_X0 + i * segLen;
        const sx1 = sx0 + segLen;
        const xc = (sx0 + sx1) * 0.5;
        const y0 = bridgeHeightAt(sx0, bz) ?? CITY_H;
        const y1 = bridgeHeightAt(sx1, bz) ?? CITY_H;
        const yc = (y0 + y1) * 0.5;
        const pitch = Math.atan2(y1 - y0, segLen);

        const deck = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.15, 0.45, 10.6), bridgeDeckMat);
        deck.position.set(xc, yc - 0.18, bz);
        deck.rotation.z = pitch;
        deck.castShadow = deck.receiveShadow = true;
        this.scene.add(deck);

        for (const sz of [-5.1, 5.1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.1, 0.85, 0.3), railMat);
          rail.position.set(xc, yc + 0.42, bz + sz);
          rail.rotation.z = pitch;
          rail.castShadow = true;
          this.scene.add(rail);
        }
      }
    }

    // ---- 3. Vice-Style High-Rise Skyscrapers & Neon Storefronts ----
    const facadeCyan = createBuildingFacadeTexture('#2b3c4b', '#ffdca8', maxAniso);
    const facadeCoral = createBuildingFacadeTexture('#4a3c48', '#ffcfdf', maxAniso);
    const facadeSlate = createBuildingFacadeTexture('#232b34', '#cdeeff', maxAniso);

    const bldgSpecs: Array<{
      x: number;
      z: number;
      w: number;
      d: number;
      h: number;
      wall: number;
      neon: number;
      fac: typeof facadeCyan;
    }> = [
      { x: -56, z: -56, w: 14, d: 14, h: 36, wall: 0x9cb4c7, neon: 0xff4fa3, fac: facadeCoral },
      { x: -39, z: -42, w: 12, d: 16, h: 24, wall: 0xbacbd6, neon: 0x26e5ff, fac: facadeCyan },
      { x: -6, z: -55, w: 16, d: 15, h: 44, wall: 0x8ea9bd, neon: 0xff9f38, fac: facadeSlate },
      { x: 10, z: -40, w: 11, d: 13, h: 19, wall: 0xd9c2b2, neon: 0xff4fa3, fac: facadeCoral },
      { x: -56, z: -8, w: 13, d: 14, h: 28, wall: 0xaac4d6, neon: 0x26e5ff, fac: facadeCyan },
      { x: -39, z: 7, w: 12, d: 13, h: 17, wall: 0xd4b6a7, neon: 0xff9f38, fac: facadeCoral },
      { x: 5, z: -6, w: 15, d: 15, h: 38, wall: 0x98b2c4, neon: 0x26e5ff, fac: facadeSlate },
      { x: 9, z: 11, w: 11, d: 10, h: 15, wall: 0xdfd0ba, neon: 0xff4fa3, fac: facadeCoral },
      { x: -55, z: 42, w: 14, d: 14, h: 31, wall: 0x99b3c7, neon: 0x26e5ff, fac: facadeCyan },
      { x: -39, z: 56, w: 12, d: 12, h: 21, wall: 0xd8b8ad, neon: 0xff9f38, fac: facadeCoral },
      { x: -6, z: 44, w: 14, d: 16, h: 40, wall: 0x8ea7ba, neon: 0xff4fa3, fac: facadeSlate },
      { x: 10, z: 56, w: 11, d: 12, h: 22, wall: 0xc2d4de, neon: 0x26e5ff, fac: facadeCyan },
    ];

    for (const b of bldgSpecs) {
      const built = createCityBuildingGroup(b.w, b.d, b.h, b.wall, b.neon, b.fac, rockTex);
      built.group.position.set(b.x, CITY_H + 0.14, b.z);
      this.scene.add(built.group);
      this.buildingWindowMats.push(built.windowMat);
      this.buildingNeonMats.push(built.neonMat);
      this.buildings.push({
        x0: b.x - b.w * 0.5 - 0.35,
        x1: b.x + b.w * 0.5 + 0.35,
        z0: b.z - b.d * 0.5 - 0.35,
        z1: b.z + b.d * 0.5 + 0.35,
      });
    }

    // ---- 4. Pay 'n' Spray Garage Arch & Stunt Ramps ----
    const neonCyan = new THREE.MeshStandardMaterial({
      color: 0x26e5ff,
      emissive: new THREE.Color(0x26e5ff),
      emissiveIntensity: 1.5,
    });
    const neonPink = new THREE.MeshStandardMaterial({
      color: 0xff4fa3,
      emissive: new THREE.Color(0xff4fa3),
      emissiveIntensity: 1.5,
    });
    this.buildingNeonMats.push(neonCyan, neonPink);

    const sprayArch = createPayNSprayArch(neonCyan, neonPink);
    sprayArch.position.set(this.payNSpray.x, CITY_H + 0.04, this.payNSpray.z);
    sprayArch.rotation.y = Math.PI / 2;
    this.scene.add(sprayArch);

    for (const r of STUNT_RAMPS) {
      const ramp = createStuntRampModel();
      ramp.position.set(r.x, CITY_H + 0.04, r.z);
      ramp.rotation.y = r.yaw;
      this.scene.add(ramp);
    }

    // ---- 5. Boulevard Streetlamps ----
    const lampSpecs: Array<[number, number, number]> = [];
    for (const rz of [-48, 0, 48]) {
      for (const rx of ROAD_XS) {
        lampSpecs.push([rx - 5.9, rz, Math.PI / 2]);
        lampSpecs.push([rx + 5.9, rz, -Math.PI / 2]);
      }
    }
    for (const [lx, lz, ry] of lampSpecs) {
      const lamp = createStreetLampModel();
      lamp.group.position.set(lx, CITY_H + 0.14, lz);
      lamp.group.rotation.y = ry;
      this.scene.add(lamp.group);
      this.streetBulbMats.push(lamp.bulbMat);
    }

    // ---- 6. Coastal Palm Trees along Boulevards & Beach ----
    const palmSpots: Array<[number, number]> = [];
    for (const rz of [-60, -36, -12, 12, 36, 60]) {
      palmSpots.push([-18.2, rz], [18.2, rz], [-29.8, rz], [29.8, rz], [-66.8, rz]);
    }
    for (let i = 0; i < 24; i++) {
      const z = -90 + i * 8;
      const x = riverX(z) - 8.5;
      if (Math.abs(z - 24) > 7 && Math.abs(z + 24) > 7) {
        palmSpots.push([x, z]);
      }
    }

    const palmTrunkGeo = new THREE.CylinderGeometry(0.14, 0.28, 1, 7);
    palmTrunkGeo.translate(0, 0.5, 0);
    const palmCanopyGeo = createPalmCanopyGeometry();
    const palmBarkMat = new THREE.MeshStandardMaterial({
      color: 0x8a6d52,
      map: barkTex.map,
      normalMap: barkTex.normalMap,
      roughness: 0.92,
    });
    const palmLeafMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    this.addWindSway(palmLeafMat, 0.14, 0.85);

    const palmTrunkM = new THREE.InstancedMesh(palmTrunkGeo, palmBarkMat, palmSpots.length);
    const palmCanopyM = new THREE.InstancedMesh(palmCanopyGeo, palmLeafMat, palmSpots.length);

    palmSpots.forEach(([px, pz], i) => {
      const h = 7.2 + (i % 4) * 1.1;
      const py = heightAt(px, pz);
      const lean = ((i % 3) - 1) * 0.05;
      const rot = (i * 1.7) % TAU;
      this.setInst(palmTrunkM, i, px, py, pz, 1, h, 1, rot, lean, lean * 0.5);
      this.setInst(palmCanopyM, i, px + Math.sin(lean) * 0.4, py + h - 0.15, pz, 1.05, 1.05, 1.05, rot);
      this.gridAdd({ k: 'tree', x: px, z: pz, y: py, r: 0.38 });
    });
    palmTrunkM.castShadow = palmCanopyM.castShadow = true;
    palmTrunkM.computeBoundingSphere();
    palmCanopyM.computeBoundingSphere();
    this.scene.add(palmTrunkM, palmCanopyM);

    // ---- 7. Outer Hills Forest, Granite Rocks & Grass ----
    const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
    this.addWindSway(pineLeafMat, 0.075, 0.85);
    const broadLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    this.addWindSway(broadLeafMat, 0.095, 0.7);

    const trees: Array<{ x: number; z: number; y: number; s: number; pine: boolean; ry: number }> = [];
    while (trees.length < 360) {
      const x = (this.rng.next() - 0.5) * 400;
      const z = (this.rng.next() - 0.5) * 400;
      if (
        isInCityDistrict(x, z) ||
        isOnRoad(x, z) ||
        nearWater(x, z) ||
        Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.18
      ) {
        continue;
      }
      const y = heightAt(x, z);
      trees.push({
        x,
        z,
        y,
        s: 0.85 + this.rng.next() * 0.75,
        pine: this.rng.next() < 0.6,
        ry: this.rng.next() * TAU,
      });
    }

    const pines = trees.filter((t) => t.pine);
    const broads = trees.filter((t) => !t.pine);

    const trunkGeo = new THREE.CylinderGeometry(0.17, 0.4, 1, 7);
    trunkGeo.translate(0, 0.5, 0);
    const trunkM = new THREE.InstancedMesh(trunkGeo, palmBarkMat, trees.length);
    const pineM = new THREE.InstancedMesh(createPineBoughGeometry(), pineLeafMat, pines.length * 3);
    const broadM = new THREE.InstancedMesh(createBroadCrownGeometry(), broadLeafMat, broads.length * 3);

    const pineGreens = [0x21422c, 0x294d34, 0x31593a].map((c) => new THREE.Color(c));
    const broadGreens = [0x3d6833, 0x4b7438, 0x5c803a].map((c) => new THREE.Color(c));

    trees.forEach((t, i) => {
      this.setInst(trunkM, i, t.x, t.y, t.z, t.s, 5.4 * t.s, t.s, t.ry);
      this.gridAdd({ k: 'tree', x: t.x, z: t.z, y: t.y, r: 0.5 });
    });

    pines.forEach((t, i) => {
      const c = pineGreens[i % pineGreens.length];
      this.setInst(pineM, i * 3, t.x, t.y + 1.8 * t.s, t.z, 3.0 * t.s, 4.0 * t.s, 3.0 * t.s, t.ry);
      this.setInst(pineM, i * 3 + 1, t.x, t.y + 3.8 * t.s, t.z, 2.3 * t.s, 3.5 * t.s, 2.3 * t.s, t.ry + 0.9);
      this.setInst(pineM, i * 3 + 2, t.x, t.y + 5.5 * t.s, t.z, 1.5 * t.s, 2.8 * t.s, 1.5 * t.s, t.ry + 1.8);
      pineM.setColorAt(i * 3, c);
      pineM.setColorAt(i * 3 + 1, c);
      pineM.setColorAt(i * 3 + 2, c);
    });

    broads.forEach((t, i) => {
      const c = broadGreens[i % broadGreens.length];
      this.setInst(broadM, i * 3, t.x, t.y + 6.2 * t.s, t.z, 2.7 * t.s, 2.3 * t.s, 2.7 * t.s, t.ry);
      this.setInst(broadM, i * 3 + 1, t.x + 1.0 * t.s, t.y + 5.4 * t.s, t.z, 1.9 * t.s, 1.7 * t.s, 1.9 * t.s, t.ry + 1);
      this.setInst(broadM, i * 3 + 2, t.x - 0.9 * t.s, t.y + 5.6 * t.s, t.z, 2.0 * t.s, 1.8 * t.s, 2.0 * t.s, t.ry + 2);
      broadM.setColorAt(i * 3, c);
      broadM.setColorAt(i * 3 + 1, c);
      broadM.setColorAt(i * 3 + 2, c);
    });

    for (const m of [trunkM, pineM, broadM]) {
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      this.scene.add(m);
    }

    // Hills rocks
    const rocks: Array<{ x: number; z: number; y: number; s: number }> = [];
    while (rocks.length < 110) {
      const x = (this.rng.next() - 0.5) * 390;
      const z = (this.rng.next() - 0.5) * 390;
      if (isInCityDistrict(x, z) || isOnRoad(x, z) || nearWater(x, z)) continue;
      const s = 0.7 + this.rng.next() * 2.0;
      rocks.push({ x, z, y: heightAt(x, z) + s * 0.34, s });
    }
    const rockMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: rockTex.map,
      normalMap: rockTex.normalMap,
      roughness: 0.94,
    });
    const rockM = new THREE.InstancedMesh(createRockGeometry(), rockMat, rocks.length);
    rocks.forEach((o, i) => {
      this.setInst(rockM, i, o.x, o.y, o.z, o.s, o.s * 0.78, o.s, i * 0.7);
      this.gridAdd({ k: 'rock', x: o.x, z: o.z, y: o.y, r: o.s * 0.85 });
    });
    rockM.castShadow = rockM.receiveShadow = true;
    rockM.computeBoundingSphere();
    this.scene.add(rockM);

    // Grass tufts outside roads/sidewalks
    const grassCount = 5200;
    const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
    this.addWindSway(grassMat, 0.14, 1.4);
    const grassM = new THREE.InstancedMesh(createGrassTuftGeometry(), grassMat, grassCount);
    const gc = new THREE.Color();
    let placed = 0;
    for (let i = 0; placed < grassCount && i < 16000; i++) {
      const x = (this.rng.next() - 0.5) * 380;
      const z = (this.rng.next() - 0.5) * 380;
      if (isInCityDistrict(x, z) || isOnRoad(x, z) || nearWater(x, z)) continue;
      const y = heightAt(x, z);
      if (y > 14) continue;
      const s = 0.7 + this.rng.next() * 1.1;
      this.setInst(grassM, placed, x, y - 0.03, z, s, s, s, this.rng.next() * TAU);
      gc.setHSL(0.22 + this.rng.next() * 0.06, 0.38, 0.3 + this.rng.next() * 0.14);
      grassM.setColorAt(placed, gc);
      placed++;
    }
    grassM.count = placed;
    grassM.receiveShadow = true;
    grassM.computeBoundingSphere();
    this.scene.add(grassM);
  }

  private buildParticles(): void {
    const count = 180;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        gravity: 0,
        r: 1,
        g: 1,
        b: 1,
      });
      pos[i * 3 + 1] = -999;
    }

    const geo = new THREE.BufferGeometry();
    this.particlePosAttr = new THREE.BufferAttribute(pos, 3);
    this.particleColAttr = new THREE.BufferAttribute(col, 3);
    geo.setAttribute('position', this.particlePosAttr);
    geo.setAttribute('color', this.particleColAttr);

    this.particlePoints = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.36,
        map: createParticleTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      }),
    );
    this.particlePoints.frustumCulled = false;
    this.scene.add(this.particlePoints);
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    gravity: number,
    r: number,
    g: number,
    b: number,
  ): void {
    for (const p of this.particles) {
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.life = life;
        p.maxLife = life;
        p.gravity = gravity;
        p.r = r;
        p.g = g;
        p.b = b;
        return;
      }
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    r: number,
    g: number,
    b: number,
    speed = 3.2,
    gravity = 9.0,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const sp = (0.4 + Math.random() * 0.8) * speed;
      this.spawnParticle(
        x + (Math.random() - 0.5) * 0.4,
        y + Math.random() * 0.4,
        z + (Math.random() - 0.5) * 0.4,
        Math.cos(a) * sp,
        1.2 + Math.random() * 2.5,
        Math.sin(a) * sp,
        0.45 + Math.random() * 0.4,
        gravity,
        r,
        g,
        b,
      );
    }
  }

  private spawnVehicle(
    kind: VehicleKind,
    colorHex: number,
    x: number,
    z: number,
    yaw: number,
    aiMode: VehicleEntity['aiMode'],
    aiDir = 0,
    aiAxisCoord = 0,
  ): VehicleEntity {
    const rig = createVehicleModel(kind, colorHex, this.timberTex);
    const y = heightAt(x, z);
    rig.group.position.set(x, y, z);
    rig.group.rotation.y = yaw;
    this.scene.add(rig.group);

    const v: VehicleEntity = {
      id: this.vehicles.length + 1,
      rig,
      x,
      y,
      z,
      yv: 0,
      yaw,
      speed: aiMode === 'traffic' ? 11 : 0,
      steer: 0,
      pitch: 0,
      roll: 0,
      wheelSpin: 0,
      lightsOn: false,
      sirenOn: false,
      aiMode,
      aiDir,
      aiAxisCoord,
      hp: 150,
      airTime: 0,
    };
    this.vehicles.push(v);
    return v;
  }

  private buildActors(): void {
    this.playerRig = createPlayerBody();
    this.playerRig.group.visible = this.P.third;
    this.scene.add(this.playerRig.group);

    this.pistolRig = createPistolModel();
    this.assaultRig = createAssaultRifleModel();
    this.sniperRig = createRifleModel(this.timberTex);
    this.camera.add(this.pistolRig.group, this.assaultRig.group, this.sniperRig.group);
    this.updateWeaponVisibility();

    // Tracer line
    const tracerPts = new Float32Array(6);
    this.tracerPosAttr = new THREE.BufferAttribute(tracerPts, 3);
    const tracerGeo = new THREE.BufferGeometry();
    tracerGeo.setAttribute('position', this.tracerPosAttr);
    this.tracerMat = new THREE.LineBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.tracerLine = new THREE.Line(tracerGeo, this.tracerMat);
    this.tracerLine.frustumCulled = false;
    this.scene.add(this.tracerLine);

    // Ammu-Nation Supply Crate near spawn plaza
    this.ammoCrateMesh = createAmmoCrateModel(this.timberTex);
    this.ammoCrateMesh.position.set(
      this.ammoCrate.x,
      heightAt(this.ammoCrate.x, this.ammoCrate.z),
      this.ammoCrate.z,
    );
    this.ammoCrateMesh.rotation.y = 0.25;
    this.scene.add(this.ammoCrateMesh);

    // Starter parked cars right outside your corner!
    this.spawnVehicle('supercar', 0xe84a5f, -19.5, 4, Math.PI, 'parked');
    this.spawnVehicle('pickup', 0x3d513e, -19.5, 13, Math.PI, 'parked');
    this.spawnVehicle('police', 0x16191e, -21.5, -18, 0, 'parked');

    // AI Traffic Cars cruising city avenues
    const trafficSpecs: Array<[VehicleKind, number, number, number, number, number, number]> = [
      ['sedan', 0x2694d4, -21.7, -40, Math.PI, 0, -24],
      ['supercar', 0xf2b729, 21.7, 36, 0, 1, 24],
      ['sedan', 0xd9dde2, -69.7, 28, Math.PI, 0, -72],
      ['pickup', 0x3ec7a7, 15, -21.7, -Math.PI / 2, 2, -24],
      ['sedan', 0x7e4ae8, -44, 26.3, Math.PI / 2, 3, 24],
      ['supercar', 0x242930, 26.3, -52, 0, 1, 24],
    ];
    for (const [kind, col, x, z, yaw, dir, axis] of trafficSpecs) {
      this.spawnVehicle(kind, col, x, z, yaw, 'traffic', dir, axis);
    }

    // City Pedestrians walking sidewalks
    const jacketColors = [0xff5e7e, 0x3bc2d4, 0xf2c14e, 0x7bd389, 0xe8e9ed, 0x454c59, 0xb66ef2];
    const pantsColors = [0x263242, 0x34383d, 0x4f4339, 0x1f242c];
    for (let i = 0; i < 14; i++) {
      const rx = ROAD_XS[i % ROAD_XS.length];
      const sx = rx + (i % 2 === 0 ? 6.4 : -6.4);
      const sz = -64 + ((i * 19) % 128);
      const rig = createHumanRig(
        jacketColors[i % jacketColors.length],
        pantsColors[i % pantsColors.length],
        'npc',
      );
      rig.group.position.set(sx, heightAt(sx, sz), sz);
      this.scene.add(rig.group);
      this.npcs.push({
        role: 'npc',
        rig,
        x: sx,
        z: sz,
        hp: 45,
        tx: sx,
        tz: sz + 14,
        t: 2 + i * 0.3,
        ph: i,
        panicT: 0,
        atkCd: 0,
      });
    }

    // Hills wildlife beyond the city
    for (let i = 0; i < 6; i++) {
      this.spawnDeer();
    }
  }

  private spawnDeer(): void {
    let x = 0;
    let z = 0;
    do {
      x = (this.rng.next() - 0.5) * 350;
      z = (this.rng.next() - 0.5) * 350;
    } while (isInCityDistrict(x, z) || nearWater(x, z) || heightAt(x, z) < LV);
    const rig = createAnimal('deer', this.rng.next() < 0.65);
    rig.group.position.set(x, heightAt(x, z), z);
    this.scene.add(rig.group);
    this.deer.push({
      kind: 'deer',
      rig,
      x,
      z,
      hp: 40,
      tx: x,
      tz: z,
      t: 0,
      sp: 0,
      ph: 0,
      fleeT: 0,
    });
  }

  private spawnPoliceUnit(): void {
    const ang = Math.random() * TAU;
    const dist = 34 + Math.random() * 14;
    const px = clamp(this.P.x + Math.cos(ang) * dist, -175, 175);
    const pz = clamp(this.P.z + Math.sin(ang) * dist, -175, 175);
    if (nearWater(px, pz)) return;

    const rig = createHumanRig(0x1b2b48, 0x162033, 'cop');
    rig.group.position.set(px, heightAt(px, pz), pz);
    this.scene.add(rig.group);
    this.cops.push({
      role: 'cop',
      rig,
      x: px,
      z: pz,
      hp: 65,
      tx: this.P.x,
      tz: this.P.z,
      t: 0,
      ph: Math.random() * 5,
      panicT: 0,
      atkCd: 0.9,
    });
  }

  private spawnCash(x: number, z: number, amount: number): void {
    const mesh = createCashBundleModel();
    mesh.position.set(x, heightAt(x, z), z);
    this.scene.add(mesh);
    this.cashDrops.push({ x, z, amount, mesh, life: 45 });
  }

  private addWanted(stars: number): void {
    const prev = this.wanted;
    this.wanted = Math.min(5, Math.max(this.wanted, stars));
    if (stars > this.wanted && this.wanted < 5) {
      this.wanted = Math.min(5, this.wanted + 1);
    }
    this.wantedPeak = Math.max(this.wantedPeak, this.wanted);
    this.wantedLoseT = 14.5;
    if (this.wanted > prev) {
      this.callbacks.onToast(`WANTED ★${this.wanted}`);
    }
    // Ensure a pursuing police cruiser exists when wanted >= 1
    const activePoliceCars = this.vehicles.filter((v) => v.aiMode === 'police').length;
    const wantCars = Math.min(3, Math.ceil(this.wanted / 2));
    if (activePoliceCars < wantCars) {
      const a = Math.random() * TAU;
      const sx = clamp(this.P.x + Math.cos(a) * 58, -140, 140);
      const sz = clamp(this.P.z + Math.sin(a) * 58, -140, 140);
      if (!nearWater(sx, sz)) {
        const cruiser = this.spawnVehicle('police', 0x16191e, sx, sz, Math.atan2(sx - this.P.x, sz - this.P.z), 'police');
        cruiser.lightsOn = true;
        cruiser.sirenOn = true;
        this.applyVehicleLights(cruiser);
      }
    }
  }

  private resolveBuildingCollision(x: number, z: number, radius: number): [number, number] {
    let rx = x;
    let rz = z;
    for (const b of this.buildings) {
      const cx = clamp(rx, b.x0, b.x1);
      const cz = clamp(rz, b.z0, b.z1);
      const dx = rx - cx;
      const dz = rz - cz;
      const d = Math.hypot(dx, dz);
      if (d < radius) {
        if (d > 0.001) {
          const push = radius - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
        } else {
          // Inside box: push to nearest face
          const dL = Math.abs(rx - b.x0);
          const dR = Math.abs(b.x1 - rx);
          const dT = Math.abs(rz - b.z0);
          const dB = Math.abs(b.z1 - rz);
          const m = Math.min(dL, dR, dT, dB);
          if (m === dL) rx = b.x0 - radius;
          else if (m === dR) rx = b.x1 + radius;
          else if (m === dT) rz = b.z0 - radius;
          else rz = b.z1 + radius;
        }
      }
    }
    return [rx, rz];
  }

  private getActiveGunRig(): GunRig | null {
    if (this.weapon === 'pistol') return this.pistolRig;
    if (this.weapon === 'assault') return this.assaultRig;
    if (this.weapon === 'sniper') return this.sniperRig;
    return null;
  }

  private updateWeaponVisibility(): void {
    const onFootFirst = !this.activeCar && !this.P.third;
    this.playerRig.group.visible = !this.activeCar && this.P.third;
    this.pistolRig.group.visible = onFootFirst && this.weapon === 'pistol';
    this.assaultRig.group.visible = onFootFirst && this.weapon === 'assault';
    this.sniperRig.group.visible = onFootFirst && this.weapon === 'sniper';
  }

  public selectWeapon(slot: WeaponSlot): void {
    if (!this.started || this.dead || this.activeCar) return;
    this.weapon = slot;
    if (slot === 'fist') this.aiming = false;
    this.updateWeaponVisibility();
    const label =
      slot === 'fist'
        ? '素手'
        : slot === 'pistol'
          ? `ピストル (${this.ammo.pistol})`
          : slot === 'assault'
            ? `アサルトライフル (${this.ammo.assault})`
            : `スナイパーライフル (${this.ammo.sniper})`;
    this.callbacks.onToast(label);
    this.emitHud();
  }

  public switchWeapon(): void {
    const order: WeaponSlot[] = ['assault', 'pistol', 'sniper', 'fist'];
    const idx = order.indexOf(this.weapon);
    this.selectWeapon(order[(idx + 1) % order.length]);
  }

  public toggleAim(force?: boolean): void {
    if (!this.started || this.dead || this.activeCar || this.weapon === 'fist') {
      this.aiming = false;
      return;
    }
    this.aiming = force ?? !this.aiming;
    this.emitHud();
  }

  public setFiring(active: boolean): void {
    this.firing = active;
    if (active) this.attack();
  }

  private applyVehicleLights(v: VehicleEntity): void {
    const on = v.lightsOn;
    for (const spot of v.rig.headLights) {
      spot.intensity = on ? 6.5 : 0;
    }
    v.rig.headLensMat.emissiveIntensity = on ? 2.4 : 0.35;
  }

  public toggleHeadlights(): void {
    if (!this.started || this.dead || !this.activeCar) return;
    this.activeCar.lightsOn = !this.activeCar.lightsOn;
    if (this.activeCar.rig.kind === 'police') {
      this.activeCar.sirenOn = this.activeCar.lightsOn;
    }
    this.applyVehicleLights(this.activeCar);
    this.audio.tone(620, 740, 0.04, 0.12, 'triangle');
    this.emitHud();
  }

  public cycleRadio(): void {
    if (!this.started || this.dead || !this.activeCar) return;
    const name = this.audio.cycleRadio();
    this.callbacks.onToast(`RADIO: ${name}`);
    this.emitHud();
  }

  private enterVehicle(v: VehicleEntity): void {
    // Eject AI driver if carjacked!
    if (v.aiMode === 'traffic' || v.aiMode === 'police') {
      const wasPolice = v.aiMode === 'police';
      v.aiMode = 'parked';
      this.addWanted(wasPolice ? Math.max(2, this.wanted + 1) : Math.max(1, this.wanted));
      this.callbacks.onToast(wasPolice ? 'パトカーを奪った！ ★手配度上昇' : '車を奪った！');
    } else {
      this.callbacks.onToast(v.rig.name);
    }
    this.activeCar = v;
    this.aiming = false;
    this.firing = false;
    this.wasThirdBeforeCar = this.P.third;
    this.P.third = true;
    this.P.yaw = v.yaw;
    if (this.dl < 0.45 && !v.lightsOn) {
      v.lightsOn = true;
      this.applyVehicleLights(v);
    }
    this.updateWeaponVisibility();
    this.audio.playCarDoor();
    this.emitHud();
  }

  private exitVehicle(): void {
    if (!this.activeCar) return;
    const v = this.activeCar;
    this.activeCar = null;
    this.audio.updateEngine(false, 0, false);
    const exitX = clamp(v.x - Math.cos(v.yaw) * 2.4, -195, 195);
    const exitZ = clamp(v.z + Math.sin(v.yaw) * 2.4, -195, 195);
    this.P.x = exitX;
    this.P.z = exitZ;
    this.P.y = 0;
    this.P.yv = 0;
    this.P.yaw = v.yaw;
    this.P.third = this.wasThirdBeforeCar;
    this.updateWeaponVisibility();
    this.audio.playCarDoor();
    this.emitHud();
  }

  public interact(): void {
    if (!this.started || this.dead) return;
    if (this.activeCar) {
      this.exitVehicle();
      return;
    }
    if (this.promptKind === 'car' && this.promptCar) {
      this.enterVehicle(this.promptCar);
    } else if (this.promptKind === 'ammo' && this.ammoCrate.ready) {
      const cost = this.cash >= 50 ? 50 : 0;
      this.cash -= cost;
      this.ammoCrate.ready = false;
      this.ammoCrate.t = 35;
      this.ammoCrateMesh.visible = false;
      this.ammo.pistol += 36;
      this.ammo.assault += 90;
      this.ammo.sniper += 12;
      this.P.armor = 100;
      this.audio.playCashPickup();
      this.callbacks.onToast(
        cost > 0 ? 'AMMU-NATION：全弾薬 + アーマーMAX (-$50)' : 'AMMU-NATION：補給完了！',
      );
      this.emitHud();
    }
  }

  public startGame(): void {
    this.started = true;
    this.audio.init();
    this.applyTime();
    if (!this.isTouch) {
      this.renderer.domElement.requestPointerLock?.();
    }
    this.emitHud();
  }

  public respawn(): void {
    this.dead = false;
    this.activeCar = null;
    this.wanted = 0;
    this.wantedLoseT = 0;
    this.cash = Math.max(0, this.cash - 100);
    this.P.hp = 100;
    this.P.armor = 50;
    this.P.st = 100;
    this.P.x = -11;
    this.P.z = 9;
    this.P.y = 0;
    this.P.yv = 0;
    this.P.yaw = 0.45;
    this.updateWeaponVisibility();
    if (!this.isTouch) {
      this.renderer.domElement.requestPointerLock?.();
    }
    this.callbacks.onToast('病院から退院 (-$100)');
    this.emitHud();
  }

  public setJoystick(x: number, y: number): void {
    this.joy.x = x;
    this.joy.y = y;
  }

  public addLookDelta(dx: number, dy: number): void {
    this.P.yaw -= dx;
    this.P.pitch = clamp(this.P.pitch - dy, -1.15, 1.15);
  }

  public triggerJump(): void {
    this.jumpQ = true;
  }

  public toggleRun(): void {
    this.P.run = !this.P.run;
    this.emitHud();
  }

  public toggleView(): void {
    this.P.third = !this.P.third;
    this.updateWeaponVisibility();
    this.emitHud();
  }

  public toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }

  private hurt(amount: number): void {
    if (this.dead) return;
    let rem = amount;
    if (this.P.armor > 0) {
      const absorbed = Math.min(this.P.armor, rem * 0.7);
      this.P.armor -= absorbed;
      rem -= absorbed;
    }
    this.P.hp -= rem;
    this.dmgFlashT = 0.25;
    this.audio.tone(150, 52, 0.2, 0.35);
    this.emitHud();
    if (this.P.hp <= 0) {
      this.dead = true;
      this.firing = false;
      this.aiming = false;
      this.audio.updateEngine(false, 0, false);
      this.audio.updateSiren(false, 999, 0);
      document.exitPointerLock?.();
      this.callbacks.onDead(Math.min(this.cash, 100), this.wantedPeak, this.takedowns);
    }
  }

  public attack(): void {
    if (!this.started || this.dead || this.activeCar || this.atkCd > 0) return;

    if (this.weapon === 'fist') {
      this.atkCd = 0.42;
      this.swing = 1;
      this.audio.burst(650, 0.1, 0.16, 'bandpass');
      const fx = -Math.sin(this.P.yaw);
      const fz = -Math.cos(this.P.yaw);
      for (const h of [...this.cops, ...this.npcs]) {
        const dx = h.x - this.P.x;
        const dz = h.z - this.P.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.2 && (dx * fx + dz * fz) / (d || 1) > 0.2) {
          this.damageHuman(h, 25);
          break;
        }
      }
      return;
    }

    const ammoCount = this.ammo[this.weapon];
    if (ammoCount <= 0) {
      this.atkCd = 0.28;
      this.audio.playDryFire();
      this.callbacks.onToast('弾切れ！光る補給箱(E)か別の武器(1-4)を使用');
      return;
    }

    this.ammo[this.weapon]--;
    const isSniper = this.weapon === 'sniper';
    const isAssault = this.weapon === 'assault';
    this.atkCd = isAssault ? 0.12 : isSniper ? 0.65 : 0.24;
    this.muzzleFlashT = 0.055;
    this.recoilKick = isSniper ? 1.15 : isAssault ? 0.48 : 0.7;
    this.recoilPitch += isSniper ? 0.045 : isAssault ? 0.011 : 0.022;
    this.audio.playGunshot(this.weapon);

    // Firing inside city draws attention
    if (this.wanted === 0 && isInCityDistrict(this.P.x, this.P.z)) {
      this.addWanted(1);
    }
    for (const n of this.npcs) {
      if (Math.hypot(n.x - this.P.x, n.z - this.P.z) < 28) n.panicT = 6;
    }

    this._rayDir.set(0, 0, -1).applyEuler(this.camera.rotation).normalize();
    this._rayOrig.copy(this.camera.position);

    const gun = this.getActiveGunRig();
    if (gun && !this.P.third) {
      gun.muzzleFlash.getWorldPosition(this._muzzleWorld);
    } else {
      this._muzzleWorld.copy(this._rayOrig).addScaledVector(this._rayDir, 1.4);
      this._muzzleWorld.y -= 0.16;
    }

    this.spawnBurst(this._muzzleWorld.x, this._muzzleWorld.y, this._muzzleWorld.z, 4, 0.78, 0.78, 0.76, 0.9, -0.4);

    let bestDist = isSniper ? 150 : 95;
    let hitHuman: HumanEntity | null = null;
    let hitAnimal: AnimalEntity | null = null;
    let hitCar: VehicleEntity | null = null;

    for (const h of [...this.cops, ...this.npcs]) {
      const hy = heightAt(h.x, h.z) + 1.15;
      const vx = h.x - this._rayOrig.x;
      const vy = hy - this._rayOrig.y;
      const vz = h.z - this._rayOrig.z;
      const proj = vx * this._rayDir.x + vy * this._rayDir.y + vz * this._rayDir.z;
      if (proj <= 0.5 || proj > bestDist) continue;
      const px = this._rayOrig.x + this._rayDir.x * proj;
      const py = this._rayOrig.y + this._rayDir.y * proj;
      const pz = this._rayOrig.z + this._rayDir.z * proj;
      if (Math.hypot(h.x - px, (hy - py) * 0.65, h.z - pz) < 0.75) {
        bestDist = proj;
        hitHuman = h;
      }
    }

    for (const a of this.deer) {
      const ay = heightAt(a.x, a.z) + 1.05;
      const vx = a.x - this._rayOrig.x;
      const vy = ay - this._rayOrig.y;
      const vz = a.z - this._rayOrig.z;
      const proj = vx * this._rayDir.x + vy * this._rayDir.y + vz * this._rayDir.z;
      if (proj <= 0.5 || proj > bestDist) continue;
      const px = this._rayOrig.x + this._rayDir.x * proj;
      const py = this._rayOrig.y + this._rayDir.y * proj;
      const pz = this._rayOrig.z + this._rayDir.z * proj;
      if (Math.hypot(a.x - px, (ay - py) * 0.85, a.z - pz) < 0.9) {
        bestDist = proj;
        hitHuman = null;
        hitAnimal = a;
      }
    }

    for (const v of this.vehicles) {
      const vy = v.y + 0.95;
      const vx = v.x - this._rayOrig.x;
      const vy2 = vy - this._rayOrig.y;
      const vz = v.z - this._rayOrig.z;
      const proj = vx * this._rayDir.x + vy2 * this._rayDir.y + vz * this._rayDir.z;
      if (proj <= 1.2 || proj > bestDist) continue;
      const px = this._rayOrig.x + this._rayDir.x * proj;
      const py = this._rayOrig.y + this._rayDir.y * proj;
      const pz = this._rayOrig.z + this._rayDir.z * proj;
      if (Math.hypot(v.x - px, (vy - py) * 1.1, v.z - pz) < 1.65) {
        bestDist = proj;
        hitHuman = null;
        hitAnimal = null;
        hitCar = v;
      }
    }

    this._endPoint.copy(this._rayOrig).addScaledVector(this._rayDir, bestDist);
    this.tracerPosAttr.setXYZ(0, this._muzzleWorld.x, this._muzzleWorld.y, this._muzzleWorld.z);
    this.tracerPosAttr.setXYZ(1, this._endPoint.x, this._endPoint.y, this._endPoint.z);
    this.tracerPosAttr.needsUpdate = true;
    this.tracerMat.opacity = 0.9;
    this.tracerT = 0.085;

    const dmg = isSniper ? 85 : isAssault ? 28 : 34;
    if (hitHuman) {
      this.damageHuman(hitHuman, dmg);
    } else if (hitAnimal) {
      hitAnimal.hp -= dmg;
      hitAnimal.fleeT = 4.0;
      this.spawnBurst(this._endPoint.x, this._endPoint.y, this._endPoint.z, 8, 0.78, 0.16, 0.16, 3.0, 9);
      if (hitAnimal.hp <= 0) {
        const idx = this.deer.indexOf(hitAnimal);
        if (idx >= 0) this.deer.splice(idx, 1);
        this.scene.remove(hitAnimal.rig.group);
        this.spawnCash(hitAnimal.x, hitAnimal.z, 65);
      }
    } else if (hitCar) {
      hitCar.hp -= dmg;
      this.audio.burst(1300, 0.08, 0.25, 'bandpass');
      this.spawnBurst(this._endPoint.x, this._endPoint.y, this._endPoint.z, 6, 0.95, 0.8, 0.35, 3.8, 9);
      if (hitCar.rig.kind === 'police') this.addWanted(2);
    } else {
      for (let d = 4; d < 85; d += 2.8) {
        const sx = this._rayOrig.x + this._rayDir.x * d;
        const sy = this._rayOrig.y + this._rayDir.y * d;
        const sz = this._rayOrig.z + this._rayDir.z * d;
        if (sy <= heightAt(sx, sz)) {
          this.spawnBurst(sx, sy + 0.1, sz, 5, 0.65, 0.62, 0.54, 2.2, 9);
          break;
        }
      }
    }
    this.emitHud();
  }

  private damageHuman(h: HumanEntity, dmg: number): void {
    h.hp -= dmg;
    this.audio.burst(340, 0.1, 0.25);
    this.spawnBurst(h.x, heightAt(h.x, h.z) + 1.1, h.z, 8, 0.78, 0.16, 0.16, 2.6, 8);
    if (h.role === 'npc') {
      h.panicT = 8;
      this.addWanted(this.wanted === 0 ? 1 : this.wanted);
    } else {
      this.addWanted(Math.max(2, this.wanted));
    }

    if (h.hp <= 0) {
      const list = h.role === 'cop' ? this.cops : this.npcs;
      const idx = list.indexOf(h);
      if (idx >= 0) list.splice(idx, 1);
      this.scene.remove(h.rig.group);
      this.takedowns++;
      this.spawnCash(h.x, h.z, h.role === 'cop' ? 120 : 65);
      if (h.role === 'cop') {
        this.addWanted(Math.min(5, this.wanted + 1));
      } else {
        // Respawn pedestrian elsewhere
        const rx = ROAD_XS[Math.floor(Math.random() * ROAD_XS.length)] + (Math.random() > 0.5 ? 6.4 : -6.4);
        const sz = (Math.random() - 0.5) * 120;
        const rig = createHumanRig(0x3bc2d4, 0x263242, 'npc');
        rig.group.position.set(rx, heightAt(rx, sz), sz);
        this.scene.add(rig.group);
        this.npcs.push({ role: 'npc', rig, x: rx, z: sz, hp: 45, tx: rx, tz: sz + 15, t: 3, ph: 0, panicT: 0, atkCd: 0 });
      }
    }
  }

  private walkHumanTo(h: HumanEntity, tx: number, tz: number, sp: number, dt: number): void {
    const dx = tx - h.x;
    const dz = tz - h.z;
    const d = Math.hypot(dx, dz) || 1;
    const m = Math.min(sp * dt, d);
    h.x = clamp(h.x + (dx / d) * m, -190, 190);
    h.z = clamp(h.z + (dz / d) * m, -190, 190);
    const [cx, cz] = this.resolveBuildingCollision(h.x, h.z, 0.45);
    h.x = cx;
    h.z = cz;
    h.rig.group.position.set(h.x, heightAt(h.x, h.z), h.z);
    if (d > 0.35 && sp > 0.1) {
      const targetYaw = Math.atan2(-dx, -dz);
      let diff = targetYaw - h.rig.group.rotation.y;
      while (diff > Math.PI) diff -= TAU;
      while (diff < -Math.PI) diff += TAU;
      h.rig.group.rotation.y += diff * Math.min(1, dt * 9);
    }
    h.ph += dt * (1.8 + sp * 1.4);
    const sw = sp > 0.2 ? Math.sin(h.ph) * 0.65 * Math.min(1, sp / 4.5) : 0;
    h.rig.leftLeg.rotation.x = sw;
    h.rig.rightLeg.rotation.x = -sw;
    h.rig.leftArm.rotation.x = -sw * 0.7;
    h.rig.rightArm.rotation.x = h.role === 'cop' && sp < 1 ? -1.4 : sw * 0.7;
  }

  private applyTime(): void {
    this.phase = ((this.dayT / DAY_LEN) + 0.16) % 1;
    const e = Math.sin(this.phase * TAU);
    this.dl = clamp(e * 2.2 + 0.28, 0, 1);
    const warm = clamp(1 - Math.abs(e) * 5.2, 0, 1) * 0.92;

    const u = this.skyMat.uniforms;
    this._sd.set(Math.cos(this.phase * TAU) * 0.85, e, 0.5).normalize();
    u.sunDir.value.copy(this._sd);
    u.top.value.copy(this._cNt).lerp(this._cDt, this.dl);
    u.hor.value.copy(this._cNh).lerp(this._cDh, this.dl).lerp(this._cDusk, warm);
    u.sunC.value
      .setRGB(1, lerp(0.55, 0.92, clamp(e * 2.4, 0, 1)), lerp(0.45, 0.8, clamp(e * 2.4, 0, 1)))
      .multiplyScalar(this.dl);

    this.scene.fog!.color.copy(u.hor.value).multiplyScalar(0.94);
    (this.scene.fog as THREE.FogExp2).density = lerp(0.0046, 0.0025, this.dl);

    this._ldir.copy(this._sd);
    this._ldir.y = Math.max(this._ldir.y, 0.14);
    this._ldir.normalize();
    this.sun.intensity = 3.1 * this.dl;
    const w = clamp(e * 3, 0, 1);
    this.sun.color.setRGB(1, lerp(0.58, 0.95, w), lerp(0.44, 0.86, w));
    this.hemi.intensity = 0.28 + 0.95 * this.dl;
    this.scene.environmentIntensity = 0.24 + 0.38 * this.dl;
    this.renderer.toneMappingExposure = lerp(0.84, 1.08, this.dl);

    (this.stars.material as THREE.PointsMaterial).opacity = clamp(1 - this.dl * 2.4, 0, 1);

    // City neon, skyscraper lights & streetlights at dusk/night
    const nightBoost = clamp(1 - this.dl, 0, 1);
    for (const m of this.buildingWindowMats) m.emissiveIntensity = lerp(0.12, 1.35, nightBoost);
    for (const m of this.buildingNeonMats) m.emissiveIntensity = lerp(0.7, 2.2, nightBoost);
    for (const m of this.streetBulbMats) m.emissiveIntensity = lerp(0.15, 2.4, nightBoost);

    const cloudShade = lerp(0.28, 1.0, this.dl);
    for (const cg of this.clouds) {
      for (const child of cg.children) {
        const sp = child as THREE.Sprite;
        sp.material.color.setRGB(cloudShade + warm * 0.26, cloudShade + warm * 0.08, cloudShade);
      }
    }
  }

  private getDistrictName(): string {
    if (this.P.x > 46 && this.P.x < 96 && Math.abs(this.P.z) < 40) return 'EAST BAY BRIDGE';
    if (this.P.x > 75) return 'VINEWOOD HILLS';
    if (Math.hypot(this.P.x - LAKE.x, this.P.z - LAKE.z) < 48) return 'MIRROR LAKE';
    if (isInCityDistrict(this.P.x, this.P.z)) {
      return this.P.x > 0 ? 'OCEAN BOULEVARD' : 'LOS VICE DOWNTOWN';
    }
    return 'COASTAL VALLEY';
  }

  private getObjectiveText(): string {
    if (this.wanted > 0) {
      return this.wantedLoseT < 11
        ? '警察の視界から逃げ切れ（またはPAY N SPRAYへ）'
        : '警察の追跡中！車や路地で逃げよう';
    }
    if (!this.stuntDone) return '高速道路のジャンプ台でスタントジャンプを決める';
    if (this.cash < 800) return '街をドライブ・ミッションや探索で$800稼ぐ';
    return 'フリーローム：ロス・ヴァイスを自由に駆け巡ろう';
  }

  private emitHud(): void {
    const night = this.dl < 0.35;
    const hh = (6 + this.phase * 24) % 24;
    const timeStr = `${String(Math.floor(hh)).padStart(2, '0')}:${String(Math.floor((hh % 1) * 60)).padStart(2, '0')}`;
    const viewYaw = this.activeCar ? this.activeCar.yaw : this.P.yaw;
    const yawDeg = (((-viewYaw * 180) / Math.PI) % 360 + 360) % 360;

    let promptText = '';
    if (this.activeCar) {
      promptText = '';
    } else if (this.promptKind === 'car' && this.promptCar) {
      promptText = `${this.isTouch ? 'ACT' : 'E'}：${this.promptCar.rig.name.split(' · ')[0]}に乗る`;
    } else if (this.promptKind === 'ammo') {
      promptText = `${this.isTouch ? 'ACT' : 'E'}：弾薬・アーマー補給 ($50)`;
    }

    const radarBlips: RadarBlip[] = [
      { x: this.payNSpray.x, z: this.payNSpray.z, kind: 'paynspray' },
      ...(this.ammoCrate.ready ? [{ x: this.ammoCrate.x, z: this.ammoCrate.z, kind: 'ammo' as const }] : []),
      ...STUNT_RAMPS.map((r) => ({ x: r.x, z: r.z, kind: 'ramp' as const })),
      ...this.vehicles
        .filter((v) => v !== this.activeCar)
        .map((v) => ({ x: v.x, z: v.z, kind: (v.aiMode === 'police' ? 'cop' : 'car') as 'cop' | 'car' })),
      ...this.cops.map((c) => ({ x: c.x, z: c.z, kind: 'cop' as const })),
    ];

    this.callbacks.onHud({
      hp: Math.max(0, Math.round(this.P.hp)),
      armor: Math.max(0, Math.round(this.P.armor)),
      st: Math.max(0, Math.round(this.P.st)),
      cash: this.cash,
      wanted: this.wanted,
      wantedBlink: this.wanted > 0 && this.wantedLoseT < 12.2,
      weapon: this.weapon,
      ammo: { ...this.ammo },
      aiming: this.aiming,
      driving: Boolean(this.activeCar),
      vehicleName: this.activeCar ? this.activeCar.rig.name : '',
      speedKmh: this.activeCar ? Math.round(Math.abs(this.activeCar.speed) * 4.4) : 0,
      headlights: Boolean(this.activeCar?.lightsOn),
      sirenOn: Boolean(this.activeCar?.sirenOn),
      radioName: this.audio.getRadioName(),
      thirdPerson: this.P.third,
      day: Math.floor(this.dayT / DAY_LEN) + 1,
      timeStr,
      isNight: night,
      posX: Math.round(this.P.x),
      posZ: Math.round(this.P.z),
      yawDeg,
      districtName: this.getDistrictName(),
      promptText,
      objectiveText: this.getObjectiveText(),
      isTouch: this.isTouch,
      running: this.P.run,
      damageFlash: this.dmgFlashT > 0,
      nightFactor: 1 - this.dl,
      radarBlips,
    });
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost(true);
    };
    const onContextRestored = () => {
      this.callbacks.onContextLost(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const onPointerLock = () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) {
        this.aiming = false;
        this.firing = false;
      }
    };
    document.addEventListener('pointerlockchange', onPointerLock);

    const onMouseMove = (e: MouseEvent) => {
      if (this.locked) {
        const sens = this.aiming ? 0.0012 : 0.0022;
        this.P.yaw -= e.movementX * sens;
        this.P.pitch = clamp(this.P.pitch - e.movementY * sens * 0.85, -1.15, 1.15);
      }
    };
    document.addEventListener('mousemove', onMouseMove);

    const onMouseDown = (e: MouseEvent) => {
      if (this.locked && e.button === 0) {
        this.setFiring(true);
      } else if (this.locked && e.button === 2) {
        this.toggleAim(true);
      } else if (this.started && !this.dead && !this.isTouch && !this.locked && e.target === canvas) {
        canvas.requestPointerLock?.();
      }
    };
    document.addEventListener('mousedown', onMouseDown);

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) this.setFiring(false);
      if (e.button === 2) this.toggleAim(false);
    };
    document.addEventListener('mouseup', onMouseUp);

    const onKeyDown = (e: KeyboardEvent) => {
      this.keys[e.code] = true;
      if (e.code === 'Space') e.preventDefault();
      if (!e.repeat) {
        if (e.code === 'KeyE' || e.code === 'KeyF') this.interact();
        if (e.code === 'KeyV') this.toggleView();
        if (e.code === 'KeyQ') this.switchWeapon();
        if (e.code === 'KeyL') this.toggleHeadlights();
        if (e.code === 'KeyR') this.cycleRadio();
        if (e.code === 'Digit1') this.selectWeapon('fist');
        if (e.code === 'Digit2') this.selectWeapon('pistol');
        if (e.code === 'Digit3') this.selectWeapon('assault');
        if (e.code === 'Digit4') this.selectWeapon('sniper');
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    this.cleanupFns.push(() => {
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      document.removeEventListener('pointerlockchange', onPointerLock);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      this.step();
      this.renderer.render(this.scene, this.camera);
      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    if (this.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private updateVehicleSuspension(v: VehicleEntity, dt: number, braking: boolean): void {
    const fx = -Math.sin(v.yaw);
    const fz = -Math.cos(v.yaw);
    const rx = Math.cos(v.yaw);
    const rz = -Math.sin(v.yaw);

    const groundY = heightAt(v.x, v.z);
    if (v.y > groundY + 0.12 || v.yv > 0.1) {
      v.yv -= 21 * dt;
      v.y += v.yv * dt;
      v.airTime += dt;
      if (v.y <= groundY) {
        if (v === this.activeCar && v.airTime > 0.65) {
          this.stuntDone = true;
          this.cash += 250;
          this.audio.playCashPickup();
          this.callbacks.onToast('STUNT JUMP COMPLETED! +$250');
        }
        v.y = groundY;
        v.yv = 0;
        v.airTime = 0;
      }
    } else {
      const slopeBoost = (groundY - v.y) / Math.max(dt, 0.008);
      if (v === this.activeCar && Math.abs(v.speed) > 15 && slopeBoost > 2.2) {
        // Launch off ramp!
        v.yv = Math.min(11, slopeBoost * 0.85);
      }
      v.y = groundY;
    }

    const hF = heightAt(v.x + fx * 1.42, v.z + fz * 1.42);
    const hB = heightAt(v.x - fx * 1.42, v.z - fz * 1.42);
    const hR = heightAt(v.x + rx * 0.96, v.z + rz * 0.96);
    const hL = heightAt(v.x - rx * 0.96, v.z - rz * 0.96);

    const targetPitch = v.y > groundY + 0.2 ? -v.yv * 0.035 : Math.atan2(hF - hB, 2.84);
    const targetRoll =
      Math.atan2(hR - hL, 1.92) + v.steer * Math.min(1, Math.abs(v.speed) / 14) * 0.09;
    v.pitch = THREE.MathUtils.damp(v.pitch, targetPitch, 9, dt);
    v.roll = THREE.MathUtils.damp(v.roll, targetRoll, 9, dt);
    v.wheelSpin -= (v.speed * dt) / v.rig.wheelRadius;

    v.rig.group.position.set(v.x, v.y, v.z);
    v.rig.group.rotation.y = v.yaw;
    v.rig.bodyGroup.rotation.x = v.pitch;
    v.rig.bodyGroup.rotation.z = v.roll;
    v.rig.wheelPivots[0].rotation.y = v.steer;
    v.rig.wheelPivots[1].rotation.y = v.steer;
    for (const sp of v.rig.wheelSpinners) sp.rotation.x = v.wheelSpin;
    v.rig.tailLensMat.emissiveIntensity = braking ? 2.4 : v.lightsOn ? 0.9 : 0.25;

    // Flashing red/blue police lightbar
    if (v.rig.sirenRedMat && v.rig.sirenBlueMat) {
      const flash = v.sirenOn || (v.aiMode === 'police' && this.wanted > 0);
      if (flash) {
        const phase = Math.floor(this.ttime * 10) % 2 === 0;
        v.rig.sirenRedMat.emissiveIntensity = phase ? 3.2 : 0.2;
        v.rig.sirenBlueMat.emissiveIntensity = phase ? 0.2 : 3.2;
      } else {
        v.rig.sirenRedMat.emissiveIntensity = 0.25;
        v.rig.sirenBlueMat.emissiveIntensity = 0.25;
      }
    }
  }

  private step(): void {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const active = this.started && !this.dead;

    this.ttime += dt;
    for (const u of this.windUniforms) u.value = this.ttime;
    for (const u of this.waterUniforms) u.value = this.ttime;

    if (active) {
      this.dayT += dt;
      this.applyTime();

      if (this.dmgFlashT > 0) this.dmgFlashT = Math.max(0, this.dmgFlashT - dt);
      if (this.payNSpray.cooldown > 0) this.payNSpray.cooldown = Math.max(0, this.payNSpray.cooldown - dt);

      // Continuous auto-fire for assault rifle
      if (this.firing && this.weapon === 'assault' && !this.activeCar && this.atkCd <= 0) {
        this.attack();
      }

      const throttleIn =
        (this.keys.KeyW || this.keys.ArrowUp ? 1 : 0) -
        (this.keys.KeyS || this.keys.ArrowDown ? 1 : 0) -
        this.joy.y;
      const strafeIn =
        (this.keys.KeyD || this.keys.ArrowRight ? 1 : 0) -
        (this.keys.KeyA || this.keys.ArrowLeft ? 1 : 0) +
        this.joy.x;

      let moving = false;
      let wantRun = false;

      if (this.activeCar) {
        // ---- Active Player Driving ----
        const v = this.activeCar;
        const isSport = v.rig.kind === 'supercar' || v.rig.kind === 'police';
        const handbrake = Boolean(this.keys.Space);
        const accel = clamp(throttleIn, -1, 1);
        const steerInput = clamp(-strafeIn, -1, 1);
        const wetCar = nearWater(v.x, v.z);
        const maxFwd = wetCar ? 15 : isSport ? 36 : 28;
        const maxRev = -11;
        const accelRate = isSport ? 22 : 16.5;

        if (handbrake) {
          v.speed = THREE.MathUtils.damp(v.speed, 0, 7.2, dt);
        } else if (accel > 0.08) {
          v.speed = v.speed < -0.5 ? v.speed + 32 * dt : Math.min(maxFwd, v.speed + accel * accelRate * dt);
        } else if (accel < -0.08) {
          v.speed = v.speed > 0.5 ? v.speed - 34 * dt : Math.max(maxRev, v.speed + accel * 13 * dt);
        } else {
          v.speed = THREE.MathUtils.damp(v.speed, 0, wetCar ? 2.5 : 1.15, dt);
        }

        v.steer = THREE.MathUtils.damp(v.steer, steerInput * 0.52, 10, dt);
        if (Math.abs(v.speed) > 0.25) {
          const turnDir = v.speed >= 0 ? 1 : -1;
          const speedTurn = Math.min(1, Math.abs(v.speed) / 4.2);
          v.yaw += v.steer * turnDir * speedTurn * 2.25 * dt;
        }

        const fx = -Math.sin(v.yaw);
        const fz = -Math.cos(v.yaw);
        v.x = clamp(v.x + fx * v.speed * dt, -193, 193);
        v.z = clamp(v.z + fz * v.speed * dt, -193, 193);

        const [bx, bz] = this.resolveBuildingCollision(v.x, v.z, 1.48);
        if (bx !== v.x || bz !== v.z) v.speed *= 0.45;
        v.x = bx;
        v.z = bz;

        this.near(v.x, v.z, (o) => {
          const dx = v.x - o.x;
          const dz = v.z - o.z;
          const d = Math.hypot(dx, dz);
          const m = o.r + 1.45;
          if (d < m) {
            const k = (m - d) / (d || 1);
            v.x += dx * k;
            v.z += dz * k;
            v.speed *= 0.5;
          }
        });

        // Vehicle-to-vehicle collisions
        for (const other of this.vehicles) {
          if (other === v) continue;
          const dx = v.x - other.x;
          const dz = v.z - other.z;
          const d = Math.hypot(dx, dz);
          if (d < 2.95) {
            const k = (2.95 - d) / (d || 1);
            v.x += dx * k * 0.5;
            v.z += dz * k * 0.5;
            other.x -= dx * k * 0.5;
            other.z -= dz * k * 0.5;
            if (Math.abs(v.speed) > 8) {
              this.audio.burst(380, 0.14, 0.25);
              if (other.aiMode === 'police') this.addWanted(Math.max(2, this.wanted));
            }
            v.speed *= 0.65;
          }
        }

        // Vehicle impacts on pedestrians/cops/deer
        if (Math.abs(v.speed) > 7.5) {
          for (const h of [...this.cops, ...this.npcs]) {
            if (Math.hypot(h.x - v.x, h.z - v.z) < 2.15) {
              this.damageHuman(h, 80);
            }
          }
        }

        // Pay 'n' Spray garage check
        if (
          this.payNSpray.cooldown <= 0 &&
          Math.hypot(v.x - this.payNSpray.x, v.z - this.payNSpray.z) < 4.5
        ) {
          this.payNSpray.cooldown = 8;
          const cost = this.cash >= 100 ? 100 : 0;
          this.cash -= cost;
          this.wanted = 0;
          this.wantedLoseT = 0;
          this.P.hp = 100;
          if (v.rig.kind !== 'police') {
            v.rig.paintMat.color.setHex(VICE_CAR_COLORS[Math.floor(Math.random() * VICE_CAR_COLORS.length)]);
          }
          this.audio.playPayNSpray();
          this.spawnBurst(v.x, v.y + 1.2, v.z, 18, 0.9, 0.95, 1.0, 3.2, 4);
          this.callbacks.onToast(
            cost > 0 ? "PAY 'N' SPRAY：手配解除＆リペイント (-$100)" : "PAY 'N' SPRAY：手配解除！",
          );
        }

        const braking = handbrake || (accel < -0.1 && v.speed > 0.4);
        this.updateVehicleSuspension(v, dt, braking);

        if (Math.abs(v.speed) > 5 && Math.random() < dt * 20) {
          const rx = Math.cos(v.yaw);
          const rz = -Math.sin(v.yaw);
          for (const side of [-0.9, 0.9]) {
            const wx = v.x + Math.sin(v.yaw) * 1.4 + rx * side;
            const wz = v.z + Math.cos(v.yaw) * 1.4 + rz * side;
            this.spawnParticle(
              wx,
              v.y + 0.18,
              wz,
              (Math.random() - 0.5) * 1.2,
              0.7 + Math.random(),
              (Math.random() - 0.5) * 1.2,
              0.42,
              wetCar ? 7.5 : 1.0,
              wetCar ? 0.72 : 0.6,
              wetCar ? 0.85 : 0.58,
              wetCar ? 0.92 : 0.55,
            );
          }
        }

        this.P.x = v.x;
        this.P.z = v.z;
        this.P.y = 0;
        this.P.st = clamp(this.P.st + 16 * dt, 0, 100);
        this.audio.updateEngine(true, Math.abs(v.speed), accel > 0.1, isSport);
        this.audio.updateRadio(true, dt);
      } else {
        // ---- On-Foot Movement ----
        this.audio.updateEngine(false, 0, false);
        let f = throttleIn;
        let sdx = strafeIn;
        const len = Math.hypot(f, sdx);
        if (len > 1) {
          f /= len;
          sdx /= len;
        }
        moving = len > 0.1;
        const wet = nearWater(this.P.x, this.P.z);
        wantRun = (this.keys.ShiftLeft || this.P.run) && moving && this.P.st > 2 && !wet && !this.aiming;
        let sp = wantRun ? 9.5 : this.aiming ? 3.1 : 5.4;
        if (wet) sp *= 0.55;

        this.P.st = clamp(this.P.st + (wantRun ? -16 : moving ? 10 : 18) * dt, 0, 100);
        this.P.x = clamp(
          this.P.x + (-Math.sin(this.P.yaw) * f + Math.cos(this.P.yaw) * sdx) * sp * dt,
          -196,
          196,
        );
        this.P.z = clamp(
          this.P.z + (-Math.cos(this.P.yaw) * f - Math.sin(this.P.yaw) * sdx) * sp * dt,
          -196,
          196,
        );

        const [bx, bz] = this.resolveBuildingCollision(this.P.x, this.P.z, 0.48);
        this.P.x = bx;
        this.P.z = bz;

        this.near(this.P.x, this.P.z, (o) => {
          const dx = this.P.x - o.x;
          const dz = this.P.z - o.z;
          const d = Math.hypot(dx, dz);
          const m = o.r + 0.45;
          if (d < m) {
            const k = (m - d) / (d || 1);
            this.P.x += dx * k;
            this.P.z += dz * k;
          }
        });
        for (const v of this.vehicles) {
          const cdx = this.P.x - v.x;
          const cdz = this.P.z - v.z;
          const cd = Math.hypot(cdx, cdz);
          if (cd < 2.05) {
            const k = (2.05 - cd) / (cd || 1);
            this.P.x += cdx * k;
            this.P.z += cdz * k;
          }
        }

        const floorOnFoot = heightAt(this.P.x, this.P.z);
        if ((this.jumpQ || this.keys.Space) && this.P.y <= 0.02) {
          this.P.yv = 7.4;
          this.P.st = Math.max(0, this.P.st - 5);
        }
        this.jumpQ = false;
        this.P.yv -= 18 * dt;
        this.P.y = Math.max(0, this.P.y + this.P.yv * dt);
        if (this.P.y === 0) this.P.yv = 0;

        if (moving && this.P.y < 0.05) {
          this.walkPhase += dt * (wantRun ? 13 : 8.5);
          this.stepT -= dt * (wantRun ? 1.6 : 1);
          if (this.stepT <= 0) {
            this.stepT = 0.4;
            this.audio.burst(wet ? 1400 : 380, 0.08, 0.09, wet ? 'bandpass' : 'lowpass');
            if (wet) this.spawnBurst(this.P.x, floorOnFoot + 0.1, this.P.z, 4, 0.72, 0.85, 0.92, 1.4, 7);
          }
        }
      }

      // ---- AI Traffic & Police Cruisers ----
      let nearestSirenDist = 999;
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const v = this.vehicles[vi];
        if (v === this.activeCar) {
          if (v.sirenOn) nearestSirenDist = 0;
          continue;
        }
        if (v.aiMode === 'parked') {
          v.speed = THREE.MathUtils.damp(v.speed, 0, 5, dt);
          this.updateVehicleSuspension(v, dt, false);
          continue;
        }

        if (v.aiMode === 'traffic') {
          const dirs: Array<[number, number, number]> = [
            [0, 1, Math.PI],
            [0, -1, 0],
            [1, 0, -Math.PI / 2],
            [-1, 0, Math.PI / 2],
          ];
          const [dx, dz, targetYaw] = dirs[v.aiDir];
          v.yaw = targetYaw;
          v.x += dx * v.speed * dt;
          v.z += dz * v.speed * dt;
          if (v.z > 76) {
            v.aiDir = 1;
            v.x = v.aiAxisCoord + 2.3;
          } else if (v.z < -76) {
            v.aiDir = 0;
            v.x = v.aiAxisCoord - 2.3;
          } else if (v.x > 30 && Math.abs(v.z) !== 24) {
            v.aiDir = 3;
            v.z = v.aiAxisCoord + 2.3;
          } else if (v.x < -76) {
            v.aiDir = 2;
            v.z = v.aiAxisCoord - 2.3;
          }
          this.updateVehicleSuspension(v, dt, false);
        } else if (v.aiMode === 'police') {
          const pdx = this.P.x - v.x;
          const pdz = this.P.z - v.z;
          const pd = Math.hypot(pdx, pdz);
          if (this.wanted === 0) {
            v.sirenOn = false;
            v.lightsOn = false;
            this.applyVehicleLights(v);
            v.speed = THREE.MathUtils.damp(v.speed, 0, 3, dt);
          } else {
            v.sirenOn = true;
            nearestSirenDist = Math.min(nearestSirenDist, pd);
            const targetYaw = Math.atan2(-pdx, -pdz);
            let diff = targetYaw - v.yaw;
            while (diff > Math.PI) diff -= TAU;
            while (diff < -Math.PI) diff += TAU;
            v.steer = clamp(diff, -0.5, 0.5);
            v.yaw += v.steer * 2.1 * dt;
            const targetSpd = pd > 12 ? 19 + this.wanted * 1.6 : 0;
            v.speed = THREE.MathUtils.damp(v.speed, targetSpd, 2.8, dt);
            v.x = clamp(v.x - Math.sin(v.yaw) * v.speed * dt, -188, 188);
            v.z = clamp(v.z - Math.cos(v.yaw) * v.speed * dt, -188, 188);
            const [bx, bz] = this.resolveBuildingCollision(v.x, v.z, 1.5);
            v.x = bx;
            v.z = bz;
            if (pd < 3.2 && this.activeCar && Math.abs(v.speed) > 6) {
              this.hurt(6);
              v.speed *= -0.35;
            }
          }
          this.updateVehicleSuspension(v, dt, v.speed < 1);
        }
      }
      this.audio.updateSiren(nearestSirenDist < 95, nearestSirenDist, this.ttime);

      // ---- Pedestrians & Police Foot Pursuit ----
      for (const n of this.npcs) {
        if (n.panicT > 0) {
          n.panicT -= dt;
          const dx = n.x - this.P.x;
          const dz = n.z - this.P.z;
          const d = Math.hypot(dx, dz) || 1;
          this.walkHumanTo(n, n.x + (dx / d) * 14, n.z + (dz / d) * 14, 5.2, dt);
        } else {
          n.t -= dt;
          if (n.t <= 0 || Math.hypot(n.tx - n.x, n.tz - n.z) < 0.8) {
            n.tx = clamp(n.x + (this.rng.next() - 0.5) * 28, -80, 35);
            n.tz = clamp(n.z + (this.rng.next() - 0.5) * 28, -80, 80);
            n.t = 3 + this.rng.next() * 5;
          }
          this.walkHumanTo(n, n.tx, n.tz, 1.6, dt);
        }
      }

      if (this.wanted > 0) {
        const wantCops = Math.min(5, this.wanted + 1);
        if (this.cops.length < wantCops && Math.random() < dt * 0.7) {
          this.spawnPoliceUnit();
        }
      }

      let copSeeing = false;
      for (let i = this.cops.length - 1; i >= 0; i--) {
        const c = this.cops[i];
        const dx = this.P.x - c.x;
        const dz = this.P.z - c.z;
        const d = Math.hypot(dx, dz);
        if (this.wanted === 0) {
          if (d > 48) {
            this.scene.remove(c.rig.group);
            this.cops.splice(i, 1);
          } else {
            this.walkHumanTo(c, c.x, c.z, 0, dt);
          }
          continue;
        }
        if (d < 34) copSeeing = true;
        this.walkHumanTo(c, this.P.x, this.P.z, d > 11 ? 5.6 : 0, dt);
        c.atkCd -= dt;
        if (d < 28 && c.atkCd <= 0) {
          c.atkCd = 1.05 + Math.random() * 0.45;
          this.audio.playGunshot('cop');
          if (Math.random() < (this.activeCar ? 0.32 : 0.62)) {
            this.hurt(this.activeCar ? 4 : 7);
          }
        }
      }

      for (const v of this.vehicles) {
        if (v.aiMode === 'police' && Math.hypot(v.x - this.P.x, v.z - this.P.z) < 35) {
          copSeeing = true;
        }
      }

      // Wanted cooldown & escape reward
      if (this.wanted > 0) {
        if (copSeeing) {
          this.wantedLoseT = 14.5;
        } else {
          this.wantedLoseT -= dt;
          if (this.wantedLoseT <= 0) {
            this.wanted = 0;
            this.cash += 200;
            this.audio.playCashPickup();
            this.callbacks.onToast('警察を撒いた！ ESCAPE BONUS +$200');
          }
        }
      }

      // Cash pickups
      for (let i = this.cashDrops.length - 1; i >= 0; i--) {
        const cd = this.cashDrops[i];
        cd.life -= dt;
        cd.mesh.rotation.y += dt * 2.4;
        cd.mesh.position.y = heightAt(cd.x, cd.z) + Math.sin(this.ttime * 3 + i) * 0.1;
        if (Math.hypot(cd.x - this.P.x, cd.z - this.P.z) < 2.2) {
          this.cash += cd.amount;
          this.audio.playCashPickup();
          this.callbacks.onToast(`+$${cd.amount}`);
          this.scene.remove(cd.mesh);
          this.cashDrops.splice(i, 1);
          continue;
        }
        if (cd.life <= 0) {
          this.scene.remove(cd.mesh);
          this.cashDrops.splice(i, 1);
        }
      }

      // Hills deer
      for (const a of this.deer) {
        const dx = a.x - this.P.x;
        const dz = a.z - this.P.z;
        const d = Math.hypot(dx, dz);
        if (d < 18 || a.fleeT > 0) {
          a.fleeT = Math.max(0, a.fleeT - dt);
          const sp = 8.6;
          const m = (sp * dt) / (d || 1);
          a.x = clamp(a.x + dx * m, -192, 192);
          a.z = clamp(a.z + dz * m, -192, 192);
          a.rig.group.position.set(a.x, heightAt(a.x, a.z), a.z);
          a.rig.group.rotation.y = Math.atan2(dx, dz);
        }
      }

      // Weapon animations & recoil
      if (this.atkCd > 0) this.atkCd -= dt;
      this.swing = Math.max(0, this.swing - dt * 3.5);
      const bob = moving && this.P.y < 0.05 ? Math.sin(this.walkPhase) * 0.018 : Math.sin(this.ttime * 2) * 0.005;

      const gun = this.getActiveGunRig();
      for (const g of [this.pistolRig, this.assaultRig, this.sniperRig]) {
        const activeGun = g === gun && this.muzzleFlashT > 0;
        g.muzzleFlash.visible = activeGun;
        g.muzzleLight.intensity = activeGun ? 6.0 : 0;
        if (activeGun) g.muzzleFlash.rotation.z += dt * 40;
      }
      if (this.muzzleFlashT > 0) this.muzzleFlashT -= dt;

      if (this.tracerT > 0) {
        this.tracerT -= dt;
        this.tracerMat.opacity = clamp(this.tracerT / 0.085, 0, 1);
      } else {
        this.tracerMat.opacity = 0;
      }

      this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 16, dt);
      this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 12, dt);

      if (gun) {
        const baseX = this.aiming ? 0.0 : 0.25;
        const baseY = (this.aiming ? -0.115 : -0.22) + bob * (this.aiming ? 0.2 : 1);
        const baseZ = (this.aiming ? -0.32 : -0.43) + this.recoilKick * 0.09;
        gun.group.position.x = THREE.MathUtils.damp(gun.group.position.x, baseX, 18, dt);
        gun.group.position.y = THREE.MathUtils.damp(gun.group.position.y, baseY, 18, dt);
        gun.group.position.z = THREE.MathUtils.damp(gun.group.position.z, baseZ, 20, dt);
        gun.group.rotation.x = this.recoilKick * 0.14;
      }

      if (!this.ammoCrate.ready) {
        this.ammoCrate.t -= dt;
        if (this.ammoCrate.t <= 0) {
          this.ammoCrate.ready = true;
          this.ammoCrateMesh.visible = true;
        }
      }

      // Clouds & ambience
      for (const cg of this.clouds) {
        cg.position.x += dt * 2.5;
        if (cg.position.x > 400) cg.position.x = -400;
      }
      const riverVol = clamp(0.1 - Math.abs(this.P.x - riverX(this.P.z)) * 0.004, 0, 0.1);
      this.audio.updateAmbience(riverVol, this.dl, this.ttime);

      // ---- GTA Camera ----
      const floor = heightAt(this.P.x, this.P.z);
      if (this.activeCar) {
        const v = this.activeCar;
        const targetFov = 74 + Math.min(14, Math.abs(v.speed) * 0.42);
        if (Math.abs(this.camera.fov - targetFov) > 0.05) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
          this.camera.updateProjectionMatrix();
        }
        if (this.P.third) {
          this._targetVec.set(v.x, v.y + 1.45, v.z);
          this._camGoal.set(
            v.x + Math.sin(v.yaw) * 7.6,
            v.y + 3.2,
            v.z + Math.cos(v.yaw) * 7.6,
          );
          const camGround = heightAt(this._camGoal.x, this._camGoal.z) + 0.7;
          if (this._camGoal.y < camGround) this._camGoal.y = camGround;
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this._camGoal.x, 9, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this._camGoal.y, 9, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this._camGoal.z, 9, dt);
          this.camera.lookAt(this._targetVec);
        } else {
          const fx = -Math.sin(v.yaw);
          const fz = -Math.cos(v.yaw);
          const rx = Math.cos(v.yaw);
          const rz = -Math.sin(v.yaw);
          this.camera.position.set(v.x - rx * 0.36 + fx * 0.12, v.y + 1.28, v.z - rz * 0.36 + fz * 0.12);
          this.camera.rotation.y = v.yaw;
          this.camera.rotation.x = v.pitch * 0.65;
        }
      } else {
        this.playerRig.group.position.set(this.P.x, floor + this.P.y, this.P.z);
        this.playerRig.group.rotation.y = this.P.yaw;
        const limbSwing = moving && this.P.y < 0.05 ? Math.sin(this.walkPhase) * 0.68 : 0;
        this.playerRig.leftLeg.rotation.x = limbSwing;
        this.playerRig.rightLeg.rotation.x = -limbSwing;
        this.playerRig.leftArm.rotation.x = -limbSwing * 0.75;
        this.playerRig.rightArm.rotation.x =
          this.weapon !== 'fist' ? -1.35 : limbSwing * 0.75 - Math.sin(this.swing * Math.PI) * 1.4;

        const targetFov = this.aiming ? (this.weapon === 'sniper' ? 30 : 48) : wantRun ? 76 : 72;
        if (Math.abs(this.camera.fov - targetFov) > 0.05) {
          this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 11, dt);
          this.camera.updateProjectionMatrix();
        }

        if (this.P.third) {
          const distBack = this.aiming ? 2.4 : 4.6;
          const rightShift = this.aiming ? 0.62 : 0.42;
          const rx = Math.cos(this.P.yaw);
          const rz = -Math.sin(this.P.yaw);
          this._targetVec.set(
            this.P.x + rx * rightShift - Math.sin(this.P.yaw) * 12,
            floor + 1.62 + this.P.y + Math.sin(this.P.pitch) * 10,
            this.P.z + rz * rightShift - Math.cos(this.P.yaw) * 12,
          );
          this._camGoal.set(
            this.P.x + rx * rightShift + Math.sin(this.P.yaw) * distBack,
            floor + (this.aiming ? 1.85 : 2.28) + this.P.y - Math.sin(this.P.pitch) * 1.6,
            this.P.z + rz * rightShift + Math.cos(this.P.yaw) * distBack,
          );
          const camGround = heightAt(this._camGoal.x, this._camGoal.z) + 0.6;
          if (this._camGoal.y < camGround) this._camGoal.y = camGround;
          this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this._camGoal.x, 14, dt);
          this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this._camGoal.y, 14, dt);
          this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this._camGoal.z, 14, dt);
          this.camera.lookAt(this._targetVec);
        } else {
          const eyeBob = moving && this.P.y < 0.05 ? Math.abs(Math.sin(this.walkPhase)) * 0.04 : 0;
          this.camera.position.set(this.P.x, floor + 1.66 + this.P.y + eyeBob, this.P.z);
          this.camera.rotation.y = this.P.yaw;
          this.camera.rotation.x = clamp(this.P.pitch + this.recoilPitch, -1.15, 1.15);
        }
      }

      this.sun.position.set(this.P.x + this._ldir.x * 150, this._ldir.y * 150, this.P.z + this._ldir.z * 150);
      this.sun.target.position.set(this.P.x, floor, this.P.z);
      this.sky.position.copy(this.camera.position);
      this.stars.position.copy(this.camera.position);

      // Particles
      let pChanged = false;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        pChanged = true;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this.particlePosAttr.setXYZ(i, 0, -999, 0);
          continue;
        }
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const fade = p.life / p.maxLife;
        this.particlePosAttr.setXYZ(i, p.x, p.y, p.z);
        this.particleColAttr.setXYZ(i, p.r * fade, p.g * fade, p.b * fade);
      }
      if (pChanged) {
        this.particlePosAttr.needsUpdate = true;
        this.particleColAttr.needsUpdate = true;
      }

      // Prompt & HUD update at ~12 Hz
      this.hudT -= dt;
      if (this.hudT <= 0) {
        this.hudT = 0.085;
        this.promptKind = 'none';
        this.promptCar = null;
        if (!this.activeCar) {
          let bestD = 4.6;
          for (const v of this.vehicles) {
            const d = Math.hypot(v.x - this.P.x, v.z - this.P.z);
            if (d < bestD) {
              bestD = d;
              this.promptKind = 'car';
              this.promptCar = v;
            }
          }
          if (
            this.promptKind === 'none' &&
            this.ammoCrate.ready &&
            Math.hypot(this.ammoCrate.x - this.P.x, this.ammoCrate.z - this.P.z) < 3.4
          ) {
            this.promptKind = 'ammo';
          }
        }
        this.emitHud();
      }
    } else if (!this.started) {
      // GTA scenic skyline flyby on title screen
      const orbitAngle = this.ttime * 0.075;
      const cx = -18 + Math.sin(orbitAngle) * 44;
      const cz = Math.cos(orbitAngle) * 48;
      this.camera.position.set(cx, CITY_H + 14, cz);
      this.camera.lookAt(-18, CITY_H + 8, 0);
      this.sky.position.copy(this.camera.position);
      this.stars.position.copy(this.camera.position);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    for (const fn of this.cleanupFns) fn();
    this.audio.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
