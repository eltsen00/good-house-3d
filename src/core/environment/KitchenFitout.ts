import { Box3, BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PointLight, TorusGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { VillaDevices } from '../../modules/interaction/VillaDevices';
import { DoorBarrier } from '../navigation/DoorBarrier';
import type { WalkController } from '../navigation/WalkController';
import { hide, omitParts, Parts } from './InteriorParts';
import type { Finish,Undo } from './InteriorParts';
import { fruit, porcelain, tableSetting } from './TableSetting';
import { vanityLayout } from './VanityLayout';

type Motion = { key:string; t:number; barrier:DoorBarrier; place:(t:number)=>void };
type Palette = ReturnType<typeof palette>;
function palette(make:(color:number,metal?:number,rough?:number)=>Finish) {
  return { steel:make(0xa4acad,.65,.31), slate:make(0x53636b,.43,.32), coal:make(0x161d22,.13,.19),
    gold:make(0xd4a76a,.64,.28), milk:make(0xf7f3e8,0,.27), oak:make(0xc3976d), sage:make(0x78988b),
    green:make(0x56854c), orange:make(0xf79430), red:make(0xc33a23), blue:make(0x347675) };
}

export class KitchenFitout {
  readonly motions:Motion[]=[];
  private readonly effects:((dt:number)=>void)[]=[];
  private refreshShadows=()=>{};
  private walker?:WalkController;
  private readonly make:(color:number,metal?:number,rough?:number)=>Finish;
  private readonly m:Palette;
  constructor(private parent:Group,private devices:VillaDevices,root:Object3D,undo:Undo) {
    const carcass=root.getObjectByName('Kitchen_BackCabinets');
    const mill=root.getObjectByName('Kitchen_Millwork')!;
    this.make=(color,metalness=0,roughness=.44)=>{
      const mat=new MeshStandardMaterial({color,metalness,roughness,side:DoubleSide});
      if(carcass instanceof Mesh) mat.onBeforeCompile=carcass.material.onBeforeCompile;
      undo.push(()=>mat.dispose());
      return mat;
    };
    this.m=palette(this.make);
    // A continuous oak grain in local coordinates follows the door as
    // it swings. No extra texture unit is needed for the finish.
    const wood=this.m.oak, before=wood.onBeforeCompile;
    wood.onBeforeCompile=(shader,renderer)=>{
      before.call(wood,shader,renderer);
      shader.vertexShader='varying vec3 grainPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n grainPos=position;');
      shader.fragmentShader='varying vec3 grainPos;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float a = dot(grainPos.xz,vec2(1.,.87))+.003*sin(grainPos.y*13.);
        float b = 290.*a+3.*sin(54.*a)+.44*sin(361.*a);
        diffuseColor.rgb *= 1.+.053*sin(b)+.04*cos(a*93.)+.027*sin(b*2.3);
      `);
    };
    for(const key of ['Kitchen_Fridge','Kitchen_Hood','Kitchen_Island','Kitchen_Island_Top','Kitchen_BackCabinets']){
      const old=root.getObjectByName(key);
      if(old)hide(old,undo);
    }
    // Remove whole components from the material batches. Keep the recessed
    // sink, quartz, rear wall, overhead units, plants and original cooktop.
    for(const node of mill.children) if(node instanceof Mesh){
      const name=node.material.name;
      if(['Sage Upholstery','Champagne trim','Bedroom opal','Midnight wool','Clay rose'].includes(name)) hide(node,undo);
      else if(name==='Mist enamel'||name==='Biscuit stoneware') {
        omitParts(node,undo,b=>b.max.x< -6.1 || (b.min.x> -4.55 && b.max.x< -3.82 && b.min.y>.94 && b.max.y<1.28 && b.max.z< -5.18));
      }
      else if(['Natural Oak','Parchment','Graphite Metal','Brushed Steel'].includes(name)){
        omitParts(node,undo,b=>b.max.x< -6.1 || (name==='Graphite Metal' && b.min.y>1.8));
      }
    }
    // The two ceiling lights cache their shadows. Only invalidate those
    // affected by moving joinery, including the last frame of a reset.
    const kitchenLights=root.parent?.children.filter((n):n is PointLight=>
      n instanceof PointLight && n.position.x < -3 && n.position.z < -.8) ?? [];
    this.refreshShadows=()=>{for(const light of kitchenLights)light.shadow.needsUpdate=true;};
    tableSetting(root,parent,undo,this.make);
    this.fridge();
    this.storage();
    this.prep();
    this.hoodWall(root);
    this.hood();
    this.bathrooms(root);
  }

  private batch(key:string) {
    const p=new Parts('Fit_'+key,this.parent);
    p.group.userData.deviceKey=key;
    return p;
  }

  // Panels are authored in metres from the hinge or left slide stop.
  // The walking capsule uses the same rotation and translation as the mesh.
  private moving(key:string,x:number,z:number,width:number,base:number,height:number,angle:number,travel=0,orientation=0){
    const p=this.batch(key), b=new DoorBarrier();
    p.group.name='Moving_'+key;
    b.bottom=base;b.top=base+height;b.half=.035;
    const place=(t:number)=>{
      const a=orientation+angle*t;
      p.group.rotation.y=a;
      p.group.position.set(x,0,z+travel*t);
      b.ax=x;b.az=p.group.position.z;
      b.bx=x+width*Math.cos(a);b.bz=b.az-width*Math.sin(a);
    };
    place(0);
    this.motions.push({key,t:0,barrier:b,place});
    return p;
  }

  connect(walker:WalkController) {
    this.walker=walker;
    const box=(a:number,b:number,c:number,d:number,e:number,f:number)=>new Box3(new Vector3(a,b,c),new Vector3(d,e,f));
    walker.installFurniture([
      {original:box(-7.038,.055,-4.599,-6.305,2.56,-2.41),replacement:box(-7.015,.06,-3.46,-6.34,.946,-1.58)},
      {original:box(-7.015,.05,-5.51,-6.103,2.28,-4.54),replacement:box(-7,.055,-5.49,-6.12,2.27,-4.677)},
    ],this.motions.map(a=>a.barrier));
  }

  update(dt:number) {
    let changed=false;
    for(const motion of this.motions) {
      const {key,t,barrier,place}=motion, target=Number(!!this.devices.open[key]);
      if(t===target)continue;
      changed=true;
      const next=t+Math.sign(target-t)*Math.min(Math.abs(target-t),dt/.72);
      const body=this.walker?.body;
      const n=body?Math.max(1,Math.ceil(Math.abs(next-t)*100)):1;
      for(let i=1;i<=n;i++){
        const u=t+(next-t)*i/n;
        place(u*u*(3-2*u));
        if(body && barrier.contact(body,undefined,-.0001)){
          place(t*t*(3-2*t));
          this.devices.open[key]=!target;
          this.devices.blocked[key]=true;
          break;
        }
        if(i===n)motion.t=next;
      }
    }
    if(changed)this.refreshShadows();
    for(const tick of this.effects)tick(dt);
  }
  reset() {
    for(const m of this.motions){m.t=0;m.place(0);}
    this.refreshShadows();
    for(const tick of this.effects)tick(0);
  }

  private fridge(){
    const {milk,slate,steel,coal,gold,green,red,orange,blue}=this.m;
    const key='Kitchen_Fridge', p=this.batch(key), x=-6.56;
    p.box(slate,[x,1.16,-5.425],[.88,2.21,.13],.022);
    p.box(milk,[x,1.38,-5.35],[.79,1.72,.045]);
    for(const s of [-1,1]){
      p.box(slate,[x+.414*s,1.16,-5.05],[.052,2.21,.77],.014);
      p.box(milk,[x+.385*s,1.417,-5.01],[.014,1.59,.64]);
    }
    for(const y of [.093,.636,2.228])p.box(slate,[x,y,-5.04],[.86,.074,.75]);
    const led=this.make(0xe1eeed);
    led.emissive.setHex(0xe2ffff);
    p.box(led,[x,2.182,-4.83],[.64,.014,.08]);
    const light=new PointLight(0xfff9ea,0,1.12);
    light.position.set(x,2.12,-4.83);
    p.group.add(light);
    this.effects.push(()=>{led.emissiveIntensity=this.devices.open[key]?2:0;light.intensity=this.devices.open[key] ? .32 : 0;});
    for(const y of [.69,1.03,1.38,1.73]){
      p.box(milk,[x,y,-5.01],[.767,.021,.621]);
      p.box(steel,[x,y,-4.697],[.766,.026,.012]);
      for(let j=0;j<5;j++){
        const u=x+(j-2)*.14;
        if(y<1.1) {
          for(let k=0;k<3;k++)fruit(p,y<1?green:j<3?orange:red,u,y+.065,-4.8-.138*k,.059);
        } else {
          const h=y>1.6?.29:.172;
          porcelain(p,[milk,blue,green][j%3]!,u,y+.011,-4.91,[[0,0],[.05,0],[.053,.012],[.053,h*.7],[.047,h*.78],[.024,h*.83],[.024,h],[0,h]]);
          p.add(gold,new CylinderGeometry(.027,.027,.033,24).translate(u,y+h+.004,-4.91));
          p.add(milk,new CylinderGeometry(.054,.054,.057,36).translate(u,y+.089,-4.91));
        }
      }
    }
    p.finish();
    const door=this.moving(key,-6.966,-4.625,.83,.661,1.598,-Math.PI*.491);
    door.box(slate,[.406,1.457,0],[.868,1.594,.078],.021);
    door.box(milk,[.406,1.453,-.047],[.754,1.48,.022]);
    for(const y of [.84,1.3,1.76])door.box(steel,[.406,y,-.062],[.74,.032,.019]);
    door.box(coal,[.417,1.632,.041],[.138,.202,.011]);
    for(let i=0;i<3;i++)door.box(i===0?milk:steel,[.417,1.678-i*.048,.048],[.063-i*.012,.006,.003]);
    for(const y of [1,1.62])door.box(steel,[.779,y,.058],[.024,.025,.058]);
    door.box(steel,[.779,1.31,.087],[.024,.648,.023]);
    door.finish();
    const cold=this.moving('ColdDrawer',-6.99,-4.62,.86,.078,.55,0,.45);
    cold.box(slate,[.43,.355,0],[.858,.557,.081],.016);
    cold.box(steel,[.43,.563,.059],[.53,.022,.045]);
    cold.box(milk,[.43,.156,-.298],[.75,.04,.52]);
    for(const u of [.068,.792])cold.box(milk,[u,.33,-.29],[.026,.36,.535]);
    cold.box(milk,[.43,.33,-.56],[.75,.36,.025]);
    for(const u of [.204,.43,.656])cold.box(u===.43?blue:milk,[u,.284,-.273],[.2,.21,.29],.014);
    cold.finish();
  }

  private storage(){
    const {milk,oak,sage,gold,steel,blue,coal}=this.m;
    const p=this.batch('Kitchen_BackCabinets');
    p.box(oak,[-4.28,.106,-5.245],[3.58,.1,.594]);
    p.box(oak,[-4.28,.524,-5.52],[3.58,.75,.04]);
    // The basin rim reaches x=-5.626. Move both the divider and the
    // entire left-hand drawer stack clear, including the moving trays.
    const partition=-5.66;
    for(let i=0;i<=6;i++)if(i!==2)p.box(oak,[i===1?partition:-6.075+.598*i,.524,-5.213],[.018,.742,.583]);
    for(const col of [0,3,4,5]){
      const x=-6.075+.598*col;
      const width=col===0 ? partition-x-.018 : .58;
      for(let j=0;j<3;j++){
        const y=.777-.25*j;
        const a=this.moving('Drawer_'+col+'_'+j,x+.009,-4.895,width,y-.119,.24,0,.417);
        a.box(sage,[width/2,y,0],[width,.239,.03]);
        a.box(gold,[width/2,y+.068,.034],[.224,.015,.044]);
        a.box(oak,[width/2,y-.088,-.278],[width-.04,.023,.505]);
        for(const u of [.027,width-.027])a.box(oak,[u,y,-.274],[.016,.18,.52]);
        a.box(oak,[width/2,y,-.526],[width-.045,.18,.016]);
        if(!j){
          for(let i=0;i<(col===0?4:6);i++){
            const u=.064+i*.084;
            a.box(oak,[u+.038,y-.044,-.257],[.006,.087,.44]);
            for(let t=0;t<3;t++)a.box(i<3?steel:coal,[u+t*.015-.016,y-.065,-.19],[.009,.012,.248]);
          }
        } else for(const u of col===0?[width/2]:[.163,.416])for(let i=0;i<4;i++) {
          porcelain(a,j===1?milk:blue,u,y-.076+i*.023,-.214,[[0,0],[.062,0],[.094,.027],[.108,.048],[.104,.053],[.062,.008],[0,.008]]);
        }
        a.finish();
      }
    }
    const x=partition+.009, span=-4.29-x;
    p.box(sage,[x+span/2,.831,-4.9],[span,.114,.03]);
    // Meet the recessed drain at y=.773 without extending into the basin.
    p.box(steel,[-5.119,.549,-5.196],[.052,.448,.052]);
    p.box(steel,[-5.119,.32,-5.364],[.052,.052,.35]);
    for(const u of [-5.29,-5.4,-4.56,-4.67])porcelain(p,u< -5?blue:milk,u,.158,-5.418,[[0,0],[.045,0],[.044,.167],[.021,.197],[.021,.235],[0,.235]]);
    const a=this.moving('UnderSink',x,-4.89,span,.15,.613,0,.38);
    a.box(sage,[span/2,.46,0],[span,.606,.035]);
    a.box(gold,[span/2,.693,.032],[.38,.018,.05]);
    a.box(oak,[span/2,.183,-.245],[span-.05,.032,.45]);
    for(const u of [.068,.29,.76,.99])a.box(milk,[u+.088,.307,-.18],[.194,.215,.207],.016);
    a.finish();p.finish();
  }

  private prep(){
    const {milk,oak,slate,steel,gold,blue,red,orange,green}=this.m;
    const p=this.batch('Kitchen_Island');
    p.box(oak,[-6.98,.493,-2.52],[.048,.806,1.84]);
    for(const y of [.148,.491])p.box(oak,[-6.69,y,-2.52],[.556,.032,1.84]);
    for(let i=0;i<=4;i++)p.box(oak,[-6.69,.51,-3.44+.46*i],[.556,.76,.016]);
    p.box(milk,[-6.682,.918,-2.52],[.68,.056,1.88]);
    p.box(slate,[-6.72,.1,-2.52],[.564,.089,1.785]);
    for(let j=0;j<4;j++){
      const z=-3.208+j*.46;
      const door=this.moving('PrepDoor_'+j,-6.386,z-.224,.448,.148,.74,1.52,0,-Math.PI/2);
      door.box(oak,[.224,.521,0],[.444,.742,.031]);
      door.box(gold,[.326,.803,-.033],[.147,.016,.042]);
      door.finish();
      for(const y of [.166,.508]){
        const jar=j%2 ? blue : milk;
        porcelain(p,jar,-6.65,y,z,[[0,0],[.137,0],[.14,.015],[.14,.155],[.12,.173],[0,.173]]);
        p.add(steel,new CylinderGeometry(.125,.125,.014,36).translate(-6.65,y+.18,z));
        p.box(gold,[-6.65,y+.201,z],[.069,.03,.023]);
      }
    }
    p.box(oak,[-6.673,.969,-2.59],[.404,.046,.61],.021);
    for(let i=0;i<3;i++)fruit(p,[red,orange,green][i]!,-6.645+.072*(i%2),1.041,-2.76+i*.123,.054);
    for(let i=0;i<4;i++)porcelain(p,milk,-6.66,.947+i*.023,-3.203,[[0,0],[.084,0],[.142,.037],[.139,.042],[.093,.01],[0,.01]]);
    for(const z of [-2.09,-1.864]){
      porcelain(p,blue,-6.738,.948,z,[[0,0],[.076,0],[.079,.011],[.08,.16],[.069,.19],[0,.19]]);
      p.add(oak,new CylinderGeometry(.077,.077,.023,32).translate(-6.738,1.15,z));
    }
    p.finish();
    const upper=this.batch('SideCupboard');
    upper.box(oak,[-6.98,2.104,-2.53],[.051,.92,1.67]);
    for(const y of [1.66,2.088,2.55])upper.box(oak,[-6.819,y,-2.53],[.372,.032,1.67]);
    for(const z of [-3.35,-2.81,-2.25,-1.71])upper.box(oak,[-6.819,2.102,z],[.372,.912,.027]);
    for(const z of [-3.20,-2.96,-2.657,-2.41,-2.10,-1.86])for(const y of [1.677,2.105]){
      porcelain(upper,y>2?blue:milk,-6.79,y,z,[[0,0],[.08,0],[.081,.2],[.07,.21],[0,.21]]);
      upper.add(steel,new CylinderGeometry(.081,.081,.016,32).translate(-6.79,y+.213,z));
    }
    upper.finish();
    for(const [key,z] of [['SideCupboard_R',-3.344],['SideCupboard',-2.794],['SideCupboard_L',-2.244]] as const) {
      const door=this.moving(key,-6.604,z,.528,1.66,.89,1.55,0,-Math.PI/2);
      door.box(milk,[.264,2.104,0],[.528,.89,.04]);
      door.box(gold,[.46,1.828,-.041],[.018,.181,.053]);
      door.finish();
    }
    // Two staggered rows keep the widest parts clear of each other,
    // the sink lip, the hotplate and the rear tiles.
    const jars = new Parts('Core_KitchenJars',this.parent);
    for (const [x,z,r,h,mat] of [[-4.43,-5.34,.082,.23,blue],[-4.19,-5.34,.095,.27,milk],
      [-4.345,-5.123,.067,.151,milk],[-4.14,-5.112,.071,.183,blue]] as const) {
      porcelain(jars,mat,x,.946,z,[[0,0],[.8*r,0],[r,.14*h],[r,.58*h],[.97*r,.69*h],[.6*r,.86*h],[.6*r,.93*h],[0,.93*h]]);
      jars.add(oak,new CylinderGeometry(.63*r,.63*r,.019,36).translate(x,.955+h*.93,z));
    }
    jars.finish();
  }

  private hoodWall(root:Object3D) {
    // Close the gap between the stair enclosure (z=-5.032) and the
    // kitchen lining (z=-5.565). Keep the side wall in plain plaster.
    const stair = root.getObjectByName('Stair_Enclosure_1');
    const wall = stair?.children.find(n=>n instanceof Mesh && n.material.name==='Warm Off White');
    if (!(wall instanceof Mesh)) return;
    const p = new Parts('Core_KitchenReturn',this.parent);
    p.add(wall.material,new BoxGeometry(.098,3.32,.536).translate(-2.351,1.66,-5.298));
    // Continuous finish across the two stair-wall seams above the hob.
    p.add(wall.material,new BoxGeometry(.012,3.32,.698).translate(-2.402,1.66,-5.216));
    // Fill the narrow gap at the end of the worktop and backsplash.
    p.add(wall.material,new BoxGeometry(.059,3.32,.628).translate(-2.4375,1.66,-5.251));
    p.finish();
  }

  private hood(){
    const {steel,coal,slate,gold}=this.m, key='Kitchen_Hood',x=-3.363;
    const p=this.batch(key);
    const led=this.make(0xa9babd), strip=this.make(0xebe4d2);
    led.emissive.setHex(0x7ceee1);strip.emissive.setHex(0xffe6c4);
    p.box(slate,[x,1.921,-5.245],[1.062,.164,.58],.025);
    p.box(steel,[x,1.848,-5.23],[1.083,.034,.622],.014);
    p.box(coal,[x,1.934,-4.941],[1.058,.134,.044],.014);
    p.box(gold,[x,1.878,-4.917],[1.001,.004,.004]);
    p.box(steel,[x,2.008,-5.358],[.546,.022,.325]);
    for(const s of [-1,1]){
      const u=x+s*.246;
      p.box(coal,[u,1.827,-5.284],[.46,.022,.364]);
      for(let i=0;i<18;i++)p.box(steel,[u-.212+i*.025,1.811,-5.286],[.012,.022,.33],.004);
      p.box(slate,[u,1.8,-5.145],[.078,.011,.022]);
    }
    p.box(strip,[x,1.823,-5.011],[.868,.018,.052]);
    for(const offset of [-.134,-.067,0,.067,.134]){
      const u=x+offset;
      if(!offset)p.add(led,new TorusGeometry(.014,.002,6,32).translate(u,1.941,-4.917));
      else for(let i=0;i<(offset>0?3:2);i++)p.box(led,[u+i*.008-.006,1.939,-4.917],[.004,.01+i*.005,.003]);
    }
    const light=new PointLight(0xffeac9,0,1.21);
    light.position.set(x,1.785,-5.011);
    p.group.add(light);
    const rotor=this.batch(key);
    rotor.group.position.set(x+.391,1.941,-4.916);
    for(let i=0;i<4;i++)rotor.add(led,new CylinderGeometry(.007,.004,.014,12).translate(0,.011,0).rotateZ(i*Math.PI/2));
    rotor.finish();p.finish();
    this.effects.push(dt=>{
      const on=!!this.devices.running[key];
      led.emissiveIntensity=on?2:0;strip.emissiveIntensity=on?3:0;light.intensity=on?1.65:0;
      rotor.group.rotation.z=on?rotor.group.rotation.z+dt*3:0;
    });
  }

  private bathrooms(root:Object3D){
    const {milk,slate,steel}=this.m;
    for(const {name,x,y,z,facing:f} of vanityLayout){
      if(!root.getObjectByName('Bath_Vanity_'+name))continue;
      const key='Bath_Mirror_'+name,fan='Fan_'+name;
      const p=this.batch(key),led=this.make(0xe1e1d6);
      led.emissive.setHex(0xffecd2);
      p.box(steel,[x+f*.036,y+.469,z],[.086,.053,.669]);
      p.box(led,[x+f*.068,y+.45,z],[.045,.04,.638]);
      const light=new PointLight(0xffe4c8,0,1.42);
      light.position.set(x+f*.12,y+.414,z);p.group.add(light);p.finish();
      const unit=this.batch(fan);
      unit.group.position.set(x+f*.043,y+.871,z);
      unit.box(milk,[0,0,0],[.088,.447,.447],.029);
      unit.add(slate,new CylinderGeometry(.185,.185,.014,48).rotateZ(Math.PI/2).translate(f*.046,0,0));
      for(let i=-4;i<=4;i++)unit.box(steel,[f*.087,i*.038,0],[.008,.007,2*Math.sqrt(.187**2-(i*.038)**2)]);
      unit.finish();
      const rotor=this.batch(fan);
      rotor.group.position.set(x+f*.111,y+.871,z);
      for(let i=0;i<5;i++)rotor.add(milk,new CylinderGeometry(.038,.012,.127,12).scale(.32,1,1).translate(0,.092,0).rotateX(i*1.257));
      rotor.add(steel,new CylinderGeometry(.031,.031,.03,20).rotateZ(Math.PI/2));
      rotor.finish();
      this.effects.push(dt=>{
        light.intensity=this.devices.running[key] ? .85 : 0;
        led.emissiveIntensity=this.devices.running[key]?2.5:0;
        rotor.group.rotation.x=this.devices.running[fan]?rotor.group.rotation.x+dt*9:0;
      });
    }
  }
}
