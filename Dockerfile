FROM node:22-alpine

WORKDIR /app

# Copy dependency manifests
COPY package*.json ./

# Install production dependencies
RUN npm ci --omit=dev

# Copy application files
COPY . .

# Ensure directory for persistent SQLite storage exists
RUN mkdir -p /app/data

# Environment configuration
ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/qrattend.db

EXPOSE 3000

# Start server
CMD ["node", "server.js"]
