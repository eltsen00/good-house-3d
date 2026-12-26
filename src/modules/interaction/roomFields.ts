import {computeComfortMetrics} from '../../store/simulationEngine';
import type { HouseState } from '../../types/houseState';
import {levels} from './villaFloors';

export const metrics={
  temp:{name:'温度',unit:'°C',low:22,high:29},
  humidity:{name:'湿度',unit:'%',low:35,high:72},
  light:{name:'自然采光',unit:'lx',low:0,high:550},
  pm:{name:'PM2.5',unit:'μg/m³',low:5,high:50},
  dwell:{name:'家庭活动',unit:'人·分',low:0,high:540},
};
export type Metric=keyof typeof metrics;
export type Field=Record<string,{value:number;color:string}>;
export const windows = [
  {label:'清晨',from:6,to:9},{label:'白天',from:9,to:17},
  {label:'傍晚',from:17,to:22},{label:'深夜',from:22,to:24},
  {label:'全天',from:0,to:24},{label:'凌晨',from:0,to:6}
];
// Example household schedule. Integrate overlaps with the requested interval
// in person-minutes, including simultaneous visits by multiple residents.
const visits:[string,number,number,number][]=[
  ['senior',0,6.5,1],['middle',0,7,1],['master',0,6.5,2],
  ['kitchen',6.5,8,2],['dining',8,8.5,4],['bath1',6.5,6.75,1],
  ['living',8.5,11,1],['study3',9,12,1],['kitchen',11,12,1],
  ['dining',12,13,2],['senior',13,14.5,1],['study2',14,16.5,1],
  ['fitness',7,7.5,1],['family',15,16.5,1],['kitchen',17,18,1],['dining',18,18.75,4],
  ['living',18.75,21,4],['bath2',21,21.5,1],['bath3',21,21.5,1],
  ['senior',21,24,1],['middle',21.5,24,1],['master',22,24,2],
];
export function dwell(id:string,from:number,to:number){
  return Math.round(visits.reduce((total,[room,start,end,people])=>total+
    (id===room ? Math.max(0,Math.min(to,end)-Math.max(from,start))*people*60 : 0),0));
}
function environment(s:HouseState,id:string,floor:number,wet:boolean,base:Pick<HouseState['comfort'],'indoorTemp'|'humidity'>){
  const {sunHour:h,windowOpen,humidity,indoorTemp}=s.comfort;
  const sunny=Math.max(0,Math.sin((h-6)*Math.PI/13));
  const cooking=id==='kitchen' && ((h>=6&&h<9)||(h>=11&&h<13)||(h>=17&&h<19));
  const vent=windowOpen?(id==='living'?1:floor===0?.34:.08):0;
  // The thermostat and opening are in the living room. Attenuate their
  // influence through the kitchen, closed bedrooms and upper floors.
  const reach=id==='living'?1:id==='garage'?.03:floor===0?(id==='dining'?.7:id==='kitchen'?.54:.26):floor===1?.12:.06;
  const localTemp=base.indoorTemp+(indoorTemp-base.indoorTemp)*reach;
  const localHumidity=base.humidity+(humidity-base.humidity)*reach;
  const south=['living','dining','family','lounge'].includes(id);
  const warmth= sunny*(south?1.7:-.55)+floor*.45+(cooking?2.8:0);
  return {
    temp:Math.round(10*(localTemp+warmth-(wet?1.2:0)-vent*1.1))/10,
    humidity:Math.round(Math.min(98,localHumidity+(wet?15:0)+(cooking?8:0)-warmth*.95-vent*5)),
    pm:Math.round((12+floor*2+(cooking?31:0)+(id==='garage'?19:0)+sunny*6)*(1-.55*vent)),
  };
}
// Same continuous colour scale for the plan, the readouts and the key.
export const palette=['#529fe0','#58cacc','#a8d7ac','#ffd07e','#f69762','#ed6265'];
export function fraction(metric:Metric,value:number){
  const {low,high}=metrics[metric];
  const linear=Math.max(0,Math.min(1,(value-low)/(high-low)));
  return metric==='dwell'?Math.sqrt(linear):linear;
}
const stops=palette.map(c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)));
export const ramp=Array.from({length:256},(_,i)=>{
  const t=i/255*(stops.length-1),j=Math.min(stops.length-2,Math.floor(t));
  return stops[j]!.map((a,k)=>Math.round(a+(stops[j+1]![k]!-a)*(t-j)));
});
export function reading(metric:Metric,value:number){
  const color='rgb('+ramp[Math.round(255*fraction(metric,value))]!.join(',')+')';
  return {value,color:metric==='dwell'&&!value?'#8296a7':color};
}
export function field(s:HouseState,index:number,metric:Metric,from=0,to=24):Field {
  const result:Field={};
  const base=metric!=='dwell'&&(s.smart.acRunning||s.comfort.windowOpen)?
    computeComfortMetrics(s,{passive:true}):s.comfort;
  const daylight=metric==='light'?computeComfortMetrics(s,{naturalOnly:true}).daylightLux:0;
  const reference=metric==='light'?computeComfortMetrics(s,{naturalOnly:true,passive:true,referenceGlass:true}).daylightLux:0;
  for(const room of levels[index]!.rooms){
    if(index===3||room.kind==='stairs'||room.kind==='open'||room.kind==='hall')continue;
    // Daylight only. Use the instrumented south window as a reference,
    // remove its blind attenuation before estimating other orientations.
    const gain=room.kind==='wet'?.21:room.id==='garage'?.13:room.id==='study3'?1.15:
      ['dining','family','lounge','study2','fitness'].includes(room.id)?.86:.53;
    const value=metric==='dwell'?dwell(room.id,from,to):metric==='light'?
      (room.id==='living'?daylight:Math.round(reference*gain)):environment(s,room.id,index,room.kind==='wet',base)[metric];
    result[room.id]=reading(metric,value);
  }
  return result;
}
