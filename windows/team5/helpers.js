let backupMode=false
function autosave(){
 if(hosted||!S.wb)return
 const dirty=S.dirty,message=$('status').textContent,cls=$('status').className
 try{backupMode=true;saveJson()}finally{backupMode=false;S.dirty=dirty;status(message,cls)}
}
function remember(name,u8){
 if(u8.length>32*1024*1024)throw Error('원본은 32MB 이하로 나누세요.')
 const b64=b64enc(u8)
 if(!S.documents.some(d=>d.b64===b64))S.documents.push({name,b64})
}
function recordCell(sheet,cell,before,after,label,unit,cyc,file){
 const loc=sheet+'!'+cell,at=new Date().toLocaleString('ko-KR')
 const memo=[unit,cyc?'C-'+cyc:'',label,loc,String(before??'')+' → '+String(after??''),file].filter(Boolean).join(' · ')
 S.log.push({kind:'condition',unit,cyc,loc,at,before,after,memo})
}
function inspectOutput(a,b){
 const load=data=>XLSX.read(data,{type:'array',cellFormula:true,cellStyles:true})
 const x=load(a),y=load(b)
 let formulas=0,changed=0,styles=0
 if(JSON.stringify(x.SheetNames)!==JSON.stringify(y.SheetNames)){status('시트 구조 불일치 · 저장 보류','warn');return false}
 for(const name of x.SheetNames){
  const before=x.Sheets[name],after=y.Sheets[name]
  for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
   if(k.startsWith('!'))continue
   if(before[k]?.f)formulas++
   if(before[k]?.f!==after[k]?.f)changed++
   if(before[k]&&after[k]&&JSON.stringify(before[k].s)!==JSON.stringify(after[k].s))styles++
  }
 }
 const summary='시트 '+x.SheetNames.length+'개 · 원본 수식 '+formulas+'개 · 수식 차이 '+changed+'건 · 셀 스타일 차이 '+styles+'건'
 $('cycleNote').textContent=summary
 return !(changed||styles)||confirm(summary+' · 변경 사본을 저장해 직접 검토할까요?')
}
window.addEventListener('message',ev=>{
 if(hosted||ev.source!==parent||ev.data?.type!=='cycle-restore')return
 const x=JSON.parse(ev.data.value)
 if(x?.app==='cycleplan'&&x.caseId)loadFile(new File([ev.data.value],'복원.json'))
})
