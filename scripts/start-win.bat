@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

set "SCRIPT_DIR=%~dp0"
set "START_PORT=4173"
if not "%PORT%"=="" set "START_PORT=%PORT%"

set "DIST_DIR="
if exist "%SCRIPT_DIR%dist\index.html" (
  for %%I in ("%SCRIPT_DIR%dist") do set "DIST_DIR=%%~fI"
) else if exist "%SCRIPT_DIR%..\dist\index.html" (
  for %%I in ("%SCRIPT_DIR%..\dist") do set "DIST_DIR=%%~fI"
) else if exist "%SCRIPT_DIR%index.html" (
  for %%I in ("%SCRIPT_DIR%") do set "DIST_DIR=%%~fI"
)

if "%DIST_DIR%"=="" (
  echo.
  echo [错误] 未找到静态构建产物 dist\index.html。
  echo 请先在项目根目录执行：npm run build
  echo 或确保本脚本与 dist 文件夹位于同一目录下。
  echo.
  pause
  exit /b 1
)

echo ==================================================
echo  “好房子”三维可视化系统 · Windows 本地独立启动
echo  静态目录：%DIST_DIR%
echo ==================================================

where python >nul 2>&1
if !errorlevel! equ 0 (
  python -c "import http.server" >nul 2>&1
  if !errorlevel! equ 0 (
    echo 正在使用 Python 启动本地静态服务...
    call :run_python python
    exit /b !errorlevel!
  )
)

where py >nul 2>&1
if !errorlevel! equ 0 (
  py -3 -c "import http.server" >nul 2>&1
  if !errorlevel! equ 0 (
    echo 正在使用 Python ^(py -3^) 启动本地静态服务...
    call :run_python "py -3"
    exit /b !errorlevel!
  )
)

echo 正在使用 Windows 内置 PowerShell 启动零依赖静态服务...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$root = [System.IO.Path]::GetFullPath('%DIST_DIR%');" ^
  "$startPort = [int]'%START_PORT%';" ^
  "$noOpen = '%NO_OPEN%' -eq '1';" ^
  "$mime = @{" ^
  "  '.html'='text/html; charset=utf-8';" ^
  "  '.js'='application/javascript; charset=utf-8';" ^
  "  '.mjs'='application/javascript; charset=utf-8';" ^
  "  '.css'='text/css; charset=utf-8';" ^
  "  '.json'='application/json; charset=utf-8';" ^
  "  '.wasm'='application/wasm';" ^
  "  '.glb'='model/gltf-binary';" ^
  "  '.gltf'='model/gltf+json';" ^
  "  '.obj'='text/plain; charset=utf-8';" ^
  "  '.mtl'='text/plain; charset=utf-8';" ^
  "  '.fbx'='application/octet-stream';" ^
  "  '.bin'='application/octet-stream';" ^
  "  '.png'='image/png';" ^
  "  '.jpg'='image/jpeg';" ^
  "  '.jpeg'='image/jpeg';" ^
  "  '.webp'='image/webp';" ^
  "  '.svg'='image/svg+xml';" ^
  "  '.hdr'='application/octet-stream';" ^
  "  '.woff2'='font/woff2'" ^
  "};" ^
  "$listener = $null; $port = $startPort;" ^
  "for ($p = $startPort; $p -lt 4200; $p++) {" ^
  "  $l = New-Object System.Net.HttpListener;" ^
  "  $l.Prefixes.Add('http://127.0.0.1:' + $p + '/');" ^
  "  try { $l.Start(); $listener = $l; $port = $p; break } catch { $l.Close() }" ^
  "}" ^
  "if (-not $listener) { Write-Host '[错误] 端口 4173-4199 均被占用。'; exit 2 }" ^
  "$url = 'http://127.0.0.1:' + $port + '/';" ^
  "Write-Host ('访问地址：' + $url);" ^
  "Write-Host '关闭本窗口或按 Ctrl+C 即可停止服务。';" ^
  "if (-not $noOpen) { Start-Process $url }" ^
  "try {" ^
  "  while ($listener.IsListening) {" ^
  "    $ctx = $listener.GetContext();" ^
  "    $reqPath = [System.Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/');" ^
  "    if ([string]::IsNullOrEmpty($reqPath)) { $reqPath = 'index.html' }" ^
  "    $candidate = [System.IO.Path]::GetFullPath((Join-Path $root ($reqPath -replace '/', '\')));" ^
  "    if (-not $candidate.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {" ^
  "      $ctx.Response.StatusCode = 403; $ctx.Response.Close(); continue" ^
  "    }" ^
  "    if (Test-Path $candidate -PathType Container) { $candidate = Join-Path $candidate 'index.html' }" ^
  "    if (-not (Test-Path $candidate -PathType Leaf)) {" ^
  "      $ctx.Response.StatusCode = 404; $ctx.Response.Close(); continue" ^
  "    }" ^
  "    $ext = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant();" ^
  "    $ct = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' };" ^
  "    $bytes = [System.IO.File]::ReadAllBytes($candidate);" ^
  "    $ctx.Response.StatusCode = 200;" ^
  "    $ctx.Response.ContentType = $ct;" ^
  "    $ctx.Response.ContentLength64 = $bytes.Length;" ^
  "    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length);" ^
  "    $ctx.Response.Close();" ^
  "  }" ^
  "} finally { $listener.Stop(); $listener.Close() }"

if !errorlevel! neq 0 (
  echo [错误] 启动本地服务失败，请检查端口占用或系统权限。
  pause
  exit /b 1
)
exit /b 0

:run_python
setlocal DisableDelayedExpansion
set "PY_CMD=%~1"
%PY_CMD% -c "import functools,http.server,mimetypes,os,sys,threading,webbrowser; root=os.path.abspath(os.environ['DIST_DIR']); sp=int(os.environ['START_PORT']); m={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.mjs':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.wasm':'application/wasm','.glb':'model/gltf-binary','.gltf':'model/gltf+json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml'}; [mimetypes.add_type(v,k) for k,v in m.items()]; cls=type('H',(http.server.SimpleHTTPRequestHandler,),{'extensions_map':{**http.server.SimpleHTTPRequestHandler.extensions_map,**m},'log_message':lambda *a:None}); srv=type('S',(http.server.ThreadingHTTPServer,),{'allow_reuse_address':True}); h=None; pt=sp; exec('''\nfor p in range(sp, 4200):\n try:\n  h=srv(('127.0.0.1', p), functools.partial(cls, directory=root)); pt=p; break\n except OSError: pass\n'''); assert h is not None; url=f'http://127.0.0.1:{pt}/'; print('访问地址：'+url+'\n按 Ctrl+C 或关闭本窗口即可停止服务。'); (threading.Timer(0.3, lambda: webbrowser.open(url)).start() if os.environ.get('NO_OPEN')!='1' else None); h.serve_forever()"
exit /b %errorlevel%
