import { Group, Mesh } from 'three';
import type { Object3D, Scene } from 'three';
import type { FeatureModule, HouseState } from '../../types/houseState';
import { roofPavilion } from './RoofPavilion';
import { LivingCurtains, roomDrapes } from './LivingCurtains';
import type { VillaDevices } from '../../modules/interaction/VillaDevices';
import { softFurnishings } from './SoftFurnishings';
import { kitchenDetail } from './KitchenDetail';
import { KitchenFitout } from './KitchenFitout';
import { installFixtures } from './FixtureMounts';
import { familyLiving } from './FamilyLiving';
import { familyBath } from './FamilyBath';
import { lightLevel } from '../../store/lightingPolicy';
import { studyStation } from './StudyStation';
import { readingEntrance } from './ReadingEntrance';
import { bindings } from './Books';
import { library } from './Library';
import { roomFinishes } from './RoomFinishes';
import { accents } from './RoomAccents';

export class InteriorDetail implements FeatureModule {
  readonly id='interior-detail';
  private readonly group=new Group();
  private readonly undo:(()=>void)[]=[];
  family?: ReturnType<typeof familyLiving>;
  fitout?: KitchenFitout;
  connectBalcony?: ReturnType<typeof roomFinishes>;
  connectReading?: ReturnType<typeof readingEntrance>;
  connectTV?: ReturnType<typeof accents>;
  sharedBath?: ReturnType<typeof familyBath>;
  openness(key:string) {
    return (key==='living' ? this.curtains : this.drapes?.get(key))?.openness;
  }

  private deskLamp?:ReturnType<typeof studyStation>;
  private curtains?: LivingCurtains;
  private drapes?: Map<string,LivingCurtains>;
  constructor(private readonly devices?: VillaDevices) {}

  init(_scene:Scene,root:Object3D) {
    this.group.name='Core_InteriorDetail';
    root.updateWorldMatrix(true,true);
    root.add(this.group);
    this.sharedBath=familyBath(root,this.group,this.undo);
    roofPavilion(root,this.group,this.undo);
    softFurnishings(root,this.group,this.undo);
    kitchenDetail(root,this.group,this.undo);
    if(this.devices && root.getObjectByName('Kitchen_Millwork')) {
      this.fitout=new KitchenFitout(this.group,this.devices,root,this.undo);
    }
    this.connectBalcony=roomFinishes(root,this.group,this.undo);
    this.connectTV=accents(root,this.group,this.undo);
    this.connectReading=readingEntrance(root,this.group,this.undo);
    const books=typeof document==='undefined'?undefined:bindings(this.undo);
    this.family=familyLiving(root,this.group,this.undo,this.devices,books);
    const reading=new Group();
    this.group.add(reading);
    library(root,reading,this.undo,books);
    this.deskLamp=studyStation(root,reading,this.undo);
    // Furniture added after InteriorShading needs the same room light
    // uniforms as the desk. No extra point light or shadow pass.
    const desk=root.getObjectByName('Study_Desk_2F');
    if(desk instanceof Mesh)reading.traverse(o=>{
      if(o instanceof Mesh)o.material.onBeforeCompile=desk.material.onBeforeCompile;
    });
    if (root.getObjectByName('Light_Kitchen')) installFixtures(root,this.group,this.undo);
    this.curtains = new LivingCurtains(root, this.group, this.undo);
    if (this.devices) this.drapes = roomDrapes(root,this.group,this.undo);
  }

  update(delta: number, state: HouseState) {
    this.family?.update(delta,state);
    if(this.deskLamp && this.devices)
      this.deskLamp.emissiveIntensity=3*lightLevel('Light_StudyDesk',this.devices,state);
    this.fitout?.update(delta);
    this.sharedBath?.update(delta);
    this.curtains?.update(delta, state.smart.curtainOpenRatio);
    if (this.drapes && this.devices) {
      for (const [key,drape] of this.drapes) drape.update(delta,this.devices.curtains[key] ?? .8);
    }
  }
  reset() { this.fitout?.reset(); }
  dispose() {
    this.deskLamp=undefined;
    this.family=undefined;
    this.fitout=undefined;
    this.sharedBath=undefined;
    this.connectBalcony=undefined;
    this.connectTV=undefined;
    this.connectReading=undefined;
    this.curtains = undefined;
    this.drapes = undefined;
    this.group.removeFromParent();
    this.group.traverse(node=>{if(node instanceof Mesh) node.geometry.dispose();});
    this.group.clear();
    for(const f of this.undo.reverse()) f();
    this.undo.length=0;
  }
}
