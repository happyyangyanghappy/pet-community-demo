@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo   汪汪小社区本地服务
echo   游戏：http://127.0.0.1:8766/index.html
echo   地图：http://127.0.0.1:8766/walk-map-tianditu.html
echo   关闭本窗口即停止服务
echo.
node "工具\local-map-server.mjs"
pause
