"""Stage a clean subscription build from an explicit file list. No source data or model credentials."""

import argparse
from hashlib import sha256
from pathlib import Path
import shutil
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'fuel-demo'


def stage(path):
    path.mkdir(parents=True, exist_ok=True)
    if any(path.iterdir()):
        raise SystemExit('Use an empty stage directory.')
    files = ['server.py', 'hwpx.py', 'launch_live.py', 'requirements-live.txt']
    files += [
        f'web/{f}' for f in ['app.css', 'index.html', 'app.js', 'report.js', 'report.css', 'demo.json', 'earth.json']
    ]
    files += [f'market_report/{f}.py' for f in ['__init__', 'analysis', 'service', 'documents', 'exporter']]
    files += [
        str(p.relative_to(SRC))
        for p in (SRC / 'hwpx_template').rglob('*')
        if p.is_file() and (p.suffix in ('.hpf', '.xml', '.rdf') or p.name == 'mimetype')
    ]
    for name in files:
        (path / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(SRC / name, path / name)
    (path / 'pilot').mkdir()
    for part in ['__init__', 'store', 'ingest', 'tables', 'terra']:
        src = ROOT / 'pilot' / f'{part}.py'
        shutil.copy2(src, path / 'pilot' / src.name)
    for name in ['LIVE.md', 'start-live.cmd', 'start-live.command']:
        if (SRC / name).exists():
            shutil.copy2(SRC / name, path / name)


def package(path, output):
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        stage(Path(tmp))
        files = sorted(path / f.relative_to(tmp) for f in Path(tmp).rglob('*') if f.is_file())
        if any(f.read_bytes() != (Path(tmp) / f.relative_to(path)).read_bytes() for f in files):
            raise ValueError('Staged source changed. Create a fresh stage.')
    files += sorted((path / 'samples').glob('*.pdf'))
    for name in ['LIVE.md', 'start-live.cmd', 'start-live.command', 'pilot/terra.py']:
        assert path / name in files, name
    manifest = path / 'SHA256SUMS.txt'
    manifest.write_text(''.join(f'{sha256(f.read_bytes()).hexdigest()}  {f.relative_to(path)}\n' for f in files))
    with ZipFile(output, 'x', ZIP_DEFLATED) as z:
        for f in files + [manifest]:
            z.write(f, 'AI4PM-Live/' + str(f.relative_to(path)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('directory', type=Path)
    parser.add_argument('--zip', type=Path)
    args = parser.parse_args()
    if args.zip:
        package(args.directory, args.zip)
    else:
        stage(args.directory)
