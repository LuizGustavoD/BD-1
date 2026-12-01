FROM python:3.10-slim

WORKDIR /app

# Instala dependências de compilação mínimas
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY src/ ./src/

EXPOSE 3001

ENV PYTHONUNBUFFERED=1
ENV PORT=3001

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "3001"]
