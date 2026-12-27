import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Group, Mesh, PlaneGeometry } from 'three';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../../', import.meta.url)),
  configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { RainShower, rainSurface } = await server.ssrLoadModule('/src/modules/green/RainShower.ts');

test('rain stops on tilted glass and falls through gaps in a transformed villa', t => {
  const root = new Group();
  root.position.set(2, -3, 5);
  root.rotation.y = 0.6;
  root.scale.setScalar(1.5);
  const panels = new Group();
  panels.name = 'PV_Modules';
  root.add(panels);
  const tilt = 22 * Math.PI / 180;
  const geometry = new PlaneGeometry(2, 2);
  for (const x of [-4, -1]) {
    const panel = new Mesh(geometry);
    panel.position.set(x, 11, 3);
    panel.rotation.x = tilt - Math.PI / 2;
    panels.add(panel);
  }
  const rain = new RainShower(root);
  t.after(() => {
    rain.dispose();
    geometry.dispose();
    panels.children.forEach(panel => panel.material.dispose());
  });
  let covered = 0, gaps = 0;
  const positions=root.getObjectByName('Rainwater_Shower').geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i+=2) {
    const x=positions.getX(i),z=positions.getZ(i),stop=positions.getY(i);
    if (x < -6 || x > 1 || z<1 || z>5) continue;
    const inRow = Math.abs(z - 3) < Math.cos(tilt);
    if (inRow && (Math.abs(x + 4) < 1 || Math.abs(x + 1) < 1)) {
      const glass = 11 - (z - 3) * Math.tan(tilt);
      assert.ok(stop >= glass && stop < glass + 0.02);
      covered++;
    } else {
      assert.ok(Math.abs(stop-10.4)<.00001);
      if (inRow && x > -3 && x < -2) gaps++;
    }
  }
  assert.ok(covered && gaps);
  for (const panel of panels.children) panel.raycast = () => assert.fail('unexpected per-frame raycast');
  rain.render(12, true);
  rain.render(14, true);
});

test('a villa without panels keeps the original roof height', () => {
  const root = new Group();
  const rain = new RainShower(root);
  assert.equal(rainSurface(root)(-4,2), 10.4);
  rain.dispose();
  assert.equal(root.children.length, 0);
});

test('rain reaches the street, all four gardens and distant views in a single static buffer',()=>{
  const root=new Group(),rain=new RainShower(root);
  const field=root.getObjectByName('Rainwater_Shower');
  const a=field.geometry.getAttribute('position');
  const patches=[[-14,0],[14,0],[0,-12],[0,15],[0,32],[-35,0],[32,-8],[2,9]];
  for(const [cx,cz] of patches){
    let count=0;
    for(let i=0;i<a.count;i+=2){
      if(Math.abs(a.getX(i)-cx)<2&&Math.abs(a.getZ(i)-cz)<2)count++;
    }
    assert.ok(count>5,'dry patch at '+cx+','+cz);
  }
  const version=a.version;
  rain.render(.1,true,false,.1);
  assert.ok(field.visible&&field.material.uniforms.amount.value<1);
  rain.render(2,true,false,1);
  assert.equal(field.material.uniforms.amount.value,1);
  assert.equal(a.version,version);
  rain.render(3,false,false,1);
  assert.equal(field.visible,false);
  rain.dispose();
});

test('outdoor drops stop at the stair canopy, covered seating, balconies and entrance grade',()=>{
  const height=rainSurface(new Group());
  assert.ok(height(-1,-3)>12.6);
  assert.ok(height(5,-2)>12.6);
  assert.ok(height(5,2)>9.7);
  assert.ok(height(-4,7)>6.9);
  assert.ok(height(5,8)>3.6);
  assert.ok(height(2,9)>3.2);
  assert.ok(height(0,7.3)>.08);
  assert.ok(height(-2,10)<0);
  assert.ok(height(0,15)<-.38);
});
