/**
 * 「安全」FeatureModule：将 Pinia `HouseState.safety` 映射到三层别墅三维实时特效。
 *
 * 覆盖验收闭环：
 * 1. 厨房 / 客厅火灾报警：灶台或客厅火源处的 3D 体积火焰、烟气和喷淋水雾
 *    + 地面火光晕染 + 声光报警器红光脉冲警示；
 * 2. 地面 3D 发光绿色逃生疏散引导路径：动态流动箭头光带 + 引导粒子流，沿真实可通行过道指向玄关入户门外；
 * 3. 老人跌倒检测 3D 定位光环：实时追踪 Mixamo 真人角色位置，渲染脉冲 SOS 扩散波环与状态色切换（待呼叫/呼叫中/已派发）。
 *
 * 渲染预算红线：不向场景新增 PointLight 或阴影采样器（避免干扰 VillaLighting 的光源槽位与 16 单元阴影预算），
 * 全部光效使用低开销自定义 ShaderMaterial，支持 reset() 彻底复原与 dispose() 完整释放显存。
 */
import { FireVolume } from './FireVolume';
import { fixedEmitters } from '../character/FixtureLayout';
import * as THREE from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { FlowParticles, makeFlowRoute, type FlowRoute } from '../green/FlowParticles';

type FireZone = 'kitchen' | 'living';

const SPRINKLER_CAPACITY = 360;
const SPRINKLER_DURATION = 1.85;
const ESCAPE_PARTICLE_CAPACITY = 48;
const ESCAPE_FLOOR_Y = 0.088;
const ESCAPE_RIBBON_HALF_WIDTH = 0.19;
const FALL_RING_Y = 0.108;

