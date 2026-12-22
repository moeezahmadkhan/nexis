FROM node:22

# Set working directory
WORKDIR /app

RUN apt-get update && apt-get install -y netcat-openbsd

# Install NestJS CLI globally
RUN npm install -g @nestjs/cli

# Copy package files and install dependencies
COPY package*.json ./
RUN npm ci

# Copy the rest of the project files
COPY . .

# Build the app and inspect the dist directory
RUN npm run build && echo "✅ Build successful" 

# Remove dev dependencies to reduce image size
RUN npm prune --production

# Start the application
CMD ["npm", "run", "start:prod"]