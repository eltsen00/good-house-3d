import {
  CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, RingGeometry, SRGBColorSpace, MathUtils, LinearFilter,
} from 'three';
import type { Object3D, Scene } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { FeatureModule, HouseState } from '../../types/houseState';
import type { VillaDevices } from '../../modules/interaction/VillaDevices';
import { screenFront } from './MediaWall';

export class Appliances implements FeatureModule {
  readonly id = 'villa-appliances';
  private readonly root = new Group();
  private readonly flap = new Group();
  private readonly water = new Group();
  private readonly screens: Mesh[] = [];
  private readonly ripples: Mesh<RingGeometry, MeshBasicMaterial>[] = [];
  private readonly lamp = new MeshBasicMaterial({ color:0x33424c });
  private readonly canvas = document.createElement('canvas');
  private readonly texture = new CanvasTexture(this.canvas);
  private readonly context = this.canvas.getContext('2d')!;
  private elapsed = 0;
  private painted = -1;
  private open = 0;
  constructor(private readonly devices: VillaDevices) {}

  init(_scene:Scene,root:Object3D) {
    this.canvas.width=640;
    this.canvas.height=360;
    this.texture.colorSpace=SRGBColorSpace;
    this.texture.generateMipmaps=false;
    this.texture.minFilter=LinearFilter;
    this.root.name='Core_Appliances';
    root.add(this.root);
    const display = new MeshBasicMaterial({map:this.texture,toneMapped:false});
    for(const [key,x,y,z,width] of [
      ['Living_TV',4.346,1.482,-.401,1.63],['Family_Lounge_TV',3.85,4.81,screenFront+.003,1.48],
    ] as const) {
      const screen = new Mesh(new PlaneGeometry(width,width*9/16),display);
      screen.position.set(x,y,z);
      screen.visible=false;
      screen.userData.pickable=false;
      screen.userData.deviceKey=key;
      this.screens.push(screen);
      this.root.add(screen);
    }
    const unit=new Group();
    unit.name='Core_LivingAC';
    unit.position.set(4.34,2.66,-.49);
    this.root.add(unit);
    const ivory=new MeshStandardMaterial({color:0xf5f3ec,roughness:.39});
    const dark=new MeshStandardMaterial({color:0x243137,roughness:.56});
    const box=(parent: Group, mat: MeshStandardMaterial | MeshBasicMaterial, w:number,h:number,d:number,
      x:number,y:number,z:number,r:number)=>{
      const m=new Mesh(new RoundedBoxGeometry(w,h,d,3,r),mat);
      m.position.set(x,y,z);
      parent.add(m);
    };
    box(unit,ivory,1.24,.329,.248,0,0,.118,.047);
    box(unit,dark,1.146,.079,.04,0,-.101,.223,.016);
    box(unit,ivory,1.223,.222,.051,0,.045,.222,.023);
    box(unit,this.lamp,.054,.008,.004,.472,.006,.249,.002);
    this.flap.position.set(0,-.064,.248);
    box(this.flap,ivory,1.14,.079,.013,0,-.039,0,.006);
    unit.add(this.flap);
    for(let i=0;i<12;i++)box(unit,dark,.006,.067,.045,-.50+i*.09,-.102,.227,.002);
    this.water.position.set(-5.119,.79,-5.249);
    this.water.visible=false;
    this.water.userData.pickable=false;
    this.root.add(this.water);
    const stream=new Mesh(new CylinderGeometry(.013,.008,.428,16),
      new MeshBasicMaterial({color:0xb2ebff,transparent:true,opacity:.6,depthWrite:false}));
    stream.position.y=.214;
    this.water.add(stream);
    const glint=new Mesh(new CylinderGeometry(.003,.0016,.428,8),
      new MeshBasicMaterial({color:0xeeffff,transparent:true,opacity:.82,depthWrite:false}));
    glint.position.set(.003,.214,.007);
    this.water.add(glint);
    for(let i=0;i<3;i++){
      const ring=new Mesh(new RingGeometry(.94,1,40),new MeshBasicMaterial({color:0xc9f4ff,transparent:true,depthWrite:false}));
      ring.rotation.x=-Math.PI/2;
      this.water.add(ring);
      this.ripples.push(ring);
    }
  }

  // A single locally drawn mountain panorama feeds both screens, including
  // water reflections and parallax. No video download or autoplay permission.
  private paint(t:number) {
    const c=this.context;
    const sky=c.createLinearGradient(0,0,0,360);
    sky.addColorStop(0,'#4978a4');sky.addColorStop(.57,'#ffca83');sky.addColorStop(1,'#398998');
    c.fillStyle=sky;c.fillRect(0,0,640,360);
    c.fillStyle='#fff4bf';c.beginPath();c.arc(455,134,46,0,Math.PI*2);c.fill();
    for(let j=0;j<3;j++){
      c.fillStyle=['#a28587','#586479','#214c60'][j]!;
      c.beginPath();c.moveTo(0,245);
      for(let i=0;i<=640;i+=4){
        const x=i+t*(7+6*j)+j*123;
        const h=32*Math.sin(x*.015)+14*Math.sin(x*.033)+4*Math.sin(x*.091);
        c.lineTo(i,152+j*33+h);
      }
      c.lineTo(640,245);c.fill();
    }
    for(let j=0;j<55;j++){
      c.fillStyle='rgba(255,233,181,'+(1-j/60)*.66+')';
      c.fillRect(447+Math.sin(j*93+t*2)*j*.84,246+j*2,8+(1+Math.cos(j*26+t))*14,1.4);
    }
    c.fillStyle='#112f41';
    for(let j=0;j<2;j++){
      c.beginPath();c.moveTo(j*640,200);
      c.lineTo(j?427:293,360);c.lineTo(j*640,360);c.fill();
    }
    this.texture.needsUpdate=true;
  }

  update(dt:number,state:HouseState) {
    this.elapsed+=dt;
    let playing=false;
    for(const screen of this.screens){
      screen.visible=!!this.devices.running[screen.userData.deviceKey];
      playing ||= screen.visible;
    }
    if(playing && (this.painted<0 || this.elapsed-this.painted>=1/15)){
      this.paint(this.elapsed);
      this.painted=this.elapsed;
    }
    const active=state.smart.acRunning;
    this.lamp.color.setHex(active ? 0x60ffca : 0x33424c);
    this.open=MathUtils.clamp(this.open+(active?1:-1)*dt*2,0,1);
    this.flap.rotation.x=-this.open*(1.09+.18*Math.sin(this.elapsed*1.25));
    this.water.visible=!!this.devices.running.Tap;
    if(this.water.visible)for(let i=0;i<this.ripples.length;i++){
      const phase=(this.elapsed*1.6+i/3)%1;
      const ring=this.ripples[i]!;
      ring.scale.setScalar(.012+.088*phase);
      ring.material.opacity=.86*(1-phase);
    }
  }
  reset(){
    this.elapsed=this.open=this.flap.rotation.x=0;
    this.painted=-1;
    this.water.visible=false;
    for(const screen of this.screens)screen.visible=false;
  }
  dispose(){
    this.root.removeFromParent();
    const materials=new Set<MeshStandardMaterial|MeshBasicMaterial>();
    this.root.traverse(m=>{if(m instanceof Mesh){m.geometry.dispose();materials.add(m.material);}});
    for(const m of materials)m.dispose();
    this.texture.dispose();
    this.root.clear();
    this.screens.length=this.ripples.length=0;
  }
}
