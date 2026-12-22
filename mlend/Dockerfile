# ---- Base ----
FROM python:3.11-slim

# System deps (build + runtime)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
  && rm -rf /var/lib/apt/lists/*

# Workdir
WORKDIR /app

# Leverage layer caching for deps
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# App code
COPY . .

# Cloud Run will pass $PORT; fall back to 5000 locally
# IMPORTANT: bind to 0.0.0.0 so Cloud Run can reach it
CMD ["sh", "-c", "uvicorn api:app --host 0.0.0.0 --port ${PORT}"]