FROM python:3.13-alpine

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 DATA_DIR=/data PORT=8099
# openssl erstellt das Zertifikat für HTTPS im Heimnetz. Ohne Internet beim Bauen läuft das Kochbuch ohne HTTPS.
RUN apk add --no-cache openssl || echo "openssl fehlt, HTTPS bleibt aus"
COPY app /app
VOLUME /data
EXPOSE 8099

LABEL \
  io.hass.type="app" \
  io.hass.name="Kochbuch" \
  io.hass.arch="aarch64|amd64" \
  io.hass.version="1.11.2"

CMD ["python3", "/app/server.py"]
