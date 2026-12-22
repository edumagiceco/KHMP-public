import {merge,create,impact} from './flow.js'
import {hash,extract,hwpx,sheet,buyZip,download} from './files.js'
import {unzipSync} from './assets/vendor/fflate.js'
import {readQuarter} from './assets/reader.js'
export async function run(){
 const results=[],q=k=>document.querySelector(k),state=()=>JSON.parse(office('read')),wait=ms=>new Promise(r=>setTimeout(r,ms))
 const expect=(ok,label)=>{if(!ok)throw Error(label+' / '+(q('#toast')?.innerText||''));results.push(label)}
 async function until(fn){for(let i=0;i<240;i++){if(fn())return;await wait(100)}throw Error('timeout '+String(fn).slice(0,70))}
 const capture=async(name,anchor)=>{
  await document.fonts.ready
  document.documentElement.style.scrollBehavior='auto'
  document.body.style.scrollBehavior='auto'
  if(anchor)anchor.scrollIntoView({block:'start',behavior:'instant'})
  else window.scrollTo({top:0,behavior:'instant'})
  await wait(900)
  office('capture',name)
  await until(()=>office('captured',name))
 }
 const fill=(k,v)=>{const el=q(k);if(!el)throw Error(location.hash+" "+k+" "+q("#toast").textContent);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}
 const click=k=>q('[data-op="'+k+'"]').click()
 const go=async k=>{location.hash=k;await wait(250)}
 const put=(k,v)=>fill('[data-k="'+k+'"]',v)
 put('user','작성자');click('profile');await until(()=>q('.counts'));expect(state().user==='작성자','profile/sqlite')
 const aligned=()=>q('main').getBoundingClientRect().left>=q('aside').getBoundingClientRect().right&&document.documentElement.scrollWidth<=innerWidth+1
 expect(aligned()&&q('aside strong').scrollWidth<=q('aside strong').clientWidth+1,'home navigation clearance')
 await capture('home')
 await go('market');await until(()=>q('#scores tr'));expect(q('#scores').innerText.match(/일치/g)?.length===12,'12 model comparisons')
 expect(aligned(),'market navigation clearance');await until(()=>q('#newsHits tbody tr'));await capture('market')
 put('prev','100');put('curr','105');put('unit','가상 지수');put('period','2026Q4')
 const pdf=new File([await(await fetch('assets/samples/B.pdf')).blob()],'sample.pdf')
 const image=new File([await(await fetch('assets/samples/B.png')).blob()],'B.png')
 const text=await extract(pdf)
 expect(text.lines[0].includes('COUNT'),'PDF')
 const scan=await readQuarter(image,()=>{},1,'eng')
 expect(scan.row[2]==='30','image OCR')
 await go('library')
 const assign=files=>{const dt=new DataTransfer();files.forEach(f=>dt.items.add(f));q('#docs').files=dt.files;q('#docs').dispatchEvent(new Event('change'))}
 const c=document.createElement('canvas');c.width=650;c.height=95
 const pen=c.getContext('2d');pen.fillStyle='white';pen.fillRect(0,0,650,95);pen.fillStyle='black';pen.font='32px sans-serif';pen.fillText('SAMPLE 100',25,60)
 const jpeg=new File([await new Promise(res=>c.toBlob(res,'image/jpeg'))],'qa.jpg')
 q('#lang').value='eng';assign([pdf,pdf,jpeg])
 await until(()=>q('#hits')?.querySelectorAll('details').length===2)
 expect(q('#progress').textContent.includes('중복 제외'),'duplicate document filtered')
 fill('#search','qa.jpg');click('original')
 await wait(500)
 fill('#search','COUNT');expect(q('#hits').innerText.includes('sample.pdf'),'source text search')
 click('source');await until(()=>q('#sample'))
 put('citation',text.lines[0].slice(0,50).trim());put('opinion','교육용 원문 대조');click('createReport')
 await until(()=>state().reports.length===1)
 const market=state().reports[0]
 expect(market.lines.some(t=>t.includes('5.00%')),'report and 5 percent change')
 await go('people');put('name','가상 담당자');put('org','시험 기관');put('met','2026-12-22');put('memo','후속 검토 기록');click('person')
 fill('#personSearch','시험 기관');expect(q('#matches').innerText.includes('후속 검토 기록'),'contact search')
 const h=await hwpx('문서 대조',['시험 항목 1234'])
 expect((await extract(new File([h],'qa.hwpx'))).lines.join('').includes('시험 항목 1234'),'HWPX roundtrip')
 download('qa.hwpx',h)
 const x=await sheet([['대장','값'],['기준',123]])
 expect((await extract(new File([x],'qa.xlsx'))).lines.join('').includes('123'),'XLSX roundtrip');download('qa.xlsx',x)
 await go('buy')
 const purchase=async n=>{
 put('volume',n);put('limit','2027-01-01');put('delivery','2027-02-01');put('reason','검토 사유')
 click('template');q('#buyPreset').selectedIndex=1;q('#fillPreset').click();click('purchase')
 await wait(100)
 expect(state().buy.at(-1)?.volume===n,'purchase '+n)
 }
 expect(q('#purchaseSource').value==='','purchase source explicit')
 fill('#purchaseSource',market.id)
 await purchase('100');const b=state().buy.at(-1)
 expect(b.source===market.id,'purchase report ID retained')
 const pack=await buyZip(b);expect(Object.keys(unzipSync(pack)).length===6,'five exports + manifest');download('qa.zip',pack)
 await go('ledger');await until(()=>q('#register'));fill('[name=period]','2027Q1');q('[name=link]').click();fill('[name=note]','행 대조 완료');q('#register button').click()
 await until(()=>state().ledger4.length===1)
 const ledger=state().ledger4[0];expect(ledger.link===b.id,'linked ledger')
 const sync=async obj=>{office('write',JSON.stringify(obj));await (await import('./desk.js')).syncRestored()}
 const work=async(k,old,deny=false)=>{
 await go('relay');fill('#pick',k);fill('#peers','검토자,동료');fill('#note','정정 사유와 자료 확인')
 if(old)q('[data-op=jobRevise][data-id="'+old+'"]').click()
 else click('jobStart')
 let s=state(),j=s.jobs.find(x=>x.key===k)
 expect(!!j,'request V'+j?.rev)
 let duplicate=false
 for(const user of ['검토자','동료']){
 const {integrate,withProof}=await import('./work150.js')
 const other=await integrate({user,jobs:[],buy:[],ledger4:[],reports:[],people:[],scan5:[],docs:[]},office('open',office('package',withProof(s,j))),merge)
 fill('#note','합성 문서 검토 의견')
 create({s:other,save(){},render(){}},deny?'jobNo':'jobYes',j.id)
 const reply=office('open',office('package',{id:j.id,rev:j.rev,token:j.token,owner:s.user,vote:other.jobs[0].votes.find(t=>t.by===user)}))
 merge(s,reply)
 try{merge(s,reply)}catch{duplicate=true}
 if(deny)break
 }
 expect(duplicate,'blocked duplicate')
 if(!deny)create({s,save(){},render(){}},'jobClose',j.id)
 expect(j.stage===(deny?'반려':'종결'),'decision '+j.stage)
 return s
 }
 // Each file exchange uses a detached copy of durable records. Restore through the same IPC path.
 let s=await work(b.id);const parent=s.jobs[0].id
 await sync(s)
 s=await work(ledger.key+' V1');const child=s.jobs[1].id;await sync(s)
 await go('buy');await purchase('101')
 s=await work(state().buy.at(-1).id,parent,true);await sync(s)
 await go('buy');put('reason','반려 후 재검토');await purchase('101')
 s=await work(state().buy.at(-1).id,parent)

 expect(impact(s).length===1,'affected ledger flagged');await sync(s)
 const pendingCard=[...document.querySelectorAll('article [data-case] .upCard')].find(x=>x.innerText.includes('재검토 필요'))
 await capture('review',pendingCard)
 fill('#pick',b.id);fill('#peers','검토자');fill('#note','과거 판본')
 let stopped=false
 try{create({s,save(){},render(){}},'jobStart','')}catch(err){stopped=err.message.includes('대체된')}
 expect(stopped,'blocked superseded document')
 await go('ledger');await until(()=>q('#register'));fill('[name=period]','2027Q1');q('[name=link]').click();fill('[name=note]','변경 대장');q('#register button').click()
 await until(()=>state().ledger4.length===2)
 s=await work(ledger.key+' V2',child)
 expect(impact(s).length===0&&s.jobs.every(x=>x.stage==='종결'),'all closed');await sync(s)
 const closedCard=[...document.querySelectorAll('article [data-case] .upCard')].find(x=>x.innerText.includes('수신 기준 전체 완료'))
 expect(!!closedCard&&aligned(),'closure status and navigation clearance')
 await capture('complete',closedCard)
 await go('team3');await until(()=>q('iframe'))
 await until(()=>q('iframe')?.dataset.ready==='1')
 q('iframe').contentWindow.postMessage({type:'t3-load',batch:true},'*')
 await until(()=>state().snapshot&&JSON.parse(state().snapshot).result.issues.length===4)
 expect(q('#admin').innerText.includes('원본 경고 4건'),'r61 batch 12 / issues 4');await capture('admin')
 for(let i=0;i<4;i++)put('issue'+i,'합성 사례 대조 대기')
 put('t3note','행정 검토 예제')
 click('admin')
 await until(()=>state().reports.some(x=>x.title.includes('후행주기')))
 expect(state().reports.at(-1).lines.length>=8,'administrative report')
 await go('buy')
 expect(q('#purchaseSource').options.length===2&&q('#purchaseSource').value===market.id,'administrative report excluded')
 await go('scan');await until(()=>q('#sample'));q('#sample').click();await until(()=>q('#apply'));expect(!!q('#cells'),'scan preview')
 q('#cells input[value="2"]').click()
 q('#apply').click();expect(!state().scan5.length,'flagged selection blocked')
 q('#checkFlag').click();q('#apply').click();await until(()=>state().scan5.length===1)
 expect(state().scan5[0].row.join(',')==='A,2026Q3,30,7','only selected count changed')
 const backup=office('backup')
 let rejected=false
 try{office('open',backup)}catch{rejected=true}
 expect(rejected,'wrong type rejected')
 const old=state()
 const invalid={...old};delete invalid.reports
 let refused=false
 try{office('write',JSON.stringify(invalid))}catch{refused=true}
 expect(refused&&state().reports.length===old.reports.length,'invalid structure preserves database')
 const {draft}=old
 office('write',JSON.stringify({...old,draft:{...draft,marker:'after'}}))
 expect(state().draft.marker==='after','saved new revision')
 office('restore',backup);expect(state().buy[0].id===b.id&&!state().draft.marker,'backup restore')
 const cases=[]
 const test=async(group,label,fn)=>{
  const start=performance.now();let pass=false,detail=''
  try{const value=await fn();pass=!!value;if(!pass)detail='결과 불일치'}catch(err){detail=err.message}
  cases.push({id:cases.length+1,group,label,pass,detail,ms:Math.round(performance.now()-start)})
 }
 const context={test,go:async key=>{if(location.hash==='#'+key){await (await import('./desk.js')).syncRestored();await wait(140)}else await go(key)},until,fill,put,click,wait,state,sync,q}
 let more={}
 for(const key of ['qaDocs','qaFlow','qaCore','qaTransfer','qaMore','qaNew','qaPrecision']){
  try{const output=await (await import('./'+key+'.js'))[key]({...context,test:['qaDocs','qaFlow','qaCore'].includes(key)?((g,...args)=>test(g===13?15:g>=5?g+1:g,...args)):test});if(key==='qaNew')more=output}catch(e){cases.push({group:0,label:key,pass:false,detail:e.message+' '+e.stack.slice(0,250)})}
 }
 const expected=[...Object.keys(more),'qa.hwpx','qa.xlsx','qa.jpg','qa.zip']
 for(let i=0;i<200&&!expected.every(name=>office('ready',name));i++)await wait(100)
 const cycle={}
 await go('scan');await until(()=>q('#openCycle'))
 q('#openCycle').click()
 const frame=q('#cycleFrame')
 frame.src='team5.html#test'
 await until(()=>frame.dataset.ready==='1')
 frame.contentWindow.postMessage({type:'qa-cycle'},'*')
 for(let i=0;i<700&&!frame.dataset.qa;i++)await wait(100)
 const res=JSON.parse(frame.dataset.qa||'{}')
 if(!res.checks)throw Error('5조 실행 확인 '+(res.error||q('#cycleStatus').innerText))
 Object.assign(cycle,res.checks)
 const verify=(message,ok)=>{if(!ok)throw Error(message);cycle[message]=true}
 await until(()=>q('#commitCycle'))
 verify('3조 필수 열 확인',q('#cycleStatus').innerText.includes('82건 / 필수값 누락 0건'))
 await capture('team5',q('#cycleStatus'))
 q('#commitCycle').click()
 verify('검토 의견 누락 방지',q('#cycleStatus').innerText.includes('4자'))
 fill('#cycleMemo','합성 예제 차이 확인 요청')
 q('#commitCycle').click()
 await until(()=>state().reports.some(t=>t.category==='cycle'))
 const testState=state(),report5=testState.reports.at(-1)
 verify('자료함 근거 연결',testState.docs.some(t=>t.id===report5.refs[0].id))
 verify('일정·개정과 조건 구분',report5.lines.some(t=>t.includes('주기 조건 9건'))&&report5.lines.filter(t=>t.startsWith('주기 조건 ·')).length===9)
 verify('기술 재확인 표시',report5.title.includes('기술 재확인 1건'))
 verify('해소되지 않은 경고 보존',report5.exceptions.length===1&&report5.lines.join('').includes('마루6'))
 const {act,complete,packet}=await import('./flow.js')
 const review=act(testState,'jobStart','',{pick:report5.id,peers:'검토5',note:'개정 검토'})
 for(const [i,k] of review.data.review.pending.entries())act(testState,'jobDisposition',review.id,{issue:i,note:'검토자 대조 및 전문 검토 이관 기록 '+k})
 const receiver={...testState,user:'검토5',jobs:[],docs:[],reports:[]}
 merge(receiver,office('open',office('package',packet(testState,review.id))))
 let held=false
 try{act(receiver,'jobYes',review.id,{note:'근거 없음'})}catch{held=true}
 if(!held)throw Error('근거 없이 승인됨')
 receiver.docs=structuredClone(testState.docs)
 act(receiver,'jobYes',review.id,{note:'자료 차이 메모 확인'})
 merge(testState,office('open',office('package',packet(receiver,review.id))))
 act(testState,'jobClose',review.id,{note:'합성 자료 행정 검토 완료'})
 verify('독립 회신과 종결',complete(testState,review))
 await go('results')
 verify('보고서 보관함 조회',q('article').innerText.includes('주기계획 검토'))
 for(const [name,pass] of Object.entries(cycle))await test(17,'5조 통합 · '+name,()=>pass)
 const original=await new Promise((resolve,reject)=>{
 const f=document.createElement('iframe');f.style='position:fixed;left:-2400px;width:1350px;height:900px';f.setAttribute('sandbox','allow-scripts allow-downloads allow-modals')
 const timer=setTimeout(()=>reject(Error('원본 시험 시간 초과')),150000)
 function receive(e){
 if(e.source!==f.contentWindow||e.data?.type!=='qa-original')return
 clearTimeout(timer);window.removeEventListener('message',receive);f.remove();resolve(e.data)
 }
 window.addEventListener('message',receive);f.src='qaOriginal.html';document.body.append(f)
 })
 for(const row of original.cases)cases.push({...row,id:cases.length+1,group:18,label:'원본 · '+row.label})
 if(original.error)cases.push({group:0,label:'원본 실행',pass:false,detail:original.error})
 await (await import('./qaFlow150.js')).qaFlow150({test})
 await (await import('./qa150.js')).qa150({...context,go:context.go,audit:res.audit,review,report5})
 return {cycle,more,extra:await (await import('./qaFlow.js')).conflictAudit(),cases,results,digests:{'qa.jpg':await hash(await jpeg.arrayBuffer()),'qa.hwpx':await hash(h),'qa.xlsx':await hash(x),'qa.zip':await hash(pack)}}
}
