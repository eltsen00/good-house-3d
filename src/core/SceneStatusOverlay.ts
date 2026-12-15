/**
 * 视口状态浮层（成员 A 的 DOM 附属件，不依赖任何 UI 框架）。
 *
 * 它只做三件事：
 * 1. 在加载/降级/失败时给出可读提示，避免“黑屏但没人知道为什么”；
 * 2. 失败时提供重试入口；
 * 3. 提供一个漫游开关（WASD），因为 `HouseState` 契约里没有相机模式字段，
 *    按契约注释这属于技术相机模式，不进 Store。
 *
 * 样式全部走内联属性并优先复用 HUD 的 CSS 变量，既不新增全局样式文件，
 * 也不依赖成员 C 的样式表。
 */
import type { ScenePhase } from './HouseScene';

export interface NavigationControl {
  get(): 'orbit' | 'walk';
  set(mode: 'orbit' | 'walk'): void;
}

export interface SceneStatusOverlayOptions {
  onRetry(): void;
  navigation: NavigationControl;
}

const PANEL_BASE = {
  position: 'absolute',
  display: 'none',
  maxWidth: '420px',
  padding: '10px 14px',
  borderRadius: '10px',
  border: '1px solid rgba(148, 163, 184, 0.35)',
  background: 'rgba(8, 18, 30, 0.86)',
  color: 'var(--hud-text, #e2ecf8)',
  font: '12px/1.6 system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif',
  boxShadow: '0 12px 32px rgba(2, 8, 18, 0.48)',
  pointerEvents: 'none',
} as const;

export class SceneStatusOverlay {
  private readonly root: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly title: HTMLParagraphElement;
  private readonly detail: HTMLParagraphElement;
  private readonly retryButton: HTMLButtonElement;
  private readonly walkButton: HTMLButtonElement;
  private readonly options: SceneStatusOverlayOptions;
  private cardTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(parent: HTMLElement, options: SceneStatusOverlayOptions) {
    this.options = options;

    this.root = document.createElement('div');
    this.root.className = 'house-scene-overlay';
    this.root.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;';

    this.card = document.createElement('div');
    this.card.setAttribute('role', 'status');
    Object.assign(this.card.style, PANEL_BASE, {
      top: '84px',
      left: '50%',
      transform: 'translateX(-50%)',
      textAlign: 'center',
      pointerEvents: 'auto',
    });

    this.title = document.createElement('p');
    Object.assign(this.title.style, { margin: '0', fontWeight: '600', fontSize: '12px' });

    this.detail = document.createElement('p');
    Object.assign(this.detail.style, {
      margin: '4px 0 0',
      fontSize: '11px',
      lineHeight: '1.5',
      color: 'var(--hud-text-dim, #9fb3c8)',
      wordBreak: 'break-word',
    });

    this.retryButton = document.createElement('button');
    this.retryButton.type = 'button';
    this.retryButton.textContent = '重试';
    Object.assign(this.retryButton.style, {
      marginTop: '8px',
      padding: '5px 14px',
      borderRadius: '999px',
      border: '1px solid rgba(96, 165, 250, 0.55)',
      background: 'rgba(37, 99, 235, 0.28)',
      color: 'var(--hud-text, #e2ecf8)',
      font: 'inherit',
      cursor: 'pointer',
    });
    this.retryButton.addEventListener('click', () => {
      this.hideCard();
      this.options.onRetry();
    });

    this.walkButton = document.createElement('button');
    this.walkButton.type = 'button';
    Object.assign(this.walkButton.style, {
      position: 'absolute',
      right: '16px',
      bottom: '16px',
      display: 'none',
      padding: '8px 14px',
      borderRadius: '999px',
      border: '1px solid rgba(148, 163, 184, 0.4)',
      background: 'rgba(8, 18, 30, 0.82)',
      color: 'var(--hud-text, #e2ecf8)',
      font: '12px/1 system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif',
      cursor: 'pointer',
      pointerEvents: 'auto',
    });
    this.walkButton.addEventListener('click', () => this.toggleNavigation());
    document.addEventListener('keydown', this.onKeyDown);

    this.card.append(this.title, this.detail, this.retryButton);
    this.root.append(this.card, this.walkButton);
    parent.append(this.root);
  }

  setPhase(phase: ScenePhase, detail?: string): void {
    if (phase === 'ready') {
      this.hideCard();
      this.walkButton.style.display = 'block';
      this.syncWalkLabel();
      return;
    }
    if (phase === 'degraded') {
      this.walkButton.style.display = 'block';
      this.syncWalkLabel();
      this.showCard('三维场景已降级运行', detail ?? '部分子模块未挂载', { autoHideMs: 9000 });
      return;
    }
    if (phase === 'error') {
      this.walkButton.style.display = 'none';
      this.showCard('三维场景未启动', detail ?? '未知错误', { retry: true, tone: 'error' });
      return;
    }
    if (phase === 'disposed') {
      this.walkButton.style.display = 'none';
      this.hideCard();
      return;
    }
    this.walkButton.style.display = 'none';
    this.showCard(phase === 'mounting' ? '正在创建三维视口…' : '正在加载三维场景…', detail ?? '');
  }

  setNotice(message: string): void {
    if (!message) return;
    this.showCard('提示', message, { autoHideMs: 6000 });
  }

  dispose(): void {
    this.clearTimers();
    document.removeEventListener('keydown', this.onKeyDown);
    this.root.remove();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // The walk controller handles Escape on the canvas. Also allow exit after using the HUD.
    if (event.key === 'Escape' && !event.defaultPrevented && this.options.navigation.get() === 'walk') {
      this.options.navigation.set('orbit');
    }
  };

  private toggleNavigation(): void {
    const target = this.options.navigation.get() === 'walk' ? 'orbit' : 'walk';
    try {
      this.options.navigation.set(target);
    } catch (error) {
      this.showCard('无法切换相机模式', error instanceof Error ? error.message : String(error), { autoHideMs: 5000 });
    }
    this.syncWalkLabel();
  }

  syncWalkLabel(mode = this.options.navigation.get()): void {
    if (mode === 'orbit' && this.walkButton.getAttribute('aria-pressed') === 'true' &&
        this.title.textContent === '提示') this.hideCard();
    this.walkButton.setAttribute('aria-pressed', String(mode === 'walk'));
    this.walkButton.textContent = mode === 'walk'
      ? '退出漫游 (Esc)'
      : '漫游 (WASD)';
  }

  private showCard(title: string, detail: string, options: { retry?: boolean; autoHideMs?: number; tone?: 'info' | 'error' } = {}): void {
    if (this.cardTimer !== null) {
      clearTimeout(this.cardTimer);
      this.cardTimer = null;
    }
    this.title.textContent = title;
    this.detail.textContent = detail;
    this.detail.style.display = detail ? 'block' : 'none';
    this.retryButton.style.display = options.retry ? 'inline-block' : 'none';
    this.card.style.borderColor = options.tone === 'error'
      ? 'rgba(239, 68, 68, 0.62)'
      : 'rgba(148, 163, 184, 0.35)';
    this.card.style.display = 'block';
    if (options.autoHideMs !== undefined && options.autoHideMs > 0) {
      this.cardTimer = setTimeout(() => this.hideCard(), options.autoHideMs);
    }
  }

  private hideCard(): void {
    if (this.cardTimer !== null) {
      clearTimeout(this.cardTimer);
      this.cardTimer = null;
    }
    this.card.style.display = 'none';
  }

  private clearTimers(): void {
    if (this.cardTimer !== null) clearTimeout(this.cardTimer);
    this.cardTimer = null;
  }
}
