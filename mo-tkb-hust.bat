@echo off
title TKB HUST - Local Server
set "TKB_BAT_PATH=%~f0"
echo Dang khoi dong server TKB HUST...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Invoke-Expression ((Get-Content -LiteralPath $env:TKB_BAT_PATH -Raw) -split ('###PS_' + 'START###'),2)[1]"
if errorlevel 1 pause
exit /b

###PS_START###
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $env:TKB_BAT_PATH
$listener = $null
$port = 8765

for ($p = 8765; $p -le 8775; $p++) {
  $l = $null
  try {
    $l = New-Object System.Net.HttpListener
    $l.Prefixes.Add(('http://127.0.0.1:{0}/' -f $p))
    $l.Start()
    $listener = $l
    $port = $p
    break
  } catch {
    if ($l) { $l.Close() }
  }
}

if (-not $listener) {
  Write-Host 'Khong tim thay cong trong (8765-8775).'
  exit 1
}

$url = ('http://127.0.0.1:{0}/' -f $port)
Write-Host ('Server dang chay tai: ' + $url)
Write-Host 'Giu cua so nay mo khi su dung. Dong cua so nay de tat server.'
Start-Process $url

$mime = @{
  '.html'  = 'text/html; charset=utf-8'
  '.js'    = 'application/javascript; charset=utf-8'
  '.css'   = 'text/css; charset=utf-8'
  '.xlsx'  = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  '.png'   = 'image/png'
  '.ico'   = 'image/x-icon'
  '.svg'   = 'image/svg+xml'
  '.woff'  = 'font/woff'
  '.woff2' = 'font/woff2'
  '.ttf'   = 'font/ttf'
  '.eot'   = 'application/vnd.ms-fontobject'
  '.json'  = 'application/json; charset=utf-8'
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
      if ([string]::IsNullOrEmpty($rel)) { $rel = 'index.html' }
      $full = [System.IO.Path]::GetFullPath((Join-Path $root ($rel -replace '/', '\')))
      if (-not $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
        $res.StatusCode = 403
        continue
      }
      if (Test-Path $full -PathType Container) {
        $full = Join-Path $full 'index.html'
      }
      if (Test-Path $full -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
        $res.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
        $bytes = [System.IO.File]::ReadAllBytes($full)
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else {
        $res.StatusCode = 404
      }
    } finally {
      $res.OutputStream.Close()
    }
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
