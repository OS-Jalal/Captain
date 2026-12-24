FROM node:24-slim AS frontend
WORKDIR /app
COPY package*.json ./
COPY server/package.json server/
COPY shared/package.json shared/
COPY web/package.json web/
RUN npm ci --workspace web --workspace shared
COPY shared shared
COPY server/scripts/curriculum.json server/scripts/
COPY web web
RUN npm run build

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
COPY server/package.json server/
COPY shared/package.json shared/
COPY web/package.json web/
RUN npm ci --omit=dev --ignore-scripts --workspace server --workspace shared
COPY server server
COPY shared shared
COPY --from=frontend /app/web/dist web/dist
USER node
EXPOSE 3000
CMD ["node", "server/src/index.ts"]
