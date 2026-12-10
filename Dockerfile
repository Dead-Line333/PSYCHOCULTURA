# PSYCHOCULTURA — container image for Railway / Render / Fly.io and similar hosts.
FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production \
    PSYCHOCULTURA_HOST=0.0.0.0 \
    PSYCHOCULTURA_DATA_DIR=/data

RUN npm install -g pnpm@10

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

COPY server ./server
COPY public ./public

# The database and uploaded images live in /data. Mount a persistent volume here.
RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 4173
CMD ["node", "server/index.js"]
