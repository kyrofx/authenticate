# Node.js 24 is required: oidc-provider 9 dropped Node 20, ML-DSA (post-quantum
# signatures) needs 24.7+, and its OpenSSL 3.5 negotiates the hybrid
# X25519MLKEM768 key exchange on outbound TLS (Turnstile, email, JWKS fetches).

# Build stage for dashboard
FROM node:24-alpine AS dashboard-builder

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/dashboard/package.json ./packages/dashboard/

RUN npm ci --workspace=packages/dashboard

COPY packages/dashboard ./packages/dashboard

RUN npm run build --workspace=packages/dashboard


# Build stage for server
FROM node:24-alpine AS server-builder

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/server/package.json ./packages/server/

# better-sqlite3 ships prebuilt binaries and needs no compile step, but npm
# sees its binding.gyp and runs `node-gyp rebuild`, which fails without
# Python and a compiler. Skip install scripts, then run only argon2's, which
# picks its bundled prebuilt binary.
RUN npm ci --workspace=packages/server --ignore-scripts && \
    npm rebuild argon2

COPY packages/server ./packages/server

RUN npm run build --workspace=packages/server


# Production stage
FROM node:24-alpine AS production

WORKDIR /app

RUN apk add --no-cache dumb-init su-exec openssl

RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

COPY package.json package-lock.json* ./
COPY packages/server/package.json ./packages/server/

ENV NODE_ENV=production

# See the server build stage: no install scripts except argon2's.
RUN npm ci --workspace=packages/server --omit=dev --ignore-scripts && \
    npm rebuild argon2

COPY --from=server-builder /app/packages/server/dist ./packages/server/dist
COPY --from=server-builder /app/packages/server/views ./packages/server/views
COPY --from=server-builder /app/packages/server/public ./packages/server/public
COPY --from=dashboard-builder /app/packages/dashboard/dist ./packages/dashboard/dist

RUN mkdir -p /app/data/keys && \
    chown -R nodejs:nodejs /app/data

COPY docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000

ENV PORT=3000
ENV HOST=0.0.0.0

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/health || exit 1

ENTRYPOINT ["dumb-init", "--", "docker-entrypoint.sh"]
CMD ["su-exec", "nodejs", "sh", "-c", "node packages/server/dist/db/seed.js; node packages/server/dist/index.js"]
