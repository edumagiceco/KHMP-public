import {evidence,reportLines,locations,cite,latest,edits} from './analysis.js'
import {proofGaps,act,complete} from './flow.js'
import {parseSeries,deckRows,accepts,customFields,trip,personId,indicators} from './suite.js'
import {hwpx,slides,template,sheet,patchCells,download,extract,hash} from './files.js'
import {unzipSync,strFromU8} from './assets/vendor/fflate.js'
export async function qaNew({test,go,until,fill,put,click,wait,state,sync,q}){
 const run=async(g,list)=>{for(const [name,f] of list)await test(g,name,f)}
 const no=f=>{try{f();return false}catch{return true}}
 const fail=async f=>{try{await f();return false}catch{return true}}
 const db=state(),doc=db.docs[0],more=db.docs[1],read=async u=>(await fetch('./assets/'+u)).json(),d=await read('analysis.json'),ea=await read('eia.json')
 const csv='분기,품목,값,단위\n2026Q3,지표,102,점\n2026Q4,지표,103,점'
 const deck=await slides(deckRows(ea,d,db)),entries=unzipSync(deck)
 download('brief.pptx',deck)
 await run(4,[
 ['개인 통계 표제행 분리',()=>parseSeries(csv).out.length===2],
 ['탭 구분 값 정규화',()=>parseSeries(csv.replaceAll(',','\t')).out.at(-1).value===103],
 ['중복 품목·분기 행번호 반환',()=>parseSeries(csv+'\n2026Q4,지표,107,점').errors[0]===4],
 ['빈 단위값 수집 보류',()=>parseSeries('2026Q2,자료,15,').errors.length===1],
 ['숫자가 아닌 값 유입 차단',()=>!parseSeries('2026Q3,자료,미정,점').out.length],
 ['잘못된 기간 코드 배제',()=>!parseSeries('2026Q9,자료,10,점').out.length],
 ['EIA 구입량과 평균가의 원 단위 변환',()=>deckRows(ea,d,db)[0].at(-1).includes('46871')&&deckRows(ea,d,db)[0].at(-1).includes('58.46')],
 ['발표판 3개 슬라이드 생성',()=>Object.keys(entries).filter(k=>/^ppt\/slides\/slide\d+.xml$/.test(k)).length===3],
 ['연간 원본 품목과 슬라이드 일치',()=>Object.keys(d.annual).every(n=>strFromU8(entries['ppt/slides/slide2.xml']).includes(n))],
 ['누락 원문 개인 통계 발표 제외',()=>!deckRows(ea,d,{...db,seriesData:[{id:'lost',product:'누락 항목'}]})[2].join('').includes('누락 항목')]
 ])
 const period='2026Q4',ref={id:doc.id,name:doc.name},ref2={id:more.id,name:more.name}
 const first={period,product:'A',decision:'채택',rev:1,value:107,unit:'점',why:'실습',refs:[ref],actual:[]}
 const second={...first,rev:2,decision:'수정 채택',value:111,refs:[ref,ref2]}
 const s={...db,forecasts:[first,second,{...first,product:'B'},{...first,period:'2027Q1'}],draft:{period}}
 const source=cite(doc,doc.lines[0].slice(0,38)),lines=()=>reportLines(s,[source],'합성 검토 의견')
 const refList=evidence(s,period)
 const asJob=refs=>({kind:'보고서',data:{forecastRefs:refs}})
 await run(5,[
 ['분기별 최신 품목 수',()=>latest(s,period).length===2],
 ['동일 품목 수정 판본 우선',()=>latest(s,period).find(x=>x.product==='A').rev===2],
 ['다음 분기 자료 혼입 방지',()=>latest(s,'2027Q1').length===1],
 ['이전 분기 미등록 분리',()=>latest(s,'2026Q2').length===0],
 ['기록 없는 분기 전망 제외 표시',()=>reportLines({...s,draft:{period:'2024Q1'}},[source],'의견').includes('해당 분기 기록 없음')],
 ['복수 근거가 있는 수정 판본 선택',()=>refList.filter(x=>x.product==='A').length===2],
 ['품목별 판본 번호 근거에 보존',()=>refList.at(-1).rev===1&&refList[0].rev===2],
 ['추가 근거 식별값을 보고서에서 확인',()=>lines().some(x=>x.startsWith('전망 근거')&&x.includes(more.id))],
 ['지난 판본의 수치 이중 반영 방지',()=>lines().filter(x=>x.startsWith('A V')).join().includes('111 점')&&!lines().some(x=>x.startsWith('A V1'))],
 ['부근거 한 건 삭제 시 전망 생성 차단',()=>no(()=>evidence({...s,docs:[doc]},period))],
 ['기존 단일 근거 구조 호환',()=>evidence({...s,forecasts:[{...first,refs:null,ref:doc.id,refName:doc.name}]},period)[0].id===doc.id],
 ['검토 중인 최신 판본 차단',()=>no(()=>evidence({...s,forecasts:[first,{...second,review:'검토 대기'}]},period))],
 ['직접 확인된 전망 승인',()=>evidence({...s,forecasts:[{...first,review:'직접 확인'}]},period).length===1],
 ['저장 이후 원문 삭제 시 종결 조건 미달',()=>proofGaps({...s,docs:[doc]},asJob(refList)).length>0],
 ['미변경 전망의 종결 대조',()=>!proofGaps(s,asJob(refList)).length],
 ['신규 전망으로 교체된 보고서 재검토',()=>proofGaps({...s,forecasts:[...s.forecasts,{...second,rev:3}]},asJob(refList)).length>0],
 ['다른 품목 정정 시 무관 자료 유지',()=>!proofGaps({...s,forecasts:[...s.forecasts,{...first,product:'C'}]},asJob(refList)).length],
 ['빈 근거 목록 승인 방지',()=>no(()=>evidence({...s,forecasts:[{...first,refs:[]}]},period))],
 ['서로 다른 근거 순서 유지',()=>refList[0].id===doc.id&&refList[1].id===more.id],
 ['보류 사유는 유지하되 수치 제외',()=>reportLines({...s,forecasts:[{...first,decision:'보류',why:'보완 중',value:null}]},[source],'의견').some(x=>x.includes('수치 제외')&&x.includes('보완 중'))]
 ])
 const x={id:'x',name:'공통.pdf',lines:['첫 항목입니다','두 번째 · 첫 항목입니다 · 첫 항목입니다']},quote='첫 항목입니다',matches=locations(x,quote)
 const picked=cite(x,quote,matches[2])
 const demoLines=reportLines({...s,draft:{period,prev:'100',curr:'103',unit:'점'}},[source],'근거 대조')
 const native=await hwpx('분기 실증',demoLines),xml=strFromU8(unzipSync(native)['Contents/section0.xml'])
 download('market.hwpx',native)
 await run(6,[
 ['반복 문구 세 위치 검색',()=>matches.length===3],
 ['위치 없는 반복 문구 거부',()=>no(()=>cite(x,quote))],
 ['2쪽 발췌 위치 보존',()=>picked.where==='2쪽'],
 ['같은 쪽 두 번째 문구 정확한 시작점',()=>picked.start===x.lines[1].lastIndexOf(quote)],
 ['이전 위치 원문 변경 차단',()=>no(()=>cite({...x,lines:[quote,'다른 문장']},quote,picked))],
 ['원문 문맥 보존',()=>matches[1].context.includes('두 번째')],
 ['원문 인용 끝 좌표로 역검산',()=>x.lines[1].slice(picked.start,picked.end)===quote],
 ['표 내부 변경 수치 후보 구분',()=>edits({lines:['값 10']},{lines:['값 20']})[0][1]==='표·수치 대조'],
 ['기준일 변경 후보 구분',()=>edits({lines:['2026-01-02']},{lines:['2026-01-03']})[0][1]==='기준일 확인'],
 ['순수 문장 변경 후보 구분',()=>edits({lines:['출력']},{lines:['판독']})[0][1]==='문장 대조'],
 ['수정되지 않은 두 호 변경 없음',()=>!edits(x,x).length],
 ['자동 목차와 한글 표 본문',()=>xml.includes('자동 목차')&&xml.includes('hp:tbl')],
 ['실제 지표표와 그래프 셀 수',()=>xml.includes('colCnt="20"')&&xml.includes('colCnt="3"')],
 ['저장본의 복수 전망 근거 보존',()=>xml.includes(doc.id)&&xml.includes(more.id)],
 ['한글 서식 자리표시자 치환',async()=>{const f=await template(await hwpx('검토',['구매 수량 {{수량}}개']),'hwpx',{수량:'34'});return strFromU8(unzipSync(f.raw)['Contents/section0.xml']).includes('수량 34개')}]
 ])
 const layout=customFields('자료|문자|A1\n건수|숫자|B1|1|20\n수신일|날짜|C1\n구분|코드|D1')
 const workbook=await sheet([['원본',10,'2027-01-02','A'],['{{담당}}','보존']])
 const changed=patchCells(workbook,[[layout[1],'19']])
 const check=async raw=>(await extract(new File([raw],'대조.xlsx'))).lines.join(' ')
 await run(10,[
 ['사용자 필드명과 위치 등록',()=>layout[2].name==='수신일'&&layout[2].cell==='C1'],
 ['중복 대상 셀 거부',()=>no(()=>customFields('원본|문자|A2\n복사|문자|A2'))],
 ['형식 오류 유형 거부',()=>no(()=>customFields('건수|unknown|A1'))],
 ['숫자 경계값 허용',()=>accepts(layout[1],'1')&&accepts(layout[1],'20')],
 ['입력 범위 밖 수치 제외',()=>!accepts(layout[1],'21')&&!accepts(layout[1],'-1')],
 ['달력상 없는 날짜 거부',()=>!accepts(layout[2],'2027-02-29')],
 ['허용된 코드와 잘못된 코드 구분',()=>accepts(layout[3],'AB-2')&&!accepts(layout[3],'A?')],
 ['지정 셀 외 원문 보존',async()=>{const t=await check(changed);return t.includes('B1 19')&&t.includes('B2 보존')}],
 ['존재하지 않는 열에 쓰기 차단',()=>no(()=>patchCells(workbook,[[{...layout[0],cell:'E3'},'x']]))],
 ['사용자 엑셀 양식에 담당 필드 적용',async()=>{const f=await template(workbook,'xlsx',{담당:'시험인'});return (await check(f.raw)).includes('A2 시험인')}]
 ])
 const list=[{name:'갑',org:'가',contactId:'C1',met:'2026-01-01',due:'2026-03-01',memo:'가상 약속'},{name:'갑',org:'나',contactId:'C1',met:'2026-05-01',memo:'소속 변경'},{name:'갑',org:'다',contactId:'C2',met:'2026-03-01',memo:'다른 인물'}]
 const t=trip(list,'C1'),metrics=Object.fromEntries(indicators({...db,times:[{before:20,after:15},{before:10,after:15}]}))
 await run(14,[
 ['새 인물번호 자동 발급',()=>personId(list,'을','가','').startsWith('C-')],
 ['이름 중복 시 자동 병합 금지',()=>no(()=>personId(list,'갑','가',''))],
 ['기존 식별번호 재사용',()=>personId(list,'갑','라','C1')==='C1'],
 ['동명이인 별도 ID',()=>personId(list,'갑','라','C3')==='C3'],
 ['출장보고서 최신 소속 반영',()=>t[0].includes('나')],
 ['면담 이력 시간순 보존',()=>t.join().indexOf('가상 약속')<t.join().indexOf('소속 변경')],
 ['동명이인 면담 내용 제외',()=>!t.join().includes('다른 인물')],
 ['미이행 약속 1건 집계',()=>t.includes('4. 후속 조치　1건')],
 ['완료한 약속 제외',()=>trip([{...list[0],done:true}],'C1').includes('4. 후속 조치　0건')],
 ['잘못된 인물번호 차단',()=>no(()=>trip(list,'C5'))],
 ['출장보고서 한글 변환',async()=>strFromU8(unzipSync(await hwpx('출장',t))['Contents/section0.xml']).includes('가상 약속')],
 ['관리자 실측 시간 증감 동시 집계',()=>metrics['실측 절감(분)']===0]
 ])
 return {'market.hwpx':await hash(native),'brief.pptx':await hash(deck)}
}
