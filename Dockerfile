# Imagem única do app e do container de gates (ADR 0001): Node 24 executa TypeScript direto,
# sem etapa de build. Tag e digest fixos; dependências por npm ci com lockfile.
FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530

# git: o gate de módulos em branches paralelas (F00-A10) cria repositórios temporários.
RUN apt-get update  && apt-get install -y --no-install-recommends git ca-certificates  && rm -rf /var/lib/apt/lists/*

ENV TZ=UTC
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN chmod +x scripts/*.sh

EXPOSE 8080
CMD ["node", "src/main.ts"]
