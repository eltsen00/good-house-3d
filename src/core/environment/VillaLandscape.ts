import {
  BoxGeometry, Color, CanvasTexture, Fog, Group, InstancedMesh, MathUtils, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Scene, Vector3,
} from 'three';
import { drop, gradedLawn } from './EntryGrade';
import { illuminateRoof } from './RoofPavilion';
import { woodland } from './Woodland';
import { detailSurfaces } from './SurfaceDetail';
import { joinery } from './Joinery';
import { drivewayCar } from './DrivewayCar';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { computeDaylight } from '../daylight';
import { valleySky } from './ValleySky';

export class VillaLandscape implements FeatureModule {
  readonly id = 'villa-landscape';
  private readonly root = new Group();
  private readonly sky = valleySky();
  private readonly mist = new Fog(0xbedde5, 30, 94);
  private readonly trees = woodland();
  private readonly restore: Array<() => void> = [];
  private readonly night = new Color(0x3a547c);
  private readonly day = new Color(0xa3c3d0);
  private readonly sunset = new Color(0xdc9c89);
  private readonly lamps = { value: 0 };
  private readonly diffusers = new Map<MeshStandardMaterial,number>();
  private hour = NaN;

  // Fixtures for each storey share a pair of batches (housing and glass).
  // Translate complete fittings in world space onto the solid balcony piers.
  private alignBalconyLights(root:Object3D) {
    root.updateWorldMatrix(true,true);
    const pt=new Vector3();
    for(const name of ['Sconces_Floor_02','Sconces_Floor_03','Window_FamilyRoom_Frame','Window_FamilyRoom_Glass']) {
      root.getObjectByName(name)?.traverse(node=>{
        if(!(node instanceof Mesh)) return;
        const source=node.geometry, copy=source.clone(), pos=copy.getAttribute('position');
        const inverse=node.matrixWorld.clone().invert();
        for(let i=0;i<pos.count;i++){
          pt.fromBufferAttribute(pos,i).applyMatrix4(node.matrixWorld);
          if(name.startsWith('Window_')) {
            if(pt.x<7.05)continue;
            pt.x-=.26;
          } else {
            const upper=name.endsWith('03');
            pt.x+=pt.x < -5 ? -.08 : upper ? 3.46 : pt.x>5 ? .30 : 0;
            pt.z+=upper ? .053 : .033;
          }
          pt.applyMatrix4(inverse);
          pos.setXYZ(i,pt.x,pt.y,pt.z);
        }
        copy.computeBoundingBox();
        copy.computeBoundingSphere();
        node.geometry=copy;
        this.restore.push(()=>{node.geometry=source;copy.dispose();});
      });
    }
  }

