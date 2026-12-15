// Original PDFs stay in memory. selection() is the only handoff to the research form.
const asset = (path) => new URL(path, import.meta.url).href;
const sample = asset('./samples/uxc-training.pdf');
const style = document.createElement('link');
style.rel = 'stylesheet';
style.href = asset('./uxc.css');
document.head.append(style);
const normalize = (text) => text.replace(/\s+/gu, ' ').trim();
const length = (text) => [...text].length;
const valid = (text) => length(text) >= 15 && length(text) <= 800;
const button = (key, label, cls = '') => `<button type="button" class="${cls}" data-ux="${key}">${label}</button>`;

async function readFile(file, expected) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!crypto.subtle) throw Error('문서 지문을 대조하려면 HTTPS 연결이 필요합니다.');
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('');
  if (expected && hash !== expected) throw Error('기록된 지문과 다른 PDF입니다. 조사에 사용한 원본을 다시 선택하세요.');
  const pdf = await import('./vendor/pdf/pdf.min.js');
  pdf.GlobalWorkerOptions.workerSrc = asset('./vendor/pdf/pdf.worker.min.js');
  const task = pdf.getDocument({
    data: bytes,
    isEvalSupported: false,
    maxImageSize: 14_000_000,
    enableXfa: false,
    stopAtErrors: true,
    useSystemFonts: false,
    standardFontDataUrl: asset('./vendor/pdf/standard_fonts/'),
  });
  try {
    const doc = await task.promise;
    const meta = await doc.getMetadata().catch(() => null);
    const title = [...normalize(meta?.info?.Title || '')].slice(0, 100).join('');
    const first = await pageContent(doc, 1);
    const date = first.text.match(/\b(?:issued|published|date)\s*[:.]?\s*(\d{4}-\d\d-\d\d)\b/i)?.[1] || '';
    return { doc, hash, title, date, page: 1, excerpts: new Map(), destroy: () => task.destroy().catch(() => {}) };
  } catch (error) {
    await task.destroy().catch(() => {});
    throw Error(
      error.name === 'PasswordException'
        ? '암호가 없는 PDF를 선택하세요.'
        : '파일을 읽지 못했습니다. 텍스트가 포함된 PDF인지 확인하세요.',
    );
  }
}

// Keep text offsets aligned with original canvas positions. Paragraph shortcuts
// and manual selections both resolve back to the exact same page text.
async function pageContent(doc, number) {
  const page = await doc.getPage(number);
  const content = await page.getTextContent();
  const parts = [],
    blocks = [];
  let text = '',
    last;
  for (const item of content.items) {
    const str = normalize(item.str || '');
    if (!str) continue;
    const x = item.transform[4],
      y = item.transform[5],
      height = Math.abs(item.height) || 12;
    if (!last || Math.abs(last.y - y) > height * 1.65 || Math.abs(last.height - height) > 1.2) {
      blocks.push({ start: text.length ? text.length + 1 : 0 });
    }
    if (text) text += ' ';
    last = { x, y, height, width: Math.abs(item.width), start: text.length, end: text.length + str.length };
    parts.push(last);
    text += str;
    blocks.at(-1).end = text.length;
  }
  return { page, parts, blocks, text };
}

