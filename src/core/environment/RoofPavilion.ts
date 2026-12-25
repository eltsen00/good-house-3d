import { Box3, Mesh, MeshStandardMaterial, SkinnedMesh } from 'three';
import type { Group, Object3D } from 'three';
import { omitParts, Parts, type Undo } from './InteriorParts';

export function roofPavilion(root:Object3D,parent:Group,undo:Undo) {
  const pavilion=root.getObjectByName('Stair_Pavilion');
  if(!pavilion)return;
  // The stair void has full-height glazing on both sides and an existing
  // sloping handrail. Keep both transverse guards and the terrace perimeter.
  root.getObjectByName('Roof_Terrace_Rail')?.traverse(node=>{
    if(node instanceof Mesh)omitParts(node,undo,({min,max})=>
      min.x> -2.36 && max.x<0 && min.y>10.19 && max.y<11.26 &&
      min.z> -4.925 && max.z< -1.074 && max.x-min.x<.085);
  });
  const metal=new MeshStandardMaterial({color:0x35383b,metalness:.56,roughness:.33});
  const brass=new MeshStandardMaterial({color:0xc29965,metalness:.66,roughness:.31});
  const pane=new MeshStandardMaterial({color:0x8eb5bc,transparent:true,opacity:.32,roughness:.19,depthWrite:false});
  const opal=new MeshStandardMaterial({color:0xfff4df,emissive:0xffda9a,emissiveIntensity:3.3});
  opal.name='Roof opal';
  undo.push(()=>{for(const m of [metal,brass,pane,opal])m.dispose();});

  // The outside track parks the panel clear of the top step and PV array.
  const frame=new Parts('Roof_Track',parent);
  frame.box(metal,[-1.196,12.47,.027],[2.44,.18,.143]);
  frame.box(brass,[-1.196,12.433,.102],[2.35,.009,.009],.002);
  frame.box(metal,[-1.111,11.29,-.09],[.049,2.18,.104]);
  frame.box(metal,[-.031,11.29,-.019],[.067,2.18,.084]);
  const leaf=new Parts('Door_Roof',parent);
  const x=-1.75,z=.037;
  leaf.box(pane,[x,11.3,z],[1.02,2.05,.017]);
  for(const sign of [-1,1]){
    leaf.box(metal,[x+sign*.538,11.3,z],[.062,2.18,.052]);
    leaf.box(metal,[x,11.3+sign*1.056,z],[1.02,.068,.052]);
    // A pair of thin non-reflective visibility bands on the glass.
    leaf.box(brass,[x,11.19+sign*.022,z],[1.017,.009,.019],.002);
    for(const dy of [-.152,.152])
      leaf.box(brass,[x+.538,11.24+dy,z+sign*.049],[.025,.024,.05]);
    leaf.box(brass,[x+.538,11.24,z+sign*.074],[.024,.365,.025]);
  }
  leaf.finish();

  // Two flush fixtures above the stair and one sheltered linear porch light.
  for(const depth of [-1.46,-4.08]){
    frame.box(metal,[-1.2,12.52,depth],[.75,.08,.186]);
    frame.box(opal,[-1.2,12.474,depth],[.698,.018,.142]);
  }
  frame.box(opal,[-.59,12.372,.064],[.89,.024,.061]);
  // A recessed channel along the exposed edge of the timber screen.
  frame.box(metal,[.212,12.539,-2.335],[.104,.044,2.74]);
  frame.box(opal,[.212,12.514,-2.335],[.056,.009,2.66]);
  // Shielded low lights recessed against the parapet, below the coping.
  for(const [px,pz] of [[-5.93,5.79],[-2.8,5.79],[.36,5.79],[1.6,-5.84]] as const){
    const side=pz>0?-1:1;
    frame.box(metal,[px,10.61,pz+side*.036],[.436,.143,.086]);
    frame.box(opal,[px,10.577,pz+side*.079],[.37,.041,.008],.003);
    frame.box(brass,[px,10.619,pz+side*.088],[.402,.018,.044]);
  }
  frame.finish();
  for(const group of [frame.group,leaf.group])group.traverse(o=>{
    if(o instanceof Mesh && o.material!==opal && o.material!==pane)o.castShadow=o.receiveShadow=true;
  });
}

