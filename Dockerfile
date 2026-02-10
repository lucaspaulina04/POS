FROM node:20-bookworm-slim

WORKDIR /app

# Instala openssl/certs (Prisma lo agradece)
RUN apt-get update && apt-get install -y openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
COPY src ./src

RUN npx prisma generate

EXPOSE 3000

CMD ["npm", "run", "start:docker"]
