<script setup lang="ts">
import VillaMap from '../modules/interaction/VillaMap.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getLutTable } from '@/store/colorPhysics';
import { useHouseStore } from '@/store/useHouseStore';
import {
  computeIdwScalarGrid,
  extractMarchingSquaresSegments,
  getCameraFrustum2D,
  hitTestMinimapRoom,
  MINIMAP_ROOMS,
  MINIMAP_WORLD_BOUNDS,
  type MinimapMode,
} from '@/ui/minimapField';

interface WindParticle {
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
}

const store = useHouseStore();
const canvasRef = ref<HTMLCanvasElement | null>(null);
const mode = ref<MinimapMode>('temperature');
const legacy = ref(false);
const collapsed = ref<boolean>(false);

const CSS_WIDTH = 246;
const CSS_HEIGHT = 122;

// Pre-allocated offscreen rasterizer for zero-GC ImageData updates
const GRID_COLS = 44;
const GRID_ROWS = 34;
let offscreenCanvas: HTMLCanvasElement | null = null;
let offscreenCtx: CanvasRenderingContext2D | null = null;
let offscreenImage: ImageData | null = null;

// Pre-allocated wind particle pool (zero GC during rAF)
const WIND_PARTICLE_COUNT = 32;
const windParticles: WindParticle[] = Array.from(
  { length: WIND_PARTICLE_COUNT },
  (_, index) => ({
    x: -5.5 + (index % 8) * 1.4,
    z: 2.8 - Math.floor(index / 8) * 1.6,
    vx: 0.04 + (index % 3) * 0.015,
    vz: -0.11 - (index % 4) * 0.02,
    life: (index % 10) / 10,
  }),
);

let animRafId: number | null = null;
let lastFrameTime = 0;

const needsAnimation = computed<boolean>(
  () => legacy.value && !collapsed.value && (store.comfort.windowOpen || store.safety.fireAlarmActive),
);

function worldToCanvas(worldX: number, worldZ: number): readonly [number, number] {
  const { minX, maxX, minZ, maxZ } = MINIMAP_WORLD_BOUNDS;
  const u = (worldX - minX) / (maxX - minX);
  const v = (worldZ - minZ) / (maxZ - minZ);
  return [u * CSS_WIDTH, v * CSS_HEIGHT];
}

function canvasToWorld(px: number, py: number): readonly [number, number] {
  const { minX, maxX, minZ, maxZ } = MINIMAP_WORLD_BOUNDS;
  const u = Math.max(0, Math.min(1, px / CSS_WIDTH));
  const v = Math.max(0, Math.min(1, py / CSS_HEIGHT));
  return [minX + u * (maxX - minX), minZ + v * (maxZ - minZ)];
}

function ensureOffscreen(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (!offscreenCanvas) {
    offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = GRID_COLS;
    offscreenCanvas.height = GRID_ROWS;
    offscreenCtx = offscreenCanvas.getContext('2d');
    if (offscreenCtx) {
      offscreenImage = offscreenCtx.createImageData(GRID_COLS, GRID_ROWS);
    }
  }
  return offscreenCtx;
}

