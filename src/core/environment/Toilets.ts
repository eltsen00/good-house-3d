import { CylinderGeometry, Mesh, MeshStandardMaterial } from 'three';
import type { Group, Object3D } from 'three';
import { Trim, type Palette } from './Trim';
import { omitParts, type Undo, type Finish } from './InteriorParts';

const sites=[
  ['Senior',.724,.085,-3.975,1],
  ['East',-2.899,3.684,2.206,-1],
  ['Main',-4.751,6.984,2.727,-1],
] as const;

export function toilets(root:Object3D,parent:Group,m:Palette,undo:Undo){
  const water=new MeshStandardMaterial({color:0x71bfca,roughness:.09,metalness:.12,
    transparent:true,opacity:.74,depthWrite:false,emissive:0x102c32});
  water.onBeforeCompile=m.enamel.onBeforeCompile;
  undo.push(()=>water.dispose());
  for(const [id,x,y,z,direction] of sites){
    const batch=root.getObjectByName('Bath_Vanity_'+id);
    if(!batch)continue;
    batch.traverse(o=>{
      if(o instanceof Mesh)omitParts(o,undo,b=>b.min.y>y-.006&&b.max.y<y+.82&&
        b.min.x>x-.43&&b.max.x<x+.43&&b.min.z>z-.22&&b.max.z<z+.22);
    });
    const p=new Trim('Toilet_'+id,parent);
    p.group.position.set(x,y,z);
    p.group.rotation.y=direction*Math.PI/2;
    // Each row is height, transverse radius, longitudinal radius and offset.
    // Sweep continuously from the foot over the lip into the trap.
    function shell(mat:Finish,rows:[number,number,number,number][],upright=false){
      p.surface(mat,56,rows.length-1,(u,v)=>{
        const [h,a,b,c]=rows[Math.round(v*(rows.length-1))]!;
        const t=u*2*Math.PI, co=Math.cos(t),long=c+b*co;
        const side=a*Math.sin(t)*(1-.084*co);
        return upright?[side,.666+long,-.152-h-.045*long]:[side,h,long];
      });
    }
    shell(m.enamel,[
      [0,.142,.184,-.057],[.011,.149,.19,-.057],[.03,.149,.19,-.057],
      [.12,.142,.182,-.06],[.175,.145,.188,-.055],[.22,.15,.199,-.041],
      [.26,.164,.215,-.024],[.31,.179,.229,-.002],[.36,.19,.238,.009],
      [.407,.192,.24,.01],[.422,.19,.239,.01],[.43,.18,.229,.01],
      [.431,.157,.197,.023],[.426,.148,.187,.024],[.411,.143,.183,.024],
      [.384,.146,.185,.024],[.345,.14,.173,.019],[.299,.119,.148,.007],
      [.262,.09,.111,-.008],[.235,.066,.085,-.023],[.17,.049,.061,-.042],
      [.165,0,0,-.042]
    ]);
    shell(water,[[.287,.114,.142,.003],[.284,.106,.132,.001],[.283,0,0,.001]]);
    shell(m.enamel,[
      [.442,.18,.204,.043],[.448,.188,.21,.043],[.46,.189,.211,.043],
      [.47,.183,.206,.043],[.478,.16,.187,.043],[.474,.136,.165,.043],
      [.462,.126,.154,.043],[.449,.127,.155,.043],[.441,.134,.161,.043],
      [.442,.18,.204,.043]
    ]);
    shell(m.enamel,[
      [-.012,0,0,0],[-.012,.17,.183,0],[-.01,.183,.194,0],[0,.19,.201,0],
      [.012,.186,.199,0],[.019,.17,.183,0],[.024,0,0,0]
    ],true);
    for(const side of [-1,1]){
      p.disc(m.steel,side*.092,.441,-.157,.024,.022);
      p.add(m.steel,new CylinderGeometry(.018,.018,.064,24).rotateZ(Math.PI/2).translate(side*.092,.461,-.15));
      for(const h of [.57,.76])p.box(m.linen,[side*.121,h,-.135-(h-.666)*.045],[.023,.048,.012]);
      p.box(m.linen,[side*.156,.436,.046],[.027,.012,.052]);
    }
    p.box(m.enamel,[0,.218,-.294],[.319,.435,.218],.045);
    p.box(m.enamel,[0,.597,-.302],[.394,.376,.204],.055);
    p.box(m.steel,[0,.775,-.302],[.382,.012,.194],.006);
    p.box(m.enamel,[0,.791,-.302],[.401,.032,.212],.016);
    p.disc(m.steel,0,.809,-.302,.045,.009);
    p.disc(m.enamel,0,.814,-.302,.036,.005);
    p.strip(m.steel,.009,.817,-.302,.003,.002,.069);
    p.finish();
  }
}
