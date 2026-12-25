import { Box3, Group, Mesh, Vector3 } from 'three';
import { seniorEntrance, seniorSlide } from './SeniorEntrance';
import { fitHardware } from './DoorHardware';
import { omitParts, Parts } from './InteriorParts';
import type { Object3D, Scene, Ray, MeshStandardMaterial, BufferGeometry } from 'three';
import type { FeatureModule } from '../../types/houseState';
import { DoorBarrier } from '../navigation/DoorBarrier';
import type { WalkController } from '../navigation/WalkController';
import { startsOpen } from '../../modules/interaction/VillaDevices';
import type { VillaDevices } from '../../modules/interaction/VillaDevices';

// The export parks the sliding leaves beside the jambs. Each value is the
// measured translation from the stock (open) position to the closed stop.
const slides: Record<string, number> = {
  Door_Bedroom_1F_Senior: seniorSlide, Door_Bedroom_2F_A: 1.026, Door_Bedroom_2F_B: -1.028,
  Door_Bedroom_2F_C: 1.026, Door_Bedroom_3F_Master: 1.026, Door_Bedroom_3F_Guest: -1.028,
  Door_Bath_East: -.946, Door_Bath_Main: -.946, Door_Bath_Senior: .788,
  Door_Garage_Internal: 1.035, Door_Roof: 1.18,
  Door_Balcony_FamilyRoom: -1.294, Door_Balcony_Bedroom_2F_West: 1.037,
  Door_Balcony_MasterSuite: 1.294, Door_SkyLounge: -1.214, Door_GardenRoom: -.98,
};
const hinge = 'Entry_Door', shutter = 'Garage_Door_Main';

// Imported balcony tracks, wooden steps and jambs must stay fixed when
// the pane slides. The loggia was exported with only the fixed glazing.
function glazedPanel(root:Object3D, frame:Object3D, undo:(()=>void)[]) {
  const key=frame.name;
  const mesh=(name:string)=>frame.children.find(o=>o instanceof Mesh && o.material.name===name) as Mesh<BufferGeometry,MeshStandardMaterial>|undefined;
  const glass=mesh('Smoked Blue Glass'), metal=mesh('Black Aluminum Frames');
  if(!glass || !metal)return;
  const panel=new Group();
  root.add(panel);
  undo.push(()=>panel.removeFromParent());
  if(key==='Door_SkyLounge'){
    const p=new Parts('LoggiaPanel',panel);
    const x=3.256,y=8.185,z=3.422;
    p.box(glass.material,[x,y,z],[.018,2.324,1.117]);
    for(const s of [-1,1]){
      p.box(metal.material,[x,y,z+s*.58],[.059,2.43,.052]);
      p.box(metal.material,[x,y+s*1.19,z],[.059,.05,1.147]);
    }
    // Seat the two pull feet on the 52 mm stile, clear of the glass.
    for(const y of [7.924,8.164])p.box(metal.material,[x-.052,y,z+.58],[.049,.026,.027]);
    p.box(metal.material,[x-.078,8.044,z+.58],[.024,.328,.026]);
    p.finish();
    undo.push(()=>p.group.traverse(o=>{if(o instanceof Mesh)o.geometry.dispose();}));
  }else{
    const moving=metal.clone();
    moving.name='';
    metal.parent!.add(moving);
    moving.updateWorldMatrix(true,false);
    undo.push(()=>moving.removeFromParent());
    const isLeaf=(b:Box3)=>b.max.z<5.758;
    omitParts(moving,undo,b=>!isLeaf(b));
    omitParts(metal,undo,isLeaf);
    // Discard unused vertex bounds in the extracted indexed submesh.
    moving.geometry.boundingBox=new Box3().setFromObject(glass).expandByScalar(.049)
      .applyMatrix4(moving.matrixWorld.clone().invert());
    for(const part of [moving,glass,mesh('Champagne trim')]){
      if(!part)continue;
      panel.attach(part);
      undo.push(()=>frame.attach(part));
    }
  }
  panel.updateWorldMatrix(true,true);
  return panel;
}

class Leaf {
  readonly group = new Group();
  readonly barrier = new DoorBarrier();
  readonly portal = new Box3();
  readonly original = new Box3();
  readonly centre = new Vector3();
  readonly size = new Vector3();
  private readonly alongZ: boolean;
  private readonly split = new Group();
  private readonly localX = new Vector3();
  progress: number;

