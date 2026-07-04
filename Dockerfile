# Backend-only image for Fly.io.
# Builds and serves the Express + Socket.IO server (server.ts).
# The React frontend is deployed separately to Netlify.

FROM node:20-slim AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build:server

# ---- Runtime image ----
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=build /app/dist ./dist

EXPOSE 3000
CMD ["node", "dist/server.cjs"]
