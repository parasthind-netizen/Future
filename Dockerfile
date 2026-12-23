FROM node:24-bookworm-slim
# Fonts for names and titles in non-Latin scripts, and Python for the free picture model.
RUN apt-get update && apt-get install -y --no-install-recommends fontconfig fonts-noto-core fonts-noto-cjk python3 python3-venv \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
# The free model's software (processor build). The model itself downloads into /data/models on first start.
COPY local-ai/requirements.txt local-ai/
RUN python3 -m venv local-ai/venv \
    && local-ai/venv/bin/pip install --no-cache-dir --upgrade pip \
    && local-ai/venv/bin/pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
    && local-ai/venv/bin/pip install --no-cache-dir -r local-ai/requirements.txt
COPY . .
ENV NODE_ENV=production DATA_DIR=/data
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "server/index.js"]
