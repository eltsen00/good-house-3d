import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const server = await createServer({
  root, configFile: false, appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
after(async () => { await server.close(); });
const { ModelLoader } = await server.ssrLoadModule('/src/core/assets/ModelLoader.ts');
const { createFixtureGlb } = await server.ssrLoadModule('/src/core/debug/createFixtureGlb.ts');
const bytes = (text) => new TextEncoder().encode(text).buffer;
const obj = bytes('o Triangle\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');

// Original, generated-in-memory ASCII FBX 7.4 technical fixture (not a third-party
// house asset). Tabs are FBX's node nesting syntax. This is parsed by the REAL
// FBXLoader, not a mock; no downloaded fixtures, asset files, or licences needed.
function asciiFbx({ texture = false, embedded = false, placeholder = false, empty = false } = {}) {
  return bytes(`; FBX 7.4.0 project-owned minimal triangle fixture
FBXHeaderExtension:  {
\tFBXHeaderVersion: 1003
\tFBXVersion: 7400
}
Objects:  {
${empty ? '' : `\tGeometry: 1, "Geometry::Triangle", "Mesh" {
\t\tVertices: *9 {
\t\t\ta: 0,0,0,1,0,0,0,1,0
\t\t}
\t\tPolygonVertexIndex: *3 {
\t\t\ta: 0,1,-3
\t\t}
\t}
\tModel: 2, "Model::Triangle", "Mesh" {
\t\tVersion: 232
\t\tProperties70:  {
\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",0,0,0
\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0
\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1
\t\t}
\t}`}
${texture ? `\tVideo: 3, "Video::Image", "Clip" {
\t\tFilename: "missing.png"
\t\tRelativeFilename: "missing.png"
${embedded ? '\t\tContent: ,\n\t\t "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII="' : ''}
\t}
\tTexture: 4, "Texture::Image", "" {
\t\tFileName: "missing.png"
\t}` : ''}
}
Connections:  {
\tC: "OO",1,2
\tC: "OO",2,0
${texture ? `\tC: "OO",4,2\n${placeholder ? '' : '\tC: "OO",3,4'}` : ''}
}
`);
}

// Original binary FBX 7.4 equivalent, including optional raw embedded Video.
// It also exercises r187's blob-URL path, unlike ASCII's base64 data-URI path.
function binaryFbx({ embedded = false, orphan = false } = {}) {
  const property = (value) => {
    let tag; let body;
    if (typeof value === 'string') { tag = 'S'; const data = Buffer.from(value); body = Buffer.alloc(4 + data.length); body.writeUInt32LE(data.length); data.copy(body, 4); }
    else if (typeof value === 'bigint') { tag = 'L'; body = Buffer.alloc(8); body.writeBigInt64LE(value); }
    else if (ArrayBuffer.isView(value) && !(value instanceof Uint8Array)) {
      tag = value instanceof Int32Array ? 'i' : 'd';
      const data = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
      body = Buffer.alloc(12 + data.length); body.writeUInt32LE(value.length, 0); body.writeUInt32LE(data.length, 8); data.copy(body, 12);
    } else if (value instanceof Uint8Array) { tag = 'R'; body = Buffer.alloc(4 + value.length); body.writeUInt32LE(value.length); Buffer.from(value).copy(body, 4); }
    else { tag = 'I'; body = Buffer.alloc(4); body.writeInt32LE(value); }
    return Buffer.concat([Buffer.from(tag), body]);
  };
  const node = (name, props = [], children = []) => ({ name, props, children });
  const encodeNode = (node, offset) => {
    const name = Buffer.from(node.name); const props = Buffer.concat(node.props.map(property));
    let next = offset + 13 + name.length + props.length;
    const children = node.children.map((child) => { const encoded = encodeNode(child, next); next += encoded.length; return encoded; });
    if (children.length) { children.push(Buffer.alloc(13)); next += 13; }
    const header = Buffer.alloc(13); header.writeUInt32LE(next); header.writeUInt32LE(node.props.length, 4);
    header.writeUInt32LE(props.length, 8); header.writeUInt8(name.length, 12);
    return Buffer.concat([header, name, props, ...children]);
  };
  const objects = [
    node('Geometry', [1n, 'Geometry::Triangle', 'Mesh'], [
      node('Vertices', [new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0])]),
      node('PolygonVertexIndex', [new Int32Array([0, 1, -3])]),
    ]),
    node('Model', [2n, 'Model::Triangle', 'Mesh']),
  ];
  const connections = [node('C', ['OO', 1n, 2n]), node('C', ['OO', 2n, 0n])];
  if (embedded) {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=', 'base64');
    objects.push(node('Video', [3n, 'Video::Image', 'Clip'], [node('Filename', ['embedded.png']), node('RelativeFilename', ['embedded.png']), node('Content', [png])]));
    if (!orphan) {
      objects.push(node('Texture', [4n, 'Texture::Image', ''], [node('FileName', ['embedded.png'])]));
      connections.push(node('C', ['OO', 3n, 4n]), node('C', ['OO', 4n, 2n]));
    }
  }
  const header = Buffer.alloc(27); header.write('Kaydara FBX Binary  \0\x1a\0', 'binary'); header.writeUInt32LE(7400, 23);
  let offset = 27;
  const nodes = [node('Objects', [], objects), node('Connections', [], connections)].map((entry) => {
    const encoded = encodeNode(entry, offset); offset += encoded.length; return encoded;
  });
  const result = Buffer.concat([header, ...nodes, Buffer.alloc(176)]);
  return result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength);
}

