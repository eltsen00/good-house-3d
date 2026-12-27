import { circuit, lightLevel } from '../../store/lightingPolicy';
import type { InteriorDetail } from './InteriorDetail';
import { BoxGeometry, BackSide, DoubleSide, Box3, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PointLight, ShaderChunk, SkinnedMesh, SphereGeometry, SpotLight, Vector3, Vector4 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Object3D, Scene } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { bathCeilings, bedroomEmitters, bedroomLightKey, fixedEmitters, prepStrip } from '../../modules/character/FixtureLayout';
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
  uniform vec4 halls;
  uniform vec4 roomPower;
  uniform float readingPower;
  uniform float deskPower;
  uniform float livingPower;
  uniform int remoteCount;
  uniform vec4 remoteCentres[9];
  uniform vec4 remoteBounds[9];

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

  // The baked distance field includes the former cupboards in this open
  // recess. Integrate the diffuser along its length without tracing through
  // that stale volume. Main lights and screen-space contacts still cast shadows.
  float prepLight(vec3 p, vec3 n) {
    vec3 delta = vec3(${prepStrip.centre.join(',')}) - p;
    delta.y -= .008;
    float edge = 1.-smoothstep(.80,1.44,abs(delta.z));
    edge *= 1.-smoothstep(-6.36,-5.94,p.x);
    // Let the spill fade down the wall beyond the two ends of the worktop.
    edge *= smoothstep(.52,.94,p.y);
    if (edge<=0. || delta.y<=0.) return 0.;
    bool onCounter = abs(p.y-.946)<.004 && n.y>.9;
    float energy = 0.;
    for (int i=0; i<7; ++i) {
      vec3 ray = delta;
      ray.z += (float(i) - 3.) * (${prepStrip.length} / 7.);
      float d2 = dot(ray,ray);
      float transmission = 1.;
      if (onCounter) {
        // Project each sample through the current jars and stack of plates.
        vec2 jars = p.xz + ray.xz * (.11 / ray.y);
        float jar = min(distance(jars,vec2(-6.738,-2.09)),distance(jars,vec2(-6.738,-1.864)));
        float plate = distance(p.xz + ray.xz * (.06 / ray.y),vec2(-6.66,-3.203));
        transmission = smoothstep(.061,.096,jar) * smoothstep(.103,.155,plate);
      }
      energy += transmission * max(dot(n,ray),0.) * ray.y / ((.005+d2)*(.16+d2));
    }
    return .116 * energy * edge;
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
    // The GLB distance field still contains the old laundry island.
    // Blend out only that footprint and anchor the relocated units.
    if(p.y>6.93 && p.y<7.01 && n.y>.8 && p.x< -1.1 && p.z>1.) {
      visibility=mix(1.,visibility,floorVisibility(p.xz,vec4(-3.09,3.60,1.42,.76),.32));
      visibility*=mix(.46,1.,floorVisibility(p.xz,vec4(-3.71,2.73,.415,1.088),.19));
      visibility*=mix(.57,1.,floorVisibility(p.xz,vec4(-5.53,4.77,.89,.36),.21));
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
      vec3 lamp = remoteCentres[i].xyz;
      vec4 b = remoteBounds[i];
      if (p.y>lamp.y+.20 || p.y<lamp.y-3.05 ||
          p.x<b.x || p.z<b.y || p.x>b.z || p.z>b.w) continue;
      if (p.y<3.34 && lamp.x>2.22 && p.x<2.22 && p.z< -2.50) continue; // adjoining bathroom
      float pool = 5.6*downlight(p,n,lamp)+.14*visibility;
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor)*mix(vec3(1.,.58,.26),villaTint,remoteCentres[i].w)*pool*remoteCentres[i].w;
    }
    // The range hood has its own switched emitter. Only the cabinet strip
    // follows the kitchen circuit.
    float taskPower = roomPower.z<0. ? villaLevels.z*(1.-smoothstep(.06,.52,day)) : roomPower.z;
    if (taskPower>0. && p.y>.52 && p.y<1.64 && p.x< -5.94 && p.z< -1.) {
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor)*
        vec3(1.,.79,.51)*prepLight(p,n)*taskPower*visibility;
    }
    if (upperPower>0. && p.x< -1.28 && p.z>.21 && p.z<5.8 && p.y<3.3) {
      float depth = clamp(p.z,1.68,4.43);
      float garage = downlight(p,n,vec3(-5.54,3.09,depth))+downlight(p,n,vec3(-2.896,3.09,depth));
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor) *
        vec3(.92,.94,1.)*upperPower*(garage*3.1+.08*visibility);
    }
    if (halls.x>0. && p.y<3.3 && p.z<.2 && p.z> -2.49 && p.x>-.1 && p.x<2.21) {
      reflectedLight.directDiffuse+=diffuseColor.rgb * vec3(1.,.64,.32)*halls.x*
        (downlight(p,n,vec3(1.15,3.12,-1.48))*4.+.09*visibility);
    }
    if (halls.w>0. && p.x> -2.41 && p.x<.01 && p.z< -1.45 && p.z> -5.02) {
      // Paired wall-mounted luminaires above each stair landing.
      float landing = p.y<4.09 ? 2.29 : (p.y<7.54 ? 5.89 : 9.19);
      vec3 axis = vec3(0.,0.,-1.);
      float spill = fixtureLight(p,n,vec3(-2.05,landing,-4.79),axis)
                  + fixtureLight(p,n,vec3(-.37,landing,-4.79),axis);
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor) *
        vec3(1.,.74,.44)*halls.w*.72*spill;
    }
    if (upperPower>0. && p.y>3.6 && p.y<6.63 && p.x< -1.5 && p.z>2.5) {
      float desk = downlight(p,n,vec3(-4.48,5.91,4.37));
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor) *
        vec3(1.,.78,.52)*upperPower*desk*1.68*smoothstep(2.5,3.7,p.z);
    }
    // The articulated shade points down and towards the drawing board.
    if(deskPower>0. && p.y>4.43 && p.y<4.86 && p.z>4.15 && p.x< -3.4 && p.x> -4.94){
      vec3 toBulb=vec3(-4.089,4.813,4.738)-p;
      float d2=dot(toBulb,toBulb);
      vec3 ray=toBulb*inversesqrt(max(d2,.0001));
      float beam=smoothstep(.53,.93,dot(ray,vec3(.352,.889,.294)));
      float light=beam*max(dot(n,ray),0.)*(1.-smoothstep(.24,.54,d2))/(.12+d2);
      reflectedLight.directDiffuse+=diffuseColor.rgb*(1.-metalnessFactor)*vec3(1.,.82,.58)*light*deskPower*.58;
    }
    // Keep the study on its own circuit, including the glass sitting area.
    // Both fittings share the existing distance field and shader program.
    if(readingPower>0. && p.y>6.91 && p.x>3.45 && p.z<4.16) {
      vec3 centre = p.z<0. ? vec3(5.37,9.70,-2.45) : vec3(5.38,9.50,2.22);
      float glow = 6.8*downlight(p,n,centre) + .23*visibility;
      if(n.y<-.2 && p.y>9.49)glow += .44/(1.+dot(p.xz-centre.xz,p.xz-centre.xz));
      reflectedLight.directDiffuse += diffuseColor.rgb*(1.-metalnessFactor)*villaTint*glow*readingPower;
    }
    float lounge = p.y<6.9 ? roomPower.x : roomPower.y;
    float corridor=p.y<6.9 ? halls.y : halls.z;
    if ((corridor>0. || lounge>0.) && p.y>3.6 && p.z>-.32 && p.z<4.) {
      float height = p.y<6.9 ? 6.43 : 9.73;
      float light = p.x<5.55 ? corridor*galleryLight(p,n,height) : 0.;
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
  private readonly halls=new Vector4(0,0,0,0);
  private readonly levels=new Map<string,number>();
  private readonly auxiliary=new Map<MeshStandardMaterial,string>();
  private switchLed?:MeshStandardMaterial;
  private readonly upperPower = { value: 0 };
  private readonly deskPower = {value:0};
  private readonly readingPower = {value:0};
  private readonly roomPower = new Vector4(0,0,-1,0);
  private readonly bedroomLights = new Map<string,{ centre: Vector3; bounds: Box3 }>();
  private readonly remoteCount = { value: 0 };
  private readonly remoteCentres = Array.from({length:9},()=>new Vector4());
  private readonly remoteBounds = Array.from({length:9},()=>new Vector4());
  private readonly bathShades = new Map<string,{ source: MeshStandardMaterial; copy: MeshStandardMaterial }>();
  private readonly bedroomShades = new Map<string,{ source: MeshStandardMaterial; copy: MeshStandardMaterial }>();
  private readonly rails=['living','Curtain_Bedroom_1F_Senior','Curtain_Bedroom_2F_A',
    'Curtain_Bedroom_2F_B','Curtain_Bedroom_2F_C','Curtain_Bedroom_3F_Master',
    'Curtain_Bedroom_3F_Guest','Study_Drape','Curtain_Floor_02','Curtain_Floor_03'];
  private readonly drapeOpen=new Float32Array(10).fill(1);
  constructor(private readonly devices?: VillaDevices,private readonly interior?:Pick<InteriorDetail,'openness'>,private readonly compact=false) {}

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
    for (const bath of bathCeilings) {
      const key='Bath_Vanity_'+bath.name;
      isolate(key, this.bathShades);
      const [x,y,z]=bath.room;
      const width=bath.name==='East'?4.5:2.18;
      this.bedroomLights.set(key,{centre:new Vector3(x,bath.y-.06,z),bounds:new Box3().setFromCenterAndSize(new Vector3(x,y+1.5,z),new Vector3(width,3,2.92))});
    }
    const circuits:Record<string,string>={
      Entry_Joinery:'hall1',Gallery_2:'hall2',Gallery_3:'hall3',Mount_Gallery_2:'hall2',Mount_Gallery_3:'hall3',
      Kitchen_Millwork:'Light_Kitchen',Living_Joinery:'Light_LivingRoom',Mount_Living:'Light_LivingRoom',
      Stair_Enclosure_1:'stairs',Stair_Enclosure_2:'stairs',Stair_Enclosure_3:'stairs',
      Light_Garage:'garage',Bath_Vanity_West:'Bath_Vanity_East'
    };
    root.traverse(node=>{
      if(!(node instanceof Mesh)||node.material.name!=='Bedroom opal') return;
      const key=circuits[node.name]??circuits[node.parent?.name??''];
      if(!key)return;
      const source=node.material as MeshStandardMaterial;
      const copy=source.clone();
      copy.onBeforeCompile=source.onBeforeCompile;
      copy.customProgramCacheKey=source.customProgramCacheKey;
      this.auxiliary.set(copy,key);
      node.material=copy;
      this.restore.push(()=>{node.material=source;copy.dispose();});
    });
    const mount=new Group();
    mount.name='Living_Wall_Switch';
    mount.position.set(2.32,1.23,-.521);
    const plate=(w:number,h:number,z:number,y:number,color:number)=>{
      const mesh=new Mesh(new BoxGeometry(w,h,.012),new MeshStandardMaterial({color,roughness:.42}));
      mesh.position.set(0,y,z);
      mount.add(mesh);
      this.restore.push(()=>{mesh.geometry.dispose();mesh.material.dispose();});
      return mesh.material;
    };
    plate(.139,.151,0,0,0x343c40);
    plate(.117,.125,.012,0,0xe5dfd2);
    this.switchLed=plate(.046,.009,.024,.036,0x274645);
    this.switchLed.emissive.setHex(0x55ffb0);
    root.add(mount);
    this.restore.push(()=>mount.removeFromParent());
    const guide=new Mesh(new CylinderGeometry(.112,.112,.046,24),this.diffuser.clone());
    guide.position.set(1.15,3.19,-1.48);
    guide.name='Lobby_Downlight';
    this.auxiliary.set(guide.material,'hall1');
    root.add(guide);
    this.restore.push(()=>{guide.removeFromParent();guide.geometry.dispose();guide.material.dispose();});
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
    sky.shadow.mapSize.setScalar(this.compact ? 512 : 1024);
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
      shadow.mapSize.setScalar(this.compact ? Math.min(fixture.size, 256) : fixture.size);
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
        shader.uniforms.halls={value:this.halls};
        shader.uniforms.upperPower = this.upperPower;
        shader.uniforms.readingPower=this.readingPower;
        shader.uniforms.deskPower=this.deskPower;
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
    // A stationary camera turn does not move the casters. Only sample idle
    // breathing occasionally. Switches, cabinet motion and pose changes
    // invalidate the relevant maps immediately, independently of this clock.
    const following = !!this.devices?.manualAction;
    const pose = this.devices?.manualAction ?? state.character?.currentAction;
    const visible = !this.resident || this.resident.visible && this.resident.parent?.visible !== false;
    const changed = following !== this.following || this.lastPose !== pose || visible !== this.residentVisible;
    this.lastPose = pose;
    this.residentVisible = visible;
    const interval = pose === 'Idle' ? (this.smooth ? 1/4 : 1/6) : (this.smooth ? 1 / 20 : 1 / 30);
    this.elapsed += delta;
    const animate = changed || this.elapsed >= interval - 1e-6;
    if (animate) this.elapsed = changed ? 0 : this.elapsed % interval;
    if (following && this.resident) {
      this.resident.getWorldPosition(this.residentCentre);
      this.residentCentre.y += .9;
    }
    this.following = following;
    const mode = state.smart.sceneMode;
    const d=this.devices??{lamps:{}};
    // Standalone viewers without a navigation controller use the eye as their occupant.
    const eye=this.lamps[4]?.light.userData.occupiedFixture;
    if(this.devices && this.devices.walking===undefined) this.devices.occupiedBedroom=eye;
    const power=(key:string)=>{
      const desired=lightLevel(key,d,state);
      const previous=this.levels.get(key)??desired;
      const automatic=mode!=='emergency' && mode!=='away' && this.devices?.walking && this.devices.lamps[circuit(key)]==null;
      const dim=state.smart.period==='late'||mode==='sleep';
      const value=automatic && dim && key.startsWith('Bath_')
        ?previous+MathUtils.clamp(desired-previous,-delta*.5,delta*.75)
        :automatic && dim ? Math.max(desired,previous-delta*1.5) : desired;
      this.levels.set(key,value);
      return value;
    };
    const family=power('Core_Family_Ceiling'),multi=power('Light_MultiFunction');
    const kitchen=power('Light_Kitchen'),dining=power('Light_Dining');
    this.readingPower.value=power('Light_Reading');
    this.deskPower.value=power('Light_StudyDesk');
    const level=power('garage');
    for(const shade of this.shades)if(shade.name==='Bedroom opal')shade.emissiveIntensity=level*2.1;
    this.halls.set(power('hall1'),power('hall2'),power('hall3'),power('stairs'));
    const main=this.lamps[4]?.light;
    let occupied=0;
    this.remoteCount.value=0;
    for(const [key,{centre,bounds}] of this.bedroomLights){
      const bath=key.startsWith('Bath_');
      if(bath && !this.bathShades.has(key) && eye!==key)continue;
      const amount=bath && this.devices?.walking===undefined && mode!=='emergency' ?
        Number(eye===key && mode==='home' && day<.18):power(key);
      if(main?.userData.occupiedFixture===key) occupied=amount;
      else if(amount>0 && this.remoteCount.value<this.remoteCentres.length){
        const i=this.remoteCount.value++;
        this.remoteCentres[i]!.set(centre.x,centre.y,centre.z,amount);
        this.remoteBounds[i]!.set(bounds.min.x,bounds.min.z,bounds.max.x,bounds.max.z);
      }
      const shade=this.bedroomShades.get(key)??this.bathShades.get(key);
      if(shade) {
        shade.copy.emissiveIntensity=2.1*amount;
        shade.copy.emissive.setHex(amount<1?0xffb46e:0xffedd0);
      }
    }
    for(const shade of this.shades){
      if(shade.name==='Light_Kitchen_glow')shade.emissiveIntensity=kitchen*2.6;
      if(shade.name==='Light_MultiFunction_glow')shade.emissiveIntensity=multi*2.6;
      if(shade.name==='Light_Dining_glow')shade.emissiveIntensity=dining*2.6;
    }
    for(const [shade,key] of this.auxiliary) {
      const amount=key==='Light_LivingRoom'?Number(state.smart.livingLightOn):this.levels.get(key)??0;
      shade.emissiveIntensity=amount*2.2;
      shade.emissive.setHex(amount<1?0xffb46e:0xffebcc);
    }
    if(this.switchLed)this.switchLed.emissiveIntensity=state.smart.livingLightOn?1.6:0;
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
    this.upperPower.value = level;
    this.roomPower.set(family,multi,kitchen, +!night);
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
      else if (i===1) light.intensity=this.halls.x*5.9*fixtures[1].power;
      else if (i===2) light.intensity=dining*2.85*fixtures[2].power;
      else if (i===3) light.intensity=kitchen*8.6*fixtures[3].power;
      else if(!this.devices)light.intensity*=fixtures[i===5&&light.distance>4?4:i]!.power*(mode==='sleep'?1:level);
      else {
        const bath=main?.userData.occupiedFixture?.startsWith('Bath_');
        light.intensity=occupied*(bath?(i===6?0:2.85):i===4?7.8:1.1)*fixtures[bath?4:i]!.power;
        if(occupied<1)light.color.setHex(0xffb56b);
        else if(i===6)light.color.setHex(0xffbc7b);
      }
      if (i === 2 && this.diningGlass) this.diningGlass.emissiveIntensity = light.intensity;
      if(i===5 && light.shadow.camera.far!==light.distance){
        light.shadow.camera.far=light.distance;
        light.shadow.camera.updateProjectionMatrix();
      }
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
    this.levels.clear();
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
    this.levels.clear();this.auxiliary.clear();
    this.bedroomLights.clear();
    this.bedroomShades.clear();
    this.bathShades.clear();
    if (this.devices) this.devices.occupiedBedroom = undefined;
    this.windows.clear();
  }
}
