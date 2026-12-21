FROM node:22-alpine
WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/frontend/package.json ./apps/frontend/

RUN npm ci --omit=dev --workspace=@relayops/api --workspace=@relayops/shared || npm install --omit=dev

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

USER node
EXPOSE 5000
CMD ["npm", "run", "start", "--workspace", "@relayops/api"]
