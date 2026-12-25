@echo off
cd /d "%~dp0"
echo Installing dependencies in %CD% ...
call npm install
if not exist .git (
  git init
  git add -A
  git -c user.name="Daniel Yang" -c user.email="danielenglish19960118@gmail.com" commit -m "Creator Template Packs Raycast extension"
)
echo.
echo Publishing to Raycast Store (browser will open for login)...
call npm run publish
pause
