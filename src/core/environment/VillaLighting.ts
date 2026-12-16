import type { InteriorDetail } from './InteriorDetail';
import { BackSide, DoubleSide, Box3, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PointLight, ShaderChunk, SkinnedMesh, SphereGeometry, SpotLight, Vector3, Vector4 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Object3D, Scene } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { bathCeilings, bedroomEmitters, bedroomLightKey, fixedEmitters } from '../../modules/character/FixtureLayout';
import { fixtureDispatch, sampleFitting } from './FixtureLight';
import { daylightAt } from '../../modules/character/VillaDaylight';
import type { VillaDevices } from '../../modules/interaction/VillaDevices';

const openings = {
  living: { from: [5.54,2.78,5.65], to: [3.7,.72,.4], power: 2.36 },
  kitchen: { from: [-5.1,2.24,-5.54], to: [-4.6,.87,-1.3], power: 1.84 },
  bedroom: { from: [-7.04,9.22,-2.52], to: [-3.6,7.31,-3.6], power: 1.68 },
};

// After dusk the two lower-power window passes can light the upstairs
// lounges. No additional shadow samplers, even on a 16-unit WebGL context.
const ceiling = {
  family: { from: [3.85,6.35,1.88], power: 13.8 },
  multi: { from: [.60,9.52,1.68], power: 10.8 },
};

const interior = new Box3(new Vector3(-7.45, 0, -6), new Vector3(7.45, 10.15, 6));

// Fixture centres in the exported villa, just below each diffuser. The last
// three lights are positioned by BedroomLighting when the occupied room changes.
const fixtures = [
  { position: fixedEmitters.living, size: 512, power: 1.64 },
  { position: fixedEmitters.entry, size: 256, power: .76 },
  { position: fixedEmitters.dining, size: 384, power: .8 },
  { position: fixedEmitters.kitchen, size: 512, power: 1.12 },
  { size: 512, power: 1.12 },
  { size: 256, power: .68 },
  { size: 256, power: .68 },
] as const;

// Reuse InteriorShading's static field and joint uniforms. It predates the
// curated coffee table and sofa, so ignore its samples in that part of the room.
const localLighting = /* glsl */ `
  uniform float drapeOpen[10];
  uniform vec4 tableBounds;
  uniform vec4 sofaBounds;
  uniform float upperPower;
  uniform vec4 roomPower;
  uniform float livingPower;
  uniform int remoteCount;
  uniform vec3 remoteCentres[6];
  uniform vec4 remoteBounds[6];

  // The fixtures share the room's distance volume for short shadow rays.
  float fixtureLight(vec3 p, vec3 n, vec3 lamp, vec3 axis) {
    vec3 delta = lamp-p;
    float d = length(delta);
    if (d<.05 || d>3.2) return 0.;
    vec3 ray = delta/d;
    float direct = max(0.,dot(n,ray))*smoothstep(-.15,.77,dot(ray,axis));
    if (direct<=.001) return 0.;
    vec3 start = p+.07*n;
    float transmission = 1.;
    for (int j=1; j<=12; ++j) {
      vec3 probe = mix(start,lamp,float(j)/13.);
      vec3 uvw = (probe+vec3(8.,.25,6.666667))*24./vec3(384.,256.,320.);
      float clearance = textureLod(villaDistance,uvw,0.).r;
      transmission = min(transmission,smoothstep(.012,.095,clearance));
    }
    return direct*transmission*(1.-smoothstep(2.7,3.2,d))/(.58+d*d);
  }

  float downlight(vec3 p, vec3 n, vec3 lamp) {
    return fixtureLight(p,n,lamp,vec3(0.,1.,0.));
  }

  // Evaluate the two bracketing downlights on each gallery.
  float galleryLight(vec3 p, vec3 n, float y) {
    vec2 pair = p.x < -4.5 ? vec2(-6.20,-4.50) : p.x < -2.85 ? vec2(-4.50,-2.85)
              : p.x < -1.15 ? vec2(-2.85,-1.15) : p.x < .74 ? vec2(-1.15,.74) : vec2(.74,2.327);
    float depth = y<7. ? .23 : .624;
    return downlight(p,n,vec3(pair.x,y,depth))+downlight(p,n,vec3(pair.y,y,depth));
  }
  float floorVisibility(vec2 pos, vec4 bounds, float blur) {
    vec2 d = abs(pos-bounds.xy) - bounds.zw;
    float edge = length(max(d,0.)) + min(0.,max(d.x,d.y));
    return smoothstep(-blur,blur,edge);
  }
`;

