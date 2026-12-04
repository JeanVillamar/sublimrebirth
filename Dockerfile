FROM node:22-slim

WORKDIR /app

COPY package*.json /app/
RUN npm install

COPY . /app

EXPOSE 4321
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
