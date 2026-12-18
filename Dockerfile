# One container = the game (web build) + the match server. Works on Render, Fly.io, Railway, Cloud Run, a VPS...
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 CI=1
RUN npm run build:web && npm run build:server

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787 WEB_DIR=/app/web-dist DATA_FILE=/data/leaderboard.json
COPY --from=build /app/web-dist ./web-dist
COPY --from=build /app/server-dist ./server-dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server-dist/index.mjs"]
