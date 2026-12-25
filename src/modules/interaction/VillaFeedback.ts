import { Matrix4, Vector3 } from 'three';
import type { Camera, Object3D } from 'three';
import { villaItems } from './VillaCatalog';

/** UI only. Project the picked part's world bounds without a second render pass. */
export class VillaFeedback {
  private readonly hint: HTMLDivElement;
  private readonly marker: HTMLDivElement;
  private readonly clip = new Matrix4();
  private readonly corner = new Vector3();
  private lastText = '';

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.hint = canvas.ownerDocument.createElement('div');
    this.marker = canvas.ownerDocument.createElement('div');
    this.hint.className = 'villa-hint';
    this.marker.className = 'villa-marker';
    this.marker.setAttribute('aria-hidden', 'true');
    this.hide();
    canvas.parentElement?.append(this.marker, this.hint);
  }

  hide(): void {
    this.hint.hidden = true;
    this.marker.hidden = true;
  }

  draw(camera: Camera, selected: Object3D | null, hovered: Object3D | null, x: number, y: number): void {
    const item = hovered && villaItems.get(hovered.name);
    this.hint.hidden = !item || hovered === selected;
    if (item && !this.hint.hidden) {
      if (item.id !== this.lastText) {
        this.hint.textContent = item.room + '  ·  ' + item.title;
        this.lastText = item.id;
      }
      const rect = this.canvas.getBoundingClientRect();
      this.hint.style.transform = 'translate(' + Math.max(4,Math.min(x-rect.left+16,rect.width-this.hint.offsetWidth-8))
        + 'px,' + (y-rect.top < 54 ? y-rect.top+18 : y-rect.top-43) + 'px)';
    }
    const target = hovered ?? selected;
    if (!target) { this.marker.hidden = true; return; }
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(target.matrixWorld);
    let l=1, r=-1, t=1, b=-1;
    for (let i=0; i<8; i++) {
      const p = this.corner.set(i&1 ? .5 : -.5, i&2 ? .5 : -.5, i&4 ? .5 : -.5).applyMatrix4(this.clip);
      if (p.z > 1 || p.z < -1) { this.marker.hidden = true; return; }
      l=Math.min(l,p.x); r=Math.max(r,p.x); t=Math.min(t,-p.y); b=Math.max(b,-p.y);
    }
    if (r < -1 || l > 1 || b < -1 || t > 1 || (r-l > 2 && b-t > 2)) { this.marker.hidden = true; return; }
    this.marker.hidden = false;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const left = Math.max(5,(1+l)*w/2-5), top = Math.max(5,(1+t)*h/2-5);
    const style = this.marker.style;
    style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
    style.width = Math.max(24,Math.round(Math.min(w-5,(1+r)*w/2+5)-left))+'px';
    style.height = Math.max(24,Math.round(Math.min(h-5,(1+b)*h/2+5)-top))+'px';
    this.marker.classList.toggle('is-selected', target === selected);
  }

  dispose(): void { this.hint.remove(); this.marker.remove(); }
}
