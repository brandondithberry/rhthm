FROM node:22-alpine
WORKDIR /app
COPY package.json server.mjs ics.mjs weather.mjs google.mjs recipes.mjs ./
COPY public ./public
ENV PORT=3847
ENV DATA_DIR=/data
EXPOSE 3847
CMD ["node", "server.mjs"]
