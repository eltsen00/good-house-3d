import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import {
  Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PointLight, Scene, ShaderLib, Texture,
} from 'three';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { installFixtures } = await server.ssrLoadModule('/src/core/environment/FixtureMounts.ts');
const { RoomShadows } = await server.ssrLoadModule('/src/core/environment/RoomShadows.ts');
const { VillaLighting } = await server.ssrLoadModule('/src/core/environment/VillaLighting.ts');
const { BathroomMirrors } = await server.ssrLoadModule('/src/core/environment/BathroomMirrors.ts');
const { BedroomLighting } = await server.ssrLoadModule('/src/modules/character/BedroomLighting.ts');
const { InteriorShading } = await server.ssrLoadModule('/src/modules/character/InteriorShading.ts');

test('second-floor gallery diffusers and trim clear the partition at z=.66',()=>{
  const root=new Group(),gallery=new Group(),parent=new Group(),undo=[];
  gallery.name='Gallery_2';
  root.add(gallery,parent);
  const opal=new MeshStandardMaterial({name:'Bedroom opal'});
  const fixture=new Mesh(new BoxGeometry(.22,.09,.22),opal);
  fixture.position.set(-4.5,6.55,.624);
  gallery.add(fixture);
  root.updateMatrixWorld(true);
  installFixtures(root,parent,undo);
  const row=parent.getObjectByName('Mount_Gallery_2');
  assert.ok(!fixture.visible);
  assert.equal(row.children.length,2);
  for(const batch of row.children){
    const b=new Box3().setFromObject(batch);
    assert.ok(b.max.z<.66 && b.min.z>0);
    assert.ok(Math.abs((b.max.z+b.min.z)/2-.23)<.001);
  }
  for(const f of undo.reverse())f();
  assert.ok(fixture.visible);
  parent.traverse(o=>{if(o.isMesh)o.geometry.dispose();});
  opal.dispose();fixture.geometry.dispose();
});

