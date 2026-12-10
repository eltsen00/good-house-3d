<script setup lang="ts">
import { ref } from 'vue';
import { useEChart, type HouseChartOption } from '@/charts/useEChart';
import { useHouseStore } from '@/store/useHouseStore';

const store = useHouseStore();
const chartRef = ref<HTMLElement | null>(null);

useEChart(chartRef, (): HouseChartOption => {
  const isAlert = store.hasActiveAlert;
  const lineColor = isAlert ? '#ef4444' : '#38bdf8';
  const areaColor = isAlert
    ? 'rgba(239, 68, 68, 0.28)'
    : 'rgba(56, 189, 248, 0.26)';
  const { safety, comfort, green, smart } = store.scores;

  return {
    animationDuration: 260,
    animationDurationUpdate: 160,
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: 'rgba(9, 19, 34, 0.92)',
      borderColor: 'rgba(56, 189, 248, 0.42)',
      textStyle: {
        color: '#eaf3ff',
        fontSize: 10,
      },
    },
    radar: {
      center: ['50%', '52%'],
      radius: '62%',
      splitNumber: 4,
      axisNameGap: 6,
      axisName: {
        color: '#93acc7',
        fontSize: 10,
      },
      splitLine: {
        lineStyle: {
          color: 'rgba(148, 163, 184, 0.2)',
        },
      },
      splitArea: {
        areaStyle: {
          color: ['rgba(56, 189, 248, 0.03)', 'rgba(15, 23, 42, 0.14)'],
        },
      },
      axisLine: {
        lineStyle: {
          color: 'rgba(148, 163, 184, 0.24)',
        },
      },
      indicator: [
        { name: '安全', max: 100 },
        { name: '舒适', max: 100 },
        { name: '绿色', max: 100 },
        { name: '智慧', max: 100 },
      ],
    },
    series: [
      {
        type: 'radar',
        symbol: 'circle',
        symbolSize: 4,
        itemStyle: { color: lineColor },
        lineStyle: { color: lineColor, width: 2 },
        areaStyle: { color: areaColor },
        data: [
          {
            name: '四维评分',
            value: [safety, comfort, green, smart],
          },
        ],
      },
    ],
  };
});
</script>

<template>
  <div ref="chartRef" class="radar-chart-box" aria-label="四维综合评估雷达图" />
</template>

<style scoped>
.radar-chart-box {
  width: 100%;
  height: 124px;
}
</style>
