/**
 * 画布局部输入策略。平移用中键或 Shift + 左键，不依赖浏览器常占用的右键。
 * 阻止网页默认菜单/中键自动滚屏，并拦住可取消的右键事件。
 * 浏览器内置/扩展在页面之前处理的手势无法由网页保证禁用，不能冒充已控制浏览器设置。
 */
export function installCanvasInputPolicy(canvas: HTMLCanvasElement): () => void {
  const guard = (event: Event): void => {
    const pointer = event as MouseEvent;
    const secondary = pointer.button === 2 || (pointer.buttons & 2) !== 0;
    if (event.type === 'contextmenu' || secondary) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (pointer.button === 1 && (event.type === 'mousedown' || event.type === 'auxclick')) {
      // 只阻止浏览器默认行为；保留 OrbitControls 的中键 pointer 事件。
      event.preventDefault();
    }
  };
  const events = ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'contextmenu', 'auxclick'] as const;
  for (const name of events) canvas.addEventListener(name, guard, { capture: true, passive: false });
  let removed = false;
  return (): void => {
    if (removed) return;
    removed = true;
    for (const name of events) canvas.removeEventListener(name, guard, { capture: true });
  };
}
