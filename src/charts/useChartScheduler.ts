export const CHART_THROTTLE_HZ = 14;
export const CHART_MIN_INTERVAL_MS = 1000 / CHART_THROTTLE_HZ;

export interface ChartSchedulerStats {
  readonly registeredCount: number;
  readonly dirtyRequests: number;
  readonly flushBatches: number;
  readonly flushedTaskCount: number;
}

interface ScheduledTask {
  readonly id: string;
  readonly flush: (replace: boolean) => void;
  dirty: boolean;
  needsReplace: boolean;
}

const tasks = new Map<string, ScheduledTask>();
let rafHandle: number | null = null;
let fallbackTimerHandle: ReturnType<typeof setTimeout> | null = null;
let lastFlushTimestamp = 0;

let dirtyRequests = 0;
let flushBatches = 0;
let flushedTaskCount = 0;

function hasPendingDirty(): boolean {
  for (const task of tasks.values()) {
    if (task.dirty) {
      return true;
    }
  }
  return false;
}

function getNowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function cancelPendingFrame(): void {
  if (rafHandle !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(rafHandle);
    rafHandle = null;
  }
  if (fallbackTimerHandle !== null) {
    clearTimeout(fallbackTimerHandle);
    fallbackTimerHandle = null;
  }
}

export function flushDirtyCharts(now = getNowMs()): number {
  lastFlushTimestamp = now;
  let count = 0;

  for (const task of tasks.values()) {
    if (!task.dirty) {
      continue;
    }
    const replace = task.needsReplace;
    task.dirty = false;
    task.needsReplace = false;
    task.flush(replace);
    count += 1;
  }

  if (count > 0) {
    flushBatches += 1;
    flushedTaskCount += count;
  }
  return count;
}

function stepScheduler(timestamp: number): void {
  rafHandle = null;
  fallbackTimerHandle = null;

  if (!hasPendingDirty()) {
    return;
  }

  if (lastFlushTimestamp > 0 && timestamp - lastFlushTimestamp < CHART_MIN_INTERVAL_MS) {
    schedulePump();
    return;
  }

  flushDirtyCharts(timestamp);

  if (hasPendingDirty()) {
    schedulePump();
  }
}

function schedulePump(): void {
  if (rafHandle !== null || fallbackTimerHandle !== null) {
    return;
  }
  if (typeof requestAnimationFrame === 'function') {
    rafHandle = requestAnimationFrame(stepScheduler);
  } else {
    fallbackTimerHandle = setTimeout(() => {
      stepScheduler(getNowMs());
    }, Math.ceil(CHART_MIN_INTERVAL_MS));
  }
}

export function registerChartTask(
  id: string,
  flush: (replace: boolean) => void,
): void {
  tasks.set(id, {
    id,
    flush,
    dirty: false,
    needsReplace: false,
  });
}

export function markChartDirty(id: string, replace = false): void {
  const task = tasks.get(id);
  if (!task) {
    return;
  }
  dirtyRequests += 1;
  task.dirty = true;
  task.needsReplace = task.needsReplace || replace;
  schedulePump();
}

export function unregisterChartTask(id: string): void {
  tasks.delete(id);
  if (tasks.size === 0 || !hasPendingDirty()) {
    cancelPendingFrame();
  }
}

export function getChartSchedulerStats(): ChartSchedulerStats {
  return {
    registeredCount: tasks.size,
    dirtyRequests,
    flushBatches,
    flushedTaskCount,
  };
}