const indirect = /* glsl */ `
  vec3 p = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 n = normalize(normal * mat3(viewMatrix));
  if (abs(p.x)<7.33 && abs(p.z)<5.9 && p.y>0. && p.y<9.98) {
    float day = villaLevels.x;
    float visibility = 1.;
    if (!(p.y<1.4 && p.x>2.65 && p.x<6.15 && p.z>.48 && p.z<4.35)) {
      // The screen pass already resolves contact. Reserve most of the
      // static occlusion for horizontal surfaces and soften vertical seams.
      visibility = mix(.77-.34*abs(n.y),1.,villaVisibility(p,n));
    }
    if (p.y<.16 && n.y>.8) {
      // Integrate broad overhead occlusion under the live furniture bounds.
      // Depth-based contact adds detail at the feet and individual legs.
      visibility *= mix(.49,1.,floorVisibility(p.xz,tableBounds,.31));
      visibility *= mix(.34,1.,floorVisibility(p.xz,sofaBounds,.24));
      float feet = groundContact(p,villaContacts[0],.17) + groundContact(p,villaContacts[1],.17);
      visibility *= 1. - min(.7, .55*feet + .4*groundContact(p,villaContacts[2],.42));
    }
    #ifdef VILLA_OPAL
      float floorY = p.y<3.6 ? 0. : (p.y<6.9 ? 3.6 : 6.9);
      if (villaSleep>.5 && length(totalEmissiveRadiance)<1. && (p.y-floorY>1.85 || p.z>-.9)) totalEmissiveRadiance = vec3(0.);
      if (p.y<3.34 && p.x>2.1 && p.z>-.78) totalEmissiveRadiance = 2.2*villaTint*livingPower;
    #endif
    // Restrict sky irradiance to the indirect component. No painted pools
    // of light on walls, doorways or ceilings, and no AO on lamp emission.
    float side = smoothstep(3.2,7.35,abs(p.x));
    float end = smoothstep(2.3,5.9,abs(p.z));
    // Attenuate scattered daylight inside this room only. Sunlight is
    // occluded by the actual pleated cloth in the directional shadow map.
    float opening = 1.;
    if (p.y<3.6) {
      if (p.z<-.78 && p.x>.24) opening=drapeOpen[1];
      else if(p.z>-.78 && p.x>2.) opening=drapeOpen[0];
    } else if (p.z<-.6) {
      if (p.x< -2.35) opening=p.y<6.9 ? drapeOpen[2] : drapeOpen[5];
      else if(p.x>0.) opening=p.y<6.9 ? (p.x<3.5 ? drapeOpen[3] : drapeOpen[4]) : drapeOpen[6];
    } else if (p.y<6.9) opening=p.x<0. ? drapeOpen[7] : drapeOpen[8];
    else if(p.x<3.2) opening=drapeOpen[9];
    float transmission = mix(.24,1.,smoothstep(0.,.92,opening));
    float sky = max(side,end)*transmission;
    float fill = mix(1.04,.43*transmission+.24*sky,day);
    reflectedLight.indirectDiffuse *= visibility*fill;
    reflectedLight.indirectSpecular *= mix(.42,1.,visibility)*fill;
    reflectedLight.indirectDiffuse += diffuseColor.rgb*(1.-metalnessFactor)*visibility *
      day*(vec3(.12,.15,.20)*sky + vec3(.11,.085,.065)*transmission*max(0.,-n.y));
    // Grazing light from the two cove channels and vertical TV-wall strips.
    if (livingPower>0. && p.y<3.33 && p.x>2.22 && p.x<6.72 && p.z>-.57) {
      vec2 edge = vec2(p.x<4.48 ? 2.51 : 6.458,clamp(p.z,-.307,5.398));
      vec3 delta = vec3(edge.x,3.181,edge.y)-p;
      float cove = max(0.,dot(n,delta))/(.07+dot(delta,delta)*2.);
      float wall = 0.;
      if (p.z<.4 && p.x<6.38) {
        vec3 strip = vec3(p.x<4.35 ? 2.734 : 5.96,clamp(p.y,.31,3.14),-.45)-p;
        wall = max(0.,dot(n,strip))/(.04+3.*dot(strip,strip));
      }
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor)*visibility *
        villaTint*livingPower*(cove*.65+wall*.46);
      // Diffuse return from the ceiling coves, feathered at the open
      // hallway. Retain contact shading and the selected lamp colour.
      float bounce = smoothstep(2.22,2.94,p.x)*(1.-smoothstep(6.3,6.72,p.x))
        *smoothstep(-.57,-.19,p.z)*(1.-smoothstep(5.34,5.68,p.z));
      reflectedLight.indirectDiffuse += diffuseColor.rgb*(1.-metalnessFactor)*visibility
        *villaTint*vec3(1.,.83,.66)*livingPower*bounce*mix(.215,.055,day);
    }
    // A manually switched or emergency bedroom remains lit from the
    // corridor. Reuse the distance field instead of another shadow map.
    for (int i=0; i<remoteCount; ++i) {
      vec3 lamp = remoteCentres[i];
      vec4 b = remoteBounds[i];
      if (p.y>lamp.y+.20 || p.y<lamp.y-3.05 ||
          p.x<b.x || p.z<b.y || p.x>b.z || p.z>b.w) continue;
      if (p.y<3.34 && p.x<2.22 && p.z< -2.50) continue; // adjoining bathroom
      float pool = 5.6*downlight(p,n,lamp)+.14*visibility;
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor)*villaTint*pool;
    }
    // The range hood has its own switched emitter. Only the cabinet strip
    // follows the kitchen circuit.
    float taskPower = roomPower.z<0. ? villaLevels.z*(1.-smoothstep(.06,.52,day)) : roomPower.z;
    if (taskPower>0. && p.y>.52 && p.y<1.64 && p.x< -5.94 && p.z> -3.95 && p.z< -1.08) {
      vec3 rail = vec3(-6.698,1.57,clamp(p.z,-3.29,-1.77));
      float wash = downlight(p,n,rail)*(1.-smoothstep(-6.56,-5.94,p.x))*.72;
      wash *= 1.-smoothstep(.05,.66,abs(p.z-rail.z));
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor)*
        vec3(1.,.79,.51)*wash*taskPower*visibility;
    }
    if (upperPower>0. && p.x< -1.28 && p.z>.21 && p.z<5.8 && p.y<3.3) {
      float depth = clamp(p.z,1.68,4.43);
      float garage = downlight(p,n,vec3(-5.54,3.09,depth))+downlight(p,n,vec3(-2.896,3.09,depth));
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor) *
        vec3(.92,.94,1.)*upperPower*(garage*3.1+.08*visibility);
    }
    if (upperPower>0. && p.x> -2.41 && p.x<.01 && p.z< -1.45 && p.z> -5.02) {
      // Paired wall-mounted luminaires above each stair landing.
      float landing = p.y<4.09 ? 2.29 : (p.y<7.54 ? 5.89 : 9.19);
      vec3 axis = vec3(0.,0.,-1.);
      float spill = fixtureLight(p,n,vec3(-2.05,landing,-4.79),axis)
                  + fixtureLight(p,n,vec3(-.37,landing,-4.79),axis);
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor) *
        vec3(1.,.74,.44)*upperPower*.72*spill;
    }
    if (upperPower>0. && p.y>3.6 && p.y<6.63 && p.x< -1.5 && p.z>2.5) {
      float desk = downlight(p,n,vec3(-4.48,5.91,4.37));
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor) *
        vec3(1.,.78,.52)*upperPower*desk*1.68*smoothstep(2.5,3.7,p.z);
    }
    float lounge = p.y<6.9 ? roomPower.x : roomPower.y;
    if ((upperPower>0. || lounge>0.) && p.y>3.6 && p.z>-.32 && p.z<4.) {
      float height = p.y<6.9 ? 6.43 : 9.73;
      float light = p.x<5.55 ? upperPower*galleryLight(p,n,height) : 0.;
      if (roomPower.w>0. && lounge>0.) {
        vec3 lamp = p.y<6.9 ? vec3(3.85,6.35,1.88) : vec3(.60,9.52,1.68);
        light += lounge*3.6*downlight(p,n,lamp);
      }
      if (p.y>6.9 && lounge>0.) {
        light += lounge*.90*downlight(p,n,vec3(clamp(p.x,-.50,1.70),9.56,1.68));
      }
      // Upward spill from the luminous edge of the ceiling fittings.
      // Limit this to nearby downward-facing ceiling, not the floor above.
      if (n.y<-.1 && abs(p.y-height)<.25) {
        vec2 centre = p.y<6.9 ? vec2(3.85,1.88) : vec2(clamp(p.x,-.55,1.75),1.68);
        vec2 offset = p.xz-centre;
        float width = p.y<6.9 ? .47 : .18;
        light += lounge*(-n.y)*.75*width/(width+dot(offset,offset));
      }
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor) *
        vec3(1.,.76,.50)*1.08*light*smoothstep(-.32,0.,p.z)*(1.-smoothstep(3.5,4.,p.z));
    }
  }
`;