  constructor(readonly key: string, root: Object3D, panel: Object3D, undo: (()=>void)[]) {
    const extra = key === hinge ? ['Entry_Door_Glass','Entry_Detail'] : key === shutter ? ['Garage_Door_Slats'] : [];
    const bounds = new Box3().setFromObject(panel);
    bounds.getCenter(this.centre);
    bounds.getSize(this.size);
    this.alongZ = this.size.z > this.size.x;
    if (key === hinge) this.centre.set(-.786,this.centre.y,bounds.max.z);
    if (key === shutter) this.centre.y = bounds.max.y;
    this.group.name = 'Moving_' + key;
    this.group.position.copy(this.centre);
    root.add(this.group);
    for (const name of [key,...extra]) {
      const node = name===key ? panel : root.getObjectByName(name);
      if (!node?.parent) continue;
      const parent = node.parent;
      this.original.expandByObject(node);
      this.group.attach(node);
      undo.push(() => parent.attach(node));
    }
    this.original.expandByScalar(.004);
    if (key === 'Door_Bath_Senior') {
      // Separate the two overlapping, rigid wood panels at their track
      // depth. Keep the handle attached to the leading panel.
      const wood = panel.children.find(child => child instanceof Mesh && child.material.name === 'Natural Oak');
      if (wood instanceof Mesh) {
        const back = wood.clone();
        back.name = '';
        wood.parent!.add(back);
        back.updateWorldMatrix(true,false);
        omitParts(back,undo,box=>box.min.z> -2.49);
        omitParts(wood,undo,box=>box.min.z< -2.49);
        panel.add(this.split);
        this.split.attach(back);
        panel.getWorldPosition(this.localX);
        this.localX.x += 1;
        panel.worldToLocal(this.localX);
        undo.push(()=>{ this.split.removeFromParent(); this.split.clear(); });
      }
    }
    if(fitHardware(root,this.group,key,panel,slides[key]??0,undo))this.size.x+=.106;
    this.group.userData.deviceKey = key;
    this.place(0);
    this.portal.min.set(Math.min(this.barrier.ax,this.barrier.bx), this.barrier.bottom, Math.min(this.barrier.az,this.barrier.bz));
    this.portal.max.set(Math.max(this.barrier.ax,this.barrier.bx), this.barrier.top, Math.max(this.barrier.az,this.barrier.bz));
    this.portal.expandByScalar(.025);
    this.progress = Number(startsOpen(key));
    this.place(this.progress);
  }

  place(progress: number): void {
    const t = progress*progress*(3-2*progress);
    const { group, centre, size, barrier: b, key } = this;
    group.position.copy(centre);
    b.top = centre.y + size.y/2;
    b.bottom = b.top - size.y;
    if (key === hinge) {
      const angle = -(1-t)*Math.PI/2;
      group.rotation.y = angle;
      // The pivot sits in the left reveal, offset from the panel centreline.
      b.ax = centre.x + .112*Math.cos(angle); b.az = centre.z - .112*Math.sin(angle);
      b.bx = b.ax - size.z*Math.sin(angle);
      b.bz = b.az - size.z*Math.cos(angle);
      b.half = .073;
    } else if (key === shutter) {
      group.scale.y = 1 - .93*t;
      b.top = centre.y;
      b.bottom = centre.y - size.y*group.scale.y;
      b.ax = centre.x-size.x/2; b.bx = centre.x+size.x/2;
      b.az = b.bz = centre.z; b.half = .079;
    } else {
      const shift = (1-t)*slides[key]!;
      if (this.alongZ) group.position.z += shift;
      else group.position.x += shift;
      const extension = key === 'Door_Bath_Senior' ? .226*(1-t) : 0;
      if (key === 'Door_Bath_Senior') {
        group.position.x += extension;
        // Door parents can carry the exporter's coordinate conversion.
        this.split.position.copy(this.localX).multiplyScalar(-2*extension);
      }
      const x = this.alongZ ? 0 : size.x/2+extension;
      const z = this.alongZ ? size.z/2 : 0;
      b.ax = group.position.x-extension-x; b.bx = group.position.x-extension+x;
      b.az = group.position.z-z; b.bz = group.position.z+z;
      b.half = Math.min(size.x,size.z)/2;
    }
  }

}

