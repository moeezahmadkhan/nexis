#!/bin/bash

# Nexis Stop Script
# This script stops the backend and frontend development servers.

echo "🛑 Stopping Nexis services..."

# Cleanup processes
pkill -f "nest start" || true
pkill -f "vite" || true
pkill -f "node --enable-source-maps" || true

echo "✅ Services stopped."
