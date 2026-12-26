import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RepeatWrapping,
} from 'three';
import type { Object3D } from 'three';
import { randomSequence } from './TreeGrowth';

// A linear, tileable field shared between finishes. Red holds fine fibres,
// green is streaked along the grain, blue carries short grass-like flecks.
export function detailTile(size = 2048) {
  const rand = randomSequence(84119);
  const data = new Uint8Array(size*size*4);
  const mask = size-1;
  const bands = new Float32Array(size);
  for (let x=0;x<size;x++) bands[x] = rand();
  for (let y=0;y<size;y++) {
    const t = y*2*Math.PI/size;
    const bend = 6*Math.sin(3*t)+3*Math.sin(7*t)+1.8*Math.cos(17*t);
    for (let x=0;x<size;x++) {
      const i = (y*size+x)*4;
      const u = x+bend*(.63+.27*Math.sin(10*x*Math.PI/size));
      const a = Math.floor(u), f = u-a;
      const grain = bands[a&mask]!*(1-f)+bands[(a+1)&mask]!*f;
      data[i] = rand()*256;
      data[i+1] = 255*(.58*grain+.25*bands[(a&mask)>>2]!+.17*rand());
      data[i+2] = 94+rand()*68;
      data[i+3] = 255;
    }
  }
  for (let i=0;i<size*size/6;i++) {
    const x = Math.floor(rand()*size), y = Math.floor(rand()*size);
    const dx = rand()*2-1, length = 3+rand()*9, value = 255*rand();
    for (let j=0;j<length;j++) {
      const k = ((y+j)&mask)*size+(Math.round(x+dx*j)&mask);
      data[k*4+2] = value;
    }
  }
  const tile = new DataTexture(data,size,size);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

// Distance to the closest joint, in metres. Integrate the line over a
// pixel footprint so distant grout fades instead of shimmering.
const coursing = /* glsl */ `
  float jointShade(vec2 xy, vec2 spacing, float width) {
    vec2 d = abs(fract(xy/spacing+.5)-.5)*spacing;
    vec2 aa = max(fwidth(xy)*.52,vec2(.0002));
    vec2 line = clamp((width+aa-d)/(2.*aa),0.,1.)*min(width/aa,1.);
    vec2 lip = (1.-smoothstep(vec2(0.),aa+.002,abs(d-width-.002)))*min(.002/aa,1.);
    return 1.-.57*max(line.x,line.y)+.16*max(lip.x,lip.y);
  }
`;
const plaster = /* glsl */ `
    vec2 wall = faceUV;
    float sand = texture2D(map,wall*.28).r;
    float lime = texture2D(map,wall*.024).r;
    float cloud = texture2D(map,wall*.0028).r;
    diffuseColor.rgb *= vec3(1.,.989,.966)*
      (.978+.135*(sand-.5)+.057*(lime-.5)+.038*(cloud-.5));
`;

const finishes = {
  Quartz: /* glsl */ `
    vec2 stone = q.xz+vec2(.34,.64)*q.y;
    float sand = texture2D(map,stone*.33).r;
    float chips = texture2D(map,stone*.098).r;
    float fleck = texture2D(map,stone*.041).r;
    float cloud = texture2D(map,stone*.0035).r;
    float vein = stone.x+stone.y*.64+.11*sin(stone.y*7.+stone.x*4.)+
      .046*sin(stone.x*17.+stone.y*10.)+.014*fleck+.038*cloud;
    float bed = abs(sin(vein*4.7));
    float fissure = (1.-smoothstep(.004,.052+fwidth(bed),bed))*.27 + .18*exp(-bed*6.);
    vec3 base = mix(vec3(.75,.687,.575),vec3(.87,.844,.79),cloud);
    diffuseColor.rgb = base*(1.+.18*(sand-.5)+.10*(chips-.5)+.065*(fleck-.5))
       * (1.-fissure*vec3(.73,.87,1.));
  `,
  Backsplash: /* glsl */ `
    vec2 xy = q.xy-vec2(-4.256,.95);
    vec2 unit = vec2(.072,.244);
    vec2 cell = floor(xy/unit);
    vec2 pos = fract(xy/unit);
    float glaze = texture2D(map,(cell+.5)/2048.).r;
    float ripple = texture2D(map,xy*.012).r;
    float edge = pow(abs(2.*pos.x-1.),4.);
    diffuseColor.rgb = mix(vec3(.494,.513,.443),vec3(.801,.787,.680),glaze)
      * (.99+.064*(ripple-.5)+.12*edge)*jointShade(xy,unit,.0019);
  `,
  'Sage lacquer': /* glsl */ `
    float grain = texture2D(map,faceUV*vec2(.22,.038)).g;
    float paint = texture2D(map,faceUV*.39).r;
    diffuseColor.rgb = vec3(.211,.293,.236)*(.97+.155*(grain-.5)+.054*(paint-.5));
  `,
  'Warm Off White': plaster,
  'Bright White Render': plaster,
  'Charcoal Basalt': /* glsl */ `
    vec2 slab = faceUV + vec2(.30,-.08);
    float chips = texture2D(map,slab*.19).r;
    float veins = texture2D(map,slab.yx*vec2(.065,.012)).g;
    float rock = texture2D(map,slab*.0036).r;
    float variation = texture2D(map,(floor(slab/vec2(1.44,.64))+.5)/2048.).r;
    diffuseColor.rgb *= vec3(1.19,1.17,1.12) * jointShade(slab,vec2(1.44,.64),.004)
       * (1.+.35*(chips-.5)+.41*(veins-.5)+.14*(rock-.5)+.13*(variation-.5));
  `,
  'Garage Slats': /* glsl */ `
    float brushed = texture2D(map,faceUV.yx*vec2(.38,.013)).g;
    float edge = abs(fract((q.y-.22)/.36+.5)-.5)*.36;
    diffuseColor.rgb *= vec3(1.14,1.12,1.08)*(.95+.38*(brushed-.5))
      * (.59+.41*smoothstep(.015,.056,edge));
  `,
  'Driveway_Main': /* glsl */ `
    vec2 stone = q.xz-vec2(-9.4,6.162);
    vec2 unit = vec2(1.1,.905);
    vec2 cell = floor(stone/unit);
    float salt = fract(sin(dot(cell,vec2(13.43,74.3)))*1132.58);
    vec2 local = stone+cell.yx*.338;
    vec3 surface = texture2D(map,local*.179).rgb;
    vec3 grain = texture2D(map,local.yx*.84).rgb;
    vec3 pores = texture2D(map,local*3.52).rgb;
    diffuseColor.rgb = mix(surface,grain,.27)*vec3(.79,.79,.755)
      * (.93+salt*.14+(pores.r-.5)*.43)*jointShade(stone,unit,.005);
  `,
  'Cedar Screen': /* glsl */ `
    vec2 uvGrain = vec2(q.x+q.z+.028*q.y, q.y+.24*(q.z-q.x));
    float grain = texture2D(map,uvGrain*vec2(.66,.43)).g;
    float fibres = texture2D(map,uvGrain*vec2(.18,.09)).g;
    float plank = sin(37.*q.x+41.*q.z);
    diffuseColor.rgb *= vec3(1.,.95,.91)*(.87+.47*(grain-.5)+.55*(fibres-.5)+.055*plank);
  `,
  'Lawn Grass': /* glsl */ `
    vec2 grass = q.xz;
    float flecks = texture2D(map,grass*.205).b;
    float blades = texture2D(map,grass.yx*.084).b;
    float moss = texture2D(map,grass*.0017).r;
    float patches = texture2D(map,grass*.0052).r;
    vec3 hue = mix(vec3(.134,.213,.069),vec3(.245,.321,.136),.72*moss+.28*patches);
    diffuseColor.rgb = hue*(.99+.42*(flecks-.5)+.30*(blades-.5));
    if (abs(faceNormal.y)<.45) {
      diffuseColor.rgb = vec3(.14,.139,.126)*(.94+.24*texture2D(map,faceUV*.12).r)
        * jointShade(faceUV,vec2(1.15,.5),.004);
    }
  `,
  'Street Asphalt': /* glsl */ `
    float sand = texture2D(map,q.xz*.25).r;
    float gravel = texture2D(map,q.xz*.044).r;
    float wear = texture2D(map,q.xz*.0018).r;
    diffuseColor.rgb *= (.98+.42*(sand-.5)+.24*(gravel-.5)+.10*(wear-.5));
  `,
  'Living_Rug': /* glsl */ `
    vec2 local = abs(q.xz-vec2(4.254,2.04));
    vec2 margin = vec2(2.1435,1.88)-local;
    float edge = min(margin.x,margin.y);
    float fibre = texture2D(map,q.xz*.31).r;
    float yarn = texture2D(map,q.xz*.087).g;
    float wool = texture2D(map,q.zx*.05).b;
    float hem = 1.-smoothstep(.033,.04,edge);
    float border = 1.-smoothstep(.009,.015,abs(edge-.116));
    border += .55*(1.-smoothstep(.004,.008,abs(edge-.154)));
    float threads = .96+.24*(yarn-.5)+.32*(fibre-.5)+.27*(wool-.5);
    diffuseColor.rgb = mix(vec3(.63,.558,.448),vec3(.24,.275,.24),border+.52*hem)*threads;
  `,
};

// The overlay keeps the existing PBR and lighting hooks. All texture
// lookups use the material's base-colour slot; no extra sampler is bound.
export function detailSurfaces(root: Object3D) {
  const tile = detailTile();
  const restore: (()=>void)[] = [];
  const seen = new Set<MeshStandardMaterial>();
  const joints = root.getObjectByName('Driveway_Joints');
  root.traverseVisible(node => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const source = node.material;
    const rug = node.name==='Living_Rug';
    const mill = node.parent?.name==='Kitchen_Millwork';
    const cabinet = mill && source.name==='Sage Upholstery';
    const quartz = (mill || node.name==='Kitchen_Island_Top') && source.name==='Limestone Paving';
    const backsplash = mill && source.name==='Warm Ceramic Tile';
    const drive = node.name==='Driveway_Main' && !!source.map;
    const finish = quartz ? 'Quartz' : backsplash ? 'Backsplash' :
      cabinet ? 'Sage lacquer' : drive ? 'Driveway_Main' : rug ? 'Living_Rug' : source.name;
    const isolated = rug || drive || cabinet || quartz || backsplash;
    if (!Object.hasOwn(finishes,finish) || (!isolated && seen.has(source))) return;
    const code = finishes[finish as keyof typeof finishes];
    // The exported linen is shared with pillows and curtains.
    const mat = isolated ? source.clone() : source;
    if (isolated) {
      if (cabinet || quartz || backsplash) {
        mat.normalMap = mat.roughnessMap = mat.metalnessMap = null;
        mat.roughness = cabinet ? .36 : quartz ? .265 : .31;
      }
      if (rug) mat.normalScale.multiplyScalar(.16);
      if (drive && joints?.visible) {
        joints.visible = false;
        restore.push(()=>{joints.visible=true;});
      }
      node.material = mat;
      restore.push(()=>{node.material=source;mat.dispose();});
    }
    seen.add(mat);
    const before = source.onBeforeCompile, cache = source.customProgramCacheKey;
    const key = cache.call(source)+':finish:'+finish;
    const map = mat.map;
    if (!drive) mat.map = tile;
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (shader,renderer) => {
      before.call(source,shader,renderer);
      shader.fragmentShader = coursing + shader.fragmentShader.replace('#include <map_fragment>',`
        {
          vec3 q = cameraPosition - vViewPosition*mat3(viewMatrix);
          vec3 faceNormal = normalize(cross(dFdx(q),dFdy(q)));
          vec2 faceUV = abs(faceNormal.y)>.65 ? q.xz : (abs(faceNormal.x)>.65 ? q.zy : q.xy);
          ${code}
        }
      `);
    };
    mat.needsUpdate = true;
    if (!isolated) restore.push(()=>{
      mat.onBeforeCompile = before;
      mat.customProgramCacheKey = cache;
      mat.map = map;
      mat.needsUpdate = true;
    });
  });
  return () => { for (const undo of restore) undo(); tile.dispose(); };
}
