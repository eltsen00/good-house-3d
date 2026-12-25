import type { HouseState } from '../types/houseState';

export type Period = 'day'|'evening'|'late';
export const periods = { day:'日间自然光', evening:'晚间活动', late:'起夜暖光' };
export const bedrooms:Record<string,string> = {
  senior:'Light_Bedroom_1F_Senior',west:'Light_Bedroom_2F_A',middle:'Light_Bedroom_2F_B',
  east:'Light_Bedroom_2F_C',guest:'Light_Bedroom_3F_Guest',master:'Light_Master_Suite',
};
export const baths = ['Bath_Vanity_Senior','Bath_Vanity_East','Bath_Vanity_Main'] as const;
// The original GLB groups the diffusers with the washbasin. Keep the
// switch independent of the basin and mirror light.
export function circuit(key:string){
  return key.startsWith('Bath_Vanity_') ? key.replace('Bath_Vanity_','Light_Bath_') : key;
}
export function privateFixture(zone?:string){
  if(!zone)return;
  if(zone==='lobby')return baths[0];
  if(zone==='hall2')return baths[1];
  if(zone==='hall3')return baths[2];
  if(zone.startsWith('bath'))return baths[Number(zone.slice(-1))-1];
  return bedrooms[zone];
}
export interface Presence {
  occupiedBedroom?:string;
  zone?:string;
  lamps:Record<string,boolean>;
}

// Same outdoor daylight curve as VillaDaylight, with a dead band at twilight.
export function periodAt(hour:number, previous?:Period):Period {
  const sky=Math.max(0,Math.sin((hour-6)*Math.PI/13));
  if(sky >= (previous==='day' ? .12 : .18)) return 'day';
  return hour>=23 || hour<12 ? 'late':'evening';
}

export function lightLevel(key:string, d:Presence, state:HouseState):number {
  const {sceneMode:scene}=state.smart;
  const control=circuit(key);
  const period=state.smart.period??periodAt(state.comfort.sunHour);
  if(scene==='emergency') return 1;
  if(key==='Light_LivingRoom') return Number(state.smart.livingLightOn);
  if(d.lamps[control]!=null) return Number(d.lamps[control]);
  if(scene==='away'||period==='day') return 0;
  const dim=period==='late'||scene==='sleep';
  if(key.startsWith('Light_Bedroom_')||key==='Light_Master_Suite')
    return key===d.occupiedBedroom ? (dim?.18:1):0;
  const zone=d.zone||'';
  const floor=zone==='senior'||zone==='lobby'||zone==='entry'||zone==='hall1'||zone==='bath1'||zone==='stairs1'?1:
    ['west','east','middle','hall2','bath2','stairs2','family'].includes(zone)?2:
    ['master','guest','hall3','bath3','stairs3','lounge'].includes(zone)?3:0;
  if(control.startsWith('Light_Bath_')){
    if(!dim) return 1;
    if(!floor || control!==circuit(baths[floor-1]!)) return 0;
    if(zone==='bath'+floor) return .36;
    return zone==='lobby'||zone==='hall'+floor ? .18:0;
  }
  if(!dim) return 1;
  if(key==='Light_StudyDesk' && zone==='study2') return .32;
  if(key==='Light_Reading' && zone==='study3') return .32;
  if(key==='hall'+floor) return zone.startsWith('bath')?.11:.27;
  if(key==='stairs' && zone.startsWith('stairs')) return .25;
  return 0;
}
