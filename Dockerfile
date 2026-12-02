# BrickPilot (Formstead) Production Container for Render (Docker)
# Node.js 24 + Vite SPA + Express/HTTP API + Headless Blender
FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    blender \
    ca-certificates \
    curl \
    libgl1 \
    libglu1-mesa \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies first for Docker layer caching
COPY package.json package-lock.json ./
RUN npm ci --include=dev

# Copy full application source
COPY . .

# Render passes configured Environment Variables as Docker build-args when declared with ARG
ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
ENV VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY}

# Build the React + Three.js frontend into dist/
RUN npm run build

# Ensure writable output directories for Blender renders and runtime caches
RUN mkdir -p /app/output/villa /app/output/tools

ENV NODE_ENV=production
ENV PORT=10000
ENV BLENDER_BIN=/usr/bin/blender
EXPOSE 10000

CMD ["npm", "start"]
