<script setup lang="ts">
import {ref, watch, onMounted} from 'vue';
import {levels} from './villaFloors';
import {fraction, ramp,type Field,type Metric} from './roomFields';

const props=defineProps<{index:number;values:Field;metric:Metric}>();
const canvas=ref<HTMLCanvasElement>();
// The same 16 m square as floorImages. Compute the spatial kernels once
// per floor. An update recolours a small bitmap, never the WebGL scene.
const size=176;
let image:ImageData;
let weights:{id:string;w:Float32Array}[]=[];
let previous='';
function render(){
  const ctx=canvas.value?.getContext('2d');
  if(!ctx)return;
  const activity=props.metric==='dwell';
  const key=props.index+'-'+activity;
  if(key!==previous){
    previous=key;
    image=ctx.createImageData(size,size);
    weights=levels[props.index]!.rooms.filter(r=>props.values[r.id]).map(({id,bounds:[x,z,u,v]})=>{
      const w=new Float32Array(size*size);
      const rx=(u-x)/2,rz=(v-z)/2;
      for(let i=0;i<w.length;++i){
        const px=(i%size+.5)*16/size-8,pz=(Math.floor(i/size)+.5)*16/size-6.6;
        const dx=Math.abs(px-x-rx),dz=Math.abs(pz-z-rz);
        // Quiet edges and a slightly stronger centre, with limited mixing
        // across partitions. Dwell hotspots stay close to the occupied area.
        const edge=Math.max(0,dx-rx+.39)**2+Math.max(0,dz-rz+.39)**2;
        const dist=(dx/rx)**2+(dz/rz)**2;
        w[i]=Math.exp(-edge*4.4-dist*(activity?1.12:.29));
      }
      return {id,w};
    });
  }
  const samples=weights.map(({id})=>fraction(props.metric,props.values[id]!.value));
  const pixels=image.data;
  for(let i=0;i<size*size;++i){
    let total=0,intensity=0;
    for(let k=0;k<weights.length;k++){
      const w=weights[k]!.w[i]!;
      total+=w;
      intensity+=w*samples[k]!;
    }
    const t=activity?intensity:total?intensity/total:0;
    const c=ramp[Math.round(255*Math.min(1,t))]!;
    const j=4*i;
    pixels[j]=c[0]!;pixels[j+1]=c[1]!;pixels[j+2]=c[2]!;
    pixels[j+3]=activity?185*Math.sqrt(intensity):140*Math.min(total,1);
  }
  ctx.putImageData(image,0,0);
}
onMounted(render);
watch(()=>[props.values,props.index,props.metric],render,{flush:'post'});
</script>
<template><canvas ref="canvas" aria-hidden="true" :width="size" :height="size"/></template>
