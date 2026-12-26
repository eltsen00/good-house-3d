/**
 * 「安全」FeatureModule：将 Pinia `HouseState.safety` 映射到三层别墅三维实时特效。
 *
 * 覆盖验收闭环：
 * 1. 厨房 / 客厅火灾报警：灶台或客厅火源处的 3D 体积火焰 + 上升烟雾粒子池（预分配、零每帧分配）
 *    + 地面火光晕染 + 声光报警器红光脉冲警示；
 * 2. 地面 3D 发光绿色逃生疏散引导路径：动态流动箭头光带 + 引导粒子流，沿真实可通行过道指向玄关入户门外；
 * 3. 老人跌倒检测 3D 定位光环：实时追踪 Mixamo 真人角色位置，渲染脉冲 SOS 扩散波环与状态色切换（待呼叫/呼叫中/已派发）。
 *
 * 渲染预算红线：不向场景新增 PointLight 或阴影采样器（避免干扰 VillaLighting 的光源槽位与 16 单元阴影预算），
 * 全部光效使用低开销自定义 ShaderMaterial，支持 reset() 彻底复原与 dispose() 完整释放显存。
 */
import * as THREE from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { FlowParticles, makeFlowRoute, type FlowRoute } from '../green/FlowParticles';

type FireZone = 'kitchen' | 'living';

const FLAME_CAPACITY = 110;
const SMOKE_CAPACITY = 90;
const SPRINKLER_CAPACITY = 120;
const SPRINKLER_DURATION = 1.85;
const ESCAPE_PARTICLE_CAPACITY = 48;
const ESCAPE_FLOOR_Y = 0.088;
const ESCAPE_RIBBON_HALF_WIDTH = 0.19;
const FALL_RING_Y = 0.108;

// Verified 1F villa coordinates (metres, Y-up, 1F floor at y = 0.054).
const KITCHEN_STOVE_ORIGIN: readonly [number, number, number] = [-3.35, 1.0, -5.18];
const LIVING_FIRE_ORIGIN: readonly [number, number, number] = [4.15, 0.56, 1.75];
const KITCHEN_SENSOR_FALLBACK: readonly [number, number, number] = [-3.35, 2.95, -4.35];
const HALL_BEACON_FALLBACK: readonly [number, number, number] = [0.15, 2.95, 0.65];
const LIVING_BEACON_FALLBACK: readonly [number, number, number] = [4.15, 2.95, 1.8];
const EXIT_SAFE_POINT: readonly [number, number, number] = [-0.11, ESCAPE_FLOOR_Y, 7.6];

const KITCHEN_ESCAPE_POINTS: ReadonlyArray<readonly [number, number, number]> = [
  [-3.35, ESCAPE_FLOOR_Y, -4.1],
  [-3.1, ESCAPE_FLOOR_Y, -2.75],
  [-2.85, ESCAPE_FLOOR_Y, -0.55],
  [-1.15, ESCAPE_FLOOR_Y, -0.55],
  [0.15, ESCAPE_FLOOR_Y, -0.35],
  [0.15, ESCAPE_FLOOR_Y, 3.66],
  [-0.11, ESCAPE_FLOOR_Y, 5.75],
  EXIT_SAFE_POINT,
];

const LIVING_ESCAPE_POINTS: ReadonlyArray<readonly [number, number, number]> = [
  [2.45, ESCAPE_FLOOR_Y, 1.65],
  [1.65, ESCAPE_FLOOR_Y, 2.05],
  [0.15, ESCAPE_FLOOR_Y, 2.35],
  [0.15, ESCAPE_FLOOR_Y, 4.1],
  [-0.11, ESCAPE_FLOOR_Y, 5.75],
  EXIT_SAFE_POINT,
];

function markNonInteractive(object: THREE.Object3D): void {
  object.userData.pickable = false;
  object.userData.collidable = false;
  object.frustumCulled = false;
}

function locateOrFallback(
  root: THREE.Object3D,
  name: string,
  fallback: readonly [number, number, number],
  out: THREE.Vector3,
): THREE.Vector3 {
  const node = root.getObjectByName(name);
  if (node) {
    root.updateWorldMatrix(true, false);
    node.getWorldPosition(out);
    root.worldToLocal(out);
    if (Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z)) {
      return out;
    }
  }
  return out.set(fallback[0], fallback[1], fallback[2]);
}

function buildEscapeRibbonGeometry(
  points: ReadonlyArray<readonly [number, number, number]>,
  halfWidth: number,
): { geometry: THREE.BufferGeometry; totalLength: number } {
  const vectors = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const sampled: THREE.Vector3[] = [];
  const distances: number[] = [];

  let totalLength = 0;
  for (let seg = 0; seg < vectors.length - 1; seg += 1) {
    const start = vectors[seg]!;
    const end = vectors[seg + 1]!;
    const segLen = start.distanceTo(end);
    const steps = Math.max(2, Math.ceil(segLen / 0.25));
    for (let i = 0; i < steps; i += 1) {
      if (seg > 0 && i === 0) continue;
      const t = i / steps;
      const p = new THREE.Vector3().lerpVectors(start, end, t);
      if (sampled.length > 0) {
        totalLength += p.distanceTo(sampled[sampled.length - 1]!);
      }
      sampled.push(p);
      distances.push(totalLength);
    }
  }
  const last = vectors[vectors.length - 1]!;
  if (sampled.length > 0) {
    totalLength += last.distanceTo(sampled[sampled.length - 1]!);
  }
  sampled.push(last);
  distances.push(totalLength);

  const vertCount = sampled.length * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i < sampled.length; i += 1) {
    const prev = sampled[Math.max(0, i - 1)]!;
    const curr = sampled[i]!;
    const next = sampled[Math.min(sampled.length - 1, i + 1)]!;
    tangent.subVectors(next, prev);
    tangent.y = 0;
    if (tangent.lengthSq() < 1e-6) {
      tangent.set(0, 0, 1);
    } else {
      tangent.normalize();
    }
    side.set(-tangent.z, 0, tangent.x).multiplyScalar(halfWidth);

    const vIdx = i * 2;
    positions[vIdx * 3] = curr.x - side.x;
    positions[vIdx * 3 + 1] = curr.y;
    positions[vIdx * 3 + 2] = curr.z - side.z;

    positions[(vIdx + 1) * 3] = curr.x + side.x;
    positions[(vIdx + 1) * 3 + 1] = curr.y;
    positions[(vIdx + 1) * 3 + 2] = curr.z + side.z;

    const u = distances[i] ?? 0;
    uvs[vIdx * 2] = u;
    uvs[vIdx * 2 + 1] = 0;
    uvs[(vIdx + 1) * 2] = u;
    uvs[(vIdx + 1) * 2 + 1] = 1;

    if (i < sampled.length - 1) {
      const a = vIdx;
      const b = vIdx + 1;
      const c = vIdx + 2;
      const d = vIdx + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, totalLength };
}

