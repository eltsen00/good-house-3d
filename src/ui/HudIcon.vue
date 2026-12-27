<script setup lang="ts">
defineProps<{ name: string; size?: number }>();
const paths: Record<string,string> = {
  overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  safety:'M12 2 3.5 5v6c0 5 4.8 9.5 8.5 11 3.7-1.5 8.5-6 8.5-11V5z M8.5 11.5l2.5 2.6 4.9-5',
  comfort:'M3 8h10a3 3 0 1 0-3-3 M2 12h17a2.5 2.5 0 1 0-2.5-2.5 M4 16h10a3 3 0 1 1-3 3',
  green:'M4 17C0 4 13 6 21 3c0 10-2 19-14 16 M3 21l12-11',
  smart:'M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3M5 5h14v14H5zM9 9h6v6H9z',
  hide:'M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5',
  show:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  chart:'M4 20V10m8 10V4m8 16v-7',
  arrow:'m6 9 6 6 6-6',
  left:'m14 6-6 6 6 6',
  right:'m10 6 6 6-6 6',
  reset:'M3 10a9 9 0 1 1 1.8 8 M3 4v6h6',
  camera:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  moon:'M20.5 14A9 9 0 1 1 10 3a8.5 8.5 0 0 0 10.5 11Z',
  rain:'M6 14a4 4 0 0 1-.7-7.94A6 6 0 0 1 16.6 7H18a3.5 3.5 0 1 1 0 7H6Z M8 17l-1 3m6-3-1.5 5M18 17l-1 3',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  adjust:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0m7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
};
</script>
<template>
  <svg :width="size??18" :height="size??18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]"/>
  </svg>
</template>
