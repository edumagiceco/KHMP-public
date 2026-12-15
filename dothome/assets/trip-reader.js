// Parse synthetic, selectable text locally. Never execute document content.
async function office(bytes, docx) {
  const { unzipSync } = await import('./vendor/fflate.js');
  let size = 0,
    count = 0;
  const files = unzipSync(bytes, {
    filter: (entry) => {
      if (++count > 400 || !Number.isFinite(entry.originalSize) || (size += entry.originalSize) > 12000000)
        throw Error('압축 해제 용량이 너무 큽니다.');
      return docx ? entry.name === 'word/document.xml' : /^Contents\/section\d+\.xml$/.test(entry.name);
    },
  });
  const lines = [];
  for (const key of Object.keys(files).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
    const xml = new TextDecoder().decode(files[key]);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('외부 선언이 있는 문서는 읽을 수 없습니다.');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('본문 XML을 확인하세요.');
    for (const p of doc.getElementsByTagNameNS('*', 'p')) {
      const line = Array.from(p.getElementsByTagNameNS('*', 't'))
        .filter((t) => t.closest('p') === p)
        .map((t) => t.textContent)
        .join('')
        .trim();
      if (line) lines.push(line);
    }
  }
  return lines.join('\n');
}
async function pdfText(bytes) {
  const lib = await import('./vendor/pdf/pdf.min.js');
  lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf/pdf.worker.min.js', import.meta.url).href;
  const task = lib.getDocument({ data: bytes, isEvalSupported: false, enableXfa: false, stopAtErrors: true });
  try {
    const doc = await task.promise;
    if (doc.numPages > 40) throw Error('40쪽 이하의 텍스트 PDF로 나눠 주세요.');
    const blocks = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n),
        content = await page.getTextContent();
      let prev;
      const text = content.items
        .map((i) => {
          const space =
            prev &&
            !prev.hasEOL &&
            i.transform &&
            prev.transform &&
            (i.transform[4] - prev.transform[4] - prev.width > 1.8 || Math.abs(i.transform[5] - prev.transform[5]) > 3);
          prev = i;
          return (space ? ' ' : '') + i.str + (i.hasEOL ? '\n' : '');
        })
        .join('')
        .trim();
      if (!text) throw Error(n + '쪽 텍스트 없음 · 스캔본을 확인하세요.');
      blocks.push(text);
    }
    return blocks.join('\n');
  } finally {
    await task.destroy();
  }
}
function infer(text, seed, headings) {
  const compact = text.toLowerCase().replace(/\s/g, '');
  const contains = (v) => !!v && compact.includes(v.toLowerCase().replace(/\s/g, ''));
  const names = seed.people.filter((p) => contains(p.name) || contains(p.ko));
  const orgs = seed.companies.filter((c) => contains(c.name) || contains(c.en));
  const options = names.filter((p) => !orgs.length || orgs.some((c) => c === seed.companies[p.company]));
  const person = options.length === 1 ? options[0] : null;
  const staff = seed.staff.filter((s) => contains(s.split('·')[0])),
    cities = [...new Set(seed.events.map((x) => x.city).filter(contains))];
  const narrative = text
    .split('\n')
    .filter((line) => !/AI4PM|행정 검토용|작성일|출력일|발행일/.test(line))
    .join(' ');
  const dates = [...narrative.matchAll(/(20\d\d)[년./-]\s*(\d{1,2})[월./-]\s*(\d{1,2})/g)];
  const date = dates.length === 1 ? dates[0] : null;
  // Avoid selecting a cover date or an ambiguous deadline.

  const values = [
    date ? date[1] + '-' + date[2].padStart(2, '0') + '-' + date[3].padStart(2, '0') : '',
    person?.name || '',
    person && orgs.length === 1 ? orgs[0].en : '',
    staff.length === 1 ? staff[0] : '',
    cities.length === 1 ? cities[0] : '',
    '확인 필요',
    narrative.replace(/\s+/g, ' ').slice(0, 550),
    '',
    '',
  ];
  return values.map((v, i) => headings[i] + ' : ' + v).join('\n');
}
export async function tripDocuments(files, seed, headings) {
  if (!files.length || files.length > 20 || files.reduce((n, f) => n + f.size, 0) > 10000000)
    throw Error('1~20개, 합계 10MB 이하로 나누세요.');
  const blocks = [],
    sources = [];
  for (const f of files) {
    try {
      const ext = f.name.split('.').pop().toLowerCase();
      if (!['txt', 'pdf', 'docx', 'hwpx'].includes(ext)) throw Error('지원하지 않는 형식입니다.');
      const bytes = new Uint8Array(await f.arrayBuffer());
      const raw = (
        ext === 'txt'
          ? new TextDecoder('utf-8', { fatal: true }).decode(bytes)
          : ext === 'pdf'
            ? await pdfText(bytes)
            : await office(bytes, ext === 'docx')
      ).trim();
      if (!raw || raw.length > 26000) throw Error('본문 없음 또는 26,000자 초과');
      const first = raw.search(/면담일\s*[:：]/);
      const labelled = first >= 0 && /이름\s*[:：]/.test(raw) && /소속\s*[:：]/.test(raw);
      const body = labelled
        ? raw
            .slice(first)
            .replace(new RegExp('\\s*(' + headings.join('|') + ')\\s*[:：]\\s*', 'g'), '\n$1 : ')
            .trim()
        : infer(raw, seed, headings);
      blocks.push(body);
      sources.push({ name: f.name, raw, mode: labelled ? '항목 추출' : '후보 추정 · 면담일과 요약, 동명이인 확인' });
    } catch (error) {
      throw Error(f.name + ' · ' + error.message);
    }
  }
  const text = blocks.join('\n\n');
  if (text.length > 26000) throw Error('일괄 본문은 합계 26,000자까지 가능합니다.');
  return { text, sources };
}
