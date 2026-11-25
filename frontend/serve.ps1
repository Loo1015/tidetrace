# Lifeline local static server: localhost only, serves files from this folder, writes nothing to archive.
# Port is per-version on purpose: several Lifeline versions may live side by side, and a
# shared default made a newer version silently open an older one. Keep this number unique to this folder.
param([int]$Port = 47331, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$pidFile = Join-Path $env:TEMP 'lifeline-v020-server.pid'
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.md' = 'text/markdown; charset=utf-8'; '.txt' = 'text/plain; charset=utf-8'
  '.png' = 'image/png'; '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'; '.webp' = 'image/webp'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'
  '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'; '.mp4' = 'video/mp4'; '.webm' = 'video/webm'; '.mov' = 'video/quicktime'
}

function Test-SameLifeline([string]$baseUrl, [string]$expectedRoot) {
  try {
    $req = [System.Net.HttpWebRequest]::Create($baseUrl + '__lifeline_ping')
    $req.Proxy = $null
    $req.Timeout = 400
    $req.ReadWriteTimeout = 400
    $resp = $req.GetResponse()
    try {
      $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
      $body = $sr.ReadToEnd().Trim()
      $sr.Close()
      return [string]::Equals($body, $expectedRoot, [System.StringComparison]::OrdinalIgnoreCase)
    } finally { $resp.Close() }
  } catch { return $false }
}

$defaultPort = $Port
$listener = [System.Net.HttpListener]::new()
$probe = $Port
for ($i = 0; $i -lt 40 -and -not $listener.IsListening; $i++) {
  $prefix = "http://localhost:$probe/"
  if (Test-SameLifeline $prefix $root) {
    $listener.Close()
    if (-not $NoBrowser) { Start-Process $prefix }
    exit 0
  }
  $listener.Prefixes.Clear()
  $listener.Prefixes.Add($prefix)
  try { $listener.Start() } catch {
    $listener.Close()
    $listener = [System.Net.HttpListener]::new()
    $probe++
  }
}
if (-not $listener.IsListening) {
  Write-Host "47331-$($defaultPort+39) 端口均被占用，请先关闭旧的汐迹服务后重试。" -ForegroundColor Red
  exit 1
}
$Port = $probe
$prefix = "http://localhost:$Port/"
try { [System.IO.File]::WriteAllText($pidFile, "$PID`n$Port`n$root", [System.Text.Encoding]::UTF8) } catch {}
Write-Host "汐迹 · Tidetrace 已启动：$prefix" -ForegroundColor Green
if ($Port -ne $defaultPort) {
  Write-Host "提示：默认端口 $defaultPort 已被占用，本次改用 $Port。" -ForegroundColor Yellow
}
Write-Host '所有档案与照片仅保存在你的本机电脑中，运行「关闭 汐迹.bat」可停止后台服务。'
if (-not $NoBrowser) { Start-Process $prefix }
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
      if ($path -eq '/__lifeline_ping') {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($root)
        $res.ContentType = 'text/plain; charset=utf-8'
        $res.Headers['Cache-Control'] = 'no-store'
        $res.ContentLength64 = $bytes.Length
        if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
        continue
      }
      if ($path -eq '/') { $path = '/index.html' }
      $full = [System.IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/')))
      $name = [System.IO.Path]::GetFileName($full)
      $inside = $full.StartsWith($root + [System.IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
      if (-not $inside -or $full -match '[\\/]\.git([\\/]|$)' -or $name.StartsWith('.') -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
        $res.StatusCode = 404
      } else {
        $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
        $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
        $res.Headers['Cache-Control'] = 'no-cache'
        $res.Headers['X-Content-Type-Options'] = 'nosniff'
        $bytes = [System.IO.File]::ReadAllBytes($full)
        $res.ContentLength64 = $bytes.Length
        if ($ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
      }
    } catch { $res.StatusCode = 500 }
    finally { $res.Close() }
  }
} finally {
  $listener.Stop()
  if (Test-Path -LiteralPath $pidFile) {
    try {
      $saved = (Get-Content -LiteralPath $pidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
      if ($saved -eq "$PID") { Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue }
    } catch {}
  }
}
