import { BoxHelper, Object3D, Raycaster, Vector2 } from 'three';
import type { Camera, Intersection, Scene } from 'three';
import type { FeatureModule, HouseState } from '@/types/houseState';

export interface PickerOptions {
  onHover?: (name: string | null) => void;
  onFocus?: (object: Object3D) => void;
}

/** Raycast only the imported model. Selection/hover outlines never mutate its shared materials. */
export class ObjectPicker implements FeatureModule {
  readonly id = 'interaction.object-picker';
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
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
    this.reset();
    this.root = rootModel;
    scene.add(this.highlight, this.hoverOutline);
  }

  update(_deltaSeconds: number, state: HouseState): void {
    this.setSelectedName(state.selectedObjectName);
    this.refresh();
  }

  setSelectedName(name: string | null): void {
    if (this.disposed) return;
    const next = name ? this.root?.getObjectByName(name) ?? null : null;
    if (next === this.selected) return;
    this.selected = next;
    this.highlight.visible = next !== null;
    if (next) this.highlight.setFromObject(next);
    this.hoverOutline.visible = this.hovered !== null && this.hovered !== next;
  }

  refresh(): void {
    if (this.disposed) return;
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

  reset(): void {
    this.selected = null;
    this.highlight.visible = false;
    this.down = null;
    this.pointerInside = false;
    this.setHovered(null);
    this.hits.length = 0;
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
    if (object) { event.preventDefault(); this.options.onFocus?.(object); }
  };

  private pick(x: number, y: number): Object3D | null {
    if (!this.root) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
    this.pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    this.root.updateWorldMatrix(true, true);
    this.camera.updateWorldMatrix(true, false);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.hits.length = 0;
    this.raycaster.intersectObject(this.root, true, this.hits);
    const hit = this.hits.find((entry) => this.isVisible(entry.object));
    return hit ? this.selectableAncestor(hit.object) : null;
  }

  private setHovered(object: Object3D | null): void {
    if (this.hovered === object) return;
    this.hovered = object;
    this.hoverOutline.visible = object !== null && object !== this.selected;
    if (object) this.hoverOutline.setFromObject(object);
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
