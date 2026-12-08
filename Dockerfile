# Runs the stdio server, for directories that start servers in a container to list their tools.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json tsconfig.json tsup.config.ts ./
COPY src ./src
RUN npm ci && npm run build
ENTRYPOINT ["node", "dist/cli.js"]
