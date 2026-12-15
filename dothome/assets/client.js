// Relative to index.php so the same package runs at / or in a subdirectory.
export function endpoint(action, query = {}) {
  return 'api.php?action=' + action + (Object.keys(query).length ? '&' + new URLSearchParams(query) : '');
}

let csrf;
export async function request(url, body = null, binary = false, columns = null) {
  const options = { cache: 'no-store', credentials: 'same-origin' };
  if (body !== null) {
    options.method = 'POST';
    options.headers = { 'X-Demo': '1', 'X-CSRF-Token': csrf };
    if (columns) options.headers['X-Columns'] = encodeURIComponent(JSON.stringify(columns));
    if (body instanceof Blob || body instanceof FormData) options.body = body;
    else {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }
  const response = await fetch(url, options);
  if (!response.ok || response.redirected) {
    const info = await response.json().catch(() => ({}));
    const expired = response.redirected || [401, 403, 419].includes(response.status);
    throw Object.assign(Error((info.error || '요청을 처리할 수 없습니다.') + (expired ? ' 다시 로그인하거나 새로고침하세요.' : '')), {httpStatus:response.status});
  }
  if (binary) return response.blob();
  return response.json();
}
export async function connect() {
  const health = await request(endpoint('health'));
  if (!health.ok || !health.csrf || !health.storageId) throw Error('세션을 시작할 수 없습니다. 새로고침하세요.');
  csrf = health.csrf;
  return health;
}
