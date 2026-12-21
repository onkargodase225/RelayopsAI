FROM node:22-alpine
WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/frontend/package.json ./apps/frontend/

RUN npm ci --omit=dev --workspace=@relayops/api --workspace=@relayops/worker --workspace=@relayops/shared

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
COPY apps/worker ./apps/worker
COPY scripts/start-render.js ./scripts/start-render.js

USER node
EXPOSE 5000
CMD ["npm", "run", "start:render"]
