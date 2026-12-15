FROM python:3.11-slim-trixie
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_THREAD_LIMIT=1
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr-eng tesseract-ocr poppler-utils && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir openpyxl==3.1.5 reportlab==4.4.4 defusedxml==0.7.1
WORKDIR /srv
RUN pip install --no-cache-dir jsonschema==4.26.0
RUN mkdir /state && chown 10001:10001 /state
COPY pilot/ pilot/
COPY fuel-demo/hwpx_template/ hwpx_template/
COPY fuel-demo/web/ web/
COPY fuel-demo/market_report/ market_report/
COPY fuel-demo/hwpx.py fuel-demo/server.py docker/web/site_server.py docker/web/web_provider.py docker/web/excerpts.json ./
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=4s --start-period=5s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/ready',timeout=3)"
CMD ["python", "site_server.py"]
