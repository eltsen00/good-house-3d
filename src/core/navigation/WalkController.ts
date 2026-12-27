import { Box3, Euler, Mesh, PerspectiveCamera, Vector3 } from 'three';
import type { Object3D } from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { WALK_DIMENSIONS, WalkCollisionWorld } from './WalkCollisionWorld';
import { stairAt, treadProgress } from './VillaStairs';
import { ThirdPersonRig } from './ThirdPersonRig';
import type { DoorBarrier } from './DoorBarrier';

export interface WalkControllerOptions {
  onInteract?: () => void;
  onMessage?: (message: string) => void;
  /** Escape requests a mode change; the viewer owns Orbit restoration and calls exit(). */
  onExitRequested?: () => void;
  /** Additional exclusion predicate. userData.collidable=false always excludes a subtree. */
  isCollidable?: (mesh: Mesh) => boolean;
  speed?: number;
  gravity?: number;
  lookSensitivity?: number;
  /** Padding beyond model X/Z bounds before returning to the last validated spawn. */
  boundsPadding?: number;
}

const UP = new Vector3(0, 1, 0);
const KEY_BITS: Readonly<Record<string, number>> = { KeyW: 1, KeyS: 2, KeyA: 4, KeyD: 8, ShiftLeft: 16, ShiftRight: 32 };
function finiteVector(v: Vector3): boolean { return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z); }
function editable(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  return !!node && (node.isContentEditable || !!node.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'));
}
function option(value: number | undefined, fallback: number, min: number, max: number, name: string): number {
  const result = value ?? fallback;
  if (!Number.isFinite(result) || result < min || result > max) throw new Error(`${name} 必须在 ${min}–${max} 范围内。`);
  return result;
}

/** Camera/input infrastructure only: no Store, presets, renderer or Orbit ownership.
 * All spawn vectors use WORLD FOOT positions in metres (not camera/eye positions).
 * The owner must disable Orbit AND skip Orbit.update while active, and exit before
 * loading/unloading models or changing navigation modes/presets.
 */
export class WalkController {
  private readonly world = new WalkCollisionWorld();
  private readonly capsule = new Capsule(new Vector3(), new Vector3(), WALK_DIMENSIONS.radius);
  private readonly probe = new Capsule(new Vector3(), new Vector3(), WALK_DIMENSIONS.radius);
  private readonly velocity = new Vector3();
  private readonly movement = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly candidate = new Vector3();
  private readonly spawn = new Vector3();
  private readonly configuredSpawn = new Vector3();
  private readonly rotation = new Euler(0, 0, 0, 'YXZ');
  private readonly document: Document;
  private readonly window: Window;
  private readonly speed: number;
  private readonly gravity: number;
  private readonly sensitivity: number;
  private readonly padding: number;
  private readonly originalTabIndex: string | null;
  private changedTabIndex = false;
  private enabled = true;
  private disposed = false;
  private walking = false;
  private hasConfiguredSpawn = false;
  private keys = 0;
  private dragPointer: number | null = null;
  private pointerX = 0;
  private pointerY = 0;
  private yaw = 0;
  private pitch = 0;
  private grounded = false;
  // Wind-up, ballistic flight and recovery are shared by both camera modes.
  private jumpTime = -1;
  private landing = -1;
  private static readonly preparation=.105;
  private static readonly flight=.52;
  private static readonly recovery=.17;
  private get jumpPhase() {
    if(this.jumpTime<0)return undefined;
    if(this.landing>=0)return (.75+.25*Math.min(1,this.landing/WalkController.recovery));
    const wind=WalkController.preparation;
    if(this.jumpTime<wind)return .208*this.jumpTime/wind;
    return .208+.542*Math.min(1,(this.jumpTime-wind)/WalkController.flight);
  }

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly canvas: HTMLCanvasElement,
    private readonly options: WalkControllerOptions = {},
  ) {
    this.speed = option(options.speed, 2.8, 0.1, 100, '移动速度');
    this.gravity = option(options.gravity, 20, 0.1, 100, '重力');
    this.sensitivity = option(options.lookSensitivity, 0.003, 0.0001, 0.05, '视角灵敏度');
    this.padding = option(options.boundsPadding, 1, 0, 20, '边界留白');
    this.document = canvas.ownerDocument;
    const view = this.document.defaultView;
    if (!view) throw new Error('漫游需要已关联浏览器文档的 canvas。');
    this.window = view;
    this.originalTabIndex = canvas.getAttribute('tabindex');
    if (canvas.tabIndex < 0) { canvas.tabIndex = 0; this.changedTabIndex = true; }
    canvas.addEventListener('keydown', this.onKeyDown);
    canvas.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('blur', this.onBlur);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('lostpointercapture', this.onPointerEnd);
    view.addEventListener('pointermove', this.onPointerMove);
    view.addEventListener('pointerup', this.onPointerEnd);
    view.addEventListener('pointercancel', this.onPointerEnd);
    view.addEventListener('keyup', this.onKeyUp);
    view.addEventListener('blur', this.onBlur);
    this.document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.document.addEventListener('focusin', this.onFocusIn);
  }

  private villaStairs=false;
  private readonly stride=new Vector3();
  private follow?: ThirdPersonRig;
  private originalFov = 45;
  get thirdPerson() { return this.follow; }

  setThirdPerson(on: boolean) {
    if (!this.walking || !!this.follow === on) return;
    this.follow = on ? new ThirdPersonRig(this.world, this.capsule, this.yaw, this.villaStairs) : undefined;
    if (on) {
      this.originalFov = this.camera.fov;
      this.camera.fov = Math.max(55, this.originalFov);
      this.pitch = -.22;
    } else this.camera.fov = this.originalFov;
    this.camera.updateProjectionMatrix();
    this.syncCamera();
  }

  get active(): boolean { return this.walking; }
  get body(): Capsule | null { return this.walking ? this.capsule : null; }
  installDoors(originals: Box3[], doors: DoorBarrier[]): void {
    this.world.replaceObstacles(originals.map(original => ({ original })));
    this.world.doors = doors;
  }

  replaceRoom(original: Box3, replacements: Box3[]) {
    const doors = this.world.doors;
    const changes: {original:Box3; replacement?:Box3}[] = [{original}];
    for (const replacement of replacements) changes.push({original:new Box3(),replacement});
    this.world.replaceObstacles(changes);
    this.world.doors = doors;
  }

  installFurniture(changes: {original:Box3;replacement:Box3}[], barriers:DoorBarrier[]) {
    const doors = this.world.doors;
    this.world.replaceObstacles(changes);
    this.world.doors = [...doors,...barriers];
  }

  connectGlazing(original:Box3,leaves:DoorBarrier[]){
    const previous=this.world.doors;
    this.world.replaceObstacles([{original}]);
    this.world.doors=[...previous,...leaves];
    return {
      body:()=>this.body,
      dispose:()=>{
        if(!this.world.doors.includes(leaves[0]!))return;
        const remaining=this.world.doors.filter(d=>!leaves.includes(d));
        this.world.replaceObstacles([{original:new Box3(),replacement:original}]);
        this.world.doors=remaining;
      }
    };
  }

  /** Find headroom beside a preset, without changing the configured spawn. */
  findStandingPoint(feet: Vector3): boolean {
    if (this.world.empty || !finiteVector(feet)) return false;
    const { x, y, z } = feet;
    const r = WALK_DIMENSIONS.radius;
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] as const) {
      if (!this.validateSpawn(this.candidate.set(x + dx, y, z + dz))) continue;
      feet.copy(this.candidate);
      return true;
    }
    return false;
  }

  /** Static collision snapshot; setModel exits current navigation and clears held input.
   * Animated/skinned meshes should normally be marked collidable=false or excluded.
   */
  setModel(root: Object3D): void {
    this.assertAlive();
    this.clearModel();
    this.world.setModel(root, this.options.isCollidable);
    this.villaStairs=!!root.getObjectByName('Stair_Main_Steps');
  }

  /** Called once when the villa finishes replacing the stock living-room
   * models. Never add all render meshes to the baked collision snapshot. */
  syncLivingFurniture(root: Object3D): void {
    const changes = [];
    for (const name of ['Living_CoffeeTable', 'Living_Sofa_Main_1', 'Garage_Car_Body']) {
      const stock = root.getObjectByName(name);
      const current = root.getObjectByName(name + '_Curated');
      if (!stock || stock.visible || !current?.visible) continue;
      const original = new Box3().setFromObject(stock).expandByScalar(.002);
      const replacement = new Box3().setFromObject(current, true);
      if (original.isEmpty() || replacement.isEmpty()) continue;
      if(name==='Living_Sofa_Main_1' && root.getObjectByName('Living_Joinery')) {
        original.expandByPoint(new Vector3(3.035,.516,3.334));
        original.expandByPoint(new Vector3(5.63,.961,3.646));
      }
      if (name === 'Living_CoffeeTable') {
        // In this export the old pedestal and books were merged into
        // Living_Joinery, from just above the rug to 6 cm above the top.
        original.min.y = replacement.min.y - .005;
        original.max.y += .06;
      }
      changes.push({ original, replacement });
    }
    this.world.replaceObstacles(changes);
  }

  /** Unload before disposing source assets. Empty/non-collidable models may still be
   * viewed in Orbit; only enter() rejects them. Never retains a reference to root.
   */
  clearModel(): void {
    this.assertAlive();
    this.exit();
    this.world.clear();
    this.villaStairs=false;
    this.hasConfiguredSpawn = false;
  }

  /** Configure a UI/model-calibrated navigation point; validated against the world on enter.
   * This is a technical camera setting, NOT a second HouseState or a room preset.
   */
  setSpawn(feetWorld: Vector3): void {
    this.assertAlive();
    if (!finiteVector(feetWorld)) throw new Error('漫游出生点必须为有限世界坐标。');
    this.configuredSpawn.copy(feetWorld);
    this.hasConfiguredSpawn = true;
  }

  enter(spawnFeet?: Vector3): void {
    this.assertAlive();
    this.exit();
    if (this.world.empty) this.fail('请先加载包含地面/墙壁碰撞面的模型。');
    if (spawnFeet) {
      if (!finiteVector(spawnFeet)) this.fail('漫游出生点必须为有限世界坐标。');
      this.candidate.copy(spawnFeet);
      if (!this.validateSpawn(this.candidate)) this.fail('指定漫游点没有可靠地面或站立净空；请重新设置脚底导航点。');
    } else if (this.hasConfiguredSpawn) {
      this.candidate.copy(this.configuredSpawn);
      if (!this.validateSpawn(this.candidate)) this.fail('配置的漫游点不可站立；请重新设置脚底导航点。');
    } else if (!this.findSpawn()) {
      this.fail('未找到有可靠地面和站立净空的漫游点；请通过 setSpawn 配置脚底世界坐标。');
    } else {
      this.options.onMessage?.('已自动选择经地面与胶囊净空验证的漫游点；正式房间导航请配置 setSpawn。');
    }
    this.spawn.copy(this.candidate);
    this.setCapsule(this.capsule, this.spawn);
    this.rotation.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = this.rotation.y;
    this.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, this.rotation.x));
    this.walking = true;
    this.grounded = true;
    this.syncCamera();
  }

  exit(): void {
    if (this.follow) this.setThirdPerson(false);
    this.walking = false;
    this.clearInput();
    this.grounded = false;
  }

  /** Suspend without changing mode; used by viewer pause/context/size lifecycle. */
  setEnabled(enabled: boolean): void {
    if (this.disposed) return;
    this.enabled = enabled;
    if (!enabled) this.clearInput();
  }

  update(deltaSeconds: number): void {
    if (!this.walking || this.disposed || !this.enabled) return;
    if (this.document.hidden || this.document.activeElement !== this.canvas) { this.keys = 0; this.endDrag(); }
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    // Drop suspended time, then adapt displacement to <= radius/4 to prevent tunnelling,
    // even at configured maximum speed or terminal falling velocity.
    const delta = Math.min(deltaSeconds, 0.1);
    const horizontal = ((this.keys & 8) ? 1 : 0) - ((this.keys & 4) ? 1 : 0);
    const longitudinal = ((this.keys & 1) ? 1 : 0) - ((this.keys & 2) ? 1 : 0);
    const preparing=this.jumpTime>=0 && this.jumpTime<WalkController.preparation;
    if(this.jumpTime>=0)this.jumpTime+=delta;
    if(this.landing>=0){
      this.landing+=delta;
      if(this.landing>=WalkController.recovery)this.jumpTime=this.landing=-1;
    }
    if(preparing && this.jumpTime>=WalkController.preparation){
      if(this.grounded){
        this.velocity.y=10.5*WalkController.flight/2;
        this.grounded=false;
      }else this.jumpTime=-1;
    }
    // Static friction on the sloped stair colliders. Airborne players must still fall.
    const stopped = horizontal === 0 && longitudinal === 0;
    if (this.grounded && stopped && (!this.follow || this.stride.lengthSq()<.0001)) {
      this.velocity.set(0, 0, 0);
      if (this.follow) this.syncCamera(delta);
      return;
    }
    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.crossVectors(this.forward, UP);
    this.movement.copy(this.forward).multiplyScalar(longitudinal).addScaledVector(this.right, horizontal);
    const running=!!(this.keys & 48);
    const flight=this.stairs();
    const pace=flight ? flight.run*(running?3.5:2.25) : this.follow ? (running ? 2.68 : 1.36) : this.speed*(running ? 1.45 : 1);
    if (this.movement.lengthSq() > 0) this.movement.normalize().multiplyScalar(pace);
    // Ease into a stride, brake on release and turn over several frames.
    // Keep the existing direct response when the avatar is not visible.
    // Contact impulses on the ramp must not cancel next frame's acceleration.
    const dx=this.movement.x-this.stride.x, dz=this.movement.z-this.stride.z;
    const change=Math.hypot(dx,dz);
    const step=this.follow && change>0 ? Math.min(1,delta*(stopped?21:running?16:10)/change) : 1;
    this.stride.x+=dx*step;
    this.stride.z+=dz*step;
    this.velocity.x=this.stride.x;
    this.velocity.z=this.stride.z;
    // Do not let the last gravity substep reverse the avatar at rest.
    if(flight && stopped && this.grounded && this.stride.lengthSq()<.0144) {
      this.stride.setScalar(0);
      this.velocity.setScalar(0);
      this.syncCamera(delta);
      return;
    }
    const maxVelocity = Math.hypot(Math.max(pace,Math.hypot(this.velocity.x,this.velocity.z)), Math.min(50, Math.abs(this.velocity.y) + this.gravity * delta));
    const steps = Math.max(1, Math.ceil(delta / (1 / 120)), Math.ceil(maxVelocity * delta / (WALK_DIMENSIONS.radius / 4)));
    const dt = delta / steps;
    for (let step = 0; step < steps; step += 1) {
      const flying=this.jumpTime>=WalkController.preparation && this.landing<0;
      if(flight && !flying) {
        this.velocity.z=this.stride.z;
        const t=treadProgress(flight,this.capsule.start.z);
        if(this.grounded && t>=0 && t<flight.count)
          this.velocity.y=this.stride.z*flight.dir*flight.rise/flight.run;
      }
      this.velocity.y = Math.max(-50, this.velocity.y - (flying ? 10.5 : this.gravity) * dt);
      this.movement.copy(this.velocity).multiplyScalar(dt);
      this.capsule.translate(this.movement);
      const vertical=this.velocity.y;
      this.grounded = this.world.resolve(this.capsule, this.velocity);
      // A rounded foot can turn lateral speed into an extra upward impulse
      // on the lip of a step. Only the initial takeoff can launch the body.
      if(flying)this.velocity.y=Math.min(this.velocity.y,Math.max(0,vertical));
      if (this.grounded && this.velocity.y < 0) this.velocity.y = 0;
      if(flying && this.grounded && this.velocity.y<=0)this.landing=0;
      if (this.outOfBounds()) {
        this.returnToSpawn();
        break;
      }
    }
    this.syncCamera(delta);
  }

  /** Reset stays in the current mode, clears inputs and returns to validated entry spawn. */
  reset(): void {
    this.assertAlive();
    this.clearInput();
    if (this.walking) this.returnToSpawn(false);
  }

  private validateSpawn(feet: Vector3): boolean {
    const b = this.world.bounds, r = WALK_DIMENSIONS.radius;
    if (feet.x < b.min.x + r || feet.x > b.max.x - r || feet.z < b.min.z + r || feet.z > b.max.z - r) return false;
    const floor = this.world.floorAt(feet.x, feet.z, feet.y - 0.35, feet.y + 0.15);
    if (floor === null) return false;
    feet.y = floor + 0.002;
    // Require ground under the footprint too: avoid spawning with a toe over a void.
    for (let i = 0; i < 4; i += 1) {
      const dx = i < 2 ? (i === 0 ? r * 0.7 : -r * 0.7) : 0;
      const dz = i >= 2 ? (i === 2 ? r * 0.7 : -r * 0.7) : 0;
      const edgeFloor = this.world.floorAt(feet.x + dx, feet.z + dz, floor - 0.12, floor + 0.12);
      if (edgeFloor === null) return false;
    }
    this.setCapsule(this.probe, feet);
    return !this.world.overlaps(this.probe);
  }

  private findSpawn(): boolean {
    const b = this.world.bounds;
    // Bounded search, independent of world origin. Scan from the model's lowest level
    // upwards; roofs are considered only after lower floors fail clearance checks.
    for (let level = 0; level < 24; level += 1) {
      const minY = b.min.y - 0.01 + level * 0.5;
      if (minY > b.max.y + 0.01) break;
      for (let i = -1; i < 81; i += 1) {
        const x = i === -1 ? this.camera.position.x : b.min.x + ((i % 9) + 0.5) / 9 * (b.max.x - b.min.x);
        const z = i === -1 ? this.camera.position.z : b.min.z + (Math.floor(i / 9) + 0.5) / 9 * (b.max.z - b.min.z);
        const y = this.world.floorAt(x, z, minY, Math.min(minY + 0.5, b.max.y + 0.01));
        if (y === null) continue;
        this.candidate.set(x, y, z);
        if (this.validateSpawn(this.candidate)) return true;
      }
    }
    return false;
  }

  private setCapsule(capsule: Capsule, feet: Vector3): void {
    capsule.start.copy(feet); capsule.start.y += WALK_DIMENSIONS.radius;
    capsule.end.copy(feet); capsule.end.y += WALK_DIMENSIONS.height - WALK_DIMENSIONS.radius;
  }

  private outOfBounds(): boolean {
    const p = this.capsule.start, b = this.world.bounds;
    return !finiteVector(p) || p.x < b.min.x - this.padding || p.x > b.max.x + this.padding
      || p.z < b.min.z - this.padding || p.z > b.max.z + this.padding
      || p.y < b.min.y - 4 || p.y > b.max.y + WALK_DIMENSIONS.height + 4;
  }

  private returnToSpawn(message = true): void {
    this.clearInput();
    this.candidate.copy(this.spawn);
    if (!this.validateSpawn(this.candidate)) {
      this.exit();
      this.fail('漫游越界且出生点已失效；已退出漫游，请重新配置导航点。');
    }
    this.setCapsule(this.capsule, this.candidate);
    this.grounded = true;
    this.syncCamera();
    if (message) this.options.onMessage?.('漫游超出可靠碰撞范围，已返回出生点。');
  }

  private syncCamera(dt = 0): void {
    if (this.follow) {
      this.pitch = Math.max(-1.1, Math.min(1.1, this.pitch));
      this.follow.flight=this.stairs();
      this.follow.jumpPhase=this.jumpPhase;
      return this.follow.update(this.camera, this.capsule, this.yaw, this.pitch, dt);
    }
    this.camera.position.copy(this.capsule.start);
    this.camera.position.y += WALK_DIMENSIONS.eyeHeight - WALK_DIMENSIONS.radius;
    this.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.rotation);
    this.camera.updateMatrixWorld();
  }

  private fail(message: string): never { this.options.onMessage?.(message); throw new Error(message); }
  private assertAlive(): void { if (this.disposed) throw new Error('漫游控制器已销毁。'); }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.walking || !this.enabled || this.document.hidden || this.document.activeElement !== this.canvas || editable(event.target)) return;
    if (event.code === 'Escape' && this.options.onExitRequested) {
      this.clearInput();
      this.options.onExitRequested();
      event.preventDefault();
      return;
    }
    if(event.code==='Space' && !event.ctrlKey && !event.metaKey && !event.altKey){
      if(!event.repeat && this.grounded && this.jumpTime<0)this.jumpTime=0;
      event.preventDefault();
      return;
    }
    const bit = KEY_BITS[event.code];
    if (event.code === 'KeyE' && this.options.onInteract && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!event.repeat) this.options.onInteract();
      event.preventDefault();
      return;
    }
    if (!bit || event.ctrlKey || event.metaKey || event.altKey) return;
    this.keys |= bit;
    event.preventDefault();
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => { const bit = KEY_BITS[event.code]; if (bit) this.keys &= ~bit; };
  private readonly onBlur = (): void => { this.clearInput(); };
  private readonly onFocusIn = (): void => { if (this.document.activeElement !== this.canvas) this.clearInput(); };
  private readonly onVisibilityChange = (): void => { if (this.document.hidden) this.clearInput(); };
  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.walking || !this.enabled || event.button !== 0 || event.isPrimary === false || this.document.hidden) return;
    this.canvas.focus({ preventScroll: true });
    if (this.document.activeElement !== this.canvas) return;
    this.dragPointer = event.pointerId;
    this.pointerX = event.clientX; this.pointerY = event.clientY;
    // No pointer-lock permission is needed. Capture is optional on older/fake canvases.
    try { this.canvas.setPointerCapture?.(event.pointerId); } catch { /* Pointer may already have ended. */ }
    event.preventDefault();
  };
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.walking || !this.enabled || event.pointerId !== this.dragPointer) return;
    if (this.document.activeElement !== this.canvas || this.document.hidden || (event.buttons & 1) === 0) { this.clearInput(); return; }
    const dx = event.clientX - this.pointerX, dy = event.clientY - this.pointerY;
    this.pointerX = event.clientX; this.pointerY = event.clientY;
    this.yaw = Math.atan2(Math.sin(this.yaw - dx * this.sensitivity), Math.cos(this.yaw - dx * this.sensitivity));
    this.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, this.pitch - dy * this.sensitivity));
    this.syncCamera();
  };
  private readonly onPointerEnd = (event: PointerEvent): void => {
    if (event.pointerId === this.dragPointer) this.endDrag();
  };
  private endDrag(): void {
    const pointer = this.dragPointer;
    this.dragPointer = null;
    if (pointer !== null) {
      try { if (this.canvas.hasPointerCapture?.(pointer)) this.canvas.releasePointerCapture(pointer); } catch { /* Removed/lost pointer. */ }
    }
  }
  private stairs() {
    if(this.villaStairs && this.follow && this.jumpTime<0)
      return stairAt(this.capsule.start,this.capsule.radius);
  }

  private clearInput(): void { this.stride.setScalar(0); this.jumpTime=this.landing=-1; this.keys = 0; this.velocity.set(0, 0, 0); this.endDrag(); }

  dispose(): void {
    if (this.disposed) return;
    this.exit();
    this.disposed = true;
    this.canvas.removeEventListener('keydown', this.onKeyDown);
    this.canvas.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('lostpointercapture', this.onPointerEnd);
    this.window.removeEventListener('pointermove', this.onPointerMove);
    this.window.removeEventListener('pointerup', this.onPointerEnd);
    this.window.removeEventListener('pointercancel', this.onPointerEnd);
    this.window.removeEventListener('keyup', this.onKeyUp);
    this.window.removeEventListener('blur', this.onBlur);
    this.document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.document.removeEventListener('focusin', this.onFocusIn);
    if (this.changedTabIndex) {
      if (this.originalTabIndex === null) this.canvas.removeAttribute('tabindex');
      else this.canvas.setAttribute('tabindex', this.originalTabIndex);
    }
    this.world.clear();
    this.villaStairs=false;
  }
}
