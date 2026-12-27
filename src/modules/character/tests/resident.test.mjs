import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createPinia } from 'pinia';
import { AnimationClip, Group, MeshStandardMaterial, Scene, SkinnedMesh, Texture } from 'three';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { ResidentCharacter } = await server.ssrLoadModule('/src/modules/character/ResidentCharacter.ts');
const { useHouseStore } = await server.ssrLoadModule('/src/store/useHouseStore.ts');

function fixture(t, extra = [], mesh) {
  const store = useHouseStore(createPinia());
  const root = new Group();
  root.name = 'Character_Resident';
  if (mesh) root.add(mesh);
  const animations = ['Idle', 'Walk', 'Wave', 'Fall', ...extra].map(name => new AnimationClip(name, 1, []));
  const resident = new ResidentCharacter({ root, animations, dispose() {} });
  resident.init(new Scene(), new Group());
  t.after(() => resident.dispose());
  return { store, resident, tick: seconds => resident.update(seconds, store.$state) };
}

test('hair keeps its cutout without leaking page color through the single-sample canvas', t => {
  const mat = new MeshStandardMaterial({ map:new Texture(), alphaTest:.38, alphaToCoverage:true });
  const hair = new SkinnedMesh(undefined,mat);
  hair.name = 'Hair';
  t.after(()=>{hair.geometry.dispose();mat.map.dispose();mat.dispose();});
  fixture(t, [], hair);
  assert.equal(mat.alphaTest,.38);
  assert.equal(mat.alphaToCoverage,false);
  assert.equal(mat.transparent,false);
});

test('each home greeting finishes in Idle and can be replayed without a reset', t => {
  const { store, resident, tick } = fixture(t);
  for (let i = 0; i < 2; i++) {
    store.applySceneMode('home');
    tick(0.25);
    assert.equal(resident.playingAction.getClip().name, 'Wave');
    assert.equal(resident.playingAction.time, 0.25);
    tick(0.75);
    assert.equal(store.character.currentAction, 'Idle');
    assert.equal(resident.playingAction.getClip().name, 'Idle');
  }
});

test('manual navigation borrows one resident, then restores the resident before a fall', t => {
  const { store, resident, tick } = fixture(t);
  const model=resident.model, start=model.position.clone();
  const pose={feet:start.clone().set(-4,.055,-3),heading:1,speed:1.36,visible:false};
  resident.drive(pose);
  tick(.1);
  assert.equal(resident.playingAction.getClip().name,'Walk');
  assert.ok(model.position.equals(pose.feet));
  assert.equal(model.userData.pickable,false);
  assert.equal(model.visible,false);
  assert.equal(store.character.currentAction,'Idle');
  store.triggerFallDetection();
  tick(.1);
  assert.equal(resident.playingAction.getClip().name,'Fall');
  assert.ok(model.position.equals(start));
  assert.equal(model.userData.pickable,undefined);
  assert.equal(model.visible,true);
});

test('navigation follows the jump phase, resumes running and supports legacy residents', t => {
  for (const extra of [[], ['Run', 'Jump']]) {
    const { resident, tick } = fixture(t, extra);
    const pose = { feet: resident.model.position.clone(), heading: 0, speed: 2.68, visible: true };
    const step = (input, expected) => {
      resident.drive(input);
      tick(.1);
      assert.equal(resident.playingAction.getClip().name, expected);
    };
    step(pose, extra.length ? 'Run' : 'Walk');
    step({ ...pose, jumpPhase: .52 }, extra.length ? 'Jump' : 'Walk');
    if (extra.length) assert.equal(resident.playingAction.time, .52);
    step(pose, extra.length ? 'Run' : 'Walk');
    step({ ...pose, speed: 0 }, 'Idle');
  }
});

test('a fall interrupts a greeting and holds its pose until reset', t => {
  const { store, resident, tick } = fixture(t);
  store.applySceneMode('home');
  tick(0.9);
  store.triggerFallDetection();
  tick(0.15);
  tick(1);
  assert.equal(store.character.currentAction, 'Fall');
  assert.equal(resident.playingAction.getClip().name, 'Fall');
  assert.equal(resident.playingAction.paused, true);
  store.resetAll();
  resident.reset();
  tick(0.1);
  assert.equal(resident.playingAction.getClip().name, 'Idle');
});
