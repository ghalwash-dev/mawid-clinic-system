FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY server.js ./
COPY public ./public
RUN addgroup -S app && adduser -S app -G app \
  && mkdir -p /data && chown -R app:app /data /app
USER app
ENV PORT=3000 DB_PATH=/data/data.db TZ=Asia/Riyadh
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" || exit 1
CMD ["node", "server.js"]
