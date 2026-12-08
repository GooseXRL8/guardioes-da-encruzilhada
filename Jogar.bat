@echo off
title Guardioes da Encruzilhada
cd /d "%~dp0"
if not exist dist\index.html call npm run build
echo Abrindo o jogo no navegador... Feche esta janela para encerrar.
call npx vite preview --host 127.0.0.1 --port 4173 --open
