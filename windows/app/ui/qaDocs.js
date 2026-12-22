import {extract, hash, hwpx, sheet, buyZip} from './files.js'
import {fields, readQuarter} from './assets/reader.js'
import {compareBody, templateBody} from './assets/control.js'
import {zipSync, unzipSync, strToU8, strFromU8} from './assets/vendor/fflate.js'

// Every fixture is synthetic. Save nothing outside the isolated self-test profile.
export async function qaDocs({test,go,until,fill,put,click,wait,state,sync,q}) {
 const original=state()
 const file=(name,data)=>new File([data],name)
 const archive=entries=>zipSync(Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,strToU8(v)])))
 const reject=async work=>{try{await work();return false}catch{return true}}
 const all=k=>[...document.querySelectorAll(k)]
 const text=async(name,b)=> (await extract(file(name,b))).lines.join('\n')
 const send=(sel,f)=>{const t=new DataTransfer();t.items.add(f);q(sel).files=t.files;q(sel).dispatchEvent(new Event('change',{bubbles:true}))}
 const pdf=file('등록 시험.pdf',await (await fetch('./assets/samples/B.pdf')).blob())
 const cases=async(group,list)=>{for(const [label,check] of list)await test(group,label,check)}
 try {
  const parsed=await extract(pdf)
  const docx=archive({'word/document.xml':'<document><t>첫째</t><t>둘째</t></document>'})
  const multi=archive({'xl/sharedStrings.xml':'<sst><si><t>합성문구</t></si></sst>','xl/worksheets/sheet1.xml':'<sheet><c r="D4" t="s"><v>0</v></c></sheet>','xl/worksheets/sheet2.xml':'<sheet><c r="B2"><v>125</v></c></sheet>'})
  const raw=await pdf.arrayBuffer()
  await cases(3,[
   ['PDF 원문 쪽과 발췌 연결',()=>parsed.lines.some(v=>v.includes('1쪽')&&v.includes('SAMPLE B'))],
   ['PDF 등록 원본 바이트 보존',async()=>await hash(Uint8Array.from(atob(parsed.raw),c=>c.charCodeAt(0)))===await hash(raw)],
   ['다른 이름 동일 원본 식별',async()=>(await extract(file('복사본.pdf',raw))).id===parsed.id],
   ['영문 PDF에서 4개 조건 추출',async()=>(await readQuarter(pdf,()=>{},1)).row.join() ==='B,2026Q3,30,18'],
   ['없는 PDF 2쪽 반영 방지',()=>reject(()=>readQuarter(pdf,()=>{},2))],
   ['내용 없는 PDF 거부',()=>reject(()=>extract(file('blank.pdf','')))],
   ['잘못된 이미지 형식 거부',()=>reject(()=>extract(file('invalid.jpg','TEXT')))],
   ['한글 텍스트 줄바꿈 유지',async()=>await text('test.TXT','문장 A\n문장 B')==='문장 A\n문장 B'],
   ['CSV 영문과 한글 혼용 추출',async()=> (await text('자료.csv','code,성명\nA,가상')).includes('A,가상')],
   ['공백뿐인 자료 거부',()=>reject(()=>extract(file('blank.txt','  \n ')))],
   ['미지원 확장자 거부',()=>reject(()=>extract(file('sample.bin','test')))],
   ['DOCX 원문 순서 보존',async()=> (await text('test.docx',docx)).includes('첫째 둘째')],
   ['손상된 XML 거부',()=>reject(()=>text('test.hwpx',archive({'Contents/section0.xml':'<test>'})))],
   ['한글 문서 특수기호 보존',async()=> (await text('업무.hwpx',await hwpx('검토',['회신 A & B <확인>']))).includes('A & B <확인>')],
   ['엑셀 공유 문자열의 원본 좌표',async()=> (await text('원본.xlsx',multi)).includes('D4 합성문구')],
   ['다중 시트 둘째 시트 보존',async()=> (await text('원본.xlsx',multi)).includes('sheet2.xml\nB2 125')],
   ['외부 참조 포함 엑셀 차단',()=>reject(()=>text('a.xlsx',archive({'xl/externalLinks/externalLink1.xml':'<link/>','xl/worksheets/sheet1.xml':'<sheet/>'})))],
   ['매크로 흔적이 있는 문서 차단',()=>reject(()=>text('a.docx',archive({'word/vbaProject.bin':'sample','word/document.xml':'<document><t>시험</t></document>'})))],
   ['발췌문 변경 시 식별값 분리',async()=> (await extract(file('a.txt','가상 A'))).id!==(await extract(file('a.txt','가상 B'))).id],
   ['PDF 미리보기 생성 확인',async()=>/^data:image\//.test((await readQuarter(pdf,()=>{},1)).preview)]
  ])

  const terms=['1234','2027-01-03','USD','2027-03-05'],body=templateBody(terms)
  const ok=t=>compareBody(terms,t).every(r=>r.ok)
  const sample=original.buy.at(-1),parts=unzipSync(await buyZip(sample))
  const doc=async k=>text(k+'.hwpx',parts[k+'.hwpx'])
  const contact='제출처 변경 시험 110',edit=structuredClone(sample)
  edit.sections[4]=contact
  const changed=unzipSync(await buyZip(edit))
  await cases(6,[
   ['구매 조건 자동 작성 후 본문 대조',()=>ok(body)],
   ['영문 제목 및 천 단위 구분',()=>ok('Quantity 1,234 units · Deadline 2027-1-3 · Currency usd · Delivery date 2027/3/5')],
   ['한글 연월일 표기 정규화',()=>ok(body.replace(terms[1],'2027년 1월 3일'))],
   ['수량 본문 오기재 탐지',()=>!ok(body.replace('1234','1243'))],
   ['마감일 차이 탐지',()=>!ok(body.replace(terms[1],'2027-01-04'))],
   ['통화 차이 탐지',()=>!ok(body.replace('USD','EUR'))],
   ['인도일 누락 탐지',()=>!ok(body.split(' · ').slice(0,-1).join(' · '))],
   ['중복 조건 중 서로 다른 수량 차단',()=>!ok(body+'\n수량 100개')],
   ['추진안에 구매 판본 인쇄',async()=> (await doc('구매계약 추진안')).includes(sample.id)],
   ['입찰안내서에 문서 조건 포함',async()=> (await doc('입찰안내서')).includes(sample.body)],
   ['변경 대비표에 정정 사유 포함',async()=> (await doc('신구조문대비표')).includes(sample.lines[2])],
   ['결재 요약의 검토 일정 유지',async()=> (await doc('결재 요약본')).includes(sample.sections[5])],
   ['대조표에 변경 수량과 원문 동시 보존',async()=>{const x=await text('표.xlsx',parts['조건대조표.xlsx']);return x.includes(sample.body)&&x.includes(sample.volume)}],
   ['검증목록의 문서별 해시 독립 비교',async()=>{const m=strFromU8(parts['검증목록.txt']);for(const [name,buf] of Object.entries(parts))if(!name.endsWith('txt')&&(!m.includes(name)||!m.includes(await hash(buf))))return false;return true}],
   ['문의처 수정본과 이전 안내서 분리',async()=> (await text('변경.hwpx',changed['입찰안내서.hwpx'])).includes(contact)&&!(await doc('입찰안내서')).includes(contact)]
  ])

  await go('team3')
  await until(()=>q('iframe')?.dataset.ready==='1')
  const load=async (editionIndex,label)=>{
   q('iframe').contentWindow.postMessage({type:'t3-load',batch:true,editionIndex},'*')
   await until(()=>q('#admin')?.textContent.includes(label))
   return JSON.parse(state().snapshot)
  }
  const a=await load(0,'원본 회신'),r=a.result
  const submit=async note=>{
   const start=state().reports.length
   const count=JSON.parse(state().snapshot).result.issues.length
   for(let i=0;i<count;i++){
    if(q('[data-k="who'+i+'"]'))put('who'+i,'합성 담당자')
    if(q('[data-k="due'+i+'"]'))put('due'+i,'2027-01-30')
    put('issue'+i,'원문 대조 대기 '+(i+1))
   }
   put('t3note',note);click('admin')
   await until(()=>state().reports.length>start)
   return state().reports.at(-1)
  }
  await cases(7,[
   ['회신 취합 기준분기 표시',()=>r.period.includes('26.7')&&r.period.includes('26.9')],
   ['회신 자료 12건 인수',()=>r.nSub===12&&r.status.length===12],
   ['제출 대상 중 미수신 없음',()=>r.nMiss===0&&r.nSub===r.nPlants],
   ['제출 기관별 행 중복 검산',()=>new Set(r.status.map(v=>v.plant)).size===12],
   ['제출 파일명 추적',()=>r.status.every(v=>v.file.endsWith('.xlsx'))],
   ['제출과 별개로 원본 경고 검출',()=>r.issues.length===4],
   ['원문 시트 누락과 불일치 구분',()=>r.issues.some(x=>x.msg.includes('시트'))&&r.issues.some(x=>x.msg.includes('다릅니다'))],
   ['경고별 원본 위치 보존',()=>r.issues.every(x=>x.where&&x.msg)],
   ['경고별 담당 기록칸 표시',()=>r.issues.every((_,i)=>q('[data-k="issue'+i+'"]'))],
   ['r61 실습 판본 보관',()=>a.source==='r61'&&a.engine.startsWith('r61.')]
  ])
  const first=await submit('최초 행정 검토 의견')
  await cases(7,[
   ['행정 결과를 시장보고서와 분리',()=>first.category==='admin'],
   ['행정 보고서 담당 의견 저장',()=>first.lines.includes('최초 행정 검토 의견')],
   ['전체 경고 위치의 보고서 반영',()=>r.issues.every(x=>first.lines.some(line=>line.includes(x.where)))],
   ['담당 기록 4건 한글 파일 반영',async()=>{const raw=await text('보고서.hwpx',await hwpx(first.title,first.lines));return [1,2,3,4].every(i=>raw.includes('원문 대조 대기 '+i))}]
  ])
  await go('team3');await until(()=>q('iframe')?.dataset.ready==='1');await wait(400)
  const b=await load(1,'1차 합성 정정')
  await cases(7,[
   ['1차 정정에서 누락 경고 해소',()=>b.result.issues.length===3&&!b.result.issues.some(x=>x.msg.includes('시트가 없어'))],
   ['1차 정정 후 이전 의견 자동 전용 방지',()=>q('[data-k="issue0"]').value!=='원문 대조 대기 1'],
   ['1차 정정 후 회신 건수 보존',()=>b.result.nSub===r.nSub]
  ])
  const c=await load(2,'2차 합성 정정')
  await test(7,'2차 정정 시 잔여 경고 0건',()=>c.result.issues.length===0&&!q('[data-k="issue0"]'))
  const second=await submit('정정 후 기록 보관')
  await test(7,'정정본은 별도 ID와 검토 기록 사용',()=>first.id!==second.id&&second.lines.includes('정정 후 기록 보관'))
  await test(7,'정정 후 최초 행정 문서 이력 불변',()=>JSON.stringify(first)===JSON.stringify(state().reports.find(x=>x.id===first.id)))

  await go('ledger');await until(()=>q('#register'))
  const reg=k=>'#register [name="'+k+'"]'
  const submitLedger=()=>q('#register button').click()
  const baseline=state().ledger4.length
  fill(reg('code'),'LAB88');fill(reg('period'),'2027Q1')
  fill(reg('opening'),'10');fill(reg('plan'),'50');fill(reg('actual'),'45');fill(reg('need'),'20')
  fill(reg('expected'),'100');fill(reg('claimed'),'115');fill(reg('note'),'대조 근거 확인')
  const balance=()=>q('#balance').textContent
  await cases(8,[
   ['기초와 계획 및 소요 잔액 검산',()=>balance().includes('40개')],
   ['확인 실적의 잔액 재계산',()=>balance().includes('35개')&&balance().includes('-5개')],
   ['청구 금액 차이 경고',()=>q('#costGap').textContent.includes('15원')&&q('#costGap').textContent.includes('재확인')],
   ['계획보다 큰 소요의 부족 표시',()=>{fill(reg('need'),'90');return balance().includes('부족')}],
   ['음수 기초 입력 차단',()=>{fill(reg('need'),'20');fill(reg('opening'),'-1');return !q(reg('opening')).checkValidity()}],
   ['잘못된 분기 입력 차단',()=>{fill(reg('opening'),'10');fill(reg('period'),'2027Q5');return !q(reg('period')).checkValidity()}],
   ['단위 불일치 시 저장 중지',()=>{fill(reg('period'),'2027Q1');fill(reg('unit'),'상자');return q('#register button').disabled}],
   ['구매 연결 시 기간 불일치 차단',()=>{fill(reg('unit'),'개');fill(reg('period'),'2027Q2');q(reg('link')).click();return q('#register button').disabled}],
   ['승인 수량 연결 후 수동 편집 제한',()=>{fill(reg('period'),'2027Q1');return q(reg('plan')).readOnly&&q(reg('plan')).value===String(sample.volume)}],
   ['연결 해제하면 이전 직접 계획 복구',()=>{q(reg('link')).click();return !q(reg('plan')).readOnly&&q(reg('plan')).value==='50'}],
   ['원본 위치 공백이면 직접 입력 보류',async()=>{fill(reg('originRow'),' ');submitLedger();await wait(60);return state().ledger4.length===baseline}]
  ])
  fill(reg('originRow'),'가상 원장 5행');submitLedger()
  await until(()=>state().ledger4.length===baseline+1&&q('#reuse'))
  await test(8,'별도 원장 신규 판본과 원문 위치 확인',()=>state().ledger4.at(-1).key==='LAB88-2027Q1'&&state().ledger4.at(-1).origin.includes('5행'))
  const paste=s=>{fill('#pasteBook',s);q('#compareBook').click();return q('#batchRows').textContent}
  const line='LAB77,2027Q2,10,20,25,10,100,100'
  await test(8,'복수 대장 51행 일괄 입력 차단',()=>paste(Array(51).fill(line).join('\n')).includes('50행'))
  await test(8,'동일 번호·분기 중복 행과 잘못된 수치 분리',()=>{
   const msg=paste([line,line,line.replace('LAB77','LAB66').replace(',20,',',x,'),line.replace('LAB77','LAB33')].join('\n'))
   return msg.includes('중복')&&msg.includes('형식')&&all('#batchRows input').length===2
  })
  await test(8,'일괄 대조 시 선택한 원장만 추가',async()=>{
   q('#batchRows input').click();q('#commitRows').click();await wait(120)
   return state().ledger4.length===baseline+2&&state().ledger4.at(-1).code==='LAB77'
  })

  const sampleLine='UNIT A PERIOD 2026Q3 COUNT 10 DAYS 7'
  await cases(9,[
   ['한글 팀 코드 및 분기 정규화',()=>fields('부서코드 나팀 분기 2026년 3분기 건수 25건 일수 5일')?.join()==='B,2026Q3,25,5'],
   ['영문 대체 표제와 소문자 정규화',()=>fields('department c quarter 2027-Q2 total 42 days 2')?.join()==='C,2027Q2,42,2'],
   ['동일 필드 두 번 판독 시 보류',()=>fields(sampleLine+' DAYS 4')===null],
   ['필수 건수 칸 누락 시 보류',()=>fields(sampleLine.replace('COUNT 10',''))===null],
   ['허용 자릿수 초과 건수 보류',()=>fields(sampleLine.replace('10','1234567'))===null],
   ['불명확한 부서코드 보류',()=>fields(sampleLine.replace('UNIT A','UNIT A1'))===null],
   ['구분 기호가 다른 양식 인식',()=>fields('UNIT:A|PERIOD:2026Q3|COUNT=10|DAYS：7')?.join()==='A,2026Q3,10,7']
  ])
  await go('scan');await until(()=>q('#saveMap'))
  const map=order=>{fill('#layout','C');fill('#mapOrder',order);q('#saveMap').click()}
  const before=state().scan5.length
  await test(9,'중복 표제의 열 배치 저장 차단',()=>{map('UNIT,UNIT,DAYS,COUNT');return !q('#mapState').textContent.includes('저장 완료')})
  const order='PERIOD,UNIT,DAYS,COUNT'
  map(order);await go('scan');await until(()=>q('#mapOrder'))
  await test(9,'재진입 후 사용자 열 순서 보존',()=>q('#layout').value==='C'&&q('#mapOrder').value===order)
  const book=async count=>file('배열.xlsx',await sheet([['A','B','라벨','값'],['','','PERIOD','2026Q3'],['','','UNIT','D'],['','','DAYS','3'],['','','COUNT',count]]))
  send('#read',await book(85));await until(()=>q('#apply'))
  await test(9,'C열 항목과 D열의 실제 값 연결',()=>q('#image').textContent.includes('D5')&&q('#cells').textContent.includes('85'))
  await test(9,'건수 급변 시 재확인 요구',()=>!!q('#checkFlag'))
  q('#cells input[value="2"]').click()
  if(q('#checkFlag'))q('#checkFlag').click()
  fill('#gold','D,2026Q3,84,3')
  await test(9,'정답과 다른 건수의 반영 차단',async()=>{q('#apply').click();await wait(80);return state().scan5.length===before&&q('#progress').textContent.includes('중지')})
  fill('#gold','D,2026Q3,85,3');q('#apply').click();await until(()=>state().scan5.length===before+1)
  const last=state().scan5.at(-1)
  await test(9,'엑셀 선택 건수 수정과 다른 필드 보존',()=>last.row[2]==='85'&&[0,1,3].every(i=>last.row[i]===last.before[i]))
  await test(9,'대조 완료한 정답 표본의 오인식 건수 검산',()=>last.evaluation.wrong.length===0&&last.evaluation.selectedWrong.length===0)
  send('#read',await book('invalid'));await until(()=>q('#manualConfirm'))
  await test(9,'판독 실패 수동 보완 시 근거 없는 정정 금지',async()=>{
   ;['D','2026Q3','85','3'].forEach((x,i)=>fill('[data-manual="'+i+'"]',x))
   q('#manualConfirm').click();await wait(60);return state().scan5.length===before+1
  })
  fill('#layout','A');fill('#mapOrder','UNIT,PERIOD,COUNT,DAYS');q('#saveMap').click()
 }finally{
  await go('home');await sync(original)
 }
}
