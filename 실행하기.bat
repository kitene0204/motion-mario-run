@echo off
chcp 65001 > nul
echo 폴짝폴짝 모션 탐험대 웹앱을 시작합니다...
start "" http://127.0.0.1:4173
node server.mjs
pause
