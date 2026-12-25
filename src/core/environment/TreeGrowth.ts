import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';

export function randomSequence(seed: number) {
  return () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
}

interface Branch {
  p: Vector3;
  parent: number;
  children: number[];
  radius: number;
  direction: Vector3;
}

const up = new Vector3(0,1,0);
const tau = Math.PI*2;

// Space colonization (Runions, Lane & Prusinkiewicz, 2007). Coordinates
// are relative to height. Clumps of attraction points leave gaps for sky.
export function growTree(seed: number, spread: number, distant = false) {
  const rand = randomSequence(seed);
  const nodes: Branch[] = [];
  function add(p: Vector3, parent: number) {
    if (parent >= 0) nodes[parent]!.children.push(nodes.length);
    nodes.push({p, parent, children: [], radius: 0, direction: new Vector3()});
  }
  const lean = new Vector3(rand()-.5,0,rand()-.5).multiplyScalar(.14);
  const phase = rand()*tau;
  const base = .19+rand()*.12;
  for (let i=0; i<=8; i++) {
    const t = i/8;
    const p = lean.clone().multiplyScalar(t);
    p.x += .018*Math.sin(t*5+phase)*t;
    p.z += .022*Math.cos(t*5+phase)*t;
    p.y = (base+.21)*t;
    add(p,i-1);
  }
  const targets: { p: Vector3; nearest: number; distance: number }[] = [];
  const lobes = distant ? 11 : 15;
  for (let i=0; i<lobes; i++) {
    const t = i/(lobes-1), angle = phase + i*2.4 + rand()*.65;
    const radius = spread*(.49+.30*rand())*Math.sqrt(1-t*t);
    const centre = new Vector3(
      Math.cos(angle)*radius, base+.16+(.73-base)*t+.07*(rand()-.5), Math.sin(angle)*radius,
    ).add(lean);
    const size = .30+.18*rand();
    for (let j=0; j<(distant ? 15 : 46); j++) {
      const a = tau*rand(), y = rand()*2-1, length = Math.cbrt(rand());
      const r = Math.sqrt(1-y*y)*length*size*spread;
      const p = new Vector3(Math.cos(a)*r,.135*y*length,Math.sin(a)*r).add(centre);
      targets.push({p,nearest:-1,distance:Infinity});
    }
  }
  const step = distant ? .078 : .043;
  const kill = step*1.35;
  let first = 3;
  const ray = new Vector3();
  // Only newly grown nodes can be closer than the cached nearest branch.
  for (let iteration=0; iteration<28; iteration++) {
    const end = nodes.length;
    for (const target of targets) {
      if (target.distance < kill*kill) continue;
      for (let i=first; i<end; i++) {
        const d = nodes[i]!.p.distanceToSquared(target.p);
        if (d < target.distance) { target.nearest = i; target.distance = d; }
      }
      if (target.distance < kill*kill) continue;
      const node = nodes[target.nearest]!;
      node.direction.add(ray.subVectors(target.p,node.p).normalize());
    }
    for (let i=3; i<end; i++) {
      const node = nodes[i]!;
      if (node.direction.lengthSq()<.00001) continue;
      const dir = node.direction.normalize();
      dir.y += .10;
      dir.x += .14*(rand()-.5);
      dir.z += .14*(rand()-.5);
      const p = node.p.clone().addScaledVector(dir.normalize(),step*(.82+.34*rand()));
      if (!node.children.some(child => nodes[child]!.p.distanceToSquared(p) < step*step*.35)) add(p,i);
      dir.set(0,0,0);
    }
    if (end===nodes.length) break;
    first = end;
  }
  // Equal sapwood area at a fork, plus a small taper along each limb.
  for (let i=nodes.length-1; i>=0; i--) {
    const node = nodes[i]!;
    node.radius = Math.sqrt(node.children.reduce((s,c) => s+nodes[c]!.radius**2, .18));
  }
  const scale = (.017+.008*rand())/nodes[0]!.radius;
  for (const node of nodes) node.radius *= scale;
  nodes[0]!.radius *= 1.65;
  nodes[1]!.radius *= 1.13;
  return nodes;
}

class Surface {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private uv: number[] = [];
  private indices: number[] = [];

  vertex(p: Vector3, n: Vector3, color: Color, u: number, v: number) {
    this.positions.push(p.x,p.y,p.z);
    this.normals.push(n.x,n.y,n.z);
    this.colors.push(color.r,color.g,color.b);
    this.uv.push(u,v);
    return this.positions.length/3-1;
  }

  quad(a: number,b: number,c: number,d: number) {
    this.indices.push(a,b,c,c,b,d);
  }

