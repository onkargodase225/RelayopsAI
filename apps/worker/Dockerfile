FROM node:22-alpine
WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/frontend/package.json ./apps/frontend/

RUN npm ci --omit=dev --workspace=@relayops/worker --workspace=@relayops/shared || npm install --omit=dev

COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker

USER node
CMD ["npm", "run", "start", "--workspace", "@relayops/worker"]

