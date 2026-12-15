FROM python:3.11-slim-trixie

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1
RUN apt-get update \
    && apt-get install -y --no-install-recommends poppler-utils fonts-noto-cjk ca-certificates \
    && rm -rf /var/lib/apt/lists/*
# HWP 5.0 내보내기용 rhwp CLI(MIT, github.com/edwardkim/rhwp). 릴리스 체크섬으로 확인한 뒤에만 설치한다.
ARG RHWP_VERSION=0.9.0
RUN set -e; \
    case "$(uname -m)" in \
      aarch64) arch=aarch64; sum=11b19a5e060621e517525b7818dc44d69dbf1cc16355fdf85f7e5a57f2e2c3ee ;; \
      x86_64) arch=x86_64; sum=837910d858162537f3f04b35ae8f5ad65fb42cc8e3582b1e174ce605b6ac7952 ;; \
      *) echo "rhwp: 지원하지 않는 CPU $(uname -m)"; exit 1 ;; \
    esac; \
    python -c "import sys, urllib.request; urllib.request.urlretrieve(sys.argv[1], '/tmp/rhwp.tgz')" \
      "https://github.com/edwardkim/rhwp/releases/download/v${RHWP_VERSION}/rhwp-v${RHWP_VERSION}-linux-${arch}.tar.gz"; \
    echo "${sum}  /tmp/rhwp.tgz" | sha256sum -c -; \
    tar xzf /tmp/rhwp.tgz -C /opt; rm /tmp/rhwp.tgz; \
    ln -s /opt/rhwp/rhwp /usr/local/bin/rhwp
WORKDIR /app
COPY pyproject.toml ./
COPY pilot ./pilot
RUN pip install --no-cache-dir '.[docker]'
COPY docker ./docker
COPY tests ./tests
RUN useradd --uid 10001 --create-home pilot \
    && mkdir /state \
    && chown pilot:pilot /state
USER 10001:10001
EXPOSE 8765
ENTRYPOINT ["python", "-m", "docker.entrypoint"]
CMD ["serve", "--host", "0.0.0.0", "--port", "8765"]
