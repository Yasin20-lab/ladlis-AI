@echo off
setlocal
cd /d "%~dp0"
if exist .venv\Scripts\python.exe goto deps
py -3 -m venv .venv || python -m venv .venv || goto fail
:deps
set "PY=.venv\Scripts\python.exe"
"%PY%" -c "import flask,google.genai,dotenv,waitress" 2>nul && goto ready
"%PY%" -m ensurepip || goto fail
"%PY%" -m pip install -r requirements.txt || goto fail
:ready
if "%~1"=="--check" (
  "%PY%" app.py --check || goto fail
  exit /b 0
)
"%PY%" setup_local.py || goto fail
"%PY%" app.py --open || goto fail
exit /b
:fail
echo Little Teddy could not start. Check Python 3.12 and the error above.
pause
exit /b 1
