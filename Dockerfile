FROM denoland/deno:2.9.2

WORKDIR /app

ENV PORT=10000
ENV HOST=0.0.0.0

COPY deno.json ./
COPY server ./server
COPY public ./public

RUN mkdir -p /app/data && chown -R deno:deno /app

USER deno

RUN deno cache server/main.ts

EXPOSE 10000

CMD ["run", "--allow-net", "--allow-read", "--allow-write", "--allow-env", "server/main.ts"]
