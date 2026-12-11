# Production image for the OpenChAIn API and web app. Build the two frontends first:
#   npm --prefix web ci && npm --prefix web run build
#   npm --prefix landing ci && npm --prefix landing run build
#   docker build -t openchain .
# Run with secrets from the environment, never baked into the image:
#   docker run -p 8000:8000 --env-file .env.production -v openchain-data:/app/state openchain
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OPENCHAIN_ENV=production
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY config.yaml ./
COPY api ./api
COPY src ./src
COPY web/dist ./web/dist
COPY landing/dist ./landing/dist

# runs/, logs/ and data/ hold run state, the local audit chain and generated data: keep them on a volume
RUN useradd --create-home --uid 10001 openchain \
 && mkdir -p /app/state/runs /app/state/logs /app/state/data \
 && ln -s /app/state/runs /app/runs && ln -s /app/state/logs /app/logs && ln -s /app/state/data /app/data \
 && chown -R openchain:openchain /app/state
USER openchain

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health/ready', timeout=4).status == 200 else 1)"

# One worker: runs are solved one at a time in-process and the run queue lives in memory.
# Put a TLS-terminating proxy (or a platform load balancer) in front; --proxy-headers trusts it.
CMD ["uvicorn", "api.server:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--proxy-headers", "--forwarded-allow-ips", "*"]
