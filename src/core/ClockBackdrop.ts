import type { PerspectiveCamera } from 'three';

// Sample only when the view settles. Even an asynchronous read can trigger
// a full back-buffer resolve on ANGLE. Never poll it during a camera turn.
// A fence lets the renderer keep drawing while the GPU finishes the transfer.
export class ClockBackdrop {
  private buffer:WebGLBuffer|null=null;
  private fence:WebGLSync|null=null;
  private next=0;
  private readonly pixels=new Uint8Array(96*4);
  private target:HTMLElement|null=null;

  private pose=new Float32Array(7);
  private change=0;
  private pending=true;
  private lastLight='';
  sample(gl:WebGL2RenderingContext, canvas:HTMLCanvasElement, time:number, camera:PerspectiveCamera, light:string) {
    const p=camera.position,q=camera.quaternion,a=this.pose;
    // The clock's center moves when the user resizes it, even at a fixed camera pose.
    light+='|'+(this.target?.dataset.clock??'');
    if(light!==this.lastLight || Math.abs(p.x-a[0]!)+Math.abs(p.y-a[1]!)+Math.abs(p.z-a[2]!)>.035 ||
       Math.abs(q.x-a[3]!)+Math.abs(q.y-a[4]!)+Math.abs(q.z-a[5]!)+Math.abs(q.w-a[6]!)>.009) {
      p.toArray(a);q.toArray(a,3);
      this.change=time;
      this.pending=true;
      this.lastLight=light;
    }
    if(time-this.change<210)return;
    if (this.fence) {
      const result=gl.clientWaitSync(this.fence,0,0);
      if (result===gl.TIMEOUT_EXPIRED) return;
      gl.deleteSync(this.fence);
      this.fence=null;
      if (result===gl.WAIT_FAILED || !this.target) return;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,this.buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,this.pixels);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
      let value=0;
      for (let i=0;i<this.pixels.length;i+=4)
        value+=this.pixels[i]!*.213+this.pixels[i+1]!*.715+this.pixels[i+2]!*.072;
      const mean=value/96;
      const current=this.target.dataset.light;
      const tone=mean>156?'high':mean<111?'low':current;
      if (tone && tone!==current) this.target.dataset.light=tone;
    }
    if (!this.pending || time<this.next) return;
    this.pending=false;
    this.next=time+550;
    this.target=document.querySelector<HTMLElement>('[data-clock]');
    if (!this.target || canvas.width<96 || !canvas.height) return;
    const rect=this.target.getBoundingClientRect();
    const bounds=canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const x=Math.round((rect.left+rect.width*.5-bounds.left)*canvas.width/bounds.width)-48;
    const y=Math.round((bounds.bottom-rect.top-rect.height*.38)*canvas.height/bounds.height);
    if(x<0 || x+96>canvas.width || y<0 || y>=canvas.height) return;
    this.buffer??=gl.createBuffer();
    if (!this.buffer) return;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,this.buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER,this.pixels.length,gl.STREAM_READ);
    gl.readPixels(x,y,96,1,gl.RGBA,gl.UNSIGNED_BYTE,0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
    this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  }

  dispose(gl:WebGL2RenderingContext) {
    if(this.fence) gl.deleteSync(this.fence);
    gl.deleteBuffer(this.buffer);
    this.reset();
  }

  // Lost contexts invalidate handles before they can be explicitly deleted.
  reset() {
    this.next=0;
    this.pending=true;
    this.fence=this.buffer=this.target=null;
  }
}
