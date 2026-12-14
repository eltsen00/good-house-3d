import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createPinia } from 'pinia';
import { AnimationClip, Group, Scene } from 'three';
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

function fixture(t) {
  const store = useHouseStore(createPinia());
  const root = new Group();
  root.name = 'Character_Resident';
  const animations = ['Idle', 'Walk', 'Wave', 'Fall'].map(name => new AnimationClip(name, 1, []));
  const resident = new ResidentCharacter({ root, animations, dispose() {} });
  resident.init(new Scene(), new Group());
  t.after(() => resident.dispose());
  return { store, resident, tick: seconds => resident.update(seconds, store.$state) };
}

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
