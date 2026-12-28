@echo off
echo Starting Smart Healthcare Appointment System Servers...
echo.

echo Starting Backend Server...
if exist ".venv\Scripts\activate.bat" (
    start "Backend FastApi Server" cmd /k "cd backend && call ..\.venv\Scripts\activate.bat && python -m uvicorn main:app --reload --host 0.0.0.0"
) else (
    start "Backend FastApi Server" cmd /k "cd backend && call ..\venv\Scripts\activate.bat && python -m uvicorn main:app --reload --host 0.0.0.0"
)

echo Starting Frontend Vite Server...
start "Frontend React Server" cmd /k "cd frontend && npm run dev"

echo Both servers are starting up in separate windows!
echo DO NOT CLOSE those new command prompt windows if you want the servers to keep running.
echo.
pause
