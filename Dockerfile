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
USER node
EXPOSE 3000
CMD ["node", "server/src/index.ts"]
