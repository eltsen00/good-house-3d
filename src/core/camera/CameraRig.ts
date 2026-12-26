import { Box3, MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { Object3D } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PresetCameraId } from '@/types/houseState';
import { OrbitTransition } from './OrbitTransition';

export interface CameraPose {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

/** 米制调试位置。最终室内位置必须由成员 B 的模型校准，不能冒充真实房间。 */
export const DEFAULT_CAMERA_PRESETS: Readonly<Record<PresetCameraId, CameraPose>> = {
  overview: { position: [11, 9, 13], target: [0, 0.8, 0] },
  living: { position: [5, 3, 6], target: [0, 0.8, 0] },
  kitchen: { position: [-6, 3, 5], target: [-2, 0.7, 0] },
  bedroom: { position: [6, 3, -5], target: [2, 0.7, 0] },
  roof: { position: [0, 15, 0.1], target: [0, 0, 0] },
};

export type CameraPresets = Readonly<Record<PresetCameraId, CameraPose>>;
const normalPolarLimit = Math.PI / 2 - .025;

function validPose(pose: CameraPose): boolean {
  return !!pose && [pose.position, pose.target].every((tuple) => Array.isArray(tuple) && tuple.length === 3 && tuple.every(Number.isFinite));
}

export class CameraRig {
  readonly controls: OrbitControls;
  private readonly transition = new OrbitTransition();
  private readonly savedPosition = new Vector3();
  private readonly savedTarget = new Vector3();
  private readonly bounds = new Box3();
  private readonly focusCenter = new Vector3();
  private readonly focusSize = new Vector3();
  private readonly focusOffset = new Vector3();
  private disposed = false;

  constructor(
    private readonly camera: PerspectiveCamera,
    canvas: HTMLCanvasElement,
    private presets: CameraPresets = DEFAULT_CAMERA_PRESETS,
  ) {
    this.controls = new OrbitControls(camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.5;
    this.controls.maxDistance = 80;
    this.controls.maxPolarAngle = normalPolarLimit;
    this.controls.addEventListener('start', this.cancelTransition);
    this.goTo('overview', 0);
  }

  goTo(id: PresetCameraId, durationSeconds = 0.7): void {
    if (this.disposed) return;
    const pose = this.presets[id];
    if (!pose) throw new Error(`未知相机预设：${String(id)}`);
    this.goToPose(pose, durationSeconds);
  }

  setPresets(presets: CameraPresets): void {
    for (const id of Object.keys(DEFAULT_CAMERA_PRESETS) as PresetCameraId[]) {
      const pose = presets[id];
      if (!validPose(pose)) throw new Error(`无效相机预设：${id}`);
    }
    this.presets = presets;
  }

  getPose(): CameraPose {
    return { position: [this.camera.position.x, this.camera.position.y, this.camera.position.z], target: [this.controls.target.x, this.controls.target.y, this.controls.target.z] };
  }

  focus(object: Object3D, durationSeconds = 0.6, visiblePoint?: Vector3): boolean {
    if (this.disposed) return false;
    this.bounds.setFromObject(object);
    if (this.bounds.isEmpty()) return false;
    this.bounds.getCenter(this.focusCenter);
    this.bounds.getSize(this.focusSize);
    const vertical = MathUtils.degToRad(this.camera.getEffectiveFOV() * 0.5);
    const horizontal = Math.atan(Math.tan(vertical) * this.camera.aspect);
    const radius = this.focusSize.length() * 0.5;
    if (visiblePoint) {
      // A merged mesh can span several rooms. Only the segment from the
      // current eye to the picked surface is known to have a clear view.
      const eye = this.camera.position;
      const range = eye.distanceTo(visiblePoint);
      if (!Number.isFinite(range) || range <= this.controls.minDistance) return false;
      const overhead = visiblePoint.y > eye.y;
      const standOff = Math.min(range, Math.max(this.controls.minDistance * 1.5, radius * (overhead ? 2.25 : 1.65),
        this.camera.near * 3, range * .38));
      this.focusOffset.lerpVectors(visiblePoint, eye, standOff / range);
      this.focusCenter.copy(visiblePoint);
      // Allow a temporary upward tilt to a visible fixture. Do not lift the
      // camera off the unobstructed segment to compensate for orbit limits.
      if (overhead) this.controls.maxPolarAngle = Math.PI - .025;
      const horizontalRange = Math.hypot(eye.x - visiblePoint.x, eye.z - visiblePoint.z) * standOff / range;
      this.focusCenter.y = Math.min(visiblePoint.y,
        this.focusOffset.y - horizontalRange / Math.tan(this.controls.maxPolarAngle));
      if (this.focusCenter.distanceTo(this.focusOffset) < this.controls.minDistance) return false;
      this.goToPose({ position: this.focusOffset.toArray(), target: this.focusCenter.toArray() }, durationSeconds, true);
      return true;
    }
    const required = radius / Math.sin(Math.min(vertical, horizontal)) * 1.2;
    const distance = Math.max(required, this.controls.minDistance * 2, radius + this.camera.near * 1.05);
    if (!Number.isFinite(distance) || distance > this.controls.maxDistance || distance + radius >= this.camera.far) {
      throw new Error('模型或选中物体超出当前相机可完整取景的距离或裁剪范围，请校准米制尺度、扩大视口或调整裁剪面。');
    }
    this.focusOffset.subVectors(this.camera.position, this.controls.target);
    if (this.focusOffset.lengthSq() < 1e-10) this.focusOffset.set(1, 0.6, 1);
    this.focusOffset.normalize().multiplyScalar(distance).add(this.focusCenter);
    this.goToPose({ position: [this.focusOffset.x, this.focusOffset.y, this.focusOffset.z], target: [this.focusCenter.x, this.focusCenter.y, this.focusCenter.z] }, durationSeconds);
    return true;
  }

  cancelMotion(): void {
    this.transition.cancel();
  }

  goToPose(pose: CameraPose, durationSeconds = 0.7, straight = false): void {
    if (this.disposed) return;
    if (!validPose(pose)) throw new Error('相机位置必须为有限数值。');
    if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
      throw new Error('相机切换时长必须为非负有限数值。');
    }
    // Capture the rendered pose BEFORE draining damping: rapid interruption must not jump.
    // duration=0 initializes directly, including the constructor's coincident camera/target.
    this.transition.begin(this.camera.position, this.controls.target, pose, durationSeconds, this.controls, straight);
    this.savedPosition.copy(this.camera.position);
    this.savedTarget.copy(this.controls.target);
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update(); // Clear residual rotation/pan without retaining its displacement.
    this.camera.position.copy(this.savedPosition);
    this.controls.target.copy(this.savedTarget);
    this.controls.update();
    this.controls.enableDamping = damping;
  }

  update(deltaSeconds: number): void {
    if (this.disposed) return;
    this.transition.update(deltaSeconds, this.camera.position, this.controls.target);
    this.controls.update();
    if (!this.transition.isTransitioning && this.controls.maxPolarAngle > normalPolarLimit &&
        this.controls.getPolarAngle() <= normalPolarLimit + 1e-6) {
      this.controls.maxPolarAngle = normalPolarLimit;
    }
  }

  setEnabled(enabled: boolean): void {
    this.controls.enabled = enabled && !this.disposed;
  }

  reset(): void {
    this.goTo('overview', 0);
  }

  get isTransitioning(): boolean {
    return this.transition.isTransitioning;
  }

  private readonly cancelTransition = (): void => {
    this.transition.cancel();
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.controls.removeEventListener('start', this.cancelTransition);
    this.controls.dispose();
  }
}
