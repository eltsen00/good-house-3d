import {
  CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, RingGeometry, SRGBColorSpace, MathUtils, LinearFilter,
} from 'three';
import type { Object3D, Scene } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { FeatureModule, HouseState } from '../../types/houseState';
import type { VillaDevices } from '../../modules/interaction/VillaDevices';
import { Trim } from './Trim';
import { waterFinish } from './WaterFinish';
import { screenFront,tvX } from './MediaWall';

export class Appliances implements FeatureModule {
  readonly id = 'villa-appliances';
  private readonly root = new Group();
  private readonly flap = new Group();
  private static readonly segments=[63,6,91,79,102,109,125,7,127,111];
  private readonly digits:Mesh[][]=[];
  private readonly water = new Group();
  private readonly screens: Mesh[] = [];
  private readonly ripples: Mesh<RingGeometry, MeshBasicMaterial>[] = [];
  private readonly lamp = new MeshBasicMaterial({ color:0x33424c });
  private readonly canvas = document.createElement('canvas');
  private readonly texture = new CanvasTexture(this.canvas);
  private readonly context = this.canvas.getContext('2d')!;
  private flow?: {value:number};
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
      ['Living_TV',4.346,1.482,-.401,1.63],['Family_Lounge_TV',tvX,4.81,screenFront+.003,1.48],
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
    unit.position.set(4.34,2.66,-.666);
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
    const face=new Trim('AC_Trim',unit);
    const trim=new MeshStandardMaterial({color:0xadaca5,metalness:.44,roughness:.32});
    face.strip(trim,0,0,-.01,1.02,.213,.023);
    face.strip(trim,0,-.054,.248,1.179,.004,.002);
    face.strip(trim,0,.057,.249,.081,.009,.003);
    face.box(dark,[.466,.042,.248],[.153,.082,.006],.008);
    for(let i=-3;i<=3;i++)face.strip(dark,0,.165,.107+i*.016,1.044,.002,.007);
    for(const side of [-1,1])for(let i=0;i<6;i++)
      face.strip(trim,side*.62,.006+.013*i,.11,.002,.005,.105);
    face.finish();
    box(unit,this.lamp,.023,.004,.004,.473,-.022,.249,.002);
    for(const x of [.433,.471]){
      const digit:Mesh[]=[];
      for(const [dx,dy] of [[0,1], [1,.5],[1,-.5],[0,-1],[-1,-.5],[-1,.5],[0,0]] as const){
        const bar=new Mesh(new RoundedBoxGeometry(dx?.003:.022,dx?.021:.003,.001,1,.00045),this.lamp);
        bar.position.set(x+.012*dx,.041+dy*.024,.252);
        unit.add(bar);digit.push(bar);
      }
      this.digits.push(digit);
    }
    box(unit,this.lamp,.008,.008,.002,.507,.062,.252,.001);
    this.flap.position.set(0,-.064,.248);
    box(this.flap,ivory,1.14,.079,.013,0,-.039,0,.006);
    unit.add(this.flap);
    for(let i=0;i<12;i++)box(unit,dark,.006,.067,.045,-.50+i*.09,-.102,.227,.002);
    this.water.position.set(-5.119,.79,-5.249);
    this.water.visible=false;
    this.water.userData.pickable=false;
    this.root.add(this.water);
    const water=new MeshStandardMaterial({color:0x9ad1e6,roughness:.15});
    this.flow=waterFinish(water,true);
    const stream=new Mesh(new CylinderGeometry(.013,.008,.428,24),water);
    stream.position.y=.214;
    this.water.add(stream);
    for(let i=0;i<3;i++){
      const ring=new Mesh(new RingGeometry(.972,1,48),new MeshBasicMaterial({color:0xc9f4ff,transparent:true,depthWrite:false}));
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
    const temp=MathUtils.clamp(Math.round(state.comfort.indoorTemp),0,99);
    for(let i=0;i<this.digits.length;i++){
      const mask=Appliances.segments[i===0?Math.floor(temp/10):temp%10]!;
      const digit=this.digits[i]!;
      for(let j=0;j<7;j++)digit[j]!.visible=active && !!(mask & (1<<j));
    }
    this.open=MathUtils.clamp(this.open+(active?1:-1)*dt*2,0,1);
    this.flap.rotation.x=-this.open*(1.09+.18*Math.sin(this.elapsed*1.25));
    this.water.visible=!!this.devices.running.Tap;
    if(this.flow && this.water.visible)this.flow.value=this.elapsed;
    if(this.water.visible)for(let i=0;i<this.ripples.length;i++){
      const phase=(this.elapsed*1.6+i/3)%1;
      const ring=this.ripples[i]!;
      ring.scale.setScalar(.012+.088*phase);
      ring.material.opacity=.42*(1-phase);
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
    this.digits.length=this.screens.length=this.ripples.length=0;
  }
}
