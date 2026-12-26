import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { levels, roomAt, track, levelAt } = await server.ssrLoadModule('/src/modules/interaction/villaFloors.ts');

test('Each floor and label resolves to its own unique room', () => {
  const ids = new Set();
  assert.deepEqual(levels.map(l => l.base), [0, 3.6, 6.9, 10.2]);
  levels.forEach((level, i) => {
    for (const r of level.rooms) {
      assert.ok(!ids.has(r.id), r.id);
      ids.add(r.id);
      assert.equal(roomAt(i, ...r.point)?.id, r.id);
    }
    assert.equal(levelAt(level.base + .054), i);
    assert.equal(level.rooms.filter(r=>r.kind==='stairs').length,1);
  });
});

test('The open bedroom and bath route crosses the vestibule in both walking views', () => {
  for (const mode of ['walk','third']) {
    const path = [[3.5,-1.85],[1.41,-1.85],[1.41,-3.27]];
    assert.deepEqual(path.map(([x,z]) => track({x,y:.08,z,mode,angle:0}).name), ['老人房','前室','公卫']);
  }
  assert.equal(roomAt(0, 0, 9).id,'yard');
  assert.equal(roomAt(1, -4.8, 2).name, '家庭浴室');
  assert.equal(roomAt(1, 4, 7).id, 'eastDeck');
  assert.equal(roomAt(2, 5.5, -3).id, 'study3');
  assert.equal(roomAt(3, -4.5, 2).id, 'solar');
});

test('Landing jitter does not switch floors twice in either direction', () => {
  let last=0;
  const changes=[0];
  const heights=[.05,1.7,1.855,1.78,1.91,2.23,3.65,5.35,5.18,6.96,8.6,8.45,10.25];
  for (const y of [...heights,...heights.reverse()]) {
    const next=levelAt(y,last);
    if(next!==last) changes.push(next);
    last=next;
  }
  assert.deepEqual(changes,[0,1,2,3,2,1,0]);
});

test('Map openings are centred on doors in their closed position, not parked panels', () => {
  const portals = [
    [[-.11,6],[-4.05,5.9],[1.03,-.75],[1.41,-2.48],[-1.36,1.6]],
    [[-3.15,-.41],[.81,-.63],[6.12,-.63],[-4.1,.57],[-2.21,5.72],[3.05,5.72]],
    [[-3.15,.16],[.81,-.52],[-6.32,1.16],[-2.04,5.72],[3.24,2.21],[3.9,0],[6.84,0],[3.98,4.15]],
    [[-.57,.04]],
  ];
  portals.forEach((locations,i) => {
    for (const [x,z] of locations)
      assert.ok(levels[i].openings.some(([a,b,c,d]) => Math.hypot((a+c)/2-x,(b+d)/2-z)<.21), [i,x,z].join(','));
  });
});