function resourcesOf(model) {
  let mesh;
  model.root.traverse((node) => { if (node.isMesh && !mesh) mesh = node; });
  assert.ok(mesh);
  return mesh;
}

test('OBJ UTF-8 triangle, Group root, white material, no animation, idempotent ownership', async () => {
  const loader = new ModelLoader();
  const model = await loader.parseModel(obj, 'obj');
  try {
    assert.ok(model.root instanceof THREE.Group);
    assert.deepEqual(model.animations, []);
    const mesh = resourcesOf(model);
    assert.equal(mesh.geometry.getAttribute('position').count, 3);
    assert.equal(mesh.material.color.getHex(), 0xffffff);
    // Sharing WITHIN this model is supported and must be deduplicated.
    model.root.add(new THREE.Mesh(mesh.geometry, mesh.material));
    let geometries = 0; let materials = 0;
    mesh.geometry.addEventListener('dispose', () => geometries++);
    mesh.material.addEventListener('dispose', () => materials++);
    loader.dispose(); // Already-returned models remain caller-owned.
    assert.equal(geometries, 0);
    model.dispose(); model.dispose();
    assert.equal(geometries, 1); assert.equal(materials, 1);
  } finally { model.dispose(); loader.dispose(); }
});

test('empty/wrong/vertex-only OBJ, malformed UTF-8 and all MTL references reject', async () => {
  const loader = new ModelLoader();
  try {
    for (const input of ['', '# comment', 'arbitrary text', 'v 0 0 0\n', 'v 0 0 0\nf 1 2 3\n']) {
      await assert.rejects(loader.parseModel(bytes(input), 'obj'), /empty|renderable|invalid|finite|OBJ/i);
    }
    await assert.rejects(loader.parseModel(new Uint8Array([0xff]).buffer, 'obj'));
    for (const directive of ['mtllib missing.mtl', 'usemtl Painted']) {
      await assert.rejects(loader.parseModel(bytes(`${directive}\n${new TextDecoder().decode(obj)}`), 'obj'), /sidecar|MTL/);
    }
    await assert.rejects(loader.parseModel(obj, 'stl'), /Unsupported model format/);
    await assert.rejects(loader.parseModel(obj, 'fbx'), /FBX/);
    await assert.rejects(loader.parseModel(obj, 'glb'), /GLB/);
  } finally { loader.dispose(); }
});

test('real generated ASCII FBX 7.4 triangle parses; empty FBX and invalid input reject', async () => {
  const loader = new ModelLoader();
  try {
    const model = await loader.parseModel(asciiFbx(), 'fbx');
    assert.ok(model.root instanceof THREE.Group);
    assert.equal(resourcesOf(model).geometry.getAttribute('position').count, 3);
    assert.deepEqual(model.animations, []);
    let disposed = 0;
    resourcesOf(model).geometry.addEventListener('dispose', () => disposed++);
    model.dispose(); model.dispose(); assert.equal(disposed, 1);
    await assert.rejects(loader.parseModel(asciiFbx({ empty: true }), 'fbx'), /renderable/);
    await assert.rejects(loader.parseModel(bytes('not FBX'), 'fbx'), /FBX/);
    await assert.rejects(loader.parseModel(new ArrayBuffer(0), 'fbx'), /empty/);
  } finally { loader.dispose(); }
});

