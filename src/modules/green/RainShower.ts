import {
  BufferAttribute, BufferGeometry, LineSegments, Mesh, MeshBasicMaterial,
  Raycaster, RingGeometry, ShaderMaterial,
} from 'three';
import type { Intersection, Object3D } from 'three';
import { apron, driveFoot, driveHead, drop, forecourt, landing, patioHeight,
  rampFoot, rampHead, rampLeft, rampRight, rise } from '../../core/environment/EntryGrade';

const TOP=36;
const zone=(x:number,z:number,l:number,r:number,n:number,s:number)=>x>=l&&x<=r&&z>=n&&z<=s;

// First exposed surface in villa-local metres. Include the glazed study and
// canopy fitted later by WeatherAccess. Only the PV cells need actual ray hits.
export function rainSurface(root:Object3D) {
  const panels=root.getObjectByName('PV_Modules');
  const deck=root.getObjectByName('Roof_West_Slab')?10.21:10.4;
  root.updateWorldMatrix(true,false);
  panels?.updateWorldMatrix(true,true);
  const ray=new Raycaster(), hits:Intersection[]=[];
  ray.ray.direction.set(0,-1,0).transformDirection(root.matrixWorld);
  const inverse=root.matrixWorld.clone().invert();
  return (x:number,z:number)=>{
    if(zone(x,z,-2.71,.30,-6.06,.16))return 12.71;
    if(zone(x,z,3.49,7.25,-4.86,-.22))return 12.81;
    if(zone(x,z,-7.54,7.45,-6.1,6.25)){
      if(panels && zone(x,z,-7.25,3.4,.3,6.1)){
        ray.ray.origin.set(x,TOP,z).applyMatrix4(root.matrixWorld);
        hits.length=0;
        ray.intersectObject(panels,true,hits);
        if(hits[0])return Math.max(deck,hits[0].point.applyMatrix4(inverse).y+.01);
      }
      if(zone(x,z,3.45,7.45,.44,6.25))return z<4.36?9.77:6.96;
      return deck;
    }
    if(zone(x,z,-7.05,3.11,5.82,7.88))return 6.95-.014*(z-5.825);
    if(zone(x,z,-6.51,-.75,5.88,8.24)||zone(x,z,.52,7,5.86,8.62))
      return 3.65-.014*(z-5.86);
    if(zone(x,z,1.31,5.18,7,11.08))return 3.23;
    if(zone(x,z,7.81,9.39,-1.65,.81))return 1.65;
    if(zone(x,z,7.65,8.82,4.09,5.4))return 1.94;
    if(zone(x,z,-8.3,-3.64,8.94,10.9))return forecourt+1.55;
    if(z>=13.46&&z<=18)return z<13.64?forecourt:-drop;
    if(zone(x,z,-9.4,.815,6.16,13.46)){
      if(x<rampLeft)return landing-drop*Math.min(1,Math.max(0,(z-driveHead)/(driveFoot-driveHead)));
      if(x<rampRight)return landing-drop*Math.min(1,Math.max(0,(z-rampHead)/(rampFoot-rampHead)));
      return landing-rise*Math.min(3,Math.max(0,1+Math.floor((z-7.45)/.385)));
    }
    if(zone(x,z,.815,9.58,apron,13.46))return patioHeight(z);
    return -.03;
  };
}

