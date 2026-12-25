# syntax=docker/dockerfile:1
FROM node:20-alpine AS deps
WORKDIR /app/backend
COPY backend/package.json ./
RUN npm install --omit=dev --no-audit --no-fund && mkdir -p node_modules

FROM node:20-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --from=deps /app/backend/node_modules ./backend/node_modules
COPY backend/package.json backend/server.js ./backend/
COPY frontend ./frontend
USER appuser
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "backend/server.js"]