test('real generated binary FBX 7.4, embedded/orphan blob URLs revoke and global hook restores', async () => {
  const loader = new ModelLoader();
  const load = THREE.ImageLoader.prototype.load;
  const create = URL.createObjectURL; const revoke = URL.revokeObjectURL;
  const created = []; const revoked = [];
  URL.createObjectURL = (blob) => { const url = create.call(URL, blob); created.push(url); return url; };
  const trackedCreate = URL.createObjectURL;
  URL.revokeObjectURL = (url) => { revoked.push(url); revoke.call(URL, url); };
  THREE.ImageLoader.prototype.load = function (url, onLoad) {
    assert.match(url, /^blob:/); queueMicrotask(() => onLoad({ width: 1, height: 1 })); return {};
  };
  try {
    for (const options of [{}, { embedded: true }, { embedded: true, orphan: true }]) {
      const model = await loader.parseModel(binaryFbx(options), 'fbx');
      assert.equal(resourcesOf(model).geometry.getAttribute('position').count, 3);
      model.dispose(); assert.equal(URL.createObjectURL, trackedCreate);
    }
    assert.equal(created.length, 2); assert.deepEqual(revoked, created);
    const truncated = binaryFbx().slice(0, 45);
    await assert.rejects(loader.parseModel(truncated, 'fbx'), /FBX/);
    assert.equal(URL.createObjectURL, trackedCreate);
  } finally {
    URL.createObjectURL = create; URL.revokeObjectURL = revoke;
    THREE.ImageLoader.prototype.load = load; loader.dispose();
  }
});

test('URL inference uses pathname, case-insensitive extension; explicit format preserves endpoint URLs', async () => {
  const loader = new ModelLoader(); const original = globalThis.fetch;
  const fixtures = [obj, asciiFbx(), createFixtureGlb(), obj, obj]; let index = 0;
  globalThis.fetch = async () => new Response(fixtures[index++], { status: 200 });
  try {
    for (const [url, format] of [
      ['https://test.invalid/Model.OBJ?token=x.fbx#x.glb'],
      ['/Model.FBX?download=triangle.obj'], ['./MODEL.GLB?x=obj'],
      ['/asset-endpoint?name=model', 'obj'], ['/triangle.obj', 'OBJ'],
    ]) {
      const model = await loader.loadUrl(url, undefined, format);
      assert.ok(model.root instanceof THREE.Group); model.dispose();
    }
    assert.equal(index, 5);
    await assert.rejects(loader.loadUrl('/no-extension'), /infer/);
    await assert.rejects(loader.loadUrl('/file.stl'), /Unsupported/);
    const upper = await loader.parseModel(obj, 'OBJ'); upper.dispose();
  } finally { globalThis.fetch = original; loader.dispose(); }
});

test('FBX missing external files reject before ImageLoader, no fetch or silent placeholders', async () => {
  const loader = new ModelLoader(); const load = THREE.ImageLoader.prototype.load;
  let images = 0;
  THREE.ImageLoader.prototype.load = function () { images++; throw new Error('must not reach image loader'); };
  try {
    await assert.rejects(loader.parseModel(asciiFbx({ texture: true }), 'fbx'), /external textures|sidecar/);
    await assert.rejects(loader.parseModel(asciiFbx({ texture: true, placeholder: true }), 'fbx'), /placeholder|missing/);
    assert.equal(images, 0);
  } finally { THREE.ImageLoader.prototype.load = load; loader.dispose(); }
});

test('FBX waits for embedded image and owns unconnected texture, retains animations', async () => {
  const loader = new ModelLoader(); const load = THREE.ImageLoader.prototype.load;
  const parse = FBXLoader.prototype.parse;
  const clip = new THREE.AnimationClip('Retained', 1, []);
  let complete; let texture;
  FBXLoader.prototype.parse = function (...args) {
    const group = parse.apply(this, args);
    group.animations.push(clip);
    return group;
  };
  THREE.ImageLoader.prototype.load = function (url, onLoad) {
    assert.match(url, /^data:image\/png/);
    complete = () => onLoad({ width: 1, height: 1 });
    return {};
  };
  // Observe owned unused texture through its dispose event, without changing its lifecycle.
  const textureDispose = THREE.Texture.prototype.dispose;
  let disposals = 0;
  THREE.Texture.prototype.dispose = function () { texture = this; disposals++; return textureDispose.call(this); };
  try {
    let settled = false;
    const pending = loader.parseModel(asciiFbx({ texture: true, embedded: true }), 'fbx');
    void pending.then(() => { settled = true; });
    await Promise.resolve(); await Promise.resolve();
    assert.equal(settled, false); assert.equal(typeof complete, 'function');
    complete(); const model = await pending;
    assert.deepEqual(model.animations, [clip]);
    model.dispose(); model.dispose();
    assert.equal(disposals, 1); assert.ok(texture.image);
  } finally {
    THREE.ImageLoader.prototype.load = load; FBXLoader.prototype.parse = parse;
    THREE.Texture.prototype.dispose = textureDispose; loader.dispose();
  }
});