export class VillaDoors implements FeatureModule {
  readonly id = 'villa-doors';
  readonly leaves: Leaf[] = [];
  private readonly undo: (()=>void)[] = [];
  private readonly point = new Vector3();
  private readonly gardenOpening = new Box3();

  constructor(private readonly devices: VillaDevices, private readonly walker: WalkController) {}

  init(_scene: Scene, root: Object3D) {
    root.updateWorldMatrix(true,true);
    seniorEntrance(root,this.walker,this.undo);
    const glazing=root.getObjectByName('Window_LivingRoom_Glass');
    if(glazing){
      // Keep the E action available across the empty centre after sliding.
      this.gardenOpening.setFromObject(glazing,true);
      const inset=(this.gardenOpening.max.x-this.gardenOpening.min.x)*.28;
      this.gardenOpening.min.x+=inset;
      this.gardenOpening.max.x-=inset;
    }
    for (const key of [hinge,shutter,...Object.keys(slides)]) {
      const frame = root.getObjectByName(key);
      if(!frame) continue;
      const panel = key.startsWith('Door_Balcony_') || key==='Door_SkyLounge'
        ? glazedPanel(root,frame,this.undo) : frame;
      if (panel) this.leaves.push(new Leaf(key, root, panel, this.undo));
    }
    const originals=this.leaves.filter(d=>d.key!=='Door_Roof').map(d=>d.original);
    if(root.getObjectByName('Door_Roof')) {
      // The new parked panel sits in front of an existing solid wall.
      // Retain that wall, remove only the three obsolete inner rail proxies.
      for(const x of [-2.307,-1.197,-.093])
        originals.push(new Box3(new Vector3(x-.045,10.195,-4.925),new Vector3(x+.045,11.26,-1.074)));
    }
    this.walker.installDoors(originals,this.leaves.map(d=>d.barrier));
  }

  // Empty doorways remain usable in first person. Never look through a
  // nearer solid mesh to reach them.
  opening(ray: Ray, limit: number, eye?: Vector3): string | undefined {
    let result: string | undefined;
    for (const leaf of this.leaves) {
      if (!leaf.progress || !ray.intersectBox(leaf.portal,this.point)) continue;
      const distance = ray.origin.distanceTo(this.point);
      if (distance < limit && (!eye || eye.distanceTo(this.point) <= 2.3)) { result = leaf.key; limit = distance; }
    }
    if(!this.gardenOpening.isEmpty() && ray.intersectBox(this.gardenOpening,this.point)
      && ray.origin.distanceTo(this.point)<limit && (!eye || eye.distanceTo(this.point)<=2.3)){
      return 'Window_LivingRoom_Frame';
    }
    return result;
  }

  update(delta: number) {
    const body = this.walker.body;
    for (const leaf of this.leaves) {
      const key = leaf.key;
      const target = Number(this.devices.open[key] ?? startsOpen(key));
      if (target === leaf.progress) continue;
      const step = Math.min(.1,delta)/(key===shutter ? 1.65 : .78);
      const next = target ? Math.min(1,leaf.progress+step) : Math.max(0,leaf.progress-step);
      // Sample the swept path in small increments even on a slow frame.
      const count = body ? Math.max(1,Math.ceil(Math.abs(next-leaf.progress)*120)) : 1;
      let blocked = false;
      for (let i=1; i<=count; i++) {
        leaf.place(leaf.progress+(next-leaf.progress)*i/count);
        if (body && leaf.barrier.contact(body,undefined,-.0001)) { blocked = true; break; }
      }
      if (blocked) {
        leaf.place(leaf.progress);
        this.devices.open[key] = !target;
        this.devices.blocked[key] = true;
      } else {
        leaf.progress = next;
      }
    }
  }

  reset() {
    for (const leaf of this.leaves) {
      leaf.progress = Number(startsOpen(leaf.key));
      leaf.place(leaf.progress);
    }
  }

  dispose() {
    for (const leaf of this.leaves) leaf.place(leaf.key===shutter ? 0 : 1);
    for (const restore of this.undo.reverse()) restore();
    for (const leaf of this.leaves) leaf.group.removeFromParent();
    this.gardenOpening.makeEmpty();
    this.undo.length = this.leaves.length = 0;
  }
}
