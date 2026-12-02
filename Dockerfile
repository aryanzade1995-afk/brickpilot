# BrickPilot (Formstead) Production Container for Render (Docker)
# Node.js 24 + Vite SPA + Express/HTTP API + Headless Blender 4.3.2 (EEVEE Next + AgX)
FROM node:24-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    xz-utils \
    libgl1 \
    libgl1-mesa-dri \
    libglu1-mesa \
    libx11-6 \
    libxext6 \
    libxfixes3 \
    libxi6 \
    libxrender1 \
    libxxf86vm1 \
    libxkbcommon0 \
    libsm6 \
    libice6 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Install Blender 4.3.2 (Debian Bookworm apt only ships Blender 3.4, which lacks BLENDER_EEVEE_NEXT and AgX)
RUN curl -fsSL https://download.blender.org/release/Blender4.3/blender-4.3.2-linux-x64.tar.xz \
    | tar -xJ -C /opt \
    && mv /opt/blender-4.3.2-linux-x64 /opt/blender \
    && ln -sf /opt/blender/blender /usr/bin/blender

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
ENV LIBGL_ALWAYS_SOFTWARE=1
ENV VILLA_RENDER_CONCURRENCY=1
ENV VILLA_BLENDER_THREADS=1
ENV VILLA_CYCLES_DEVICE=CPU
ENV VILLA_HEADLESS_ENGINE=CYCLES
ENV VILLA_PREVIEW_RESOLUTION=640x480
ENV VILLA_PREVIEW_SAMPLES=12
ENV VILLA_DISABLE_EEVEE_RAYTRACING=1
EXPOSE 10000

CMD ["npm", "start"]
