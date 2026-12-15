// Observe elapsed time on foreground work pages. Never retain text or document bodies.
let uid, kind, started;
const storageKey = (k) => 'priority.trace.' + uid + '.' + k;
function saved(k) {
  return JSON.parse(sessionStorage.getItem(storageKey(k)) || 'null');
}
function store(k, v) {
  sessionStorage.setItem(storageKey(k), JSON.stringify(v));
}
function finish() {
  if (!kind || !started) return;
  const v = saved(kind);
  if (v) {
    v.ms += Math.max(0, Date.now() - started);
    store(kind, v);
  }
  started = null;
}
export function observe(k) {
  finish();
  kind = k;
  if (!kind || !uid || document.hidden) return;
  started = Date.now();
  if (!saved(k)) store(k, { start: started, ms: 0, edits: 0, files: 0, changes: 0, firstEdit: 0, lastEdit: 0 });
}
export function initTrace(id) {
  uid = id;
  if (!uid || uid[1] !== 'W') {
    uid = null;
    return;
  }
  document.addEventListener('visibilitychange', () => observe(kind));
  window.addEventListener('pagehide', finish);
  document.addEventListener(
    'change',
    (ev) => {
      if (!kind || !started || !ev.target.closest('article')) return;
      const v = saved(kind);
      if (!v) return;
      const now = Date.now();
      v.firstEdit ||= now;
      v.lastEdit = now;
      if (ev.target.type === 'file') v.files += ev.target.files.length;
      else if (ev.target.type !== 'password') v.edits++;
      store(kind, v);
    },
    true,
  );
  document.addEventListener(
    'click',
    (ev) => {
      const button = ev.target.closest('[data-fd]');
      if (button) observe(+button.dataset.fd + 3 + '조');
      else if (kind && started && ev.target.closest('#fdCopy,[data-a=fix],[data-a=applyQ],[data-m=repair-save]')) {
        const v = saved(kind);
        if (v) {
          v.changes++;
          store(kind, v);
        }
      }
    },
    true,
  );
}
export function trace(k) {
  if (!uid) return null;
  const v = saved(k);
  if (!v) return null;
  return { ...v, ms: Math.round(v.ms) };
}
export function clearTrace(k) {
  if (uid) sessionStorage.removeItem(storageKey(k));
}
export const traceText = (v) =>
  v
    ? '자동 기록 · 화면 체류 ' +
      (v.ms / 1000).toFixed(1) +
      '초 / 입력 변경 ' +
      v.edits +
      '회 / 파일 선택 ' +
      v.files +
      '건 / 정정 동작 ' +
      v.changes +
      '회'
    : '자동 기록 없음';
