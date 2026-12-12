@echo off
chcp 65001 >nul
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Engage import automatique.bat" 2>nul
echo L'import automatique ne démarrera plus avec Windows.
echo Fermez la fenêtre « Engage import » si elle est ouverte.
pause
