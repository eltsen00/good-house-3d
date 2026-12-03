import * as THREE from 'three';

export interface FlowRoute {
  readonly path: THREE.CurvePath<THREE.Vector3>;
  readonly length: number;
  readonly count: number;
}

export function locate(root: THREE.Object3D, name: string): THREE.Vector3 {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`House model is missing ${name}.`);
  return root.worldToLocal(node.getWorldPosition(new THREE.Vector3()));
}

export function makeFlowRoute(points: readonly THREE.Vector3[], count: number): FlowRoute {
  const [first, ...rest] = points;
  if (!first) throw new Error('Flow route has no starting point.');
  const path = new THREE.CurvePath<THREE.Vector3>();
  let previous = first;
  for (const next of rest) {
    if (!previous.equals(next)) path.add(new THREE.LineCurve3(previous, next));
    previous = next;
  }
  const length = path.getLength();
  if (!length) throw new Error('Flow route has zero length.');
  return { path, length, count };
}

/** Renders all active branches of one service with a single Points draw. */
export class FlowParticles {
  private readonly position: THREE.BufferAttribute;
  private readonly intensity: THREE.BufferAttribute;
  private readonly mesh: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly sample = new THREE.Vector3();
  private count = 0;

  constructor(root: THREE.Object3D, name: string, capacity: number, color: number, size: number) {
    this.position = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.intensity = new THREE.BufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('intensity', this.intensity);
    const material = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(color) }, size: { value: size } },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        attribute float intensity;
        uniform float size;
        varying float pulse;
        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewPosition;
          gl_PointSize = clamp(size * 12.0 / max(-viewPosition.z, 2.0), 3.0, 20.0);
          pulse = intensity;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 tint;
        varying float pulse;
        void main() {
          float radius = length((gl_PointCoord - 0.5) * 2.0);
          float core = 1.0 - smoothstep(0.14, 0.48, radius);
          float halo = 1.0 - smoothstep(0.25, 1.0, radius);
          gl_FragColor = vec4(mix(tint, vec3(1.0), core * 0.72), pulse * (halo * 0.52 + core * 0.48));
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Points(geometry, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.userData.pickable = false;
    this.mesh.userData.collidable = false;
    root.add(this.mesh);
  }

  begin(): void {
    this.count = 0;
  }

  add(route: FlowRoute, distance: number, strength: number): void {
    for (let i = 0; i < route.count; i++) {
      const fraction = (i / route.count + distance / route.length) % 1;
      route.path.getPoint(fraction, this.sample);
      this.position.setXYZ(this.count, this.sample.x, this.sample.y, this.sample.z);
      this.intensity.setX(this.count++, i % 2 === 0 ? strength : strength * 0.61);
    }
  }

  end(): void {
    this.mesh.geometry.setDrawRange(0, this.count);
    this.mesh.visible = this.count > 0;
    if (this.count) {
      this.position.needsUpdate = true;
      this.intensity.needsUpdate = true;
    }
  }

  hide(): void {
    this.begin();
    this.end();
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
