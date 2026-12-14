import { Color, Data3DTexture, LinearFilter, Mesh, MeshStandardMaterial, RedFormat, ShaderChunk, Vector3, Vector4 } from 'three';
import type { Object3D, Scene } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { daylightAt } from './VillaDaylight';

// VILLA-REF-05, world-space unsigned distance in metres, 24 samples/m, X fastest.
// Static furniture is included. Glass, moving actors and collision proxies are excluded.
const SIZE = [384, 256, 320] as const;

export async function loadInteriorField(base: string, signal: AbortSignal): Promise<Data3DTexture> {
  const response = await fetch(base + 'textures/villa/villa-distance.bin', { signal });
  if (!response.ok || !response.body) throw new Error(`室内遮挡数据加载失败（HTTP ${response.status}）。`);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  signal.throwIfAborted();
  if (buffer.byteLength !== SIZE[0] * SIZE[1] * SIZE[2]) throw new Error('室内遮挡数据尺寸不匹配。');
  const field = new Data3DTexture(new Uint8Array(buffer), ...SIZE);
  field.format = RedFormat;
  field.minFilter = field.magFilter = LinearFilter;
  field.needsUpdate = true;
  return field;
}

// Three sets visible=false for a point outside a lamp's range or a switched-off lamp.
// Skip its PBR evaluation without changing the number of lights or recompiling on room changes.
const directLighting = ShaderChunk.lights_fragment_begin.replace(
  /(getPointLightInfo\([^;]+;[\s\S]*?)(RE_Direct\s*\([^;]+;)/, '$1if (directLight.visible) { $2 }',
);

const declarations = /* glsl */ `
uniform highp sampler3D villaDistance;
uniform vec4 villaLevels; // daylight, curtain openness, household lights, living room
uniform float villaSleep;
uniform vec3 villaTint;
uniform vec3 villaContacts[4]; // feet, pelvis, head

float groundContact(vec3 p, vec3 joint, float radius) {
  vec2 offset = (p.xz - joint.xz) / radius;
  return exp(-dot(offset, offset)) * (1. - smoothstep(.13,.55,joint.y - p.y));
}

float villaClearance(vec3 p) {
  vec3 uvw = (p + vec3(8.0, 0.25, 6.666667)) * 24.0 / vec3(384., 256., 320.);
  return texture(villaDistance, uvw).r;
}

// A single flat plane has clearance equal to the probe height. Nearby surfaces
// reduce it. Combining scales keeps contact at the feet and softens wall corners.
float villaVisibility(vec3 p, vec3 n) {
  vec4 d = vec4(.085, .17, .34, .64);
  vec4 gap = vec4(villaClearance(p+n*d.x), villaClearance(p+n*d.y),
                  villaClearance(p+n*d.z), villaClearance(p+n*d.w));
  return .19 + .81 * dot(smoothstep(vec4(.0), vec4(.95), gap / d), vec4(.24,.29,.27,.20));
}

// Trace a short cone above horizontal surfaces. This captures a table over the
// rug or a cabinet over the worktop without a second shadow-map render.
float villaContact(vec3 p, vec3 ray) {
  float light = 1.;
  float t = .055;
  for (int i = 0; i < 9; ++i) {
    float gap = villaClearance(p + t * ray);
    light = min(light, smoothstep(.012, .036 + .36*t, gap));
    t *= 1.445;
  }
  return light;
}

float villaStrip(vec3 p, vec3 n, vec3 source, float width) {
  vec3 v = source-p;
  float falloff = width*width / (width*width + dot(v,v));
  return falloff*(.25 + .75*max(dot(n,normalize(v)),0.));
}
`;

const shade = /* glsl */ `
  vec3 p = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 n = normalize(normal * mat3(viewMatrix));
  if (abs(p.x)<7.33 && abs(p.z)<5.9 && p.y>0. && p.y<9.98) {
    float visibility = villaVisibility(p,n);
    if (n.y>.7 && distance(cameraPosition,p)<10.) {
      float contact = villaContact(p, normalize(vec3(.29,1.,.18)));
      visibility *= mix(.55,1.,contact);
    }
    if (p.y<.16 && n.y>.8) {
      float feet = groundContact(p,villaContacts[0],.19) + groundContact(p,villaContacts[1],.19);
      vec3 hip = villaContacts[2], head = villaContacts[3];
      float body = groundContact(p,hip,.41) + groundContact(p,mix(hip,head,.58),.35)
                 + groundContact(p,head,.22);
      visibility *= 1. - min(.80, .61 * feet + .55 * body);
    }
    float day = villaLevels.x;
    float windows = day * mix(.32,1.,villaLevels.y);
    float floorY = p.y<3.6 ? 0. : (p.y<6.9 ? 3.6 : 6.9);
    #ifdef VILLA_OPAL
      // The ceiling diffusers and bedside shades share one exported material.
      if (villaSleep>.5 && (p.y-floorY>1.85 || p.z>-.9)) totalEmissiveRadiance = vec3(0.);
      if (p.y<3.34 && p.x>2.1 && p.z>-.78) totalEmissiveRadiance = 2.2*villaTint*villaLevels.w;
    #endif
    vec3 bounce = vec3(.22,.18,.135) * max(0.,-n.y) * day;
    // Sky reflected from the floor and walls, concentrated at window reveals.
    float side = max(0.,abs(p.x)-4.) / 3.33;
    float end = max(0.,abs(p.z)-2.8) / 3.1;
    bounce += vec3(.25,.29,.34) * windows * (side*side+end*end) * (.55+.45*n.y);
    if (p.y<3.34 && p.x>0. && p.z>-.78) {
      float z = clamp(p.z,-.40,5.51);
      float strip = villaStrip(p,n,vec3(2.51,3.16,z),.42)
                  + villaStrip(p,n,vec3(6.46,3.16,z),.42);
      float y = clamp(p.y,.31,3.12);
      strip += 1.4 * (villaStrip(p,n,vec3(2.734,y,-.41),.24)
                    + villaStrip(p,n,vec3(5.96,y,-.41),.24));
      strip += villaStrip(p,n,vec3(clamp(p.x,3.,5.7),.18,-.22),.235);
      bounce += villaLevels.w * villaTint * (.145 + 1.05 * strip);
    } else if (p.y<3.34 && p.x< -2.4 && p.z<0.) {
      float strip = villaStrip(p,n,vec3(-6.53,1.69,clamp(p.z,-4.5,-2.55)),.56)
                  + villaStrip(p,n,vec3(clamp(p.x,-4.18,-2.55),1.82,-5.07),.62);
      bounce += villaLevels.z * vec3(1.,.78,.51) * (.13 + 1.14 * strip);
    } else {
      bounce += villaLevels.z * villaTint * .105;
      // The upper galleries connect the bedrooms to the stair landing and lounges.
      if (floorY>0. && p.z>-.5) {
        vec3 gallery = vec3(clamp(p.x,-6.2,2.33),floorY+2.78,.62);
        vec3 lounge = vec3(floorY>6. ? .6 : 3.85,floorY+2.72,1.68);
        float pool = villaStrip(p,n,gallery,1.05) + villaStrip(p,n,lounge,1.55);
        bounce += villaTint * (villaLevels.z*1.55*pool + villaSleep*.09*exp(-abs(p.z-.35)));
      }
    }
    reflectedLight.indirectDiffuse += bounce * diffuseColor.rgb * (1.-metalnessFactor);
    reflectedLight.indirectDiffuse *= visibility;
    reflectedLight.indirectSpecular *= mix(.46,1.,visibility);
    reflectedLight.directDiffuse *= mix(.22,1.,visibility);
  }
`;

/** Attach to the villa's PBR materials once, leaving the viewer's render pipeline intact. */
export class InteriorShading implements FeatureModule {
  readonly id = 'villa-interior';
  private readonly levels = new Vector4();
  private readonly sleep = { value: 0 };
  private readonly tint = new Color();
  private readonly warm = new Color(0xffc58a);
  private readonly cool = new Color(0xfff8f1);
  private readonly restore: (() => void)[] = [];
  private readonly joints: { bone: Object3D; position: Vector3 }[];
  private readonly contacts: Vector3[];

  constructor(private readonly distance: Data3DTexture, resident: Object3D) {
    const bones = resident.getObjectsByProperty('isBone', true);
    this.joints = ['LeftFoot', 'RightFoot', 'Hips', 'Head'].map(
      name => ({ bone: bones.find(bone => bone.name.endsWith(name)) ?? resident, position: new Vector3() }),
    );
    this.contacts = this.joints.map(joint => joint.position);
  }

  init(_scene: Scene, root: Object3D): void {
    const materials = new Set<MeshStandardMaterial>();
    root.traverse(node => {
      if (!(node instanceof Mesh) || node.userData.walkSurface) return;
      for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
        if (mat instanceof MeshStandardMaterial && !mat.transparent && !mat.alphaTest
          && mat.userData.skipVillaInterior !== true) {
          materials.add(mat);
        }
      }
    });
    for (const mat of materials) {
      const compile = mat.onBeforeCompile;
      const cacheKey = mat.customProgramCacheKey;
      const opal = mat.name === 'Bedroom opal' ? '#define VILLA_OPAL\n' : '';
      const key = cacheKey.call(mat) + ':villa-distance-06' + opal;
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = (shader, renderer) => {
        compile.call(mat, shader, renderer);
        shader.uniforms.villaDistance = { value: this.distance };
        shader.uniforms.villaLevels = { value: this.levels };
        shader.uniforms.villaSleep = this.sleep;
        shader.uniforms.villaTint = { value: this.tint };
        shader.uniforms.villaContacts = { value: this.contacts };
        shader.fragmentShader = opal + declarations + shader.fragmentShader
          .replace('#include <lights_fragment_begin>', directLighting)
          .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + shade);
      };
      mat.needsUpdate = true;
      this.restore.push(() => {
        mat.onBeforeCompile = compile;
        mat.customProgramCacheKey = cacheKey;
        mat.needsUpdate = true;
      });
    }
    this.reset();
  }

  update(_delta: number, state: HouseState): void {
    for (const { bone, position } of this.joints) bone.getWorldPosition(position);
    const { sceneMode, livingLightOn, lightColorTemp, curtainOpenRatio } = state.smart;
    const day = daylightAt(state.comfort.sunHour);
    const house = sceneMode === 'emergency' ? 1 : sceneMode === 'home' ? 1 - .63 * day : 0;
    this.levels.set(day, curtainOpenRatio, house, livingLightOn ? 1 : 0);
    this.sleep.value = Number(sceneMode === 'sleep');
    this.tint.lerpColors(this.warm, this.cool, (lightColorTemp - 2700) / 3800);
  }

  reset(): void {
    this.levels.set(1, .75, .37, 0);
    this.sleep.value = 0;
    this.tint.copy(this.warm);
  }

  dispose(): void {
    for (const restore of this.restore) restore();
    this.restore.length = 0;
    this.distance.dispose();
  }
}
