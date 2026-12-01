@echo off
setlocal
for %%C in ("%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe") do (
  if exist "%%~C" (
    start "" "%%~C" "%~dp0index.html"
    exit /b 0
  )
)
start "" "%~dp0index.html"