// Verified 1F villa coordinates (metres, Y-up, 1F floor at y = 0.054).
const KITCHEN_STOVE_ORIGIN: readonly [number, number, number] = [-3.586, 1.015, -5.215];
const LIVING_FIRE_ORIGIN: readonly [number, number, number] = [4.35, 0.495, 1.58];
// Clear the 65 cm half-depth of the light canopy, on the TV side.
const LIVING_NOZZLE = new THREE.Vector3(fixedEmitters.living[0], 3.307, fixedEmitters.living[2] - 1);
// In front of the kitchen strip and extractor. The spray passes below the
// front lip of the hood (z = -4.91, y = 1.80) before reaching the pot.
const KITCHEN_NOZZLE = new THREE.Vector3(KITCHEN_STOVE_ORIGIN[0], 3.307, -3.30);
const HALL_BEACON_FALLBACK: readonly [number, number, number] = [0.15, 2.95, 0.65];
const LIVING_SWITCH_FALLBACK: readonly [number, number, number] = [2.32, 1.23, -.521];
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
  ringMode: boolean | 'locator',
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
    fragmentShader: ringMode === 'locator'
      ? /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float d = abs(length(vUv - .5) - .415);
          float ring = 1.0 - smoothstep(.003, .015, d);
          gl_FragColor = vec4(uColor, ring * uAlpha * (.8 + .2 * sin(uTime * 3.)));
          #include <colorspace_fragment>
        }
      ` : ringMode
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
  private restoreKitchenSensor: (() => void) | null = null;
  private readonly hallBeaconPos = new THREE.Vector3();
  private readonly livingSwitchPos = new THREE.Vector3();
  private readonly residentPos = new THREE.Vector3();

  private flame: FireVolume | null = null;
  private backsplash: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;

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

  // Fire base glow, volumetric flame tongues & alarm indicator LEDs
  private fireGlowMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  private alarmGroup: THREE.Group | null = null;
  private wallSignals: THREE.Group | null = null;
  private signalMaterial: THREE.ShaderMaterial | null = null;
  private hallIndicator: THREE.MeshBasicMaterial | null = null;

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

  // Owned disposable resources
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  /** Exposed for automated verification tests without reading private fields. */
  get isFireVisible(): boolean {
    return Boolean(this.flame?.visible);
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
    this.primeSprinkler();
  }

  init(_scene: THREE.Scene, rootModel: THREE.Object3D): void {
    if (this.disposed) {
      throw new Error('SafetyModule cannot be re-initialized after disposal.');
    }
    this.rootModel = rootModel;
    this.residentNode = rootModel.getObjectByName('Character_Resident') ?? null;

    // Resolve fire & alarm anchors from model nodes when present, else exact villa defaults.
    // KitchenDetail replaces the exported stove with two burners. Follow
    // the enamel pot on the left, not the midpoint of the appliance.
    this.kitchenOrigin.set(...KITCHEN_STOVE_ORIGIN);
    locateOrFallback(rootModel, 'Living_CoffeeTable_Curated', LIVING_FIRE_ORIGIN, this.livingOrigin);
    this.livingOrigin.y = LIVING_FIRE_ORIGIN[1];

    locateOrFallback(rootModel, 'Alarm_Beacon_Hall', HALL_BEACON_FALLBACK, this.hallBeaconPos);
    locateOrFallback(rootModel, 'Living_Wall_Switch', LIVING_SWITCH_FALLBACK, this.livingSwitchPos);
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
    this.flame = new FireVolume(this.timeUniform);
    markNonInteractive(this.flame);
    parent.add(this.flame);

    // Local bounce on the supporting surface and kitchen tiles.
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

    const wall = new THREE.Mesh(glowGeo, glowMat);
    wall.name = 'Safety_FireBounce';
    wall.rotation.x = Math.PI / 2;
    wall.position.set(this.kitchenOrigin.x, 1.34, -5.46);
    wall.scale.set(.64, 1, .45);
    markNonInteractive(wall);
    wall.visible = false;
    parent.add(wall);
    this.backsplash = wall;

    // Recessed sprinkler, warm matte finish with a narrow annular outlet.
    // The profile starts at the underside and ends just inside the slab.
    const trim = new THREE.LatheGeometry([
      [0,0], [.014,0], [.016,.002], [.016,.006], [.019,.006],
      [.019,.002], [.032,.002], [.036,.005], [.037,.014],
    ].map(([r,y]) => new THREE.Vector2(r,y)), 28);
    const paint = new THREE.MeshStandardMaterial({ color: 0xc5b49e, roughness: .86 });
    for (const [room, outlet] of [['Living', LIVING_NOZZLE], ['Kitchen', KITCHEN_NOZZLE]] as const) {
      const head = new THREE.Mesh(trim, paint);
      head.name = 'Safety_Sprinkler_' + room;
      head.position.copy(outlet);
      markNonInteractive(head);
      parent.add(head);
    }
    this.geometries.push(trim);
    this.materials.push(paint);

    // Ceiling sprinkler spray.
    this.sprinklerPositions = new Float32Array(SPRINKLER_CAPACITY * 3);
    this.sprinklerVelocity = new Float32Array(SPRINKLER_CAPACITY * 3);
    this.sprinklerAges = new Float32Array(SPRINKLER_CAPACITY);
    this.sprinklerLifetimes = new Float32Array(SPRINKLER_CAPACITY);
    this.sprinklerSizes = new Float32Array(SPRINKLER_CAPACITY);
    this.sprinklerLives = new Float32Array(SPRINKLER_CAPACITY);

    const sprinklerGeo = new THREE.BufferGeometry();
    sprinklerGeo.setAttribute('aVelocity', new THREE.BufferAttribute(this.sprinklerVelocity, 3));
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
        attribute vec3 aVelocity;
        varying vec2 vAxis;
        varying float vLife;
        void main() {
          vLife = aLife;
          vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
          vec3 velocity = mat3(modelViewMatrix) * aVelocity;
          vec2 projected = velocity.xy - viewPos.xy * velocity.z / min(-.01, viewPos.z);
          vAxis = length(projected) > .001 ? normalize(projected) : vec2(0.,1.);
          gl_Position = projectionMatrix * viewPos;
          gl_PointSize = clamp(aSize * (36. + 45. * length(projected)) / max(-viewPos.z, 1.2), 4., 42.);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying vec2 vAxis;
        varying float vLife;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * vec2(2.,-2.);
          float r = length(p);
          float along = dot(p, vAxis);
          float across = dot(p, vec2(-vAxis.y, vAxis.x));
          float w = max(.045, fwidth(across));
          if (r > 1.0) discard;
          float streak = (1. - smoothstep(0., w * 1.25, abs(across))) * (1. - along * along);
          float mist = (1. - r) * (1. - r) * .09;
          float fade = smoothstep(0., .045, vLife) * (1. - smoothstep(.75, 1., vLife));
          gl_FragColor = vec4(.73, .88, .97, (.68 * streak + mist) * fade * uAlpha);
          #include <colorspace_fragment>
        }
      `,
    });
    this.geometries.push(sprinklerGeo);
    this.materials.push(sprinklerMat);

    const sprinklerPoints = new THREE.Points(sprinklerGeo, sprinklerMat);
    sprinklerPoints.name = 'Safety_SprinklerMist';
    // The same buffer moves between two rooms, invalidating its first bounding sphere.
    sprinklerPoints.frustumCulled = false;
    markNonInteractive(sprinklerPoints);
    sprinklerPoints.visible = false;
    parent.add(sprinklerPoints);
    this.sprinklerPoints = sprinklerPoints;
  }

  private buildAlarmBeacons(parent: THREE.Group): void {
    const group = new THREE.Group();
    group.name = 'Safety_AlarmBeacons';
    markNonInteractive(group);
    group.visible = false;

    const porcelain = new THREE.MeshStandardMaterial({ color: 0xe4e1d8, roughness: .72 });
    const domeGeo = new THREE.SphereGeometry(.024, 14, 8);
    this.geometries.push(domeGeo);
    this.hallIndicator = new THREE.MeshBasicMaterial({
      color: 0xff2a2a, transparent: true, opacity: .9, toneMapped: false,
    });
    this.materials.push(porcelain, this.hallIndicator);
    const dome = new THREE.Mesh(domeGeo, this.hallIndicator);
    dome.name = 'Safety_HallIndicator';
    dome.position.copy(this.hallBeaconPos);
    dome.position.z += .03;
    dome.scale.z = .5;
    markNonInteractive(dome);
    group.add(dome);

    parent.add(group);
    this.alarmGroup = group;
    this.buildWallSignals(parent, porcelain);
  }

  private buildWallSignals(parent: THREE.Group, housing: THREE.Material): void {
    // A shallow lens and a surface-bound pool of light, shared by both rooms.
    // Depth testing keeps the glow behind the TV, cabinets and passing residents.
    const mount = new THREE.CylinderGeometry(.086, .092, .035, 32).rotateX(Math.PI / 2);
    const lens = new THREE.SphereGeometry(.074, 24, 12).scale(1, 1, .32);
    const opal = new THREE.MeshStandardMaterial({ color: 0xd3d1ca, roughness: .38 });
    const plane = new THREE.PlaneGeometry(1, 1);
    // Follow the curved cover even at grazing angles. The wall wash sits
    // behind the housing, so it can never paint a disc over the lamp.
    const signal = new THREE.ShaderMaterial({
      uniforms: { uLevel: { value: 0 }, uTint: { value: new THREE.Color() } },
      transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec3 vLens;
        void main() {
          vLens = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        uniform vec3 uTint;
        varying vec3 vLens;
        void main() {
          float r = length(vLens.xy) / .074;
          float core = exp(-5.5 * r * r);
          float fresnel = .045 * sin(92. * r) * smoothstep(.35, .9, r);
          vec3 color = mix(uTint, vec3(1.,.88,.66), core * uLevel);
          color *= .72 + .28 * uLevel + fresnel;
          gl_FragColor = vec4(color, smoothstep(0.,.18,uLevel) * .96);
          #include <colorspace_fragment>
        }
      `,
    });
    const bounce = new THREE.ShaderMaterial({
      uniforms: signal.uniforms, transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: signal.vertexShader,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        uniform vec3 uTint;
        varying vec3 vLens;
        void main() {
          float r = length(vLens.xy);
          float falloff = 1. / (1. + 55. * r * r);
          float fade = 1. - smoothstep(.28, .5, r);
          gl_FragColor = vec4(uTint, .88 * falloff * fade * uLevel);
          #include <colorspace_fragment>
        }
      `,
    });
    this.geometries.push(mount, lens, plane);
    this.materials.push(opal, signal, bounce);
    this.signalMaterial = signal;
    const signals = new THREE.Group();
    signals.name = 'Safety_WallSignals';
    signals.visible = false;
    this.wallSignals = signals;
    parent.add(signals);

    // Mount on the same slat as the switch. Keep the bounce inside the wood trim.
    const wall = this.livingSwitchPos;
    const sites = [
      { name:'Living', x:wall.x, y:wall.y + .24, z:wall.z - .005, yaw:0, size:.7, washSize:.46 },
      { name:'Kitchen', x:-2.401, y:1.92, z:-4.22, yaw:-Math.PI/2, size:1, washSize:1 },
    ];
    for (const site of sites) {
      const normal = new THREE.Vector3(Math.sin(site.yaw),0,Math.cos(site.yaw));
      const anchor = new THREE.Vector3(site.x,site.y,site.z);

      // Reuse the exported detector as the wall unit's thin mounting plate.
      // Its original node remains pickable, with no second device overhead.
      if (site.name === 'Kitchen') {
        const sensor = this.rootModel?.getObjectByName('Sensor_Fire_Kitchen');
        if (sensor) {
          const position = sensor.position.clone(), rotation = sensor.quaternion.clone(), scale = sensor.scale.clone();
          sensor.position.copy(anchor).addScaledVector(normal, .004);
          sensor.rotation.set(0, site.yaw, 0);
          sensor.scale.set(1.48, 1.48, .15);
          sensor.updateMatrixWorld(true);
          this.restoreKitchenSensor = () => {
            sensor.position.copy(position);
            sensor.quaternion.copy(rotation);
            sensor.scale.copy(scale);
            sensor.updateMatrixWorld(true);
          };
        }
      }

      const base = new THREE.Mesh(mount, housing);
      base.name = 'Safety_Sounder_' + site.name;
      base.position.copy(anchor).addScaledVector(normal,.017 * site.size);
      base.scale.setScalar(site.size);
      base.rotation.y = site.yaw;
      const cover = new THREE.Mesh(lens, opal);
      cover.position.z = .017;
      base.add(cover);
      base.traverse(markNonInteractive);
      parent.add(base);
      const face = new THREE.Mesh(lens,signal);
      face.name = 'Safety_Flash_' + site.name;
      face.position.copy(anchor).addScaledVector(normal,.034 * site.size);
      face.scale.setScalar(1.012 * site.size);
      face.rotation.y = site.yaw;
      markNonInteractive(face);
      const wash = new THREE.Mesh(plane, bounce);
      wash.name = 'Safety_Wash_' + site.name;
      wash.rotation.y = site.yaw;
      wash.scale.setScalar(site.washSize);
      wash.position.copy(anchor).addScaledVector(normal,.003);
      markNonInteractive(wash);
      signals.add(face, wash);
    }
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
    const ringGeo = new THREE.PlaneGeometry(1.25, 1.25);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = createPulseDiscMaterial(0xef4444, this.timeUniform, 'locator');

    this.geometries.push(ringGeo);
    this.materials.push(ringMat);

    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.name = 'Safety_FallSosRings';
    markNonInteractive(ringMesh);
    ringMesh.visible = false;

    parent.add(ringMesh);
    this.fallRingMesh = ringMesh;
  }

  private primeSprinkler(): void {
    for (let i = 0; i < SPRINKLER_CAPACITY; i++) this.spawnSprinkler(i, true);
    // Velocities are constant until the spray moves to another room.
    const geometry = this.sprinklerPoints!.geometry;
    (geometry.getAttribute('aVelocity') as THREE.BufferAttribute).needsUpdate = true;
    (geometry.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
  }

  private spawnSprinkler(index: number, staggered: boolean): void {
    const angle = ((index * 2.399963) % (Math.PI * 2));
    const spread = 0.25 + (((index * 0.31) % 1) * 0.72);
    const o = this.currentFireOrigin;
    const base = index * 3;
    const living = this.activeZone === 'living';
    const outlet = living ? LIVING_NOZZLE : KITCHEN_NOZZLE;
    const radius = .0175;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    this.sprinklerPositions[base] = outlet.x + dx * radius;
    this.sprinklerPositions[base + 1] = outlet.y;
    this.sprinklerPositions[base + 2] = outlet.z + dz * radius;

    // Limit the kitchen fan in depth so its back edge clears the hood.
    const speed = 2.4 + (index % 5) * .32;
    const travel = (outlet.y - o.y) / speed;
    this.sprinklerVelocity[base] = dx * spread * (living ? 1 : .55) + (o.x - outlet.x) / travel;
    this.sprinklerVelocity[base + 1] = -speed;
    this.sprinklerVelocity[base + 2] = dz * spread * (living ? 1 : .32) + (o.z - outlet.z) / travel;

    const life = travel * 1.08;
    this.sprinklerLifetimes[index] = life;
    const age = staggered ? ((index / SPRINKLER_CAPACITY) * life) : 0;
    if (staggered) {
      // Match the initial positions to the staggered ages to avoid a clump at the outlet.
      for (let k = base; k < base + 3; k++) {
        this.sprinklerPositions[k] = this.sprinklerPositions[k]! + this.sprinklerVelocity[k]! * age;
      }
    }
    this.sprinklerAges[index] = age;
    this.sprinklerLives[index] = age / life;
    this.sprinklerSizes[index] = 0.24 + ((index % 4) * 0.06);
  }

  update(deltaSeconds: number, state: HouseState): void {
    if (!this.active || this.disposed) return;
    const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0
      ? Math.min(deltaSeconds, 0.1)
      : 0;

    const { fireLocation, fallDetected, emergencyCallStatus } = state.safety;
    const targetZone = fireLocation ?? this.activeZone;
    if (targetZone !== this.activeZone) {
      this.activeZone = targetZone;
      this.currentFireOrigin.copy(
        targetZone === 'living' ? this.livingOrigin : this.kitchenOrigin,
      );
      if (this.extinguishing) this.primeSprinkler();
    }

    if (this.extinguishing) {
      this.extinguishElapsed += dt;
      if (this.extinguishElapsed >= SPRINKLER_DURATION) {
        this.extinguishing = false;
        this.extinguishElapsed = 0;
        this.fireBlend = 0;
        const done = this.onExtinguishComplete;
        this.onExtinguishComplete = null;
        done?.();
      }
    }

    const extinguishRatio = this.extinguishing
      ? Math.min(1, this.extinguishElapsed / SPRINKLER_DURATION)
      : 0;
    // The completion callback can clear the alarm during this very frame.
    const fireAlarmActive = state.safety.fireAlarmActive;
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

    this.updateFireAndEscape(extinguishRatio);
    this.updateSprinklerMist(dt, extinguishRatio);
    this.updateAlarmBeacons(emergencyCallStatus, fireAlarmActive);
    this.updateFallMarker(emergencyCallStatus);
  }

  private updateFireAndEscape(extinguishRatio: number): void {
    const fireVisible = this.fireBlend > 0.01;
    const kitchen = this.activeZone === 'kitchen';
    const origin = this.currentFireOrigin;
    if (this.flame) {
      // Keep the whole column below the hood filter at y=1.795.
      const half = kitchen ? .385 : .91;
      this.flame.position.set(origin.x, origin.y + half, origin.z);
      if (kitchen) this.flame.scale.set(.333, half, .302);
      else this.flame.scale.set(.55, half, .46);
      this.flame.setIntensity(this.fireBlend, Math.sin(extinguishRatio * Math.PI));
    }
    if (this.backsplash) this.backsplash.visible = kitchen && fireVisible;
    if (this.fireGlowMesh) {
      this.fireGlowMesh.visible = fireVisible;
      this.fireGlowMesh.position.set(origin.x, kitchen ? .987 : origin.y + .004, origin.z);
      this.fireGlowMesh.scale.setScalar(kitchen ? .42 : .66);
      this.fireGlowMesh.material.uniforms.uAlpha!.value = this.fireBlend * .72;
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
    const alertLevel = Math.max(fireAlarmActive ? 1 : 0, this.fallBlend);
    const visible = alertLevel > 0.01;
    this.alarmGroup.visible = visible;
    if (this.wallSignals) this.wallSignals.visible = visible;
    if (!visible) return;

    // Keep the hall indicator red/amber while active fire is still burning;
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
    // One smooth pulse per second. Dispatch does not extinguish a fire warning.
    const blink = .5 + .5 * Math.cos(this.elapsed * Math.PI * 2);
    if (this.signalMaterial) {
      this.signalMaterial.uniforms.uLevel!.value = alertLevel * (.28 + .72 * blink);
      this.signalMaterial.uniforms.uTint!.value.setHex(fireAlarmActive ? 0xff1809 : beaconHex);
    }
    if (this.hallIndicator) {
      this.hallIndicator.color.setHex(beaconHex);
      this.hallIndicator.opacity = alertLevel * (0.4 + 0.6 * blink);
    }
  }

  private updateFallMarker(callStatus: HouseState['safety']['emergencyCallStatus']): void {
    const visible = this.fallBlend > 0.01;
    if (this.fallRingMesh) this.fallRingMesh.visible = visible;
    if (!visible || !this.rootModel) return;

    if (!this.residentHipsNode) {
      this.residentNode ??= this.rootModel.getObjectByName('Character_Resident') ?? null;
      if (this.residentNode) {
        this.residentNode.traverse((child) => {
          if (!this.residentHipsNode && /hips$/i.test(child.name)) {
            this.residentHipsNode = child;
          }
        });
        this.residentHipsNode ??= this.residentNode;
      }
    }
    const trackNode = this.residentHipsNode ?? this.residentNode;
    if (trackNode) {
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
      this.fallRingMesh.material.uniforms.uAlpha!.value = this.fallBlend * 0.48;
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
    this.sprinklerAlphaUniform.value = 0;
    this.activeZone = 'kitchen';
    this.currentFireOrigin.copy(this.kitchenOrigin);
    this.flame?.setIntensity(0, 0);
    if (this.backsplash) this.backsplash.visible = false;
    if (this.sprinklerPoints) this.sprinklerPoints.visible = false;
    if (this.fireGlowMesh) this.fireGlowMesh.visible = false;
    if (this.alarmGroup) this.alarmGroup.visible = false;
    if (this.wallSignals) this.wallSignals.visible = false;
    if (this.kitchenRibbon) this.kitchenRibbon.visible = false;
    if (this.livingRibbon) this.livingRibbon.visible = false;
    if (this.exitBeaconMesh) this.exitBeaconMesh.visible = false;
    if (this.fallRingMesh) this.fallRingMesh.visible = false;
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
    this.hallIndicator = null;
    this.restoreKitchenSensor?.();
    this.restoreKitchenSensor = null;
    this.flame?.dispose();
    this.flame = null;
    this.backsplash = null;
    this.sprinklerPoints = null;
    this.extinguishing = false;
    this.onExtinguishComplete = null;
    this.fireGlowMesh = null;
    this.alarmGroup = null;
    this.wallSignals = null;
    this.signalMaterial = null;
    this.kitchenRibbon = null;
    this.livingRibbon = null;
    this.exitBeaconMesh = null;
    this.fallRingMesh = null;
    this.rootModel = null;
    this.residentNode = null;
    this.residentHipsNode = null;
  }
}
