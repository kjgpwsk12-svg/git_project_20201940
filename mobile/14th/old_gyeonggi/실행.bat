@echo off
rem 이 폴더를 간단한 웹 서버로 열고 브라우저를 띄운다. 창을 닫으면 서버도 꺼진다.
cd /d "%~dp0"
start "" http://localhost:8000/index.html
python -m http.server 8000
