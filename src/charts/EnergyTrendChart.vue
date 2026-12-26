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
  const currentSolarVal = series.solarGenerationKw[hourIndex] ?? 0;

  return {
    animationDuration: 240,
    animationDurationUpdate: 160,
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: 'rgba(255, 253, 249, 0.96)',
      borderColor: 'rgba(184, 83, 47, 0.32)',
      textStyle: { color: '#2e241d', fontSize: 10 },
      formatter: (params) => {
        const rows = Array.isArray(params) ? params : [params];
        const first = rows[0];
        const axisLabel =
          first && 'axisValueLabel' in first && first.axisValueLabel
            ? String(first.axisValueLabel)
            : '';
        let baseline = 0;
        let grid = 0;
        const lines: string[] = [`<strong>${axisLabel}</strong>`];
        for (const row of rows) {
          const val =
            typeof row.value === 'number' ? row.value : Number(row.value ?? 0);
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
          `<span style="color:#2d6a3e;font-weight:600">净省负荷: ${saved.toFixed(2)} kW</span>`,
        );
        return lines.join('<br/>');
      },
    },
    grid: {
      left: 6,
      right: 8,
      top: 12,
      bottom: 20,
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: series.hours,
      axisLine: { lineStyle: { color: 'rgba(124, 98, 76, 0.2)' } },
      axisTick: { show: false },
      axisLabel: {
        color: '#8f7f72',
        fontSize: 9,
        interval: 5,
        formatter: (value: string) => value.slice(0, 2),
      },
    },
    yAxis: {
      type: 'value',
      show: false,
      min: 0,
    },
    series: [
      {
        name: '基准',
        type: 'line',
        showSymbol: false,
        smooth: true,
        lineStyle: {
          color: '#d2a286',
          width: 1.5,
          type: 'dashed',
        },
        itemStyle: { color: '#d2a286' },
        data: series.baselineLoadKw,
      },
      {
        name: '电网',
        type: 'line',
        showSymbol: false,
        smooth: true,
        lineStyle: { color: '#6ead58', width: 1.6, opacity: 0.72 },
        itemStyle: { color: '#6ead58' },
        data: series.currentGridKw,
      },
      {
        name: '光伏',
        type: 'line',
        showSymbol: false,
        smooth: true,
        lineStyle: { color: '#b8532f', width: 2.2 },
        itemStyle: { color: '#b8532f' },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(184, 83, 47, 0.34)' },
              { offset: 1, color: 'rgba(184, 83, 47, 0.02)' },
            ],
          },
        },
        markPoint: {
          symbol: 'circle',
          symbolSize: 7,
          silent: true,
          label: { show: false },
          itemStyle: {
            color: '#b8532f',
            borderColor: '#fffdf9',
            borderWidth: 2,
          },
          data: [{ name: '当前时段', coord: [currentHourLabel, currentSolarVal] }],
        },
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
  height: 118px;
}
</style>
