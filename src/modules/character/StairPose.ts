import { MathUtils, Object3D, Quaternion, Vector3 } from 'three';
import { treadProgress, type StairFlight } from '../../core/navigation/VillaStairs';

const {clamp,smoothstep,euclideanModulo}=MathUtils;
const smooth=(t:number)=>smoothstep(t,0,1);

// Each foot is planted for one tread of travel and swings over the next.
// Parameterising by position allows identical contacts on descent and ascent.
export function treadTarget(f:StairFlight,u:number,side:number,facing:number,out:Vector3) {
  const phase=euclideanModulo(u-side+.5,2);
  const i=Math.round(u+.5-phase);
  const swing=Math.max(0,phase-1);
  const height=(step:number)=>f.low+clamp(step+1,0,f.count)*f.rise;
  const lift=smooth(swing/.29);
  const reach=smooth((swing-.21)/.7);
  const land=smooth((swing-.34)/.36);
  // Lift clear of the first nosing before advancing the toe. Leave room
  // for the 20 cm from ankle to toe on the shortest (26.7 cm) tread.
  const y=height(i)+(height(i+1)-height(i))*lift+(height(i+2)-height(i+1))*land
    +.059*Math.sin(Math.PI*swing)**2;
  out.y=y+.116;
  out.z=f.start+f.dir*(i+.5+2*reach)*f.run-facing*.066;
  return out;
}

class Leg {
  readonly target=new Vector3();
  readonly hip=new Vector3();
  private readonly knee=new Vector3();
  private readonly ankle=new Vector3();
  private readonly rotation=new Quaternion();
  private readonly parentRotation=new Quaternion();
  private readonly axis=new Vector3();
  private readonly pole=new Vector3();
  private readonly rest:Quaternion;
  private readonly toeRest:Quaternion;
  private readonly saved:Quaternion[];
  private readonly bones:Object3D[];

  constructor(model:Object3D,readonly thigh:Object3D,private shin:Object3D,private foot:Object3D,private toe:Object3D) {
    this.rest=model.getWorldQuaternion(new Quaternion()).invert().multiply(foot.getWorldQuaternion(new Quaternion()));
    this.toeRest=toe.quaternion.clone();
    this.bones=[thigh,shin,foot,toe];
    this.saved=this.bones.map(o=>o.quaternion.clone());
  }
  restore() {
    this.bones.forEach((o,i)=>o.quaternion.copy(this.saved[i]!));
  }
  private rotate(bone:Object3D,from:Vector3,to:Vector3) {
    const q=bone.parent!.getWorldQuaternion(this.parentRotation);
    this.rotation.setFromUnitVectors(from.normalize(),to.normalize()).multiply(q).premultiply(q.invert());
    bone.quaternion.premultiply(this.rotation);
  }
  solve(model:Object3D,forward:Vector3,weight:number) {
    this.bones.forEach((o,i)=>this.saved[i]!.copy(o.quaternion));
    const a=this.thigh.getWorldPosition(this.hip);
    const b=this.shin.getWorldPosition(this.knee);
    const c=this.foot.getWorldPosition(this.ankle);
    const upper=a.distanceTo(b), lower=b.distanceTo(c);
    const axis=this.axis.subVectors(this.target,a);
    const distance=clamp(axis.length(),Math.abs(upper-lower)+.001,upper+lower-.001);
    axis.normalize();
    // Solve the knee in a plane facing the direction of travel.
    const along=(upper*upper+distance*distance-lower*lower)/(2*distance);
    const pole=this.pole.copy(forward).addScaledVector(axis,-forward.dot(axis)).normalize();
    pole.multiplyScalar(Math.sqrt(Math.max(0,upper*upper-along*along))).addScaledVector(axis,along);
    this.rotate(this.thigh,b.sub(a),pole);
    this.shin.getWorldPosition(b);
    this.foot.getWorldPosition(c);
    this.rotate(this.shin,c.sub(b),axis.subVectors(this.target,b));
    this.foot.quaternion.copy(this.shin.getWorldQuaternion(this.rotation)).invert()
      .multiply(model.getWorldQuaternion(this.parentRotation)).multiply(this.rest);
    this.toe.quaternion.copy(this.toeRest);
    if(weight<1)this.bones.forEach((o,i)=>o.quaternion.slerp(this.saved[i]!,1-weight));
  }
}

export class StairPose {
  private readonly legs:Leg[]=[];
  private readonly forward=new Vector3();
  private applied=false;
  private settle=0;
  private u=0;
  constructor(private model:Object3D) {
    for(const side of ['Right','Left']) {
      const bone=(part:string)=>model.getObjectByName('mixamorig'+side+part);
      const hip=bone('UpLeg'),shin=bone('Leg'),ankle=bone('Foot'),toe=bone('ToeBase');
      if(hip && shin && ankle && toe)this.legs.push(new Leg(model,hip,shin,ankle,toe));
    }
  }
  restore() {
    if(this.applied)for(const leg of this.legs)leg.restore();
    this.applied=false;
  }
  cycle(f:StairFlight,moving:boolean,dt:number) {
    const t=treadProgress(f,this.model.position.z);
    this.settle=MathUtils.damp(this.settle,moving?0:1,16,dt);
    this.u=t-.5+this.settle*(Math.round(t)-t);
    return euclideanModulo(this.u*f.dir*Math.sign(Math.cos(this.model.rotation.y)),2)*.5;
  }
  apply(f:StairFlight) {
    const m=this.model,t=treadProgress(f,m.position.z);
    const forward=this.forward.set(Math.sin(m.rotation.y),0,Math.cos(m.rotation.y));
    const weight=smooth(t+.95)*smooth(f.count+.95-t)*smoothstep(Math.abs(forward.z),.54,.91);
    if(!weight || this.legs.length!==2)return;
    let floor=f.low+clamp(t+.5,0,f.count)*f.rise-.035;
    for(const [i,leg] of this.legs.entries()) {
      const target=treadTarget(f,this.u,i,Math.sign(forward.z),leg.target);
      target.x=m.position.x+forward.z*(i===0?-.088:.088);
      // Keep the rear heel planted even at double support.
      const hip=leg.hip;
      leg.thigh.getWorldPosition(hip);
      const span=(target.x-hip.x)**2+(target.z-hip.z)**2;
      floor=Math.min(floor,target.y+Math.sqrt(Math.max(0,.786**2-span))-(hip.y-m.position.y));
    }
    m.position.y=MathUtils.lerp(m.position.y,floor,weight);
    for(const leg of this.legs)leg.solve(m,forward,weight);
    this.applied=true;
  }
}
