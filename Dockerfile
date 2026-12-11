# Use Node.js version 22 on Alpine Linux as the base image for a lightweight production container.
FROM node:22-alpine

# Set the working directory inside the container to /app.
WORKDIR /app

# Copy package.json and package-lock.json to the working directory to leverage Docker layer caching for dependencies.
COPY package.json package-lock.json ./

# Install only production dependencies cleanly using npm ci without devDependencies.
RUN npm ci --omit=dev

# Copy the rest of the application source code and assets into the container.
COPY . .

# Expose the port the app reads from PORT (defaulting to 3000 if not specified).
EXPOSE 3000

# Start the application using the same command as npm start.
CMD ["node", "--env-file-if-exists=.env", "src/server.js"]
