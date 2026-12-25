// node scripts/roam-report.mjs [logs/roam.jsonl | villa-roam-*.json]
import { readFileSync } from 'node:fs';

const input = process.argv[2] || 'logs/roam.jsonl';
const text = readFileSync(input, 'utf8').trim();
const entries = text.startsWith('[') ? JSON.parse(text) : text.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
const sessions = new Map();
const cost = f => Math.max(f.gap, f.raf, f.cpu);
for (const entry of entries) {
  if (!entry.frames?.length) continue;
  const { session, automated, time, frames, tasks = [], worstMs } = entry;
  const stats = sessions.get(session) ?? {
    session, source: automated == null ? '?' : automated ? 'auto' : 'local',
    last: '', peakMs: 0, events: 0, worst: [],
  };
  sessions.set(session, stats);
  stats.last = new Date(time).toLocaleTimeString('zh-CN',{hour12:false});
  stats.peakMs = Math.max(stats.peakMs, worstMs);
  if (worstMs < 80) continue;
  stats.events++;
  const peak = entry.peak ?? frames.reduce((a,b) => cost(a) > cost(b) ? a : b);
  const prev = frames.find(f => f.id === peak.id-1);
  const window = frames.filter(f => Math.abs(f.id-peak.id) <= 2);
  const max = key => Math.max(...window.map(f => f[key] ?? 0));
  const task = tasks.filter(t => t.t < peak.t+peak.cpu && t.t+t.ms > peak.t-peak.gap);
  const changed = key => prev ? peak[key]-prev[key] : null;
  stats.worst.push({
    frame: peak.id, ms: worstMs, hour: peak.hour, mode: peak.mode,
    xyz: peak.xyz.join(','), glass: peak.mirror, cpu: max('cpu'),
    gpu: window.some(f => f.gpu!=null) ? max('gpu') : null,
    loopDelay: peak.loopDelay ?? null, rafLag: peak.rafLag ?? null, focused: peak.focused ?? null,
    freeMiB: entry.freeMiB ?? null,
    mainTask: Math.max(0,...task.map(t=>t.ms)), dirty: peak.dirty,
    programsDelta: changed('programs'), texturesDelta: changed('textures'),
  });
}
console.table([...sessions.values()].map(({worst,...summary}) => summary));
for (const stats of sessions.values()) {
  if (!stats.events || (!process.argv[2] && stats.source==='auto')) continue;
  console.log(stats.session, '最慢记录及前后各两帧的 CPU、GPU 峰值（毫秒）');
  console.table(stats.worst.sort((a,b)=>b.ms-a.ms).slice(0,8));
}
