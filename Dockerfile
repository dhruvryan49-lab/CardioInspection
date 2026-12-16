FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app

WORKDIR /app

# OpenMP runtime required by XGBoost on Debian slim images
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend ./backend
COPY ml ./ml
COPY scripts ./scripts
COPY models ./models
COPY data ./data

EXPOSE 8000

CMD ["sh", "-c", "if [ ! -f models/metadata.json ]; then python scripts/setup_data.py && python -m ml.train; fi && exec uvicorn backend.main:app --host 0.0.0.0 --port 8000"]
