# Web app (Next.js). Build:  docker build -t postpilot-web .
FROM node:22-bookworm-slim
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
# Prisma only needs a syntactically valid URL while building; the real one is injected at runtime.
ARG DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN DATABASE_URL=$DATABASE_URL npm run build
ENV NODE_ENV=production
EXPOSE 3000
# Applies pending migrations, then starts the server.
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
