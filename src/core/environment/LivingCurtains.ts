import { Box3, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three';
import type { Object3D } from 'three';
import { DEFAULT_CURTAIN_OPEN_RATIO } from '../../store/simulationEngine';

const columns = 112;
const rows = 10;

// The GLB batches both stacks into one static mesh. Keep its track and
// textile material, replacing just the cloth with two gathered panels.
export class LivingCurtains {
  get openness() { return this.ratio; }
  private ratio = DEFAULT_CURTAIN_OPEN_RATIO;
  private readonly sheets: Mesh<PlaneGeometry, MeshStandardMaterial>[] = [];

  constructor(root: Object3D, parent: Object3D, undo: (() => void)[], source?: Mesh) {
    const cloth = source ?? root.getObjectByName('Curtain_LivingRoom')?.children.find(
      node => node instanceof Mesh && node.material instanceof MeshStandardMaterial && /linen/i.test(node.material.name)
    );
    if (!(cloth instanceof Mesh) || (!source && !cloth.visible)) return;
    const fabric = (cloth.material as MeshStandardMaterial).clone();
    const tints:Record<string,number>={ '3F_Master':0x819abd,'3F_Guest':0xffbdb1,
      '2F_A':0xbac4ab,'2F_B':0xb8a58e,'2F_C':0xf7d28c,'1F_Senior':0xb3c8ae };
    const hue=source&&tints[source.name.replace('Curtain_Bedroom_','')];
    if(hue)fabric.color.setHex(hue);
    fabric.side = fabric.shadowSide = DoubleSide;
    fabric.userData.blackout = true;
    if (!source) cloth.visible = false;
    for (let i = 0; i < 2; i++) {
      const sheet = new Mesh(new PlaneGeometry(1, 1, columns, rows), fabric);
      sheet.castShadow=sheet.receiveShadow=true;
      sheet.name = source ? '' : 'Core_LivingCurtain';
      this.sheets.push(sheet);
      parent.add(sheet);
    }
    this.reshape();
    undo.push(() => {
      if (!source) cloth.visible = true;
      fabric.dispose();
    });
  }

  update(delta: number, target: number): void {
    if (!this.sheets.length || this.ratio === target) return;
    const step = delta * 1.2;
    this.ratio = Math.abs(target - this.ratio) <= step ? target : this.ratio + Math.sign(target - this.ratio) * step;
    this.reshape();
  }

  private reshape(): void {
    const width = .31 + 2.28 * Math.pow(1 - this.ratio, 1.22);
    for (const [index, sheet] of this.sheets.entries()) {
      const geo = sheet.geometry;
      const pos = geo.getAttribute('position');
      for (let row = 0; row <= rows; row++) {
        const v = row / rows;
        for (let column = 0; column <= columns; column++) {
          const u = column / columns;
          const t = index ? 1 - u : u;
          const wave = 28 * Math.PI * t + .36 * Math.sin(17 * t + v * 2) + index;
          const fold = Math.sin(wave);
          const flare = v * v * .027 * Math.sin(6 * t + index) * Math.sin(Math.PI * t);
          const x = 4.65 + (index ? 1 : -1) * (2.57 - width * t + flare);
          const y = 3.035 - v * (2.95 + .012 * fold * v);
          // Pull clear of the sill below the track.
          const z = 5.566 - .09 * Math.min(1, v * 4) + (.054 - .033 * this.ratio) * fold
            + .012 * v * Math.cos(10 * t) + index * .006;
          pos.setXYZ(row * (columns + 1) + column, x, y, z);
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
    }
  }
}

// Fit the same gathered surface to the existing rails. A single exported
// linen batch spans both second-floor rooms, so split it at the partition.
export function roomDrapes(root: Object3D, parent: Group, undo: (()=>void)[]) {
  const drapes = new Map<string,LivingCurtains>();
  root.traverse(node => {
    if (!(node instanceof Mesh) || !node.visible || !/^Curtain_(Bedroom_|Floor_0)/.test(node.name)) return;
    const bounds = new Box3().setFromObject(node);
    const size = bounds.getSize(new Vector3());
    const centre = bounds.getCenter(new Vector3());
    const side = size.z > size.x;
    const fit = (key: string, x: number, span: number) => {
      const track = new Group();
      track.name = 'Track_' + key;
      track.userData.drape = key;
      const balcony = node.name.startsWith('Curtain_Floor_');
      // The sloped sill starts at z=4.803, well before the metal track.
      // Size the cloth to clear its highest point even at the lowest fold.
      const sill = key==='Study_Drape' ? 'Bedroom_2F_West' : key==='Curtain_Floor_02' ? 'FamilyRoom' : 'MasterSuite';
      const ramp = balcony && root.getObjectByName('Sill_Window_'+sill);
      const hem = ramp ? new Box3().setFromObject(ramp).max.y+.026 : bounds.min.y;
      const height = balcony ? bounds.max.y-hem : size.y;
      track.position.set(x,bounds.max.y-height/2,centre.z);
      if (side) track.rotation.y = x > 0 ? Math.PI/2 : -Math.PI/2;
      else if (centre.z < 0) track.rotation.y = Math.PI;
      const group = new Group();
      group.scale.set(span / 5.14, height / 2.95, .66);
      group.position.set(-4.65*group.scale.x,-1.56*group.scale.y,-5.52*group.scale.z);
      parent.add(track);
      track.add(group);
      const cloth = new LivingCurtains(root, group, undo, node);
      cloth.update(1,.8);
      drapes.set(key,cloth);
    };
    if (node.name === 'Curtain_Floor_02') {
      fit('Study_Drape',-3.76,5.92);
      fit(node.name,3.73,6.46);
    } else fit(node.name,centre.x,Math.max(size.x,size.z));
    node.visible = false;
    undo.push(()=>{node.visible=true;});
  });
  return drapes;
}
