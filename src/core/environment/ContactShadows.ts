import {
  DepthTexture, HalfFloatType, NearestFilter, ShaderMaterial, Vector2, WebGLRenderTarget,
} from 'three';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = /* glsl */ `
  varying vec2 uvScreen;
  void main() {
    uvScreen = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const depth = /* glsl */ `
  varying vec2 uvScreen;
  uniform sampler2D zBuffer;
  uniform vec2 clipRange;
  float viewDepth(vec2 uv) {
    float z = textureLod(zBuffer, uv, 0.).x;
    return clipRange.x * clipRange.y / mix(clipRange.y,clipRange.x,z);
  }
`;

// Reconstruct a view-space hemisphere from the nearest connected neighbours.
// The shorter depth step avoids silhouettes casting halos across the room.
const occlusion = depth + /* glsl */ `
  uniform bool fastMode;
  uniform bool recovering;
  uniform vec2 inverseFocal;
  uniform vec2 pixel;
  vec3 positionAt(vec2 uv) {
    // Align depth and ray to the same full-resolution texel. Half-size
    // samples otherwise alternate between adjacent rows on grazing floors.
    uv = (floor(uv/pixel + .001)+.5)*pixel;
    return vec3((2.*uv-1.)*inverseFocal,-1.) * viewDepth(uv);
  }
  vec3 tangentAt(vec3 p, vec2 offset) {
    vec3 a = positionAt(uvScreen+offset)-p;
    vec3 b = p-positionAt(uvScreen-offset);
    return abs(a.z) < abs(b.z) ? a : b;
  }
  void main() {
    vec3 p = positionAt(uvScreen);
    float z = -p.z;
    if (z>14.) { gl_FragColor=vec4(1.,z,0.,1.); return; }
    vec3 dx = tangentAt(p,vec2(pixel.x,0.));
    vec3 dy = tangentAt(p,vec2(0.,pixel.y));
    vec3 normal = normalize(cross(dx,dy));
    float phi = 6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 dir = vec2(cos(phi),sin(phi));
    vec2 radius = .5 * min(.72/z,.36) / inverseFocal;
    float sum = 0.;
    int count = recovering ? 8 : fastMode ? 16 : 32;
    for (int i=0; i<count; ++i) {
      float r = (float(i)+.5)/float(count);
      vec2 uv = uvScreen + radius*dir*(.018+.982*r*r);
      dir = mat2(-.73737,.67549,-.67549,-.73737)*dir;
      if (any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) continue;
      vec3 v = positionAt(uv)-p;
      float d = length(v);
      float h = max(0., (dot(v,normal)-.003)/max(.001,d)-.045);
      sum += h*(1.-smoothstep(.08,.83,d));
    }
    // Keep near-contact relief but limit the second darkening of wall seams.
    float ao = max(.58,exp(-3.45*sum/float(count)));
    gl_FragColor = vec4(mix(ao,1.,smoothstep(9.,14.,z)),z,0.,1.);
  }
`;

// Filter at half resolution, rejecting samples across depth discontinuities.
// Apply ACES and output conversion once, after combining in linear space.
const composite = depth + /* glsl */ `
  uniform sampler2D colorBuffer;
  uniform sampler2D contactBuffer;
  uniform vec2 stepUV;
  uniform bool indoors;
  uniform bool fastMode;
  void main() {
    gl_FragColor = texture2D(colorBuffer,uvScreen);
    float z = viewDepth(uvScreen);
    // ValleySky already supplies display-linear colour and writes no depth.
    if (z >= clipRange.y-.01) {
      #include <colorspace_fragment>
      return;
    }
    if (indoors) {
      float total = 0., weight = 0.;
      int radius = fastMode ? 1 : 2;
      for (int y=-radius; y<=radius; ++y) {
        for (int x=-radius; x<=radius; ++x) {
          vec2 d = vec2(float(x),float(y));
          vec2 sampleAO = textureLod(contactBuffer,uvScreen + d*stepUV,0.).rg;
          float w = exp(-.27*dot(d,d) - abs(z-sampleAO.y)/(.012+.009*z));
          total += w*sampleAO.x;
          weight += w;
        }
      }
      gl_FragColor.rgb *= (total+.001)/(weight+.001);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Screen-space contact for current furniture, dynamic poses and small props. */
export class ContactShadows {
  private readonly beauty = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1),
  });
  private readonly ao = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter,
  });
  private readonly size = new Vector2();
  private readonly uniforms = {
    indoors: { value: false },
    fastMode: { value: false },
    recovering: { value: false },
    clipRange: { value: new Vector2() }, inverseFocal: { value: new Vector2() },
    pixel: { value: new Vector2() }, stepUV: { value: new Vector2() },
    zBuffer: { value: this.beauty.depthTexture }, colorBuffer: { value: this.beauty.texture },
    contactBuffer: { value: this.ao.texture },
  };
  private readonly sample = this.material(occlusion);
  private readonly output = this.material(composite);
  private readonly quad = new FullScreenQuad(this.sample);

  setSmooth(enabled:boolean) {
    if (this.uniforms.fastMode.value===enabled) return;
    this.uniforms.fastMode.value=enabled;
    // The depth texture and HDR target are reused. Only a manual quality
    // change switches multisampling, never a door crossing or a light toggle.
    this.beauty.dispose();
    this.beauty.samples=enabled?0:4;
  }

  private material(fragmentShader: string): ShaderMaterial {
    return new ShaderMaterial({
      vertexShader, fragmentShader, uniforms: this.uniforms, depthWrite: false, depthTest: false,
    });
  }

  // Share the same linear target inside and outside, so room changes
  // don't require a second set of shader programs.
  async prepare(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): Promise<void> {
    const previous = renderer.getRenderTarget();
    let ready: Promise<unknown>;
    try {
      renderer.setRenderTarget(this.beauty);
      ready = renderer.compileAsync(scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
    }
    await ready;
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, present = true, recovering=false): void {
    this.uniforms.recovering.value=recovering;
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size);
    this.beauty.setSize(w, h);
    this.ao.setSize(Math.ceil(w/2), Math.ceil(h/2));
    this.uniforms.clipRange.value.set(camera.near, camera.far);
    const projection = camera.projectionMatrix.elements;
    this.uniforms.inverseFocal.value.set(1/projection[0], 1/projection[5]);
    this.uniforms.pixel.value.set(1/w, 1/h);
    this.uniforms.stepUV.value.set(1/this.ao.width, 1/this.ao.height);
    const eye = camera.position;
    this.uniforms.indoors.value = Math.abs(eye.x)<8 && Math.abs(eye.z)<6.5 && eye.y<10.5;
    const previous = renderer.getRenderTarget();
    const autoReset = renderer.info.autoReset;
    try {
      renderer.setRenderTarget(this.beauty);
      renderer.render(scene, camera);
      renderer.info.autoReset = false;
      if (this.uniforms.indoors.value) {
        renderer.setRenderTarget(this.ao);
        this.quad.material = this.sample;
        this.quad.render(renderer);
      }
      if (!present) return;
      renderer.setRenderTarget(null);
      this.quad.material = this.output;
      this.quad.render(renderer);
    } finally {
      renderer.info.autoReset = autoReset;
      renderer.setRenderTarget(previous);
    }
  }

  dispose(): void {
    this.quad.dispose();
    this.sample.dispose();
    this.output.dispose();
    this.ao.dispose();
    this.beauty.dispose();
  }
}
