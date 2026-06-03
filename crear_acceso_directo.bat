@echo off
title Crear Acceso Directo - Certificaciones
color 0B
chcp 65001 >nul

echo ==================================================
echo      CREANDO ACCESO DIRECTO EN TU ESCRITORIO
echo ==================================================
echo.

rem Rutas dinámicas basadas en la ubicación del script
set "SCRIPT_PATH=%~dp0iniciar.bat"
set "SHORTCUT_PATH=%USERPROFILE%\Desktop\Iniciar Proyecto.lnk"
set "WORKING_DIR=%~dp0"

rem Ejecutar comando en PowerShell para crear el acceso directo
powershell -Command "$WshShell = New-Object -ComObject WScript.Shell; $Shortcut = $WshShell.CreateShortcut('%SHORTCUT_PATH%'); $Shortcut.TargetPath = '%SCRIPT_PATH%'; $Shortcut.WorkingDirectory = '%WORKING_DIR%'; $Shortcut.IconLocation = 'shell32.dll,138'; $Shortcut.Save()"

if %errorlevel% equ 0 (
    echo [OK] ¡Acceso directo 'Iniciar Proyecto' creado en tu Escritorio con éxito!
) else (
    echo [ERROR] No se pudo crear el acceso directo de forma automática.
)
echo.
pause
