import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..');
const distDir = path.join(repoRoot, 'dist');
const portableRoot = path.join(distDir, '_portable', 'good-house-3d');
const portableDist = path.join(portableRoot, 'dist');

const shouldSkipBuild = process.argv.includes('--skip-build');

if (!shouldSkipBuild) {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npmCmd, ['run', 'build'], {
    cwd: repoRoot,
    // npm.cmd needs a command interpreter on current Windows Node releases.
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (!existsSync(path.join(distDir, 'index.html'))) {
  console.error('[package-dist] Missing dist/index.html. Run npm run build first.');
  process.exit(1);
}

rmSync(portableRoot, { recursive: true, force: true });
mkdirSync(portableDist, { recursive: true });

for (const entry of readdirSync(distDir)) {
  if (entry === '_portable') {
    continue;
  }
  cpSync(path.join(distDir, entry), path.join(portableDist, entry), {
    recursive: true,
  });
}

const macScriptSrc = path.join(scriptDir, 'start-mac.command');
const winScriptSrc = path.join(scriptDir, 'start-win.bat');
const macScriptDst = path.join(portableRoot, 'start-mac.command');
const winScriptDst = path.join(portableRoot, 'start-win.bat');

cpSync(macScriptSrc, macScriptDst);
cpSync(winScriptSrc, winScriptDst);
chmodSync(macScriptDst, 0o755);

const guideText = [
  '“好房子”三维可视化系统 —— 独立运行说明',
  '========================================',
  '',
  '本压缩/分发目录已包含完整静态构建产物 dist/ 与跨平台启动脚本，',
  '无需安装 Node.js 或配置开发环境即可在本地浏览器直接运行：',
  '',
  '1. Windows 用户：双击运行 start-win.bat',
  '2. macOS 用户：双击运行 start-mac.command',
  '   （若系统拦截未签名脚本，右键该文件 ->“打开”，或在终端执行 chmod +x start-mac.command && ./start-mac.command）',
  '',
  '注意：请勿直接双击 dist/index.html（file:// 协议无法加载 ES 模块与 3D 资源），',
  '请务必通过上述一键脚本启动本地 HTTP 服务后访问。',
  '',
].join('\n');

writeFileSync(path.join(portableRoot, '使用说明.txt'), guideText, 'utf8');
console.log(`[package-dist] Portable bundle ready at: ${portableRoot}`);
