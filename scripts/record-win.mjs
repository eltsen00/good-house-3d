// Separate Edge session for presentations. Only browser rasterization is
// moved to the CPU. Leave ANGLE, hardware WebGL and the normal profile alone.
import { existsSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const { LOCALAPPDATA, ProgramFiles } = process.env;
const edge = [process.env['ProgramFiles(x86)'], ProgramFiles, LOCALAPPDATA]
  .filter(Boolean).map(folder => join(folder,'Microsoft','Edge','Application','msedge.exe')).find(existsSync);
if (!edge || !LOCALAPPDATA) throw new Error('找不到 Microsoft Edge，请使用普通启动入口。');

const host = '127.0.0.1';
const port = Number(process.env.PORT || 4173);
const url = 'http://' + host + ':' + port + '/';
const html = readFileSync('dist/index.html','utf8');
async function matchesBuild() {
  try {
    const response = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(2000)});
    return response.ok && (await response.text()) === html;
  } catch { return false; }
}

let server;
if (!await matchesBuild()) {
  const { preview } = await import('vite');
  server = await preview({ preview:{host,port,strictPort:true,open:false} });
  console.log('演示期间请保留此窗口。按 Ctrl+C 结束预览服务。');
}
const args = [
  '--user-data-dir=' + join(LOCALAPPDATA,'GoodHouse3D','EdgePresentation'),
  '--disable-gpu-rasterization','--no-first-run','--no-default-browser-check',
  '--start-maximized', '--app=' + url + '?presentation=1',
];
console.log('三层别墅 · 录制模式',url);
if (process.env.NO_OPEN === '1') {
  console.log('已检查启动参数和页面',args.at(-1));
  await server?.close();
} else {
  const browser=spawn(edge,args,{detached:true,stdio:'ignore'});
  await once(browser,'spawn');
  browser.unref();
}
