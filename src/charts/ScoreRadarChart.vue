<script setup lang="ts">
import { ref } from 'vue';
import { useEChart, type HouseChartOption } from '@/charts/useEChart';
import { useHouseStore } from '@/store/useHouseStore';

const store = useHouseStore();
const chartRef = ref<HTMLElement | null>(null);

useEChart(chartRef, (): HouseChartOption => {
  const isAlert = store.hasActiveAlert;
  const lineColor = isAlert ? '#cf4234' : '#b8532f';
  const areaColor = isAlert
    ? 'rgba(207, 66, 52, 0.24)'
    : 'rgba(184, 83, 47, 0.22)';
  const { safety, comfort, green, smart } = store.scores;

  return {
    animationDuration: 260,
    animationDurationUpdate: 160,
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: 'rgba(255, 253, 249, 0.96)',
      borderColor: 'rgba(184, 83, 47, 0.32)',
      textStyle: {
        color: '#2e241d',
        fontSize: 10,
      },
    },
    radar: {
      center: ['50%', '52%'],
      radius: '62%',
      splitNumber: 4,
      axisNameGap: 6,
      axisName: {
        color: '#6d5e52',
        fontSize: 10,
        fontWeight: 600,
      },
      splitLine: {
        lineStyle: {
          color: 'rgba(124, 98, 76, 0.18)',
        },
      },
      splitArea: {
        areaStyle: {
          color: ['rgba(255, 253, 249, 0.5)', 'rgba(236, 227, 215, 0.26)'],
        },
      },
      axisLine: {
        lineStyle: {
          color: 'rgba(124, 98, 76, 0.22)',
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
        symbolSize: 5,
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
