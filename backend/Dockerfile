FROM python:3.11-slim

WORKDIR /app

# Instal curl untuk kebutuhan HEALTHCHECK kontainer
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py .

# Direktori mount point Named Volume (sesuai DB_PATH di app.py)
RUN mkdir -p /var/lib/backend_data

ENV DB_PATH=/var/lib/backend_data/canteen.db \
    PORT=5000 \
    PYTHONUNBUFFERED=1

EXPOSE 5000

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
    CMD curl -fsS http://localhost:5000/health || exit 1

CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "2", "--threads", "4", "--timeout", "30", "app:app"]