// Two vertices per streak. Both endpoints share a phase, avoiding a line
// that wraps across the whole sky. The GPU advances them without uploads.
function buildRain(root:Object3D){
  const surface=rainSurface(root);
  const count=59500, pos=new Float32Array(count*6), motion=new Float32Array(count*6);
  let seed=26457;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  for(let i=0;i<count;i++){
    // A uniform background plus a soft density increase near the house.
    const radius=i<24000?65*Math.sqrt(rand()):Math.sqrt(rand())*(16+rand()*16);
    const theta=rand()*Math.PI*2,x=radius*Math.cos(theta),z=radius*Math.sin(theta);
    const floor=surface(x,z),speed=6.8+rand()*3.3,phase=rand();
    for(let k=0;k<2;k++){
      const j=i*6+3*k;
      pos[j]=x;pos[j+1]=floor;pos[j+2]=z;
      motion[j]=phase;motion[j+1]=speed;motion[j+2]=k;
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(pos,3));
  geometry.setAttribute('motion',new BufferAttribute(motion,3));
  return geometry;
}

export class RainShower {
  private readonly time={value:0};
  private readonly amount={value:0};
  private readonly lines:LineSegments<BufferGeometry,ShaderMaterial>;
  private readonly ripple=new Mesh(new RingGeometry(.95,1,48),
    new MeshBasicMaterial({color:0xa0edf2,transparent:true,depthWrite:false}));

  constructor(root:Object3D){
    const material=new ShaderMaterial({
      uniforms:{time:this.time,amount:this.amount,topY:{value:TOP}},
      transparent:true,depthWrite:false,toneMapped:false,
      vertexShader:`
        uniform float time, amount, topY;
        attribute vec3 motion;
        varying float alpha;
        void main(){
          float h=topY-position.y;
          // Reuse the streak for a short ballistic splash after impact.
          float cycle=h/motion.y+.14;
          float age=mod(time+motion.x*cycle,cycle)-h/motion.y;
          vec3 p=position;
          float opacity=.39+.18*motion.x;
          if(age<0.){
            p.y+=motion.y*(.024*motion.z-age);
            // Restrict low-altitude drift to the open side of the eaves.
            float margin=max(abs(p.x)-9.5,abs(p.z)-11.2);
            if(p.z>8.64&&p.x<1.31)margin=max(margin,1.31-p.x);
            float wind=.105*smoothstep(0.,3.,margin);
            p.x+=wind*min(p.y-position.y,13.-position.y)+.105*max(0.,p.y-13.);
          }else{
            float t=max(0.,age-.024*motion.z);
            float angle=motion.x*61.83;
            p.xz+=vec2(cos(angle),sin(angle))*t*.55;
            p.y+=.008+4.9*t*(.14-t);
            opacity=.86*(1.-age/.14);
          }
          vec4 mv=modelViewMatrix*vec4(p,1.);
          float d=length(mv.xyz);
          alpha=amount*opacity*(1.-.68*motion.z)
            *smoothstep(.55,2.7,d)*(1.-smoothstep(16.,49.,d))
            *(1.-smoothstep(topY-5.,topY,p.y));
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        varying float alpha;
        void main(){
          gl_FragColor=vec4(.70,.84,.94,alpha);
          #include <colorspace_fragment>
        }`,
    });
    this.lines=new LineSegments(buildRain(root),material);
    this.lines.name='Rainwater_Shower';
    this.lines.frustumCulled=false;
    this.ripple.name='Rainwater_Ripple';
    this.ripple.rotation.x=-Math.PI/2;
    this.ripple.position.set(-.16,.005,.12);
    for(const node of [this.lines,this.ripple]){
      node.visible=false;
      node.userData.pickable=false;
      node.userData.collidable=false;
    }
    root.add(this.lines);
    root.getObjectByName('RainGarden_Pool')?.add(this.ripple);
  }

  render(seconds:number,active:boolean,overflowing=false,delta?:number){
    this.ripple.visible=overflowing;
    if(overflowing){
      const wave=seconds%1;
      this.ripple.scale.setScalar(.035+wave*.31);
      this.ripple.material.opacity=(1-wave)*.75;
    }
    const target=Number(active);
    const step=delta===undefined?1:delta*1.45;
    this.amount.value+=Math.sign(target-this.amount.value)*Math.min(step,Math.abs(target-this.amount.value));
    this.time.value=seconds;
    this.lines.visible=this.amount.value>0;
  }

  dispose(){
    this.ripple.removeFromParent();
    this.ripple.geometry.dispose();
    this.ripple.material.dispose();
    this.lines.removeFromParent();
    this.lines.geometry.dispose();
    this.lines.material.dispose();
  }
}
