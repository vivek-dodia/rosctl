FROM node:20-alpine AS base

WORKDIR /app

# Copy package files first: corepack reads the pinned pnpm version from "packageManager".
# (pnpm@latest moved to a major that rejects this lockfile and blocks dependency build scripts.)
COPY package.json pnpm-lock.yaml ./

# Install the pinned pnpm
RUN corepack enable && corepack prepare --activate

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy application code
COPY . .

# Build arguments for version info
ARG GIT_COMMIT=unknown
ARG BUILD_VERSION=dev

ENV NEXT_PUBLIC_GIT_COMMIT=${GIT_COMMIT}
ENV NEXT_PUBLIC_BUILD_VERSION=${BUILD_VERSION}

# Build the application
RUN pnpm build

# Production stage
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Copy standalone server and static assets
COPY --from=base /app/.next/standalone ./
COPY --from=base /app/.next/static ./.next/static
COPY --from=base /app/public ./public

# Expose port
EXPOSE 3000

CMD ["node", "server.js"]
