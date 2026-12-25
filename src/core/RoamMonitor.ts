import { PointLight, SpotLight, Vector3 } from 'three';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';

type Frame = {
  targetHour?:number; focus?:string;
  clock?:number; recovering?:boolean; zone?:string; tab?:string;
  id:number; t:number; gap:number; raf:number; loopDelay:number; rafLag:number; focused:boolean; walk:number; update:number; pick:number;
  module:string; moduleMs:number; glass:number; render:number; cpu:number; gpu:number|null;
  xyz:number[]; dir:number[]; mode:string; hour:number; smooth:boolean; mirror:boolean;
  power:number; dirty:number; calls:number; triangles:number; programs:number;
  textures:number; geometries:number; width:number; height:number;
};
type AnimationFrameEntry = PerformanceEntry & {
  renderStart:number; styleAndLayoutStart:number; scripts:readonly {duration:number}[];
};
type Timer = { TIME_ELAPSED_EXT:number; GPU_DISJOINT_EXT:number };
const pulseMs=125;
const endpoint='/__villa_roam';
const ms=(n:number)=>Math.round(n*10)/10;
const xyz=(v:Vector3)=>[v.x,v.y,v.z].map(n=>Math.round(n*100)/100);

// GPU results arrive several frames late. Attach them to the original frame
// and keep its neighbours. Never wait for rendering to finish on the CPU.
export class RoamMonitor {
  private readonly gl:WebGL2RenderingContext;
  private timer:Timer|null;
  private readonly pending:{query:WebGLQuery;frame:Frame}[]=[];
  private readonly pool:WebGLQuery[]=[];
  private active:WebGLQuery|null=null;
  private readonly dir=new Vector3();
  private readonly history:Frame[]=[];
  private readonly reports:object[]=[];
  private readonly session=Math.random().toString(36).slice(2,12);
  private readonly lights:(PointLight|SpotLight)[];
  private readonly mirror;
  private readonly adapter:string;
  private readonly observer?:PerformanceObserver;
  private readonly frameObserver?:PerformanceObserver;
  private readonly longFrames:{t:number;ms:number;beforeRender:number;script:number;layoutAndPaint:number}[]=[];
  private readonly presentation=new URLSearchParams(location.search).get('presentation')==='1';
  private readonly tasks:{t:number;ms:number}[]=[];
  // A separate timer keeps ticking even when the browser skips frame callbacks.
  private readonly pulse:ReturnType<typeof setInterval>;
  private beat=performance.now();
  private delay=0;
  private saving=false;
  private last=0;
  private lastRaf=0;
  private seq=0;
  private due=0;
  private deadline=0;
  private worst=0;
  private peak?:Frame;
  private count=0;
  private over40=0;
  private elapsed=0;
  private lastReport=performance.now();
  private dead=false;
  private readonly tag=document.querySelector<HTMLElement>('.hud-fps-tag');

