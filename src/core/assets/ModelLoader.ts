import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { parseFbx } from './parseFbx';
import dracoWrapperUrl from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import dracoWasmUrl from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import { ManagedDracoLoader } from './ManagedDracoLoader';
import { disposeModelResources } from './disposeModelResources';

export type ModelFormat = 'glb' | 'obj' | 'fbx';

/** Exclusively owns every scene/resource in the parsed model, not only root. */
export interface LoadedModel {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
  /** Idempotent. Do not dispose resources shared with externally owned assets. */
  dispose(): void;
}

function disposedError(): Error {
  return new Error('ModelLoader has been disposed.');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Validate the binary container before allowing GLTFLoader to interpret it. */
function validateGlb(data: ArrayBuffer): void {
  if (data.byteLength < 20) throw new Error('Expected a single-file GLB 2.0 container (header is truncated).');
  const view = new DataView(data);
  if (view.getUint32(0, true) !== 0x46546c67) {
    throw new Error('Only binary single-file GLB is accepted by parseGlb; use parseModel for OBJ/FBX.');
  }
  if (view.getUint32(4, true) !== 2) throw new Error('Only GLB version 2 is supported.');
  if (view.getUint32(8, true) !== data.byteLength || data.byteLength % 4 !== 0) {
    throw new Error('GLB declared length must match its four-byte-aligned byte length.');
  }
  let offset = 12;
  let json: unknown;
  let hasJson = false;
  let hasBin = false;
  while (offset < data.byteLength) {
    if (offset + 8 > data.byteLength) throw new Error('GLB chunk header is truncated.');
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    if (length % 4 !== 0 || offset + 8 + length > data.byteLength) {
      throw new Error('GLB chunk length is unaligned or exceeds the container.');
    }
    if (offset === 12 && type !== 0x4e4f534a) throw new Error('GLB first chunk must be JSON.');
    if (type === 0x4e4f534a) {
      if (hasJson) throw new Error('GLB contains multiple JSON chunks.');
      hasJson = true;
      json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(data, offset + 8, length))) as unknown;
    } else if (type === 0x004e4942) {
      if (hasBin) throw new Error('GLB contains multiple BIN chunks.');
      hasBin = true;
    }
    offset += 8 + length;
  }
  if (!isRecord(json) || !isRecord(json.asset) || json.asset.version !== '2.0') {
    throw new Error('GLB JSON must declare glTF asset.version 2.0.');
  }
  for (const key of ['buffers', 'images']) {
    const entries = json[key];
    if (entries === undefined) continue;
    if (!Array.isArray(entries)) throw new Error(`GLB ${key} must be an array.`);
    for (const entry of entries) {
      if (!isRecord(entry)) throw new Error(`Invalid GLB ${key} entry.`);
      if (entry.uri !== undefined && (typeof entry.uri !== 'string' || !/^data:/i.test(entry.uri))) {
        throw new Error(`Only self-contained GLB is supported; external ${key} URI is not allowed.`);
      }
    }
  }
}

function ownModel(root: THREE.Object3D, animations: THREE.AnimationClip[], resources: THREE.Object3D[] = []): LoadedModel {
  const group = root instanceof THREE.Group ? root : new THREE.Group().add(root);
  const scenes = [...new Set([group, ...resources])];
  try {
    let renderable = false;
    group.updateWorldMatrix(true, true);
    group.traverse((object) => {
      if (!object.matrixWorld.elements.every(Number.isFinite)) {
        throw new Error('Model contains invalid/non-finite world transforms.');
      }
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return;
      const geometry = object.geometry;
      const positions = geometry.getAttribute('position');
      if (!positions || positions.count === 0) return;
      for (let i = 0; i < positions.count; i += 1) {
        if (!Number.isFinite(positions.getX(i)) || !Number.isFinite(positions.getY(i)) || !Number.isFinite(positions.getZ(i))) {
          throw new Error('Model contains invalid/non-finite vertex coordinates.');
        }
      }
      if (geometry.index) {
        for (let i = 0; i < geometry.index.count; i += 1) {
          if (geometry.index.getX(i) >= positions.count) throw new Error('Model contains an out-of-range vertex index.');
        }
      }
      const count = geometry.index?.count ?? positions.count;
      const minimum = object instanceof THREE.Mesh ? 3 : object instanceof THREE.Line ? 2 : 1;
      if (count >= minimum) renderable = true;
    });
    if (!renderable) throw new Error('Model has no renderable objects (empty or invalid geometry).');
  } catch (error: unknown) {
    disposeModelResources(scenes);
    throw error;
  }
  let disposed = false;
  return {
    root: group,
    animations,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      disposeModelResources(scenes);
    },
  };
}

function ownGlb(gltf: GLTF): LoadedModel {
  if (!gltf.scene) {
    disposeModelResources(gltf.scenes);
    throw new Error('GLB does not contain a default scene that can be loaded as a model.');
  }
  return ownModel(gltf.scene, gltf.animations, gltf.scenes);
}

function normalizeFormat(format: string): ModelFormat {
  const normalized = format.toLowerCase();
  if (normalized === 'glb' || normalized === 'obj' || normalized === 'fbx') return normalized;
  throw new Error(`Unsupported model format: ${format}. Expected glb, obj or fbx.`);
}

function formatFromUrl(url: string): ModelFormat {
  // A synthetic origin supports relative URLs in SSR as well as in the browser.
  const pathname = new URL(url, 'https://model.invalid/').pathname;
  const extension = /\.([^./]+)$/.exec(pathname)?.[1];
  if (!extension) throw new Error('Cannot infer model format from URL pathname; pass an explicit format.');
  return normalizeFormat(extension);
}