  finish() {
    const g = new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    g.setAttribute('normal',new Float32BufferAttribute(this.normals,3));
    g.setAttribute('color',new Float32BufferAttribute(this.colors,3));
    g.setAttribute('uv',new Float32BufferAttribute(this.uv,2));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

function branchMesh(nodes: Branch[], distant: boolean) {
  const bark = new Surface();
  const p = new Vector3(), n = new Vector3(), tangent = new Vector3(), bitangent = new Vector3();
  const color = new Color();
  // Reuse the parent's end ring at a continuous joint. Smaller side limbs
  // start inside the parent to keep forks closed when viewed from below.
  const rings: number[] = [];
  const sides = distant ? 5 : 9;
  for (let i=0;i<nodes.length;i++) {
    const node = nodes[i]!, prev = nodes[node.parent];
    const dir = prev ? node.p.clone().sub(prev.p).normalize() : up.clone();
    const main = node.children.reduce((best,c) => nodes[c]!.radius>(nodes[best]?.radius ?? 0) ? c : best,-1);
    if (main>=0) dir.add(nodes[main]!.p.clone().sub(node.p).normalize()).normalize();
    if (prev) tangent.copy(prev.direction);
    else tangent.set(1,0,0);
    tangent.addScaledVector(dir,-tangent.dot(dir)).normalize();
    bitangent.crossVectors(dir,tangent);
    node.direction.copy(tangent);
    const side = prev && prev.children.some(c => nodes[c]!.radius>node.radius);
    function ring(centre: Vector3, radius: number) {
      let start = 0;
      color.setScalar(.54+.32*Math.min(1,centre.y*9)+.13*centre.y);
      for (let j=0;j<=sides;j++) {
        const a = j*tau/sides;
        n.copy(tangent).multiplyScalar(Math.cos(a)).addScaledVector(bitangent,Math.sin(a));
        p.copy(centre).addScaledVector(n,radius);
        const k = bark.vertex(p,n,color,j/sides,centre.y*3);
        if (j===0) start = k;
      }
      return start;
    }
    const a = side ? ring(prev.p,node.radius*1.12) : rings[node.parent];
    const b = ring(node.p,node.radius);
    rings.push(b);
    if (a!==undefined) for (let j=0;j<sides;j++) bark.quad(a+j,a+j+1,b+j,b+j+1);
  }
  return bark.finish();
}

// Each bent spray starts at a real terminal branch. Vary the normal across
// a leaf cluster, not per rectangle, to avoid a stack of flat dark cards.
export function treeGeometry(seed: number, spread: number, tint: number, distant = false, blossom = false) {
  const nodes = growTree(seed,spread,distant);
  const rand = randomSequence(seed+113);
  const foliage = new Surface();
  const axis = new Vector3(), side = new Vector3(), normal = new Vector3(), p = new Vector3();
  const color = new Color(), baseColor = new Color(tint);
  const rows = 2;
  for (const node of nodes) {
    if (node.children.length || node.p.y<.22) continue;
    const phase = rand()*tau;
    const shade = (.64+rand()*.43)*(.56+node.p.y*.61);
    const count = 6;
    for (let j=0; j<count; j++) {
      const angle = phase+j*2.4+rand()*.65;
      const lift = (j%3)*.58-.38+rand()*.62;
      axis.set(Math.cos(angle),lift,Math.sin(angle)).normalize();
      side.set(-axis.z,0,axis.x).normalize().applyAxisAngle(axis,rand()*1.75-.875);
      const length = (distant ? .133 : .087)*(.8+.40*rand());
      const width = length*((distant ? .66 : .78)+.36*rand());
      const tile = blossom ? 3 : distant ? 2 : Math.floor(rand()*2);
      const u = (tile%2)*.5, v = Math.floor(tile/2)*.5;
      const green = baseColor.clone().lerp(new Color(blossom ? 0xfffbef : 0xc4ce66),rand()*(blossom ? .4 : .15));
      const exposure = shade*(.82+.36*rand());
      for (let row=0;row<=rows;row++) {
        const t = row/rows;
        for (let s=0;s<2;s++) {
          p.copy(node.p).addScaledVector(axis,length*(t-.035)).addScaledVector(side,width*(s-.5));
          p.y += length*(.19*t-.30*t*t);
          if(distant && row===1)p.y+=length*(s===0?.072:.16);
          normal.copy(axis).multiplyScalar(.2+.54*t).addScaledVector(side,(s-.5)*.65);
          normal.y += .74;
          normal.normalize();
          color.copy(green).multiplyScalar(exposure*(.66+.50*t));
          const k = foliage.vertex(p,normal,color,u+.5*s,v+.5*t);
          if (row>0 && s===1) foliage.quad(k-3,k-2,k-1,k);
        }
      }
    }
  }
  return { branches:branchMesh(nodes,distant), leaves:foliage.finish() };
}
