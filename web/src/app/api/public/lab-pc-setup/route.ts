/**
 * The lab PC tool's installer (PowerShell). Run on each lab PC in PowerShell as Administrator — Settings → TeamViewer
 * shows the exact line with the key. It saves a small script in C:\ProgramData\MasterVLSI (readable by admins only)
 * and a scheduled task that sends the PC's TeamViewer connection log to the ERP every 10 minutes.
 */
export async function GET(req: Request) {
  const erp = new URL(req.url).origin.replace("http://", "https://").replace("https://localhost", "http://localhost");
  const sender = String.raw`# MasterVLSI lab attendance: sends this PC's TeamViewer connection log to the ERP.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ERP = '__ERP__'; $KEY = '__KEY__'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$tvid = ''
foreach ($p in 'HKLM:\SOFTWARE\TeamViewer', 'HKLM:\SOFTWARE\WOW6432Node\TeamViewer') {
  try { $v = (Get-ItemProperty -Path $p -ErrorAction Stop).ClientID; if ($v) { $tvid = "$v"; break } } catch {}
}
$x86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
$files = @("$env:ProgramFiles\TeamViewer\Connections_incoming.txt", "$x86\TeamViewer\Connections_incoming.txt") | Where-Object { $_ -and (Test-Path $_) }
$sessions = New-Object System.Collections.ArrayList
foreach ($f in $files) {
  foreach ($line in (Get-Content -Path $f -Tail 3000)) {
    $c = $line -split "\t"
    if ($c.Count -lt 3) { continue }
    if ($sessions.Count -ge 5000) { break }
    [void]$sessions.Add(@{ remote_id = $c[0].Trim(); remote_name = $c[1].Trim(); start = $c[2].Trim(); end = $(if ($c.Count -gt 3) { $c[3].Trim() } else { '' }) })
  }
}
$offset = [int][TimeZoneInfo]::Local.GetUtcOffset((Get-Date)).TotalMinutes
$body = @{ pc = $env:COMPUTERNAME; log_found = (@($files).Count -gt 0); teamviewer_id = $tvid; utc_offset_minutes = $offset; local_time = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); sessions = @($sessions) } | ConvertTo-Json -Depth 4 -Compress
try {
  $r = Invoke-RestMethod -Uri "$ERP/api/webhooks/lab-pc" -Method Post -Headers @{ 'x-api-key' = $KEY } -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 60
  "$(Get-Date -Format s)  OK  lab system: $($r.system)  sessions: $($r.sessions)  saved: $($r.saved)  not linked: $($r.not_linked)" | Set-Content -Path "$dir\last-run.txt"
} catch {
  "$(Get-Date -Format s)  FAILED  $($_.Exception.Message)  $($_.ErrorDetails.Message)" | Set-Content -Path "$dir\last-run.txt"
}
`;
  const setup = String.raw`# MasterVLSI lab PC tool: setup. Run in PowerShell as Administrator.
$ErrorActionPreference = 'Stop'
$id = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host 'Please open PowerShell with "Run as administrator" and run the line again.' -ForegroundColor Red; return }
if (-not $k) { $k = Read-Host 'Lab PC key (ERP > Settings > TeamViewer)' }
$k = "$k".Trim()
if ($k -notmatch '^lab_[0-9a-f]{20,}$') { Write-Host 'That does not look like the lab PC key. Copy the whole line from ERP > Settings > TeamViewer.' -ForegroundColor Red; return }
$dir = "$env:ProgramData\MasterVLSI"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
& icacls $dir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
$sender = @'
__SENDER__
'@
$sender.Replace('__KEY__', $k) | Set-Content -Path "$dir\lab-pc.ps1" -Encoding UTF8
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $dir + '\lab-pc.ps1"')
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
Register-ScheduledTask -TaskName 'MasterVLSI lab attendance' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$dir\lab-pc.ps1"
Write-Host ''
Write-Host (Get-Content "$dir\last-run.txt") -ForegroundColor Cyan
Write-Host "Done. This PC ($env:COMPUTERNAME) now sends its TeamViewer connections to the ERP every 10 minutes." -ForegroundColor Green
`;
  const body = setup.replace("__SENDER__", sender.replace("__ERP__", erp));
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
