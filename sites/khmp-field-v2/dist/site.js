'use strict';
const siteRequest = (() => {
  const pending = new Map();
  let serial = 0;
  let failed = false;
  const worker = new Worker('/engine-worker.js');
  const progress = document.createElement('div');
  progress.className = 'site-progress';
  progress.setAttribute('role','status');
  progress.textContent = '업무 화면을 준비하고 있습니다. 이 브라우저에 작업 기록이 저장됩니다.';
  document.body.append(progress);

  function fail() {
    failed = true;
    const error = Error('실행 환경을 불러오지 못했습니다. 페이지를 새로고침하세요.');
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
    progress.textContent = error.message;
    progress.hidden = false;
  }
  worker.onerror = fail;
  worker.onmessageerror = fail;
  worker.onmessage = ({ data }) => {
    const entry = pending.get(data.id);
    if (!entry) return;
    pending.delete(data.id);
    progress.hidden = true;
    const file = data.result;
    if (file?.mime && typeof file.content === 'string') {
      const bytes = Uint8Array.from(atob(file.content), c => c.charCodeAt(0));
      entry.resolve(new Response(bytes,{status:data.status,headers:{'Content-Type':file.mime,'X-Filename':file.name}}));
    } else entry.resolve(Response.json(data.result, {status:data.status}));
  };

  function request(input, options = {}) {
    const url = new URL(input, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return fetch(input,options);
    if (failed) return Promise.reject(Error('페이지를 새로고침하세요.'));
    const id = ++serial;
    return new Promise((resolve,reject) => {
      pending.set(id,{resolve,reject});
      worker.postMessage({id,path:url.pathname+url.search,body:options.body || ''});
    });
  }

  document.addEventListener('click',async event => {
    const link = event.target.closest('a[href^="/api/"]');
    if (!link) return;
    event.preventDefault();
    if (link.getAttribute('aria-busy') === 'true') return;
    link.setAttribute('aria-busy','true');
    try {
      const response = await request(link.href);
      if (!response.ok) throw Error((await response.json()).message);
      const blob = URL.createObjectURL(await response.blob());
      const download = document.createElement('a');
      download.download = response.headers.get('X-Filename') || 'KHMP';
      download.href = blob;
      document.body.append(download);
      download.click();
      download.remove();
      setTimeout(()=>URL.revokeObjectURL(blob),60000);
    } catch (error) {
      progress.textContent = error.message;
      progress.hidden = false;
    } finally {
      link.removeAttribute('aria-busy');
    }
  });
  return request;
})();
