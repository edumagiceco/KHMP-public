"""Launch the single-user ChatGPT subscription edition on the signed-in PC."""

import os
import shutil
import subprocess
import sys
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def main():
    os.chdir(ROOT)
    if sys.version_info < (3, 11):
        raise SystemExit("Python 3.11 이상이 필요합니다.")
    missing = [x for x in ('pdftotext', 'pdftoppm') if not shutil.which(x)]
    if missing:
        raise SystemExit("Poppler 설치와 PATH를 확인하세요. " + ', '.join(missing))
    if not shutil.which('tesseract'):
        print('이미지 실습에는 영어 Tesseract가 필요합니다. PDF 분석은 계속할 수 있습니다.')
    if '--serve' not in sys.argv:
        env = ROOT / '.report-env'
        py = env / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
        if not py.exists():
            subprocess.run([sys.executable, '-m', 'venv', str(env)], check=True)
        req = ROOT / 'requirements-live.txt'
        stamp = env / 'installed.txt'
        if not stamp.exists() or req.read_bytes() != stamp.read_bytes():
            subprocess.run([str(py), '-m', 'pip', 'install', '-r', str(req)], check=True)
            stamp.write_bytes(req.read_bytes())
        os.execv(str(py), [str(py), '-B', str(ROOT / 'launch_live.py'), '--serve', *sys.argv[1:]])
    if not (ROOT / 'pilot').exists():
        sys.path.insert(1, str(ROOT.parent))
    # This dedicated process never reads the project's .env or uses API credentials.
    os.environ.update(REPORT_ENABLED='1', KHMP_EXECUTION_MODE='research', KHMP_MVP_ALLOW_CLOUD='1')
    from pilot import terra
    from server import App, ThreadingHTTPServer

    status = terra.status()
    if status != 'ChatGPT 인증됨':
        raise SystemExit(status + ' · Codex CLI에서 ChatGPT 구독으로 로그인한 뒤 다시 시작하세요.')
    port = int(os.getenv('DEMO_PORT', '18812'))
    url = f'http://127.0.0.1:{port}/#report'
    with ThreadingHTTPServer(('127.0.0.1', port), App) as http:
        print(status, '·', terra.MODEL, url, flush=True)
        if '--no-browser' not in sys.argv:
            webbrowser.open(url)
        try:
            http.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
