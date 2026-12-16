import type { Vector3 } from 'three';

// The render mesh has individual treads. WalkRamp colliders join the same landings.
export interface StairFlight {
  x:number; start:number; dir:number; low:number; count:number; rise:number; run:number;
}
const flights:StairFlight[]=[];
for(const [base,height,count] of [[.054,3.6,10],[3.654,3.3,9],[6.954,3.246,9]] as const) {
  const rise=height/(2*count),run=2.673/count;
  flights.push({x:-1.764,start:-1.1,dir:-1,low:base,rise,run,count},
    {x:-.636,start:-3.773,dir:1,low:base+height/2,rise,run,count});
}

export function treadProgress(f:StairFlight,z:number) {
  return (z-f.start)*f.dir/f.run;
}

export function stairAt(foot:Vector3,radius:number) {
  if(foot.x < -2.29 || foot.x > -.11 || foot.z < -4.06 || foot.z > -.81) return;
  for(const f of flights) {
    if(Math.abs(foot.x-f.x)>.53) continue;
    const expected=f.low+Math.max(0,Math.min(f.count,treadProgress(f,foot.z)))*f.rise;
    if(Math.abs(foot.y-radius-expected)<.21) return f;
  }
}
