@echo off
title Servidor - Certificaciones
color 0B
chcp 65001 >nul

echo ==================================================
echo      INICIANDO PROYECTO: CERTIFICACIONES
echo ==================================================
echo.

rem Verificar si Node.js esta instalado
where node >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Node.js no esta instalado en este sistema.
    echo Por favor, instala Node.js desde https://nodejs.org/ antes de continuar.
    echo.
    pause
    exit /b
)

rem Ir al directorio del Dashboard
cd /d "%~dp0Dashboard"

rem Verificar si existe node_modules, si no, instalar dependencias
if not exist "node_modules\" (
    echo [INFO] No se encontro la carpeta 'node_modules'. Instalando dependencias...
    call npm install
    if %errorlevel% neq 0 (
        color 0C
        echo [ERROR] Hubo un problema al instalar las dependencias con 'npm install'.
        pause
        exit /b
    )
)

rem Programar la apertura del navegador en 2 segundos
start "" /MIN cmd /c "timeout /t 2 >nul && start http://localhost:3000"

rem Iniciar el servidor en primer plano
echo [INFO] Iniciando el servidor en http://localhost:3000...
echo.
echo ==================================================
echo  ¡SERVIDOR ACTIVO! NO CIERRES ESTA VENTANA.
echo  Presiona CTRL+C para detener el servidor.
echo ==================================================
echo.

node server.js