function parseObj(data: ArrayBuffer): LoadedModel {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(data).replace(/^\uFEFF/, '');
  if (/^\s*(?:mtllib|usemtl)\b/im.test(text)) {
    throw new Error('OBJ MTL/material sidecar files are not supported. Export a material-free OBJ or a self-contained GLB/FBX.');
  }
  if (!/^\s*v\s+/m.test(text) || !/^\s*(?:f|l|p)\s+/m.test(text)) {
    throw new Error('OBJ has no renderable objects; expected vertices and faces/lines/points.');
  }
  return ownModel(new OBJLoader().parse(text), []);
}

/**
 * Self-contained GLB/OBJ/FBX. GLB supports local Draco, not KTX2/Meshopt.
 * OBJ is material-free only (mtllib AND usemtl reject, never silently ignored).
 * FBX permits no textures or embedded browser-decodable textures; external files
 * reject without network requests. No MTL/FBX dependency discovery in URL mode.
 * Draco requires WASM, workers and CSP blob-worker permission. A LoadedModel owns
 * its resources; loader.dispose() cancels pending work, not returned models.
 */
export class ModelLoader {
  private readonly draco: ManagedDracoLoader;
  private readonly loader: GLTFLoader;
  private readonly fetches = new Set<AbortController>();
  private readonly pending = new Set<(reason: unknown) => void>();
  private disposed = false;

  constructor() {
    const decoderManager = new THREE.LoadingManager();
    // Explicit ?url imports let Vite emit both files with the configured base.
    decoderManager.setURLModifier((url) => {
      if (url === 'draco_wasm_wrapper.js') return dracoWrapperUrl;
      if (url === 'draco_decoder.wasm') return dracoWasmUrl;
      throw new Error(`Unexpected Draco decoder resource: ${url}`);
    });
    this.draco = new ManagedDracoLoader(decoderManager);
    this.draco.setDecoderPath({ js: 'draco_wasm_wrapper.js', wasm: 'draco_decoder.wasm' });
    // r187 的显式 js/wasm 路径已要求 WebAssembly；不调用已弃用的 setDecoderConfig。
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      if (/^(data:|blob:)/i.test(url)) return url;
      throw new Error(`Only self-contained GLB resources are supported: ${url}`);
    });
    this.loader = new GLTFLoader(manager).setDRACOLoader(this.draco);
  }

  async loadUrl(url: string, signal?: AbortSignal, format?: ModelFormat): Promise<LoadedModel> {
    if (this.disposed) throw disposedError();
    signal?.throwIfAborted();
    const selectedFormat = format === undefined ? formatFromUrl(url) : normalizeFormat(format);
    const controller = new AbortController();
    const onAbort = (): void => { controller.abort(signal?.reason); };
    signal?.addEventListener('abort', onAbort, { once: true });
    this.fetches.add(controller);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Model fetch failed: HTTP ${response.status} ${response.statusText} (${url})`);
      const data = await response.arrayBuffer();
      controller.signal.throwIfAborted();
      // No relative external resources are accepted, including after redirects.
      return await this.parse(data, selectedFormat, '', controller.signal);
    } finally {
      this.fetches.delete(controller);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  async parseGlb(data: ArrayBuffer, resourceBase = ''): Promise<LoadedModel> {
    return this.parse(data, 'glb', resourceBase);
  }

  async parseModel(data: ArrayBuffer, format: ModelFormat): Promise<LoadedModel> {
    return this.parse(data, normalizeFormat(format), '');
  }

  private async parse(data: ArrayBuffer, format: ModelFormat, resourceBase: string, signal?: AbortSignal): Promise<LoadedModel> {
    if (this.disposed) throw disposedError();
    signal?.throwIfAborted();
    if (!data.byteLength) throw new Error(`${format.toUpperCase()} model data is empty.`);
    if (format === 'glb') validateGlb(data);
    return new Promise<LoadedModel>((resolve, reject) => {
      let settled = false;
      const cleanup = (): void => {
        this.pending.delete(cancel);
        signal?.removeEventListener('abort', onAbort);
      };
      const cancel = (reason: unknown): void => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason);
      };
      const onAbort = (): void => { cancel(signal?.reason ?? new DOMException('Aborted', 'AbortError')); };
      this.pending.add(cancel);
      signal?.addEventListener('abort', onAbort, { once: true });
      // The underlying parser is not abortable. Always observe its eventual result
      // and release ALL scenes if cancellation/disposal won the race.
      // Defer even synchronous OBJ/FBX parsers so disposal right after parseModel
      // wins consistently. Already-started parsers are still fully observed.
      const work = Promise.resolve().then(async (): Promise<LoadedModel> => {
        if (settled || this.disposed || signal?.aborted) throw this.disposed ? disposedError() : signal?.reason;
        if (format === 'glb') return ownGlb(await this.loader.parseAsync(data, resourceBase));
        if (format === 'obj') return parseObj(data);
        const fbx = await parseFbx(data);
        return ownModel(fbx.root, fbx.root.animations, [fbx.resources]);
      });
      void work.then((model) => {
        if (settled || this.disposed || signal?.aborted) {
          try {
            model.dispose();
          } catch (error: unknown) {
            // Cleanup errors after cancellation have no caller left to reject.
            // Report them rather than silently creating an unhandled rejection.
            console.error('Failed to release a cancelled model result.', error);
          }
          if (!settled) cancel(this.disposed ? disposedError() : signal?.reason);
          return;
        }
        settled = true;
        cleanup();
        resolve(model);
      }).catch((error: unknown) => {
        // Also observe errors in result ownership/validation, not only parsing.
        cancel(error);
      });
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const error = disposedError();
    for (const controller of this.fetches) controller.abort(error);
    this.fetches.clear();
    for (const cancel of [...this.pending]) cancel(error);
    this.draco.dispose();
  }
}
