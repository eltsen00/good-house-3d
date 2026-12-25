import type { WalkController } from '../../core/navigation/WalkController';
import { DoorBarrier } from '../../core/navigation/DoorBarrier';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D } from 'three';

// The villa has a single glazed mesh behind four equally spaced frame bays.
// Preserve the asset and the frame; only the two inner leaves slide, on a
// separate track. All geometry stays in the pane's own coordinate system.
export class SlidingWindow {
  private readonly assembly = new Group();
  private readonly moving: Group[] = [];
  private readonly inner: Mesh[] = [];
  private readonly rail = new BoxGeometry(1,1,1);
  private readonly metal = new MeshStandardMaterial({ color: 0x253138, metalness: .58, roughness: .32 });
  private readonly glass: MeshStandardMaterial;
  private readonly previousVisibility: boolean;
  private readonly width: number;
  private elapsed = 0;
  private eco = false;

  private readonly barriers=[new DoorBarrier(),new DoorBarrier()];
  private link?: ReturnType<WalkController['connectGlazing']>;
  private readonly bounds=new Box3();

  static mount(root: Object3D,connect?:WalkController['connectGlazing']): SlidingWindow | undefined {
    const pane = root.getObjectByName('Window_LivingRoom_Glass');
    if (!(pane instanceof Mesh) || !(pane.material instanceof MeshStandardMaterial)
      || !pane.parent || !root.getObjectByName('Window_LivingRoom_Frame')) return;
    pane.geometry.computeBoundingBox();
    const box = pane.geometry.boundingBox;
    if (!box || box.isEmpty() || box.max.x-box.min.x < 2) return;
    const rig=new SlidingWindow(pane, pane.material, box.max.x-box.min.x, box.max.y-box.min.y);
    if(connect){
      pane.updateWorldMatrix(true,false);
      rig.bounds.setFromObject(pane,true);
      rig.placeBarriers(0);
      rig.link=connect(rig.bounds.clone().expandByScalar(.003),rig.barriers);
    }
    return rig;
  }

  private constructor(private readonly pane: Mesh, source: MeshStandardMaterial, span: number, height: number) {
    this.width = span/4;
    this.previousVisibility = pane.visible;
    this.glass = source.clone();
    this.glass.depthWrite = false;
    this.glass.opacity = .23;
    this.assembly.name = 'Window_LivingRoom_Sliding';
    this.assembly.position.copy(pane.position);
    this.assembly.quaternion.copy(pane.quaternion);
    this.assembly.scale.copy(pane.scale);
    for (const sign of [-1,1]) {
      for (const sliding of [true,false]) {
        const leaf = new Group();
        leaf.position.set(sign*this.width*(sliding ? .5 : 1.5), 0, sliding ? -.074 : .022);
        const glass = new Mesh(pane.geometry,this.glass);
        glass.scale.set(.246,.986,.14);
        const second = glass.clone();
        second.position.z = .022;
        second.visible = false;
        this.inner.push(second);
        leaf.add(glass,second);
        if (sliding) {
          this.moving.push(leaf);
          for (const edge of [-1,1]) {
            const bar = new Mesh(this.rail,this.metal);
            bar.position.x = edge*(this.width-.039)/2;
            bar.scale.set(.039,height-.018,.061);
            const sill = new Mesh(this.rail,this.metal);
            sill.position.y = edge*(height/2-.033);
            sill.scale.set(this.width-.065,.047,.061);
            leaf.add(bar,sill);
          }
          const handle = new Mesh(this.rail,this.metal);
          handle.scale.set(.027,.28,.055);
          handle.position.set(-sign*(this.width/2-.052),-.31,-.046);
          leaf.add(handle);
        }
        this.assembly.add(leaf);
      }
    }
    pane.parent!.add(this.assembly);
    pane.visible = false;
    this.reset();
  }

  // Each closed interval covers a fixed bay and the adjacent moving sash.
  // Keep the centre gap exactly in sync with the eased visual travel.
  private placeBarriers(shift:number){
    const {min,max}=this.bounds,center=(min.x+max.x)/2;
    for(const [i,b] of this.barriers.entries()){
      b.ax=i?max.x:min.x;
      b.bx=center+(i?1:-1)*(max.x-min.x)*.89*shift/4;
      b.az=b.bz=(min.z+max.z)/2-.026;
      b.bottom=min.y;b.top=max.y;b.half=.088;
    }
  }

  update(delta: number, open: boolean, eco: boolean): number {
    const next = Math.min(1,Math.max(0,this.elapsed + (open ? 1 : -1)*delta/.8));
    if (next !== this.elapsed) {
      const shift = next*next*(3-2*next);
      const body=this.link?.body();
      if(this.link)this.placeBarriers(shift);
      if(!open&&body&&this.barriers.some(b=>b.contact(body))){
        // Pause closing while occupied, including a close from the HUD.
        this.placeBarriers(this.elapsed*this.elapsed*(3-2*this.elapsed));
      }else{
        this.elapsed=next;
        for (const leaf of this.moving) leaf.position.x = Math.sign(leaf.position.x)*this.width*(.5+.89*shift);
      }
    }
    if (this.eco !== eco) {
      this.eco = eco;
      for (const glass of this.inner) glass.visible = eco;
      this.glass.color.set(eco ? 0x74b6c2 : 0xa1b3be);
      this.glass.opacity = eco ? .235 : .20;
      this.glass.roughness = eco ? .055 : .14;
    }
    return this.elapsed*this.elapsed*(3-2*this.elapsed);
  }

  reset(): void {
    this.eco = true;
    this.update(1,false,false);
  }

  dispose(): void {
    this.link?.dispose();
    this.link=undefined;
    this.assembly.removeFromParent();
    this.pane.visible = this.previousVisibility;
    this.rail.dispose();
    this.metal.dispose();
    this.glass.dispose();
  }
}
