import type { MeshStandardMaterial } from 'three';

// Derivatives of two travelling waves plus the wakes of the floating
// toys. All calculations use the original material pass and existing light.
// No screen copy, transmission buffer, reflector camera or extra sampler.
export function waterFinish(mat:MeshStandardMaterial,stream=false) {
  const clock={value:0};
  const before=mat.onBeforeCompile;
  mat.transparent=true;
  mat.depthWrite=false;
  mat.forceSinglePass=true;
  mat.opacity=stream ? .52 : .48;
  mat.customProgramCacheKey=()=>stream?'villa-tap-1':'villa-tub-1';
  mat.onBeforeCompile=(shader,renderer)=>{
    before.call(mat,shader,renderer);
    shader.uniforms.waterClock=clock;
    shader.vertexShader='varying vec3 liquidPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n liquidPos = position;');
    const bump=stream?`
      float flow = liquidPos.y*164. + waterClock*19. + liquidPos.x*68.;
      normal = normalize(normal+.075*vec3(sin(flow),cos(flow*.73),0.));
    `:`
      vec2 q = liquidPos.xz - vec2(-5.69,2.93);
      vec2 a = q - vec2(-.22,-.06), b=q-vec2(.21,.056);
      float t=waterClock;
      vec2 ripple = vec2(cos(18.*q.x+23.*q.y+t*1.3),sin(22.*q.x-16.*q.y-t*1.6))*.034;
      ripple+=.018*vec2(sin(q.y*57.+q.x*31.-t),cos(q.x*56.-q.y*47.+t*2.));
      ripple+=.024*a*cos(93.*length(a)-t*4.)/(.04+dot(a,a)*4.);
      ripple+=.021*b*cos(87.*length(b)-t*4.)/(.04+dot(b,b)*4.);
      normal=normalize(mat3(viewMatrix)*vec3(ripple.x,1.,ripple.y));
    `;
    shader.fragmentShader='uniform float waterClock; varying vec3 liquidPos;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+bump)
      .replace('#include <opaque_fragment>',`
        float grazing=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
        vec3 refl=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float sky=smoothstep(.46,.88,refl.y);
        float strength=clamp(dot(outgoingLight,vec3(.35,.7,.24)),.016,.58);
        outgoingLight += strength*vec3(.51,.82,1.)*(grazing+sky*.21);
        diffuseColor.a += .39*grazing;
        ${stream ? `
          float sheen=pow(max(0.,cos(8.*refl.x+.1*sin(flow))),12.);
          outgoingLight+=strength*vec3(.9,1.,1.)*sheen;
          diffuseColor.a+=.16*sheen;
        ` : `
          float bands=pow(max(0.,cos(19.*refl.x+4.*refl.z)),9.);
          float rim=smoothstep(.87,1.,pow(abs(q.x/.784),3.)+pow(abs(q.y/.33),3.));
          float rings=pow(max(0.,sin(107.*length(a)-t*3.8)),10.)*exp(-length(a)*8.)
                     +pow(max(0.,sin(119.*length(b)-t*4.3)),10.)*exp(-length(b)*9.);
          outgoingLight+=vec3(.8,.96,1.)*strength*(bands*sky*.47+rings*.75+rim*.65);
          diffuseColor.a+=.16*rim+.13*rings;
        `}
        #include <opaque_fragment>`);
  };
  return clock;
}
