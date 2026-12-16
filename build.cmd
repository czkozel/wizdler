@echo off
rem Builds dist\wizdler-<version>.zip, ready to upload to the Chrome Web Store
rem (manifest.json is at the root of the ZIP).
rem
rem For your own use no build is needed: open chrome://extensions, turn on
rem Developer mode, click "Load unpacked" and select the "wizdler" folder.

setlocal
cd /d "%~dp0"

set "SRC=wizdler"
set "TAR=%SystemRoot%\System32\tar.exe"

if not exist "%SRC%\manifest.json" (
	echo ERROR: %SRC%\manifest.json not found.
	exit /b 1
)
if not exist "%TAR%" (
	echo ERROR: %TAR% not found ^(Windows 10 1803 or newer is required^).
	exit /b 1
)

rem read the version from manifest.json (also checks that it is valid JSON)
set "VERSION="
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "(Get-Content -Raw '%SRC%\manifest.json' | ConvertFrom-Json).version"`) do set "VERSION=%%v"
if not defined VERSION (
	echo ERROR: manifest.json is not valid JSON or has no version.
	exit /b 1
)

if not exist dist mkdir dist
set "OUT=dist\wizdler-%VERSION%.zip"
if exist "%OUT%" del "%OUT%"

rem only the files the extension needs
"%TAR%" -a -c -f "%OUT%" -C "%SRC%" manifest.json popup.html editor.html images scripts stylesheets
if errorlevel 1 (
	echo ERROR: packaging failed.
	exit /b 1
)

echo Created %OUT%
endlocal
