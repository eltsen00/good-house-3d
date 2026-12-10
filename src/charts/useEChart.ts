import {
  GaugeChart,
  LineChart,
  RadarChart,
  type GaugeSeriesOption,
  type LineSeriesOption,
  type RadarSeriesOption,
} from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  RadarComponent,
  TooltipComponent,
  type GridComponentOption,
  type LegendComponentOption,
  type MarkLineComponentOption,
  type RadarComponentOption,
  type TooltipComponentOption,
} from 'echarts/components';
import {
  init,
  use,
  type ComposeOption,
  type EChartsType,
} from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue';
import {
  markChartDirty,
  registerChartTask,
  unregisterChartTask,
} from './useChartScheduler';

use([
  RadarChart,
  GaugeChart,
  LineChart,
  RadarComponent,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

export type HouseChartOption = ComposeOption<
  | RadarSeriesOption
  | GaugeSeriesOption
  | LineSeriesOption
  | RadarComponentOption
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
  | MarkLineComponentOption
>;

let nextChartTaskId = 0;

export function useEChart(
  containerRef: Ref<HTMLElement | null>,
  getOption: () => HouseChartOption,
  getReplaceKey?: () => string | boolean,
): void {
  const taskId = `echart-task-${++nextChartTaskId}`;
  let chart: EChartsType | null = null;
  let resizeObserver: ResizeObserver | null = null;

  const handleResize = (): void => {
    const el = containerRef.value;
    if (!chart || !el || el.clientWidth <= 0 || el.clientHeight <= 0) {
      return;
    }
    chart.resize();
  };

  onMounted(() => {
    const el = containerRef.value;
    if (!el) {
      return;
    }

    chart = init(el, undefined, { renderer: 'canvas' });
    chart.setOption(getOption(), { notMerge: true });

    registerChartTask(taskId, (replace: boolean) => {
      if (!chart) {
        return;
      }
      chart.setOption(getOption(), { notMerge: replace });
    });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        handleResize();
      });
      resizeObserver.observe(el);
    }

    window.addEventListener('resize', handleResize);
  });

  watch(
    [getOption, (): string | boolean | undefined => getReplaceKey?.()],
    ([, nextKey], [, prevKey]) => {
      if (!chart) {
        return;
      }
      const shouldReplace = getReplaceKey !== undefined && nextKey !== prevKey;
      markChartDirty(taskId, shouldReplace);
    },
  );

  onBeforeUnmount(() => {
    unregisterChartTask(taskId);
    window.removeEventListener('resize', handleResize);
    if (resizeObserver !== null) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (chart !== null) {
      chart.dispose();
      chart = null;
    }
  });
}
