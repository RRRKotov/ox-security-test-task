FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
USER node
# A small semi-space halves peak memory while streaming, at no measurable cost in speed.
CMD ["node", "--max-old-space-size=100", "--max-semi-space-size=2", "dist/index.js"]

FROM api AS worker
USER root
RUN apk add --no-cache git && mkdir /work && chown node:node /work
COPY --from=aquasec/trivy:0.77.0 /usr/local/bin/trivy /usr/local/bin/trivy
USER node
CMD ["node", "--max-old-space-size=100", "--max-semi-space-size=2", "dist/worker/main.js"]
