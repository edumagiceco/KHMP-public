'use strict';
importScripts('/runtime/pyodide.js');

const filename = '/work/python-only.sqlite3';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('khmp-private-demo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readState(db) {
  return new Promise((resolve, reject) => {
    const get = db.transaction('state').objectStore('state').get('workspace');
    get.onsuccess = () => resolve(get.result || { revision: 0 });
    get.onerror = () => reject(get.error);
  });
}

function persist(db, revision, bytes) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readwrite');
    const store = tx.objectStore('state');
    const get = store.get('workspace');
    get.onsuccess = () => {
      if ((get.result?.revision ?? 0) !== revision) {
        tx.abort();
        return;
      }
      store.put({revision: revision + 1, bytes}, 'workspace');
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(new Error('저장하지 못했습니다. 다른 탭의 수정 내용과 브라우저 저장 공간을 확인하세요.'));
  });
}

async function asset(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error('실행 파일을 불러오지 못했습니다.');
  return response;
}

async function boot() {
  const [python, archive, source, db] = await Promise.all([
    loadPyodide({indexURL: new URL('/runtime/', self.location).href, packages: ['sqlite3']}),
    asset('/engine.zip').then(r => r.arrayBuffer()),
    asset('/bridge.py').then(r => r.text()),
    openDatabase(),
  ]);
  python.unpackArchive(archive, 'zip');
  python.runPython(source);
  return { db, fs: python.FS, handle: python.globals.get('handle') };
}

let runtime;
async function dispatch({ id, path, body }) {
  try {
    if (!runtime) runtime = boot();
    const { db, fs, handle } = await runtime;
    const before = await readState(db);
    if (before.bytes) fs.writeFile(filename, before.bytes);
    else if (fs.analyzePath(filename).exists) fs.unlink(filename);
    const reply = JSON.parse(handle(path, body));
    if (body && reply.status === 200 && fs.analyzePath(filename).exists) {
      await persist(db, before.revision, fs.readFile(filename));
    }
    self.postMessage({ id, ...reply });
  } catch (err) {
    console.error(err);
    self.postMessage({ id, status: 500, result: {message: '브라우저에서 처리하지 못했습니다. 저장 공간과 연결을 확인한 뒤 다시 시도하세요.'} });
  }
}

let queue = Promise.resolve();
self.onmessage = ({data}) => {
  queue = queue.then(() => dispatch(data));
};
