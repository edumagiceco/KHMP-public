// Keep one backwards-compatible snapshot but merge only changed work domains.
// Hold the browser's named lock around the entire read/compare/write operation.
const groups = [
  ['passage','passageKey','receipt','p', 'buy', 'reason', 'changes', 'purchaseFile', 'sections', 'replay', 'replayWhy'],
  ['market', 'outlook', 'why', 'table', 'prices', 'marketInfo', 'priceFile', 'bulletin'],
  [
    'quarter',
    'period',
    'units',
    'previous',
    'qQueue',
    'qFailures',
    'q',
    'pending',
    'source',
    'evidence',
    'change',
    'rules',
  ],
  ['desks'], ['ledger4','passBuy','carry3'], ['scan5'], ['measures'], ['matches'], ['meetLinks','shareNote'],
  ['notes'],
];
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const changed = (a, b, group) => group.some((k) => !same(a[k], b[k]));
export function protectWorkspace(key, readState, defaults) {
  let baseline = structuredClone(readState()),
    issued = 0,
    finished = 0,
    blocked = false,
    closed = false;
  let chain = Promise.resolve();
  const fresh = () => JSON.parse(localStorage.getItem(key) || 'null') || defaults();
  function lock(fn) {
    if (navigator.locks) return navigator.locks.request(key, { mode: 'exclusive' }, fn);
    return Promise.resolve(fn());
  }
  function freeze(text) {
    if (blocked || closed) return;
    blocked = true;
    const box = document.createElement('div');
    box.id = 'deskConflict';
    box.setAttribute('role', 'alert');
    const msg = document.createElement('span');
    msg.textContent = text;
    const button = document.createElement('button');
    button.textContent = '최신 기록 불러오기';
    button.onclick = () => location.reload();
    box.append(msg, button);
    document.body.prepend(box);
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    document
      .querySelectorAll('article button,article input,article textarea,article select')
      .forEach((n) => (n.disabled = true));
  }
  function stop() {
    freeze('이 업무가 다른 탭에서 바뀌었습니다. 덮어쓰기를 막았습니다. 필요한 문구를 복사한 후 최신 기록을 여세요.');
  }
  function save(reset = false) {
    if (blocked || closed) return chain;
    const snapshot = structuredClone(readState()),
      before = baseline;
    if (same(snapshot, before) && !reset) return chain;
    const dirty = groups.filter((g) => changed(before, snapshot, g));
    const ticket = ++issued;
    baseline = snapshot;
    chain = chain
      .then(() =>
        lock(() => {
          if (blocked || closed) return;
          const disk = fresh();
          if (reset) {
            snapshot.generation = crypto.randomUUID();
            readState().generation = snapshot.generation;
            localStorage.setItem(key, JSON.stringify(snapshot));
            return;
          }
          if (disk.generation !== before.generation) return stop();
          if (dirty.some((g) => changed(before, disk, g) && changed(snapshot, disk, g))) return stop();
          if (
            changed(before, snapshot, ['buy']) &&
            changed(before, disk, ['market']) &&
            changed(snapshot, disk, ['market'])
          )
            return stop();
          const result = { ...disk };
          for (const k of new Set([...Object.keys(snapshot), ...Object.keys(before)])) {
            if (same(snapshot[k], before[k])) continue;
            if (k === 'events') {
              const extra = snapshot.events.slice(0, Math.max(0, snapshot.events.length - before.events.length));
              result.events = [...extra, ...disk.events].slice(0, 600);
            } else if (k === 'counter') {
              result.counter = { ...disk.counter };
              for (const metric in snapshot.counter)
                result.counter[metric] =
                  (disk.counter[metric] || 0) + snapshot.counter[metric] - (before.counter[metric] || 0);
            } else if (snapshot[k] === undefined) delete result[k];
            else result[k] = snapshot[k];
          }
          localStorage.setItem(key, JSON.stringify(result));
        }),
      )
      .catch(() => freeze('브라우저에 저장할 수 없습니다. 저장 공간과 브라우저 설정을 확인하세요.'))
      .finally(() => {
        finished = ticket;
      });
    return chain;
  }
  function refresh(active) {
    if (closed || blocked || issued !== finished) return;
    const disk = fresh(),
      s = readState();
    if (disk.generation !== baseline.generation) return stop();
    for (const g of groups) {
      if (!changed(baseline, disk, g)) continue;
      const sensitive =
        active === 'field' ||
        (active === 'ledger' && (g.includes('ledger4') || g.includes('buy'))) ||
        (active === 'scan' && g.includes('scan5')) ||
        (active === 'results' && (g.includes('measures') || g.includes('matches'))) ||
        (active === 'connect' && g.includes('meetLinks')) ||
        (active === 2 && (g.includes('buy') || g.includes('market'))) ||
        (active === 1 && g.includes('market')) ||
        (active === 'changes' && ['desks', 'market', 'quarter', 'buy'].some((k) => g.includes(k))) ||
        ([3, 4].includes(active) && g.includes('quarter')) ||
        (active === 'desk' && g.includes('market'));
      if (sensitive) return stop();
      for (const k of g) {
        if (!same(s[k], baseline[k])) continue;
        if (k in disk) {
          s[k] = disk[k];
          baseline[k] = structuredClone(disk[k]);
        } else {
          delete s[k];
          delete baseline[k];
        }
      }
    }
    for (const k of ['events', 'counter'])
      if (same(s[k], baseline[k])) {
        s[k] = disk[k];
        baseline[k] = structuredClone(disk[k]);
      }
  }
  function check(e) {
    if (e.target.closest('#deskConflict,#logout')) return;
    if (blocked || closed) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  for (const n of ['click', 'input', 'change', 'submit']) document.addEventListener(n, check, true);
  window.addEventListener('beforeunload', (ev) => {
    if (issued !== finished && !closed) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });
  return {
    save,
    flush: async () => {
      await chain;
      if (blocked) throw Error('저장 충돌을 확인하세요.');
    },
    close: async () => {
      await chain;
      closed = true;
      localStorage.removeItem(key);
    },
    bind(active) {
      window.addEventListener('storage', (ev) => {
        if (ev.key !== key && ev.key !== null) return;
        if (!ev.newValue) {
          closed = true;
          location.replace('./');
          return;
        }
        chain.then(() => refresh(active()));
      });
      window.addEventListener('focus', () => chain.then(() => refresh(active())));
    },
    refresh,
  };
}