  init(scene: Scene, root: Object3D): void {
    const oldFog = scene.fog;
    scene.fog = this.mist;
    this.restore.push(() => { scene.fog = oldFog; });
    this.root.name = 'Core_Landscape';
    this.trees.mount(root);
    this.root.add(this.sky.mesh, this.trees.root);
    this.groundShadows();
    this.exteriorLighting(root);
    this.alignBalconyLights(root);
    this.restore.push(detailSurfaces(root));
    this.restore.push(joinery(root,this.root));
    this.restore.push(drivewayCar(root,this.root));
    illuminateRoof(root,this.lamps,this.restore);
    // Diffusers should follow the same daylight and away mode as the wall wash.
    root.traverseVisible(node=>{
      if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
      const mat=node.material;
      if(mat.name==='Entrance stair strip')this.diffusers.set(mat,3.2);
      if (mat.name==='Roof opal' || node.name==='Light_Roof_Terrace_Cove' || /^Light_(Entry_Vertical_[LR]|Porch)_glow$/.test(mat.name) ||
          (mat.name==='Warm Interior Glow' && /^(Sconces|Balcony_Trim|Sky_Cladding)/.test(node.parent?.name ?? ''))) {
        this.diffusers.set(mat,mat.emissiveIntensity);
      }
    });
    const turf = root.getObjectByName('Site_Ground');
    const grass = turf instanceof Mesh ? turf.material : undefined;
    const road = root.getObjectByName('Street_Asphalt');
    const lowered=!!root.getObjectByName('Front_Approach');
    const meadow = lowered?gradedLawn(true):new PlaneGeometry(360,360);
    const lawn = new Mesh(meadow,grass);
    if(!lowered){lawn.rotation.x=-Math.PI/2;lawn.position.y=-.045;}
    lawn.receiveShadow = true;
    this.root.add(lawn);
    this.restore.push(() => { meadow.dispose(); if (!grass) lawn.material.dispose(); });
    // Continue both ends of the existing road at its measured grade.
    const extend = (z:number, width:number, height:number, color:number) => {
      const geometry = new BoxGeometry(151,height,width);
      const shared = width>1 && road instanceof Mesh ? road.material : undefined;
      const material = shared ?? new MeshStandardMaterial({color,roughness:.92});
      for (const side of [-1,1]) {
        const strip = new Mesh(geometry, material);
        strip.position.set(side*94.5, height/2-.10-(lowered?drop:0),z);
        strip.receiveShadow = true;
        this.root.add(strip);
      }
      this.restore.push(() => { geometry.dispose(); if (!shared) material.dispose(); });
    };
    extend(15.8,4.4,.10,0x35383a);
    extend(13.55,.18,.19,0xc0bbae);
    // B exports the walls separately from the slabs. Both must occlude direct sunlight.
    for (const name of ['Floor_02_Walls','Floor_03_Walls','Window_LivingRoom_Frame','Roof_Canopy_Fascia']) {
      root.getObjectByName(name)?.traverse(node => {
        if (!(node instanceof Mesh) || node.castShadow) return;
        node.castShadow = true;
        this.restore.push(() => { node.castShadow = false; });
      });
    }
    scene.add(this.root);
    this.reset();
  }

  get overcast(){return this.sky.storm.value;}

  update(delta: number, state: HouseState): void {
    const target=state.green?.raining?1:0;
    const change=target-this.overcast;
    this.sky.storm.value+=Math.sign(change)*Math.min(Math.abs(change),delta*.85);
    const hour = state.comfort.sunHour;
    if (this.hour !== hour || change) this.setHour(hour);
    const mode = state.smart.sceneMode;
    this.lamps.value = (1 - MathUtils.smoothstep(this.sky.day.value,.28,.95)) *
      (mode === 'sleep' || mode === 'away' ? .18 : 1);
    for (const [mat,power] of this.diffusers) mat.emissiveIntensity=power*this.lamps.value*.72;
  }

  private setHour(hour: number): void {
    this.hour = hour;
    const { altitudeDeg, direction } = computeDaylight(hour);
    const day = MathUtils.smoothstep(altitudeDeg,-9,15);
    const dusk = 1-MathUtils.smoothstep(Math.abs(altitudeDeg-1),1,16);
    this.sky.sun.set(direction.x, direction.y, direction.z);
    this.sky.day.value = day;
    this.sky.dusk.value = dusk;
    const wet=this.overcast;
    this.mist.color.copy(this.night).lerp(this.day,day).lerp(this.sunset,dusk*.75*(1-wet))
      .multiplyScalar(1-.22*wet);
    this.mist.near=30-20*wet;
    this.mist.far=94-39*wet;
  }

  reset(): void { this.hour = NaN; this.sky.storm.value=0; }

  private groundShadows(): void {
    const stamp = document.createElement('canvas');
    stamp.width = stamp.height = 64;
    const ctx = stamp.getContext('2d')!;
    const falloff = ctx.createRadialGradient(32,32,0,32,32,32);
    falloff.addColorStop(0,'rgba(0,0,0,.72)');
    falloff.addColorStop(.5,'rgba(0,0,0,.38)');
    falloff.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle = falloff;
    ctx.fillRect(0,0,64,64);
    const map = new CanvasTexture(stamp);
    const material = new MeshBasicMaterial({map,transparent:true,depthWrite:false});
    const plane = new PlaneGeometry(9,8).rotateX(-Math.PI/2);
    const patches = new InstancedMesh(plane,material,this.trees.shadows.length);
    this.trees.shadows.forEach((pose,i) => {
      pose.updateMatrix();
      patches.setMatrixAt(i,pose.matrix);
    });
    this.root.add(patches);
    this.restore.push(() => { patches.dispose(); plane.dispose(); material.dispose(); map.dispose(); });
  }

