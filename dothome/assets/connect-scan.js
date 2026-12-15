const local = (path) => new URL('./vendor/' + path, import.meta.url).href;
let cachedWorker = null,
  progressNote = null,
  idle,
  generation = 0;
export function releaseScanner() {
  ++generation;
  clearTimeout(idle);
  progressNote = null;
  const w = cachedWorker;
  cachedWorker = null;
  if (w) w.terminate().catch(() => {});
}
if (typeof window !== 'undefined') window.addEventListener('pagehide', releaseScanner);
export async function readImage(file, mode, tell) {
  if (!file || file.size > 12 * 1024 * 1024 || !/^image\/(jpeg|png|webp)$/i.test(file.type))
    throw Error('12MB 이하 JPG, PNG, WebP 명함 사진을 선택하세요.');
  const image = new Image(),
    url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
  } catch {
    throw Error('사진을 열 수 없습니다. 다시 촬영하세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
  const canvas = document.createElement('canvas'),
    scale = Math.min(2, 1600 / Math.max(image.width, image.height));
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (mode === 'qr') {
    await import('./vendor/jsQR.min.js');
    const result = globalThis.jsQR(
      ctx.getImageData(0, 0, canvas.width, canvas.height).data,
      canvas.width,
      canvas.height,
    );
    if (!result) throw Error('QR을 읽지 못했습니다. 코드를 정면에서 크게 촬영하세요.');
    const data = result.data.trim(),
      id = data.match(/^AI4PM-CONNECT:(\d{1,2})$/);
    if (id && Number(id[1]) < 80) return { id: Number(id[1]) };
    const name = data.match(/^FN[^:]*:([^\r\n]+)/im);
    if (name) return { text: name[1] };
    throw Error('시연용 QR 또는 이름이 있는 vCard만 지원합니다. 외부 링크는 열지 않습니다.');
  }
  tell('기기에서 영문 명함을 읽는 중입니다.');
  const { default: engine } = await import('./vendor/ocr/tesseract.esm.min.js');
  clearTimeout(idle);
  progressNote = tell;
  const stamp = generation;
  const worker =
    cachedWorker ||
    (await engine.createWorker('eng', engine.OEM.LSTM_ONLY, {
      workerPath: local('ocr/worker.min.js'),
      workerBlobURL: false,
      corePath: local('ocr/tesseract-core-lstm.wasm.js'),
      langPath: local('ocr/'),
      cacheMethod: 'none',
      logger: ({ status, progress }) => {
        if (status === 'recognizing text') progressNote?.('영문 판독 ' + Math.round(progress * 100) + '%');
      },
    }));
  try {
    if (stamp !== generation) throw Error('명함 판독을 중단했습니다.');
    cachedWorker = worker;
    await worker.setParameters({ tessedit_pageseg_mode: engine.PSM.SPARSE_TEXT });
    const text = (await worker.recognize(canvas)).data.text.trim();
    if (!text) throw Error('인식된 글자가 없습니다. 더 밝은 곳에서 촬영하세요.');
    return { text };
  } catch (ex) {
    if (cachedWorker === worker) releaseScanner();
    else await worker.terminate();
    throw ex;
  } finally {
    if (cachedWorker === worker) {
      progressNote = null;
      idle = setTimeout(releaseScanner, 45000);
    }
  }
}
export const norm = (v) =>
  String(v || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/[^a-z가-힣0-9]/g, '');
// Prefer exact matches. OCR corrections require a matching organization
// or a full normalized name. The user must still select a candidate.
function optical(s) {
  return norm(s).replace(/[il1]/g, 'l').replace(/[0o]/g, 'o').replace(/[s5]/g, 's');
}
function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0,
    j = 0,
    cost = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++cost > 1) return false;
    if (a.length <= b.length) i++;
    if (a.length >= b.length) j++;
  }
  return cost + (a.length - i) + (b.length - j) <= 1;
}
export function candidates(people, companies, read) {
  if (read.id != null) return people.filter((p) => p.id === read.id);
  const key = norm(read.text),
    scan = optical(read.text),
    words = read.text.split(/\s+/).map(optical);
  return people
    .map((p) => {
      const c = companies[p.company],
        matchOrg = key.includes(norm(c.en)),
        matchMail = p.mail && key.includes(norm(p.mail)),
        parts = p.name.split(/\s+/).map(optical);
      const exact = key.includes(norm(p.name)),
        near =
          scan.includes(optical(p.name)) ||
          (parts.length >= 2 && parts.every((n) => words.some((w) => w === n || oneEdit(n, w))));
      if (!exact && !matchMail && !(near && matchOrg)) return null;
      return {
        ...p,
        score: (exact ? 8 : 0) + (matchOrg ? 6 : 0) + (matchMail ? 15 : 0),
        cue: matchMail
          ? '이메일 일치'
          : matchOrg
            ? exact
              ? '이름·회사 일치'
              : '회사 일치 · 이름 재확인'
            : '회사 미확인',
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}
const datePattern =
  /(?:다음|이번|지난)\s*(?:달|개월)\s*\d{1,2}일|지난\s*(?:주\s*)?[월화수목금토일]요일|어제|그제|(?:20\d\d[년./-]\s*)?\d{1,2}(?:월|[./-])\s*\d{1,2}일?|(?:이번|다음|다다음)\s*주\s*[월화수목금토일]요일|[월화수목금토일]요일|모레|내일|오늘/g;
function shifted(day, n) {
  const d = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(d.valueOf())) return '';
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function dueOf(token, day, context) {
  if (!day || !token) return '';
  if (/^(지난|어제|그제)/.test(token)) return '';
  const relative = token.match(/^(다음|이번)\s*(?:달|개월)\s*(\d{1,2})일/);
  if (relative) {
    const first = new Date(day.slice(0, 7) + '-01T00:00:00Z');
    if (!Number.isFinite(first.valueOf())) return '';
    if (relative[1] === '다음') first.setUTCMonth(first.getUTCMonth() + 1);
    const value = first.toISOString().slice(0, 8) + relative[2].padStart(2, '0');
    return value >= day && shifted(value, 0) === value ? value : '';
  }
  const short = { 오늘: 0, 내일: 1, 모레: 2 };
  if (Object.hasOwn(short, token)) return shifted(day, short[token]);
  const abs = token.match(/^(?:(20\d\d)[년./-]\s*)?(\d{1,2})[월./-]\s*(\d{1,2})/);
  if (abs) {
    const year = abs[1] || String(+day.slice(0, 4) + (day.slice(5, 7) === '12' && Number(abs[2]) === 1 ? 1 : 0));
    const value = [year, abs[2].padStart(2, '0'), abs[3].padStart(2, '0')].join('-');
    return value >= day && shifted(value, 0) === value ? value : '';
  }
  const weekday = '월화수목금토일'.indexOf(token.at(-3));
  if (weekday < 0) return '';
  const delta = weekday - ((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7);
  const result = shifted(day, delta + 7 * (context ?? (delta < 0 ? 1 : 0)));
  return result >= day ? result : '';
}
export function arrange(memo, day) {
  const tasks = [],
    warnings = [];
  let week = null,
    ambiguous = false;
  const sentences = memo
    .split(/(?:[.!?](?=\s|$)|[;\n])/)
    .map((t) => t.trim())
    .filter(Boolean);
  for (const sentence of sentences) {
    const found = [...sentence.matchAll(datePattern)];
    const parts = found.length
      ? found.map((t, i) => ({ t: t[0], body: sentence.slice(t.index, found[i + 1]?.index) }))
      : [{ t: '', body: sentence }];
    for (const { t, body } of parts) {
      if (/^(?:다다음|다음|이번)\s*주/.test(t)) week = t.startsWith('다다음') ? 2 : t.startsWith('다음') ? 1 : 0;
      else if (t && !t.includes('요일')) week = null;
      const due = dueOf(t, day, week);
      // Qualifiers apply to the matched predicate, not to an earlier plan.
      const terminal =
        /(?<!미)(취소|철회|완료|종결|발송했|전달했|회신했)(?:했|됐|되었|하였|함|된|되다|됨|다|하고|되고|하여|되어|했습니다|[. ]*$)/.exec(
          body,
        );
      const tail = terminal ? body.slice(terminal.index) : '';
      if (terminal && !/예정|않|여부|계획|가능성|검토|보류|것은 아니/.test(tail) && !/까지\s*완료\s*$/.test(body)) {
        if (!t && tasks.length === 1 && /(해당|이전|약속|취소|철회)/.test(body)) tasks.pop();
        else if (!t && tasks.length > 1) {
          ambiguous = true;
          warnings.push('종결 대상이 여러 건입니다. 미결 항목을 대조해 불필요한 조치를 삭제하세요.');
        }
        warnings.push(terminal[1] + ' 표현은 신규 조치에서 제외했습니다. 기존 저장 건은 후속 업무에서 확인하세요.');
        continue;
      }
      if (
        /정정|연기|변경|미루|앞당/.test(sentence) &&
        t &&
        tasks.length &&
        /(?:로|에)\s*(?:연기|변경|미루|앞당|정정)/.test(body)
      ) {
        if (tasks.length === 1 && due) {
          const prev = tasks[0];
          warnings.push('기한 변경 후보 ' + (prev.due || '미정') + ' → ' + due + ' · 원문을 확인하세요.');
          prev.task =
            prev.task
              .replace(datePattern, '')
              .replace(/^(까지|에|로)\s*/, '')
              .trim() || '변경 일정 확인';
          prev.due = due;
        } else {
          ambiguous = true;
          warnings.push('기한 변경 대상을 확인해 직접 정정하세요.');
        }
        continue;
      }
      if (
        !/회신|답변|보내|약속|제공|공유|요청|확인하기|까지|전달|송부|제출|발송|받기|검토하기|재연락|연락하기|협의하기|예정/.test(
          body,
        )
      )
        continue;
      const task = body
        .trim()
        .replace(/받고$/, '받기')
        .replace(/하고$/, '하기')
        .replace(/(?:그리고|[,，]|이후에)\s*$/, '')
        .trim();
      if (!task) continue;
      if (t && !due) warnings.push('과거 또는 유효하지 않은 날짜 ' + t + '은 기한에서 제외했습니다.');
      if (due && due.slice(0, 4) !== day.slice(0, 4) && !/^20\d\d/.test(t))
        warnings.push('연도 전환 · ' + due + ' 기한을 확인하세요.');
      if (task.length > 150) warnings.push('긴 조치 문구는 150자까지 반영했습니다.');
      tasks.push({ task: task.slice(0, 150), due });
    }
  }

  if (tasks.length > 8) warnings.push('한 면담에 조치는 8건까지 저장됩니다. 나머지는 별도 기록하세요.');
  return {
    note: memo.trim(),
    ambiguous,
    task: tasks[0]?.task || '',
    due: tasks[0]?.due || '',
    more: tasks.slice(1, 8),
    hint: warnings.join(' '),
  };
}
