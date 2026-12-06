
FROM node:20

WORKDIR /app

RUN apt-get update && apt-get install -y g++ && rm -rf /var/lib/apt/lists/*

COPY package*.json ./

RUN npm install

COPY . .

RUN g++ -std=c++17 route_optimizer.cpp -o route_optimizer

EXPOSE 5000

CMD ["npm", "start"]
