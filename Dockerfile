# build stage: compile with dev dependencies
FROM node:22-alpine AS builder
ENV CI=true
WORKDIR /app
COPY package*.json prepare.js ./
RUN npm ci
COPY . .
RUN npm run build

# hosting stage: only dist/ and production dependencies
FROM node:22-alpine AS hosting
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json prepare.js ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
USER node
CMD ["node", "dist/index.js"]
