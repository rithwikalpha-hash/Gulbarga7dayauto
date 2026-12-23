@echo off
cd /d "%~dp0"
where py >nul 2>&1
if not errorlevel 1 (
  set "PY=py -3"
) else (
  set "PY=python"
)
%PY% -c "import openpyxl" >nul 2>&1
if errorlevel 1 (
  %PY% -m pip install -r requirements.txt
  if errorlevel 1 (
    echo Install Python 3 and try again.
    pause
    exit /b 1
  )
)
%PY% server.py
pause
