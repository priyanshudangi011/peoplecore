FROM python:3.11-slim AS builder
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM python:3.11-slim
RUN useradd -m -u 1001 appuser
WORKDIR /app
COPY --from=builder /install /usr/local
COPY engine.py main.py cli.py ./
COPY sample_data ./sample_data
USER appuser
EXPOSE 8001
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8001/health').read()"
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001"]
