import type { CameraPresets } from '../camera/CameraRig';
import collisionWorldUrl from './fixtures/collision-world.glb?url';
import collisionWorldLicenseUrl from './fixtures/collision-world.LICENSE.txt?url&no-inline';
import { collisionWorldFixtureMetadata as metadata } from './fixtureMetadata';

export { collisionWorldUrl, collisionWorldLicenseUrl };
export const navigationFixtureLabel = metadata.label;

/** Existing public camera IDs are mapped to test zones, NOT asserted to be real rooms. */
export const navigationTestPresets: CameraPresets = {
  overview: { position: [30, 25, 35], target: [2, 0.8, 3] },
  living: { position: [-4, 3.5, 4], target: [-4, 1.4, -2] },
  kitchen: { position: [-10, 3.5, 12], target: [-10, 1.0, 16] },
  bedroom: { position: [16, 3.5, 0], target: [16, 0.9, -6] },
  roof: { position: [2, 38, 3.1], target: [2, 0, 3] },
};
export const navigationTestPresetLabels = {
  overview: '全景', living: '中央高台', kitchen: '西侧平台', bedroom: '东侧通道', roof: '俯视',
} as const;
export const navigationPoints = [...metadata.viewpoints.map((point) => ({
  id: point.id,
  label: point.label.replace('测试视点：', ''),
  feet: [point.position[0], point.floorY + 0.02, point.position[2]] as readonly [number, number, number],
  lookAt: point.lookAt,
})), {
  id: 'test-wall-stop', label: '防穿墙专项（面向墙）',
  feet: metadata.wallAcceptance.feet, lookAt: metadata.wallAcceptance.lookAt,
}];
export const defaultNavigationPoint = navigationPoints[1]!;