export class VillaLighting implements FeatureModule {
  readonly id = 'villa-lighting';
  private readonly restore: (() => void)[] = [];
  private readonly shades = new Set<MeshStandardMaterial>();
  private readonly lamps: { light: PointLight; previous: Vector3; active: boolean; prepared?: boolean; nearResident?: boolean }[] = [];
  private elapsed = 0;
  private smooth = false;
  setSmooth(enabled:boolean) { this.smooth=enabled; }
  private following = false;
  private lastPose?: string;
  private residentVisible = true;
  private resident?: Object3D;
  private readonly nearbyWindows = new Set<SpotLight>();
  private readonly residentCentre = new Vector3();
  private readonly upperPower = { value: 0 };
  private readonly roomPower = new Vector4(0,0,-1,0);
  private readonly bedroomLights = new Map<string,{ centre: Vector3; bounds: Box3 }>();
  private readonly remoteCount = { value: 0 };
  private readonly remoteCentres = Array.from({length:6},()=>new Vector3());
  private readonly remoteBounds = Array.from({length:6},()=>new Vector4());
  private readonly bathShades = new Map<string,{ source: MeshStandardMaterial; copy: MeshStandardMaterial }>();
  private readonly bedroomShades = new Map<string,{ source: MeshStandardMaterial; copy: MeshStandardMaterial }>();
  private readonly rails=['living','Curtain_Bedroom_1F_Senior','Curtain_Bedroom_2F_A',
    'Curtain_Bedroom_2F_B','Curtain_Bedroom_2F_C','Curtain_Bedroom_3F_Master',
    'Curtain_Bedroom_3F_Guest','Study_Drape','Curtain_Floor_02','Curtain_Floor_03'];
  private readonly drapeOpen=new Float32Array(10).fill(1);
  constructor(private readonly devices?: VillaDevices,private readonly interior?:Pick<InteriorDetail,'openness'>) {}

