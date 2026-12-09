FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY server.js ./
COPY public ./public
COPY litestream.yml entrypoint.sh ./
ADD https://github.com/benbjohnson/litestream/releases/download/v0.5.20/litestream-0.5.20-linux-x86_64.tar.gz /tmp/ls.tar.gz
RUN tar -xzf /tmp/ls.tar.gz -C /usr/local/bin && rm /tmp/ls.tar.gz && chmod +x /app/entrypoint.sh \
  && addgroup -S app && adduser -S app -G app \
  && mkdir -p /data && chown -R app:app /data /app
USER app
ENV PORT=3000 DB_PATH=/data/data.db TZ=Asia/Riyadh
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" || exit 1
CMD ["sh", "entrypoint.sh"]
