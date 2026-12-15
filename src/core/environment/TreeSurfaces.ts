import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { randomSequence } from './TreeGrowth';

function canvas(width: number, height: number) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element.getContext('2d')!;
}

function finish(ctx: CanvasRenderingContext2D) {
  const texture = new CanvasTexture(ctx.canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function barkTexture() {
  const ctx = canvas(512,1024);
  const rand = randomSequence(573);
  ctx.fillStyle = '#79654d';
  ctx.fillRect(0,0,512,1024);
  ctx.lineCap = 'round';
  for (let i=0;i<7500;i++) {
    const x = 512*rand(), y = 1024*rand(), length = (10+rand()*160)/(i<850 ? 1 : 4);
    const width = (i<850 ? 12 : 2.7)*rand();
    ctx.strokeStyle = rand()<.55 ? 'rgba(49,34,22,.28)' : 'rgba(202,182,149,.21)';
    ctx.lineWidth = width;
    for (const offset of [0,-1024]) {
      ctx.beginPath();
      ctx.moveTo(x,y+offset);
      ctx.quadraticCurveTo(x+width*.6,y+offset+length*.6,x+width*.14,y+offset+length);
      ctx.stroke();
    }
  }
  const texture = finish(ctx);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

// Four 1024 px cells share a single alpha-cutout atlas. Draw each branch
// from the stem outwards so individual leaves never float free in closeup.
export function sprayTexture() {
  const ctx = canvas(2048,2048);
  const rand = randomSequence(71457);
  const tau = 2*Math.PI;
  function leaf(x: number, y: number, angle: number, size: number, narrow: boolean) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(size,size*(narrow ? .6 : .94));
    const tone = 182+Math.floor(rand()*70);
    ctx.fillStyle = 'rgb('+tone+','+Math.min(255,tone+5)+','+(tone-18)+')';
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.bezierCurveTo(.17,-.4,.56,-.26,1,0);
    ctx.bezierCurveTo(.52,.32,.29,.33,0,0);
    ctx.fill();
    ctx.fillStyle = 'rgba(60,78,28,.22)';
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.bezierCurveTo(.17,-.4,.56,-.26,1,0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,217,.65)';
    ctx.lineWidth = .012;
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.lineTo(.94,0);
    for (let i=0;i<4;i++) {
      const a = .13+i*.148;
      ctx.moveTo(a,0); ctx.lineTo(a+.19,.14);
      ctx.moveTo(a,0); ctx.lineTo(a+.16,-.14);
    }
    ctx.stroke();
    ctx.restore();
  }
  function flower(x: number, y: number, radius: number) {
    const angle = rand()*tau;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.scale(radius,radius*(.55+rand()*.45));
    for (let j=0;j<5;j++) {
      ctx.rotate(tau/5);
      ctx.fillStyle = rand()>.36 ? '#fff6ff' : '#ffb3cd';
      ctx.beginPath();
      ctx.ellipse(.49,0,.54,.39,0,0,tau);
      ctx.fill();
    }
    ctx.fillStyle = '#ca3155';
    ctx.beginPath(); ctx.arc(0,0,.29,0,tau); ctx.fill();
    ctx.fillStyle = '#fff389';
    for (let k=0;k<8;k++) {
      ctx.rotate(tau/8);
      ctx.beginPath(); ctx.arc(.32,0,.057,0,tau); ctx.fill();
    }
    ctx.restore();
  }
  for (let tile=0;tile<4;tile++) {
    ctx.save();
    ctx.translate((tile%2)*1024,tile<2 ? 1024 : 0);
    ctx.beginPath(); ctx.rect(12,12,1000,1000); ctx.clip();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#776040';
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(512,1012); ctx.lineTo(512,139); ctx.stroke();
    const rows = tile===2 ? 9 : 6;
    for (let j=0;j<rows;j++) for (const sign of [-1,1]) {
      const t = j/rows;
      const y = 935-670*t-36*rand();
      const reach = (263+rand()*83)*(.89+.12*Math.sin(t*Math.PI)-.59*t*t);
      const x = 512+sign*reach, endY = y-90-104*rand();
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(512,y); ctx.lineTo(x,endY); ctx.stroke();
      const angle = Math.atan2(endY-y,x-512);
      const pairs = tile===2 ? 5 : 3;
      for (let k=1;k<=pairs;k++) {
        const s = k/pairs;
        const px = 512+sign*reach*s, py = y+(endY-y)*s;
        const size = (tile===2 ? 153 : 126)*(.75+rand()*.38)*(1-.23*t);
        for (const f of [-1,1]) leaf(px,py,angle+f*(.53+rand()*.75),size,tile===0);
        if (k===pairs) leaf(px,py,angle,size,false);
      }
      if (tile===3) for (let k=0;k<7;k++) {
        const s = .4+.6*rand();
        flower(512+sign*reach*s+132*rand()-66,y+(endY-y)*s+123*rand()-65,33+rand()*34);
      }
    }
    ctx.restore();
  }
  return finish(ctx);
}
