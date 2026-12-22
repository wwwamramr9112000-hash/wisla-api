FROM node:22-slim
WORKDIR /app
COPY package.json ./
COPY src ./src
ENV PORT=10000
EXPOSE 10000
CMD ["node", "--experimental-sqlite", "src/server.js"]