function renderMinimap(nowMs = 0): void {
  const canvas = canvasRef.value;
  if (!legacy.value || !canvas || collapsed.value) {
    return;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const targetW = Math.round(CSS_WIDTH * dpr);
  const targetH = Math.round(CSS_HEIGHT * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, CSS_WIDTH, CSS_HEIGHT);

  // 1. Background plot
  ctx.fillStyle = '#071324';
  ctx.fillRect(0, 0, CSS_WIDTH, CSS_HEIGHT);

  // 2. Scientific IDW Scalar Field + LUT ImageData + Marching Squares isolines
  if (mode.value !== 'plan') {
    const activeMode = mode.value;
    const grid = computeIdwScalarGrid(store.$state, activeMode, GRID_COLS, GRID_ROWS);
    const oCtx = ensureOffscreen();
    if (oCtx && offscreenCanvas && offscreenImage) {
      const lut = getLutTable(activeMode);
      const data = offscreenImage.data;
      const span = Math.max(1e-5, grid.maxVal - grid.minVal);

      for (let i = 0; i < grid.values.length; i += 1) {
        const val = grid.values[i] ?? grid.minVal;
        const t = Math.max(0, Math.min(1, (val - grid.minVal) / span));
        const lutOffset = Math.round(t * 255) * 4;
        const pxOffset = i * 4;
        data[pxOffset] = lut[lutOffset] ?? 0;
        data[pxOffset + 1] = lut[lutOffset + 1] ?? 0;
        data[pxOffset + 2] = lut[lutOffset + 2] ?? 0;
        data[pxOffset + 3] = 150;
      }

      oCtx.putImageData(offscreenImage, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(offscreenCanvas, 0, 0, CSS_WIDTH, CSS_HEIGHT);
    }

    // Marching Squares isoline contours (adaptive + comfort reference levels)
    let fieldMin = Infinity;
    let fieldMax = -Infinity;
    for (let i = 0; i < grid.values.length; i += 1) {
      const v = grid.values[i] ?? 0;
      if (v < fieldMin) fieldMin = v;
      if (v > fieldMax) fieldMax = v;
    }
    const fieldSpan = fieldMax - fieldMin;
    const isoLevels =
      fieldSpan > 0.35
        ? [
            fieldMin + fieldSpan * 0.25,
            fieldMin + fieldSpan * 0.5,
            fieldMin + fieldSpan * 0.75,
          ]
        : activeMode === 'temperature'
          ? [22, 25, 28]
          : [200, 450, 700];
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.38)';
    ctx.beginPath();
    for (let l = 0; l < isoLevels.length; l += 1) {
      const segs = extractMarchingSquaresSegments(grid, isoLevels[l]!);
      for (let s = 0; s < segs.length; s += 1) {
        const seg = segs[s]!;
        ctx.moveTo(seg.x1 * CSS_WIDTH, seg.y1 * CSS_HEIGHT);
        ctx.lineTo(seg.x2 * CSS_WIDTH, seg.y2 * CSS_HEIGHT);
      }
    }
    ctx.stroke();
  }

  // 3. Orthogonal room walls & labels
  ctx.font = '10px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < MINIMAP_ROOMS.length; i += 1) {
    const room = MINIMAP_ROOMS[i]!;
    const [x0, y0] = worldToCanvas(room.x, room.z);
    const [x1, y1] = worldToCanvas(room.x + room.w, room.z + room.h);
    const rw = x1 - x0;
    const rh = y1 - y0;
    const isActiveRoom = store.activePresetCamera === room.cameraId && room.isIndoor;

    ctx.fillStyle = room.isIndoor
      ? isActiveRoom
        ? 'rgba(56, 189, 248, 0.14)'
        : 'rgba(10, 22, 40, 0.28)'
      : 'rgba(16, 185, 129, 0.08)';
    ctx.fillRect(x0, y0, rw, rh);

    ctx.lineWidth = room.isIndoor ? 1.2 : 0.9;
    ctx.strokeStyle = isActiveRoom
      ? 'rgba(56, 189, 248, 0.82)'
      : room.isIndoor
        ? 'rgba(148, 163, 184, 0.56)'
        : 'rgba(34, 197, 94, 0.36)';
    ctx.strokeRect(x0, y0, rw, rh);

    ctx.fillStyle = 'rgba(234, 243, 255, 0.88)';
    ctx.fillText(room.label, x0 + rw * 0.5, y0 + rh * 0.5);
  }

  // 4. Cross-ventilation 2D flow particles when windowOpen === true
  if (store.comfort.windowOpen) {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.82)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < windParticles.length; i += 1) {
      const p = windParticles[i]!;
      p.x += p.vx;
      p.z += p.vz;
      p.life += 0.03;
      if (p.z < -5.8 || p.x > 6.6 || p.life > 1) {
        p.x = -5.2 + ((i * 1.37) % 10.4);
        p.z = 3.2 - (i % 3) * 0.4;
        p.life = 0;
      }
      const [px, py] = worldToCanvas(p.x, p.z);
      const [tx, ty] = worldToCanvas(p.x - p.vx * 3.5, p.z - p.vz * 3.5);
      ctx.moveTo(tx, ty);
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // 5. Fire alarm pulse & green evacuation path when fireAlarmActive === true
  if (store.safety.fireAlarmActive) {
    const isLivingFire = store.safety.fireLocation === 'living';
    const fireX = isLivingFire ? 0.8 : -4.2;
    const fireZ = 0.6;
    const [fx, fy] = worldToCanvas(fireX, fireZ);
    const pulse = ((nowMs * 0.002) % 1);
    const radius = 5 + pulse * 18;

    ctx.beginPath();
    ctx.arc(fx, fy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - pulse) * 0.9})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(fx, fy, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();

    // Green evacuation route toward South courtyard exit
    const [ex1, ey1] = worldToCanvas(isLivingFire ? 0.5 : -1.5, 0.8);
    const [ex2, ey2] = worldToCanvas(0.0, 2.8);
    const [ex3, ey3] = worldToCanvas(0.0, 5.2);
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineDashOffset = -(nowMs * 0.02);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ex1, ey1);
    ctx.lineTo(ex2, ey2);
    ctx.lineTo(ex3, ey3);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Sun direction vector L indicator (top-right corner compass)
  const sun = store.sunGeometry;
  if (sun.altitudeDeg > 0) {
    const cx = CSS_WIDTH - 16;
    const cy = 16;
    const sx = sun.direction.x;
    const sz = sun.direction.z;
    const sLen = Math.hypot(sx, sz) || 1;
    const ux = (sx / sLen) * 9;
    const uy = (sz / sLen) * 9;

    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - ux, cy - uy);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // 7. Active camera position & FOV frustum sector
  const frustum = getCameraFrustum2D(store.activePresetCamera);
  const [camPx, camPy] = worldToCanvas(frustum.x, frustum.z);

  if (frustum.isOverhead) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 2]);
    ctx.strokeRect(camPx - 28, camPy - 20, 56, 40);
    ctx.setLineDash([]);
  } else {
    const baseAngle = Math.atan2(frustum.dirZ, frustum.dirX);
    const halfFov = frustum.fovRad * 0.5;
    const rPx = (frustum.range / (MINIMAP_WORLD_BOUNDS.maxX - MINIMAP_WORLD_BOUNDS.minX)) * CSS_WIDTH;

    ctx.beginPath();
    ctx.moveTo(camPx, camPy);
    ctx.arc(camPx, camPy, rPx, baseAngle - halfFov, baseAngle + halfFov);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(camPx, camPy, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.strokeStyle = '#082f49';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

function stopLoop(): void {
  if (animRafId !== null) {
    cancelAnimationFrame(animRafId);
    animRafId = null;
  }
}

function tickLoop(timestamp: number): void {
  if (!needsAnimation.value) {
    animRafId = null;
    return;
  }
  if (timestamp - lastFrameTime >= 40) {
    lastFrameTime = timestamp;
    renderMinimap(timestamp);
  }
  animRafId = requestAnimationFrame(tickLoop);
}

function syncLoop(): void {
  if (needsAnimation.value) {
    if (animRafId === null) {
      animRafId = requestAnimationFrame(tickLoop);
    }
  } else {
    stopLoop();
    renderMinimap(performance.now());
  }
}

function handleCanvasClick(event: MouseEvent): void {
  const canvas = canvasRef.value;
  if (!canvas) {
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / Math.max(1, rect.width)) * CSS_WIDTH;
  const py = ((event.clientY - rect.top) / Math.max(1, rect.height)) * CSS_HEIGHT;
  const [worldX, worldZ] = canvasToWorld(px, py);
  const room = hitTestMinimapRoom(worldX, worldZ);
  if (room) {
    store.setActivePresetCamera(room.cameraId);
  }
}

onMounted(() => {
  renderMinimap(performance.now());
  syncLoop();
});

watch(
  [
    legacy,
    () => mode.value,
    () => collapsed.value,
    () => store.activePresetCamera,
    () => store.comfort.sunHour,
    () => store.comfort.windowOpen,
    () => store.comfort.ecoWindowEnabled,
    () => store.comfort.indoorTemp,
    () => store.comfort.daylightLux,
    () => store.smart.livingLightOn,
    () => store.smart.curtainOpenRatio,
    () => store.smart.acRunning,
    () => store.safety.fireAlarmActive,
    () => store.safety.fireLocation,
  ],
  () => {
    syncLoop();
    if (!needsAnimation.value && !collapsed.value) {
      renderMinimap(performance.now());
    }
  },
  { flush: 'post' },
);

onBeforeUnmount(() => {
  stopLoop();
});
</script>

<template>
  <VillaMap v-if="!legacy" @environment="legacy=true; mode='daylight'; collapsed=false" />
  <button
    v-else-if="collapsed"
    type="button"
    class="hud-minimap-collapsed hud-surface hud-interactive"
    @click="collapsed = false"
  >
    2D 平面图 ›
  </button>

  <section
    v-else
    class="hud-minimap-card hud-surface hud-interactive"
    aria-label="正交投影科学可视化小地图"
  >
    <div class="minimap-head">
      <span class="minimap-title">环境示意</span>
      <div class="minimap-controls">
        <button
          type="button"
          class="minimap-chip"
          :class="{ 'is-active': mode === 'temperature' }"
          @click="mode = 'temperature'"
        >
          温度场
        </button>
        <button
          type="button"
          class="minimap-chip"
          :class="{ 'is-active': mode === 'daylight' }"
          @click="mode = 'daylight'"
        >
          采光场
        </button>
        <button
          type="button"
          class="minimap-chip"
          @click="legacy = false"
        >
          返回地图
        </button>
        <button
          type="button"
          class="minimap-chip"
          aria-label="收起小地图"
          @click="collapsed = true"
        >
          －
        </button>
      </div>
    </div>

    <canvas
      ref="canvasRef"
      class="minimap-canvas"
      title="点击房间可快速切换 3D 预设视点"
      @click="handleCanvasClick"
    />
  </section>
</template>

<style scoped>
.minimap-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.minimap-title {
  font-size: 11px;
  font-weight: 700;
  color: #cfe3f8;
  white-space: nowrap;
}

.minimap-controls {
  display: flex;
  align-items: center;
  gap: 3px;
}

.minimap-chip {
  border: 1px solid rgba(148, 163, 184, 0.24);
  background: rgba(255, 255, 255, 0.05);
  color: var(--hud-text-muted);
  border-radius: 5px;
  padding: 1px 5px;
  font-size: 10px;
  cursor: pointer;
  white-space: nowrap;
}

.minimap-chip.is-active {
  background: rgba(56, 189, 248, 0.24);
  border-color: var(--hud-border-strong);
  color: #f0f9ff;
}

.minimap-canvas {
  width: 100%;
  height: 122px;
  display: block;
  border-radius: 8px;
  border: 1px solid rgba(148, 163, 184, 0.18);
  cursor: crosshair;
}
</style>