test('FBX synchronous image exceptions and asynchronous manager/decode errors reject (observed)', async () => {
  const load = THREE.ImageLoader.prototype.load;
  try {
    for (const kind of ['sync', 'decode', 'manager']) {
      const loader = new ModelLoader();
      THREE.ImageLoader.prototype.load = function (url, onLoad, _progress, onError) {
        if (kind === 'sync') throw new Error('synchronous image failure');
        queueMicrotask(() => {
          if (kind === 'decode') onError(new Error('bad embedded image'));
          else { this.manager.itemError(url); onLoad({ width: 1, height: 1 }); }
        });
        return {};
      };
      await assert.rejects(loader.parseModel(asciiFbx({ texture: true, embedded: true }), 'fbx'), /failure|failed|decoded/);
      loader.dispose();
    }
  } finally { THREE.ImageLoader.prototype.load = load; }
});

test('dispose during synchronous OBJ parse releases late shared resources once', async () => {
  const loader = new ModelLoader(); const parse = OBJLoader.prototype.parse;
  let geometryDisposals = 0; let materialDisposals = 0;
  OBJLoader.prototype.parse = function (text) {
    const group = parse.call(this, text); const mesh = group.children[0];
    group.add(new THREE.Mesh(mesh.geometry, mesh.material));
    mesh.geometry.addEventListener('dispose', () => geometryDisposals++);
    mesh.material.addEventListener('dispose', () => materialDisposals++);
    loader.dispose();
    return group;
  };
  try {
    await assert.rejects(loader.parseModel(obj, 'obj'), /disposed/);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(geometryDisposals, 1); assert.equal(materialDisposals, 1);
  } finally { OBJLoader.prototype.parse = parse; loader.dispose(); }
});

test('FBX abort while image pending rejects promptly and disposes late geometry/texture', async () => {
  const loader = new ModelLoader(); const load = THREE.ImageLoader.prototype.load;
  const parse = FBXLoader.prototype.parse; const originalFetch = globalThis.fetch;
  const textureDispose = THREE.Texture.prototype.dispose;
  let complete; let started;
  const ready = new Promise((resolve) => { started = resolve; });
  let geometries = 0; let textures = 0;
  THREE.ImageLoader.prototype.load = function (_url, onLoad) { complete = () => onLoad({ width: 1, height: 1 }); started(); return {}; };
  FBXLoader.prototype.parse = function (...args) {
    const group = parse.apply(this, args);
    group.children.find((node) => node.isMesh).geometry.addEventListener('dispose', () => geometries++);
    return group;
  };
  THREE.Texture.prototype.dispose = function () { textures++; return textureDispose.call(this); };
  globalThis.fetch = async () => new Response(asciiFbx({ texture: true, embedded: true }));
  try {
    const controller = new AbortController();
    const pending = loader.loadUrl('/test.fbx', controller.signal);
    await ready; controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(geometries, 0); complete();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(geometries, 1); assert.equal(textures, 1);
  } finally {
    THREE.ImageLoader.prototype.load = load; FBXLoader.prototype.parse = parse;
    THREE.Texture.prototype.dispose = textureDispose; globalThis.fetch = originalFetch; loader.dispose();
  }
});

