FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_IOS_APP_URL
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY api ./api
COPY server ./server
COPY src ./src
COPY scripts/serve.mjs ./scripts/serve.mjs
COPY public/data/forecasts.json ./public/data/forecasts.json
USER node
EXPOSE 8080
CMD ["node", "--experimental-strip-types", "scripts/serve.mjs"]
