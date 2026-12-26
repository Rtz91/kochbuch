FROM python:3.13-alpine

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 DATA_DIR=/data PORT=8099
COPY app /app
VOLUME /data
EXPOSE 8099

LABEL \
  io.hass.type="app" \
  io.hass.name="Kochbuch" \
  io.hass.arch="aarch64|amd64" \
  io.hass.version="0.25.2"

CMD ["python3", "/app/server.py"]
