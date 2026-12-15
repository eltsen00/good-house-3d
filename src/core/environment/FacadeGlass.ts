import { Box3, BufferGeometry, Frustum, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Object3D, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// The south panes share a setback to within a few centimetres. Use a single
// reflected view for all three storeys, clipped just past the outer frame.
// The actual transparent meshes still control openings, tint and depth.
const plane = 5.96;
const glazing = /* glsl */ `
{
  vec3 N = normalize(normal*mat3(viewMatrix));
  vec3 world = cameraPosition-vViewPosition*mat3(viewMatrix);
  float angle = 1.-abs(dot(normal,normalize(vViewPosition)));
  float grazing = pow(clamp(angle,0.,1.),4.);
  float reflection = .098+.58*grazing;
  vec3 radiance = outgoingLight;
  #ifdef SOUTH_GLASS
    if (cameraPosition.z>6.02 && world.z>5.61 && abs(N.z)>.92) {
      vec2 st = glassClip.xy/glassClip.w*vec2(-.5,.5)+.5;
      vec3 garden = texture2D(gardenView,st).rgb;
      radiance = min(radiance,vec3(1.1))*.10 + garden*vec3(.87,.96,1.);
      diffuseColor.a = clamp(reflection+.23*opacity,.12,.83);
    } else {
      diffuseColor.a = opacity*.43+.20*grazing;
      // Soften the point-light hotspot on the inner face without
      // darkening the transmitted garden or the low-energy reflections.
      radiance = .68*radiance/(1.+radiance*.76);
    }
  #else
    diffuseColor.a = opacity*.59+.34*grazing;
    radiance *= vec3(.72,.90,.94);
  #endif
  outgoingLight = radiance;
}
`;

export class FacadeGlass {
  private readonly probe = new Reflector(new BufferGeometry(), {
    textureWidth: 1152, textureHeight: 720, multisample: 0, clipBias: .0001,
  });
  private readonly materials = new Set<MeshStandardMaterial>();
  private readonly group = new Group();
  private readonly south: MeshStandardMaterial[] = [];
  private readonly hidden: MeshStandardMaterial[] = [];
  private readonly bounds = new Box3(new Vector3(-7.35,0,5.6),new Vector3(7.35,10,6.02));
  private readonly frustum = new Frustum();
  private readonly clip = new Matrix4();
  private readonly restore: (()=>void)[] = [];
  private readonly view = new Matrix4();
  private readonly projection = new Matrix4();
  private sliding = false;
  private light = NaN;
  private mode = '';

  constructor(private readonly root: Object3D) {
    this.probe.position.z = plane;
    this.probe.updateMatrixWorld();
    for (const name of ['Window_LivingRoom_Glass','Window_FamilyRoom_Glass','Window_MasterSuite_Glass',
      'Window_Bedroom_2F_West_Glass','Door_Balcony_FamilyRoom','Door_Balcony_MasterSuite',
      'Door_Balcony_Bedroom_2F_West','Window_East_1','Window_East_2','Window_SkyLounge',
      'Window_SkyLounge_East','Window_Kitchen','Balcony_Returns','Terrace_03_Rail','Roof_Terrace_Rail']) {
      this.install(root.getObjectByName(name));
    }
  }

  private install(group?: Object3D) {
    group?.traverse(node=>{
      if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
      const mat = node.material;
      const pane = mat.name==='Smoked Blue Glass';
      if (!mat.transparent || (!pane && mat.name!=='Clear Blue Railing Glass') || this.materials.has(mat)) return;
      this.materials.add(mat);
      if (pane) this.south.push(mat);
      const hook = mat.onBeforeCompile, cache = mat.customProgramCacheKey, write = mat.depthWrite;
      const key = cache.call(mat)+':glazing:'+pane;
      mat.depthWrite = false;
      mat.customProgramCacheKey = () => key;
      mat.onBeforeCompile = (shader,renderer) => {
        hook.call(mat,shader,renderer);
        if (pane) {
          shader.uniforms.gardenView = {value:this.probe.getRenderTarget().texture};
          shader.vertexShader = 'varying vec4 glassClip;\n'+shader.vertexShader.replace(
            '#include <project_vertex>', '#include <project_vertex>\n glassClip = gl_Position;');
          shader.fragmentShader = '#define SOUTH_GLASS\nuniform sampler2D gardenView;\nvarying vec4 glassClip;\n'+shader.fragmentShader;
        }
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',glazing+'\n#include <opaque_fragment>');
      };
      mat.needsUpdate = true;
      this.restore.push(()=>{
        mat.onBeforeCompile=hook;
        mat.customProgramCacheKey=cache;
        mat.depthWrite=write;
        mat.needsUpdate=true;
      });
    });
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, hour: number, mode:string) {
    // Comfort mounts after the initial compile and clones the sash material.
    if (!this.sliding) {
      const assembly = this.root.getObjectByName('Window_LivingRoom_Sliding');
      if (assembly) { this.install(assembly); this.sliding=true; }
    }
    if (camera.position.z<=6.02 || !this.south.length) return;
    camera.updateMatrixWorld();
    if (this.light===hour && this.mode===mode &&
        this.view.elements.every((x,i)=>Math.abs(x-camera.matrixWorld.elements[i]!)<.00005) &&
        this.projection.equals(camera.projectionMatrix)) return;
    this.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if (!this.frustum.setFromProjectionMatrix(this.clip).intersectsBox(this.bounds)) return;
    // No object sampling this texture may draw into it, even if clipped.
    for (const mat of this.south) {
      if (!mat.visible) continue;
      this.hidden.push(mat);
      mat.visible=false;
    }
    try {
      const probe = this.probe;
      if (!Array.isArray(probe.material)) {
        probe.onBeforeRender(renderer,scene,camera,probe.geometry,probe.material,this.group);
      }
      this.light=hour;
      this.mode=mode;
      this.view.copy(camera.matrixWorld);
      this.projection.copy(camera.projectionMatrix);
    } finally {
      for (const mat of this.hidden) mat.visible=true;
      this.hidden.length=0;
    }
  }

  reset() { this.light=NaN; }
  dispose() {
    for (const undo of this.restore) undo();
    this.probe.geometry.dispose();
    this.probe.dispose();
  }
}
