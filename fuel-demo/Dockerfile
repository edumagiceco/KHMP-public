FROM python:3.11-slim-trixie
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_THREAD_LIMIT=1
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr-eng tesseract-ocr poppler-utils && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir openpyxl==3.1.5 reportlab==4.4.4 defusedxml==0.7.1
WORKDIR /srv
COPY hwpx_template hwpx_template/
COPY web web/
COPY hwpx.py server.py ./
USER 10001
EXPOSE 8080
HEALTHCHECK --interval=12s --timeout=5s --start-period=3s CMD python -c "import urllib.request;urllib.request.urlopen('http://localhost:8080/health')"
CMD ["python", "server.py"]