  // Analytic wall washes aligned to the villa's actual sconces and entry strips.
  // Extend the existing interior shader rather than adding shadow passes.
  private exteriorLighting(root: Object3D): void {
    const materials = new Set<MeshStandardMaterial>();
    for (const name of ['Floor_02_Walls','Floor_03_Walls','Driveway_Main','Floor_01_Base_East',
      'Balcony_2F_East_Floor','Balcony_3F_Floor','Garden_Path','Site_Ground','Garage_Front',
      'Facade_EntryScreen','Entry_Recess_Dark_Lining','Entry_Canopy']) {
      const node = root.getObjectByName(name);
      if (node instanceof Mesh && node.material instanceof MeshStandardMaterial) materials.add(node.material);
    }
    const approach=root.getObjectByName('Front_Approach');
    approach?.traverse(o=>{
      if(o instanceof Mesh && o.material instanceof MeshStandardMaterial && o.material.name!=='Entrance stair strip')
        materials.add(o.material);
    });
    for (const mat of materials) {
      const before = mat.onBeforeCompile, cache = mat.customProgramCacheKey;
      const key = cache.call(mat)+':villa-wall-wash';
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = (shader,renderer) => {
        before.call(mat,shader,renderer);
        shader.uniforms.facadePower = this.lamps;
        shader.fragmentShader = 'uniform float facadePower;\n' + shader.fragmentShader.replace(
          '#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          if (facadePower > .001) {
            vec3 wp = cameraPosition - vViewPosition * mat3(viewMatrix);
            float wash = 0.;
            if (wp.z > 5.84 && wp.z < 8.65 && wp.y > 3.4) {
              float dx = min(abs(wp.x+6.96),wp.y < 6.85 ?
                min(abs(wp.x+.36),abs(wp.x-7.02)) : abs(wp.x-3.10));
              float dy = abs(wp.y-(wp.y < 6.85 ? 5.615 : 8.905));
              float cone = dx/(.135+.49*dy);
              wash = exp(-cone*cone-1.55*dy-2.1*abs(wp.z-5.93))*1.4;
            } else if (wp.z > 5.7 && wp.y < 3.35) {
              float edge = abs(wp.y-clamp(wp.y,.37,2.89));
              float strip = min(length(wp.xz-vec2(-1.07,5.99)),length(wp.xz-vec2(1.90,6.196)));
              wash = .79*exp(-2.1*strip-3.*edge);
              vec2 offset = wp.xz-vec2(.06,6.45);
              float drop = max(0.,3.149-wp.y);
              wash += .84*smoothstep(0.,.31,drop)*exp(-dot(offset,offset)/(.32+.57*drop))/(1.+.31*drop);
              if (wp.y < .5) {
                if (wp.x> -1.34 && wp.x<.815 && wp.z>7.3 && wp.z<8.8) {
                  // Soft spill from the three strips under the stone nosings.
                  float stepIndex=clamp(floor((wp.z-7.39)/.385),0.,2.);
                  float dz=wp.z-(7.45+stepIndex*.385);
                  float dy=wp.y-(.03-stepIndex*.13);
                  float fade=smoothstep(0.,.16,min(wp.x+1.34,.815-wp.x));
                  wash+=fade*.76*exp(-9.*abs(dz)-8.*abs(dy));
                }
                vec2 p = wp.xz - vec2(-3.8,6.55);
                wash += .24*exp(-.29*dot(p,p));
                p = wp.xz-vec2(5.,8.);
                wash += .21*exp(-.23*dot(p,p));
              }
            }
            totalEmissiveRadiance += vec3(1.,.51,.18)*wash*facadePower*(.24 + .76*diffuseColor.r);
          }`);
      };
      mat.needsUpdate = true;
      this.restore.push(() => { mat.onBeforeCompile = before; mat.customProgramCacheKey = cache; mat.needsUpdate = true; });
    }
  }

  dispose(): void {
    for (const [mat,power] of this.diffusers) mat.emissiveIntensity=power;
    this.diffusers.clear();
    this.root.removeFromParent();
    for (const restore of this.restore.reverse()) restore();
    this.restore.length = 0;
    this.sky.dispose();
    this.trees.dispose();
  }
}
