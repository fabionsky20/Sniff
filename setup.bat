@echo off
setlocal
set "ROOT=%~dp0"
set "LOG=%ROOT%setup-log.txt"

echo ===== Scout setup avviato %DATE% %TIME% ===== > "%LOG%"
echo Avvio setup... NON chiudere questa finestra finche' non vedi "Fatto!" in fondo.
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js non trovato sul PC.
  echo Scarica e installa la versione LTS da https://nodejs.org, poi rilancia questo file.
  echo Node.js non trovato. >> "%LOG%"
  start https://nodejs.org
  pause
  exit /b 1
)

echo Node trovato, verifico versioni...
node -v >> "%LOG%" 2>&1
npm -v >> "%LOG%" 2>&1

echo Installo dipendenze backend (puo' richiedere un minuto, aspetta)...
echo ----- Installo dipendenze backend ----- >> "%LOG%"
cd /d "%ROOT%backend"
call npm install >> "%LOG%" 2>&1
echo Backend: fatto.

echo Installo dipendenze frontend (puo' richiedere un minuto, aspetta)...
echo ----- Installo dipendenze frontend ----- >> "%LOG%"
cd /d "%ROOT%frontend"
call npm install >> "%LOG%" 2>&1
echo Frontend: fatto.

echo ===== Setup completato %DATE% %TIME% ===== >> "%LOG%"
echo.
echo Fatto! Tutto installato correttamente. Puoi chiudere questa finestra.
pause
