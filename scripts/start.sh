#!/bin/bash

# Silmaril Startup Script
# This script starts the backend and frontend development servers.

set -e

# Cleanup existing processes
echo "🧹 Cleaning up existing processes..."
pkill -f "nest start" || true
pkill -f "vite" || true
pkill -f "node --enable-source-maps" || true
pkill -f "uvicorn" || true
pkill -f "api:app" || true
sleep 1

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# Start Backend
echo "🚀 Starting Backend (port 8000)..."
cd "$ROOT/backend"
npm run start:dev > backend.log 2>&1 &

# Start ML Service (MLend)
echo "🧠 Starting ML Service (port 5000)..."
cd "$ROOT/mlend"
# Use local venv if exists, otherwise fallback to system python
if [ -d ".venv" ]; then
    echo "Using local virtual environment..."
    ./.venv/bin/python3 -m uvicorn api:app --host 127.0.0.1 --port 5000 > mlend.log 2>&1 &
else
    python3 -m uvicorn api:app --host 127.0.0.1 --port 5000 > mlend.log 2>&1 &
fi

# Start Frontend
echo "🌐 Starting Frontend (port 8080)..."
cd "$ROOT/frontend"
npm run dev -- --port 8080 --host > frontend.log 2>&1 &

# Keep script running to see logs
echo "✨ All services starting."
echo "Check logs:"
echo "  - backend/backend.log"
echo "  - frontend/frontend.log"
echo "  - mlend/mlend.log"

echo "Frontend URL: http://localhost:8080"
echo "Backend URL: http://localhost:8000"
echo "ML Service URL: http://localhost:5000/health"
wait
