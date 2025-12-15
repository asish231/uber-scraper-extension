@echo off
echo ================================================
echo     UBER RIDE SCRAPER - Python Bridge Server
echo ================================================
echo.
echo Installing Python dependencies...
pip install -r requirements.txt -q
echo.
echo Starting bridge server on http://localhost:8765
echo.
echo To use:
echo   1. Load "uber-scraper-extension" folder in Chrome
echo      (chrome://extensions -^> Developer mode -^> Load unpacked)
echo   2. Navigate to m.uber.com
echo   3. Enter locations and view ride options
echo   4. Use API or extension popup to scrape!
echo.
echo Press Ctrl+C to stop the server
echo ================================================
echo.
python bridge_server.py
pause