  constructor(private readonly renderer:WebGLRenderer,scene:Scene) {
    this.gl=renderer.getContext() as WebGL2RenderingContext;
    const info=typeof this.gl.getParameter==='function' && this.gl.getExtension('WEBGL_debug_renderer_info');
    this.adapter=info?String(this.gl.getParameter(info.UNMASKED_RENDERER_WEBGL)):'unknown';
    // Timer queries add driver traffic to every frame. Opt in only for GPU profiling.
    this.timer=new URLSearchParams(location.search).get('gpuTiming')==='1'
      ? this.gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
    this.pulse=setInterval(()=>{
      const now=performance.now();
      this.delay=Math.max(this.delay,now-this.beat-pulseMs);
      this.beat=now;
    },pulseMs);
    this.lights=scene.children.filter((o):o is PointLight|SpotLight=>o instanceof PointLight || o instanceof SpotLight);
    this.mirror=scene.getObjectByName('Core_VanityMirror');
    if (typeof PerformanceObserver!=='undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      this.observer=new PerformanceObserver(list=>{
        for(const e of list.getEntries()) this.tasks.push({t:ms(e.startTime),ms:ms(e.duration)});
        if(this.tasks.length>16)this.tasks.splice(0,this.tasks.length-16);
      });
      this.observer.observe({type:'longtask'});
    }
    // A long frame can occur with no long JS task. Keep phase timings, never
    // script URLs or input contents. beforeRender is not a GPU time estimate.
    if (typeof PerformanceObserver!=='undefined' && PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) {
      this.frameObserver=new PerformanceObserver(list=>{
        for(const e of list.getEntries() as AnimationFrameEntry[]) {
          this.longFrames.push({t:ms(e.startTime),ms:ms(e.duration),
            beforeRender:ms(e.renderStart?e.renderStart-e.startTime:0),
            script:ms(e.scripts.reduce((sum,s)=>sum+s.duration,0)),
            layoutAndPaint:ms(e.styleAndLayoutStart?e.startTime+e.duration-e.styleAndLayoutStart:0)});
        }
        if(this.longFrames.length>12)this.longFrames.splice(0,this.longFrames.length-12);
      });
      this.frameObserver.observe({type:'long-animation-frame'});
    }
    if (this.tag) {
      this.tag.title='点击或按 F8 下载本次漫游性能日志';
      this.tag.style.cursor='pointer';
      this.tag.addEventListener('click',this.download);
    }
    document.addEventListener('keydown',this.key);
    window.addEventListener('pagehide',this.flush);
    if (location.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(location.hostname)) {
      void fetch(endpoint,{method:'HEAD',cache:'no-store'}).then(res=>{
        this.saving=res.headers.get('X-Villa-Log')==='1';
      }).catch(()=>{});
    }
  }

  resume() {
    this.last=this.lastRaf=this.delay=0;
    this.beat=performance.now();
  }

  start(raf:number,now:number):Frame {
    this.poll();
    const frame:Frame={
      id:++this.seq,t:ms(now),gap:this.last?ms(now-this.last):0,raf:this.lastRaf?ms(raf-this.lastRaf):0,
      loopDelay:this.last?ms(Math.max(this.delay,now-this.beat-pulseMs)):0,
      rafLag:ms(now-raf),focused:document.hasFocus?.()??true,
      walk:0,update:0,pick:0,module:'',moduleMs:0,glass:0,render:0,cpu:0,gpu:null,
      xyz:[],dir:[],mode:'',hour:0,smooth:false,mirror:false,power:0,dirty:0,
      calls:0,triangles:0,programs:0,textures:0,geometries:0,width:0,height:0,
    };
    this.delay=0;
    this.last=now;
    this.lastRaf=raf;
    return frame;
  }

  beginDraw(frame:Frame) {
    this.lights.forEach((light,i)=>{
      if(light.intensity>0) frame.power|=1<<i;
      if(light.shadow.needsUpdate) frame.dirty|=1<<i;
    });
    frame.mirror=!!this.mirror?.visible;
    const ext=this.timer,gl=this.gl;
    if (!ext || this.pending.length>=16 || gl.isContextLost()) return;
    if (gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)) return;
    this.active=this.pool.pop()??gl.createQuery();
    if(this.active) gl.beginQuery(ext.TIME_ELAPSED_EXT,this.active);
  }

  endDraw(frame:Frame) {
    if (this.active && this.timer) {
      this.gl.endQuery(this.timer.TIME_ELAPSED_EXT);
      this.pending.push({query:this.active,frame});
      this.active=null;
    }
  }

  private poll() {
    const gl=this.gl,ext=this.timer;
    if (!ext || this.pending.length<4 || gl.isContextLost()) return;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      for(const p of this.pending) gl.deleteQuery(p.query);
      this.pending.length=0;
      return;
    }
    while(this.pending.length>=4) {
      const {query,frame}=this.pending[0]!;
      if(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)) break;
      frame.gpu=ms(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
      this.pool.push(query);
      this.pending.shift();
    }
  }

  finish(frame:Frame,camera:PerspectiveCamera,mode:string,hour:number,smooth:boolean) {
    const {info,domElement}=this.renderer;
    frame.calls=info.render.calls;
    frame.triangles=info.render.triangles;
    frame.programs=info.programs?.length??0;
    frame.textures=info.memory.textures;
    frame.geometries=info.memory.geometries;
    frame.xyz=xyz(camera.position);
    frame.dir=xyz(camera.getWorldDirection(this.dir));
    frame.mode=mode;
    frame.focus=document.activeElement===domElement?'scene':document.activeElement?.tagName;
    frame.hour=ms(hour);
    frame.smooth=smooth;
    frame.width=domElement.width;
    frame.height=domElement.height;
    frame.cpu=ms(performance.now()-this.last);
    this.history.push(frame);
    if(this.history.length>48)this.history.shift();
    const duration=Math.max(frame.gap,frame.raf,frame.cpu);
    if (duration>this.worst) {
      this.worst=duration;
      this.peak=frame;
    }
    if (frame.gap>0) {
      this.count++;
      this.elapsed+=frame.gap;
      if (frame.gap>40) this.over40++;
    }
    if (this.worst>=80 && !this.due) {
      this.due=frame.id+8;
      this.deadline=frame.t+1500;
    }
    if (this.due && (frame.id>=this.due || frame.t>=this.deadline)) this.report('stall');
    else if (!this.due && ((frame.id===18 && !this.reports.length) || frame.t-this.lastReport>30000)) this.report('sample');
  }

  private report(reason:string) {
    if (!this.history.length) return;
    const sample=reason==='sample';
    const entry={
      version:1,adapter:this.adapter,gpuTiming:!!this.timer,session:this.session,automated:navigator.webdriver,reason,time:new Date().toISOString(),worstMs:this.worst,
      peak:this.peak,over40:this.over40,intervals:this.count,
      fps:this.elapsed?ms(1000*this.count/this.elapsed):null,
      lightNames:this.lights.map(light=>light.name),
      heapMiB:Math.round(((performance as Performance & {memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize??0)/1048576),
      presentation:this.presentation,
      longFrames:this.longFrames.filter(f=>f.t+f.ms>=this.lastReport).slice(-6),
      tasks:this.tasks.filter(task=>task.t+task.ms>=this.lastReport).slice(-6),frames:this.history.slice(sample?-10:-30),
    };
    this.reports.push(entry);
    if(this.reports.length>24)this.reports.shift();
    this.lastReport=performance.now();
    this.due=this.worst=this.count=this.elapsed=this.over40=0;
    this.peak=undefined;
    if(this.saving) {
      void fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(entry),keepalive:true}).catch(()=>{});
    }
  }

  private readonly flush=()=>{ if(this.due) this.report('stall'); };
  private readonly key=(e:KeyboardEvent)=>{
    if(e.code==='F8' && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      this.download();
    }
  };
  private readonly download=()=>{
    this.report('manual');
    const url=URL.createObjectURL(new Blob([JSON.stringify(this.reports)],{type:'application/json'}));
    const a=document.createElement('a');
    a.href=url;
    a.download='villa-roam-'+this.session+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),5000);
  };

  dispose() {
    if(this.dead)return;
    this.dead=true;
    clearInterval(this.pulse);
    this.flush();
    this.observer?.disconnect();
    this.frameObserver?.disconnect();
    window.removeEventListener('pagehide',this.flush);
    document.removeEventListener('keydown',this.key);
    this.tag?.removeEventListener('click',this.download);
    if(this.tag) { this.tag.title='';this.tag.style.cursor=''; }
    for (const p of this.pending) this.gl.deleteQuery(p.query);
    for (const q of this.pool) this.gl.deleteQuery(q);
  }
}