// Local analytic area lights use the existing night dimmer. There are no
// extra shadow maps or changes to the scene's point-light count.
const lights=/* glsl */`
  float deckLight(vec3 p, vec3 n, vec3 centre, float halfWidth) {
    vec3 delta=centre-p;
    delta.x-=clamp(delta.x,-halfWidth,halfWidth);
    float d2=dot(delta,delta);
    float falloff=(1.-smoothstep(5.,14.,d2))/(.55+d2);
    return (.12+max(0.,dot(n,delta)*inversesqrt(max(.001,d2))))*falloff;
  }
`;
const wash=/* glsl */`
  if(roofPower>.001){
    vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix);
    if(p.y>9.2 && p.y<12.82 && abs(p.x)<7.42 && abs(p.z)<6.05){
      vec3 n=normalize(normal*mat3(viewMatrix));
      float value=0.;
      if(p.x> -2.47 && p.x<.21 && p.z<.02 && p.z> -5.85){
        value=1.75*(deckLight(p,n,vec3(-1.2,12.45,-1.46),.346)
                    +deckLight(p,n,vec3(-1.2,12.45,-4.08),.346));
        value*=smoothstep(9.22,10.02,p.y);
      }
      if(p.y>=10.19){
        value+=2.25*deckLight(p,n,vec3(-.59,12.34,.11),.445)*smoothstep(-.46,.04,p.z);
        if(p.x>0. && p.x<4.) {
          vec3 channel=vec3(.218,12.50,clamp(p.z,-3.665,-1.005));
          value+=1.28*deckLight(p,n,channel,0.)*smoothstep(0.,.18,p.x);
        }
        if(p.x>1. && p.z<2.9) {
          value+=2.5*(deckLight(p,n,vec3(5.37,12.427,-4.6),1.49)
                     +deckLight(p,n,vec3(5.37,12.427,-.48),1.49))*smoothstep(1.,3.,p.x);
        }
        if(abs(p.z)>2. && (p.z>0. || p.x>0.)){
          float x=p.z<0.?1.6:(p.x< -4.365?-5.93:(p.x< -1.22?-2.8:.36));
          value+=.78*deckLight(p,n,vec3(x,10.565,p.z>0.?5.69:-5.74),.18)
            *(1.-smoothstep(10.56,10.94,p.y))*smoothstep(2.,3.85,abs(p.z))
            *(p.z>0.?1.:smoothstep(0.,.85,p.x));
        }
      }
      outgoingLight+=diffuseColor.rgb*(1.-metalnessFactor)*vec3(1.,.657,.341)*value*roofPower;
    }
  }
`;

export function illuminateRoof(root:Object3D,power:{value:number},undo:Undo) {
  if(!root.getObjectByName('Stair_Pavilion'))return;
  const materials=new Set<MeshStandardMaterial>(),bounds=new Box3();
  root.updateWorldMatrix(true,true);
  root.traverseVisible(node=>{
    if(!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)
      || node.material.transparent || node.material.alphaTest || node.userData.walkSurface)return;
    const geo=node.geometry;
    if(!geo.boundingBox)geo.computeBoundingBox();
    if(!(node instanceof SkinnedMesh) && bounds.copy(geo.boundingBox).applyMatrix4(node.matrixWorld).max.y<9.2)return;
    materials.add(node.material);
  });
  for(const mat of materials) {
    const before=mat.onBeforeCompile,cache=mat.customProgramCacheKey;
    const key=cache.call(mat)+':roof-lights';
    mat.customProgramCacheKey=()=>key;
    mat.onBeforeCompile=(shader,renderer)=>{
      before.call(mat,shader,renderer);
      shader.uniforms.roofPower=power;
      shader.fragmentShader='uniform float roofPower;\n'+shader.fragmentShader
        .replace('void main() {',lights+'\nvoid main() {')
        .replace('#include <opaque_fragment>',wash+'\n#include <opaque_fragment>');
    };
    mat.needsUpdate=true;
    undo.push(()=>{mat.onBeforeCompile=before;mat.customProgramCacheKey=cache;mat.needsUpdate=true;});
  }
}
