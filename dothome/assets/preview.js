// Render only the application's own export bytes. Do not insert document markup in the DOM.
const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const xml = (bytes) => {
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  if (doc.querySelector('parsererror')) throw Error('문서 내용을 읽지 못했습니다.');
  return doc;
};
const tags = (el, t) => Array.from(el.getElementsByTagNameNS('*', t));
function documentView(parts) {
  const page = make('div', null, 'ux-sheet');
  const sections = Object.keys(parts)
    .filter((k) => /^Contents\/section\d+\.xml$/.test(k))
    .sort();
  if (!sections.length) throw Error('본문이 없습니다.');
  for (const name of sections) {
    const doc = xml(parts[name]);
    for (const p of tags(doc, 'p')) {
      const words = tags(p, 't')
        .filter((t) => {
          let el = t.parentElement;
          while (el && el.localName !== 'p') el = el.parentElement;
          return el === p;
        })
        .map((t) => t.textContent)
        .join('')
        .trim();
      if (words) page.append(make('p', words, p.getAttribute('pageBreak') === '1' ? 'ux-break' : ''));
    }
  }
  if (!page.childElementCount) throw Error('표시할 본문이 없습니다.');
  return page;
}
function workbookView(parts) {
  const frag = make('div', null, 'ux-book');
  const strings = parts['xl/sharedStrings.xml']
    ? tags(xml(parts['xl/sharedStrings.xml']), 'si').map((n) => n.textContent)
    : [];
  for (const file of Object.keys(parts)
    .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f))
    .sort()) {
    const rows = tags(xml(parts[file]), 'row'),
      table = make('table');
    for (const [i, row] of rows.entries()) {
      const tr = make('tr');
      for (const cell of tags(row, 'c')) {
        const type = cell.getAttribute('t'),
          v = tags(cell, 'v')[0]?.textContent;
        const t =
          type === 's'
            ? strings[+v]
            : type === 'inlineStr'
              ? tags(cell, 't')
                  .map((a) => a.textContent)
                  .join('')
              : (v ?? '');
        const td = make(i ? 'td' : 'th', t),
          f = tags(cell, 'f')[0]?.textContent;
        if (f) td.append(make('small', ' =' + f));
        tr.append(td);
      }
      table.append(tr);
    }
    frag.append(table);
  }
  if (!frag.childElementCount) throw Error('표를 읽을 수 없습니다.');
  return frag;
}
function save(file, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6000);
  document.dispatchEvent(new CustomEvent('ux-saved', { detail: name }));
}
export async function previewFile(blob, name) {
  if (!/\.(zip|hwpx|xlsx)$/i.test(name)) return save(blob, name);
  const old = document.querySelector('#uxPreview');
  if (old) old.close();
  const dialog = make('dialog');
  dialog.id = 'uxPreview';
  dialog.setAttribute('aria-labelledby', 'uxDocTitle');
  const header = make('div', null, 'spread');
  const heading = make('h2', name);
  heading.id = 'uxDocTitle';
  const close = make('button', '닫기');
  close.onclick = () => dialog.close();
  header.append(heading, close);
  const tabs = make('div', null, 'ux-doc-tabs');
  const frame = make('div', '본문을 읽는 중입니다.', 'ux-doc-frame');
  frame.tabIndex = 0;
  const actions = make('div', null, 'actions'),
    single = make('button', '이 문서 다운로드'),
    all = make('button', name.endsWith('.zip') ? '전체 문서 ZIP 다운로드' : '파일 다운로드', 'primary');
  single.hidden = true;
  all.id = 'uxSaveFile';
  all.onclick = () => save(blob, name);
  actions.append(single, all);
  const caption = make(
    'p',
    '생성된 파일의 내용 미리보기입니다. 원본의 글꼴과 쪽 배치, 표 모양은 다를 수 있습니다.',
    'ux-hint',
  );
  dialog.append(header, caption, tabs, frame, actions);
  document.body.append(dialog);
  const dismiss = () => dialog.close();
  const invalidate = (ev) => {
    if (ev.key?.startsWith('ai4pm.php.')) dialog.close();
  };
  window.addEventListener('hashchange', dismiss);
  window.addEventListener('storage', invalidate);
  dialog.onclose = () => {
    window.removeEventListener('hashchange', dismiss);
    window.removeEventListener('storage', invalidate);
    dialog.remove();
  };
  dialog.showModal();
  close.focus();
  try {
    const { unzipSync } = await import('./vendor/fflate.js');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!dialog.open) return;
    const files = name.endsWith('.zip')
      ? Object.entries(unzipSync(bytes)).filter(([k]) => /\.(hwpx|xlsx)$/i.test(k))
      : [[name, bytes]];
    const labels = files.map(([k]) => make('button', k));
    const choose = (i) => {
      const [key, data] = files[i];
      labels.forEach((n, j) => n.setAttribute('aria-pressed', String(i === j)));
      single.hidden = files.length === 1;
      single.onclick = () => save(new Blob([data]), key);
      all.textContent =
        files.length > 1
          ? '전체 ' + files.length + '개 ZIP 다운로드'
          : key.endsWith('.xlsx')
            ? '엑셀 다운로드'
            : '한글 파일 다운로드';
      try {
        const parts = unzipSync(data);
        frame.replaceChildren(key.endsWith('.xlsx') ? workbookView(parts) : documentView(parts));
      } catch {
        frame.textContent = '이 문서의 내용은 미리 볼 수 없습니다. 내려받은 파일에서 확인하세요.';
      }
      frame.scrollTop = frame.scrollLeft = 0;
    };
    if (files.length > 1)
      labels.forEach((n, i) => {
        n.onclick = () => choose(i);
        tabs.append(n);
      });
    choose(0);
    document.dispatchEvent(new CustomEvent('ux-preview', { detail: name }));
  } catch {
    frame.textContent = '미리보기를 불러오지 못했습니다. 원본 파일을 내려받아 주세요.';
  }
}
