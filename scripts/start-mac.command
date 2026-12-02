#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
START_PORT="${PORT:-4173}"
NO_OPEN="${NO_OPEN:-0}"

resolve_dist_dir() {
  if [[ -f "${SCRIPT_DIR}/dist/index.html" ]]; then
    echo "${SCRIPT_DIR}/dist"
    return 0
  fi
  if [[ -f "${SCRIPT_DIR}/../dist/index.html" ]]; then
    (cd "${SCRIPT_DIR}/../dist" && pwd)
    return 0
  fi
  if [[ -f "${SCRIPT_DIR}/index.html" ]]; then
    echo "${SCRIPT_DIR}"
    return 0
  fi
  return 1
}

if ! DIST_DIR="$(resolve_dist_dir)"; then
  echo ""
  echo "[错误] 未找到静态构建产物 dist/index.html。"
  echo "请先在项目根目录执行：npm run build"
  echo "或确保本脚本与 dist/ 目录位于同一文件夹下。"
  echo ""
  if [[ -t 0 ]]; then
    read -r -n 1 -p "按任意键退出..."
    echo ""
  fi
  exit 1
fi

has_real_python3() {
  local py_bin
  py_bin="$(command -v python3 2>/dev/null || true)"
  if [[ -z "${py_bin}" ]]; then
    return 1
  fi
  # Avoid triggering macOS Xcode CLT GUI popup on /usr/bin/python3 stub
  if [[ "${py_bin}" == "/usr/bin/python3" ]] && ! xcode-select -p >/dev/null 2>&1; then
    return 1
  fi
  "${py_bin}" -c "import http.server" >/dev/null 2>&1
}

PORT_FILE="$(mktemp "${TMPDIR:-/tmp}/good-house-port.XXXXXX")"
SERVER_PID=""

cleanup() {
  rm -f "${PORT_FILE}"
  if [[ -n "${SERVER_PID}" ]] && kill -0 "${SERVER_PID}" >/dev/null 2>&1; then
    kill "${SERVER_PID}" >/dev/null 2>&1 || true
    wait "${SERVER_PID}" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM HUP

start_with_python3() {
  python3 -u - "${DIST_DIR}" "${START_PORT}" "${PORT_FILE}" <<'PYEOF' &
import functools
import http.server
import mimetypes
import os
import sys

root_dir = os.path.abspath(sys.argv[1])
start_port = int(sys.argv[2])
port_file = sys.argv[3]

MIME_OVERRIDES = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
    ".obj": "text/plain; charset=utf-8",
    ".mtl": "text/plain; charset=utf-8",
    ".fbx": "application/octet-stream",
    ".bin": "application/octet-stream",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".hdr": "application/octet-stream",
    ".woff2": "font/woff2",
}

for ext, mime in MIME_OVERRIDES.items():
    mimetypes.add_type(mime, ext)


class StaticHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        **MIME_OVERRIDES,
    }

    def log_message(self, format, *args):
        pass


class ReusableHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True


handler = functools.partial(StaticHandler, directory=root_dir)
httpd = None
selected_port = None

for candidate in range(start_port, 4200):
    try:
        httpd = ReusableHTTPServer(("127.0.0.1", candidate), handler)
        selected_port = candidate
        break
    except OSError:
        continue

if httpd is None or selected_port is None:
    sys.stderr.write("No free port available in range.\n")
    sys.exit(2)

with open(port_file, "w", encoding="utf-8") as fh:
    fh.write(str(selected_port))

try:
    httpd.serve_forever()
finally:
    httpd.server_close()
PYEOF
  SERVER_PID="$!"
}

start_with_node() {
  node - "${DIST_DIR}" "${START_PORT}" "${PORT_FILE}" <<'JSEOF' &
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const rootDir = path.resolve(process.argv[2]);
const startPort = Number(process.argv[3]) || 4173;
const portFile = process.argv[4];

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.obj': 'text/plain; charset=utf-8',
  '.mtl': 'text/plain; charset=utf-8',
  '.fbx': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.hdr': 'application/octet-stream',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const resolved = path.resolve(rootDir, relative);

  if (resolved !== rootDir && !resolved.startsWith(rootDir + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let target = resolved;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    target = path.join(target, 'index.html');
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_MAP[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(target).pipe(res);
});

function tryListen(port) {
  if (port >= 4200) {
    process.stderr.write('No free port available in range.\n');
    process.exit(2);
  }
  server.once('error', () => {
    tryListen(port + 1);
  });
  server.listen(port, '127.0.0.1', () => {
    fs.writeFileSync(portFile, String(port), 'utf8');
  });
}

tryListen(startPort);
JSEOF
  SERVER_PID="$!"
}

RUNTIME_LABEL=""
if has_real_python3; then
  RUNTIME_LABEL="Python 3"
  start_with_python3
elif command -v node >/dev/null 2>&1; then
  RUNTIME_LABEL="Node.js"
  start_with_node
else
  echo "[错误] 未检测到可用的 Python 3 或 Node.js 本地静态服务运行时。"
  echo "请安装 Python 3（或 Xcode Command Line Tools）后重试。"
  exit 1
fi

SELECTED_PORT=""
for _ in $(seq 1 50); do
  if [[ -s "${PORT_FILE}" ]]; then
    SELECTED_PORT="$(cat "${PORT_FILE}")"
    break
  fi
  if ! kill -0 "${SERVER_PID}" >/dev/null 2>&1; then
    echo "[错误] 本地静态服务启动失败。"
    exit 1
  fi
  sleep 0.1
done

if [[ -z "${SELECTED_PORT}" ]]; then
  echo "[错误] 本地静态服务启动超时。"
  exit 1
fi

APP_URL="http://127.0.0.1:${SELECTED_PORT}/"
echo "=================================================="
echo " “好房子”三维可视化系统 · 本地独立运行服务已启动"
echo " 静态目录：${DIST_DIR}"
echo " 运行环境：${RUNTIME_LABEL}"
echo " 访问地址：${APP_URL}"
echo " 按 Ctrl+C 或关闭本窗口即可停止服务"
echo "=================================================="

if [[ "${NO_OPEN}" != "1" ]]; then
  open "${APP_URL}" >/dev/null 2>&1 || true
fi

wait "${SERVER_PID}"