function createEscapeRibbonMaterial(timeUniform: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uAlpha: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        float edgeDist = abs(vUv.y - 0.5) * 2.0;
        float rail = smoothstep(0.66, 0.92, edgeDist) * (1.0 - smoothstep(0.92, 1.0, edgeDist));
        // Forward-marching chevron arrows along +u (pointing outward toward the front exit)
        float chevCoord = fract((vUv.x - uTime * 1.65) * 1.45 + edgeDist * 0.42);
        float chevron = smoothstep(0.08, 0.24, chevCoord) * (1.0 - smoothstep(0.42, 0.58, chevCoord));
        float centerMask = 1.0 - smoothstep(0.58, 0.84, edgeDist);
        float baseGlow = (1.0 - smoothstep(0.0, 0.95, edgeDist)) * 0.26;
        float energy = baseGlow + rail * 0.72 + chevron * centerMask * 0.95;
        vec3 deepGreen = vec3(0.06, 0.72, 0.48);
        vec3 brightMint = vec3(0.42, 1.0, 0.78);
        vec3 color = mix(deepGreen, brightMint, clamp(chevron * centerMask + rail * 0.6, 0.0, 1.0));
        gl_FragColor = vec4(color, energy * uAlpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

function createPulseDiscMaterial(
  colorHex: number,
  timeUniform: { value: number },
  ringMode: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uAlpha: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: ringMode
      ? /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float r = length((vUv - 0.5) * 2.0);
          if (r > 1.0) discard;
          float wave1 = fract(uTime * 0.75);
          float wave2 = fract(uTime * 0.75 + 0.5);
          float ring1 = exp(-pow((r - wave1) * 14.0, 2.0)) * (1.0 - wave1);
          float ring2 = exp(-pow((r - wave2) * 14.0, 2.0)) * (1.0 - wave2);
          float core = (1.0 - smoothstep(0.08, 0.42, r)) * (0.45 + 0.25 * sin(uTime * 6.0));
          float alpha = clamp(core + (ring1 + ring2) * 0.95, 0.0, 1.0) * uAlpha;
          vec3 col = mix(uColor, vec3(1.0, 0.92, 0.82), core * 0.55);
          gl_FragColor = vec4(col, alpha);
          #include <colorspace_fragment>
        }
      `
      : /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float r = length((vUv - 0.5) * 2.0);
          if (r > 1.0) discard;
          float flicker = 0.82 + 0.18 * sin(uTime * 11.5) * cos(uTime * 7.3);
          float falloff = pow(1.0 - r, 2.2) * flicker;
          gl_FragColor = vec4(uColor, falloff * uAlpha);
          #include <colorspace_fragment>
        }
      `,
  });
}

