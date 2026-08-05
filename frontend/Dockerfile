# ---- Build stage -----------------------------------------------------------
FROM node:18 AS build
WORKDIR /app

# Vite inlines VITE_-prefixed variables at build time, so these arrive as
# build args rather than runtime env. Compose supplies them from the shared
# .env at the repo root; that file is outside this build context, which is
# why the values are passed in explicitly.
ARG VITE_API_URL
ARG VITE_GOOGLE_CLIENT_ID
ARG VITE_SUPPORT_EMAIL
ARG VITE_WEBSITE_URL
ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_GOOGLE_CLIENT_ID=${VITE_GOOGLE_CLIENT_ID}
ENV VITE_SUPPORT_EMAIL=${VITE_SUPPORT_EMAIL}
ENV VITE_WEBSITE_URL=${VITE_WEBSITE_URL}
ENV VITE_ENVIRONMENT=production

COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build  # Vite outputs to /app/dist by default

# ---- Runtime stage ---------------------------------------------------------
FROM node:18-slim
WORKDIR /app
ENV NODE_ENV=production

# Lightweight static server
RUN npm install -g serve

# Copy the Vite output
COPY --from=build /app/dist ./dist

# Cloud Run provides $PORT; make sure we listen on 0.0.0.0
CMD ["sh", "-c", "serve -s dist -n -l tcp://0.0.0.0:${PORT}"]