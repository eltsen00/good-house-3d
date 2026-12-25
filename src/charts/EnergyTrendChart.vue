<script setup lang="ts">
import { ref } from 'vue';
import { useEChart, type HouseChartOption } from '@/charts/useEChart';
import { useHouseStore } from '@/store/useHouseStore';

const store = useHouseStore();
const chartRef = ref<HTMLElement | null>(null);

useEChart(chartRef, (): HouseChartOption => {
  const series = store.hourlyEnergySeries;
  const hourIndex =
    store.comfort.sunHour >= 23
      ? 23
      : Math.max(0, Math.floor(store.comfort.sunHour));
  const currentHourLabel = series.hours[hourIndex] ?? '00:00';

  return {
    animationDuration: 240,
    animationDurationUpdate: 160,
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: 'rgba(9, 19, 34, 0.94)',
      borderColor: 'rgba(56, 189, 248, 0.42)',
      textStyle: { color: '#eaf3ff', fontSize: 10 },
      formatter: (params) => {
        const rows = Array.isArray(params) ? params : [params];
        const first = rows[0];
        const axisLabel =
          first && 'axisValueLabel' in first && first.axisValueLabel
            ? String(first.axisValueLabel)
            : '';
        let baseline = 0;
        let grid = 0;
        const lines: string[] = [axisLabel];
        for (const row of rows) {
          const val = typeof row.value === 'number' ? row.value : Number(row.value ?? 0);
          if (row.seriesName === '基准') {
            baseline = val;
          } else if (row.seriesName === '电网') {
            grid = val;
          }
          const marker = typeof row.marker === 'string' ? row.marker : '';
          lines.push(`${marker}${row.seriesName ?? ''}: ${val.toFixed(2)} kW`);
        }
        const saved = Math.max(0, baseline - grid);
        lines.push(
          `<span style="color:#86efac">净省负荷: ${saved.toFixed(2)} kW</span>`,
        );
        return lines.join('<br/>');
      },
    },
    legend: {
      top: 0,
      itemWidth: 10,
      itemHeight: 6,
      itemGap: 8,
      textStyle: { color: '#93acc7', fontSize: 9 },
      data: ['基准', '电网', '光伏'],
    },
    grid: {
      left: 26,
      right: 8,
      top: 26,
      bottom: 18,
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: series.hours,
      axisLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.24)' } },
      axisTick: { show: false },
      axisLabel: {
        color: '#6c86a3',
        fontSize: 9,
        interval: 5,
      },
    },
    yAxis: {
      type: 'value',
      name: 'kW',
      nameGap: 6,
      nameTextStyle: {
        color: '#6c86a3',
        fontSize: 9,
        align: 'right',
      },
      min: 0,
      splitNumber: 3,
      axisLabel: {
        color: '#6c86a3',
        fontSize: 9,
      },
      splitLine: {
        lineStyle: { color: 'rgba(148, 163, 184, 0.12)' },
      },
    },
    series: [
      {
        name: '基准',
        type: 'line',
        showSymbol: false,
        smooth: true,
        lineStyle: {
          color: '#64748b',
          width: 1.5,
          type: 'dashed',
        },
        itemStyle: { color: '#64748b' },
        data: series.baselineLoadKw,
      },
      {
        name: '电网',
        type: 'line',
        showSymbol: false,
        smooth: true,
        lineStyle: { color: '#38bdf8', width: 2 },
        itemStyle: { color: '#38bdf8' },
        areaStyle: { color: 'rgba(56, 189, 248, 0.16)' },
        markLine: {
          symbol: 'none',
          silent: true,
          lineStyle: {
            color: '#f59e0b',
            type: 'dashed',
            width: 1,
          },
          label: { show: false },
          data: [{ xAxis: currentHourLabel }],
        },
        data: series.currentGridKw,
      },
      {
        name: '光伏',
        type: 'line',
        showSymbol: false,
        smooth: true,
        lineStyle: { color: '#22c55e', width: 1.8 },
        itemStyle: { color: '#22c55e' },
        areaStyle: { color: 'rgba(34, 197, 94, 0.14)' },
        data: series.solarGenerationKw,
      },
    ],
  };
});
</script>

<template>
  <div ref="chartRef" class="trend-chart-box" aria-label="24小时能耗与光伏发电对比折线图" />
</template>

<style scoped>
.trend-chart-box {
  width: 100%;
  height: 126px;
}
</style>