function createAlarmBeaconMaterial(timeUniform: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uAlpha: { value: 0 },
      uColor: { value: new THREE.Color(0xff2a2a) },
    },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float pulse = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 13.8));
        float vertical = pow(clamp(vUv.y, 0.0, 1.0), 1.6);
        float alpha = vertical * pulse * uAlpha;
        gl_FragColor = vec4(uColor, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

export class SafetyModule implements FeatureModule {
  readonly id = 'safety';

  private rootModel: THREE.Object3D | null = null;
  private overlay: THREE.Group | null = null;
  private residentNode: THREE.Object3D | null = null;

  private readonly timeUniform = { value: 0 };
  private elapsed = 0;
  private fireBlend = 0;
  private fallBlend = 0;
  private activeZone: FireZone = 'kitchen';
  private active = false;
  private disposed = false;

  // Anchors (preallocated, no runtime Vector3 allocations)
  private readonly kitchenOrigin = new THREE.Vector3();
  private readonly livingOrigin = new THREE.Vector3();
  private readonly currentFireOrigin = new THREE.Vector3();
  private readonly sensorKitchenPos = new THREE.Vector3();
  private readonly hallBeaconPos = new THREE.Vector3();
  private readonly livingBeaconPos = new THREE.Vector3();
  private readonly residentPos = new THREE.Vector3();

  // Flame particle pool
  private flamePoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private flamePositions = new Float32Array(0);
  private flameVelocity = new Float32Array(0);
  private flameAges = new Float32Array(0);
  private flameLifetimes = new Float32Array(0);
  private flameSizes = new Float32Array(0);
  private flameLives = new Float32Array(0);
  private flameAlphaUniform = { value: 0 };

  // Smoke particle pool
  private smokePoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private smokePositions = new Float32Array(0);
  private smokeVelocity = new Float32Array(0);
  private smokeAges = new Float32Array(0);
  private smokeLifetimes = new Float32Array(0);
  private smokeSizes = new Float32Array(0);
  private smokeLives = new Float32Array(0);
  private smokeAlphaUniform = { value: 0 };
  private smokeSteamUniform = { value: 0 };

  // Ceiling sprinkler water-mist pool (active during extinguish sequence)
  private sprinklerPoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private sprinklerPositions = new Float32Array(0);
  private sprinklerVelocity = new Float32Array(0);
  private sprinklerAges = new Float32Array(0);
  private sprinklerLifetimes = new Float32Array(0);
  private sprinklerSizes = new Float32Array(0);
  private sprinklerLives = new Float32Array(0);
  private sprinklerAlphaUniform = { value: 0 };
  private extinguishing = false;
  private extinguishElapsed = 0;
  private onExtinguishComplete: (() => void) | null = null;

  // Fire base glow, volumetric flame tongues & ceiling alarm cones
  private fireGlowMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  private fireCoreGroup: THREE.Group | null = null;
  private alarmGroup: THREE.Group | null = null;
  private alarmBeaconMeshes: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[] = [];
  private alarmConeMaterials: THREE.ShaderMaterial[] = [];

  // Resident torso bone for centered fall SOS halo
  private residentHipsNode: THREE.Object3D | null = null;

  // 3D Floor escape route ribbons + flowing particles + outdoor safe beacon
  private kitchenRibbon: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private livingRibbon: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private escapeParticles: FlowParticles | null = null;
  private kitchenRoute: FlowRoute | null = null;
  private livingRoute: FlowRoute | null = null;
  private exitBeaconMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;

  // Fall SOS marker
  private fallRingMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  private fallPillarMesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> | null = null;

  // Owned disposable resources
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  /** Exposed for automated verification tests without reading private fields. */
  get isFireVisible(): boolean {
    return Boolean(this.flamePoints?.visible);
  }

  get isEscapePathVisible(): boolean {
    return Boolean(this.kitchenRibbon?.visible || this.livingRibbon?.visible);
  }

  get isFallMarkerVisible(): boolean {
    return Boolean(this.fallRingMesh?.visible);
  }

  get currentFireZone(): FireZone {
    return this.activeZone;
  }

  get isSprinklerActive(): boolean {
    return this.extinguishing;
  }

  /**
   * Starts a 1.85s 3D ceiling sprinkler mist sequence that visibly suppresses
   * the active fire into white steam and invokes `onComplete` once doused.
   */
  startSprinklerExtinguish(onComplete?: () => void): void {
    if (!this.active || this.disposed) {
      onComplete?.();
      return;
    }
    this.extinguishing = true;
    this.extinguishElapsed = 0;
    this.onExtinguishComplete = onComplete ?? null;
    for (let i = 0; i < SPRINKLER_CAPACITY; i += 1) {
      this.spawnSprinkler(i, true);
    }
  }

  init(_scene: THREE.Scene, rootModel: THREE.Object3D): void {
    if (this.disposed) {
      throw new Error('SafetyModule cannot be re-initialized after disposal.');
    }
    this.rootModel = rootModel;
    this.residentNode = rootModel.getObjectByName('Character_Resident') ?? null;

    // Resolve fire & alarm anchors from model nodes when present, else exact villa defaults.
    locateOrFallback(rootModel, 'Kitchen_Stove', KITCHEN_STOVE_ORIGIN, this.kitchenOrigin);
    // Keep fire on stove burner surface rather than cabinet center.
    this.kitchenOrigin.y = Math.max(this.kitchenOrigin.y, 0.98);
    if (Math.abs(this.kitchenOrigin.x) < 0.01 && Math.abs(this.kitchenOrigin.z) < 0.01) {
      this.kitchenOrigin.set(...KITCHEN_STOVE_ORIGIN);
    }

    locateOrFallback(
      rootModel,
      'Living_CoffeeTable_Curated',
      LIVING_FIRE_ORIGIN,
      this.livingOrigin,
    );
    this.livingOrigin.y = Math.max(this.livingOrigin.y, 0.56);

    locateOrFallback(rootModel, 'Sensor_Fire_Kitchen', KITCHEN_SENSOR_FALLBACK, this.sensorKitchenPos);
    locateOrFallback(rootModel, 'Alarm_Beacon_Hall', HALL_BEACON_FALLBACK, this.hallBeaconPos);
    this.livingBeaconPos.set(...LIVING_BEACON_FALLBACK);
    this.currentFireOrigin.copy(this.kitchenOrigin);

    const overlay = new THREE.Group();
    overlay.name = 'Safety_Overlay';
    markNonInteractive(overlay);
    this.overlay = overlay;

    this.buildFireAndSmoke(overlay);
    this.buildAlarmBeacons(overlay);
    this.buildEscapeRoutes(overlay);
    this.buildFallMarker(overlay);

    rootModel.add(overlay);
    this.active = true;
    this.reset();
  }

  private buildFireAndSmoke(parent: THREE.Group): void {
    // 1. Volumetric additive flame pool
    this.flamePositions = new Float32Array(FLAME_CAPACITY * 3);
    this.flameVelocity = new Float32Array(FLAME_CAPACITY * 3);
    this.flameAges = new Float32Array(FLAME_CAPACITY);
    this.flameLifetimes = new Float32Array(FLAME_CAPACITY);
    this.flameSizes = new Float32Array(FLAME_CAPACITY);
    this.flameLives = new Float32Array(FLAME_CAPACITY);

    const flameGeo = new THREE.BufferGeometry();
    flameGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.flamePositions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    flameGeo.setAttribute(
      'aLife',
      new THREE.BufferAttribute(this.flameLives, 1).setUsage(THREE.DynamicDrawUsage),
    );
    flameGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(this.flameSizes, 1).setUsage(THREE.DynamicDrawUsage),
    );
    const flameMat = new THREE.ShaderMaterial({
      uniforms: { uAlpha: this.flameAlphaUniform },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NormalBlending,
      vertexShader: /* glsl */ `
        attribute float aLife;
        attribute float aSize;
        varying float vLife;
        void main() {
          vLife = aLife;
          vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewPos;
          float grow = sin(clamp(aLife, 0.0, 1.0) * 3.14159);
          gl_PointSize = clamp(aSize * (0.68 + 0.82 * grow) * 230.0 / max(-viewPos.z, 1.1), 8.0, 92.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying float vLife;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float core = 1.0 - smoothstep(0.0, 0.55, r);
          float body = pow(1.0 - r, 1.35);
          float fade = smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.58, 1.0, vLife));
          vec3 coreWhite = vec3(1.0, 0.96, 0.55);
          vec3 midOrange = vec3(1.0, 0.42, 0.03);
          vec3 tipRed = vec3(0.84, 0.09, 0.01);
          vec3 col = mix(midOrange, coreWhite, core * (1.0 - vLife * 0.65));
          col = mix(col, tipRed, smoothstep(0.42, 0.9, vLife));
          gl_FragColor = vec4(col, clamp(body * 1.15, 0.0, 1.0) * fade * uAlpha * 0.96);
          #include <colorspace_fragment>
        }
      `,
    });
    this.geometries.push(flameGeo);
    this.materials.push(flameMat);

    const flamePoints = new THREE.Points(flameGeo, flameMat);
    flamePoints.name = 'Safety_FireFlames';
    markNonInteractive(flamePoints);
    flamePoints.visible = false;
    parent.add(flamePoints);
    this.flamePoints = flamePoints;

    // 2. Rising smoke plume pool
    this.smokePositions = new Float32Array(SMOKE_CAPACITY * 3);
    this.smokeVelocity = new Float32Array(SMOKE_CAPACITY * 3);
    this.smokeAges = new Float32Array(SMOKE_CAPACITY);
    this.smokeLifetimes = new Float32Array(SMOKE_CAPACITY);
    this.smokeSizes = new Float32Array(SMOKE_CAPACITY);
    this.smokeLives = new Float32Array(SMOKE_CAPACITY);

    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.smokePositions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    smokeGeo.setAttribute(
      'aLife',
      new THREE.BufferAttribute(this.smokeLives, 1).setUsage(THREE.DynamicDrawUsage),
    );
    smokeGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(this.smokeSizes, 1).setUsage(THREE.DynamicDrawUsage),
    );
    const smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uAlpha: this.smokeAlphaUniform,
        uSteam: this.smokeSteamUniform,
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aLife;
        attribute float aSize;
        varying float vLife;
        void main() {
          vLife = aLife;
          vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewPos;
          float expand = 0.7 + aLife * 1.65;
          gl_PointSize = clamp(aSize * expand * 210.0 / max(-viewPos.z, 1.4), 6.0, 86.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        uniform float uSteam;
        varying float vLife;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float soft = pow(1.0 - r, 2.0);
          float fade = smoothstep(0.0, 0.2, vLife) * (1.0 - smoothstep(0.62, 1.0, vLife));
          vec3 emberLit = vec3(0.46, 0.16, 0.05);
          vec3 darkSmoke = vec3(0.1, 0.11, 0.13);
          vec3 whiteSteam = vec3(0.86, 0.92, 0.96);
          vec3 soot = mix(emberLit, darkSmoke, smoothstep(0.05, 0.35, vLife));
          vec3 col = mix(soot, whiteSteam, clamp(uSteam, 0.0, 1.0));
          gl_FragColor = vec4(col, soft * fade * uAlpha * 0.76);
          #include <colorspace_fragment>
        }
      `,
    });
    this.geometries.push(smokeGeo);
    this.materials.push(smokeMat);

    const smokePoints = new THREE.Points(smokeGeo, smokeMat);
    smokePoints.name = 'Safety_FireSmoke';
    markNonInteractive(smokePoints);
    smokePoints.visible = false;
    parent.add(smokePoints);
    this.smokePoints = smokePoints;

    // 3. Firelight glow pool beneath the flame base (zero extra PointLights)
    const glowGeo = new THREE.PlaneGeometry(2.1, 2.1);
    glowGeo.rotateX(-Math.PI / 2);
    const glowMat = createPulseDiscMaterial(0xff6b1a, this.timeUniform, false);
    this.geometries.push(glowGeo);
    this.materials.push(glowMat);

    const glowMesh = new THREE.Mesh(glowGeo, glowMat);
    glowMesh.name = 'Safety_FireGlow';
    markNonInteractive(glowMesh);
    glowMesh.visible = false;
    parent.add(glowMesh);
    this.fireGlowMesh = glowMesh;

    // 4. Crossed animated volumetric flame tongue cards so fire stays unmistakably vivid in daylight
    const coreMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.timeUniform,
        uAlpha: this.flameAlphaUniform,
      },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          float sway = sin(uTime * 11.0 + uv.y * 5.2) * 0.075 * uv.y;
          pos.x += sway;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float y = vUv.y;
          float wave = sin(y * 9.5 - uTime * 14.0) * 0.11 * y + cos(y * 15.0 - uTime * 19.0) * 0.06 * y;
          float x = abs((vUv.x - 0.5) * 2.0 + wave);
          float width = pow(max(0.0, 1.0 - y), 0.72) * (0.85 + 0.15 * sin(uTime * 13.0));
          if (x > width || y > 0.98) discard;
          float edge = 1.0 - smoothstep(width * 0.35, width, x);
          float bottomFade = smoothstep(0.0, 0.12, y);
          float topFade = 1.0 - smoothstep(0.65, 0.98, y);
          vec3 innerYellow = vec3(1.0, 0.95, 0.52);
          vec3 bodyOrange = vec3(1.0, 0.38, 0.02);
          vec3 outerRed = vec3(0.84, 0.08, 0.01);
          vec3 col = mix(bodyOrange, innerYellow, (1.0 - smoothstep(0.0, 0.55, x / max(width, 0.01))) * (1.0 - y * 0.65));
          col = mix(col, outerRed, smoothstep(0.45, 0.95, y));
          gl_FragColor = vec4(col, edge * bottomFade * topFade * uAlpha * 0.95);
          #include <colorspace_fragment>
        }
      `,
    });
    const coreGeo = new THREE.PlaneGeometry(0.68, 0.92, 1, 10);
    coreGeo.translate(0, 0.44, 0);
    this.geometries.push(coreGeo);
    this.materials.push(coreMat);

    const coreGroup = new THREE.Group();
    coreGroup.name = 'Safety_FireCore';
    markNonInteractive(coreGroup);
    for (let i = 0; i < 3; i += 1) {
      const card = new THREE.Mesh(coreGeo, coreMat);
      card.rotation.y = (i * Math.PI) / 3;
      markNonInteractive(card);
      coreGroup.add(card);
    }
    coreGroup.visible = false;
    parent.add(coreGroup);
    this.fireCoreGroup = coreGroup;

    for (let i = 0; i < FLAME_CAPACITY; i += 1) {
      this.spawnFlame(i, true);
    }
    for (let i = 0; i < SMOKE_CAPACITY; i += 1) {
      this.spawnSmoke(i, true);
    }

    // 5. Ceiling sprinkler water-mist pool (downward fine spray during extinguishing)
    this.sprinklerPositions = new Float32Array(SPRINKLER_CAPACITY * 3);
    this.sprinklerVelocity = new Float32Array(SPRINKLER_CAPACITY * 3);
    this.sprinklerAges = new Float32Array(SPRINKLER_CAPACITY);
    this.sprinklerLifetimes = new Float32Array(SPRINKLER_CAPACITY);
    this.sprinklerSizes = new Float32Array(SPRINKLER_CAPACITY);
    this.sprinklerLives = new Float32Array(SPRINKLER_CAPACITY);

    const sprinklerGeo = new THREE.BufferGeometry();
    sprinklerGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.sprinklerPositions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    sprinklerGeo.setAttribute(
      'aLife',
      new THREE.BufferAttribute(this.sprinklerLives, 1).setUsage(THREE.DynamicDrawUsage),
    );
    sprinklerGeo.setAttribute(
      'aSize',
      new THREE.BufferAttribute(this.sprinklerSizes, 1).setUsage(THREE.DynamicDrawUsage),
    );
    const sprinklerMat = new THREE.ShaderMaterial({
      uniforms: { uAlpha: this.sprinklerAlphaUniform },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        attribute float aLife;
        attribute float aSize;
        varying float vLife;
        void main() {
          vLife = aLife;
          vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewPos;
          gl_PointSize = clamp(aSize * (0.7 + 0.9 * aLife) * 185.0 / max(-viewPos.z, 1.2), 5.0, 52.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying float vLife;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float soft = pow(1.0 - r, 1.75);
          float fade = smoothstep(0.0, 0.14, vLife) * (1.0 - smoothstep(0.68, 1.0, vLife));
          vec3 mistCol = mix(vec3(0.74, 0.93, 1.0), vec3(0.95, 0.99, 1.0), vLife);
          gl_FragColor = vec4(mistCol, soft * fade * uAlpha * 0.85);
          #include <colorspace_fragment>
        }
      `,
    });
    this.geometries.push(sprinklerGeo);
    this.materials.push(sprinklerMat);

    const sprinklerPoints = new THREE.Points(sprinklerGeo, sprinklerMat);
    sprinklerPoints.name = 'Safety_SprinklerMist';
    markNonInteractive(sprinklerPoints);
    sprinklerPoints.visible = false;
    parent.add(sprinklerPoints);
    this.sprinklerPoints = sprinklerPoints;
    for (let i = 0; i < SPRINKLER_CAPACITY; i += 1) {
      this.spawnSprinkler(i, true);
    }
  }

  private buildAlarmBeacons(parent: THREE.Group): void {
    const group = new THREE.Group();
    group.name = 'Safety_AlarmBeacons';
    markNonInteractive(group);
    group.visible = false;

    const domeGeo = new THREE.SphereGeometry(0.085, 14, 10);
    const coneGeo = new THREE.CylinderGeometry(0.08, 1.45, 2.55, 18, 1, true);
    coneGeo.translate(0, -1.275, 0);
    this.geometries.push(domeGeo, coneGeo);

    const sites = [this.sensorKitchenPos, this.hallBeaconPos, this.livingBeaconPos];
    for (let i = 0; i < sites.length; i += 1) {
      const pos = sites[i]!;
      const domeMat = new THREE.MeshBasicMaterial({
        color: 0xff2a2a,
        transparent: true,
        opacity: 0.9,
        toneMapped: false,
      });
      const coneMat = createAlarmBeaconMaterial(this.timeUniform);
      this.materials.push(domeMat, coneMat);

      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.position.copy(pos);
      markNonInteractive(dome);

      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.copy(pos);
      markNonInteractive(cone);

      group.add(dome, cone);
      this.alarmBeaconMeshes.push(dome);
      this.alarmConeMaterials.push(coneMat);
    }

    parent.add(group);
    this.alarmGroup = group;
  }

  private buildEscapeRoutes(parent: THREE.Group): void {
    const kitchenBuilt = buildEscapeRibbonGeometry(
      KITCHEN_ESCAPE_POINTS,
      ESCAPE_RIBBON_HALF_WIDTH,
    );
    const livingBuilt = buildEscapeRibbonGeometry(
      LIVING_ESCAPE_POINTS,
      ESCAPE_RIBBON_HALF_WIDTH,
    );
    const kitchenMat = createEscapeRibbonMaterial(this.timeUniform);
    const livingMat = createEscapeRibbonMaterial(this.timeUniform);
    this.geometries.push(kitchenBuilt.geometry, livingBuilt.geometry);
    this.materials.push(kitchenMat, livingMat);

    const kitchenRibbon = new THREE.Mesh(kitchenBuilt.geometry, kitchenMat);
    kitchenRibbon.name = 'Safety_EscapeRoute_Kitchen';
    markNonInteractive(kitchenRibbon);
    kitchenRibbon.visible = false;

    const livingRibbon = new THREE.Mesh(livingBuilt.geometry, livingMat);
    livingRibbon.name = 'Safety_EscapeRoute_Living';
    markNonInteractive(livingRibbon);
    livingRibbon.visible = false;

    parent.add(kitchenRibbon, livingRibbon);
    this.kitchenRibbon = kitchenRibbon;
    this.livingRibbon = livingRibbon;

    this.kitchenRoute = makeFlowRoute(
      KITCHEN_ESCAPE_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y + 0.04, z)),
      34,
    );
    this.livingRoute = makeFlowRoute(
      LIVING_ESCAPE_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y + 0.04, z)),
      26,
    );
    this.escapeParticles = new FlowParticles(
      parent,
      'Safety_EscapeParticles',
      ESCAPE_PARTICLE_CAPACITY,
      0x34f5a8,
      0.92,
    );

    const exitGeo = new THREE.PlaneGeometry(1.5, 1.5);
    exitGeo.rotateX(-Math.PI / 2);
    const exitMat = createPulseDiscMaterial(0x10b981, this.timeUniform, true);
    this.geometries.push(exitGeo);
    this.materials.push(exitMat);

    const exitBeacon = new THREE.Mesh(exitGeo, exitMat);
    exitBeacon.name = 'Safety_ExitSafeBeacon';
    exitBeacon.position.set(EXIT_SAFE_POINT[0], EXIT_SAFE_POINT[1] + 0.004, EXIT_SAFE_POINT[2]);
    markNonInteractive(exitBeacon);
    exitBeacon.visible = false;
    parent.add(exitBeacon);
    this.exitBeaconMesh = exitBeacon;
  }

  private buildFallMarker(parent: THREE.Group): void {
    const ringGeo = new THREE.PlaneGeometry(2.2, 2.2);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = createPulseDiscMaterial(0xef4444, this.timeUniform, true);

    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.56, 2.1, 18, 1, true);
    pillarGeo.translate(0, 1.05, 0);
    const pillarMat = createAlarmBeaconMaterial(this.timeUniform);

    this.geometries.push(ringGeo, pillarGeo);
    this.materials.push(ringMat, pillarMat);

    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.name = 'Safety_FallSosRings';
    markNonInteractive(ringMesh);
    ringMesh.visible = false;

    const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
    pillarMesh.name = 'Safety_FallSosPillar';
    markNonInteractive(pillarMesh);
    pillarMesh.visible = false;

    parent.add(ringMesh, pillarMesh);
    this.fallRingMesh = ringMesh;
    this.fallPillarMesh = pillarMesh;
  }

  private spawnFlame(index: number, staggered: boolean): void {
    const angle = ((index * 1.6180339) % 1) * Math.PI * 2;
    const radial = 0.06 + (((index * 0.37) % 1) * 0.24);
    const o = this.currentFireOrigin;
    const base = index * 3;
    this.flamePositions[base] = o.x + Math.cos(angle) * radial;
    this.flamePositions[base + 1] = o.y + (((index * 0.19) % 1) * 0.08);
    this.flamePositions[base + 2] = o.z + Math.sin(angle) * radial;

    this.flameVelocity[base] = (Math.cos(angle) * -0.14) + (((index % 5) - 2) * 0.035);
    this.flameVelocity[base + 1] = 1.12 + ((index % 7) * 0.16);
    this.flameVelocity[base + 2] = (Math.sin(angle) * -0.14) + ((((index + 2) % 5) - 2) * 0.035);

    const life = 0.58 + ((index % 6) * 0.09);
    this.flameLifetimes[index] = life;
    const age = staggered ? ((index / FLAME_CAPACITY) * life) : 0;
    this.flameAges[index] = age;
    this.flameLives[index] = age / life;
    this.flameSizes[index] = 0.48 + ((index % 4) * 0.09);
  }

  private spawnSmoke(index: number, staggered: boolean): void {
    const angle = ((index * 2.399963) % (Math.PI * 2));
    const radial = 0.08 + (((index * 0.29) % 1) * 0.22);
    const o = this.currentFireOrigin;
    const base = index * 3;
    this.smokePositions[base] = o.x + Math.cos(angle) * radial;
    this.smokePositions[base + 1] = o.y + 0.42 + (((index * 0.13) % 1) * 0.16);
    this.smokePositions[base + 2] = o.z + Math.sin(angle) * radial;

    this.smokeVelocity[base] = Math.cos(angle) * 0.14;
    this.smokeVelocity[base + 1] = 0.58 + ((index % 5) * 0.09);
    this.smokeVelocity[base + 2] = Math.sin(angle) * 0.14;

    const life = 1.9 + ((index % 6) * 0.22);
    this.smokeLifetimes[index] = life;
    const age = staggered ? ((index / SMOKE_CAPACITY) * life) : 0;
    this.smokeAges[index] = age;
    this.smokeLives[index] = age / life;
    this.smokeSizes[index] = 0.42 + ((index % 4) * 0.1);
  }

  private spawnSprinkler(index: number, staggered: boolean): void {
    const angle = ((index * 2.399963) % (Math.PI * 2));
    const spread = 0.25 + (((index * 0.31) % 1) * 0.72);
    const o = this.currentFireOrigin;
    const base = index * 3;
    const ceilingY = 2.86;
    this.sprinklerPositions[base] = o.x + Math.cos(angle) * 0.12;
    this.sprinklerPositions[base + 1] = ceilingY;
    this.sprinklerPositions[base + 2] = o.z + Math.sin(angle) * 0.12;

    this.sprinklerVelocity[base] = Math.cos(angle) * spread;
    this.sprinklerVelocity[base + 1] = -(2.4 + ((index % 5) * 0.32));
    this.sprinklerVelocity[base + 2] = Math.sin(angle) * spread;

    const life = 0.62 + ((index % 5) * 0.08);
    this.sprinklerLifetimes[index] = life;
    const age = staggered ? ((index / SPRINKLER_CAPACITY) * life) : 0;
    this.sprinklerAges[index] = age;
    this.sprinklerLives[index] = age / life;
    this.sprinklerSizes[index] = 0.24 + ((index % 4) * 0.06);
  }

  private reanchorFireParticles(): void {
    for (let i = 0; i < FLAME_CAPACITY; i += 1) {
      this.spawnFlame(i, true);
    }
    for (let i = 0; i < SMOKE_CAPACITY; i += 1) {
      this.spawnSmoke(i, true);
    }
    for (let i = 0; i < SPRINKLER_CAPACITY; i += 1) {
      this.spawnSprinkler(i, true);
    }
    if (this.flamePoints) {
      (this.flamePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.flamePoints.geometry.getAttribute('aLife') as THREE.BufferAttribute).needsUpdate = true;
    }
    if (this.smokePoints) {
      (this.smokePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.smokePoints.geometry.getAttribute('aLife') as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  update(deltaSeconds: number, state: HouseState): void {
    if (!this.active || this.disposed) return;
    const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0
      ? Math.min(deltaSeconds, 0.1)
      : 0;

    const { fireAlarmActive, fireLocation, fallDetected, emergencyCallStatus } = state.safety;
    const targetZone: FireZone = fireLocation === 'living' ? 'living' : 'kitchen';
    if (targetZone !== this.activeZone) {
      this.activeZone = targetZone;
      this.currentFireOrigin.copy(
        targetZone === 'living' ? this.livingOrigin : this.kitchenOrigin,
      );
      this.reanchorFireParticles();
    }

    if (this.extinguishing) {
      this.extinguishElapsed += dt;
      if (this.extinguishElapsed >= SPRINKLER_DURATION) {
        this.extinguishing = false;
        this.extinguishElapsed = 0;
        const done = this.onExtinguishComplete;
        this.onExtinguishComplete = null;
        done?.();
      }
    }

    const extinguishRatio = this.extinguishing
      ? Math.min(1, this.extinguishElapsed / SPRINKLER_DURATION)
      : 0;
    const fireTarget = fireAlarmActive
      ? Math.max(0, 1 - extinguishRatio * 1.25)
      : 0;
    const fallTarget = fallDetected ? 1 : 0;
    const fadeStep = dt > 0 ? Math.min(1, dt * 4.5) : 1;
    this.fireBlend += (fireTarget - this.fireBlend) * fadeStep;
    this.fallBlend += (fallTarget - this.fallBlend) * fadeStep;
    if (Math.abs(this.fireBlend - fireTarget) < 0.004) this.fireBlend = fireTarget;
    if (Math.abs(this.fallBlend - fallTarget) < 0.004) this.fallBlend = fallTarget;

    if (this.fireBlend > 0.01 || this.fallBlend > 0.01 || this.extinguishing) {
      this.elapsed += dt;
      this.timeUniform.value = this.elapsed;
    }

    this.smokeSteamUniform.value = extinguishRatio;
    this.updateFireAndEscape(dt, extinguishRatio);
    this.updateSprinklerMist(dt, extinguishRatio);
    this.updateAlarmBeacons(emergencyCallStatus, fireAlarmActive);
    this.updateFallMarker(emergencyCallStatus);
  }

  private updateFireAndEscape(dt: number, extinguishRatio: number): void {
    const fireVisible = this.fireBlend > 0.01;
    const steamVisible = fireVisible || this.extinguishing;
    this.flameAlphaUniform.value = this.fireBlend;
    this.smokeAlphaUniform.value = this.extinguishing
      ? Math.max(this.fireBlend, Math.sin(extinguishRatio * Math.PI) * 0.85)
      : this.fireBlend;

    if (this.flamePoints) {
      this.flamePoints.visible = fireVisible;
    }
    if (this.smokePoints) {
      this.smokePoints.visible = steamVisible;
    }
    if (this.fireGlowMesh) {
      this.fireGlowMesh.visible = fireVisible;
      this.fireGlowMesh.position.set(
        this.currentFireOrigin.x,
        this.currentFireOrigin.y + 0.03,
        this.currentFireOrigin.z,
      );
      this.fireGlowMesh.material.uniforms.uAlpha!.value = this.fireBlend * 0.78;
    }
    if (this.fireCoreGroup) {
      this.fireCoreGroup.visible = fireVisible;
      this.fireCoreGroup.position.copy(this.currentFireOrigin);
      const shrink = Math.max(0.15, 1 - extinguishRatio * 0.9);
      this.fireCoreGroup.scale.set(shrink, shrink, shrink);
    }

    if (fireVisible && dt > 0 && this.flamePoints && this.smokePoints) {
      const maxCeilingY = 2.86;
      for (let i = 0; i < FLAME_CAPACITY; i += 1) {
        let age = this.flameAges[i]! + dt;
        const life = this.flameLifetimes[i]!;
        if (age >= life) {
          this.spawnFlame(i, false);
          continue;
        }
        this.flameAges[i] = age;
        this.flameLives[i] = age / life;
        const base = i * 3;
        const sway = Math.sin(this.elapsed * 9.0 + i * 1.3) * 0.16;
        this.flamePositions[base] = this.flamePositions[base]! + (this.flameVelocity[base]! + sway) * dt;
        this.flamePositions[base + 1] = Math.min(
          maxCeilingY,
          this.flamePositions[base + 1]! + this.flameVelocity[base + 1]! * dt,
        );
        this.flamePositions[base + 2] = this.flamePositions[base + 2]! + this.flameVelocity[base + 2]! * dt;
      }
      (this.flamePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.flamePoints.geometry.getAttribute('aLife') as THREE.BufferAttribute).needsUpdate = true;

      for (let i = 0; i < SMOKE_CAPACITY; i += 1) {
        let age = this.smokeAges[i]! + dt;
        const life = this.smokeLifetimes[i]!;
        if (age >= life) {
          this.spawnSmoke(i, false);
          continue;
        }
        this.smokeAges[i] = age;
        this.smokeLives[i] = age / life;
        const base = i * 3;
        const curlX = Math.cos(this.elapsed * 2.2 + i * 0.9) * 0.14;
        const curlZ = Math.sin(this.elapsed * 2.0 + i * 1.1) * 0.14;
        this.smokePositions[base] = this.smokePositions[base]! + (this.smokeVelocity[base]! + curlX) * dt;
        this.smokePositions[base + 1] = Math.min(
          maxCeilingY,
          this.smokePositions[base + 1]! + this.smokeVelocity[base + 1]! * dt,
        );
        this.smokePositions[base + 2] = this.smokePositions[base + 2]! + (this.smokeVelocity[base + 2]! + curlZ) * dt;
      }
      (this.smokePoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.smokePoints.geometry.getAttribute('aLife') as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3D Floor escape route ribbon & guide particles
    const showKitchen = fireVisible && this.activeZone === 'kitchen';
    const showLiving = fireVisible && this.activeZone === 'living';
    if (this.kitchenRibbon) {
      this.kitchenRibbon.visible = showKitchen;
      this.kitchenRibbon.material.uniforms.uAlpha!.value = this.fireBlend * 0.92;
    }
    if (this.livingRibbon) {
      this.livingRibbon.visible = showLiving;
      this.livingRibbon.material.uniforms.uAlpha!.value = this.fireBlend * 0.92;
    }
    if (this.exitBeaconMesh) {
      this.exitBeaconMesh.visible = fireVisible;
      this.exitBeaconMesh.material.uniforms.uAlpha!.value = this.fireBlend * 0.9;
    }
    if (this.escapeParticles) {
      this.escapeParticles.begin();
      const route = showLiving ? this.livingRoute : showKitchen ? this.kitchenRoute : null;
      if (route) {
        this.escapeParticles.add(route, this.elapsed * 1.55, this.fireBlend);
      }
      this.escapeParticles.end();
    }
  }

  private updateSprinklerMist(dt: number, extinguishRatio: number): void {
    if (!this.sprinklerPoints) return;
    const visible = this.extinguishing;
    this.sprinklerPoints.visible = visible;
    if (!visible) {
      this.sprinklerAlphaUniform.value = 0;
      return;
    }
    const envelope = Math.sin(Math.min(1, extinguishRatio) * Math.PI);
    this.sprinklerAlphaUniform.value = Math.max(0.25, envelope);
    if (dt <= 0) return;

    const floorY = this.currentFireOrigin.y - 0.1;
    for (let i = 0; i < SPRINKLER_CAPACITY; i += 1) {
      const age = this.sprinklerAges[i]! + dt;
      const life = this.sprinklerLifetimes[i]!;
      const base = i * 3;
      if (age >= life || this.sprinklerPositions[base + 1]! <= floorY) {
        this.spawnSprinkler(i, false);
        continue;
      }
      this.sprinklerAges[i] = age;
      this.sprinklerLives[i] = age / life;
      this.sprinklerPositions[base] = this.sprinklerPositions[base]! + this.sprinklerVelocity[base]! * dt;
      this.sprinklerPositions[base + 1] = this.sprinklerPositions[base + 1]! + this.sprinklerVelocity[base + 1]! * dt;
      this.sprinklerPositions[base + 2] = this.sprinklerPositions[base + 2]! + this.sprinklerVelocity[base + 2]! * dt;
    }
    (this.sprinklerPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.sprinklerPoints.geometry.getAttribute('aLife') as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateAlarmBeacons(
    callStatus: HouseState['safety']['emergencyCallStatus'],
    fireAlarmActive: boolean,
  ): void {
    if (!this.alarmGroup) return;
    const alertLevel = Math.max(this.fireBlend, this.fallBlend);
    const visible = alertLevel > 0.01;
    this.alarmGroup.visible = visible;
    if (!visible) return;

    // Keep ceiling alarm red/amber while active fire is still burning;
    // only turn calming green when fire is out (e.g. fall rescue dispatched).
    const beaconHex = fireAlarmActive
      ? callStatus === 'idle'
        ? 0xff2a2a
        : 0xf97316
      : callStatus === 'dispatched'
        ? 0x10b981
        : callStatus === 'calling'
          ? 0xf59e0b
          : 0xff2a2a;
    const blink = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.elapsed * 13.8));
    for (const dome of this.alarmBeaconMeshes) {
      dome.material.color.setHex(beaconHex);
      dome.material.opacity = alertLevel * (0.4 + 0.6 * blink);
    }
    for (const coneMat of this.alarmConeMaterials) {
      (coneMat.uniforms.uColor!.value as THREE.Color).setHex(beaconHex);
      coneMat.uniforms.uAlpha!.value = alertLevel * 0.24;
    }
  }

  private updateFallMarker(callStatus: HouseState['safety']['emergencyCallStatus']): void {
    const visible = this.fallBlend > 0.01;
    if (this.fallRingMesh) this.fallRingMesh.visible = visible;
    if (this.fallPillarMesh) this.fallPillarMesh.visible = visible;
    if (!visible || !this.rootModel) return;

    if (!this.residentNode) {
      this.residentNode = this.rootModel.getObjectByName('Character_Resident') ?? null;
      if (this.residentNode) {
        this.residentNode.traverse((child) => {
          if (!this.residentHipsNode && /hips$/i.test(child.name)) {
            this.residentHipsNode = child;
          }
        });
      }
    }
    const trackNode = this.residentHipsNode ?? this.residentNode;
    if (trackNode) {
      this.residentNode?.updateWorldMatrix(true, true);
      trackNode.getWorldPosition(this.residentPos);
      this.rootModel.worldToLocal(this.residentPos);
    } else {
      this.residentPos.set(1.65, 0.054, 1.75);
    }

    const markerHex =
      callStatus === 'dispatched'
        ? 0x10b981
        : callStatus === 'calling'
          ? 0xf59e0b
          : 0xef4444;

    if (this.fallRingMesh) {
      this.fallRingMesh.position.set(this.residentPos.x, FALL_RING_Y, this.residentPos.z);
      (this.fallRingMesh.material.uniforms.uColor!.value as THREE.Color).setHex(markerHex);
      this.fallRingMesh.material.uniforms.uAlpha!.value = this.fallBlend * 0.95;
    }
    if (this.fallPillarMesh) {
      this.fallPillarMesh.position.set(this.residentPos.x, FALL_RING_Y, this.residentPos.z);
      (this.fallPillarMesh.material.uniforms.uColor!.value as THREE.Color).setHex(markerHex);
      this.fallPillarMesh.material.uniforms.uAlpha!.value = this.fallBlend * 0.28;
    }
  }

  reset(): void {
    this.elapsed = 0;
    this.timeUniform.value = 0;
    this.fireBlend = 0;
    this.fallBlend = 0;
    this.extinguishing = false;
    this.extinguishElapsed = 0;
    this.onExtinguishComplete = null;
    this.smokeSteamUniform.value = 0;
    this.sprinklerAlphaUniform.value = 0;
    this.activeZone = 'kitchen';
    this.currentFireOrigin.copy(this.kitchenOrigin);
    this.reanchorFireParticles();

    if (this.flamePoints) this.flamePoints.visible = false;
    if (this.smokePoints) this.smokePoints.visible = false;
    if (this.sprinklerPoints) this.sprinklerPoints.visible = false;
    if (this.fireGlowMesh) this.fireGlowMesh.visible = false;
    if (this.fireCoreGroup) {
      this.fireCoreGroup.visible = false;
      this.fireCoreGroup.scale.set(1, 1, 1);
    }
    if (this.alarmGroup) this.alarmGroup.visible = false;
    if (this.kitchenRibbon) this.kitchenRibbon.visible = false;
    if (this.livingRibbon) this.livingRibbon.visible = false;
    if (this.exitBeaconMesh) this.exitBeaconMesh.visible = false;
    if (this.fallRingMesh) this.fallRingMesh.visible = false;
    if (this.fallPillarMesh) this.fallPillarMesh.visible = false;
    this.escapeParticles?.hide();
  }

  dispose(): void {
    this.active = false;
    this.disposed = true;
    this.escapeParticles?.dispose();
    this.escapeParticles = null;
    this.overlay?.removeFromParent();
    this.overlay = null;
    for (const geo of this.geometries) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.alarmBeaconMeshes = [];
    this.alarmConeMaterials = [];
    this.flamePoints = null;
    this.smokePoints = null;
    this.sprinklerPoints = null;
    this.extinguishing = false;
    this.onExtinguishComplete = null;
    this.fireGlowMesh = null;
    this.fireCoreGroup = null;
    this.alarmGroup = null;
    this.kitchenRibbon = null;
    this.livingRibbon = null;
    this.exitBeaconMesh = null;
    this.fallRingMesh = null;
    this.fallPillarMesh = null;
    this.rootModel = null;
    this.residentNode = null;
    this.residentHipsNode = null;
  }
}
