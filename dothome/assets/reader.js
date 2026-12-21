// Load only the local browser engines needed for the current document.
const asset = (path) => new URL('./vendor/' + path, import.meta.url).href;

async function withPage(file, number, read) {
  const pdf = await import('./vendor/pdf/pdf.min.js');
  pdf.GlobalWorkerOptions.workerSrc = asset('pdf/pdf.worker.min.js');
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    maxImageSize: 14_000_000,
    standardFontDataUrl: asset('pdf/standard_fonts/'),
    useSystemFonts: false,
    enableXfa: false,
    stopAtErrors: true,
  });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const max = Math.max(base.width, base.height);
    if (!(Number.isFinite(max) && max > 0)) throw Error('페이지를 읽을 수 없습니다.');
    const view = page.getViewport({ scale: 1400 / max });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(view.width);
    canvas.height = Math.ceil(view.height);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: view }).promise;
    return await read(page, canvas);
  } finally {
    await task.destroy();
  }
}

export function pdfImage(file, page) {
  return withPage(file, page, (_, canvas) => canvas.toDataURL('image/png'));
}

export function fields(text) {
  text=text.replace(/(부서(?:코드)?[\s:：=|]+)([가나다라])팀/g,(_,label,team)=>label+'ABCD'['가나다라'.indexOf(team)])
  const defs = [
    ['UNIT|DEPARTMENT|부서(?:코드)?', '[A-Z]'],
    ['PERIOD|QUARTER|분기|기간', '20[0-9]{2}(?:년)?\\s*[- ]?\\s*(?:Q[1-4]|[1-4]분기)'],
    ['COUNT|TOTAL|건수|유효건수', '[0-9]{1,6}'],
    ['DAYS|일수|소요일수', '[0-9]{1,4}'],
  ];
  const values = defs.map(([key, pattern]) => {
    const re = new RegExp('(?:^|[\\s|])(?:' + key + ')[\\s:：=|]+(' + pattern + ')(?=\\s|$|건|일|[|,;])', 'gi');
    const hits = Array.from(text.matchAll(re));
    return hits.length === 1
      ? hits[0][1]
          .toUpperCase()
          .replace(/[ 년-]/g, '')
          .replace(/([1-4])분기$/, 'Q$1')
      : null;
  });
  return values.every(Boolean) ? values : null;
}
async function ocr(canvas, progress,lang) {
  progress('문자 판독을 준비하고 있습니다.');
  const { default: engine } = await import('./vendor/ocr/tesseract.esm.min.js');
  const worker = await engine.createWorker(lang, engine.OEM.LSTM_ONLY, {
    workerPath: asset('ocr/worker.min.js'),
    workerBlobURL: false,
    corePath: asset('ocr/tesseract-core-lstm.wasm.js'),
    langPath: asset('ocr/'),
    cacheMethod: 'none',
    logger: ({ status, progress: p }) => {
      if (status === 'recognizing text') progress('문자 판독 중 ' + Math.round(p * 100) + '%');
    },
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: engine.PSM.SINGLE_BLOCK });
    return (await worker.recognize(canvas)).data.text;
  } finally {
    await worker.terminate();
  }
}

function preview(canvas) {
  const copy = document.createElement('canvas');
  const scale = Math.min(1, 900 / Math.max(canvas.width, canvas.height));
  copy.width = Math.max(1, Math.round(canvas.width * scale));
  copy.height = Math.max(1, Math.round(canvas.height * scale));
  copy.getContext('2d').drawImage(canvas, 0, 0, copy.width, copy.height);
  return copy.toDataURL('image/jpeg', 0.8);
}

async function readImage(file) {
  const image = await createImageBitmap(file);
  try {
    if (image.width * image.height > 14_000_000) throw Error('이미지가 너무 큽니다.');
    const canvas = document.createElement('canvas');
    const scale = Math.min(3, 1400 / Math.max(image.width, image.height));
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    image.close();
  }
}

export async function readQuarter(file, progress, pageNumber = 1,lang='eng') {
  progress('원본을 브라우저에서 읽고 있습니다.');
  let canvas, row;
  try {
    const magic = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    if (String.fromCharCode(...magic) === '%PDF-') {
      await withPage(file, pageNumber, async (page, sheet) => {
        canvas = sheet;
        const { items } = await page.getTextContent();
        const lines = items.map((item) => item.str + (item.hasEOL ? '\n' : ' ')).join('');
        row = fields(lines);
        if (!row) {
          let prev,
            rebuilt = '';
          for (const item of items) {
            if (!item.transform) continue;
            const x = item.transform[4],
              y = item.transform[5];
            if (prev) {
              const gap = x - prev.transform[4] - prev.width;
              if (prev.hasEOL || Math.abs(y - prev.transform[5]) > Math.max(2, item.height * 0.55)) rebuilt += '\n';
              else if (gap > Math.max(1, item.height * 0.15)) rebuilt += ' ';
            }
            rebuilt += item.str;
            prev = item;
          }
          row = fields(rebuilt);
        }
      });
    } else if ((magic[0] === 137 && magic[1] === 80) || (magic[0] === 255 && magic[1] === 216)) {
      canvas = await readImage(file);
    } else throw Error('양식 오류');
  } catch {
    throw Error('PDF 쪽 번호 또는 이미지 형식을 확인하세요.');
  }
  const mode = row ? 'PDF' : 'OCR';
  if (!row) {
    try {
      row = fields(await ocr(canvas, progress,lang));
    } catch {
      throw Error('영문 OCR을 실행하지 못했습니다. 브라우저와 배포 파일을 확인하세요.');
    }
  }
  if (!row) throw Error('필드를 읽지 못했습니다. UNIT, PERIOD, COUNT, DAYS가 선명한 예제 양식을 사용하세요.');
  return { mode, row, preview: preview(canvas) };
}