  private diningGlass?: MeshStandardMaterial;

  private prepareDiningLamp(root: Object3D) {
    // In villa.glb Light_Dining is the support rod. The three globes are
    // one separate mesh sharing Bedroom opal with unrelated room lights.
    const bar = root.getObjectByName('Light_Dining');
    const parts = root.getObjectByName('Dining_Joinery')?.children;
    const bulbs = parts?.find(o => o instanceof Mesh && o.material.name === 'Bedroom opal');
    const trim = parts?.find(o => o instanceof Mesh && o.material.name === 'Champagne trim');
    if (!(bar instanceof Mesh && bulbs instanceof Mesh && trim instanceof Mesh)) return;

    bulbs.updateWorldMatrix(true, false);
    const bounds = new Box3().setFromObject(bulbs, true);
    const centre = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    if (size.z <= 0 || size.y <= 0 || size.x < 3 * size.z) return;

    const original = { bar: bar.material, glass: bulbs.material, shape: bulbs.geometry };
    bar.material = trim.material;
    const glass = new MeshStandardMaterial({
      name: 'Dining opal', color: 0xfbf2de, roughness: .62, emissive: 0xffd397, emissiveIntensity: 0,
    });
    // The point used to light the table is only 3 cm below the centre
    // globe. Bound its reflection on the diffuser, retaining the rim falloff.
    glass.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float facing = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
        float down = (normal * mat3(viewMatrix)).y;
        float power = smoothstep(0., .52, totalEmissiveRadiance.r);
        vec3 reflected = max(outgoingLight - totalEmissiveRadiance, vec3(0.));
        reflected *= (1. - .86 * power) / (1. + (.18 + power) * reflected);
        outgoingLight = reflected + totalEmissiveRadiance * (.38 + .66 * facing - .16 * down);
        #include <opaque_fragment>
      `);
    };
    glass.customProgramCacheKey = () => 'dining-opal';
    this.diningGlass = bulbs.material = glass;

    // Rebuild the low-poly globes at their measured centres in one draw.
    const radius = size.z / 2;
    const local = bulbs.matrixWorld.clone().invert();
    const spheres = [-1,0,1].map(i => new SphereGeometry(radius, 48, 32)
      .scale(1, size.y / size.z, 1)
      .translate(centre.x + i*(size.x/2 - radius), centre.y, centre.z).applyMatrix4(local));
    const shape = mergeGeometries(spheres);
    spheres.forEach(g => g.dispose());
    bulbs.geometry = shape;
    this.restore.push(() => {
      bar.material = original.bar;
      bulbs.material = original.glass;
      bulbs.geometry = original.shape;
      this.diningGlass = undefined;
      glass.dispose();
      shape.dispose();
    });
  }

  private prepareRoomLights(root: Object3D) {
    // Each room needs independent emission even though the GLB uses
    // the same glass for bedrooms, bathrooms, the hall and the staircase.
    const isolate = (name:string, shades:typeof this.bedroomShades) => {
      root.getObjectByName(name)?.traverse(node => {
        if (!(node instanceof Mesh) || node.material.name !== 'Bedroom opal') return;
        const source = node.material as MeshStandardMaterial;
        const copy = source.clone();
        copy.onBeforeCompile = source.onBeforeCompile;
        copy.customProgramCacheKey = source.customProgramCacheKey;
        node.material = copy;
        shades.set(name,{source,copy});
        this.restore.push(()=>{node.material=source;copy.dispose();});
      });
    };
    for (const bath of bathCeilings) isolate('Bath_Vanity_'+bath.name, this.bathShades);
    root.traverse(room => {
      const centre = room.userData.bedroomLights;
      if (!Array.isArray(centre) || !Array.isArray(room.userData.bedroomBounds)) return;
      const key = bedroomLightKey(room.name);
      this.bedroomLights.set(key,{ centre:new Vector3().fromArray(bedroomEmitters(room.name, centre)), bounds:new Box3().setFromArray(room.userData.bedroomBounds) });
      isolate(key, this.bedroomShades);
    });
  }
  private readonly livingPower = { value: NaN };
  private livingShade?: MeshStandardMaterial;
  private readonly diffuser = new MeshStandardMaterial({
    color: 0xfff3df, emissive: 0xffdaa0, emissiveIntensity: 0, roughness: .7,
  });
  private readonly studyShade = this.diffuser.clone();
  private nightPass = false;
  private readonly table = new Vector4();
  private readonly sofa = new Vector4();
  private readonly windows = new Map<keyof typeof openings, SpotLight>();

  private measure(root: Object3D, name: string, bounds: Vector4): void {
    const node = root.getObjectByName(name);
    if (!node?.visible) { bounds.set(0,0,-1,-1); return; }
    const { min, max } = new Box3().setFromObject(node);
    bounds.set((max.x+min.x)/2, (max.z+min.z)/2, (max.x-min.x)/2, (max.z-min.z)/2);
  }

  private addFamilyLamp(scene: Scene): void {
    const fixture = new Group();
    fixture.name = 'Core_Family_Ceiling';
    fixture.position.fromArray(ceiling.family.from);
    fixture.position.y = 6.62;
    const brass = new MeshStandardMaterial({ color: 0xa07544, metalness: .69, roughness: .34 });
    const trim = new MeshStandardMaterial({ color: 0x40322a, metalness: .55, roughness: .44 });
    const parts = [
      { radius: .31, height: .055, y: -.026, mat: trim },
      { radius: .53, height: .046, y: -.072, mat: brass },
      { radius: .51, height: .073, y: -.129, mat: this.diffuser },
      { radius: .526, height: .019, y: -.163, mat: brass },
      { radius: .493, height: .02, y: -.176, mat: this.diffuser },
    ];
    const meshes = parts.map(({ radius, height, y, mat }) => {
      const mesh = new Mesh(new CylinderGeometry(radius,radius,height,72),mat);
      mesh.position.y = y;
      fixture.add(mesh);
      return mesh;
    });
    const pendant = new Group();
    pendant.name = 'Core_Study_Pendant';
    pendant.position.set(-4.48,6.62,4.37);
    for (const [radius, height, y, material] of [
      [.086,.046,-.023,trim], [.012,.39,-.227,brass],
      [.157,.083,-.46,brass], [.151,.13,-.565,this.studyShade], [.154,.012,-.63,brass],
      [.14,.009,-.637,this.studyShade],
    ] as const) {
      const mesh = new Mesh(new CylinderGeometry(radius,radius,height,48),material);
      mesh.position.y = y;
      pendant.add(mesh);
      meshes.push(mesh);
    }
    scene.add(fixture,pendant);
    this.restore.push(() => {
      scene.remove(fixture,pendant);
      for (const mesh of meshes) mesh.geometry.dispose();
      brass.dispose();
      trim.dispose();
      this.diffuser.dispose();
      this.studyShade.dispose();
    });
  }

  private addWindow(scene: Scene, room: keyof typeof openings): void {
    const sky = new SpotLight(0xe0eeff, 0, 8, 1.23, 1, 0);
    sky.position.fromArray(openings[room].from);
    sky.target.position.fromArray(openings[room].to);
    this.windows.set(room, sky);
    sky.castShadow = true;
    sky.shadow.mapSize.setScalar(1024);
    sky.shadow.camera.near = .12;
    sky.shadow.normalBias = .012;
    sky.shadow.bias = -.00008;
    sky.shadow.radius = 3.5;
    sky.shadow.intensity = .84;
    sky.shadow.autoUpdate = false;
    sky.shadow.needsUpdate = true;
    scene.add(sky,sky.target);
    this.restore.push(() => {
      scene.remove(sky,sky.target);
      sky.dispose();
    });
  }

  init(scene: Scene, root: Object3D): void {
    const lights = scene.children.filter((child): child is PointLight => child instanceof PointLight);
    if (lights.length === fixtures.length) lights.forEach((light, i) => {
      const fixture = fixtures[i]!;
      const position = light.position.clone();
      const original = light.shadow;
      const casts = light.castShadow;
      if ('position' in fixture) light.position.fromArray(fixture.position);
      const shadow = light.shadow = original.clone();
      light.castShadow = true;
      shadow.mapSize.setScalar(fixture.size);
      // Ignore the lamp's own globes and support in its proxy point shadow.
      // The dining bar ends <0.36 m above the point, flowers start >0.48 m below.
      shadow.camera.near = i === 0 ? .85 : i === 2 ? .44 : .1;
      shadow.camera.far = light.distance;
      shadow.camera.updateProjectionMatrix();
      shadow.bias = -.00012;
      shadow.normalBias = .009;
      shadow.radius = 3.5;
      shadow.intensity = .90;
      shadow.autoUpdate = false;
      shadow.needsUpdate = true;
      this.lamps.push({ light, previous: light.position.clone(), active: false });
      this.restore.push(() => {
        light.position.copy(position);
        light.castShadow = casts;
        shadow.dispose();
        light.shadow = original;
      });
    });

    this.resident = root.getObjectByName('Character_Resident');
    this.prepareDiningLamp(root);
    this.addFamilyLamp(scene);
    if (this.devices) this.prepareRoomLights(root);
    this.addWindow(scene, 'living');
    this.addWindow(scene, 'kitchen');
    this.addWindow(scene, 'bedroom');

    const box = new Box3();
    const materials = new Set<MeshStandardMaterial>();
    root.updateWorldMatrix(true, true);
    this.measure(root, 'Living_CoffeeTable_Curated', this.table);
    this.measure(root, 'Living_Sofa_Main_1_Curated', this.sofa);
    root.traverseVisible(node => {
      if (!(node instanceof Mesh) || node.userData.walkSurface) return;
      const geo = node.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!(node instanceof SkinnedMesh) && !box.copy(geo.boundingBox).applyMatrix4(node.matrixWorld).intersectsBox(interior)) return;
      let opaque = false;
      for (const mat of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!(mat instanceof MeshStandardMaterial) || (mat.transparent && !mat.alphaTest)) continue;
        materials.add(mat);
        if (!mat.name.match(/opal|glow/i)) opaque = true;
      }
      if (!opaque || node.parent?.userData.fixtureHardware) return;
      const cast = node.castShadow, receive = node.receiveShadow;
      node.castShadow = node.receiveShadow = true;
      this.restore.push(() => { node.castShadow = cast; node.receiveShadow = receive; });
    });
    for (const mat of materials) this.configureMaterial(mat);
  }

  private configureMaterial(mat: MeshStandardMaterial): void {
    const side = mat.shadowSide, strength = mat.emissiveIntensity;
    const before = mat.onBeforeCompile, cache = mat.customProgramCacheKey;
    // The glTF metal/roughness texture is packed. Reuse the same sampler
    // to leave room for all three window shadows on 16-unit WebGL2 devices.
    const packed = !!mat.metalnessMap && mat.metalnessMap === mat.roughnessMap;
    const key = cache.call(mat) + ':villa-lighting:' + packed;
    mat.shadowSide = mat.userData.blackout ? DoubleSide : BackSide;
    if (mat.name === 'Television Screen') mat.emissiveIntensity = 0;
    if (mat.name === 'Light_LivingRoom_glow') this.livingShade=mat;
    if (mat.name === 'Bodymat' || mat.name === 'Eyesmat') {
      // Skinning and facial morphs need two vertex textures. Drop the
      // inactive emission map and the low-amplitude skin detail normal.
      const color = mat.emissive.clone();
      const emission = mat.emissiveMap, normal = mat.normalMap;
      mat.emissive.set(0);
      mat.emissiveMap = null;
      if (mat.name === 'Bodymat') mat.normalMap = null;
      this.restore.push(() => {
        mat.emissive.copy(color);
        mat.emissiveMap = emission;
        mat.normalMap = normal;
      });
    }
    if (/^Bedroom opal$|^Light_(Kitchen|Dining|MultiFunction)_glow$/.test(mat.name)) this.shades.add(mat);
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (shader, renderer) => {
      // Reserve the AO chunk while the upstream hook supplies field sampling,
      // contacts and point-light culling. Keep any other shader extensions.
      const chunk = '#include <aomap_fragment>';
      const slot = '/* villa indirect */';
      shader.fragmentShader = shader.fragmentShader.replace(chunk, slot);
      before.call(mat, shader, renderer);
      if (packed) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>',
          ShaderChunk.metalnessmap_fragment.replace('metalnessMap,', 'roughnessMap,'));
      }
      if (shader.uniforms.villaDistance) {
        shader.uniforms.drapeOpen = { value:this.drapeOpen };
        shader.uniforms.tableBounds = { value: this.table };
        shader.uniforms.sofaBounds = { value: this.sofa };
        shader.uniforms.upperPower = this.upperPower;
        shader.uniforms.roomPower = { value:this.roomPower };
        shader.uniforms.livingPower = this.livingPower;
        shader.uniforms.remoteCount = this.remoteCount;
        shader.uniforms.remoteCentres = { value:this.remoteCentres };
        shader.uniforms.remoteBounds = { value:this.remoteBounds };
        if (this.lamps.length === fixtures.length) {
          shader.fragmentShader = shader.fragmentShader
            .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', fixtureDispatch)
            .replace('void main() {', sampleFitting + '\nvoid main() {');
        }
        // Declare the gallery functions after the distance-field helpers.
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', localLighting + '\nvoid main() {');
      }
      shader.fragmentShader = shader.fragmentShader.replace(slot,
        shader.uniforms.villaDistance ? chunk + '\n' + indirect : chunk);
    };
    mat.needsUpdate = true;
    this.restore.push(() => {
      mat.shadowSide = side;
      mat.emissiveIntensity = strength;
      mat.customProgramCacheKey = cache;
      mat.onBeforeCompile = before;
      mat.needsUpdate = true;
    });
  }

  update(delta: number, state: HouseState): void {
    const day = daylightAt(state.comfort.sunHour);
    const automatic = state.smart.sceneMode === 'home'
      ? 1 - MathUtils.smoothstep(day, .06, .52) : 1;
    // BedroomLighting writes fresh base levels for both lamps and shades each frame.
    for (const shade of this.shades) shade.emissiveIntensity *= automatic;
    // A stationary camera turn does not move the casters. Only sample idle
    // breathing occasionally. Switches, cabinet motion and pose changes
    // invalidate the relevant maps immediately, independently of this clock.
    const following = !!this.devices?.manualAction;
    const pose = this.devices?.manualAction ?? state.character?.currentAction;
    const visible = !this.resident || this.resident.visible && this.resident.parent?.visible !== false;
    const changed = following !== this.following || this.lastPose !== pose || visible !== this.residentVisible;
    this.lastPose = pose;
    this.residentVisible = visible;
    const interval = pose === 'Idle' ? 1 / 6 : (this.smooth ? 1 / 20 : 1 / 30);
    this.elapsed += delta;
    const animate = changed || this.elapsed >= interval - 1e-6;
    if (animate) this.elapsed = changed ? 0 : this.elapsed % interval;
    if (following && this.resident) {
      this.resident.getWorldPosition(this.residentCentre);
      this.residentCentre.y += .9;
    }
    this.following = following;
    const mode = state.smart.sceneMode;
    const manual = mode === 'emergency' ? undefined : this.devices?.lamps;
    const family = manual?.Core_Family_Ceiling;
    const multi = manual?.Light_MultiFunction;
    const kitchen = manual?.Light_Kitchen;
    const dining = manual?.Light_Dining;
    for (const shade of this.shades) {
      const on = shade.name === 'Light_Kitchen_glow' ? kitchen :
        shade.name === 'Light_Dining_glow' ? dining : shade.name === 'Light_MultiFunction_glow' ? multi : undefined;
      if (on !== undefined) shade.emissiveIntensity = on ? 2.6 : 0;
    }
    let occupied: boolean | undefined;
    const main = this.lamps[4]?.light;
    let activeKey: string | undefined;
    this.remoteCount.value = 0;
    for (const [key,{ centre,bounds }] of this.bedroomLights) {
      const on = manual?.[key];
      const inside = main?.userData.occupiedFixture === key;
      if (inside) {
        activeKey = key;
        occupied = on;
      } else if ((on || mode==='emergency') && this.remoteCount.value<this.remoteCentres.length) {
        const i = this.remoteCount.value++;
        this.remoteCentres[i]!.copy(centre);
        this.remoteBounds[i]!.set(bounds.min.x,bounds.min.z,bounds.max.x,bounds.max.z);
      }
      const shade = this.bedroomShades.get(key);
      if (shade) shade.copy.emissiveIntensity = on != null ? (on ? 2.1 : 0)
        : inside || mode==='emergency' ? shade.source.emissiveIntensity : 0;
    }
    if (this.devices && this.devices.occupiedBedroom !== activeKey) this.devices.occupiedBedroom = activeKey;
    for (const [key,shade] of this.bathShades) {
      const lit = main && main.intensity>0 && main.userData.occupiedFixture===key;
      shade.copy.emissiveIntensity = lit ? shade.source.emissiveIntensity : 0;
    }
    const target=Number(state.smart.livingLightOn);
    const previous=this.livingPower.value;
    // Bypass fading on initial load and safety / away transitions.
    this.livingPower.value=mode!=='home' || !Number.isFinite(previous) ? target :
      previous+MathUtils.clamp(target-previous,-delta*5,delta*5);
    if(this.livingShade) this.livingShade.emissiveIntensity=this.livingPower.value*2.8;
    const lastLiving=this.drapeOpen[0],lastMaster=this.drapeOpen[5];
    for(let i=0;i<this.rails.length;i++) {
      const key=this.rails[i]!;
      this.drapeOpen[i]=this.interior?.openness(key) ??
        (i===0 ? state.smart.curtainOpenRatio : this.devices?.curtains?.[key] ?? .8);
    }
    const daylight = day * (.12+.88*this.drapeOpen[0]!);
    const night = day <= .34 || mode === 'emergency';
    const level = mode === 'home' ? 1-MathUtils.smoothstep(day,.035,.34) : Number(mode === 'emergency');
    this.upperPower.value = level;
    this.roomPower.set(family == null ? level : +family, multi == null ? level : +multi, kitchen == null ? -1 : +kitchen, +!night);
    this.diffuser.emissiveIntensity = 3.1*this.roomPower.x;
    this.studyShade.emissiveIntensity = 2.6*level;
    for (const [room, sky] of this.windows) {
      const opening = openings[room];
      if (room === 'living') {
        if (daylight > 0 && (sky.intensity === 0 || animate || lastLiving!==this.drapeOpen[0])) sky.shadow.needsUpdate = true;
        sky.intensity = daylight * opening.power;
        continue;
      }
      const lamp = room === 'kitchen' ? ceiling.family : ceiling.multi;
      if (this.nightPass !== night) {
        sky.position.fromArray(night ? lamp.from : opening.from);
        if (night) sky.target.position.copy(sky.position).y -= 2;
        else sky.target.position.fromArray(opening.to);
        sky.distance = night ? 5.2 : 8;
        sky.angle = night ? 1.39 : 1.23;
        sky.penumbra = night ? .58 : 1;
        sky.decay = night ? 2 : 0;
        sky.shadow.intensity = night ? .98 : .84;
        sky.color.setHex(night ? 0xffdeb4 : 0xe0eeff);
        sky.shadow.needsUpdate = true;
      }
      const ceilingPower = room === 'kitchen' ? this.roomPower.x : this.roomPower.y;
      const windowPower = room === 'bedroom' ? day*(.12+.88*this.drapeOpen[5]!) : day*.86;
      if(!night && room==='bedroom' && lastMaster!==this.drapeOpen[5]) sky.shadow.needsUpdate=true;
      const off = sky.intensity === 0;
      sky.intensity = night ? ceilingPower*lamp.power : windowPower * opening.power * MathUtils.smoothstep(day,.34,.56);
      const near = following && sky.position.distanceToSquared(this.residentCentre) < (sky.distance + 1) ** 2;
      if (sky.intensity > 0 && (off || near !== this.nearbyWindows.has(sky) || (near && animate))) {
        sky.shadow.needsUpdate = true;
      }
      if (near) this.nearbyWindows.add(sky);
      else this.nearbyWindows.delete(sky);
    }
    this.nightPass = night;
    let roomBudget = 1;
    this.lamps.forEach((lamp, i) => {
      const { light, previous } = lamp;
      if(i===0) light.intensity=9.4*fixtures[0].power*this.livingPower.value;
      else if (i===2 && dining != null) light.intensity = +dining * 2.85 * fixtures[i].power;
      else if (i===3 && kitchen != null) light.intensity = +kitchen * 8.6 * fixtures[i].power;
      else if (i>=4 && occupied != null && !main?.userData.prepareRoom) light.intensity = +occupied*(i===4 ? 7.8 : 1.1)*fixtures[i]!.power;
      else if (i === 5 && light.distance > 4) light.intensity *= fixtures[4].power*automatic;
      else light.intensity *= fixtures[i]!.power*automatic;
      if (i === 2 && this.diningGlass) this.diningGlass.emissiveIntensity = light.intensity;
      const active = light.intensity > 0;
      // Refresh only lit volumes that the resident can reach. Refresh once
      // more on leaving a volume to clear the character's last shadow.
      const near = following
        ? light.position.distanceToSquared(this.residentCentre) < (light.distance + 1) ** 2
        : i < 2;
      const moved = !previous.equals(light.position);
      const prepare = this.smooth && i>=4 && light.userData.prepareRoom;
      // Three renders all six faces of a point shadow even with intensity=0.
      // Warm one private fixture per frame on approach. On instant teleports,
      // hold a pending lamp dark instead of sampling the previous room's map.
      if (this.smooth && i>=4 && (active || prepare) && moved) {
        if (!roomBudget) {
          light.intensity=0;
          lamp.active=false;
          lamp.prepared=false;
          return;
        }
        roomBudget--;
        light.shadow.needsUpdate=true;
        previous.copy(light.position);
        lamp.prepared=!!prepare;
      } else if (active && ((!lamp.active && !lamp.prepared) || moved ||
          near !== lamp.nearResident || (near && animate))) {
        light.shadow.needsUpdate = true;
        previous.copy(light.position);
      }
      // A short step back through the same doorway reuses the parked map.
      // KitchenFitout invalidates its two maps on actual cabinet motion.
      // A switch alone changes brightness, not the depth of the room.
      if (this.smooth && i>=2 && lamp.active && !active && !moved && !near && !lamp.nearResident) {
        lamp.prepared=true;
      }
      if (near && !active && !prepare) lamp.prepared=false;
      if (active) lamp.prepared=false;
      lamp.nearResident = near;
      lamp.active = active;
    });
  }

  reset(): void {
    this.elapsed = 0;
    this.livingPower.value=NaN;
    this.upperPower.value = this.diffuser.emissiveIntensity = this.studyShade.emissiveIntensity = 0;
    if (this.diningGlass) this.diningGlass.emissiveIntensity = 0;
    for (const lamp of this.lamps) lamp.active = lamp.prepared = false;
  }

  dispose(): void {
    for (const undo of this.restore.reverse()) undo();
    this.nearbyWindows.clear();
    this.resident = undefined;
    this.following = false;
    this.lastPose = undefined;
    this.restore.length = this.lamps.length = 0;
    this.shades.clear();
    this.bedroomLights.clear();
    this.bedroomShades.clear();
    this.bathShades.clear();
    if (this.devices) this.devices.occupiedBedroom = undefined;
    this.windows.clear();
  }
}
