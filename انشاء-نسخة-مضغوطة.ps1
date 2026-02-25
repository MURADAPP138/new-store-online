# سكربت لإنشاء نسخة مضغوطة من المشروع (بدون node_modules لتقليل الحجم)
# شغّله: كليك يمين على الملف → Run with PowerShell
# أو من PowerShell: .\انشاء-نسخة-مضغوطة.ps1

$projectRoot = $PSScriptRoot
$parentDir = Split-Path $projectRoot -Parent
$zipName = "store-backend-" + (Get-Date -Format "yyyy-MM-dd-HHmm") + ".zip"
$zipPath = Join-Path $parentDir $zipName

# مجلد مؤقت ننسخ فيه المشروع بدون node_modules
$tempDir = Join-Path $env:TEMP "store-backend-zip"
if (Test-Path $tempDir) { Remove-Item $tempDir -Recurse -Force }
New-Item -ItemType Directory -Path $tempDir | Out-Null

Write-Host "جاري نسخ الملفات (بدون node_modules)..."
Get-ChildItem -Path $projectRoot -Force | Where-Object { $_.Name -ne 'node_modules' -and $_.Name -ne '.git' -and $_.Name -notlike '*.zip' } | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $tempDir $_.Name) -Recurse -Force
}

Write-Host "جاري ضغط الملفات..."
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path "$tempDir\*" -DestinationPath $zipPath -Force

Remove-Item $tempDir -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "تم. الملف المضغوط: $zipPath"
Write-Host "بعد فك الضغط شغّل: npm install ثم npm start"
