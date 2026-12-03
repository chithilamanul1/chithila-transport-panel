FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY index.js ./
RUN mkdir -p /app/wa-auth
EXPOSE 3001
CMD ["node", "index.js"]
