
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir,[string]$StatusPath,[string]$Version,[string]$Notes,[string]$ReadyPath,[string]$LogPath)
$ErrorActionPreference = 'Stop'
function Write-Log([string]$Message) { try { [System.IO.File]::AppendAllText($LogPath, ('[' + (Get-Date -Format o) + '] ' + $Message + [Environment]::NewLine), (New-Object System.Text.UTF8Encoding($false))) } catch {} }
function Write-Status([hashtable]$Data) {
  $parent = Split-Path -Parent $StatusPath
  New-Item -ItemType Directory -Force -Path $parent | Out-Null
  $tmp = $StatusPath + '.tmp'
  $json = $Data | ConvertTo-Json -Depth 5
  [System.IO.File]::WriteAllText($tmp, $json, (New-Object System.Text.UTF8Encoding($false)))
  Move-Item -LiteralPath $tmp -Destination $StatusPath -Force
}
try {
  Write-Log 'Installer process started; validating package before app shutdown.'
  if (-not (Test-Path -LiteralPath $Archive -PathType Leaf)) { throw 'PACKAGE_MISSING: ملف التحديث غير موجود.' }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Write-Log ('Expanding archive before shutdown: ' + $Archive)
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::OpenRead($Archive)
  try {
    $rootFull = [System.IO.Path]::GetFullPath($extract).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    foreach ($entry in $zip.Entries) {
      $relative = $entry.FullName.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
      $destination = [System.IO.Path]::GetFullPath((Join-Path $extract $relative))
      if (-not $destination.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw 'PACKAGE_PATH_INVALID: ملف التحديث يحتوي على مسار خارج مجلد التثبيت المؤقت.'
      }
      if ($entry.FullName.EndsWith('/')) {
        New-Item -ItemType Directory -Force -Path $destination | Out-Null
        continue
      }
      $parent = Split-Path -Parent $destination
      New-Item -ItemType Directory -Force -Path $parent | Out-Null
      $inputStream = $entry.Open()
      try {
        $outputStream = [System.IO.File]::Open($destination, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
        try { $inputStream.CopyTo($outputStream) } finally { $outputStream.Dispose() }
      } finally { $inputStream.Dispose() }
    }
  } finally { $zip.Dispose() }
  $sourceExe = Join-Path $extract $ExeName
  if (-not (Test-Path -LiteralPath $sourceExe -PathType Leaf)) {
    $found = Get-ChildItem -LiteralPath $extract -Filter $ExeName -File -Recurse | Select-Object -First 1
    if ($found) { throw 'PACKAGE_LAYOUT_INVALID: ملف التشغيل موجود داخل مجلد فرعي غير متوقع.' }
    throw "PACKAGE_INVALID: ملف التحديث لا يحتوي على $ExeName."
  }
  if (-not (Test-Path -LiteralPath $InstallDir -PathType Container)) { throw 'INSTALL_DIR_MISSING: مجلد التطبيق غير موجود.' }
  $probe = Join-Path $InstallDir ('.khofash-write-test-' + [guid]::NewGuid().ToString('N'))
  try { [System.IO.File]::WriteAllText($probe, 'test') }
  catch { throw 'PERMISSION_DENIED: Windows لا يسمح بالكتابة داخل مجلد التطبيق.' }
  finally { Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue }
  Write-Log 'Package extraction, executable check, and destination write test succeeded.'
  [System.IO.File]::WriteAllText($ReadyPath, 'ready', (New-Object System.Text.UTF8Encoding($false)))
  Write-Log 'Ready handshake written after preflight; waiting for the app to exit.'
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  Write-Log 'Main app process exited; copying the prevalidated package.'
  Write-Log ('Copying update files into: ' + $InstallDir)
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS /NP /COPY:DAT /DCOPY:DAT
  $copyCode = $LASTEXITCODE
  if ($copyCode -gt 7) { throw "FILE_COPY_FAILED: فشل نسخ ملفات التحديث (Robocopy $copyCode)." }
  $installedExe = Join-Path $InstallDir $ExeName
  if (-not (Test-Path -LiteralPath $installedExe -PathType Leaf)) { throw 'VERIFY_FAILED: ملف التشغيل غير موجود بعد النسخ.' }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $sourceHash = [System.BitConverter]::ToString($sha.ComputeHash([System.IO.File]::ReadAllBytes($sourceExe))).Replace('-', '')
    $installedHash = [System.BitConverter]::ToString($sha.ComputeHash([System.IO.File]::ReadAllBytes($installedExe))).Replace('-', '')
  } finally { $sha.Dispose() }
  if ($sourceHash -ne $installedHash) { throw 'VERIFY_FAILED: النسخة المثبتة لا تطابق ملف التحديث.' }
  Write-Log 'File copy and SHA256 verification succeeded.'
  Write-Status @{status='success';version=$Version;notes=$Notes;error_code='';error_message=''}
  $newProcess = Start-Process -FilePath $installedExe -WorkingDirectory $InstallDir -PassThru
  if (-not $newProcess -or $newProcess.Id -le 0) { throw 'RESTART_FAILED: Windows could not start the updated application.' }
  Write-Log ('Updated app launched with PID ' + $newProcess.Id)
  Start-Sleep -Milliseconds 1500
  $newProcess.Refresh()
  if ($newProcess.HasExited) { throw 'RESTART_FAILED: The updated application did not stay open.' }
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $message = $_.Exception.Message
  Write-Log ('INSTALLATION ERROR: ' + $message)
  $code = 'UPDATE_INSTALL_FAILED'
  if ($message -match '^([A-Z_]+):') { $code = $Matches[1]; $message = $message -replace '^[A-Z_]+:\s*','' }
  try { Write-Status @{status='failed';version=$Version;notes='';error_code=$code;error_message=$message} } catch {}
  $oldExe = Join-Path $InstallDir $ExeName
  $restarted = $false
  if (Test-Path -LiteralPath $oldExe -PathType Leaf) {
    try {
      $oldProcess = Start-Process -FilePath $oldExe -WorkingDirectory $InstallDir -PassThru
      Start-Sleep -Milliseconds 1200
      $oldProcess.Refresh()
      $restarted = -not $oldProcess.HasExited
    } catch { $restarted = $false }
  }
  if (-not $restarted) {
    try {
      Add-Type -AssemblyName System.Windows.Forms
      [System.Windows.Forms.MessageBox]::Show(($code + ': ' + $message + [Environment]::NewLine + [Environment]::NewLine + 'KHOFASH ADMIN could not restart automatically.'),'KHOFASH ADMIN - Update failed') | Out-Null
    } catch {}
  }
}
