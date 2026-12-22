"""Build a PHP-only upload bundle. Never copy runtime credentials or dev tests."""

from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import sys

base = Path(__file__).resolve().parents[1] / 'dothome'


def package(output):
    files = {'INSTALL.txt': base / 'install/INSTALL.txt', 'settings.html': base / 'install/settings.html'}
    for name in [
        '.htaccess',
        'index.php',
        'api.php','lib/docflow.php','lib/cycle.php','lib/relay.php', 'uxsample.php', 'lib/uxplus.php','lib/ux-quarter.hwpx','lib/ux-quarter.xlsx','lib/ux-team3.pptx','lib/ux-team3.hwpx',
        'config.sample.php',
        'check.php',
        'lib/.htaccess',
        'lib/bootstrap.php',
        'lib/analysis.php',
        'lib/model.php',
        'lib/cost.php',
        'lib/routing.php',
        'lib/cost-access.php',
        'lib/connect.sql',
        'lib/connect.json',
        'lib/connect.php',
        'lib/research.sql',
        'lib/research.php',
        'lib/forecast.php',
        'lib/flow.php',
        'lib/team1.php',
        'lib/t1_evidence.php',
        'lib/practice.php',
        'lib/work.php',
        'lib/work.php',
        'lib/recomputed.json.gz',
        'lib/px_ai.php',
        'lib/team1.json.gz',
        'lib/flow_files.php',
        'lib/forecast_engine.php',
        'lib/forecast_export.php',
        'lib/research_engine.php',
        'lib/research_news.php',
        'lib/research_sources.php',
        'lib/briefing_export.php',
        'lib/quality.php',
        'lib/review.php',
        'lib/review_case.php',
        'lib/workflow.php',
        'lib/bulletins.php',
        'lib/office.php',
        'lib/actual.php',
        'lib/quarterdesk.php',
        'lib/t3pilot.php','lib/t3export.php','lib/t3replies.gz','lib/t3edu.detail','lib/t3edu.changes',
        'lib/t3next.php','lib/t3history.php','lib/t3paper.php','lib/t3work.php','lib/t3quality.php','t3media.php','lib/t3edu.mp4','lib/t3edu.pptx','lib/t3edu.txt',
        'lib/team3.gz', 'lib/team3samples.gz', 'team3.php',
        'reader-local.php',
        'lib/field.php',
        'lib/field_ids.php',
        'lib/schema.sql',
        'lib/excerpts.json',
    ]:
        files['html/ai4pm/' + name] = base / name
    for src in (base / 'assets').rglob('*'):
        if not src.is_file() or src.name.startswith('.'):
            continue
        if src.is_symlink() or src.suffix.lower() not in {
            '.css',
            '.js',
            '.zip',
            '.txt',
            '.json',
            '.pdf',
            '.png',
            '.hwpx',
            '.xlsx',
            '.gz',
            '.ttf',
            '.pfb',
            '',
        }:
            raise ValueError(src)
        files['html/ai4pm/' + src.relative_to(base).as_posix()] = src
    if (base / 'lib/team5demo.gz').is_file():
        for name in ('cycle140.php','lib/cycleReader.js','lib/team5demo.gz'):
            files['html/ai4pm/' + name] = base / name
    else:
        files['html/ai4pm/cycle140.php'] = base / 'cycle140.php'
    manifest = []
    with ZipFile(output, 'x', ZIP_DEFLATED, compresslevel=9) as z:
        for name, src in sorted(files.items()):
            raw = src.read_bytes()
            manifest.append(sha256(raw).hexdigest() + '  ' + name)
            entry = ZipInfo.from_file(src, name)
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, raw, compress_type=ZIP_DEFLATED, compresslevel=9)
        z.writestr('SHA256SUMS.txt', '\n'.join(manifest) + '\n')
    print(len(files), 'verified sources', output.stat().st_size, 'bytes')


if __name__ == '__main__':
    package(Path(sys.argv[1]))
