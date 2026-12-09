FROM node:22-bookworm-slim AS frontend-build
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    FRONTEND_DIST=/app/frontend/dist UPLOAD_DIR=/var/lib/siprd/uploads
WORKDIR /app
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt \
    && groupadd --system siprd \
    && useradd --system --gid siprd siprd \
    && install -d -o siprd -g siprd /var/lib/siprd/uploads
COPY backend/app ./backend/app
COPY backend/migrations ./backend/migrations
COPY motor ./motor
COPY --from=frontend-build /build/dist ./frontend/dist
USER siprd
EXPOSE 8000
HEALTHCHECK --interval=60s --timeout=10s --start-period=30s \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/listo', timeout=8).close()"]
CMD ["python", "-m", "uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
