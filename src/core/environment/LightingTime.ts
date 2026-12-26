import type { HouseState } from '../../types/houseState';

// Only the rendered sky, lights and their reflections follow the eased
// presentation time. Simulation, controls, alerts and charts stay live.
export const lightModules=new Set(['villa-daylight','bedroom-lighting','villa-interior',
  'villa-lighting','villa-landscape','comfort']);

export class LightingTime {
  private current=NaN;
  private target=NaN;
  private span=0;
  private elapsed=0;
  private duration=0;

  private presented=NaN;
  private sinceSample=0;

  sample(state:HouseState,delta:number,reducedMotion:boolean,smooth=false) {
    const eased=this.advance(state,delta,reducedMotion);
    const next=eased.comfort.sunHour;
    this.sinceSample+=delta;
    // Keep the sun, window lighting and corresponding shadow map together.
    // A drag must not force an extra villa-wide depth pass on every camera frame.
    const settled=next===state.comfort.sunHour;
    if (!smooth || settled || !Number.isFinite(this.presented) || this.sinceSample>=1/24) {
      if (settled || next!==this.presented) this.sinceSample=0;
      this.presented=next;
      return eased;
    }
    return {...state,comfort:{...state.comfort,sunHour:this.presented}};
  }

  private advance(state:HouseState,delta:number,reducedMotion:boolean) {
    const hour=state.comfort.sunHour;
    if(reducedMotion || state.smart.sceneMode!=='home' || !Number.isFinite(this.current)) {
      this.current=this.target=hour;
      this.duration=0;
      return state;
    }
    if(hour!==this.target) {
      this.target=hour;
      const diff=hour-this.current;
      this.span=shortestArc(diff);
      this.duration=Math.min(.62,Math.abs(this.span)*.085);
      this.elapsed=0;
    }
    this.elapsed+=delta;
    if(this.elapsed>=this.duration) {
      this.current=hour;
      return state;
    }
    const u=this.elapsed/this.duration;
    this.current=(hour-this.span*(1-u*u*(3-2*u))+24)%24;
    return {...state,comfort:{...state.comfort,sunHour:this.current}};
  }

  reset() {this.current=this.presented=NaN;this.sinceSample=0;}
}

function shortestArc(hours:number) {
  return hours>12 ? hours-24 : hours< -12 ? hours+24 : hours;
}