test('villa fixture and window shadows respect daylight, manual control, relocation and teardown', () => {
  const scene = new Scene(), root = new Object3D(), camera = new PerspectiveCamera();
  root.userData.bedroomLights = [1,9,0, 0,8,0, 2,8,0];
  root.userData.bedroomBounds = [-3,7,-3, 3,10,3];
  const tv = new MeshStandardMaterial({ name: 'Television Screen', emissive: 0x29646d });
  const screen = new Mesh(new BoxGeometry(), tv);
  const detail = new Texture();
  const skin = new MeshStandardMaterial({ name: 'Bodymat', normalMap: detail, emissiveMap: detail });
  root.add(new Mesh(screen.geometry, skin));
  const glass = new Mesh(screen.geometry, new MeshStandardMaterial({ transparent: true }));
  root.add(screen, glass);
  scene.add(root);
  const base = new BedroomLighting(camera);
  base.init(scene, root);
  const points = scene.children.filter(o => o.isPointLight);
  const initial = points.map(o => o.shadow);
  const lighting = new VillaLighting();
  lighting.init(scene, root);
  const windows = scene.children.filter(o => o.isSpotLight);
  const frame = (hour, livingLightOn, sceneMode='home', curtainOpenRatio=1) => {
    const state = { smart: { sceneMode, livingLightOn, lightColorTemp: 3500, curtainOpenRatio },
      comfort: { sunHour: hour } };
    base.update(1/60, state);
    lighting.update(1/60, state);
  };
  assert.equal(tv.emissiveIntensity, 0);
  assert.equal(skin.emissiveMap, null);
  assert.equal(skin.normalMap, null);
  assert.ok(screen.castShadow && screen.receiveShadow && !glass.castShadow);
  assert.equal(points.length, 7);
  assert.ok(points.every(p => p.castShadow && !p.shadow.autoUpdate));
  frame(12,false);
  assert.ok(points.every(p => p.intensity === 0));
  assert.equal(windows.length, 3);
  const byDay = windows.map(light => light.position.clone());
  const fixture = scene.getObjectByName('Core_Family_Ceiling');
  const shade = fixture.children.find(part => part.material.emissive.getHex() !== 0).material;
  assert.equal(shade.emissiveIntensity, 0);
  const open = windows[0].intensity;
  frame(12,true,'home',0);
  assert.ok(points[0].intensity > 0 && windows[0].intensity < open);
  frame(21,false);
  assert.equal(windows[0].intensity, 0);
  assert.ok(shade.emissiveIntensity > 0);
  for (const ceiling of windows.slice(1)) {
    assert.ok(ceiling.castShadow && ceiling.intensity > 0 && ceiling.shadow.needsUpdate);
    assert.ok(ceiling.position.y > 6 && ceiling.position.y > ceiling.target.position.y);
  }
  assert.equal(windows[1].position.x,fixture.position.x);
  assert.equal(windows[1].position.z,fixture.position.z);
  assert.ok(!points[0].intensity && points[3].intensity > 0);
  const kitchen = points[3].intensity;
  points[3].shadow.needsUpdate = false;
  points[4].shadow.needsUpdate = false;
  camera.position.set(0,8,0);
  frame(21,true);
  assert.equal(points[3].intensity, kitchen);
  assert.equal(points[3].shadow.needsUpdate, false);
  assert.ok(points[4].intensity > 0 && points[4].shadow.needsUpdate);
  frame(21,false,'sleep');
  assert.ok(!points[4].intensity && points[5].intensity > 0);
  assert.ok(windows.every(p => !p.intensity));
  assert.equal(shade.emissiveIntensity, 0);
  frame(21,false,'away');
  assert.ok(windows.every(p => !p.intensity));
  frame(12,false,'emergency');
  assert.ok(points[3].intensity > 0);
  assert.ok(shade.emissiveIntensity > 0);
  frame(12,false);
  assert.ok(windows.every((p,i) => p.position.equals(byDay[i]) && p.intensity > 0));
  assert.equal(scene.children.filter(o => o.isSpotLight).length,3);
  lighting.dispose();
  assert.ok(!screen.castShadow && !screen.receiveShadow);
  assert.equal(tv.emissiveIntensity, 1);
  assert.equal(skin.emissiveMap, detail);
  assert.equal(skin.normalMap, detail);
  assert.ok(points.every((o,i) => o.shadow === initial[i] && !o.castShadow));
  assert.ok(windows.every(o => !o.parent && !o.target.parent));
  assert.equal(fixture.parent,null);
  base.dispose();
});

test('three vanities share one front-facing mirror including views through the bathroom doors', () => {
  const root = new Object3D(), scene = new Scene(), camera = new PerspectiveCamera();
  for (const name of ['Senior','East','Main']) {
    const vanity = new Object3D();
    vanity.name = 'Bath_Vanity_' + name;
    root.add(vanity);
  }
  const mirrors = new BathroomMirrors(camera);
  mirrors.init(scene,root);
  const mirror = scene.getObjectByName('Core_VanityMirror');
  assert.equal(scene.children.length,1);
  for (const [x,y,z,expected] of [[1.52,1.65,-2.119,.3655],[2.83,1.65,-1.92,.3655],[-4.05,5.2,-.35,-2.5415],[-5.3,8.51,.63,-4.3925],
    [1.7,1.6,-3.4,.3655],[-6.4,5.2,1.3,-2.5415],
    [-4.18,5.2,1.6,-2.5415],[-6.25,8.52,2.1,-4.3925]]) {
    camera.position.set(x,y,z);
    mirrors.update();
    assert.ok(mirror.visible && mirror.position.x===expected);
    assert.ok(Math.sign(x-expected)===Math.sign(mirror.rotation.y));
  }
  camera.position.set(3.5,5.2,1.8);
  mirrors.update();
  assert.equal(mirror.visible,false);
  let released = false;
  mirror.getRenderTarget().addEventListener('dispose',()=>{released=true;});
  mirrors.dispose();
  assert.ok(!mirror.parent && released);
});