export function createUxc({ esc, toast, live }) {
  let root,
    current,
    modal,
    loading = false,
    epoch = 0,
    permission = null;
  const apiMode = () => (typeof live === 'function' ? !!live() : !!live);
  const picker =
    () => `<div class="ux-actions">${button('file', '내 PDF 선택', 'primary')}${button('demo', '합성 예제 열기')}
    <input hidden type="file" accept=".pdf,application/pdf" aria-label="UxC PDF 원본 선택">
    <a href="${sample}" download="uxc-training.pdf">예제 PDF ↓</a></div>`;
  function draw() {
    if (!root) return;
    const s = current;
    root.innerHTML = `<div class="ux-head"><h3>UxC 정보지</h3><span class="ux-badge">선택 자료</span>${s ? button('clear', '제외') : ''}</div>
      ${
        loading
          ? '<p role="status">이 브라우저에서 PDF를 읽고 있습니다.</p>'
          : !s
            ? `
      <p>공개 검색과 별도로, 공유할 수 있는 정보지에서 필요한 문단만 골라 추가하세요.</p>
      ${picker()}
      <small>텍스트 PDF의 첫 500쪽을 이 브라우저에서만 읽습니다. 예제는 실제 구독 내용이 없는 영문 합성 자료입니다.</small>`
            : `
      <div class="ux-meta">
        <label>자료 제목<input type="text" data-meta="title" maxlength="100" value="${esc(s.title)}" placeholder="공유할 자료 제목"></label>
        <label>발행일<input type="date" data-meta="date" value="${esc(s.date)}"></label>
      </div>
      <div class="ux-head"><b>발췌 ${s.excerpts.size} / 5</b>${button('viewer', '원문 열고 발췌')}</div>
      ${
        [...s.excerpts]
          .map(
            ([n, t]) => `<div class="ux-snippet">
          <div class="ux-head">${button('see:' + n, n + '쪽 원문')}<small>${length(t)}자</small>${button('remove:' + n, '삭제')}</div>
          <p lang="en">${esc(t)}</p></div>`,
          )
          .join('') || '<small>한 쪽당 한 곳씩, 최대 다섯 쪽을 선택할 수 있습니다.</small>'
      }
      <p class="ux-hint">제목과 발행일을 원문에서 확인하세요. 지문 ${s.hash.slice(0, 10)}…</p>
      <label class="ux-consent"><input type="checkbox" data-allow ${permission === apiMode() ? 'checked' : ''} ${s.excerpts.size ? '' : 'disabled'}>
        <span>이 자료를 공유할 권한이 있습니다. 조사 시작 시 제목·발행일·문서 지문과 선택한 쪽 번호·발췌문을 조사 서버에 저장하고${apiMode() ? ' 발췌문을 OpenAI에 전송하는 데' : ' 예시 분석에 사용하는 데'} 동의합니다. 원본 PDF는 보내지 않습니다.</span></label>`
      }`;
  }
  function invalidate() {
    permission = null;
    draw();
  }
  function clear() {
    epoch++;
    modal?.close();
    current?.destroy();
    current = null;
    loading = false;
    invalidate();
  }
  function mount(element) {
    root = element;
    root.classList.add('ux-panel');
    root.oninput = (e) => {
      e.stopPropagation();
      const key = e.target.dataset.meta;
      if (current && key) {
        current[key] = e.target.value;
        permission = null;
        root.querySelector('[data-allow]').checked = false;
      }
    };
    root.onchange = (e) => {
      e.stopPropagation();
      if (e.target.files?.[0]) load(e.target.files[0]);
      if (e.target.hasAttribute('data-allow')) permission = e.target.checked ? apiMode() : null;
    };
    root.onclick = (e) => {
      e.stopPropagation();
      const [action, arg] = (e.target.closest('[data-ux]')?.dataset.ux || '').split(':');
      if (action === 'file') root.querySelector('[type=file]').click();
      if (action === 'demo') load(null);
      if (action === 'clear') clear();
      if (action === 'viewer') viewer(current);
      if (action === 'see') viewer(current, null, Number(arg));
      if (action === 'remove') {
        current.excerpts.delete(Number(arg));
        invalidate();
      }
    };
    draw();
  }
  async function load(file, ref = null) {
    const ticket = ++epoch;
    const box = ref ? modal : null;
    if (!ref) {
      loading = true;
      invalidate();
    }
    try {
      if (!file) {
        const res = await fetch(sample, { mode: 'same-origin', redirect: 'error' });
        if (!res.ok) throw Error('합성 예제 PDF를 찾을 수 없습니다.');
        file = await res.blob();
      }
      const pdf = await readFile(file, ref?.hash);
      if (ticket !== epoch || (box && !box.open)) {
        pdf.destroy();
        return;
      }
      if (!ref) {
        current?.destroy();
        current = pdf;
      }
      viewer(pdf, ref);
    } catch (error) {
      if (ticket !== epoch) return;
      const msg = error.message || '정보지를 열지 못했습니다.';
      if (box) box.querySelector('[role=status]').textContent = msg;
      else toast(msg);
    } finally {
      if (ticket === epoch && !ref) {
        loading = false;
        draw();
      }
    }
  }
  function selection() {
    if (loading) throw Error('정보지 판독이 끝난 뒤 다시 시도하세요.');
    if (!current) return undefined;
    const { title, date, hash, excerpts } = current;
    if (!excerpts.size) throw Error('정보지에서 발췌문을 고르거나 자료를 제외하세요.');
    if (!title.trim() || !date) throw Error('정보지 제목과 발행일을 확인하세요.');
    if (permission !== apiMode()) throw Error('정보지의 공유 권한과 선택한 발췌문 전송에 동의해야 합니다.');
    return {
      title: title.trim(),
      date,
      hash,
      pages: [...excerpts].map(([page, text]) => ({ page, text })),
      consent: true,
    };
  }
  function dialog(body) {
    modal?.close();
    const d = document.createElement('dialog');
    d.className = 'uxc-dialog';
    d.setAttribute('aria-label', '정보지 원문 확인');
    d.innerHTML = `<div class="ux-head"><h2>정보지 원문</h2>${button('close', '닫기')}</div>${body}`;
    d.querySelector('[data-ux=close]').onclick = () => d.close();
    d.addEventListener(
      'close',
      () => {
        d.remove();
        if (modal === d) modal = null;
      },
      { once: true },
    );
    document.body.append(d);
    modal = d;
    d.showModal();
    return d;
  }
  function open(ref) {
    if (!ref?.hash || !ref.page || !ref.text) return toast('이 발췌의 원문 정보를 확인할 수 없습니다.');
    if (ref.hash === current?.hash) return viewer(current, ref);
    const d =
      dialog(`<p>조사에 사용한 PDF를 다시 선택하세요. 이 브라우저에서 파일 지문을 대조한 뒤 ${Number(ref.page)}쪽을 엽니다.</p>
      ${picker()}<p role="status"></p>`);
    const file = d.querySelector('[type=file]');
    d.querySelector('[data-ux=file]').onclick = () => file.click();
    d.querySelector('[data-ux=demo]').onclick = () => load(null, ref);
    file.onchange = (e) => {
      e.stopPropagation();
      if (file.files[0]) load(file.files[0], ref);
      file.value = '';
    };
  }
  function viewer(s, ref = null, start = null) {
    const { doc } = s;
    const end = Math.min(doc.numPages, 500);
    const d = dialog(`
      <div class="ux-bar">
        <div class="ux-actions">${button('back', '이전')}<label><input type="number" value="1" min="1" max="${end}" aria-label="PDF 쪽 번호"> / ${end}쪽</label>${button('next', '다음')}</div>
        <div class="ux-actions"><input type="search" placeholder="정보지에서 찾기" aria-label="원문 검색">${button('find', '쪽 찾기')}${ref ? '' : button('rank', '중요 쪽 추천')}</div>
      </div>
      ${ref ? `<div class="ux-actions">${button('cited', Number(ref.page) + '쪽 발췌문으로 이동')}</div>` : ''}
      <div class="ux-hits"></div>
      <div class="ux-body">
        <div class="ux-paper"></div>
        <div class="ux-select">
          <div class="ux-head"><b>${ref ? '발췌문 대조' : '발췌할 문구'}</b><small class="ux-count"></small></div>
          <p class="ux-explain">${ref ? '선택한 쪽의 원문과 저장한 발췌문을 대조하세요.' : '문단을 누르거나 원하는 문구를 드래그하세요. 한 쪽에서 15~800자를 고를 수 있습니다.'}</p>
          <div class="ux-text" lang="en"></div>
          <p role="status"></p>
          ${ref ? '' : `<div class="ux-actions">${button('save', '발췌 추가', 'primary')}${button('done', '선택 마치기')}</div>`}
        </div>
      </div>`);
    const $ = (q) => d.querySelector(q);
    const field = $('[type=number]'),
      search = $('[type=search]'),
      status = $('[role=status]'),
      panel = $('.ux-text');
    const back = $('[data-ux=back]'),
      next = $('[data-ux=next]'),
      save = $('[data-ux=save]');
    let ticket = 0,
      queryId = 0,
      n = 1,
      onPage = null,
      selected = '',
      render;
    d.addEventListener('close', () => {
      ++ticket;
      ++queryId;
      render?.cancel();
      if (s !== current && ref) s.destroy();
      document.removeEventListener('selectionchange', selectionChange);
    });
    function choose(text, offset = null) {
      if (!onPage) return;
      const { parts, blocks, view, full } = onPage;
      const start = offset ?? full.indexOf(text);
      const stop = start + text.length;
      selected = start >= 0 && text ? text : '';
      const count = length(selected);
      const replace = s.excerpts.has(n),
        limit = !replace && s.excerpts.size === 5;
      if (!ref) {
        save.disabled = !valid(selected) || limit;
        save.textContent = replace ? '이 쪽 발췌 교체' : '이 쪽 발췌 추가';
        $('.ux-count').textContent = `${count} / 800자 · ${s.excerpts.size} / 5쪽`;
        status.textContent = limit
          ? '다른 쪽을 추가하려면 기존 발췌 중 하나를 삭제하세요.'
          : count && !valid(selected)
            ? '15~800자 범위로 선택하세요.'
            : '';
      }
      $('.ux-paper')
        .querySelectorAll('i')
        .forEach((i) => i.remove());
      for (const [i, b] of blocks.entries())
        panel.children[i].classList.toggle('ux-active', !!selected && b.start < stop && b.end > start);
      if (!selected) return;
      for (const p of parts) {
        if (p.start >= stop || p.end <= start) continue;
        const ratio = (k) => p.x + p.width * Math.max(0, Math.min(1, (k - p.start) / (p.end - p.start)));
        const [x, y, x2, y2] = view.convertToViewportRectangle([
          ratio(start),
          p.y + p.height * 0.87,
          ratio(stop),
          p.y - p.height * 0.2,
        ]);
        const line = document.createElement('i');
        Object.assign(line.style, {
          left: (100 * Math.min(x, x2)) / view.width + '%',
          top: (100 * Math.min(y, y2)) / view.height + '%',
          width: (100 * Math.abs(x2 - x)) / view.width + '%',
          height: (100 * Math.abs(y2 - y)) / view.height + '%',
        });
        $('.ux-paper').append(line);
      }
    }
    function selectionChange() {
      if (!onPage || ref || !d.open) return;
      const range = window.getSelection();
      if (!range?.isCollapsed && panel.contains(range.anchorNode) && panel.contains(range.focusNode)) {
        const text = normalize(range.toString());
        if (text) choose(text);
      }
    }
    document.addEventListener('selectionchange', selectionChange);
    async function show(pageNumber, query = '') {
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > end) {
        field.value = n;
        return;
      }
      const id = ++ticket;
      render?.cancel();
      n = pageNumber;
      if (!ref) s.page = n;
      field.value = n;
      back.disabled = n === 1;
      next.disabled = n === end;
      if (save) save.disabled = true;
      onPage = null;
      selected = '';
      panel.replaceChildren();
      $('.ux-paper').replaceChildren();
      status.textContent = '원문을 읽고 있습니다.';
      try {
        const { page, parts, blocks, text: full } = await pageContent(doc, n);
        if (id !== ticket) return;
        const base = page.getViewport({ scale: 1 });
        const view = page.getViewport({ scale: 1440 / Math.max(base.width, base.height) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(view.width);
        canvas.height = Math.ceil(view.height);
        canvas.setAttribute('aria-label', '정보지 ' + n + '쪽');
        render = page.render({ canvasContext: canvas.getContext('2d'), viewport: view });
        await render.promise;
        if (id !== ticket) return;
        $('.ux-paper').append(canvas);
        status.textContent = '';
        const highlight = ref ? (ref.page === n ? normalize(ref.text) : '') : s.excerpts.get(n) || '';
        const match = query || highlight;
        const location = match ? full.toLowerCase().indexOf(match.toLowerCase()) : -1;
        for (const b of blocks) {
          const p = document.createElement(ref ? 'p' : 'button');
          const text = full.slice(b.start, b.end);
          if (!ref) {
            p.type = 'button';
            p.onclick = () => {
              const range = window.getSelection();
              if (!range.isCollapsed && panel.contains(range.anchorNode)) return selectionChange();
              choose(text, b.start);
            };
          }
          if (location >= 0 && b.start < location + match.length && b.end > location) {
            const a = Math.max(0, location - b.start),
              z = location + match.length - b.start;
            p.innerHTML = esc(text.slice(0, a)) + '<mark>' + esc(text.slice(a, z)) + '</mark>' + esc(text.slice(z));
          } else p.textContent = text;
          panel.append(p);
        }
        onPage = { full, view, parts, blocks };
        choose(location >= 0 ? full.slice(location, location + match.length) : '', location);
        if (!full) status.textContent = '선택할 텍스트가 없습니다. 스캔본은 지원하지 않습니다.';
        if (highlight && !query && location < 0)
          status.textContent = '이 쪽에서 발췌문을 찾지 못했습니다. 원문을 직접 확인하세요.';
        panel.scrollTop = 0;
        const mark = panel.querySelector('mark');
        if (mark) panel.scrollTop = mark.getBoundingClientRect().top - panel.getBoundingClientRect().top - 38;
      } catch {
        if (id === ticket) status.textContent = '이 쪽을 불러오지 못했습니다. 다른 쪽을 확인하세요.';
      }
    }
    async function find() {
      const q = normalize(search.value),
        hits = $('.ux-hits'),
        id = ++queryId;
      hits.replaceChildren();
      if (!q) return;
      let count = 0,
        missed = 0;
      const note = document.createElement('small');
      hits.append(note);
      for (let i = 1; i <= end && id === queryId; i++) {
        note.textContent = `${i} / ${end}쪽 검색 중`;
        let result;
        try {
          result = await pageContent(doc, i);
        } catch {
          missed++;
          continue;
        }
        if (id !== queryId) return;
        if (result.text.toLowerCase().includes(q.toLowerCase())) {
          const h = document.createElement('button');
          h.type = 'button';
          h.textContent = i + '쪽';
          h.onclick = () => show(i, q);
          hits.append(h);
          if (!count++) show(i, q);
        }
      }
      note.textContent = `${count}개 쪽 일치${missed ? ' · 읽기 실패 ' + missed + '쪽' : ''}`;
    }
    if (!ref)
      $('[data-ux=rank]').onclick = async () => {
        const ticket = ++queryId,
          hits = $('.ux-hits'),
          scores = [];
        const groups = [
          ['정정', /correct(?:ed|ion)|revis(?:ed|ion)|restat|정정|수정/i],
          ['공급', /supply|shipment|restart|outage|delay|공급|납기/i],
          ['가격', /price|index|long.term|forecast|spot|가격|전망|지수/i],
          ['수요', /demand|utilities|수요/i],
          ['수치', /\d+\.\d+|\d+\s*%/],
        ];
        let missing = 0;
        for (let page = 1; page <= end && ticket === queryId; page++) {
          hits.textContent = '이 기기에서 판독 중 ' + page + ' / ' + end;
          try {
            const { text } = await pageContent(doc, page);
            if (!text.trim()) {
              missing++;
              continue;
            }
            const reasons = groups.filter(([, re]) => re.test(text));
            if (reasons.length)
              scores.push({ page, reasons, score: reasons.length + (reasons[0][0] === '정정' ? 2 : 0) });
          } catch {
            missing++;
          }
        }
        if (ticket !== queryId) return;
        hits.textContent = `규칙 추천 · 일치 ${scores.length}쪽 · 판독 제외 ${missing}쪽 · 직접 발췌하세요. `;
        for (const r of scores.sort((a, b) => b.score - a.score).slice(0, 8)) {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = r.page + '쪽 · ' + r.reasons.map((t) => t[0]).join(' / ');
          b.onclick = () => show(r.page);
          hits.append(b);
        }
      };
    d.oninput = (e) => e.stopPropagation();
    d.onchange = (e) => e.stopPropagation();
    back.onclick = () => show(n - 1);
    next.onclick = () => show(n + 1);
    field.onchange = () => show(Number(field.value));
    field.onkeydown = (e) => {
      if (e.key === 'Enter') show(Number(field.value));
    };
    search.onkeydown = (e) => {
      if (e.key === 'Enter') find();
    };
    $('[data-ux=find]').onclick = find;
    if (ref) $('[data-ux=cited]').onclick = () => show(ref.page);
    if (!ref) {
      $('[data-ux=done]').onclick = () => d.close();
      save.onclick = () => {
        if (
          !valid(selected) ||
          !onPage?.full.includes(selected) ||
          s !== current ||
          (!s.excerpts.has(n) && s.excerpts.size >= 5)
        )
          return;
        s.excerpts.set(n, selected);
        invalidate();
        choose(selected);
        status.textContent = `${n}쪽 발췌를 담았습니다. 다른 쪽을 고르거나 선택을 마치세요.`;
      };
    }
    show(start || ref?.page || s.page);
  }
  return { mount, selection, clear, invalidate, open, active: () => !!current };
}
