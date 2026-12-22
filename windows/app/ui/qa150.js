import {quality,productivity,validBackup,withProof,integrate} from './work150.js'
import {hash} from './files.js'
import {candidates} from './precision.js'
import {merge} from './flow.js'
export async function qa150({test,go,state,q,until,audit:a,report5:r,review:j,fill,wait}){
 const s=state(),doc=r.lines.join('\n'),refs=r.refs
 const run=async(g,list)=>{for(const [label,f] of list)await test(g,'실증 · '+label,f)}
 const no=f=>{try{f()}catch{return true}return false}
 const parts=doc.split('\n')
 const revised=parts.filter(t=>t.startsWith('주기 조건 · '))
 await run(19,[
 ['개정 전 표기',()=>a.prev==='R00'],['개정 후 표기',()=>a.next==='R01'],
 ['일정 표 행수',()=>a.schedules===15],['조건 표 행수',()=>a.conditions===9],
 ['개정표 변경 총합',()=>a.combined===24],['인쇄용 HTML 표 합계',()=>a.htmlRows===24],
 ['변경과 개정 구분행 분리',()=>a.lineCount===a.combined+1],
 ['본문 조건 상세 일치',()=>revised.length===a.conditions],['조건별 변경 화살표',()=>revised.every(t=>t.includes('→'))],
 ['조건별 원장 좌표',()=>revised.every(t=>/![A-Z]+\d+/.test(t))],
 ['조건별 개별 기록',()=>new Set(revised).size===9],['일정 전후 상세 건수',()=>parts.filter(x=>/\d{4}-\d\d-\d\d ~ \d{4}-\d\d-\d\d → \d{4}-\d\d-\d\d ~ \d{4}-\d\d-\d\d/.test(x)).length===15],
 ['일정 자료명 표시',()=>parts.some(t=>t.includes('sample_oh_plan.pdf')&&t.includes('→'))],
 ['일정 반영 열 표시',()=>parts.some(t=>t.includes('열')&&t.includes('~'))],
 ['조건 자료명 표시',()=>revised.some(t=>/sample_followup_plan.pdf [0-9]+쪽/.test(t))],
 ['행정 구분 표시',()=>r.title.includes('행정용')],['상위 점검 경고 전달',()=>r.review.pending.some(k=>k.includes('점검'))],
 ['반영 차이 별도 전달',()=>r.review.pending.some(k=>k.includes('마루6'))],
 ['원본 기준일',()=>r.period==='2025-10-06'],['검토 기록명과 출처',()=>doc.includes('sample_cycle_plan.xlsx')&&doc.includes('R01')]
 ])
 const msg=withProof(s,j)
 await run(20,[
 ['원본 포함 5개 참조',()=>refs.length===5],
 ['원본·비교·연계 묶음 정합',async()=>{for(const d of msg.bundle)if(await hash(Uint8Array.from(atob(d.raw),c=>c.charCodeAt(0)))!==d.id)return false;return msg.bundle.length===5}],
 ['실제 원본 없는 수신자 파일 병합',async()=>{const b=await integrate({user:'검토5',docs:[],jobs:[]},structuredClone(msg),merge);const plain={user:'검토5',docs:[],jobs:[]};merge(plain,structuredClone(j));const added=await integrate(plain,structuredClone(msg),merge);return b.docs.length===5&&b.jobs.length===1&&added.docs.length===5&&added.jobs.length===1}],
 ['전송 원본 손상 차단',async()=>{const m=structuredClone(msg);m.bundle[0].raw='QQ==';try{await integrate({user:'검토5',docs:[],jobs:[]},m,merge)}catch(e){return e.message.includes('손상')}return false}],
 ['자료 해시별 보고서 추적',()=>refs.every(t=>doc.includes(t.id))]
 ])
 const num={name:'수량',type:'숫자'},get=v=>candidates([v],num)[0]?.value
 await run(24,[
 ['품질 전부 정답',()=>quality(20,0)===100],['품질 전부 오독',()=>quality(7,7)===0],['표본별 정확도 반올림',()=>quality(52,2)===96.2],
 ['오독 과다 입력',()=>no(()=>quality(1,2))],['품질 분모 영',()=>no(()=>quality(0,0))],['음수 오독 금지',()=>no(()=>quality(1,-1))],
 ['표본 정수 강제',()=>no(()=>quality(3.5,1))],['수정 건수 정수 검증',()=>no(()=>quality(5,0.5))],
 ['수량 천단위',()=>get('수량 12,500')==='12500'],['수량 잘못된 구분 거부',()=>get('수량 12,34')===''],
 ['OCR 혼동 숫자 보류',()=>get('수량 1O0')===''],['부호 포함 소수',()=>get('수량 -12.6')==='-12.6'],
 ['단위 뒤섞임 확인',()=>get('수량: 11kg')===''],['항목 접두어 분리',()=>get('예상수량: 12')===undefined],['중복 원문 후보 수',()=>candidates(['수량 1','수량 3'],num).length===2]
 ])
 const d=s.cycleDrafts?.[0],bk=JSON.parse(d.value),invalid=x=>!validBackup(JSON.stringify({...bk,...x}))
 await run(25,[
 ['저장본 JSON 재해석',()=>validBackup(d.value)],['최초 번호 유지',()=>r.series==='5조-'+bk.caseId],
 ['저장본 원자료 3건',()=>bk.documents.length===3],['원본 통합문서 포함',()=>bk.orig.b64.length>100000],
 ['저장본 이력 보존',()=>bk.log.length===25],['저장본 개정 표기',()=>bk.opts.rev==='R01'&&bk.initialCheck.total===1211],
 ['저장본 경고 유지',()=>bk.reviewWarnings.length===1],['다른 업무 파일 보류',()=>invalid({app:'other'})],
 ['불완전 저장 거부',()=>!validBackup('{')],['메뉴 재진입 자동복원',async()=>{await go('scan');await until(()=>q('.cycleRestore'));q('.cycleRestore').click();await until(()=>q('#cycleFrame')?.dataset.restored==='1');return true}]
 ])
 const m={before:60,after:40,count:4,rework:1},n={before:45,after:20,count:3,rework:2},both=productivity([m,n])
 await run(26,[
 ['절감 합산',()=>both.saved===45],['시간당 처리 합계',()=>both.density===7],['재작업 실측 합계',()=>both.rework===3],
 ['빈 표본 미산정',()=>productivity([]).density===null],['시간 증가 보존',()=>productivity([{...m,after:90}]).saved===-30],
 ['생산성 소수점',()=>productivity([{...m,after:90}]).density===2.67],['관리자 표 진입',async()=>{await go('results');return q('article').innerText.includes('후속 인수 현황')}],
 ['실측 입력 영역',()=>q('#measure5').elements.length===9],['측정 전 기대성과 미표시',()=>q('article').innerText.includes('실측 자료 없음')],
 ['실측값 저장 경로',()=>{['판독 시험',10,1,60,40,4,1,'원문 확인'].forEach((v,i)=>fill('#measure5 [name=m'+i+']',String(v)));q('#measure5').requestSubmit();return state().measured5.at(-1).after===40}]
 ])
 for(const [page,selector] of [['results','#measure5'],['scan','#openCycle'],['relay','#inFiles'],['library','#docs'],['settings','#secret'],['market','#classify']]){
  await go(page)
  await test(27,'1.5 화면 · '+page,async()=>{await until(()=>q(selector));return document.documentElement.scrollWidth<=innerWidth+1})
  await test(27,'1.5 외부 요청 없음 · '+page,()=>office('info').blocked===0&&location.protocol==='fuel:'&&!!q('nav a.on[href="#'+page+'"]'))
 }
}
