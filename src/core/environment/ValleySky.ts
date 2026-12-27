import {
  BackSide, BoxGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  Mesh, RedFormat, RepeatWrapping, ShaderMaterial, Vector3,
} from 'three';

// A seamless noise tile supplies cloud detail and the height profiles of the
// distant ridges. Only the solar vector and the two blend factors change.
function noiseTile(): DataTexture {
  const data = new Uint8Array(256 * 256);
  let seed = 314159;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const tile = new DataTexture(data, 256, 256, RedFormat);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.magFilter = LinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

export function valleySky() {
  const tile = noiseTile();
  const sun = new Vector3();
  const day = { value: 1 };
  const storm = { value: 0 };
  const dusk = { value: 0 };
  const shader = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    uniforms: { noiseMap: { value: tile }, sun: { value: sun }, day, dusk, storm },
    vertexShader: `
      varying vec3 dir;
      void main(){
        dir = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      varying vec3 dir;
      uniform vec3 sun;
      uniform float day, dusk, storm;
      uniform sampler2D noiseMap;
      float noise2(vec2 p) {
        vec2 f = fract(p);
        return texture2D(noiseMap,(floor(p) + f*f*(3.-2.*f) + .5)/256.).r;
      }
      float clouds(vec2 p) {
        mat2 rot = mat2(1.64,1.23,-1.23,1.64);
        float s = 0., a = .52;
        for (int i=0; i<6; i++) {
          s += a * noise2(p);
          p = rot*p + 4.8;
          a *= .5;
        }
        return s;
      }
      void main() {
        vec3 r = normalize(dir);
        float h = max(r.y,0.);
        float cs = clamp(dot(r,sun),0.,1.);
        float facing = .38 + .62*cs;
        vec3 horizon = mix(vec3(.048,.088,.175),vec3(.79,.904,1.),day);
        horizon = mix(horizon,vec3(1.38,.425,.124),dusk*facing);
        vec3 top = mix(vec3(.002,.006,.028),vec3(.035,.235,.595),day);
        top = mix(top,vec3(.081,.081,.23),dusk*.86);
        vec3 col = mix(horizon,top,1.-exp(-3.45*h));
        vec2 p = r.xz/(h+.105);
        float cloud = clouds(p*1.33+vec2(7.2,3.1));
        float coverage = smoothstep(.484,.685,cloud)*smoothstep(.012,.19,h);
        vec3 light = mix(vec3(.07,.102,.18),vec3(1.17,1.17,1.15),day);
        light = mix(light,vec3(1.35,.577,.295),dusk*facing);
        col = mix(col, light * (1.06 - .31*smoothstep(.49,.72,cloud)),coverage*.91);
        float solar = smoothstep(-.05,.035,sun.y)*(1.-coverage*.8);
        col += vec3(1.,.78,.45)*solar*(.32*pow(cs,10.)+1.6*pow(cs,650.)+3.*smoothstep(.99991,.99997,cs));
        // Sparse stars in direction space, without a longitude seam.
        vec2 star = r.xz/(h+.33)*345.;
        float seed = texture2D(noiseMap,(floor(star)+.5)/256.,-8.).r;
        col += (1.-day)*(1.-dusk)*(1.-coverage)*step(.989,seed)*
          (1.-smoothstep(.03,.32,length(fract(star)-.5)))*smoothstep(.06,.36,h)*.8;
        // Close the existing cloud layer over the sun and stars.
        vec3 rainLight=mix(vec3(.019,.037,.077),vec3(.42,.53,.62),day);
        rainLight*=1.26-.57*smoothstep(.30,.73,cloud)-.25*h;
        col=mix(col,rainLight,storm);
        horizon=mix(horizon,rainLight,storm);
        vec2 d = r.xz/max(.001,length(r.xz));
        float ridgeA = .016 + clouds(d*4.3+3.)*.152;
        float ridgeB = -.022 + clouds(d*6.+18.)*.132;
        float edge = max(.0008,fwidth(r.y));
        vec3 mountain = mix(vec3(.013,.026,.059),vec3(.202,.378,.488),day);
        mountain = mix(mountain,vec3(.24,.132,.20),dusk*.78);
        mountain=mix(mountain,rainLight*.81,storm);
        vec3 farHill = mix(mountain,horizon,.36 + .26*noise2(d*19.));
        col = mix(farHill,col,smoothstep(ridgeA-edge,ridgeA+edge,r.y));
        vec3 hill = mountain*(.59+.33*noise2(d*24. + r.y*34.));
        float haze = .08 + .32*smoothstep(.0,.18,ridgeB-r.y);
        col = mix(mix(hill,horizon,haze),col,smoothstep(ridgeB-edge,ridgeB+edge,r.y));
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new BoxGeometry(2, 2, 2), shader);
  mesh.name = 'Core_ValleySky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return { mesh, sun, day, dusk, storm, dispose() { tile.dispose(); mesh.geometry.dispose(); shader.dispose(); } };
}
