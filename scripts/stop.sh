#!/bin/bash

# Silmaril Stop Script
# This script stops the backend and frontend development servers.

echo "🛑 Stopping Silmaril services..."

# Cleanup processes
pkill -f "nest start" || true
pkill -f "vite" || true
pkill -f "node --enable-source-maps" || true

echo "✅ Services stopped."
