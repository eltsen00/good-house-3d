import * as THREE from 'three';

/**
 * Ownership boundary: these scenes and ALL their resources belong exclusively to
 * one LoadedModel. Do not insert externally owned/shared resources into them, or
 * share their resources with another model. Clone externally owned assets first.
 * Sharing geometry/material/texture between nodes within this model is supported.
 */
export function disposeModelResources(scenes: readonly THREE.Object3D[]): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();
  const bitmaps = new Set<ImageBitmap>();
  const visited = new Set<object>();

  const findTextures = (value: unknown): void => {
    if (value instanceof THREE.Texture) {
      textures.add(value);
      return;
    }
    if (value === null || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);
    if (Array.isArray(value)) {
      for (const entry of value) findTextures(entry);
    } else if (Object.getPrototypeOf(value) === Object.prototype) {
      for (const entry of Object.values(value)) findTextures(entry);
    }
  };

  for (const scene of scenes) {
    scene.traverse((object) => {
      const renderable = object as THREE.Mesh;
      if (renderable.geometry instanceof THREE.BufferGeometry) geometries.add(renderable.geometry);
      if (Array.isArray(renderable.material)) {
        for (const material of renderable.material) materials.add(material);
      } else if (renderable.material instanceof THREE.Material) {
        materials.add(renderable.material);
      }
      if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
      if (object instanceof THREE.Scene) {
        findTextures(object.background);
        findTextures(object.environment);
      }
    });
  }
  for (const material of materials) {
    for (const value of Object.values(material)) findTextures(value);
  }
  for (const skeleton of skeletons) {
    if (skeleton.boneTexture) textures.add(skeleton.boneTexture);
    // Dispose shared bone textures exactly once, in the texture pass below.
    skeleton.boneTexture = null;
  }
  const findBitmaps = (value: unknown): void => {
    if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) bitmaps.add(value);
    else if (Array.isArray(value)) for (const item of value) findBitmaps(item);
  };
  for (const texture of textures) findBitmaps(texture.source.data);

  // Cleanup all resources even if a consumer's dispose event listener throws.
  const errors: unknown[] = [];
  const attempt = (action: () => void): void => {
    try { action(); } catch (error: unknown) { errors.push(error); }
  };
  for (const scene of scenes) attempt(() => { scene.removeFromParent(); });
  for (const geometry of geometries) attempt(() => { geometry.dispose(); });
  for (const material of materials) attempt(() => { material.dispose(); });
  for (const skeleton of skeletons) attempt(() => { skeleton.dispose(); });
  for (const texture of textures) attempt(() => { texture.dispose(); });
  for (const bitmap of bitmaps) attempt(() => { bitmap.close(); });
  if (errors.length) throw new AggregateError(errors, 'Failed to dispose some model resources.');
}
