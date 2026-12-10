<script setup lang="ts">
import { computed, ref } from 'vue';
import { useEChart, type HouseChartOption } from '@/charts/useEChart';
import { sampleTemperatureColor } from '@/store/colorPhysics';
import { useHouseStore } from '@/store/useHouseStore';

const store = useHouseStore();
const chartRef = ref<HTMLElement | null>(null);

const isGreenMode = computed<boolean>(() => store.activeTab === 'green');

useEChart(
  chartRef,
  (): HouseChartOption => {
    if (isGreenMode.value) {
      return {
        animationDuration: 260,
        animationDurationUpdate: 160,
        tooltip: {
          confine: true,
          backgroundColor: 'rgba(9, 19, 34, 0.92)',
          borderColor: 'rgba(34, 197, 94, 0.45)',
          textStyle: { color: '#eaf3ff', fontSize: 10 },
        },
        series: [
          {
            type: 'gauge',
            center: ['50%', '54%'],
            radius: '90%',
            startAngle: 205,
            endAngle: -25,
            min: 0,
            max: 2.8,
            splitNumber: 2,
            progress: {
              show: true,
              width: 7,
              itemStyle: { color: '#22c55e' },
            },
            axisLine: {
              lineStyle: {
                width: 7,
                color: [[1, 'rgba(148, 163, 184, 0.2)']],
              },
            },
            pointer: {
              show: true,
              length: '52%',
              width: 3,
              itemStyle: { color: '#86efac' },
            },
            axisTick: { show: false },
            splitLine: {
              length: 6,
              distance: -7,
              lineStyle: { color: 'rgba(148, 163, 184, 0.35)', width: 1 },
            },
            axisLabel: {
              show: false,
            },
            title: {
              offsetCenter: [0, '68%'],
              fontSize: 10,
              color: '#93acc7',
            },
            detail: {
              valueAnimation: true,
              formatter: '{value} kW',
              fontSize: 13,
              fontWeight: 700,
              color: '#eaf3ff',
              offsetCenter: [0, '34%'],
            },
            data: [{ value: store.green.solarPowerKw, name: '光伏实时功率' }],
          },
        ],
      };
    }

    const tempColor = sampleTemperatureColor(store.comfort.indoorTemp).hex;

    return {
      animationDuration: 260,
      animationDurationUpdate: 160,
      tooltip: {
        confine: true,
        backgroundColor: 'rgba(9, 19, 34, 0.92)',
        borderColor: 'rgba(56, 189, 248, 0.45)',
        textStyle: { color: '#eaf3ff', fontSize: 10 },
      },
      series: [
        {
          type: 'gauge',
          center: ['50%', '54%'],
          radius: '90%',
          startAngle: 205,
          endAngle: -25,
          min: 14,
          max: 40,
          splitNumber: 2,
          axisLine: {
            lineStyle: {
              width: 7,
              color: [
                [0.308, '#38bdf8'],
                [0.462, '#22c55e'],
                [1, '#f59e0b'],
              ],
            },
          },
          pointer: {
            show: true,
            length: '52%',
            width: 3,
            itemStyle: { color: tempColor },
          },
          axisTick: { show: false },
          splitLine: {
            length: 6,
            distance: -7,
            lineStyle: { color: 'rgba(148, 163, 184, 0.35)', width: 1 },
          },
          axisLabel: {
            show: false,
          },
          title: {
            offsetCenter: [0, '68%'],
            fontSize: 10,
            color: '#93acc7',
          },
          detail: {
            valueAnimation: true,
            formatter: '{value} °C',
            fontSize: 13,
            fontWeight: 700,
            color: tempColor,
            offsetCenter: [0, '34%'],
          },
          data: [{ value: store.comfort.indoorTemp, name: '室内实时温度' }],
        },
      ],
    };
  },
  () => (isGreenMode.value ? 'green' : 'env'),
);
</script>

<template>
  <div class="gauge-wrap">
    <div ref="chartRef" class="gauge-chart-box" aria-label="环境与能源仪表盘" />
    <div v-if="isGreenMode" class="gauge-sub-grid">
      <div class="gauge-sub-cell">
        <span class="gauge-sub-label">电网</span>
        <strong class="gauge-sub-val">{{ store.green.gridPowerUsageKw }} kW</strong>
      </div>
      <div class="gauge-sub-cell">
        <span class="gauge-sub-label">节电</span>
        <strong class="gauge-sub-val">{{ store.green.dailySavedKwh }} kWh</strong>
      </div>
      <div class="gauge-sub-cell">
        <span class="gauge-sub-label">节水</span>
        <strong class="gauge-sub-val">{{ store.green.waterSavedLiters }} L</strong>
      </div>
    </div>
    <div v-else class="gauge-sub-grid">
      <div class="gauge-sub-cell">
        <span class="gauge-sub-label">湿度</span>
        <strong class="gauge-sub-val">{{ store.comfort.humidity }}%</strong>
      </div>
      <div class="gauge-sub-cell">
        <span class="gauge-sub-label">噪音</span>
        <strong class="gauge-sub-val">{{ store.comfort.noiseDb }} dB</strong>
      </div>
      <div class="gauge-sub-cell">
        <span class="gauge-sub-label">照度</span>
        <strong class="gauge-sub-val">{{ store.comfort.daylightLux }} lx</strong>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gauge-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.gauge-chart-box {
  width: 100%;
  height: 98px;
}

.gauge-sub-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}

.gauge-sub-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 3px 4px;
  border-radius: 5px;
  background: rgba(6, 15, 29, 0.55);
  border: 1px solid rgba(148, 163, 184, 0.14);
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
}

.gauge-sub-label {
  font-size: 9px;
  color: var(--hud-text-dim);
}

.gauge-sub-val {
  font-size: 10px;
  font-weight: 600;
  color: var(--hud-text);
  white-space: nowrap;
}
</style>
