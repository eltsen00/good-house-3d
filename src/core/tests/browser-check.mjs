// Explicit real-browser acceptance (not included in *.test.mjs).
// Start Vite/preview first; CHROME_BIN and BASE_URL can override local defaults.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';
import { createBinaryFbxFixture } from './binaryFbxFixture.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const production = process.argv.includes('--production');
const base = (process.env.BASE_URL || `http://127.0.0.1:${production ? 4173 : 5173}/`).replace(/\/?$/, '/');
const mode = production ? 'production' : 'development';
const out = resolve(root, '.core-check.local');
await mkdir(out, { recursive: true });
const compiler = await createServer({ root, configFile: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const { createFixtureGlb } = await compiler.ssrLoadModule('/src/core/debug/createFixtureGlb.ts');
  const { createFixtureObj, createFixtureFbx } = await compiler.ssrLoadModule('/src/core/debug/createFormatFixtures.ts');
  await Promise.all([
    writeFile(join(out, 'parser.glb'), Buffer.from(createFixtureGlb())),
    writeFile(join(out, 'parser.obj'), createFixtureObj()),
    writeFile(join(out, 'parser-ascii.fbx'), Buffer.from(createFixtureFbx())),
    writeFile(join(out, 'parser-binary.fbx'), createBinaryFbxFixture()),
    writeFile(join(out, 'parser-embedded.fbx'), createBinaryFbxFixture({ embedded: true })),
    writeFile(join(out, 'parser-external.fbx'), createBinaryFbxFixture({ external: true })),
    writeFile(join(out, 'empty.glb'), Buffer.alloc(0)),
    writeFile(join(out, 'bad.obj'), 'mtllib missing.mtl\no Bad\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'),
  ]);
} finally { await compiler.close(); }
const executable = process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
assert.ok(existsSync(executable), 'Chrome not found; set CHROME_BIN to an installed Chromium/Chrome executable.');
const port = Number(process.env.BROWSER_DEBUG_PORT || 19434);
const profile = await mkdtemp(join(tmpdir(), 'good-house-stage-one-'));
const chrome = spawn(executable, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--enable-unsafe-swiftshader', ...(process.argv.includes('--no-webgl') ? ['--disable-webgl'] : []), `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const findings = [];
const record = (finding) => { findings.push(finding); console.log(`PASS: ${finding.check}`); };
let socket, version;
const pending = new Map();
try {
  for (let i = 0; i < 100; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); break; }
    catch { if (chrome.exitCode !== null) throw new Error('Chrome exited before debugging became available'); await pause(100); }
  }
  assert.ok(version, 'Chrome did not start');
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(pages.find((page) => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let nextId = 0;
  const errors = [], warnings = [], requests = [];
  socket.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.id) {
      const item = pending.get(event.id); if (!item) return;
      clearTimeout(item.timeout); pending.delete(event.id);
      if (event.error) item.reject(new Error(JSON.stringify(event.error))); else item.resolve(event.result);
    } else if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails);
    else if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') errors.push(event.params);
    else if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'warning') warnings.push(event.params);
    else if (event.method === 'Network.responseReceived') requests.push({ url: event.params.response.url, status: event.params.response.status });
  });
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 20000);
      pending.set(id, { resolve, reject, timeout }); socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  const diagnostics = () => evaluate("JSON.parse(document.querySelector('[data-testid=diagnostics]')?.textContent || 'null')");
  async function waitFor(fn, label, timeout = 20000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) { const value = await fn(); if (value) return value; await pause(70); }
    throw new Error(`Timed out: ${label}; diagnostics=${JSON.stringify(await diagnostics())}`);
  }
  async function click(id) {
    await evaluate(`(() => { const n=document.querySelector('[data-testid="${id}"]'); if(!n||n.disabled) throw Error('missing/disabled ${id}'); n.click(); })()`);
  }
  async function screenshot(name, clip) {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, ...(clip ? { clip } : {}) });
    const bytes = Buffer.from(data, 'base64');
    await writeFile(join(out, `phase-one-${mode}-${name}.png`), bytes);
    return createHash('sha256').update(bytes).digest('hex');
  }
  const mouse = (type, x, y, extra = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const key = (type, code, value, vk) => cdp('Input.dispatchKeyEvent', { type, code, key: value, windowsVirtualKeyCode: vk });
  async function holdW(milliseconds) { await key('keyDown','KeyW','w',87); await pause(milliseconds); await key('keyUp','KeyW','w',87); await pause(600); }
  const closeVector = (a,b,tolerance=.06) => assert.ok(Math.hypot(...a.map((value,index)=>value-b[index])) < tolerance, `${a} not close to ${b}`);
  async function upload(name, expectSuccess = true) {
    const before = (await diagnostics()).successfulLoads;
    await cdp('Page.setInterceptFileChooserDialog', { enabled: true });
    await cdp('Runtime.evaluate', { expression: "document.querySelector('[data-testid=file]').click()", userGesture: true });
    const { root: documentRoot } = await cdp('DOM.getDocument');
    const { nodeId } = await cdp('DOM.querySelector', { nodeId: documentRoot.nodeId, selector: '[data-testid=file]' });
    await cdp('DOM.setFileInputFiles', { nodeId, files: [join(out,name)] });
    await waitFor(async () => { const d=await diagnostics(); return d && !d.loading && (expectSuccess ? d.successfulLoads===before+1 : !!d.error); }, `import ${name}`);
    if (expectSuccess) {
      assert.equal((await diagnostics()).error,'');
      assert.equal(await evaluate("document.querySelector('[data-testid=file]').files[0]?.name"),name);
    } else assert.equal((await diagnostics()).successfulLoads,before);
  }
  async function setInput(id, value) {
    await evaluate(`(() => {const n=document.querySelector('[data-testid="${id}"]');n.value=${JSON.stringify(String(value))};n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  }
  async function project(point) {
    return evaluate(`(() => {
      const d=JSON.parse(document.querySelector('[data-testid=diagnostics]').textContent),r=document.querySelector('canvas').getBoundingClientRect();
      const sub=(a,b)=>a.map((x,i)=>x-b[i]), norm=a=>{const n=Math.hypot(...a);return a.map(x=>x/n);}, cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
      const f=norm(sub(d.cameraTarget,d.cameraPosition)),right=norm(cross(f,[0,1,0])),up=cross(right,f),delta=sub(${JSON.stringify(point)},d.cameraPosition),z=dot(delta,f),tan=Math.tan(Math.PI/8);
      return {x:r.left+(dot(delta,right)/(z*tan*r.width/r.height)+1)*r.width/2,y:r.top+(1-dot(delta,up)/(z*tan))*r.height/2};
    })()`);
  }
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Network.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: `${base}?debug=core` });
  if (process.argv.includes('--no-webgl')) {
    await waitFor(() => evaluate("document.querySelector('[data-testid=error]')?.textContent.includes('WebGL')"), 'WebGL error');
    assert.equal(await evaluate("document.querySelectorAll('canvas').length"),0);
    await click('rebuild');
    await waitFor(() => evaluate("document.querySelector('[data-testid=error]')?.textContent.includes('WebGL')"), 'WebGL retry');
    assert.deepEqual(errors,[]);
    await screenshot('no-webgl'); record({ check: 'readable no-WebGL fallback', passed: true });
  } else {
    await waitFor(async () => { const d=await diagnostics(); return d?.status==='running' && d.sceneKind==='navigation' && !d.loading && d.frames>10; },'navigation white model startup');
    let d=await diagnostics(); assert.equal(d.error,''); assert.equal(d.whitebox,true); assert.ok(d.triangles>=1754);
    const licenceUrl=await evaluate("[...document.querySelectorAll('a')].find(a=>a.textContent.includes('MIT 许可全文'))?.href");
    assert.ok(licenceUrl,'third-party asset licence must be accessible from the shipped page');
    const licence=await fetch(licenceUrl); assert.equal(licence.status,200); assert.match(await licence.text(),/Permission is hereby granted/);
    record({check:'asset MIT notice included in runtime distribution',passed:true});
    await screenshot('overview');
    const poses = {overview:[30,25,35],living:[-4,3.5,4],kitchen:[-10,3.5,12],bedroom:[16,3.5,0],roof:[2,38,3.1]};
    for (const [id,position] of Object.entries(poses)) {
      await click(`preset-${id}`);
      await waitFor(async () => { const m=await diagnostics();return !m.transitioning && Math.hypot(...m.cameraPosition.map((x,i)=>x-position[i]))<.03; },`preset ${id}`);
    }
    record({check:'five calibrated test-zone presets',passed:true});
    await click('preset-overview'); await pause(1300);
    const clip=await evaluate("(() => {const r=document.querySelector('canvas').getBoundingClientRect();return {x:r.left,y:r.top,width:r.width,height:r.height,scale:1};})()");
    await setInput('sun-angle',0); await pause(250); const shadowA=await screenshot('sun-0',clip);
    await setInput('sun-angle',180); await pause(250); const shadowB=await screenshot('sun-180',clip);
    assert.notEqual(shadowA,shadowB,'changing sunlight should change the rendered white model/shadows');
    record({check:'real rendered sunlight direction changes',passed:true});

    const orbitBefore=(await diagnostics()).cameraPosition;
    await click('walk'); await waitFor(async () => (await diagnostics()).navigationMode==='walk','enter walk'); await pause(650);
    const start=(await diagnostics()).cameraPosition;
    await holdW(1200);
    const moved=(await diagnostics()).cameraPosition;
    assert.ok(start[2]-moved[2]>2.5 && start[2]-moved[2]<4.5,'W moves along calibrated central walkway');
    assert.ok(Math.abs(start[0]-moved[0])<.03); assert.ok(Math.abs(start[1]-moved[1])<.04);
    const rect=await evaluate("(() => {const r=document.querySelector('canvas').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()");
    const directionBefore=(await diagnostics()).cameraTarget;
    await mouse('mousePressed',rect.x,rect.y,{button:'left',buttons:1,clickCount:1});
    await mouse('mouseMoved',rect.x+120,rect.y-35,{button:'left',buttons:1});
    await mouse('mouseReleased',rect.x+120,rect.y-35,{button:'left',clickCount:1});
    await pause(650);
    assert.notDeepEqual((await diagnostics()).cameraTarget,directionBefore,'drag changes yaw/pitch');
    await key('keyDown','KeyW','w',87); await pause(250); await click('pause');
    const paused=await diagnostics(); await pause(500); assert.equal((await diagnostics()).frames,paused.frames);
    await click('pause'); await pause(750);
    closeVector((await diagnostics()).cameraPosition,paused.cameraPosition,.04);
    await key('keyUp','KeyW','w',87);
    await evaluate("document.querySelector('[data-testid=url]').focus()");
    const beforeTyping=(await diagnostics()).cameraPosition; await holdW(350);
    closeVector((await diagnostics()).cameraPosition,beforeTyping,.04);
    await evaluate("document.querySelector('canvas').focus()");
    await key('keyDown','Escape','Escape',27); await key('keyUp','Escape','Escape',27);
    await waitFor(async () => (await diagnostics()).navigationMode==='orbit','Escape restores Orbit');
    closeVector((await diagnostics()).cameraPosition,orbitBefore,.03);
    record({check:'focused WASD, floor, drag, pause clears keys, typing isolation, Escape',start,moved});

    await setInput('nav-point','test-wall-stop'); await click('walk'); await pause(200);
    await holdW(1700); const againstWall=(await diagnostics()).cameraPosition;
    assert.ok(Math.abs(againstWall[0]-16.7760877146)<.01,'capsule must stop radius .25 before the x=17.02609 wall');
    assert.ok(Math.abs(againstWall[1]-1.86977019)<.02,'must stay on the real floor rather than falling/respawning');
    await holdW(1700); closeVector((await diagnostics()).cameraPosition,againstWall,.01);
    await screenshot('wall-stop');
    await key('keyDown','Escape','Escape',27); await key('keyUp','Escape','Escape',27);
    await waitFor(async () => (await diagnostics()).navigationMode==='orbit','exit wall test');
    record({check:'actual asset wall blocks sustained W without reset',cameraPosition:againstWall,wallX:17.0260887146,radius:.25});

    await setInput('spawn-x',-4); await setInput('spawn-y',100); await setInput('spawn-z',4); await click('set-spawn'); await click('walk');
    await waitFor(async () => !!(await diagnostics()).error,'invalid spawn readable rejection');
    assert.equal((await diagnostics()).navigationMode,'orbit');
    assert.match((await diagnostics()).error,/地面|净空|站立/);
    closeVector((await diagnostics()).cameraPosition,orbitBefore,.03);
    await screenshot('invalid-spawn');
    await click('navigation-fixture'); await waitFor(async () => !(await diagnostics()).loading,'reload navigation');

    await click('fixture'); await waitFor(async () => (await diagnostics()).sceneKind==='blocks' && !(await diagnostics()).loading,'block picking fixture'); await pause(650);
    const point=await project([0,.75,-.4]);
    await mouse('mouseMoved',point.x,point.y,{buttons:0});
    await waitFor(async () => (await diagnostics()).hovered==='Debug_Block_Centre','hover outline');
    await mouse('mousePressed',point.x,point.y,{button:'left',buttons:1,clickCount:1});
    await mouse('mouseReleased',point.x,point.y,{button:'left',clickCount:1});
    await waitFor(async () => (await diagnostics()).selected==='Debug_Block_Centre','click selection');
    await click('focus'); await waitFor(async () => !(await diagnostics()).transitioning,'focus selection'); await pause(650);
    closeVector((await diagnostics()).cameraTarget,[0,.75,-.4],.03);
    await screenshot('selection-focus');
    await mouse('mouseMoved',8,8,{buttons:0});
    await waitFor(async () => (await diagnostics()).hovered===null,'hover leave');
    assert.equal((await diagnostics()).selected,'Debug_Block_Centre');
    record({check:'hover, select, focus, pointer leave',passed:true});

    for (const name of ['parser.glb','parser.obj','parser-ascii.fbx','parser-binary.fbx','parser-embedded.fbx']) {
      await upload(name); await click('frame-model'); await pause(800);
      assert.ok((await diagnostics()).triangles>0); record({check:`real browser import ${name}`,passed:true});
    }
    assert.ok(requests.some((r)=>r.url.startsWith('blob:')||r.url.startsWith('data:')) || (await diagnostics()).source==='parser-embedded.fbx');
    const retained=(await diagnostics()).source;
    for (const name of ['empty.glb','bad.obj','parser-external.fbx']) { await upload(name,false); assert.equal((await diagnostics()).source,retained); }
    await screenshot('bad-file-feedback');
    await upload('parser.obj'); await upload('parser.obj');
    assert.equal(await evaluate("document.querySelector('[data-testid=load-result]').dataset.outcome"),'success');
    record({check:'bad files retain model; same file can reload without unloading',passed:true});

    await click('navigation-fixture'); await waitFor(async () => !(await diagnostics()).loading,'white model restore');
    const resourceSamples=[];
    for(let i=0;i<5;i++) {
      await click('rebuild');
      await waitFor(async () => {const m=await diagnostics();return !m.loading&&m.frames>5&&m.sceneKind==='navigation';},'rebuild');
      await pause(550); const m=await diagnostics();
      assert.equal(await evaluate("document.querySelectorAll('canvas').length"),1); resourceSamples.push(m.geometries);
    }
    assert.ok(Math.max(...resourceSamples)-Math.min(...resourceSamples)<=1,'rebuild GPU geometry count must stay bounded');
    await click('walk'); await click('dispose');
    assert.equal(await evaluate("document.querySelectorAll('canvas').length"),0);
    const disposed=await diagnostics(); await pause(350); assert.equal((await diagnostics()).frames,disposed.frames);
    await click('rebuild'); await waitFor(async () => (await diagnostics()).status==='running'&&!(await diagnostics()).loading,'rebuild after walking disposal');
    record({check:'repeat rebuild and disposal during walk',resourceSamples});

    if(!production) {
      const api=await evaluate(`(async()=>{
        const {HouseViewer}=await import('/src/core/HouseViewer.ts');
        const {collisionWorldUrl,navigationTestPresets,defaultNavigationPoint}=await import('/src/core/debug/navigationFixture.ts');
        const element=document.createElement('div');element.style.cssText='width:400px;height:300px';document.body.append(element);
        const state={activePresetCamera:'overview',selectedObjectName:null};
        const v=new HouseViewer(element,{readState:()=>state});
        try{
          await v.loadUrl(collisionWorldUrl,'glb');
          const config={presets:navigationTestPresets,spawnFeet:defaultNavigationPoint.feet,lookAt:defaultNavigationPoint.lookAt};
          v.configureNavigation(config);v.setNavigationMode('walk');
          await new Promise(r=>setTimeout(r,200));
          if(v.getMetrics().navigationMode!=='walk')throw Error('unconsumed Store preset cancelled newly entered walk');
          v.setNavigationMode('orbit');
          let release;const original=window.fetch;window.fetch=(...args)=>new Promise((resolve,reject)=>{release=()=>{window.fetch=original;original(...args).then(resolve,reject);};});
          let pending;try{pending=v.loadUrl(collisionWorldUrl,'glb');v.setNavigationMode('walk');release();await pending;}finally{window.fetch=original;}
          if(v.getMetrics().navigationMode!=='orbit')throw Error('accepted new model retained stale walk state');
          const result=v.getMetrics();
          const tinyElement=document.createElement('div');tinyElement.style.cssText='width:40px;height:300px';document.body.append(tinyElement);
          const focusErrors=[];const tiny=new HouseViewer(tinyElement,{debug:true,onError:m=>focusErrors.push(m)});
          try {
            await tiny.loadUrl(collisionWorldUrl,'glb');tiny.camera.position.set(-4,6,4);tiny.camera.lookAt(-4,.778,4);
            const r=tiny.canvas.getBoundingClientRect();tiny.canvas.dispatchEvent(new MouseEvent('dblclick',{button:0,clientX:r.left+r.width/2,clientY:r.top+r.height/2,bubbles:true,cancelable:true}));
            if(!focusErrors.some(m=>m.includes('无法聚焦')))throw Error('unframeable double-click must report an error rather than throw from DOM handler');
          }finally{tiny.dispose();tinyElement.remove();}
          return {mode:result.navigationMode,status:result.status,frames:result.frames,focusErrors};
        }finally{v.dispose();element.remove();}
      })()`);
      record({check:'Store preset acknowledgement and async replacement/walk race',api});
    }
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false}); await pause(700);
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
    await screenshot('mobile');
    await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
    await cdp('Page.navigate',{url:base});
    // The default HUD now owns a live viewer plus chart/minimap canvases.
    const walkButton = "document.querySelector('.house-scene-overlay > button')";
    await waitFor(()=>evaluate(`${walkButton}?.offsetWidth > 0`),'villa startup');
    assert.equal(await evaluate("document.querySelectorAll('.house-viewer-canvas').length"),1);
    const pressHud = selector => evaluate(`document.querySelector('${selector}').click()`);
    const checkOrbit = async () => {
      await waitFor(()=>evaluate(`${walkButton}.getAttribute('aria-pressed') === 'false'`),'return to orbit');
      assert.equal(await evaluate(`${walkButton}.innerText`),'漫游 (WASD)');
      assert.equal(await evaluate("document.querySelector('.house-scene-overlay').innerText.includes('漫游中')"),false);
    };
    for (const selector of ['.hud-bottom-bar .is-warn', '.hud-bottom-bar .is-primary']) {
      await evaluate(`${walkButton}.click()`);
      assert.equal(await evaluate(`${walkButton}.getAttribute('aria-pressed')`),'true');
      await pressHud(selector);
      await checkOrbit();
    }
    await pressHud('.hud-bottom-bar button:nth-of-type(4)');
    await pause(450);
    await evaluate(`${walkButton}.click()`);
    await key('keyDown','Escape','Escape',27);
    await key('keyUp','Escape','Escape',27);
    await checkOrbit();
    await pressHud('.hud-bottom-bar .is-warn');
    await pressHud('.hud-bottom-bar .is-warn');
    await checkOrbit();
    assert.equal(await evaluate("document.querySelector('.hud-bottom-bar .is-primary').innerText"),'全景');
    assert.deepEqual(errors,[],'unexpected browser console error or unhandled exception');
    record({check:'responsive layout, villa reset, repeated preset and Escape',passed:true});
  }
  const report={browser:version.Browser,base,findings,warnings,requests};
  await writeFile(join(out,`phase-one-${mode}${process.argv.includes('--no-webgl') ? '-no-webgl' : ''}-results.json`),JSON.stringify(report,null,2));
  console.log(JSON.stringify({browser:version.Browser,base,findings,warnings},null,2));
} finally {
  if(version?.webSocketDebuggerUrl) {
    try {
      const closer=new WebSocket(version.webSocketDebuggerUrl);
      await new Promise((resolve,reject)=>{closer.addEventListener('open',resolve,{once:true});closer.addEventListener('error',reject,{once:true});});
      closer.send(JSON.stringify({id:1,method:'Browser.close'}));await pause(150);closer.close();
    }catch{}
  }
  for(const item of pending.values())clearTimeout(item.timeout);
  socket?.close(); if(chrome.exitCode===null)chrome.kill();
}
