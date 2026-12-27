import { BufferGeometry, Data3DTexture, Float32BufferAttribute, LinearFilter, Mesh, RepeatWrapping, ShaderMaterial } from 'three';

// One small tile of independent random channels. Hardware trilinear filtering
// gives a continuous 3D field, so opposite views see the same rolling flame.
function turbulence() {
  const size = 32;
  const bytes = new Uint8Array(size ** 3 * 4);
  let seed = 591;
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  const noise = new Data3DTexture(bytes, size, size, size);
  noise.wrapS = noise.wrapT = noise.wrapR = RepeatWrapping;
  noise.minFilter = noise.magFilter = LinearFilter;
  noise.needsUpdate = true;
  return noise;
}

// Ordered slices share a single draw call. Opaque cookware occludes each
// sample independently, including flames on the far side of the pot.
function slices() {
  const count = 18, vertices: number[] = [], indices: number[] = [];
  for (let i = 0; i < count; ++i) {
    const z = ((i + .5) / count - .5) * 2.6;
    const j = i * 4;
    vertices.push(-1,-1,z, 1,-1,z, 1,1,z, -1,1,z);
    indices.push(j,j+1,j+2, j,j+2,j+3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  return geometry;
}

export class FireVolume extends Mesh<BufferGeometry, ShaderMaterial> {
  constructor(time: {value:number}) {
    super(slices(), new ShaderMaterial({
      uniforms: {
        uTime: time, uNoise: {value:turbulence()}, uHeat: {value:0}, uSteam: {value:0},
      },
      transparent:true, depthWrite:false, toneMapped:false,
      vertexShader: /* glsl */ `
        varying vec3 samplePos;
        void main() {
          // Rotate the slicing basis, never the noise field or its up axis.
          vec3 eye = inverse(modelViewMatrix)[3].xyz;
          vec3 front = normalize(eye + vec3(0.,0.,.00001));
          vec3 up = abs(front.y) > .999 ? vec3(0,0,1) : vec3(0,1,0);
          vec3 right = normalize(cross(up, front));
          up = cross(front, right);
          samplePos = right * position.x + up * (position.y * (1. + .85 * abs(front.y) * length(front.xz))) + front * position.z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(samplePos, 1.);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform highp sampler3D uNoise;
        uniform float uTime, uHeat, uSteam;
        varying vec3 samplePos;
        void main() {
          float h = .5 + .5 * samplePos.y;
          vec2 p = samplePos.xz;
          float r = dot(p,p);
          if (h < 0. || h > 1. || r > 1.) discard;
          float t = uTime;
          // Vertical advection with lateral shear. Increase displacement
          // towards the tip while keeping the base attached to the burner.
          vec3 q = vec3(p.x, h, p.y);
          vec3 warp = texture(uNoise, (q * vec3(1.7,3.1,1.7) + vec3(.27*t,-3.45*t,0.))/32.).rgb - .5;
          q.xz += warp.xz * (.12 + .92*h);
          q.y += .105 * warp.y;
          vec3 a = texture(uNoise, (q * vec3(4.2,4.8,4.2) - vec3(0.,6.1*t,.31*t))/32.).rgb - .5;
          q.xz += (.14 + .22*h) * a.xy;
          vec2 b = texture(uNoise, (q * vec3(10.,9.,10.) - vec3(.6*t,11.*t,0.))/32.).rg - .5;
          float c = texture(uNoise, (q * vec3(23.,17.,23.) - vec3(0.,21.*t,-.8*t))/32.).r - .5;
          float turbulence = .61*a.z + .31*b.x + .15*c;
          float y = h / (.23 + .77*uHeat);
          float radius = length(q.xz);
          // Stretch the hot sheets into separate tongues. Compress the
          // footprint at the fuel source and break up the cooler edges.
          float edge = abs(a.x + .36*b.y + .14*c);
          float fuel = .73 - .83*y - radius + turbulence + .24*warp.y
                     - (.09 + .40*h)*edge - .21*(1.-smoothstep(0.,.19,h));
          float envelope = (1.-smoothstep(.62,1.,r)) * (1.-smoothstep(.86,1.,h));
          float burn = smoothstep(-.015,.055,fuel) * uHeat * smoothstep(0.,.033,h);
          float glow = smoothstep(-.26,.04,fuel) * .045 * uHeat;
          float temp = clamp(2.6*fuel + .16*(1.-y) + .33*b.y,0.,1.);
          vec3 hot = mix(vec3(.98,.028,.002),vec3(1.,.32,.007),smoothstep(.0,.39,temp));
          hot = mix(hot,vec3(1.,.88,.21),smoothstep(.35,.73,temp));
          hot = mix(hot,vec3(1.,.995,.85),smoothstep(.68,1.,temp));
          float soot = smoothstep(.22,.68,h + uSteam*.28) * smoothstep(.0,.52,.28+.39*h-radius+.5*a.x+.24*b.y);
          float smoke = soot * (.145*uHeat + .18*uSteam);
          vec3 gas = mix(vec3(.043,.033,.029),vec3(.8,.86,.9),uSteam);
          float luminous = .61*burn + glow;
          float density = luminous + smoke;
          vec3 color = (hot*luminous + gas*smoke) / max(density,.0001);
          gl_FragColor = vec4(color, density*envelope);
          #include <colorspace_fragment>
        }
      `,
    }));
    this.name = 'Safety_FireCore';
    this.visible = false;
    this.renderOrder = 2;
  }

  setIntensity(heat:number, steam:number) {
    this.visible = heat > .01 || steam > .01;
    this.material.uniforms.uHeat!.value = heat;
    this.material.uniforms.uSteam!.value = steam;
  }

  dispose() {
    this.material.uniforms.uNoise!.value.dispose();
    this.material.dispose();
    this.geometry.dispose();
  }
}
