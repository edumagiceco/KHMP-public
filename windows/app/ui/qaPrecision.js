import {candidates,series,classify,accuracy,gaps,waiting,carry,purchasePeriod} from './precision.js'
import {purchaseAudit,conditionLines,compareFields,customFields,accepts,monthClose,trip,parseSeries} from './suite.js'
import {act,merge,receipt,ledgerStatus,complete,proofGaps} from './flow.js'
import {marketRows,extract,sheet,inspectCells,patchCells,verifyCells,sealedRecord} from './files.js'
import {zipSync,unzipSync,strFromU8 as txt,strToU8 as buf} from './assets/vendor/fflate.js'
export async function qaPrecision({test,go,q,state,until}){
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 const no=f=>{try{f()}catch(e){return e instanceof Error&&!(e instanceof TypeError||e instanceof ReferenceError)}return false}
 const run=async(g,cases)=>{for(const [label,f] of cases)await test(g,'1.3 · '+label,f)}
 const s=state(),user=s.user,d=s.docs[0],compact=office('compact'),backup=office('backup')
 await go('settings')
 await run(1,[
 ['배포 버전 표시',()=>q('article').innerText.includes('1.5.0')],
 ['기존 프로필 ID 유지',()=>q('[data-k=user]').value===user],
 ['등록 후 식별번호 재발행 방지',()=>!q('#makeIdentity')]
 ])
 await run(2,[
 ['추출문 저장 표 생성',()=>compact.count>=s.docs.length],
 ['업무 본문 추출문 사본 제거',()=>compact.refs.every(r=>!r.inline)],
 ['모든 원문 ID에 추출 키 연결',()=>compact.refs.length===s.docs.length&&compact.refs.every(r=>r.key.length===64)],
 ['조회 시 추출문 재결합',()=>d.lines[0].length>0],
 ['백업 원문 결합',()=>JSON.parse(JSON.parse(backup).body).docs.every(t=>t.raw)],
 ['백업 추출문 순서',()=>same(JSON.parse(JSON.parse(backup).body).docs[0].lines,d.lines)],
 ['백업 내부 저장 키 비노출',()=>!JSON.parse(JSON.parse(backup).body).docs.some(t=>t.textKey)],
 ['분리 저장 후 검색 색인 유지',()=>office('search',d.lines[0].trim().slice(0,5)).some(r=>r.id===d.id)]
 ])
 for(const [title,text,key,type,expected] of [
 ['천 단위','수량: 1,200','수량','숫자','1200'],['두 쉼표','수량 1,050,999','수량','숫자','1050999'],
 ['음수 소수','차이=-2,003.45','차이','숫자','-2003.45'],['잘못된 쉼표','수량: 1,20','수량','숫자',''],
 ['기존수량 제외','기존수량: 150','수량','숫자',null],['계약수량 제외','계약수량: 90','수량','숫자',null],
 ['변경수량 제외','변경수량 91','수량','숫자',null],['기관명 보존','회사: 한국 수력','회사','문자','한국 수력'],
 ['숫자 뒤 단위 보류','수량 150개','수량','숫자',''],['전각 콜론','항목：007','항목','코드','007'],
 ['여러 행','문서\n기한: 2026-10-01','기한','날짜','2026-10-01'],['약어 대소문자','USD = 31','usd','숫자','31'],
 ['복합 항목','A(1): 32','A(1)','숫자','32'],['중복 후보 보류','수량: 3; 수량: 4','수량','숫자',2],
 ['열 구분','앞\t이름: 김 가상\t뒤','이름','문자','김 가상']
 ])await test(3,'판독 경계 · '+title,()=>{const a=candidates([text],{name:key,type});return typeof expected==='number'?a.length===2:(a[0]?.value??null)===expected})
 const rows=parseSeries('2026Q2,A,4,점\n2026Q1,A,2,점\n2026Q2,B,6,점').out
 const calc=a=>series(a)[0],r=calc(rows),news=(v='계약')=>classify([{name:'자료',lines:['연간 계약 검토 계약','News']}],v)
 await run(4,[
 ['엑셀 재등록 두 품목 구분',async()=>series(parseSeries(marketRows(await sheet(rows.map(x=>[x.period,x.product,x.value,x.unit])))).out).length===2],['분기 개수',()=>r[2]===2],['역순 자료 최신 분기',()=>r[3]==='2026Q2'],
 ['최신값',()=>r[4]===4],['등록 평균',()=>r[5]===3],['최저치',()=>r[6]===2],['최고치',()=>r[7]===4],
 ['같은 품목 단위 분리',()=>series([...rows,{...rows[0],unit:'개'}]).length===3],
 ['신판 교체 집계',()=>calc([...rows,{...rows[0],value:10}])[5]===6],
 ['자료 없음',()=>!series([]).length],['사전 중복 제외',()=>news('계약,계약').length===1],
 ['기사 빈도',()=>news()[0][3]===2],['기사 위치',()=>news('news')[0][1]===2],
 ['두 주제',()=>news('연간,검토').length===2],['빈 키워드 제외',()=>!news(' ,').length]
 ])
 const f={product:'A',period:'2026Q1',unit:'점',value:10,actual:[{v:8}]},g={...f,period:'2026Q2',value:11,actual:[{v:12}]}
 const metrics=accuracy([f,g])[0]
 await run(5,[
 ['오차 표본수',()=>metrics[2]===2],['절대오차 평균',()=>metrics[3]===1.5],['전망 편향',()=>metrics[4]===0.5],
 ['방향 적중',()=>metrics[5]==='100%'],['하락 오판',()=>accuracy([f,{...g,value:7}])[0][5]==='0%'],
 ['기준 실적 없음',()=>accuracy([f])[0][5]==='—'],['보류 전망 제외',()=>!accuracy([{...f,value:null}]).length],
 ['실적 미입력 제외',()=>!accuracy([{...g,actual:[]}]).length],['서로 다른 단위 오차 분리',()=>accuracy([g,{...f,unit:'개'}]).length===2],
 ['정정 실적 최신값',()=>accuracy([{...g,actual:[{v:0},{v:11}]}])[0][3]===0]
 ])
 const draft={period:'2026Q1',prev:'12',curr:'14',unit:'점'},gap=(a={},b=[d],c='판단')=>gaps({...draft,...a},b,c)
 await run(6,[
 ['기준일 공백',()=>gap({period:' '}).includes('기준일')],['원문 없음',()=>gap({},[]).includes('근거')],
 ['공백 의견',()=>gap({},[d],' ').includes('담당 의견')],['단위 공백',()=>gap({unit:''}).includes('단위')],
 ['전기 음수',()=>gap({prev:'-1'}).length],['금기 음수',()=>gap({curr:'-2'}).length],['비정상 수치',()=>gap({curr:'Infinity'}).length],
 ['금기 영값 허용',()=>!gap({curr:'0'}).length],['필수 세 항목 동시 누락',()=>gap({period:''},[],'').length===3],
 ['정성 보고',()=>!gap({prev:'',curr:'',unit:''}).length]
 ])
 const expected=['1200','2026-11-01','USD','2026-12-23'],body='Quantity: 1,200 units Deadline: 2026-11-01 Currency: USD Delivery date: 2026-12-23'
 const cmp=t=>compareFields(expected,t),ok=t=>cmp(t).every(x=>x.status==='일치')
 for(const [i,k] of ['수량','마감일','통화','인도일'].entries())await test(7,'영문 수정본 · '+k,()=>cmp(body)[i].found[0]===expected[i])
 await run(7,[
 ['현재 문안 충돌 위치와 영문 행 분리',()=>{
 const b={lines:['P',body,'검토','출처','근거','수량 999개'],table:expected.map(v=>['조건',v]),body,sections:['수량 999개',...Array(6).fill('합성 항목')]}
 return ok(body.replace(' Deadline','\nDeadline'))&&same(purchaseAudit(b).map(x=>x[0].startsWith('혼재')),[true,false,false,true])
 }],['영문 문장부호 및 기존통화 구분',()=>ok(body.toLowerCase()+'.')&&cmp('기존통화 EUR')[2].status==='누락'],
 ['개 단위 pcs',()=>ok(body.replace('units','pcs'))],['숫자 구분 제거',()=>ok(body.replace('1,200','1200'))],
 ['점 날짜',()=>ok(body.replaceAll('-','.'))],['슬래시 날짜',()=>ok(body.replaceAll('-','/'))],
 ['혼합 계약서 및 셀 주소 분리',()=>ok(body.replace('Currency','통화'))&&ok(conditionLines({name:'t.xlsx',lines:['sheet1.xml\nA1 수량 B1 1200 A2 Deadline B2 2026-11-01 A3 Currency B3 USD A4 인도일 B4 2026-12-23']}).join('\n'))],['상이한 통화 추가',()=>cmp(body+'\nCurrency EUR')[2].status==='혼재'],
 ['인도일 변경 추출',()=>cmp(body.replace('23','22'))[3].status==='변경'],
 ['단위 없는 수량 차단',()=>cmp(body.replace('units',''))[0].status==='누락'],
 ['기존수량 오연결 차단',()=>cmp('기존수량 1200개')[0].status==='누락']
 ])
 const task={where:'원문2',stage:'요청',who:'담당자',due:'2027-03-01',note:'원문 확인'}
 const old={id:'R2',period:'2026Q4',tasks:[task]},follow=(x={},n='2027Q1')=>carry(old,n,[{...task,...x}])[0]
 await run(8,[
 ['분기 경계 이월',()=>follow().from==='R2'],['기준 분기 역전',()=>no(()=>follow({},'2026Q3'))],
 ['동일 분기 이월 금지',()=>no(()=>follow({},'2026Q4'))],['이월 행 삭제 방지',()=>no(()=>carry(old,'2027Q1',[]))],
 ['원문 위치 교체 차단',()=>no(()=>follow({where:'임의'}))],['기한 유실 차단',()=>no(()=>follow({due:''}))],
 ['담당자 누락 방지',()=>no(()=>follow({who:''}))],['이월 답변 공백 방지',()=>no(()=>follow({note:''}))],
 ['전판본 의견 계승',()=>follow({note:'새 의견'}).previous==='원문 확인'],
 ['완료 후 전 상태 보존',()=>follow({stage:'확인 완료'}).priorStage==='요청']
 ])
 const period='2026Q4',base={owner:user,stage:'종결',reviewers:['B'],votes:[{by:'B',ok:true}],history:[],data:{},issues:[],events:[]}
 const parent={...base,id:'P',kind:'구매',key:'K',target:'T',expected:2,data:{delivery:'2026-12-01'}}
 const ledger={period,key:'A',code:'A',rev:1,link:'K',origin:'셀 A',actual:9}
 const child={...base,id:'L',kind:'대장',key:'A V1',parent:'P',parentBasis:'T',data:ledger}
 const ctx=(p={},c={},l=[ledger])=>({user,jobs:[{...parent,...p},{...child,...c}],ledger4:l})
 const close=(p,c,l)=>monthClose(ctx(p,c,l),period),one={expected:1}
 await run(9,[
 ['필수 2 중 1 마감 차단',()=>!close().ready],['상위 미완료 번호 노출',()=>close().blocked[0].key==='K'],
 ['필수 하나 모두 충족',()=>close(one).ready],['필수 코드 일치',()=>close({...one,requiredCodes:['A']}).ready],
 ['개수 같아도 다른 번호 차단',()=>!close({...one,requiredCodes:['B']}).ready],
 ['상위 회수 시 마감 금지',()=>!close({...one,stage:'회수'}).ready],
 ['연결 기준 변경 차단',()=>!close({...one,target:'T2'}).ready],
 ['인도일 분기 산출',()=>purchasePeriod(parent)===period],
 ['원장 미등록 상태',()=>ledgerStatus(ctx(),parent,'B')==='미등록'],
 ['원장 미인계 상태',()=>ledgerStatus({...ctx(),jobs:[parent]},parent,'A')==='미인계'],
 ['종결 상태 조회',()=>ledgerStatus(ctx(),parent,'A')==='종결'],
 ['종결 직전 상태',()=>ledgerStatus(ctx({},{stage:'검토 요청'}),parent,'A')==='미종결'],
 ['수신 대기 구분',()=>ledgerStatus(ctx({},{stage:'검토 요청',votes:[]}),parent,'A')==='수신 미확인'],
 ['회신 이후 검토 대기',()=>ledgerStatus(ctx({},{stage:'검토 요청',votes:[],acks:['B']}),parent,'A')==='미검토'],
 ['최신 대장 미인계 재확인',()=>ledgerStatus(ctx({}, {},[ledger,{...ledger,rev:2}]),parent,'A')==='신판 미인계']
 ])
 const book=await sheet([['합성','9']]),z=unzipSync(book),wk='xl/workbook.xml',rel='xl/_rels/workbook.xml.rels',sk='xl/worksheets/sheet2.xml'
 z[wk]=buf(txt(z[wk]).replace('</sheets>','<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" name="검증" sheetId="2" r:id="rId99"/></sheets>'))
 z[rel]=buf(txt(z[rel]).replace('</Relationships>','<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>'))
 z[sk]=buf(txt(z['xl/worksheets/sheet1.xml']).replace('합성','기관').replace('</row>','<c r="C1"><f>B1+1</f><v>10</v></c></row>'))
 const wb=zipSync(z),fields=customFields('건수|숫자|B1|1|3000\n수량|숫자|B1|1|3000|검증'),[x,y]=fields
 const read=(a,b=wb)=>inspectCells(b,[a])[0],other=(cell,tab='검증')=>({...y,cell,tab})
 const change=()=>patchCells(wb,[[y,'1200']]),changed=change(),diff=()=>verifyCells(changed,wb,fields)
 await run(10,[
 ['다중 시트 이름 파싱',()=>y.tab==='검증'],['기본 시트 선택',()=>read(x).value==='9'],
 ['동일 주소 서로 다른 시트',()=>read(x).tab!==read(y).tab],['두 번째 시트 문자',()=>read(other('A1')).value==='기관'],
 ['첫 시트 불변',()=>read(x,changed).value==='9'],['지정 시트 수량 반영',()=>read(y,changed).value==='1200'],
 ['수식 캐시 읽기',()=>read(other('C1')).value==='10'],['수식 구분',()=>read(other('C1')).formula],
 ['수식 쓰기 금지',()=>no(()=>patchCells(wb,[[other('C1'),'0']]))],
 ['지정 시트 누락 차단',()=>no(()=>read(other('B1','없음')))],['중복 물리 셀 차단',()=>no(()=>patchCells(wb,[[x,'1'],[x,'2']]))],
 ['숨김 시트 금지',()=>no(()=>read(y,zipSync({...z,[wk]:buf(txt(z[wk]).replace('name="검증"','name="검증" state="hidden"'))})))],
 ['기준 동일 셀 및 시트명 변경 보류',()=>diff()[0][5]==='일치'&&verifyCells(wb,zipSync({...z,[wk]:buf(txt(z[wk]).replace(/name="[^"]+"/,'name="다른시트"'))}),[x])[0][5]==='검산 보류'],['기준 변경 셀',()=>diff()[1][5]==='불일치'],
 ['검산 대상값',()=>diff()[1][2]==='1200'],['검산 기준값',()=>diff()[1][3]==='9'],
 ['수식 보존',()=>txt(unzipSync(changed)[sk]).includes('B1+1')],['검산 수식 경고 및 양측 오류 보류',()=>{const bad=zipSync({...z,[sk]:buf(txt(z[sk]).replace('r="C1"','r="C1" t="e"').replace('<v>10</v>','<v>#DIV/0!</v>'))});return verifyCells(changed,wb,[other('C1')])[0][4]==='수식 저장값'&&verifyCells(bad,bad,[other('C1')])[0][5]==='검산 보류'}],
 ['허용 범위 내 쉼표 정규화',()=>accepts(y,candidates(['수량 1,200'],y)[0].value)],
 ['허용 상한 초과',()=>!accepts(y,'3001')]
 ])
 const forecast={...f,author:user,independent:true,review:'검토 대기',id:'Q1',refs:[{id:d.id,name:d.name}],rev:1}
 const a={...s,jobs:[],forecasts:[forecast]},start=(peers='B')=>act(a,'jobStart','',{pick:'Q1',peers,note:'전망 확인'})
 const self=no(()=>start(user)),j=start(),ack=receipt({user:'B'},j)
 await run(11,[
 ['수신증 발행인',()=>ack.reply.by==='B'],['수신증 현행 토큰',()=>ack.token===j.token],
 ['제3자 확인증 거부',()=>no(()=>receipt({user:'외부'},j))],['이전 요청 토큰 거부',()=>no(()=>merge(a,{...ack,token:'old'}))],
 ['수신증 병합',()=>merge(a,ack).acks.includes('B')]
 ])
 const closeQ=()=>act(a,'jobClose',j.id,{note:'검토 완료'})
 await run(12,[
 ['독립 검토 자기 지정 거부',()=>self],['수신만으로 승인 금지',()=>no(closeQ)],
 ['중복 수신증 차단',()=>no(()=>merge(a,ack))],['작성자의 직접 확인 거부',()=>waiting({...forecast,review:'직접 확인',checkedBy:user})],
 ['독립 승인 후 전망 사용',()=>{merge(a,{...ack,reply:{...ack.reply,op:'jobYes',nonce:'new'}});closeQ();return !waiting(forecast)&&forecast.checkedBy==='B'}]
 ])
 const sealed=()=>sealedRecord(a,j,[{data:{},mustAttach:s.docs[1]}]),files=unzipSync(await sealed()),record=JSON.parse(txt(files['record.json']))
 await run(13,[
 ['종결 증빙 문서 수록',()=>files['최종.hwpx'].length>0],['종결 증빙 근거 원본',()=>s.docs.slice(0,2).every(x=>Object.keys(files).some(k=>k.startsWith('sources/'+x.id)))],
 ['종결 증빙 검토자 기록',()=>record.job.votes[0].by==='B'],['증빙 해시 목록',()=>txt(files['SHA256.txt']).includes('record.json')],
 ['종결 이후 수신증 재발행 금지',()=>no(()=>receipt({user:'B'},j))]
 ])
 const pp=[{name:'김',contactId:'A',org:'기관 가',met:'2026-01-02',memo:'자료',due:'2026-01-04',done:true},{name:'김',contactId:'B',org:'기관 나',met:'2026-01-03',memo:'이동'}]
 await run(14,[['동명이인 메모 분리',()=>!trip(pp,'A').join().includes('이동')],['이행 완료 약속 제외',()=>trip(pp,'A').at(-1).endsWith('0건')],['미등록 번호 오류',()=>no(()=>trip(pp,'C'))]])
 for(const [page,selector] of [['settings','#secret'],['market','#classify'],['forecast','#independent'],['scan','#verifyMap'],['relay','#codes'],['team3','#register3']]){
 await test(15,'화면 진입 · '+page+' '+selector,async()=>{await go(page);await until(()=>q(selector));return document.documentElement.scrollWidth<=innerWidth+1})
 }
 const password=crypto.randomUUID(),text=office('package',ack),lock=()=>office('protect',{password,text}),cipher=lock()
 await run(16,[
 ['보호 인계 원문 비노출',()=>!cipher.includes('receipt')],['보호 인계 왕복',()=>same(office('open',office('unlock',{password,text:cipher})),ack)],
 ['동일 자료 암호문 분리',()=>lock()!==cipher],['다른 암호 복원 차단',()=>no(()=>office('unlock',{password:password+'x',text:cipher}))],
 ['보호 백업 원본 일치',()=>office('unlock',{password,text:office('protect',{password,text:backup})})===backup]
 ])
}
