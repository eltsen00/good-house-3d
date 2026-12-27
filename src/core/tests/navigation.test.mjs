import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Raycaster, Vector3 } from 'three';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(async () => { await server.close(); });
const { WalkController } = await server.ssrLoadModule('/src/core/navigation/WalkController.ts');
const { installPatioAccess } = await server.ssrLoadModule('/src/core/environment/PatioAccess.ts');

// Explicit technical collision fixtures, NOT a replacement house/model or business Store.
const resources = [];
after(() => { for (const resource of resources) resource.dispose(); });
function block(root, dimensions, position) {
  const geometry = new BoxGeometry(...dimensions), material = new MeshBasicMaterial();
  resources.push(geometry, material);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'NavigationTest_TechnicalWall';
  mesh.position.set(...position);
  root.add(mesh);
  return mesh;
}
function fixture({ wall = false, door = false, floorSize = 40 } = {}) {
  const root = new Group();
  block(root, [floorSize, 0.2, floorSize], [0, -0.1, 0]);
  if (wall) block(root, [0.08, 4, 30], [0, 2, 0]);
  if (door) {
    // A 1m wide x 2.1m high opening in a thin technical barrier along Z=0.
    block(root, [4.5, 3, 0.08], [-2.75, 1.5, 0]);
    block(root, [4.5, 3, 0.08], [2.75, 1.5, 0]);
    block(root, [1, 0.9, 0.08], [0, 2.55, 0]);
  }
  return root;
}

