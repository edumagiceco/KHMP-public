// Test-only browser port of v1.0 tests/run_tests.js. Downloads remain in memory.
// The I/O adapter replaces Playwright and Node Buffer/CFB plumbing only.
;(function(){
 const cases=[],errs=[],reqs=[]
 const report=error=>parent.postMessage({type:'qa-original',cases,error},'*')
 window.addEventListener('error',e=>errs.push(e.message||'runtime error'))
 window.addEventListener('unhandledrejection',e=>errs.push(String(e.reason)))
 document.addEventListener('securitypolicyviolation',e=>{if(/^https?:/.test(e.blockedURI))reqs.push(e.blockedURI)})
 const realError=console.error.bind(console)
 console.error=(...args)=>{errs.push(args.join(' '));realError(...args)}
 const must=(ok,msg)=>{if(!ok)throw Error(msg||'assertion failed')}
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 const until=async(fn,arg,{timeout=16000}={})=>{
  const start=Date.now()
  while(!fn(arg)){if(Date.now()-start>timeout)throw Error('시간 초과 '+String(fn).slice(0,140)+' / '+$('status').textContent.slice(0,100));await wait(50)}
 }
 const q=k=>document.querySelector(k)
 const page={
  click:async k=>q(k).click(),fill:async(k,v)=>q(k).value=v,
  dispatchEvent:async(k,t)=>q(k).dispatchEvent(new Event(t,{bubbles:true})),
  evaluate:async(fn,arg)=>fn(arg),$eval:async(k,fn)=>fn(q(k)),$$eval:async(k,fn)=>fn(Array.from(document.querySelectorAll(k))),
  waitForTimeout:wait,waitForFunction:until,waitForSelector:k=>until(()=>q(k)),
  setInputFiles:async(k,list)=>{
   const dt=new DataTransfer()
   for(const bytes of Array.isArray(list)?list:[list])dt.items.add(new File([bytes],bytes.name))
   q(k).files=dt.files
   q(k).dispatchEvent(new Event('change',{bubbles:true}))
  }
 }
 const check=async(label,f)=>{
  const result={label,pass:false,detail:''},start=performance.now()
  try{result.detail=String(await f()||'');result.pass=true}catch(e){result.detail=String(e.message||e).slice(0,350)}
  result.ms=Math.round(performance.now()-start);cases.push(result)
 }
 const samples=Object.fromEntries(Object.entries(__ORIGINAL_SAMPLES__).map(([name,b])=>[name,Object.assign(b64dec(b),{name})]))
 const compareBytes=(a,b)=>Number(a.length!==b.length||a.some((v,i)=>v!==b[i]))
 const zipParts=bytes=>{
  const c=XLSX.CFB.read(bytes,{type:'array'}),o={}
  c.FullPaths.forEach((n,i)=>{const f=c.FileIndex[i];if(f.type===2)o[n.replace(/^Root Entry\//,'')]=new Uint8Array(f.content)})
  return o
 }
 const statusText=()=>$('status').textContent
 const openXlsx=async b=>{await page.setInputFiles('#fileIn',b);await until(()=>/불러왔습니다|실패/.test(statusText()));return statusText()}
 const importDocs=async list=>{
  $('msgBody').replaceChildren()
  await page.setInputFiles('#srcIn',list)
  await until(()=>$('impApply')||/실패/.test(statusText()))
  return $('msgBody').innerText
 }
 const emit=download
 async function capture(sel){
  let payload
  download=(name,data)=>{payload={name,data}}
  try{
   await page.click(sel);await until(()=>payload)
   const {name,data}=payload
   return {name,path:Object.assign(new Uint8Array(await new Blob([data]).arrayBuffer()),{name})}
  }finally{download=emit}
 }
 const launch=async()=>{
  await until(()=>S.wb&&S.units.length>0&&$('pages').querySelector('svg'))
  const demo={status:statusText(),pages:q('#pages').querySelectorAll('svg').length}
  let stash=null
  async function resetPage(){
   if(!stash&&cases.length>0)stash={...S}
   S.dirty=false
   document.body.classList.remove('loaded')
   $('status').textContent=''
  }
  async function restoreDemo(){
   await resetPage()
   loadXlsxBytes(window.CP_DEMO.name,b64dec(window.CP_DEMO.b64),true)
   await until(()=>document.body.classList.contains('loaded'))
   must(demo.pages>=3&&/데모 화면/.test(demo.status),'초기 데모 열기 실패')
  }
  async function restorePage(){
   Object.assign(S,stash);stash=null;S.dirty=false
   syncOptsToUI();afterChange(false)
  }
  const download=capture
  // ---------- 1. 열기
  await resetPage();
  await check('본체가 오류 없이 열리고 버전이 보인다', async () => { const v = await page.$eval('#ver', (e) => e.textContent); must(/v\d+\.\d+/.test(v), '버전 표시 없음'); return v; });
  let st;
  await check('가상 주기계획 엑셀을 열면 수식 계산값이 저장값과 모두 일치한다', async () => { st = await openXlsx(samples['sample_cycle_plan.xlsx']); const m = /수식 (\d+)개 중 (\d+)개/.exec(st); must(m, st); must(+m[1] > 1000 && m[1] === m[2], st); return m[1] + '개'; });
  await check('호기·주기·정비 구간을 읽는다', async () => { const r = await page.evaluate(() => { const u = window.__CPAPP.units; return { n: u.length, cyc: u.reduce((a, x) => a + x.cycles.length, 0), oh: u.reduce((a, x) => a + x.outages.length, 0) }; }); must(r.n >= 30 && r.cyc > 100 && r.oh > 80, JSON.stringify(r)); return `호기 ${r.n} · 주기 ${r.cyc} · 정비 ${r.oh}`; });
  await check('O/H 주기 그래프가 연도별 쪽으로 그려진다', async () => { const n = await page.$$eval('#pages svg', (e) => e.length), rects = await page.$$eval('#pages svg rect', (e) => e.length); must(n >= 3 && rects > 100, `쪽 ${n}, 막대 ${rects}`); return `${n}쪽`; });
  await check('입력 자료 이상 검토가 오류 0건으로 끝난다', async () => { await page.click('.tab[data-tab="check"]'); const t = await page.$eval('#checks', (e) => e.innerText); const m = /입력 자료 이상 검토[^\n]*오류 (\d+) · 주의 (\d+)/.exec(t); must(m, '검토 구역 없음'); must(m[1] === '0', '오류 ' + m[1]); return `오류 0 · 주의 ${m[2]}`; });
  await check('입력 데이터 탭에 시트와 표가 보인다', async () => { await page.click('.tab[data-tab="data"]'); const tabs = await page.$$eval('#sheetTabs button, #sheetTabs .st', (e) => e.length), cells = await page.$$eval('#gridWrap td', (e) => e.length); must(tabs >= 7 && cells > 200, `시트 ${tabs}, 칸 ${cells}`); return `시트 ${tabs}개`; });

  // ---------- 3-0. 그래프에서 정비 일정 수동 조정
  await check('그래프의 정비 막대를 눌러 일정을 7일 늦추면 이력에 남고, 되돌리면 원래대로 돌아온다', async () => {
    await page.click('.tab[data-tab="graph"]');
    const pick = await page.evaluate(() => { const S = window.__CPAPP; for (const u of S.units) for (const o of u.outages) if (o.a > S.opts.base + 400 && o.b - o.a < 120) return { sheet: u.sheet, col: o.col, a: o.a, key: u.key, cyc: o.cyc }; });
    must(pick, '고를 정비가 없음');
    await page.evaluate((p) => { const el = [...document.querySelectorAll('#pages [data-sheet][data-col]')].find((e) => e.getAttribute('data-sheet') === p.sheet && +e.getAttribute('data-col') === p.col); el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }, pick);
    await page.waitForFunction(() => document.getElementById('dlg').style.display === 'flex', null, { timeout: 5000 });
    await page.fill('#edMove', '7'); await page.dispatchEvent('#edMove', 'input'); await page.fill('#edMemo', '점검용 이동'); await page.click('#edApply'); await page.waitForTimeout(400);
    const r = await page.evaluate((p) => { const S = window.__CPAPP, u = S.units.find((x) => x.key === p.key), o = u.outages.find((x) => x.cyc === p.cyc); return { a: o.a, n: S.log.length, memo: S.log.length ? S.log[S.log.length - 1].memo : '' }; }, pick);
    must(r.a === pick.a + 7 && r.n === 1, JSON.stringify(r)); must(/점검용 이동/.test(r.memo), '사유가 이력에 없음');
    await page.click('#btnUndo'); await page.waitForTimeout(400);
    const r2 = await page.evaluate((p) => { const S = window.__CPAPP, u = S.units.find((x) => x.key === p.key), o = u.outages.find((x) => x.cyc === p.cyc); return { a: o.a, n: S.log.length }; }, pick);
    must(r2.a === pick.a && r2.n === 0, JSON.stringify(r2)); return `${pick.key} C-${pick.cyc}`;
  });
  await check('PI 연소도 갱신: 고른 파일의 PI 시트만 바꾸고 나머지는 그대로 둔다', async () => { const b0 = await page.evaluate(() => JSON.stringify(window.__CPAPP.units.map((u) => u.outages.map((o) => [o.a, o.b])))); await page.setInputFiles('#piIn', samples['sample_cycle_plan.xlsx']); await page.waitForFunction(() => /PI/.test(document.getElementById('status').textContent)&&!document.getElementById('status').textContent.includes('읽는 중'), null, { timeout: 15000 }); const b1 = await page.evaluate(() => JSON.stringify(window.__CPAPP.units.map((u) => u.outages.map((o) => [o.a, o.b])))); must(b0 === b1, '같은 PI 값인데 일정이 달라짐'); const t = (await statusText()).slice(0, 60); await page.click('#msgClose', { timeout: 3000 }).catch(() => { }); if (!(await page.$eval('#btnUndo', (e) => e.disabled))) { await page.click('#btnUndo'); await page.waitForTimeout(300); } return t; });

  // ---------- 2. 변경 없이 내보내기 = 원본과 같은 파일
  await check('아무것도 바꾸지 않고 엑셀로 내보내면 파일 안 구성 요소가 전부 원본과 같다', async () => { const d = await download('#btnXlsx', 'nochange.xlsx'); const a = zipParts(samples['sample_cycle_plan.xlsx']), b = zipParts(d.path); const diff = Object.keys(a).filter((k) => !b[k] || compareBytes(a[k], b[k]) !== 0); must(diff.length === 0 && Object.keys(b).length === Object.keys(a).length, '다른 부분: ' + diff.join(', ')); return `구성 요소 ${Object.keys(a).length}개 동일`; });

  // ---------- 3. 외부 문서 읽기
  let dlg;
  await check('계획예방정비 계획 및 실적 PDF를 읽는다', async () => { dlg = await importDocs([samples['sample_oh_plan.pdf']]); const m = /호기별 (\d+)건, 5년 계획 (\d+)건/.exec(dlg); must(m && +m[1] > 0 && +m[2] > 0, dlg.slice(0, 120)); await page.click('#msgClose'); return `호기별 ${m[1]}건 · 5년 계획 ${m[2]}건`; });
  await check('후속주기계획 PDF(연소도 표)를 읽는다', async () => { dlg = await importDocs([samples['sample_followup_plan.pdf']]); const m = /후속주기계획: (\S+), (\d+)개 주기/.exec(dlg); must(m && +m[2] > 0, dlg.slice(0, 120)); await page.click('#msgClose'); return `${m[1]} ${m[2]}개 주기`; });
  await check('중장기 계획예방정비 엑셀을 읽는다', async () => { dlg = await importDocs([samples['sample_longterm_oh.xlsx']]); const m = /정비 일정 (\d+)건/.exec(dlg); must(m && +m[1] > 0, dlg.slice(0, 120)); await page.click('#msgClose'); return `${m[1]}건`; });
  await check('세 문서를 함께 넣으면 비교 표와 자료 이상 검토가 나온다', async () => { dlg = await importDocs([samples['sample_oh_plan.pdf'], samples['sample_followup_plan.pdf'], samples['sample_longterm_oh.xlsx']]); must(/자료 이상 검토 — 오류 \d+건, 주의 \d+건/.test(dlg), '이상 검토 없음'); must(/정비 일정 \(정지일자 ~ 기동일자\)/.test(dlg) && /주기 조건 \(후속주기계획\)/.test(dlg), '비교 표 없음'); const n = await page.$$eval('#msgBody input[type=checkbox]:checked', (e) => e.length); must(n > 5, '선택된 항목 ' + n); return `기본 선택 ${n}건`; });
  await check('정지일자 차이가 60일을 넘는 항목은 기본 선택에서 빠진다', async () => { must(/정지일자 차이가 60일을 넘는 항목/.test(dlg), '안내 문구 없음'); const r = await page.$$eval('#msgBody tr', (rows) => rows.map((r) => { const td = [...r.querySelectorAll('td')].map((x) => x.innerText.trim()), c = r.querySelector('input[type=checkbox]'); const m = td.length >= 7 && /^([+-]\d+)일$/.exec(td[5]); return m && c ? { d: Math.abs(+m[1]), on: c.checked } : null; }).filter(Boolean)); const big = r.filter((x) => x.d > 60); must(big.length > 0, '60일 넘는 항목이 샘플에 없음'); must(big.every((x) => !x.on), JSON.stringify(big)); return `${big.length}건 제외 / 차이 있는 항목 ${r.length}건`; });

  // ---------- 4. 반영·이력·되돌리기
  await page.fill('#optRev', 'R00 / 가상'); await page.dispatchEvent('#optRev', 'change');
  let before;
  await check('선택 항목 반영 → 변경 이력에 기록된다', async () => { before = await page.evaluate(() => JSON.stringify(window.__CPAPP.units.map((u) => u.outages.map((o) => [o.a, o.b])))); await page.click('#impApply'); await page.waitForFunction(() => /반영했습니다/.test(document.getElementById('status').textContent), null, { timeout: 20000 }); st = await statusText(); const n = await page.evaluate(() => window.__CPAPP.log.filter((l) => l.kind !== 'rev').length); must(n > 5, '이력 ' + n); return st.split('·')[0].trim() + ` · 이력 ${n}건`; });
  await check('반영하면 정비 일정이 실제로 바뀌고 그래프가 다시 그려진다', async () => { const after = await page.evaluate(() => JSON.stringify(window.__CPAPP.units.map((u) => u.outages.map((o) => [o.a, o.b])))); must(after !== before, '일정이 그대로임'); const n = await page.$$eval('#pages svg', (e) => e.length); must(n >= 3, '그래프 없음'); });
  await check('되돌리기 한 번에 직전 변경이 취소된다', async () => { const n0 = await page.evaluate(() => window.__CPAPP.log.length); must(!(await page.$eval('#btnUndo', (e) => e.disabled)), '되돌리기 버튼 꺼짐'); await page.click('#btnUndo'); await page.waitForTimeout(400); const n1 = await page.evaluate(() => window.__CPAPP.log.length); must(n1 < n0, `${n0} → ${n1}`); const now = await page.evaluate(() => JSON.stringify(window.__CPAPP.units.map((u) => u.outages.map((o) => [o.a, o.b])))); must(now === before, '일정이 반영 전으로 돌아가지 않음'); return `이력 ${n0} → ${n1}`; });
  // 다시 반영해 둠 (이후 점검용)
  await importDocs([samples['sample_oh_plan.pdf'], samples['sample_followup_plan.pdf'], samples['sample_longterm_oh.xlsx']]); await page.click('#impApply'); await page.waitForFunction(() => /반영했습니다/.test(document.getElementById('status').textContent), null, { timeout: 20000 });
  await check('변경 이력을 CSV로 내려받는다', async () => { await page.click('.tab[data-tab="log"]'); const d = await download('#btnLogCsv', 'log.csv'); const t = new TextDecoder().decode(d.path); must(t.split('\n').length > 5 && /호기/.test(t), 'CSV 내용 없음'); return `${t.trim().split('\n').length - 1}줄`; });

  // ---------- 5. 개정 변경사항
  await page.fill('#optRev', 'R01 / 가상'); await page.dispatchEvent('#optRev', 'change');
  await check('개정 표기를 바꾸면 변경 이력에 개정 구분 줄이 생긴다', async () => { const t = await page.$$eval('tr.revmark', (e) => e.map((x) => x.innerText)); must(t.some((x) => /R00 \/ 가상 → R01 \/ 가상/.test(x)), JSON.stringify(t)); });
  await check('개정 변경사항 창에 구간별 변경 표가 나온다', async () => { await page.click('#btnRevDiff'); await page.waitForSelector('#revPreview table'); const n = await page.$$eval('#revPreview table tbody tr', (e) => e.length); must(n > 5, '줄 수 ' + n); return `${n}줄`; });
  await check('개정 변경사항을 엑셀로 내려받는다', async () => { const d = await download('#revXlsx', 'rev.xlsx'); const wb = XLSX.read(d.path,{type:'array'}), rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }); must(rows.length > 8, '줄 수 ' + rows.length); must(JSON.stringify(rows).includes('R01 / 가상'), '개정 표기 없음'); return d.name; });
  await check('개정 변경사항 인쇄(PDF)용 화면이 채워진다', async () => { await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; }); await page.click('#revPdf'); await page.waitForFunction(() => window.__printed > 0, null, { timeout: 5000 }); const t = await page.$eval('#p-revdiff', (e) => e.innerText); must(/개정 변경사항 — R00 \/ 가상 → R01 \/ 가상/.test(t) && t.length > 300, '내용 부족'); await page.click('#msgClose').catch(() => { }); });

  // ---------- 6. 엑셀로 내보내기 (원본 유지)
  let exp;
  await check('엑셀로 내보내기: 바뀐 시트만 달라지고 나머지 구성 요소는 원본과 같다', async () => { exp = await download('#btnXlsx', 'export.xlsx'); const a = zipParts(samples['sample_cycle_plan.xlsx']), b = zipParts(exp.path); const diff = Object.keys(a).filter((k) => !b[k] || compareBytes(a[k], b[k]) !== 0); must(diff.length > 0, '바뀐 것이 없음'); const other = diff.filter((k) => !/^xl\/worksheets\/sheet\d+\.xml$/.test(k) && !/calcChain|styles\.xml|workbook\.xml\.rels|Content_Types/.test(k)); must(other.length === 0, '예상 밖 변경: ' + other.join(', ')); must(/_반영_\d{8}_\d{4}\.xlsx$/.test(exp.name), exp.name); return `바뀐 시트 ${diff.filter((k) => /sheet\d+\.xml/.test(k)).length}개 / 전체 ${Object.keys(a).length}개`; });
  await check('내보낸 엑셀을 다시 열면 수식이 모두 맞고 반영한 값이 들어 있다', async () => { const cur = await page.evaluate(() => JSON.stringify(window.__CPAPP.units.map((u) => u.outages.map((o) => [o.a, o.b])))); await resetPage(); st = await openXlsx(exp.path); const m = /수식 (\d+)개 중 (\d+)개/.exec(st); must(m && m[1] === m[2], st); const re = await page.evaluate(() => JSON.stringify(window.__CPAPP.units.map((u) => u.outages.map((o) => [o.a, o.b])))); must(re === cur, '다시 연 일정이 화면 일정과 다름'); await restorePage(); return m[1] + '개 일치'; });
  await check('매크로가 든 파일(.xlsm)도 매크로 부분을 바이트 그대로 둔다', async () => {
    const c = XLSX.CFB.read(samples['sample_cycle_plan.xlsx'], { type: 'array' }); const fake = new Uint8Array(4096); for (let i = 0; i < fake.length; i++) fake[i] = (i * 37 + 11) & 255;
    XLSX.CFB.utils.cfb_add(c, '/xl/vbaProject.bin', fake); const src=Object.assign(new Uint8Array(XLSX.CFB.write(c,{fileType:'zip',type:'array'})),{name:'with_macro.xlsm'});
    await resetPage(); await openXlsx(src); await importDocs([samples['sample_oh_plan.pdf']]); await page.click('#impApply'); await page.waitForFunction(() => /반영했습니다/.test(document.getElementById('status').textContent));
    const d = await download('#btnXlsx', 'macro_out.xlsm'); const b = zipParts(d.path); await restorePage();
    must(/\.xlsm$/.test(d.name), d.name); must(b['xl/vbaProject.bin'] && compareBytes(b['xl/vbaProject.bin'], fake) === 0, '매크로 부분이 달라짐'); return '시험용 4KB 덩어리로 확인 (실제 VBA 아님)';
  });

  // ---------- 7. 작업파일
  await check('작업파일(.json) 저장 → 다시 열기: 이력·개정 표기가 그대로다', async () => { const n0 = await page.evaluate(() => window.__CPAPP.log.length); const d = await download('#btnSave', 'work.json'); const j = JSON.parse(new TextDecoder().decode(d.path)); must(j.app === 'cycleplan' && j.orig && j.orig.b64, '원본 엑셀이 작업파일에 없음'); await resetPage(); await page.setInputFiles('#fileIn', d.path); await page.waitForFunction(() => document.body.classList.contains('loaded'), null, { timeout: 20000 }); const r = await page.evaluate(() => ({ n: window.__CPAPP.log.length, rev: document.getElementById('optRev').value })); must(r.n === n0 && r.rev === 'R01 / 가상', JSON.stringify(r)); const e2 = await download('#btnXlsx', 'from_json.xlsx'); must(e2.path.length > 50000, '내보내기 실패'); await restorePage(); return `이력 ${n0}건`; });

  // ---------- 8. 포화도 전망 연계
  await check('포화도 전망 연계 파일: 머리글·호기 이름·날짜·다발 수 형식이 맞다', async () => { const d = await download('#btnLink', 'link.xlsx'); const wb = XLSX.read(d.path,{type:'array'}); must(wb.SheetNames[0] === '주기계획', wb.SheetNames.join()); const rows = XLSX.utils.sheet_to_json(wb.Sheets['주기계획'], { header: 1 }); must(JSON.stringify(rows[0]) === JSON.stringify(['호기', '주기 (차수)', 'OH 시작일', 'OH 종료일', '신연료 장전 (다발)', '방출일', '신연료 인수 시작', '신연료 인수 종료', '비고']), '머리글 다름'); const body = rows.slice(1); must(body.length > 40, '줄 수 ' + body.length); for (const r of body) { must(/^[가-힣]+#\d$/.test(r[0]), '호기 ' + r[0]); must(Number.isInteger(r[1]) && r[1] > 0, '주기 ' + r[1]); must(/^\d{4}-\d{2}-\d{2}$/.test(r[2]) && /^\d{4}-\d{2}-\d{2}$/.test(r[3]) && r[2] <= r[3], '날짜 ' + r[2] + '~' + r[3]); must(r[4] > 0 && r[4] < 300, '다발 ' + r[4]); } return `정비 ${body.length}건`; });
  await check('연계 파일의 정비 구간이 화면의 일정과 같다', async () => { const a = await page.evaluate(() => window.__CPLINK().rows.map((r) => r.slice(0, 4).join('|'))), b = await page.evaluate(() => { const E = window.CP || window.E; const o = []; window.__CPAPP.units.forEach((u) => u.outages.forEach((x) => o.push(u.plant + '#' + u.no + '|' + x.cyc))); return o; }); must(a.every((k) => b.includes(k.split('|').slice(0, 2).join('|'))), '화면에 없는 정비가 있음'); });

  // ---------- 9. 데모 파일
  await check('데모 파일은 더블클릭만으로 가상 자료 결과가 열린다', async () => { await restoreDemo(); await page.waitForFunction(() => document.body.classList.contains('loaded'), null, { timeout: 30000 }); st = await statusText(); const n = await page.$$eval('#pages svg', (e) => e.length); await restorePage(); must(/데모 화면/.test(st) && n >= 3, st); return `${n}쪽`; });

  // ---------- 11. 폐쇄망 요건
  await check('전 과정에서 외부 접속이 한 건도 없다 (폐쇄망 요건)', async () => { must(!performance.getEntriesByType('resource').some(x=>/^https?:/.test(x.name)) && reqs.length===0, reqs.slice(0, 3).join(', ')); });
  await check('전 과정에서 화면 오류(콘솔·스크립트)가 없다', async () => { must(errs.length === 0, errs.slice(0, 3).join(' / ')); });

  S.dirty=false
  report()
 }
 document.addEventListener('DOMContentLoaded',()=>launch().catch(e=>{S.dirty=false;report(String(e.message||e).slice(0,200))}))
})()