test('FBX dispose after parsing starts releases late image and model exactly once', async () => {
  const loader = new ModelLoader(); const load = THREE.ImageLoader.prototype.load;
  const parse = FBXLoader.prototype.parse; const textureDispose = THREE.Texture.prototype.dispose;
  let complete; let geometries = 0; let textures = 0;
  THREE.ImageLoader.prototype.load = function (_url, onLoad) { complete = () => onLoad({ width: 1, height: 1 }); return {}; };
  FBXLoader.prototype.parse = function (...args) {
    const group = parse.apply(this, args);
    group.children.find((node) => node.isMesh).geometry.addEventListener('dispose', () => geometries++);
    return group;
  };
  THREE.Texture.prototype.dispose = function () { textures++; return textureDispose.call(this); };
  try {
    const pending = loader.parseModel(asciiFbx({ texture: true, embedded: true }), 'fbx');
    await Promise.resolve(); assert.equal(typeof complete, 'function');
    loader.dispose(); await assert.rejects(pending, /disposed/);
    complete(); await new Promise((resolve) => setImmediate(resolve));
    assert.equal(geometries, 1); assert.equal(textures, 1);
  } finally {
    THREE.ImageLoader.prototype.load = load; FBXLoader.prototype.parse = parse;
    THREE.Texture.prototype.dispose = textureDispose; loader.dispose();
  }
});

test('GLB late parser result still releases all scenes and shared resources after disposal', async () => {
  const loader = new ModelLoader(); const parseAsync = GLTFLoader.prototype.parseAsync;
  let finish;
  GLTFLoader.prototype.parseAsync = () => new Promise((resolve) => { finish = resolve; });
  const scene = new THREE.Group(); const otherScene = new THREE.Group();
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const material = new THREE.MeshBasicMaterial();
  scene.add(new THREE.Mesh(geometry, material)); otherScene.add(new THREE.Mesh(geometry, material));
  let geometries = 0; let materials = 0;
  geometry.addEventListener('dispose', () => geometries++); material.addEventListener('dispose', () => materials++);
  try {
    const pending = loader.parseGlb(createFixtureGlb());
    await Promise.resolve(); assert.equal(typeof finish, 'function');
    loader.dispose(); await assert.rejects(pending, /disposed/);
    finish({ scene, scenes: [scene, otherScene], animations: [] });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(geometries, 1); assert.equal(materials, 1);
  } finally { GLTFLoader.prototype.parseAsync = parseAsync; loader.dispose(); }
});

test('valid vertices with non-finite world transforms reject for OBJ, FBX and GLB and release resources', async () => {
  const originalObj = OBJLoader.prototype.parse; const originalFbx = FBXLoader.prototype.parse;
  const originalGlb = GLTFLoader.prototype.parseAsync;
  let geometries = 0;
  const corrupt = (root) => {
    let tracked;
    root.traverse((node) => {
      if (node.geometry && !tracked) { tracked = node.geometry; tracked.addEventListener('dispose', () => geometries++); }
    });
    root.position.x = Infinity;
    return root;
  };
  OBJLoader.prototype.parse = function (...args) { return corrupt(originalObj.apply(this, args)); };
  FBXLoader.prototype.parse = function (...args) { return corrupt(originalFbx.apply(this, args)); };
  GLTFLoader.prototype.parseAsync = async function (...args) { const gltf = await originalGlb.apply(this, args); corrupt(gltf.scene); return gltf; };
  try {
    for (const [format, fixture] of [['obj', obj], ['fbx', asciiFbx()], ['glb', createFixtureGlb()]]) {
      const loader = new ModelLoader();
      try { await assert.rejects(loader.parseModel(fixture, format), /non-finite world transforms/); }
      finally { loader.dispose(); }
    }
    assert.equal(geometries, 3);
  } finally {
    OBJLoader.prototype.parse = originalObj; FBXLoader.prototype.parse = originalFbx;
    GLTFLoader.prototype.parseAsync = originalGlb;
  }
});

test('real FBX transform data containing Infinity reject instead of poisoning viewer bounds', async () => {
  const fixture = new TextDecoder().decode(asciiFbx()).replace('"A",0,0,0', '"A",Infinity,0,0');
  const loader = new ModelLoader();
  try { await assert.rejects(loader.parseModel(bytes(fixture), 'fbx'), /non-finite world transforms/); }
  finally { loader.dispose(); }
});

test('all formats: immediate loader disposal rejects and disposed loader refuses reuse', async () => {
  for (const [format, fixture] of [['obj', obj], ['fbx', asciiFbx()], ['glb', createFixtureGlb()]]) {
    const loader = new ModelLoader(); const pending = loader.parseModel(fixture, format);
    loader.dispose(); loader.dispose(); await assert.rejects(pending, /disposed/);
    await assert.rejects(loader.parseModel(fixture, format), /disposed/);
  }
});