class FakeTarget extends EventTarget {
  listeners = new Map();
  addEventListener(type, fn, options) { super.addEventListener(type, fn, options); this.listeners.set(type, (this.listeners.get(type) ?? 0) + 1); }
  removeEventListener(type, fn, options) { super.removeEventListener(type, fn, options); this.listeners.set(type, (this.listeners.get(type) ?? 0) - 1); }
  count() { return [...this.listeners.values()].reduce((a, b) => a + b, 0); }
}
class FakeCanvas extends FakeTarget {
  tabIndex = -1;
  attributes = new Map();
  capture = null;
  isContentEditable = false;
  constructor(document) { super(); this.ownerDocument = document; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  setAttribute(name, value) { this.attributes.set(name, value); if (name === 'tabindex') this.tabIndex = +value; }
  removeAttribute(name) { this.attributes.delete(name); if (name === 'tabindex') this.tabIndex = -1; }
  closest() { return null; }
  focus() { this.ownerDocument.activeElement = this; this.ownerDocument.dispatchEvent(new Event('focusin')); }
  setPointerCapture(id) { this.capture = id; }
  hasPointerCapture(id) { return this.capture === id; }
  releasePointerCapture() { this.capture = null; }
}
function event(target, type, values = {}) {
  const e = new Event(type, { cancelable: true });
  for (const [key, value] of Object.entries(values)) Object.defineProperty(e, key, { value });
  target.dispatchEvent(e);
  return e;
}
function harness(model = fixture(), options = {}) {
  const window = new FakeTarget(), document = new FakeTarget();
  document.defaultView = window; document.hidden = false; document.activeElement = null;
  const canvas = new FakeCanvas(document), camera = new PerspectiveCamera(45, 1, 0.05, 250);
  const messages = [];
  const walk = new WalkController(camera, canvas, { onMessage: text => messages.push(text), ...options });
  walk.setModel(model);
  const enter = (feet = new Vector3(-3, 0, 3)) => { walk.enter(feet); canvas.focus(); };
  const key = (code, type = 'keydown', values = {}) => event(canvas, type, { code, ...values });
  const advance = (seconds, dt = 1 / 60) => { for (let i = 0; i < Math.round(seconds / dt); i += 1) walk.update(dt); };
  return { walk, camera, canvas, document, window, messages, enter, key, advance };
}
test('third person follows the capsule, keeps movement speed and restores first person in place', () => {
  const { walk, camera, enter, key, advance } = harness();
  enter();
  const start = camera.position.clone();
  walk.setThirdPerson(true);
  assert.ok(walk.thirdPerson.visible && camera.position.z > start.z + 2);
  assert.ok(camera.fov > 45);
  key('KeyW'); advance(.05);
  assert.ok(walk.thirdPerson.speed > 0 && walk.thirdPerson.speed < 1.36);
  advance(.95); key('KeyW', 'keyup');
  const travelled=start.z-walk.thirdPerson.feet.z;
  assert.ok(travelled>1.26 && travelled<1.30);
  near(walk.thirdPerson.speed, 1.36);
  advance(.1);
  assert.equal(walk.thirdPerson.speed, 0);
  const eye = walk.thirdPerson.eye.clone();
  walk.setThirdPerson(false);
  near(camera.position.distanceTo(eye), 0);
  assert.equal(camera.fov,45);
  walk.setThirdPerson(true);
  walk.exit();
  assert.equal(walk.thirdPerson,undefined);
  assert.equal(camera.fov,45);
  walk.dispose();
});

test('villa follow camera crosses both flights and landings without snapping shoulders', async () => {
  const { ThirdPersonRig } = await server.ssrLoadModule('/src/core/navigation/ThirdPersonRig.ts');
  const { stairAt } = await server.ssrLoadModule('/src/core/navigation/VillaStairs.ts');
  const camera = new PerspectiveCamera();
  const body = { start: new Vector3(), radius: .25 };
  for (const hz of [30, 60, 120]) {
    for (const dir of [-1, 1]) {
      const rig = new ThirdPersonRig({ overlaps: () => false }, body, 0, true);
      const previous = new Vector3();
      let crossings = 0;
      for (let i = 0; i <= 4 * hz; i++) {
        const z = (dir < 0 ? -.3 : -4.3) + dir * i / hz;
        const progress = (z - (dir < 0 ? -1.1 : -3.773)) * dir / 2.673;
        const y = (dir < 0 ? .054 : 1.854) + 1.8 * Math.max(0, Math.min(1, progress));
        body.start.set(dir < 0 ? -1.764 : -.636, y + body.radius, z);
        const flight = stairAt(body.start, body.radius);
        if (flight !== rig.flight) crossings++;
        rig.flight = flight;
        rig.update(camera, body, dir < 0 ? 0 : Math.PI, -.22, 1 / hz);
        near(rig.eye.y, y + 1.6);
        if (i) assert.ok(camera.position.distanceTo(previous) < 2 / hz);
        previous.copy(camera.position);
      }
      assert.equal(crossings, 2);
    }
  }
});

test('a close wall does not quantize slow camera movement into probe-sized jumps', () => {
  const root = fixture();
  block(root, [4, 3, .01], [0, 1.5, 1.8]);
  const { walk, camera, enter, key } = harness(root);
  enter(new Vector3());
  walk.setThirdPerson(true);
  key('KeyW');
  for (let i = 0; i < 50; i++) {
    const before = camera.position.z;
    walk.update(1 / 120);
    assert.ok(Math.abs(camera.position.z - before) < .015);
    assert.ok(camera.position.z < 1.67);
  }
  walk.dispose();
});

test('follow camera retracts at a thin wall and responds to a moving door even while idle', async () => {
  const { DoorBarrier } = await server.ssrLoadModule('/src/core/navigation/DoorBarrier.ts');
  const root = fixture();
  block(root,[4,3,.01],[0,1.5,1.8]);
  const { walk, camera, enter, advance } = harness(root);
  const door = new DoorBarrier();
  Object.assign(door, {ax:2,bx:4,az:.5,bz:.5,top:2.2});
  walk.installDoors([], [door]);
  enter(new Vector3(0,0,0));
  walk.setThirdPerson(true);
  assert.ok(camera.position.z > 1 && camera.position.z < 1.7);
  door.ax = -1;
  walk.update(1/60);
  assert.ok(camera.position.z < .4 && !walk.thirdPerson.visible);
  door.ax = 2;
  walk.update(1/60);
  assert.ok(camera.position.z < 1);
  advance(1);
  assert.ok(camera.position.z > 1 && camera.position.z < 1.7 && walk.thirdPerson.visible);
  walk.dispose();
});

function near(actual, expected, epsilon = 0.003) { assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`); }

test('high speed and huge delta cannot tunnel through a thin wall (either side)', () => {
  for (const side of [-1, 1]) {
    const h = harness(fixture({ wall: true }), { speed: 100 });
    h.enter(new Vector3(side * 3, 0, 0));
    h.key(side === -1 ? 'KeyD' : 'KeyA');
    for (let frame = 0; frame < 20; frame += 1) h.walk.update(5);
    assert.ok(side * h.camera.position.x >= 0.289, h.camera.position.toArray().join(','));
    assert.ok(side * h.camera.position.x < 0.3);
    near(h.camera.position.y, 1.6);
    h.walk.dispose();
  }
});

test('diagonal movement slides along wall without crossing or vertical climbing', () => {
  const h = harness(fixture({ wall: true }), { speed: 8 });
  h.enter(new Vector3(-2, 0, 5)); h.key('KeyD'); h.key('KeyW'); h.advance(1.5);
  assert.ok(h.camera.position.x <= -0.289 && h.camera.position.x >= -0.3);
  assert.ok(h.camera.position.z < -2);
  near(h.camera.position.y, 1.6);
  h.walk.dispose();
});

test('standing capsule passes a 1m door but barrier and low lintel block it', () => {
  const h = harness(fixture({ door: true }));
  h.enter(new Vector3(0, 0, 3)); h.key('KeyW'); h.advance(2);
  assert.ok(h.camera.position.z < -2);
  h.enter(new Vector3(1, 0, 3)); h.key('KeyW'); h.advance(2);
  assert.ok(h.camera.position.z >= 0.289);
  h.walk.dispose();
  const root = fixture();
  block(root, [1, 1.5, 0.1], [0, 2.05, 0]); // opening only 1.3m high
  const low = harness(root);
  low.enter(new Vector3(0, 0, 2)); low.key('KeyW'); low.advance(2);
  assert.ok(low.camera.position.z >= 0.29);
  low.walk.dispose();
});

test('diagonal speed is normalized, delta splitting preserves distance, pitch does not change walking speed', () => {
  const straight = harness(), diagonal = harness();
  for (const h of [straight, diagonal]) h.enter(new Vector3(0, 0, 0));
  straight.key('KeyW'); diagonal.key('KeyW'); diagonal.key('KeyD');
  straight.advance(1, 1 / 30); diagonal.advance(1, 1 / 120);
  near(Math.hypot(straight.camera.position.x, straight.camera.position.z), 2.8, 1e-6);
  near(Math.hypot(diagonal.camera.position.x, diagonal.camera.position.z), 2.8, 1e-6);
  for (const h of [straight, diagonal]) h.walk.dispose();
});

test('curated furniture frees the old sofa ends without removing the floor or enabling passage through seats', () => {
  const root = fixture();
  const old = block(root, [3, .75, .8], [0, .48, 0]);
  old.name = 'Living_Sofa_Main_1';
  old.visible = false;
  const h = harness(root);
  const current = block(root, [2, .8, 1], [0, .505, 0]);
  current.name = old.name + '_Curated';
  h.walk.syncLivingFurniture(root);
  h.enter(new Vector3(-3, 0, 0));
  h.key('KeyD'); h.advance(1.2);
  near(h.camera.position.x, -1.25);
  h.enter(new Vector3(-1.38, 0, 1.8));
  h.key('KeyW'); h.advance(1.2);
  assert.ok(h.camera.position.z < -1);
  near(h.camera.position.y, 1.6);
  h.walk.dispose();
});

test('three front steps and the side ramp reach the same landing at the original threshold',async()=>{
  const {frontApproach}=await server.ssrLoadModule('/src/core/environment/FrontApproach.ts');
  const root=new Group(),access=new Group(),undo=[];
  root.add(access);
  const shapes=[];
  function site(name,size,center){
    const mesh=block(root,size,center);
    mesh.name=name;mesh.userData.collidable=false;
    shapes.push(mesh.geometry.clone().translate(...center));
    return mesh;
  }
  const path=site('Entry_Walk',[1.33,.118,5.63],[.07,.032,10.65]);
  site('Front_Forecourt',[3.57,.114,2.5],[.34,.031,7.15]);
  const drive=site('Driveway_Main',[8.8,.12,7.238],[-5,.03,9.781]);
  const lawn=block(root,[38,.16,32],[0,-.11,0]);
  lawn.name='Site_Ground';
  const road=site('Street_Asphalt',[38,.1,4.4],[0,-.05,15.8]);
  const raised=site('Raised_Garden_Lawn',[8.2,.22,5.5],[5.15,.20,8.35]);
  site('Front_Patio',[3.79,.016,3.857],[3.22,.318,8.9715]);
  const planter=site('FlowerBoxes_Site_Root',[2.21,.504,.67],[-1.72,.337,12.97]);
  planter.geometry.clearGroups(); // single-material GLB primitive
  shapes.push(new BoxGeometry().translate(20,0,0));
  const original=mergeGeometries(shapes);
  resources.push(original,...shapes);
  const proxy=new Mesh(original,path.material);
  proxy.name='WalkObstacles';
  root.add(proxy);
  root.updateMatrixWorld(true);
  assert.ok(frontApproach(root,proxy,path,access,undo));
  assert.equal(proxy.geometry.index.count,72);
  const h=harness(root);
  const flight=access.getObjectByName('Front_Approach');
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  for(const [z,y] of [[7.32,.09],[7.63,-.04],[8.03,-.17],[8.47,-.30]]){
    ray.ray.origin.set(-.2,1,z);
    near(ray.intersectObject(flight)[0].point.y,y);
  }
  const height=(x,z)=>h.walk.world.floorAt(x,z,-.45,.22);
  for(const x of [-.76,.18]){
    near(height(x,8.5),-.30);
    near(height(x,6.55),.09);
  }
  near(height(0,14),-.39);
  near(height(-2,9.52),-.105);
  near(height(-.76,8.48),-.30);
  near(height(-2,12.05),-.30);
  near(height(-4,9.92),-.30);
  assert.equal(raised.visible,false);
  assert.equal(planter.visible,false);
  for(const x of [.32,.81,1.16,1.43,4.7])near(height(x,9.4),-.30);
  for(const [z,y] of [[5.9,.054],[6.99,-.123],[8,-.30]])near(height(4.65,z),y);
  for(const third of [false,true]){
    h.enter(new Vector3(-2,-.39,14));
    h.walk.setThirdPerson(third);
    h.key('KeyW');
    for(let i=0;i<200&&h.walk.body.start.z>6.67;i++)h.walk.update(1/25);
    h.key('KeyW','keyup');
    assert.ok(h.walk.body.start.z<6.7);
    h.walk.setThirdPerson(false);
    h.walk.exit();
  }
  h.walk.dispose();
  undo.reverse().forEach(fn=>fn());
  assert.equal(path.visible,true);
  assert.equal(proxy.geometry,original);
  assert.equal(raised.visible,true);
  assert.equal(planter.visible,true);
  assert.equal(drive.geometry.getAttribute('position').count,24);
  near(road.position.y,-.05);
  access.traverse(o=>o.geometry?.dispose());
});

test('living glazing follows the sliding leaves and pauses closing across a resident',async()=>{
  const {SlidingWindow}=await server.ssrLoadModule('/src/modules/comfort/SlidingWindow.ts');
  const root=fixture();
  const pane=block(root,[5.18,2.92,.07],[4.65,1.5,5.92]);
  pane.material=new MeshStandardMaterial();
  resources.push(pane.material);
  pane.name='Window_LivingRoom_Glass';
  const frame=new Group();
  frame.name='Window_LivingRoom_Frame';
  root.add(frame);
  const h=harness(root),w=h.walk;
  const rig=SlidingWindow.mount(root,w.connectGlazing.bind(w));
  function approach(x){
    h.enter(new Vector3(x,0,7.2));
    h.key('KeyW');h.advance(1);h.key('KeyW','keyup');
    return w.body.start.z;
  }
  assert.ok(approach(4.65)>6.2);
  rig.update(.16,true,false);
  assert.ok(approach(4.65)>5.92);
  rig.update(1,true,false);
  assert.ok(approach(2.9)>6.2);
  assert.ok(approach(4.65)<5.5);
  h.enter(new Vector3(4.65,0,5.92));
  assert.equal(rig.update(1,false,false),1);
  h.key('KeyW');h.advance(.5);h.key('KeyW','keyup');
  assert.equal(rig.update(1,false,false),0);
  assert.ok(approach(4.65)>6.2);
  rig.update(1,true,false);
  rig.dispose();
  assert.ok(approach(4.65)>6.1);
  w.dispose();
});

test('legacy patio steps allow entry and exit but retain the curb, table and unrelated collision geometry', () => {
  const root = fixture();
  const path = block(root, [1.33, .091, 6], [.07, .0455, 10]);
  path.name = 'Entry_Walk';
  block(root, [4, .31, 6], [3.05, .155, 9]).name = 'Front_Patio';
  block(root, [1, .45, 1], [3, .535, 9]);
  const original = mergeGeometries([
    new BoxGeometry(.25, .62, 6.30).translate(.94, .28, 9.14),
    new BoxGeometry(1, 1, 2).translate(-2, .5, 9),
  ]);
  resources.push(original);
  const walls = new Mesh(original, path.material);
  walls.name = 'Garden_Walls';
  walls.userData.collidable = false;
  const proxy = new Mesh(original, path.material);
  proxy.name = 'WalkObstacles';
  root.add(walls, proxy);
  const restore = installPatioAccess(root);
  assert.ok(restore);
  assert.equal(proxy.geometry.index.count, 36);
  assert.equal(walls.geometry.index.count, 36);
  for (const fps of [25, 60, 144]) {
    const h = harness(root);
    for (const z of [8.5, 9.05, 9.6]) {
      h.enter(new Vector3(0, .091, z));
      h.key('KeyD'); h.advance(.72, 1 / fps); h.key('KeyD', 'keyup');
      assert.ok(h.camera.position.x > 1.8);
      near(h.camera.position.y, 1.91);
      h.key('KeyA'); h.advance(2, 1 / fps);
      near(h.camera.position.x, -1.25);
    }
    for (const z of [7.8, 10.35]) {
      h.enter(new Vector3(0, .091, z));
      h.key('KeyD'); h.advance(1, 1 / fps);
      near(h.camera.position.x, .565);
    }
    h.enter(new Vector3(0, .091, 9.05));
    h.key('KeyD'); h.advance(1.4, 1 / fps);
    near(h.camera.position.x, 2.25);
    h.walk.dispose();
  }
  restore();
  assert.equal(walls.geometry, original);
  assert.equal(proxy.geometry, original);
  assert.equal(root.getObjectByName('Courtyard_Entry'), undefined);
  proxy.geometry = path.geometry;
  assert.equal(installPatioAccess(root), undefined);
  assert.equal(walls.geometry, original);
});

test('villa-style stair ramp holds position on key release and resumes downhill', () => {
  const root = fixture();
  const ramp = block(root, [2, 0.06, Math.hypot(2.673, 1.8)], [0, 0.87, 0]);
  ramp.rotation.x = Math.atan2(1.8, 2.673);
  for (const fps of [25, 60, 144]) {
    const h = harness(root);
    h.enter(new Vector3(0, 0, 2));
    h.key('KeyW'); h.advance(0.8, 1 / fps); h.key('KeyW', 'keyup');
    const stop = h.camera.position.clone();
    assert.ok(stop.y > 2 && stop.y < 3.4);
    h.advance(5, 1 / fps);
    near(h.camera.position.distanceTo(stop), 0, 0.01);
    h.key('KeyS'); h.advance(1.4, 1 / fps);
    near(h.camera.position.y, 1.6);
    h.walk.dispose();
  }
});

test('preset entry adjusts for a nearby wall without choosing another floor or changing fallback', () => {
  const h = harness(fixture({ wall: true }));
  h.walk.setSpawn(new Vector3(-3, 0, 2));
  const feet = new Vector3(0.1, 0.1, 0);
  assert.ok(h.walk.findStandingPoint(feet));
  assert.ok(feet.x >= 0.29 && feet.x <= 0.35);
  h.enter(feet);
  near(h.camera.position.y, 1.602);
  h.walk.exit();
  const high = new Vector3(2, 7, 2);
  assert.equal(h.walk.findStandingPoint(high), false);
  assert.deepEqual(high.toArray(), [2, 7, 2]);
  h.walk.enter();
  near(h.camera.position.x, -3);
  h.walk.dispose();
});

test('gravity drops onto lower real floor and stabilizes at 1.6m eye height', () => {
  const root = fixture();
  block(root, [2, 1, 2], [0, 0.5, 0]);
  const h = harness(root);
  h.enter(new Vector3(0, 1, 0)); near(h.camera.position.y, 2.602);
  h.key('KeyD'); h.advance(1); h.key('KeyD', 'keyup'); h.advance(2);
  near(h.camera.position.y, 1.6);
  for (let i = 0; i < 30; i += 1) h.walk.update(0.1);
  near(h.camera.position.y, 1.6);
  h.walk.dispose();
});

test('out-of-bounds and falling over an internal hole return to entry rather than falling forever', () => {
  const h = harness(fixture({ floorSize: 6 }), { speed: 20 });
  h.enter(new Vector3(0, 0, 0)); h.key('KeyD'); h.advance(2);
  near(h.camera.position.x, 0); near(h.camera.position.z, 0);
  assert.ok(h.messages.some(text => text.includes('返回出生点')));
  h.walk.dispose();
  const root = new Group();
  block(root, [4, 0.2, 8], [-4, -0.1, 0]);
  block(root, [4, 0.2, 8], [4, -0.1, 0]);
  const hole = harness(root);
  hole.enter(new Vector3(-3, 0, 0)); hole.key('KeyD'); hole.advance(3);
  near(hole.camera.position.x, -3); near(hole.camera.position.y, 1.6);
  assert.ok(hole.messages.some(text => text.includes('返回出生点')));
  hole.walk.dispose();
});

test('focus/typing rules: only focused canvas captures WASD; controls, modifiers and hidden state do not', () => {
  const h = harness(); h.walk.enter(new Vector3(0, 0, 0));
  assert.equal(h.key('KeyW').defaultPrevented, false); h.advance(0.5); near(h.camera.position.z, 0);
  h.canvas.focus();
  for (const values of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) assert.equal(h.key('KeyW', 'keydown', values).defaultPrevented, false);
  h.advance(0.5); near(h.camera.position.z, 0);
  assert.equal(h.key('KeyW').defaultPrevented, true); h.advance(0.5); assert.ok(h.camera.position.z < -1);
  const z = h.camera.position.z;
  h.document.activeElement = { isContentEditable: true }; event(h.document, 'focusin');
  assert.equal(h.key('KeyW').defaultPrevented, false); h.advance(0.5); near(h.camera.position.z, z);
  h.canvas.focus(); h.key('KeyW'); h.document.hidden = true; event(h.document, 'visibilitychange');
  h.document.hidden = false; h.advance(0.5); near(h.camera.position.z, z);
  for (const target of [{ isContentEditable: true }, { closest: () => ({ tagName: 'INPUT' }) }, { closest: () => ({ tagName: 'TEXTAREA' }) }]) {
    assert.equal(h.key('KeyW', 'keydown', { target }).defaultPrevented, false);
  }
  h.walk.dispose();
});

test('blur, disable, mode exit, reset and model replacement clear held inputs', () => {
  for (const clear of [h => event(h.window, 'blur'), h => { h.walk.setEnabled(false); h.walk.setEnabled(true); }, h => { h.walk.exit(); h.walk.enter(new Vector3(0, 0, 0)); }, h => h.walk.reset(), h => { h.walk.setModel(fixture()); h.walk.enter(new Vector3(0, 0, 0)); }]) {
    const h = harness(); h.enter(new Vector3(0, 0, 0)); h.key('KeyW'); clear(h);
    const z = h.camera.position.z; h.advance(0.5); near(h.camera.position.z, z);
    h.key('KeyW'); h.walk.exit(); const position = h.camera.position.clone(); h.advance(1);
    assert.equal(h.walk.active, false); assert.ok(h.camera.position.equals(position)); h.walk.dispose();
  }
});

test('left drag works without pointer lock, yaw wraps, pitch clamps and roll stays zero', () => {
  const h = harness(); h.enter(new Vector3(0, 0, 0));
  event(h.canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 20, clientY: 20 });
  event(h.window, 'pointermove', { pointerId: 1, buttons: 1, clientX: 50000, clientY: -50000 });
  const direction = h.camera.getWorldDirection(new Vector3());
  assert.ok(direction.y > 0.99 && direction.y < 1);
  assert.ok(h.camera.up.equals(new Vector3(0, 1, 0)));
  h.key('KeyW'); h.advance(0.5); near(Math.hypot(h.camera.position.x, h.camera.position.z), 1.4, 1e-6);
  event(h.window, 'pointerup', { pointerId: 1 });
  const quaternion = h.camera.quaternion.clone();
  event(h.window, 'pointermove', { pointerId: 1, buttons: 1, clientX: 0, clientY: 0 });
  assert.ok(h.camera.quaternion.equals(quaternion)); assert.equal(h.canvas.capture, null);
  h.walk.dispose();
});

test('invalid spawn/empty model fail explicitly; configured spawn is copied; automatic search respects transformed model', () => {
  const h = harness(fixture({ wall: true }));
  assert.throws(() => h.walk.enter(new Vector3(0, 0, 0)), /净空/); assert.equal(h.walk.active, false);
  assert.throws(() => h.walk.enter(new Vector3(200, 0, 0)), /可靠地面/);
  assert.throws(() => h.walk.enter(new Vector3(NaN, 0, 0)), /有限/);
  const spawn = new Vector3(-2, 0, 0); h.walk.setSpawn(spawn); spawn.x = 100;
  h.walk.enter(); near(h.camera.position.x, -2); h.walk.dispose();
  const root = fixture(); root.position.set(100, 8, -70);
  const moved = harness(root); moved.walk.enter();
  assert.ok(moved.camera.position.x > 80); assert.ok(moved.camera.position.z < -50); near(moved.camera.position.y, 9.602);
  moved.walk.dispose();
  const empty = harness(); empty.walk.setModel(new Group()); assert.throws(() => empty.walk.enter(), /碰撞面/); empty.walk.dispose();
});

test('two-sided open triangle walls work regardless of winding; exclusion respects parent userData and predicate', () => {
  const root = fixture();
  const geometry = new PlaneGeometry(10, 4), material = new MeshBasicMaterial(); resources.push(geometry, material);
  const wall = new Mesh(geometry, material); wall.position.y = 2; root.add(wall);
  for (const side of [-1, 1]) {
    const h = harness(root, { speed: 30 }); h.enter(new Vector3(0, 0, side * 3)); h.key(side > 0 ? 'KeyW' : 'KeyS'); h.advance(0.5);
    assert.ok(side * h.camera.position.z >= 0.249); h.walk.dispose();
  }
  const group = new Group(); group.userData.collidable = false; root.remove(wall); group.add(wall); root.add(group);
  const excluded = harness(root); excluded.enter(new Vector3(0, 0, 1)); excluded.key('KeyW'); excluded.advance(1); assert.ok(excluded.camera.position.z < -1); excluded.walk.dispose();
  group.userData.collidable = true;
  const filtered = harness(root, { isCollidable: mesh => mesh !== wall }); filtered.enter(new Vector3(0, 0, 1)); filtered.key('KeyW'); filtered.advance(1); assert.ok(filtered.camera.position.z < -1); filtered.walk.dispose();
});

test('Escape only requests mode exit through viewer callback and clears movement', () => {
  let requests = 0;
  const h = harness(fixture(), { onExitRequested: () => { requests += 1; } });
  h.enter(new Vector3(0, 0, 0)); h.key('KeyW');
  assert.equal(h.key('Escape').defaultPrevented, true); assert.equal(requests, 1);
  assert.equal(h.walk.active, true); h.advance(0.5); near(h.camera.position.z, 0);
  h.walk.exit(); h.key('Escape'); assert.equal(requests, 1); h.walk.dispose();
});

test('clearModel exits and releases collision snapshot/configured spawn; empty models remain legal for Orbit', () => {
  const h = harness(); h.walk.setSpawn(new Vector3(0, 0, 0)); h.walk.enter();
  h.walk.clearModel(); assert.equal(h.walk.active, false); assert.throws(() => h.walk.enter(), /碰撞面/);
  h.walk.setModel(new Group()); assert.throws(() => h.walk.enter(), /碰撞面/);
  const root = fixture(); root.position.set(100, 8, -70); h.walk.setModel(root);
  h.walk.enter(); assert.ok(h.camera.position.x > 80); h.walk.dispose();
});

test('perpendicular wall contacts stay stable at a corner under diagonal high-speed input', () => {
  const root = fixture({ wall: true }); block(root, [30, 4, 0.08], [0, 2, 0]);
  const h = harness(root, { speed: 100 }); h.enter(new Vector3(-3, 0, 3)); h.key('KeyD'); h.key('KeyW');
  for (let i = 0; i < 100; i += 1) h.walk.update(0.1);
  assert.ok(h.camera.position.x <= -0.289 && h.camera.position.x > -0.31);
  assert.ok(h.camera.position.z >= 0.289 && h.camera.position.z < 0.31);
  near(h.camera.position.y, 1.6); h.walk.dispose();
});

test('repeat dispose removes every listener, releases capture and restores tabindex without touching shared model', () => {
  const h = harness(); h.enter(); h.key('KeyW'); event(h.canvas, 'pointerdown', { button: 0, pointerId: 4, clientX: 0, clientY: 0 });
  assert.ok(h.canvas.count() > 0 && h.window.count() > 0 && h.document.count() > 0);
  h.walk.dispose(); h.walk.dispose();
  assert.equal(h.canvas.count(), 0); assert.equal(h.window.count(), 0); assert.equal(h.document.count(), 0);
  assert.equal(h.canvas.capture, null); assert.equal(h.canvas.tabIndex, -1); assert.equal(h.walk.active, false);
  const position = h.camera.position.clone(); h.key('KeyW'); h.walk.update(1); assert.ok(h.camera.position.equals(position));
  assert.throws(() => h.walk.enter(), /已销毁/);
});
test('running and jumping share the capsule and cannot double jump or pass walls',()=>{
  const {walk,key,enter,advance}=harness(fixture({wall:true}));
  enter(new Vector3(-1.36,0,0));
  walk.setThirdPerson(true);
  key('ShiftLeft');key('KeyD');advance(.20);
  near(walk.thirdPerson.speed,2.68);
  key('Space');advance(.35);
  const peak=walk.thirdPerson.feet.y;
  assert.ok(peak>.30 && peak<.37);
  assert.ok(walk.thirdPerson.jumpPhase>.4 && walk.thirdPerson.jumpPhase<.6);
  key('Space');advance(.18);
  assert.ok(walk.thirdPerson.feet.y<peak);
  assert.ok(walk.thirdPerson.feet.x<-.28);
  key('ShiftLeft','keyup');key('KeyD','keyup');advance(.54);
  near(walk.thirdPerson.feet.y,0);
  assert.equal(walk.thirdPerson.jumpPhase,undefined);
  key('Space','keydown',{repeat:true});advance(.22);
  near(walk.thirdPerson.feet.y,0);
  walk.dispose();
});

test('low ceiling arrests an ascent and reset cancels a running jump',()=>{
  const model=fixture();
  block(model,[5,.2,5],[0,1.94,0]);
  const {walk,key,enter,advance,camera}=harness(model);
  enter(new Vector3(0,0,0));
  key('Space');
  for(let i=0;i<55;i++){
    advance(1/60);
    assert.ok(camera.position.y<=1.741);
  }
  near(camera.position.y,1.60);
  walk.setThirdPerson(true);
  key('Space');advance(.14);walk.reset();advance(.28);
  assert.equal(walk.thirdPerson.jumpPhase,undefined);
  near(walk.thirdPerson.feet.y,0);
  walk.dispose();
});
