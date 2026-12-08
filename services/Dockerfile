FROM node:22-slim AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build

FROM node:22-slim
ARG SERVICE
ENV SERVICE=${SERVICE} NODE_ENV=production
RUN corepack enable
WORKDIR /repo
COPY --from=build /repo /repo
USER node
CMD ["sh", "-c", "node services/${SERVICE}/dist/main.js"]
