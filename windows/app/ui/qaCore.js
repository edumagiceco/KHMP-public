import {news,cite,compare,validQuarter,reportLines} from './analysis.js'
import {extract,hwpx,sheet} from './files.js'
import {buckets,comparison} from './flow.js'
export async function qaCore({test,go,until,fill,put,click,wait,state,sync,q}){
 const a=state(), info=()=>office('info'),doc=a.docs[0]
 const run=async(g,list)=>{for(const [title,fn] of list)await test(g,title,fn)}
 const reject=f=>{try{f();return false}catch{return true}}
 const text=()=>q('article').innerText
 const backup=office('backup')
 await go('home')
 await run(1,[
 ['사용자명과 홈 복귀',()=>text().includes(a.user+' 님')],
 ['오프라인 전용 화면 통신',()=>location.protocol==='fuel:'&&info().blocked===0],
 ['렌더러에서 시스템 모듈 분리',()=>!window.require&&!window.process],
 ['필수 업무 탭 실제 링크 13개',()=>['home','library','market','forecast','report','buy','team3','ledger','scan','people','relay','results','settings'].every(k=>q('nav a[href="#'+k+'"]'))],
 ['다시 연 자료함 문서 원본 확인',async()=>{await go('library');return text().includes(doc.name)}],
 ['환경설정 저장경로 표시',async()=>{await go('settings');return text().includes(info().data)}],
 ['저장 후 화면 재진입 초안 유지',async()=>{await go('people');put('memo','독립 기록');await sync(state());return q('[data-k=memo]').value==='독립 기록'}],
 ['오프라인 인계함 이력 복구',async()=>{await go('relay');return text().includes(a.jobs[0].id)&&text().includes('전체 완료')}]
 ])
 await run(2,[
 ['저장소 원본·본문 분리',()=>!doc.raw&&office('original',doc.id).length>10],
 ['조회할 수 없는 원본 거부',()=>reject(()=>office('original','0'.repeat(64)))],
 ['잘못된 원본 식별자 차단',()=>reject(()=>office('ingest',{id:doc.id,raw:'YWJj'}))],
 ['작업 파일을 백업으로 복원 금지',()=>reject(()=>office('restore',office('package',a)))],
 ['백업 본문 변경 검출',()=>reject(()=>office('restore',backup.replace(a.user,'임의 사용자')))],
 ['미지원 백업 버전 거부',()=>reject(()=>office('restore',JSON.stringify({...JSON.parse(backup),version:99})))],
 ['구조 손상 후 기존 자료 보존',()=>reject(()=>office('write',JSON.stringify({...a,jobs:[{}]})))&&state().jobs.length===a.jobs.length],
 ['이전 방식 일체형 백업 원본 이관',()=>{office('restore',backup);return state().docs[0].id===doc.id&&!state().docs[0].raw}],
 ['일일 및 복원 시점 보관 수 제한',()=>info().dates.length>0&&info().dates.length<=7],
 ['대용량 보관 파일 생성',()=>office('archive')],
 ['대용량 파일에서 작업 상태 복구',()=>{office('write',JSON.stringify({...a,user:'복원 검증'}));office('unarchive');return state().user===a.user}],
 ['10MiB 합성 원본 100개 분리 저장·백업·복원 후 해시',()=>office('capacity')]
 ])
 await sync(a)
 await go('market');await until(()=>q('#newsHits'))
 const d=await(await fetch('assets/analysis.json')).json()
 const all=news(d)
 await run(4,[
 ['뉴스 원본 9000건 표시',()=>all.length===9000&&text().includes('9000건')],
 ['기사 ID 정확 검색',()=>news(d,'A00001').length===1],
 ['대소문자 구분 없이 검색',()=>news(d,'a00001')[0][0]==='A00001'],
 ['분류 사전 38개 노출',()=>q('#rule').options.length===39],
 ['분류 필터 교집합',()=>news(d,'A00001','R01').length===1&&news(d,'A00001','R38').length===0],
 ['시설 코드로 기사 조회',()=>news(d,'F004').some(x=>x[0]==='A00001')],
 ['사용자 가중치가 원점수에 영향 없음',()=>news(d,'A00001','',{R01:4})[0][6]===d.news.A00001[2]],
 ['가중치 변경 차이',()=>news(d,'A00001','',{R01:4})[0][7]-news(d,'A00001')[0][7]===3],
 ['뉴스 미검색 결과',()=>news(d,'없는자료8899').length===0],
 ['페이지 전진과 복귀',()=>{q('#nextNews').click();const ok=q('#newsHits').innerText.includes('11–20');q('#priorNews').click();return ok&&q('#priorNews').disabled}],
 ['아카이브 ID 검색',()=>{fill('#find','F001');return q('#archive').innerText.includes('F001')}],
 ['시차 36건 및 표본 항목',()=>d.lags.length===36&&q('article').textContent.includes(d.lags[0][0])],
 ['가상국 집계 표',()=>d.trade.length>0&&q('article').textContent.includes('수입 집계')],
 ['월별 품목별 독립 표시',()=>{q('#product').selectedIndex=2;q('#product').onchange();return q('#history').innerText.includes(d.months[q('#product').value].at(-1)[0])}],
 ['12개 조합 검산 원표',()=>q('#scores').querySelectorAll('tbody tr').length===12],
 ['분기 형식 검증',()=>validQuarter('2025Q4')&&!validQuarter('2025Q5')&&!validQuarter('25Q1')],
 ['전망 전용 화면 분리',async()=>{await go('forecast');await until(()=>q('#saveQ'));return !q('#scores')&&text().includes('사후평가')}],
 ['담당자 채택 저장',()=>{put('qPeriod','2026Q4');put('qValue','103');put('qUnit','지수');put('qWhy','근거 대조');q('#qRef').value=doc.id;q('#saveQ').click();return state().forecasts.at(-1).ref===doc.id}],
 ['실측 절대오차',async()=>{await until(()=>q('#act0'));fill('#act0','101');q('[data-actual]').click();await wait(100);return q('article').textContent.includes('2.000')}],
 ['동일 분기 보류 후 판본 증가',()=>{q('#decision').value='보류';q('#qRef').value=doc.id;q('#saveQ').click();return state().forecasts.at(-1).rev===2&&state().forecasts.at(-1).value===null}]
 ])
 const x={id:'1',name:'a.pdf',lines:['첫 번째 문장','유지할 내용']},y={id:'2',name:'b.pdf',lines:['다음 호 문장','유지할 내용']}
 const refs=[cite(x,x.lines[0]),cite(y,y.lines[1])],input={docs:[x,y,doc],draft:{prev:'50',curr:'55',unit:'지수',period:'2026Q4'},forecasts:state().forecasts}
 const lines=()=>reportLines(input,refs,'담당자예시')
 await run(5,[
 ['발췌 페이지 대조',()=>refs[1].where==='2쪽'],
 ['출처 누락 차단',()=>reject(()=>cite(undefined,'원문 내용'))],
 ['임의 인용 차단',()=>reject(()=>cite(y,'첫 번째 문장'))],
 ['너무 짧은 근거 차단',()=>reject(()=>cite(x,'첫'))],
 ['두 호의 유지 문장 제외',()=>compare(x,y).length===2],
 ['신규 문장 식별',()=>compare(x,y).some(r=>r[0]==='신규만'&&r[2]===y.lines[0])],
 ['중복 문장 추가 구별',()=>compare(x,{lines:[...x.lines,x.lines[1]]}).length===1],
 ['근거 없는 보고서 차단',()=>reject(()=>reportLines(input,[],'검토'))],
 ['판단 의견 누락 차단',()=>reject(()=>reportLines(input,refs,''))],
 ['원본 삭제 후 생성 보류',()=>reject(()=>reportLines({...input,docs:[x,doc]},refs,'검토'))],
 ['변화율 계산',()=>lines().some(x=>x.includes('10.00%'))],
 ['0 분모 거절',()=>reject(()=>reportLines({...input,draft:{...input.draft,prev:'0'}},refs,'검토'))],
 ['보류 전망 수치 제외',()=>lines().some(x=>x.includes('수치 제외'))&&!lines().some(x=>x.includes('103 지수'))],
 ['지표 막대와 단위',()=>lines().some(x=>x.includes('■')&&x.includes('지수'))],
 ['한글 보고서 복수 근거 및 판단 재검산',async()=>{const doc=await extract(new File([await hwpx('시험용',lines())],'bundle.hwpx'));return ['a.pdf','b.pdf','2쪽','담당자예시'].every(t=>doc.lines.join().includes(t))}]
 ])
 await sync(a)
 for(const [width,page] of [[950,'home'],[1008,'market'],[1080,'forecast'],[1100,'report'],[1200,'buy'],[1280,'ledger'],[1400,'scan'],[1366,'relay'],[1024,'people'],[1440,'results']]){
 await test(13,width+'px 요청 · '+page+' 메뉴 겹침 및 수평 넘침',async()=>{
  office('resize',width);await go(page);await wait(200)
  const ok=q('main').getBoundingClientRect().left>=q('aside').getBoundingClientRect().right&&document.documentElement.scrollWidth<=innerWidth+1&&text().length>15
  if(!ok)throw Error('width '+innerWidth+' overflow '+document.documentElement.scrollWidth)
  return ok
 })
 }
}
