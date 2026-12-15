"""Docker entrance for the visitor edition. No desktop identity is mounted."""

import base64
import hmac
import os
import secrets
import threading
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import urlsplit

os.environ.update(AI4PM_DOCKER_WEB='1', REPORT_ENABLED='1')
import web_provider as provider
from server import App, ThreadingHTTPServer

ORIGIN = os.environ['SITE_ORIGIN'].rstrip('/')
URL = urlsplit(ORIGIN)
SECURE = URL.scheme == 'https'
if (
    not URL.hostname
    or URL.path
    or URL.query
    or URL.fragment
    or URL.username
    or (not SECURE and (URL.scheme != 'http' or URL.hostname not in ('127.0.0.1', 'localhost')))
):
    raise RuntimeError('Use a single HTTPS origin or HTTP loopback.')
PASSWORD = Path('/run/secrets/visitor_password')
SECRET = secrets.token_bytes(32)
COOKIE = 'ai4pm_web_' + str(URL.port or 443)
AUTH = None
if provider.MODE == 'api' or SECURE:
    if not PASSWORD.is_file() or len(PASSWORD.read_bytes().strip()) < 16:
        raise RuntimeError('A visitor password file (16+ characters) is required for API or hosted access.')
    AUTH = b'Basic ' + base64.b64encode(b'demo:' + PASSWORD.read_bytes().strip())
provider.validate()


class WebHandler(App):
    timeout = 18

    def web_session(self):
        cookies = SimpleCookie(self.headers.get('Cookie', ''))
        item = cookies.get(COOKIE)
        if item:
            uid, _, sig = item.value.partition('.')
            if len(uid) == 48 and hmac.compare_digest(
                sig.encode(), hmac.digest(SECRET, uid.encode(), 'sha256').hex().encode()
            ):
                return uid
        uid = secrets.token_hex(24)
        sig = hmac.digest(SECRET, uid.encode(), 'sha256').hex()
        self.market_cookie = f'{COOKIE}={uid}.{sig}; Path=/; HttpOnly; SameSite=Strict' + ('; Secure' if SECURE else '')
        return uid

    def authorize(self):
        if (
            self.headers.get('Host') != URL.netloc
            or self.headers.get('Origin', ORIGIN) != ORIGIN
            or self.headers.get('Sec-Fetch-Site', 'none') not in ('none', 'same-origin')
            and self.command == 'POST'
        ):
            self.obj({'error': '설정된 웹 주소에서 열어 주세요.'}, 403)
            return False
        if AUTH and not hmac.compare_digest(self.headers.get('Authorization', '').encode(), AUTH):
            self.send_response(401)
            self.send_header('WWW-Authenticate', 'Basic realm="AI4PM"')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return False
        self.web_authorized = True
        return True

    def log_message(self, fmt, *args):
        # Don't log RIDs, titles, query strings or browser-supplied fields.
        pass

    def do_GET(self):
        if self.path == '/ready':
            return self.obj({'ok': True})
        if not self.authorize():
            return
        name = urlsplit(self.path).path
        if name == '/health':
            self.web_session()
            return self.obj(
                dict(
                    ok=True,
                    model='',
                    reportEnabled=True,
                    reportModel=provider.MODEL,
                    reportMode=provider.MODE,
                    sessionLimit=provider.SESSION_LIMIT,
                )
            )
        return super().do_GET()

    def do_POST(self):
        if not self.authorize():
            return
        if len(self.headers.get_all('Content-Length', [])) != 1 or 'Transfer-Encoding' in self.headers:
            return self.obj({'error': '요청 길이를 확인하세요.'}, 400)
        if self.path == '/assist':
            return self.obj({'error': '웹판에서는 면담 예시만 제공합니다.'}, 403)
        return super().do_POST()


class Server(ThreadingHTTPServer):
    slots = threading.BoundedSemaphore(16)

    def process_request(self, request, client_address):
        if not self.slots.acquire(False):
            self.shutdown_request(request)
            return
        super().process_request(request, client_address)

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()


if __name__ == '__main__':
    print('AI4PM web ·', provider.MODE, ORIGIN, flush=True)
    Server(('0.0.0.0', 8080), WebHandler).serve_forever()
