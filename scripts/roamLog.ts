import { appendFile, mkdir, rename, stat } from 'node:fs/promises';
import { freemem, totalmem } from 'node:os';
import { isIP } from 'node:net';
import path from 'node:path';
import type { Connect, Plugin } from 'vite';

// Local preview only. No retrieval route, no client-supplied paths.
const dir=path.resolve('logs');
const file=path.join(dir,'roam.jsonl');
let writes=Promise.resolve();
async function record(line:string) {
  await mkdir(dir,{recursive:true});
  const size=(await stat(file).catch(()=>null))?.size ?? 0;
  if (size>=4*1024*1024) await rename(file,path.join(dir,'roam-previous.jsonl'));
  await appendFile(file,line+'\n','utf8');
}

const collect:Connect.NextHandleFunction=(req,res,next)=>{
  if (req.url!=='/__villa_roam') return next();
  const finish=(status:number)=>{res.statusCode=status; res.end();};
  const ip=req.socket.remoteAddress?.replace(/^::ffff:/,'') ?? '';
  const host=req.headers.host ?? '';
  if (!isIP(ip) || !['127.0.0.1','::1'].includes(ip) ||
      !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return finish(403);
  res.setHeader('Cache-Control','no-store');
  if (req.method==='HEAD') {
    res.setHeader('X-Villa-Log','1');
    return finish(204);
  }
  if (req.method!=='POST' || req.headers.origin!=='http://'+host ||
      req.headers['content-type']!=='application/json') return finish(403);
  let body='';
  req.setEncoding('utf8');
  req.on('data',(chunk:string)=>{if(body.length<=32768) body+=chunk;});
  req.on('end',()=>{
    if (body.length>32768) return finish(413);
    try {
      const entry=JSON.parse(body);
      if (entry?.version!==1 || !Array.isArray(entry.frames) || entry.frames.length>48) return finish(400);
      // Sample physical memory on receipt only, outside the browser's render loop.
      const line=JSON.stringify({...entry,received:new Date().toISOString(),
        freeMiB:Math.round(freemem()/1048576),totalMiB:Math.round(totalmem()/1048576)});
      writes=writes.then(()=>record(line)).then(()=>finish(204),()=>finish(500));
    } catch { finish(400); }
  });
};

export const roamLog:Plugin={
  name:'villa-local-roam-log',
  configureServer(server){ server.middlewares.use(collect); },
  configurePreviewServer(server){ server.middlewares.use(collect); },
};
