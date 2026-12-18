@echo off
REM ============================================================
REM  Synapse AI IDE - Launcher de 1 clique (Windows)
REM  Uso:
REM    Launch-Synapse-IDE.bat           abre o app desktop (Electron)
REM    Launch-Synapse-IDE.bat --dev     modo dev (Vite + Electron, hot reload)
REM    Launch-Synapse-IDE.bat --rebuild forca novo build antes de abrir
REM    Launch-Synapse-IDE.bat --check   verifica ambiente sem abrir a janela
REM ============================================================
setlocal EnableExtensions
set "ELECTRON_RUN_AS_NODE="
title Synapse AI IDE

REM Sempre roda a partir da pasta do projeto (evita ENOENT em C:\Windows\system32)
cd /d "%~dp0"

set "MODE=app"
set "REBUILD=0"
set "CHECK_ONLY=0"
:parse_args
if "%~1"=="" goto args_done
if /i "%~1"=="--dev" set "MODE=dev"
if /i "%~1"=="--rebuild" set "REBUILD=1"
if /i "%~1"=="--check" set "CHECK_ONLY=1"
if /i "%~1"=="--help" goto usage
if /i "%~1"=="-h" goto usage
shift
goto parse_args
:args_done

echo.
echo  ==========================================
echo    Synapse AI IDE - iniciando...
echo    Pasta: %CD%
echo  ==========================================
echo.

REM --- 1. Node.js / npm -------------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
    echo [ERRO] Node.js nao encontrado no PATH.
    echo        Instale em https://nodejs.org ^(versao LTS^) e tente de novo.
    goto fail
)
where npm >nul 2>nul
if errorlevel 1 (
    echo [ERRO] npm nao encontrado no PATH. Reinstale o Node.js.
    goto fail
)
for /f "delims=" %%v in ('node -v') do echo [OK] Node.js %%v

REM --- 2. package.json -------------------------------------------------
if not exist "package.json" (
    echo [ERRO] package.json nao encontrado em "%CD%".
    echo        Este .bat precisa ficar na raiz do projeto synapse-ai-ide.
    goto fail
)

REM --- 3. Dependencias / Electron --------------------------------------
if not exist "node_modules\electron\dist\electron.exe" (
    echo [AVISO] Electron nao encontrado. Instalando dependencias com npm install...
    call npm install
    if errorlevel 1 (
        echo [ERRO] npm install falhou. Verifique sua conexao/proxy e rode "npm install" manualmente.
        goto fail
    )
)
if not exist "node_modules\electron\dist\electron.exe" (
    echo [ERRO] node_modules\electron\dist\electron.exe continua ausente.
    echo        Tente: rmdir /s /q node_modules ^&^& npm install
    goto fail
)
echo [OK] Electron encontrado.

REM --- 4. Modo dev -----------------------------------------------------
if /i "%MODE%"=="dev" (
    echo [INFO] Modo DEV: Vite em http://localhost:5173 + Electron. Ctrl+C para encerrar.
    echo.
    call npm run dev
    if errorlevel 1 (
        echo [ERRO] "npm run dev" terminou com erro. Veja as mensagens acima.
        goto fail
    )
    goto end
)

REM --- 5. Build de producao (dist\index.html) --------------------------
if "%REBUILD%"=="1" goto do_build
if exist "dist\index.html" goto build_ok
echo [AVISO] dist\index.html nao encontrado. Gerando build...
:do_build
echo [INFO] Executando npm run build (typecheck + vite build)...
call npm run build
if errorlevel 1 (
    echo [ERRO] "npm run build" falhou. Corrija os erros acima ou rode com --dev.
    goto fail
)
if not exist "dist\index.html" (
    echo [ERRO] Build terminou, mas dist\index.html nao foi gerado.
    goto fail
)
:build_ok
echo [OK] Build encontrado: dist\index.html

if "%CHECK_ONLY%"=="1" (
    echo [OK] Verificacao concluida com sucesso. Tudo pronto para iniciar!
    goto end
)

REM --- 6. Abre o app desktop -------------------------------------------
echo [INFO] Abrindo Synapse AI IDE (Electron)...
echo.
"node_modules\electron\dist\electron.exe" .
if errorlevel 1 (
    echo.
    echo [ERRO] O Electron encerrou com codigo %ERRORLEVEL%.
    echo        Tente: Launch-Synapse-IDE.bat --rebuild   ou   Launch-Synapse-IDE.bat --dev
    goto fail
)
goto end

:usage
echo Uso: Launch-Synapse-IDE.bat [--dev] [--rebuild] [--check]
echo   (sem argumentos)  abre o app desktop usando dist\ (builda se faltar)
echo   --dev             Vite + Electron com hot reload (npm run dev)
echo   --rebuild         forca npm run build antes de abrir
echo   --check           valida Node, Electron e dist\index.html sem abrir o app
goto end

:fail
echo.
echo  Falha ao iniciar o Synapse AI IDE. Pressione uma tecla para fechar.
pause >nul
endlocal
exit /b 1

:end
endlocal
exit /b 0
