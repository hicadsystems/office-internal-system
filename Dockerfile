# Local development only: the app runs on the host as a cPanel Node.js app (docs/runbooks/deployment.md).
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tailwind.config.js ./
COPY public ./public
# public/css/input.css imports the design's tokens, so the build needs them
COPY docs/design/tokens.css ./docs/design/tokens.css
RUN npm run css:build && npm prune --omit=dev

FROM node:20-alpine
WORKDIR /app
ENV HOST=0.0.0.0
ENV PORT=3000
# printouts and the host check's PDF are made by Chromium
RUN apk add --no-cache chromium ttf-liberation
ENV PDF_CHROMIUM_PATH=/usr/bin/chromium

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY package.json migrate.js ./
COPY src ./src
COPY scripts ./scripts
# the User Guide's chapters and pictures, read by src/modules/guide
COPY docs/manual ./docs/manual
RUN mkdir -p storage/keys storage/mail && chown -R node:node /app

USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
