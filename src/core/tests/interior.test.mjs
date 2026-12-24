import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { BoxGeometry, Group, Mesh, Raycaster, Scene, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { stairAt,treadProgress }=await server.ssrLoadModule('/src/core/navigation/VillaStairs.ts');
const { treadTarget }=await server.ssrLoadModule('/src/modules/character/StairPose.ts');
const { omitParts } = await server.ssrLoadModule('/src/core/environment/InteriorParts.ts');
const { recess } = await server.ssrLoadModule('/src/core/environment/KitchenDetail.ts');
const { LightingTime } = await server.ssrLoadModule('/src/core/environment/LightingTime.ts');
const { InteriorDetail } = await server.ssrLoadModule('/src/core/environment/InteriorDetail.ts');

test('raised seats expose recessed water on all three floors', async()=>{
  const {toilets}=await server.ssrLoadModule('/src/core/environment/Toilets.ts');
  const {palette}=await server.ssrLoadModule('/src/core/environment/Trim.ts');
  const root=new Group(),undo=[];
  const sites=[['Senior',.724,.085,-3.975],['East',-2.899,3.684,2.206],['Main',-4.751,6.984,2.727]];
  for(const [name] of sites){
    const bath=new Group();bath.name='Bath_Vanity_'+name;root.add(bath);
  }
  toilets(root,root,palette(undo),undo);
  root.updateMatrixWorld(true);
  for(const [name,x,y,z] of sites){
    const bowl=root.getObjectByName('Toilet_'+name);
    const ray=new Raycaster(new Vector3(x,y+1,z),new Vector3(0,-1,0));
    const [surface]=ray.intersectObject(bowl);
    assert.ok(surface.object.material.transparent);
    assert.ok(Math.abs(surface.point.y-y-.283)<.002);
    ray.ray.origin.z+=.16;
    const [seat]=ray.intersectObject(bowl);
    assert.ok(seat.point.y>y+.46 && seat.point.y<y+.49);
  }
  root.traverse(o=>o.geometry?.dispose());undo.reverse().forEach(fn=>fn());
});

test('Removing one object in a shared GLB mesh preserves adjacent objects across UV seams', () => {
  const original = mergeGeometries([new BoxGeometry(), new BoxGeometry().translate(2,0,0)]);
  const mesh = new Mesh(original);
  mesh.position.x = 4;
  mesh.updateMatrixWorld();
  const undo = [];
  assert.equal(omitParts(mesh, undo, box => box.min.x > 5), 1);
  assert.equal(mesh.geometry.index.count, 36);
  assert.equal(original.index.count, 72);
  undo.pop()();
  assert.equal(mesh.geometry, original);
});

test('Removing baked cushions does not resurrect a previously hidden coffee table', () => {
  const original=mergeGeometries([0,2,4,6].map(x=>new BoxGeometry().translate(x,0,0)));
  original.setDrawRange(36,72);
  const mesh=new Mesh(original), undo=[];
  assert.equal(omitParts(mesh,undo,b=>b.min.x>3 && b.max.x<5),1);
  assert.equal(mesh.geometry.index.count,36);
  assert.equal(mesh.geometry.drawRange.start,0);
  const ids=mesh.geometry.index.array;
  assert.ok(ids.every(i=>mesh.geometry.attributes.position.getX(i)<3 && mesh.geometry.attributes.position.getX(i)>1));
  undo.pop()();
  assert.deepEqual(mesh.geometry.drawRange,{start:36,count:72});
});

test('All six villa flights plant alternating feet at the measured tread heights',()=>{
  const pos=new Vector3();
  for(const [floor,landing,top,n] of [[.054,1.854,3.654,10],[3.654,5.304,6.954,9],[6.954,8.577,10.2,9]]){
    for(const [x,z,dir,base,end] of [[-1.764,-1.1,-1,floor,landing],[-.636,-3.773,1,landing,top]]){
      const f=stairAt(pos.set(x,base+.25,z),.25);
      assert.equal(f.count,n);
      for(let i=0;i<n;i++){
        const centre=z+dir*(i+.5)*2.673/n;
        const t=treadProgress(f,centre)-.5;
        for(const facing of [-1,1])for(const delta of [-.48,0,.48]){
          treadTarget(f,t+delta,i%2,facing,pos);
          assert.ok(Math.abs(pos.z+facing*.066-centre)<1e-6);
          assert.ok(Math.abs(pos.y-.116-base-(i+1)*(end-base)/n)<1e-6);
        }
        treadTarget(f,t,1-i%2,dir,pos);
        assert.ok(pos.y-.116>base+(i+1)*(end-base)/n);
      }
    }
  }
  assert.equal(stairAt(pos.set(0,.304,-1.1),.25),undefined);
  assert.equal(stairAt(pos.set(-1.764,.304,-3.773),.25),undefined);
});

test('Counter cutout lets rays through the sink while preserving the worktop', () => {
  const original = new BoxGeometry(3.6,.058,.69);
  const mesh = new Mesh(original);
  mesh.position.set(-4.285,.917,-5.213);
  mesh.updateMatrixWorld();
  const undo = [];
  const hits = x => new Raycaster(new Vector3(x,2,-5.196), new Vector3(0,-1,0)).intersectObject(mesh);
  assert.ok(recess(mesh, undo));
  assert.equal(hits(-5.119).length, 0);
  assert.ok(hits(-4.119).length);
  undo.pop()();
  assert.equal(mesh.geometry, original);
  assert.ok(hits(-5.119).length);
});

test('Lounge seats use finite geometry and restore the original model on disposal', () => {
  const root = new Group(), sofa = new Group();
  sofa.name = 'Family_Lounge_Sofa';
  root.add(sofa);
  const detail = new InteriorDetail();
  detail.init(new Scene(), root);
  assert.equal(sofa.visible, false);
  const seats = root.getObjectByName('Core_Family_Seating');
  assert.ok(seats.children.length > 1);
  for (const mesh of seats.children) {
    for (const attr of Object.values(mesh.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
    mesh.geometry.computeBoundingSphere();
    assert.ok(mesh.geometry.boundingSphere.radius > 0);
  }
  detail.dispose();
  assert.equal(root.children.length, 1);
  assert.equal(sofa.visible, true);
});

test('smooth clock coalesces sun and shadow updates without delaying the final time', () => {
  const clock = new LightingTime();
  const state = hour => ({ smart: {sceneMode:'home'}, comfort: {sunHour:hour} });
  clock.sample(state(10),0,false,true);
  const hours = new Set();
  for (let i=0;i<120;i++) hours.add(clock.sample(state(11+i/30),1/120,false,true).comfort.sunHour);
  assert.ok(hours.size <= 26 && hours.size >= 18);
  const target = state(15);
  assert.equal(clock.sample(target,1,false,true),target);
  const night = state(2);
  assert.equal(clock.sample(night,.001,true,true),night);
});

test('Presentation time eases without changing simulation time and crosses midnight by the short path', () => {
  const clock = new LightingTime();
  const state = (sunHour, sceneMode = 'home') => ({ smart: {sceneMode}, comfort: {sunHour} });
  clock.sample(state(10), 0, false);
  const night = state(21);
  assert.equal(clock.sample(night, .31, false).comfort.sunHour, 15.5);
  assert.equal(night.comfort.sunHour, 21);
  assert.equal(clock.sample(night, .31, false), night);
  clock.reset();
  clock.sample(state(23), 0, false);
  assert.equal(clock.sample(state(1), .085, false).comfort.sunHour, 0);
  const away = state(11, 'away');
  assert.equal(clock.sample(away, 0, false), away);
  assert.equal(clock.sample(night, 0, true), night);
});

test('TV and cabinet clear both bedroom doors after removing the divider and restore together',async()=>{
  const { mountTV, screenFront }=await server.ssrLoadModule('/src/core/environment/MediaWall.ts');
  const root=new Group(),study=new Group(),undo=[];
  study.name='Family_Study';root.add(study);
  function part(parent,name,dimensions,position){
    const o=new Mesh(new BoxGeometry(...dimensions));
    o.name=name;o.position.set(...position);parent.add(o);
    return o;
  }
  const cabinet=part(root,'Family_Lounge_Console',[2.35,.62,.44],[3.85,3.964,.176]);
  const tv=part(root,'Family_Lounge_TV',[1.55,.88,.1],[3.85,4.81,.436]);
  const wall=part(study,'divider',[2.514,2.92,.1289],[3.846,5.114,.00795]);
  wall.material.name='Smoked Oak';
  wall.geometry.clearGroups(); // The GLB packs the panel as a single material.
  const original=wall.geometry;
  root.updateMatrixWorld();
  const sync=mountTV(root,{box(){}},wall.material,undo);
  let fresh;
  sync({replaceRoom(_,boxes){fresh=boxes;}});
  assert.equal(fresh.length,2);
  assert.equal(wall.visible,false);
  assert.ok(fresh.every(b=>b.min.x>2.371 && b.max.x<4.561));
  assert.ok(Math.abs(fresh[0].min.z+.69)<1e-5);
  assert.ok(Math.abs(fresh[1].min.z+.663)<1e-5);
  assert.ok(Math.abs(fresh[1].max.z-screenFront)<1e-5);
  assert.ok(fresh.every(b=>b.max.z<=0));
  for(const f of undo.reverse())f();
  assert.equal(wall.visible,true);
  assert.equal(wall.geometry,original);
  assert.equal(tv.position.z,.436);assert.equal(cabinet.position.z,.176);
  for(const o of [tv,cabinet,wall]){o.geometry.dispose();o.material.dispose();}
});

test('bathroom pull feet reach the leaf, travel with it and restore the GLB trim',async()=>{
  const { fitHardware }=await server.ssrLoadModule('/src/core/environment/DoorHardware.ts');
  const root=new Group(),group=new Group(),panel=new Group(),undo=[];
  root.add(group);group.add(panel);
  const slab=new Mesh(new BoxGeometry(.978,2.254,.046));
  slab.material.name='Natural Oak';slab.position.set(-3.154,4.816,.612);
  const trim=new Mesh(new BoxGeometry(.043,.244,.03));
  trim.material.name='Champagne trim';trim.position.set(-3.546,4.775,.516);
  panel.add(slab,trim);
  root.updateMatrixWorld();
  fitHardware(root,group,'Door_Bath_East',panel,-.946,undo);
  assert.equal(trim.visible,false);
  for(const x of [0,-.473,-.946]){
    group.position.x=x;root.updateMatrixWorld();
    const hits=new Raycaster(new Vector3(-3.546+x,4.775+.241/2-.033,.4),new Vector3(0,0,1)).intersectObject(group);
    assert.ok(hits.some(h=>h.object===slab));
    const feet=hits.filter(h=>h.object!==slab && h.object!==trim);
    assert.ok(feet.some(h=>Math.abs(h.point.z-.585)<.006));
    assert.ok(feet.some(h=>h.point.z<.55));
  }
  for(const f of undo.reverse())f();
  assert.equal(trim.visible,true);assert.equal(group.children.length,1);
  for(const o of [slab,trim]){o.geometry.dispose();o.material.dispose();}
});

test('senior bedroom drops the secondary slider and widens both the opening and the main leaf',async()=>{
  const { seniorEntrance, seniorSlide }=await server.ssrLoadModule('/src/core/environment/SeniorEntrance.ts');
  const root=new Group(),undo=[],zones=[];
  const part=(name,x,width)=>{
    const node=new Mesh(new BoxGeometry(width,2.28,.044));
    node.name=name;node.position.set(x,1.2,-.852);root.add(node);
    return node;
  };
  const trim=part('Bedroom_1F_Senior_Suite',1.445,.062);
  const door=part('Door_Bedroom_1F_Senior',1.958,.96);
  const divider=part('Vestibule_Senior',2.05,.1);
  const inner=part('Door_Senior_Suite',2.13,.044);
  const original=door.geometry;
  root.updateMatrixWorld();
  seniorEntrance(root,{replaceRoom(from,to){zones.push({from,to});}},undo);
  assert.equal(divider.visible || inner.visible,false);
  const [left,right]=zones[1].to;
  assert.ok(Math.abs(right.min.x-left.max.x-1.168)<.001);
  const bounds=door.geometry.boundingBox;
  assert.ok(bounds.min.x+door.position.x+seniorSlide<=left.max.x+.01);
  assert.ok(bounds.max.x+door.position.x+seniorSlide>=right.min.x-.01);
  assert.ok(Math.abs(trim.geometry.boundingBox.min.x+trim.position.x-right.min.x)<.001);
  for(const f of undo.reverse())f();
  assert.equal(inner.visible && divider.visible,true);
  assert.equal(door.geometry,original);
  for(const node of root.children){node.geometry.dispose();node.material.dispose();}
});

test('balcony seating leaves the sliding door and the railing aisle clear',async()=>{
  const { balconyFurniture }=await server.ssrLoadModule('/src/core/environment/OutdoorSeats.ts');
  const { palette }=await server.ssrLoadModule('/src/core/environment/Trim.ts');
  const root=new Group(),parent=new Group(),undo=[];
  const floor=new Group();
  floor.name='Balcony_2F_East_Floor';root.add(floor);
  const connect=balconyFurniture(root,parent,palette(undo));
  let boxes;
  connect({replaceRoom(_,b){boxes=b;}});
  assert.equal(boxes.length,3);
  assert.ok(boxes.every(b=>b.min.x>3.7+.25 && b.max.z<8.55-.7));
  assert.ok(boxes.every(b=>Math.abs(b.min.y-(3.641-.014*(6.89-5.865)))<.001));
  parent.traverse(o=>{if(o.isMesh)o.geometry.dispose();});
  for(const f of undo.reverse())f();
});

test('deck and collision proxy fall towards drain, sill no longer climbs above track, disposal restores source',async()=>{
  const {gradeDecks}=await server.ssrLoadModule('/src/core/environment/WeatherAccess.ts');
  const root=new Group();
  const source=new BoxGeometry(6.46,.2,2.75).translate(3.76,3.67,7.24);
  const floor=new Mesh(source),proxy=new Mesh(source);
  floor.name='Balcony_2F_East_Floor';proxy.name='WalkObstacles';
  const sill=new Mesh(new BoxGeometry(1.294,.116,.657).translate(3.051,3.712,5.1315));
  sill.name='Sill_Window_FamilyRoom';
  const ramp=sill.geometry.attributes.position;
  for(let i=0;i<ramp.count;i++)if(ramp.getZ(i)<5 && ramp.getY(i)>3.7)ramp.setY(i,3.655);
  root.add(floor,proxy,sill);
  const restore=gradeDecks(root);
  for(const o of [floor,proxy]){
    const pos=o.geometry.attributes.position;
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i);
      const expected=y>3.59?3.641-.014*(pos.getZ(i)-5.865):3.57;
      assert.ok(Math.abs(y-expected)<.0001);
    }
  }
  assert.ok(sill.geometry.boundingBox.max.y<=3.661);
  restore();
  assert.equal(proxy.geometry,source);
  assert.equal(floor.geometry,source);
  source.dispose();sill.geometry.dispose();
});

test('laundry turns against the bathroom wall and clears the straight balcony route',async()=>{
  const {relocateLaundry}=await server.ssrLoadModule('/src/core/environment/HouseFitout.ts');
  const root=new Group(),undo=[];
  const old=new BoxGeometry(2.12,2.86,.79).translate(-3.08,8.39,3.61);
  const bank=new Mesh(old),washer=new Mesh(old);
  bank.name='Laundry_Bank';washer.name='Washer_Bath';root.add(bank,washer);
  root.updateWorldMatrix(true,true);
  const connect=relocateLaundry(root,undo);
  connect({replaceRoom(original,[after]){
    assert.ok(original.containsPoint(new Vector3(-2.04,7.46,3.54)));
    assert.ok(after.max.x< -3.24&&after.min.x>= -4.2);
    assert.ok(after.max.z<4&&after.min.z>1.16);
  }});
  for(const node of [bank,washer]){
    node.geometry.computeBoundingBox();
    assert.ok(node.geometry.boundingBox.max.x< -3.24);
  }
  undo.reverse().forEach(f=>f());
  assert.equal(bank.geometry,old);
  assert.equal(washer.geometry,old);
  old.dispose();
});
