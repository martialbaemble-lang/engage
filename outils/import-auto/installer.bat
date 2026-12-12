@echo off
chcp 65001 >nul
title Engagé - installation de l'import automatique
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installé sur ce PC.
  echo Installez la version LTS depuis https://nodejs.org puis relancez ce fichier.
  pause
  exit /b 1
)
echo === Réglages (dossier de l'export, agence, PIN administrateur) ===
node engage-import.js --config
if errorlevel 1 ( pause & exit /b 1 )
set "DEMARRAGE=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
> "%DEMARRAGE%\Engage import automatique.bat" (
  echo @echo off
  echo start "Engage import" /min node "%~dp0engage-import.js" --surveiller
)
echo.
echo C'est installé : l'import démarrera tout seul à chaque ouverture de session Windows.
echo Il démarre aussi maintenant, dans une fenêtre réduite.
start "Engage import" /min node "%~dp0engage-import.js" --surveiller
pause
