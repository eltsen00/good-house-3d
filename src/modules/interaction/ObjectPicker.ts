import { BoxHelper, Object3D, Raycaster, Vector2, Vector3 } from 'three';
import type { Camera, Intersection, Scene } from 'three';
import type { FeatureModule, HouseState } from '@/types/houseState';
import { VillaPicking } from './VillaPicking';
import { VillaFeedback } from './VillaFeedback';
import type { VillaDoors } from '../../core/environment/VillaDoors';
import { villaItems } from './VillaCatalog';

export interface PickerOptions {
  onHover?: (name: string | null) => void;
  onFocus?: (object: Object3D, point?: Vector3) => void;
}

/** Raycast only the imported model. Selection/hover outlines never mutate its shared materials. */
export class ObjectPicker implements FeatureModule {
  readonly id = 'interaction.object-picker';
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly viewDirection = new Vector3();
  private readonly hits: Intersection<Object3D>[] = [];
  private readonly highlight = new BoxHelper(new Object3D(), 0xffc66d);
  private readonly hoverOutline = new BoxHelper(new Object3D(), 0x87e1c4);
  private readonly baseCursor: string;
  private root: Object3D | null = null;
  private selected: Object3D | null = null;
  private hovered: Object3D | null = null;
  private hoverX = 0;
  private hoverY = 0;
  private pointerInside = false;
  private down: { id: number; x: number; y: number; dragged: boolean } | null = null;
  private enabled = true;
  private disposed = false;
  private villa?: VillaPicking;
  private feedback?: VillaFeedback;
  private nextHover = 0;
  private pickedHit?: Intersection<Object3D>;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: Camera,
    private readonly onSelect: (name: string | null) => void,
    private readonly options: PickerOptions = {},
  ) {
    this.baseCursor = canvas.style?.cursor ?? '';
    this.highlight.name = 'Core_SelectionOutline';
    this.hoverOutline.name = 'Core_HoverOutline';
    for (const outline of [this.highlight, this.hoverOutline]) {
      outline.visible = false;
      outline.material.depthTest = false;
      outline.renderOrder = outline === this.highlight ? 10 : 9;
    }
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('lostpointercapture', this.onPointerCancel);
    canvas.addEventListener('pointermove', this.onHoverMove);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('dblclick', this.onDoubleClick);
    canvas.ownerDocument.addEventListener('pointermove', this.onPointerMove);
  }

  get selectedObject(): Object3D | null { return this.selected; }
  get hoveredName(): string | null { return this.hovered?.name ?? null; }

  init(scene: Scene, rootModel: Object3D): void {
    if (this.disposed) throw new Error('已销毁的拾取模块不能重新挂载。');
    this.clearVilla();
    this.reset();
    this.root = rootModel;
    scene.add(this.highlight, this.hoverOutline);
  }

  useVilla(): void {
    if (!this.root || this.villa || this.disposed) return;
    this.reset();
    this.villa = new VillaPicking(this.root);
    this.feedback = new VillaFeedback(this.canvas);
  }

  private clearVilla(): void {
    this.villa?.dispose();
    this.feedback?.dispose();
    this.villa = undefined;
    this.feedback = undefined;
  }

  update(_deltaSeconds: number, state: HouseState): void {
    this.setSelectedName(state.selectedObjectName);
    this.refresh();
  }

  setSelectedName(name: string | null): void {
    if (this.disposed) return;
    const next = name ? (this.villa ? this.villa.target(name) : this.root?.getObjectByName(name) ?? null) : null;
    if (next === this.selected) return;
    this.selected = next;
    this.highlight.visible = !this.villa && next !== null;
    if (next && !this.villa) this.highlight.setFromObject(next);
    this.hoverOutline.visible = !this.villa && this.hovered !== null && this.hovered !== next;
  }

  refresh(): void {
    if (this.disposed) return;
    if (this.villa) {
      if (!this.enabled || this.down) { this.feedback?.hide(); return; }
      const time = performance.now();
      if (this.pointerInside && time >= this.nextHover) {
        this.nextHover = time + 48;
        this.setHovered(this.pick(this.hoverX, this.hoverY));
      }
      this.villa.trackMoving(this.hovered ?? this.selected);
      this.feedback?.draw(this.camera, this.selected, this.hovered, this.hoverX, this.hoverY);
      return;
    }
    if (this.selected) this.highlight.update();
    if (this.enabled && this.pointerInside && !this.down) this.setHovered(this.pick(this.hoverX, this.hoverY));
    if (this.hovered && this.hoverOutline.visible) this.hoverOutline.update();
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.down = null;
    if (!enabled) this.onPointerLeave();
  }

  focusSelected(): boolean {
    if (!this.enabled || this.disposed || !this.selected) return false;
    this.options.onFocus?.(this.selected);
    return true;
  }

  private readonly sight = new Vector3();
  private static readonly maxReach = 3.4;

  nearby(doors: VillaDoors, eye?: Vector3) {
    if (!this.villa || this.disposed || !this.root) return;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // Don't test the rest of the villa behind a nearby switch. Include the
    // actual retracted boom so third-person reach is unchanged.
    const reachLimit = ObjectPicker.maxReach + (eye ? this.camera.getWorldPosition(this.sight).distanceTo(eye) : 0);
    const target = this.pick(rect.left+rect.width/2,rect.top+rect.height/2,reachLimit);
    // The reticle still aims from the lens. Ignore portals behind the
    // resident and measure reach from the body, not the end of the boom.
    const ray = this.raycaster.ray;
    const advance = eye ? Math.max(0, this.sight.subVectors(eye, ray.origin).dot(ray.direction)) : 0;
    ray.recast(advance);
    const opening = doors.opening(ray, Math.min(2.3, this.villa.obstruction - advance), eye);
    if (opening) return villaItems.get('villa:'+opening);
    if (!target || !this.pickedHit) return;
    const item = villaItems.get(target.name);
    if (!item?.control) return;
    const distance = item.control === 'lamp' || item.control === 'roomLight' || item.control === 'ac'
      ? ObjectPicker.maxReach : 2.45;
    if (!eye) return this.pickedHit.distance <= distance ? item : undefined;
    const reach = this.sight.subVectors(this.pickedHit.point, eye).length();
    if (reach > distance || this.pickedHit.distance < advance) return;
    // A shoulder camera can see around a corner that the resident cannot.
    this.raycaster.set(eye, this.sight.normalize());
    this.raycaster.far = reach;
    this.hits.length = 0;
    this.villa.intersect(this.raycaster, this.hits);
    this.raycaster.far = Infinity;
    const direct = this.villa.resolve(this.hits);
    if (direct?.target === target || this.villa.obstruction >= reach - .03) return item;
  }

  reset(): void {
    this.selected = null;
    this.highlight.visible = false;
    this.down = null;
    this.pointerInside = false;
    this.setHovered(null);
    this.hits.length = 0;
    this.pickedHit = undefined;
    this.feedback?.hide();
    this.nextHover = 0;
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.enabled || this.disposed || !event.isPrimary || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
      this.down = null;
      return;
    }
    this.down = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false };
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const down = this.down;
    if (down && down.id === event.pointerId && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) down.dragged = true;
  };

  private readonly onHoverMove = (event: PointerEvent): void => {
    if (!this.enabled || this.disposed || event.buttons !== 0) return;
    this.hoverX = event.clientX;
    this.hoverY = event.clientY;
    this.pointerInside = true;
  };

  private readonly onPointerLeave = (): void => {
    this.pointerInside = false;
    this.feedback?.hide();
    this.setHovered(null);
  };

  private readonly onPointerCancel = (): void => {
    this.down = null;
    this.onPointerLeave();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const down = this.down;
    this.down = null;
    if (!this.enabled || this.disposed || !down || down.id !== event.pointerId) return;
    if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || down.dragged || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
    this.onSelect(this.pick(event.clientX, event.clientY)?.name || null);
  };

  private readonly onDoubleClick = (event: MouseEvent): void => {
    if (!this.enabled || this.disposed || event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const object = this.pick(event.clientX, event.clientY);
    if (!object) return;
    event.preventDefault();
    this.options.onFocus?.(object, this.pickedHit?.point);
  };

  private pick(x: number, y: number, limit = Infinity): Object3D | null {
    if (!this.root) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
    this.pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    this.root.updateWorldMatrix(true, true);
    this.camera.updateWorldMatrix(true, false);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.hits.length = 0;
    if (this.villa) {
      // A wall clipped by the near plane should not block the visible
      // surface. At the edge of the viewport the ray travels farther.
      const camera = this.camera as Camera & { near: number; far: number };
      const cosine = this.raycaster.ray.direction.dot(camera.getWorldDirection(this.viewDirection));
      this.raycaster.near = camera.near / cosine;
      this.raycaster.far = Math.min(limit, camera.far / cosine);
      this.villa.intersect(this.raycaster, this.hits);
      this.raycaster.near = 0;
      this.raycaster.far = Infinity;
      const resolved = this.villa.resolve(this.hits);
      this.pickedHit = resolved?.hit;
      return resolved?.target ?? null;
    }
    this.raycaster.intersectObject(this.root, true, this.hits);
    const hit = this.hits.find((entry) => this.isVisible(entry.object));
    this.pickedHit = hit;
    return hit ? this.selectableAncestor(hit.object) : null;
  }

  private setHovered(object: Object3D | null): void {
    if (this.hovered === object) return;
    this.hovered = object;
    this.hoverOutline.visible = !this.villa && object !== null && object !== this.selected;
    if (object && !this.villa) this.hoverOutline.setFromObject(object);
    if (this.canvas.style) this.canvas.style.cursor = object ? 'pointer' : this.baseCursor;
    this.options.onHover?.(object?.name ?? null);
  }

  private isVisible(object: Object3D): boolean {
    for (let node: Object3D | null = object; node; node = node.parent) {
      if (!node.visible || node.userData.pickable === false) return false;
      if (node === this.root) break;
    }
    return true;
  }

  private selectableAncestor(object: Object3D): Object3D | null {
    let fallback: Object3D | null = null;
    for (let node: Object3D | null = object; node && node !== this.root; node = node.parent) {
      if (node.name && !fallback) fallback = node;
      if (/^(Window_|Door_|Light_|Curtain_|AC_|Sensor_|Alarm_|SolarPanel_|RainPipe_|Battery_|Character_|Debug_)/.test(node.name)) return node;
    }
    return fallback;
  }

  dispose(): void {
    if (this.disposed) return;
    this.reset();
    this.clearVilla();
    this.disposed = true;
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancel);
    this.canvas.removeEventListener('lostpointercapture', this.onPointerCancel);
    this.canvas.removeEventListener('pointermove', this.onHoverMove);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('dblclick', this.onDoubleClick);
    this.canvas.ownerDocument.removeEventListener('pointermove', this.onPointerMove);
    for (const outline of [this.highlight, this.hoverOutline]) {
      outline.removeFromParent();
      outline.geometry.dispose();
      outline.material.dispose();
    }
    this.root = null;
  }
}
