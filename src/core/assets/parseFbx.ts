import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { disposeModelResources } from './disposeModelResources';

/** Count declared textures, including ones FBXLoader would silently replace by placeholders. */
function textureCount(data: ArrayBuffer): number {
  const bytes = new Uint8Array(data);
  const signature = new TextDecoder().decode(bytes.subarray(0, 23));
  if (!signature.startsWith('Kaydara FBX Binary  \0')) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!/FBXVersion:\s*7\d{3}\b/.test(text)) throw new Error('Expected FBX 7.x ASCII or binary data.');
    return [...text.matchAll(/^\s*Texture:\s*\d+\s*,/gm)].length;
  }
  if (bytes.length < 27) throw new Error('FBX binary header is truncated.');
  const view = new DataView(data);
  const wide = view.getUint32(23, true) >= 7500;
  const header = wide ? 25 : 13;
  const numberAt = (offset: number): number => {
    const value = wide ? Number(view.getBigUint64(offset, true)) : view.getUint32(offset, true);
    if (!Number.isSafeInteger(value)) throw new Error('FBX node offset is out of range.');
    return value;
  };
  let count = 0;
  const visit = (start: number, limit: number): void => {
    let offset = start;
    while (offset + header <= limit) {
      const end = numberAt(offset);
      if (end === 0) return;
      const propertiesLength = numberAt(offset + (wide ? 16 : 8));
      const nameLength = view.getUint8(offset + header - 1);
      const nameStart = offset + header;
      const children = nameStart + nameLength + propertiesLength;
      if (end <= offset || end > limit || children > end) throw new Error('FBX node length is invalid.');
      const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLength));
      if (name === 'Texture') count += 1;
      visit(children, end);
      offset = end;
    }
  };
  visit(27, bytes.length);
  return count;
}

export interface ParsedFbx {
  root: THREE.Group;
  /** Includes textures that are declared but not connected to a material. */
  resources: THREE.Group;
}

/**
 * r187 FBXLoader.parse is synchronous but image decoding is not. This adapter
 * waits for every image, observes synchronous loader throws + manager errors,
 * and never permits a network/sidecar request. No global manager is modified.
 */
export async function parseFbx(data: ArrayBuffer): Promise<ParsedFbx> {
  const expectedTextures = textureCount(data);
  const manager = new THREE.LoadingManager();
  const textures: THREE.Texture[] = [];
  const waits: Promise<void>[] = [];
  const errors: unknown[] = [];
  const blobs = new Set<string>();
  let root: THREE.Group | undefined;
  manager.setURLModifier((url) => {
    if (!/^data:/i.test(url) && !blobs.has(url)) throw new Error(`FBX external textures/sidecar files are not supported: ${url}. Embed textures before exporting.`);
    return url;
  });
  manager.onError = (url): void => { errors.push(new Error(`FBX embedded texture failed: ${url}`)); };

  class EmbeddedTextureLoader extends THREE.TextureLoader {
    override load(
      url: string,
      onLoad?: (texture: THREE.Texture<HTMLImageElement>) => void,
      onProgress?: (event: ProgressEvent) => void,
      onError?: (error: unknown) => void,
    ): THREE.Texture<HTMLImageElement> {
      // Validate before touching the DOM/ImageLoader (also deterministic in SSR).
      manager.resolveURL(url);
      const texture = new THREE.Texture<HTMLImageElement>();
      textures.push(texture);
      let finish: () => void = () => {};
      // These promises only resolve: errors are collected, never left unobserved.
      waits.push(new Promise<void>((resolve) => { finish = resolve; }));
      try {
        new THREE.ImageLoader(manager).setCrossOrigin(this.crossOrigin).load(url, (image) => {
          try {
            texture.image = image;
            texture.needsUpdate = true;
            onLoad?.(texture);
          } catch (error: unknown) { errors.push(error); }
          finally { finish(); }
        }, onProgress, (error) => {
          errors.push(new Error('FBX embedded texture could not be decoded.', { cause: error }));
          try { onError?.(error); } catch (callbackError: unknown) { errors.push(callbackError); }
          finally { finish(); }
        });
      } catch (error: unknown) {
        errors.push(error);
        finish();
        throw error;
      }
      return texture;
    }
  }
  manager.addHandler(/.*/, new EmbeddedTextureLoader(manager));
  // FBXLoader r187 creates blob URLs synchronously, even for unused Videos. Scope
  // this hook to its synchronous parse (no await), restore in finally, and revoke
  // ALL generated URLs after images settle. Tracking only requested URLs leaks
  // orphan embedded Video blobs. JS run-to-completion prevents concurrent parses
  // from overlapping this critical section; nested calls restore the prior hook.
  const createObjectURL = URL.createObjectURL;
  const resources = new THREE.Group();
  const holder = new THREE.ShaderMaterial({ uniforms: { ownedTextures: { value: textures } } });
  Object.assign(resources, { material: holder });
  try {
    try {
      URL.createObjectURL = (blob: Blob): string => {
        const url = createObjectURL.call(URL, blob);
        blobs.add(url);
        return url;
      };
      root = new FBXLoader(manager).parse(data, '');
      if (textures.length !== expectedTextures) {
        throw new Error('FBX contains a missing/unsupported embedded texture; external files and placeholder textures are not supported.');
      }
    } catch (error: unknown) { errors.push(error); }
    finally { URL.createObjectURL = createObjectURL; }
    await Promise.all(waits);
    if (errors.length) throw new AggregateError(errors, `FBX parse/texture failure: ${errors.map(String).join('; ')}`);
    if (!root) throw new Error('FBX parser did not return a model.');
    return { root, resources };
  } catch (error: unknown) {
    disposeModelResources(root ? [root, resources] : [resources]);
    throw error;
  } finally {
    for (const url of blobs) URL.revokeObjectURL(url);
  }
}
