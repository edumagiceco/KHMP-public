"""Produce a reproducible file list, excluding user data and private CLI integrations."""

import argparse
import hashlib
from pathlib import Path
from zipfile import ZipFile, ZIP_STORED

root = Path(__file__).resolve().parents[1]
source = root / 'fuel-demo'
web = root / 'docker/web'


def build(images, destination):
    files = {
        f.name: f
        for f in [
            root / 'compose.web.yaml',
            root / 'compose.web.api.yaml',
            root / 'compose.web.https.yaml',
            web / 'start-web.cmd',
            web / 'start-web.command',
            web / 'WEB.md',
            images / 'web-arm64.tar.gz',
            images / 'web-amd64.tar.gz',
        ]
    }
    for folder, names in [
        (root / 'pilot', ['__init__.py', 'store.py', 'ingest.py', 'tables.py']),
        (
            web,
            [
                'site_server.py',
                'web_provider.py',
                'excerpts.json',
                'Dockerfile',
                'Dockerfile.dockerignore',
                '.env.sample',
            ],
        ),
        (source, ['hwpx.py', 'server.py']),
        (source / 'market_report', ['__init__.py', 'analysis.py', 'documents.py', 'exporter.py', 'service.py']),
        (source / 'web', ['index.html', 'app.js', 'app.css', 'report.js', 'report.css', 'earth.json', 'demo.json']),
        (
            source / 'hwpx_template',
            [
                'mimetype',
                'settings.xml',
                'version.xml',
                'Contents/sec-open.xml',
                'Contents/content.hpf',
                'Contents/header.xml',
                'Contents/secpr.xml',
                'META-INF/container.xml',
                'META-INF/container.rdf',
                'META-INF/manifest.xml',
            ],
        ),
    ]:
        for name in names:
            f = folder / name
            files[f.relative_to(root).as_posix()] = f
    lines = []
    with ZipFile(destination, 'x', ZIP_STORED) as z:
        for name, f in sorted(files.items()):
            with f.open('rb') as stream:
                lines.append(hashlib.file_digest(stream, 'sha256').hexdigest() + '  ' + name)
            z.write(f, 'AI4PM-Web/' + name)
        z.writestr('AI4PM-Web/SHA256SUMS.txt', '\n'.join(lines) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('images', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    build(args.images, args.destination)
