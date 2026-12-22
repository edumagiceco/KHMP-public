import {compareFields,monthClose} from './suite.js'
import {templateBody} from './assets/control.js'
import {fields,readQuarter} from './assets/reader.js'
import {extract,hash} from './files.js'
export async function qaMore({test,go,until,put,click,state,sync,q}){
 const old=state(),ui=k=>q('[data-k="'+k+'"]')
 const run=async(g,cases)=>{for(const [label,fn] of cases)await test(g,label,fn)}
 const reject=fn=>{try{fn();return false}catch{return true}}
 const invalid=patch=>{
  const before=office('read')
  return reject(()=>office('write',JSON.stringify({...old,...patch})))&&office('read')===before
 }
 const work=office('package',{key:'QA',note:'합성'})
 try{
  await go('settings')
  await run(1,[
   ['저장한 이름 기본 입력값',()=>ui('user').value===old.user],
   ['소속과 상단 표시 일관성',()=>ui('team').value===old.team&&q('header').innerText.includes(old.team)],
   ['기존 환경에 원본 보관과 복원 동시 제공',()=>!!q('[data-op=archive]')&&!!q('[data-op=unarchive]')],
   ['소속 변경 후 업무 보존',async()=>{put('team','실증부서QA');click('profile');await until(()=>q('.counts'));return state().team==='실증부서QA'&&state().jobs.length===old.jobs.length}]
  ])
  await sync(old)
  await run(2,[
   ['미지원 저장 스키마 거부',()=>invalid({schema:-1})],
   ['대장 자료형 오류 시 무변경',()=>invalid({ledger4:{}})],
   ['배열 형태의 초안 복원 방지',()=>invalid({draft:[]})],
   ['구매 판본의 필수 표 누락 차단',()=>invalid({buy:[{id:'X',lines:[],sections:[]}]})],
   ['보고서 문단 문자열을 목록으로 오인하지 않음',()=>invalid({reports:[{id:'R',title:'검토',lines:'문단'}]})],
   ['본문 없는 자료 목록 저장 차단',()=>invalid({docs:[{id:'X',name:'합성'}]})],
   ['면담일 없는 기록 저장 차단',()=>invalid({people:[{name:'홍길동',id:'QA'}]})],
   ['판독 결과의 판본 번호 누락 시 무변경',()=>invalid({scan5:[{row:[]}]})],
   ['없는 복원 시점 요청 시 현재 상태 보존',()=>{const first=office('read');return reject(()=>office('undo','없는 백업'))&&office('read')===first}],
   ['백업 원본 식별값 전수 대조',async()=>{
    const bundle=JSON.parse(JSON.parse(office('backup')).body)
    if(!bundle.docs.length||bundle.docs.length!==old.docs.length)return false
    for(const d of bundle.docs)if(await hash(Uint8Array.from(atob(d.raw),c=>c.charCodeAt(0)))!==d.id)return false
    return true
   }]
  ])
  const pdf=new File([await(await fetch('./assets/samples/B.pdf')).blob()],'오프라인.PDF')
  await run(3,[
   ['PDF 진행 알림의 파일명과 쪽 범위',async()=>{const events=[];await extract(pdf,v=>events.push(v));return events.some(v=>v.includes(pdf.name)&&v.includes('1 / 1'))}],
   ['문자형 PDF 원문 직접 대조',async()=>(await readQuarter(pdf,()=>{},1)).mode==='PDF'],
   ['기간이 두 개면 수치가 같아도 보류',()=>fields('UNIT B PERIOD 2027Q2 QUARTER 2027Q2 COUNT 18 DAYS 4')===null],
   ['음수 일수의 임의 양수 전환 금지',()=>fields('UNIT B PERIOD 2027Q2 COUNT 18 DAYS -4')===null],
   ['판독한 영값 보존',()=>fields('UNIT D PERIOD 2027Q1 COUNT 0 DAYS 0')?.join()==='D,2027Q1,0,0']
  ])
  const a=['187','2027-01-23','USD','2027-05-21']
  const body=templateBody(a),cmp=t=>compareFields(a,t)
  await run(7,[
   ['외부 대조 항목 순서',()=>cmp(body).map(x=>x.name).join()==='수량,마감일,통화,인도일'],
   ['기대 조건과 실제 포착값 대응',()=>cmp(body).every((x,i)=>x.expected===a[i]&&x.found.length===1&&x.found[0]===a[i])],
   ['표기 순서를 바꿔도 조건별 일치',()=>cmp(body.split(' · ').reverse().join('\n')).every(x=>x.status==='일치')],
   ['조건 전무 시 누락 4건',()=>cmp('합성 문서').filter(x=>x.status==='누락').length===4],
   ['수량만 다른 문서의 변경 필드 격리',()=>cmp(body.replace('187','172')).map(x=>x.status).join()==='변경,일치,일치,일치'],
   ['누락된 마감일과 인도일 혼동 방지',()=>cmp(body.split(' · ').filter(s=>!s.includes('마감일')).join(' · '))[1].status==='누락'],
   ['본문에서 두 통화 혼재 검출',()=>cmp(body+'\n통화 EUR')[2].status==='혼재'],
   ['다른 인도일에 대한 발견값 보존',()=>cmp(body.replace('2027-05-21','2027-05-29'))[3].found.join()==='2027-05-29'],
   ['동일 조건 반복 인용은 충돌 아님',()=>cmp(body+'\n'+body).every(x=>x.status==='일치')],
   ['추가 수량과 기존 수량 동시 표시',()=>{const v=cmp(body+'\n수량 199개')[0];return v.status==='혼재'&&v.found.includes('187')&&v.found.includes('199')}]
  ])
  await go('team3')
  await until(()=>q('iframe')?.dataset.ready==='1')
  if(!ui('issue0'))q('iframe').contentWindow.postMessage({type:'t3-load',batch:true,editionIndex:0},'*')
  await until(()=>ui('issue0')&&JSON.parse(state().snapshot).result.issues.length===4)
  for(let i=0;i<4;i++){
   put('who'+i,'시험 담당 '+(i+1));put('due'+i,'2027-03-0'+(i+1))
   put('status'+i,'요청');put('issue'+i,'자료 대조 요청 '+(i+1))
  }
  put('adminSeries','행정-독립시험');put('adminPeriod','2026Q3');put('t3note','다음 기한에 재확인')
  const start=state().reports.length
  click('admin');await until(()=>state().reports.length>start)
  const report=state().reports.at(-1)
  await run(8,[
   ['행정 업무번호와 분기 동시 보존',()=>report.series==='행정-독립시험'&&report.period==='2026Q3'],
   ['경고별 담당자 구분',()=>report.tasks.length===4&&report.tasks.every((t,i)=>t.who==='시험 담당 '+(i+1))],
   ['서로 다른 기한과 담당의 원문 연결',()=>report.tasks.every((t,i)=>t.due==='2027-03-0'+(i+1)&&report.lines.some(line=>line.includes(t.due)&&line.includes(t.who)))],
   ['요청 기록을 완료로 승격하지 않음',()=>report.tasks.every(t=>t.stage==='요청')],
   ['별도 행정 업무 등록 후 이전 업무 불변',()=>old.reports.filter(x=>x.category==='admin').length>0&&old.reports.filter(x=>x.category==='admin').every(x=>JSON.stringify(x)===JSON.stringify(state().reports.find(y=>y.id===x.id)))]
  ])
  await sync(old)
  const period='2027Q1'
  const row=(code,rev,actual,p=period)=>({code,rev,actual,key:code+'-'+p,period:p,origin:'합성 원본 행 '+code,plan:100})
  const job=d=>({id:'L-'+d.code+'-'+d.rev,kind:'대장',owner:'A',key:d.key+' V'+d.rev,stage:'종결',data:d,parent:'',votes:[{by:'B',ok:true}],reviewers:['B'],issues:[],events:[{action:'종결',rev:d.rev}]})
  const a1=row('A1',1,12),a2=row('A1',2,17),b1=row('B1',1,13),c1=row('C1',1,22,'2027Q2')
  const close=(ledger4,jobs=[])=>monthClose({ledger4,jobs,user:'A'},period)
  await run(9,[
   ['대장 없는 기간 마감 금지',()=>!close([]).ready],
   ['다른 분기만 있으면 합산 대상 없음',()=>close([c1]).rows.length===0&&close([c1]).total===0],
   ['동일 코드 최신 판본만 집계',()=>close([a1,a2]).rows.length===1&&close([a1,a2]).total===17],
   ['검토 대기 중인 원장별 건수',()=>close([a1,b1]).open===2],
   ['미종결 원장의 실적 합산과 마감 분리',()=>{const x=close([a1,b1],[job(b1)]);return x.total===25&&x.open===1&&!x.ready}],
   ['대상 원장 전체 종결 후 마감 가능',()=>{const x=close([a1,a2,b1,c1],[job(a2),job(b1)]);return x.total===30&&x.ready&&x.open===0}],
   ['이전 판본의 종결로 새 원장 마감 불가',()=>close([a1,a2],[job(a1)]).open===1],
   ['다른 작성자의 종결을 마감에서 제외',()=>close([b1],[{...job(b1),owner:'C'}]).open===1],
   ['원본 위치 없는 종결 원장은 마감 보류',()=>{const m={...a1,origin:''};return close([m],[job(m)]).open===1}],
   ['반려 대장 마감 차단',()=>!close([b1],[{...job(b1),stage:'반려'}]).ready]
  ])
  await go('home')
  await run(15,[
   ['홈에서 현재 페이지 강조가 한 건',()=>document.querySelectorAll('nav a[aria-current=page]').length===1&&q('nav [aria-current=page]').hash==='#home'],
   ['자료 검색 메뉴를 직접 눌러 이동',async()=>{q('nav a[href="#library"]').click();await until(()=>q('#search'));return location.hash==='#library'}],
   ['설정 이동 후 홈 강조 해제',async()=>{await go('settings');return !!q('nav a[href="#settings"].on')&&!q('nav a[href="#home"].on')}],
   ['한글 부서명 공백을 상단에 보존',async()=>{const name='시험용 부서 이름 공백 포함';await sync({...old,team:name});return q('header').textContent.includes(name)}]
  ])
  await run(16,[
   ['정의하지 않은 저장 명령 거부',()=>reject(()=>office('qa-unknown'))],
   ['인계 봉투 없는 본문 단독 입력 거부',()=>reject(()=>office('open',JSON.stringify({key:'QA'})))],
   ['잘린 인계 파일의 복원 거부',()=>reject(()=>office('open',work.slice(0,-5)))],
   ['미지원 버전 인계 파일 차단',()=>reject(()=>office('open',JSON.stringify({...JSON.parse(work),version:0})))],
   ['오프라인 로딩 시 외부 웹 리소스 없음',()=>['index.html','desk.js','assets/vendor/pdf/pdf.min.js','assets/vendor/ocr/worker.min.js'].every(k=>office('info').local.includes(k))&&office('info').blocked===0&&!performance.getEntriesByType('resource').some(x=>/^https?:/i.test(x.name))]
  ])
 }finally{await go('home');await sync(old)}
}
