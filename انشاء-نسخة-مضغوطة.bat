@echo off
chcp 65001 >nul
echo إنشاء نسخة مضغوطة من المشروع...
powershell -ExecutionPolicy Bypass -File "%~dp0انشاء-نسخة-مضغوطة.ps1"
pause