test('actual interior shader keeps joint contacts but drops old wall pools and shares packed glTF samplers', () => {
  const root = new Object3D(), scene = new Scene();
  const packed = new Texture();
  const mat = new MeshStandardMaterial({ metalnessMap: packed, roughnessMap: packed });
  root.add(new Mesh(new BoxGeometry(), mat));
  const original = mat.onBeforeCompile;
  const base = new BedroomLighting(new PerspectiveCamera());
  base.init(scene,root);
  const field = new InteriorShading(new Texture(), root);
  field.init(scene, root);
  const lighting = new VillaLighting();
  lighting.init(scene, root);
  const shader = { fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
  mat.onBeforeCompile(shader, {});
  assert.match(shader.fragmentShader, /groundContact\(p,villaContacts/);
  assert.doesNotMatch(shader.fragmentShader, /float strip = villaStrip/);
  assert.match(shader.fragmentShader, /roughnessMap, vMetalnessMapUv/);
  assert.equal(shader.fragmentShader.match(/#include <aomap_fragment>/g)?.length, 1);
  lighting.dispose();
  assert.match(shader.fragmentShader,/fixtureInfo\(pointLight,geometryPosition,vec3\(1\.02,0\.,0\.\),5/);
  field.dispose();
  base.dispose();
  assert.equal(mat.onBeforeCompile, original);
});

test('dining switch powers the three globes, never the brass rail or the shared bedroom glass', () => {
  const scene = new Scene(), root = new Object3D(), joinery = new Object3D();
  const rod = new MeshStandardMaterial({ name:'Light_Dining_glow', emissive:0xffffff });
  const opal = new MeshStandardMaterial({ name:'Bedroom opal', emissive:0xffd297 });
  const brass = new MeshStandardMaterial({ name:'Champagne trim', metalness:.68 });
  const geometry = new BoxGeometry(1.596,.202,.194);
  const bulbs = new Mesh(geometry,opal), bar = new Mesh(geometry,rod);
  bar.name = 'Light_Dining';
  joinery.name = 'Dining_Joinery';
  joinery.position.set(-4.752,2.046,-1.391);
  joinery.add(bulbs, new Mesh(geometry,brass));
  const resident = new Object3D();
  resident.name = 'Character_Resident';
  root.add(bar,joinery,new Mesh(geometry,opal),resident);
  scene.add(root);
  const devices = { lamps:{}, curtains:{} };
  const base = new BedroomLighting(new PerspectiveCamera()), lighting = new VillaLighting(devices);
  base.init(scene,root);
  lighting.init(scene,root);
  const point = scene.children.filter(o=>o.isPointLight)[2];
  assert.ok(point.shadow.camera.near > .384 && point.shadow.camera.near < .48);
  function frame(hour,mode='home'){
    const state = {smart:{sceneMode:mode,livingLightOn:false,lightColorTemp:3500,curtainOpenRatio:1},comfort:{sunHour:hour}};
    base.update(1/60,state);
    lighting.update(1/60,state);
    assert.equal(bar.material,brass);
    assert.equal(bar.material.emissive.getHex(),0);
    assert.equal(bulbs.material.emissiveIntensity,point.intensity);
  }
  assert.notEqual(bulbs.material,opal);
  bulbs.geometry.computeBoundingBox();
  assert.ok(Math.abs(bulbs.geometry.boundingBox.max.x-.798)<.001);
  frame(12);
  assert.equal(point.intensity,0);
  devices.lamps.Light_Dining=true;
  frame(12);
  assert.ok(point.intensity>0);
  assert.equal(opal.emissiveIntensity,0);
  devices.manualAction = 'Walk';
  resident.position.set(-4.5,0,-1.4);
  point.shadow.needsUpdate = false;
  frame(12);
  assert.ok(point.shadow.needsUpdate);
  devices.manualAction = 'Idle';
  frame(12);
  point.shadow.needsUpdate = false;
  for (let i=0; i<6; ++i) frame(12);
  assert.equal(point.shadow.needsUpdate,false,'idle turns reuse the nearby point shadow');
  devices.manualAction = 'Walk';
  frame(12);
  assert.ok(point.shadow.needsUpdate,'walking invalidates the cached idle pose immediately');
  resident.position.set(4.5,0,3);
  point.shadow.needsUpdate = false;
  frame(12);
  assert.ok(point.shadow.needsUpdate, 'clear the last nearby shadow');
  point.shadow.needsUpdate = false;
  frame(12); frame(12);
  assert.equal(point.shadow.needsUpdate,false);
  delete devices.manualAction;
  devices.lamps.Light_Dining=false;
  devices.lamps.Core_Family_Ceiling=false;
  frame(21);
  const lamp = name => scene.getObjectByName(name).children.find(o=>o.material.emissive.getHex()).material;
  assert.equal(lamp('Core_Family_Ceiling').emissiveIntensity,0);
  assert.ok(lamp('Core_Study_Pendant').emissiveIntensity>0);
  assert.equal(point.intensity,0);
  assert.ok(opal.emissiveIntensity>0);
  frame(21,'emergency');
  assert.ok(point.intensity>0);
  delete devices.lamps.Light_Dining;
  frame(21);
  assert.ok(point.intensity>0);
  lighting.reset();
  assert.equal(bulbs.material.emissiveIntensity,0);
  lighting.dispose();
  assert.equal(bar.material,rod);
  assert.equal(bulbs.material,opal);
  assert.equal(bulbs.geometry,geometry);
  base.dispose();
  for(const item of [geometry,rod,brass,opal]) item.dispose();
});

test('bathroom ceiling pairs reuse the bedroom lights without an extra vanity source', () => {
  const scene=new Scene(), root=new Group(), camera=new PerspectiveCamera();
  const base=new BedroomLighting(camera), lighting=new VillaLighting();
  root.name='Bedroom_2F_A';
  root.userData.bedroomLights=[-4.75,6.271,-2.943,-5.713,5.047,-5.09,-3.387,5.047,-5.09];
  root.userData.bedroomBounds=[-7,3.6,-5.8,-3,6.6,-.33];
  scene.add(root);
  base.init(scene,root);
  lighting.init(scene,root);
  const state={smart:{sceneMode:'home',livingLightOn:false,lightColorTemp:3500,curtainOpenRatio:1},comfort:{sunHour:21}};
  const points=scene.children.filter(o=>o.isPointLight);
  const [main,left,right]=points.slice(4);
  const frame=()=>{
    base.update(1/60,state);
    lighting.update(1/60,state);
  };
  for(const [x,y,z1,z2] of [[1.2315,3.0575,-4.685,-3.408],
      [-3.691,6.4275,1.72,2.38],[-5.75,9.7275,2.091,3.505]]) {
    camera.position.set(x,y-1.3,(z1+z2)/2);
    frame();
    assert.equal(main.intensity,left.intensity);
    assert.ok(main.intensity>0 && right.intensity===0);
    assert.equal(main.distance,left.distance);
    assert.deepEqual(main.position.toArray(),[x,y-.065,z1]);
    assert.deepEqual(left.position.toArray(),[x===-3.691?-5.82:x,y-.065,z2]);
    if (x===-3.691) {
      camera.position.x=-5.95;
      frame();
      assert.ok(main.intensity>0 && left.intensity>0);
      assert.equal(main.position.x,x);
    }
  }
  camera.position.set(-4.75,5.5,-3);
  frame();
  assert.equal(left.distance,1.85);
  assert.ok(right.intensity>0 && main.intensity>left.intensity);
  assert.equal(left.position.y,5.075);
  assert.equal(main.position.y,6.4315-.075);
  lighting.dispose();
  base.dispose();
});

test('porch stays clear of the shutter, suspended channels reach the slabs and teardown restores the GLB', () => {
  const root=new Group(), detail=new Group(), undo=[];
  const original=new BoxGeometry(), mat=new MeshStandardMaterial();
  root.add(detail);
  for(const name of ['Light_Entry_Vertical_L','Light_Entry_Vertical_R','Light_Porch','Light_Kitchen']){
    const mesh=new Mesh(original,mat);
    mesh.name=name;
    mesh.position.set(-1.5,1.63,6.15);
    root.add(mesh);
  }
  root.updateWorldMatrix(true,true);
  installFixtures(root,detail,undo);
  const bounds=name=>new Box3().setFromObject(root.getObjectByName(name));
  const close=(a,b)=>assert.ok(Math.abs(a-b)<.0001);
  const pier=bounds('Light_Entry_Vertical_L');
  assert.ok(pier.min.x> -1.235 && pier.max.x<-.9);
  close(bounds('Light_Entry_Vertical_R').min.z,6.171);
  close(bounds('Mount_Porch').max.y,3.219);
  assert.ok(bounds('Light_Porch').min.y>2.91);
  close(bounds('Mount_Light_Kitchen').max.y,3.32);
  close(bounds('Mount_Light_MultiFunction').max.y,9.92);
  for(const f of undo.reverse()) f();
  assert.equal(root.getObjectByName('Light_Porch').geometry,original);
  detail.traverse(o=>o.geometry?.dispose());
  mat.dispose();
  original.dispose();
});

test('night diffusers follow actual occupancy, not the nearest preloaded shadow', () => {
  const scene=new Scene(), root=new Group(), camera=new PerspectiveCamera();
  const devices={lamps:{},curtains:{}}, key='Light_Bedroom_2F_B';
  const base=new BedroomLighting(camera), lighting=new VillaLighting(devices);
  const opal=new MeshStandardMaterial({ name:'Bedroom opal', emissive:0xffd297 });
  const g=new BoxGeometry(.1,.1,.1);
  const bed=new Mesh(g,opal), bath=new Mesh(g,opal);
  bed.name=key;
  bath.name='Bath_Vanity_Senior';
  root.name='Bedroom_2F_B';
  root.userData.bedroomLights=[1.64,6.27,-3.2,2.91,4.7,-4.25,2.91,4.7,-2.07];
  root.userData.bedroomBounds=[.04,3.654,-5.62,3.44,6.58,-.79];
  root.add(bed,bath,new Mesh(g,opal));
  scene.add(root);
  base.init(scene,root);
  lighting.init(scene,root);
  base.setSmooth(true);
  lighting.setSmooth(true);
  const state={smart:{sceneMode:'home',livingLightOn:false,lightColorTemp:3500,curtainOpenRatio:1},comfort:{sunHour:24}};
  function frame(x,y,z) {
    camera.position.set(x,y,z);
    base.update(1/55,state);
    lighting.update(1/55,state);
    return [bed.material.emissiveIntensity>0,bath.material.emissiveIntensity>0,lighting.remoteCount.value];
  }
  assert.deepEqual(frame(.8,5.25,-.1),[false,false,0]);
  assert.equal(devices.occupiedBedroom,undefined);
  assert.deepEqual(frame(.8,5.25,-1.1),[true,false,0]);
  assert.equal(devices.occupiedBedroom,key);
  assert.deepEqual(frame(.8,5.25,-.1),[false,false,0]);
  devices.lamps[key]=true;
  assert.deepEqual(frame(.8,5.25,-.1),[true,false,1]);
  assert.deepEqual(frame(.8,5.25,-1.1),[true,false,0]);
  devices.lamps[key]=false;
  assert.deepEqual(frame(.8,5.25,-1.1),[false,false,0]);
  assert.deepEqual(frame(1.3,1.68,-3.11),[false,true,0]);
  state.smart.sceneMode='emergency';
  assert.deepEqual(frame(1.3,1.68,-3.11),[true,true,1]);
  lighting.dispose();
  base.dispose();
  assert.equal(bed.material,opal);
  assert.equal(bath.material,opal);
  g.dispose();
  opal.dispose();
});

test('private lights prepare one shadow per frame outside a doorway without lighting the hallway', () => {
  const scene=new Scene(), root=new Group(), camera=new PerspectiveCamera();
  root.userData.bedroomLights=[0,6.3,-3,-1,4.8,-4,1,4.8,-4];
  root.userData.bedroomBounds=[-2,3.6,-5,2,6.6,-.5];
  scene.add(root);
  const base=new BedroomLighting(camera), lighting=new VillaLighting({lamps:{},curtains:{}});
  base.init(scene,root);
  lighting.init(scene,root);
  base.setSmooth(true);
  lighting.setSmooth(true);
  const state={smart:{sceneMode:'home',livingLightOn:false,lightColorTemp:3500,curtainOpenRatio:1},comfort:{sunHour:21}};
  const lights=scene.children.filter(o=>o.isPointLight);
  const privateLights=lights.slice(4);
  function frame(){
    for (const light of lights) light.shadow.needsUpdate=false;
    base.update(1/55,state);
    lighting.update(1/55,state);
    return privateLights.map(light=>light.shadow.needsUpdate);
  }
  camera.position.set(0,5.3,.1);
  for(let i=0;i<3;i++){
    assert.deepEqual(frame(),[0,1,2].map(j=>i===j));
    assert.ok(privateLights.every(light=>light.intensity===0));
  }
  camera.position.z=-1;
  assert.deepEqual(frame(),[false,false,false]);
  assert.ok(privateLights.every(light=>light.intensity>0));
  camera.position.z=.05;
  frame();
  camera.position.z=-1;
  assert.deepEqual(frame(),[false,false,false]);
  camera.position.set(1.4,1.65,-3);
  assert.deepEqual(frame(),[true,false,false]);
  assert.equal(privateLights[1].intensity,0);
  assert.deepEqual(frame(),[false,true,false]);
  assert.ok(privateLights[1].intensity>0);
  lighting.dispose();
  base.dispose();
});

test('indoor shadows ignore the garden and other storeys while preserving daylight, slab and picker layers', () => {
  const scene=new Scene(),root=new Group(),woodland=new Group(),resident=new Group();
  const light=new PointLight();
  light.castShadow=true;
  light.position.y=3.11;
  woodland.name='Core_Woodland';
  resident.name='Character_Resident';
  const shape=new BoxGeometry(1,.3,1), mat=new MeshStandardMaterial();
  function part(parent,y) {
    const o=new Mesh(shape,mat);
    o.position.y=y;
    o.castShadow=true;
    parent.add(o);
    return o;
  }
  scene.add(root,light,woodland);
  root.add(resident);
  const first=part(root,1),second=part(root,4.8),slab=part(root,3.45),tree=part(woodland,2),person=part(resident,5);
  const filter=new RoomShadows();
  filter.init(scene,root);
  const all=[first,second,slab,tree,person], visible=()=>all.map(m=>light.shadow.camera.layers.test(m.layers));
  assert.deepEqual(visible(),[true,false,true,false,true]);
  light.position.y=6.3;
  filter.update();
  assert.deepEqual(visible(),[false,true,true,false,true]);
  assert.ok(all.every(m=>m.layers.isEnabled(0)));
  filter.dispose();
  assert.equal(light.shadow.camera.layers.mask,1);
  assert.ok(all.every(m=>m.layers.mask===1));
  shape.dispose();
  mat.dispose();
  light.dispose();
});
