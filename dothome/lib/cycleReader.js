window.addEventListener('message',async e=>{
 if(e.source!==parent||e.data?.type!=='read-cycle'||!(e.data.bytes instanceof Uint8Array)||e.data.bytes.length>8e6)return
 try{
  const {rows}=await SF.readPlan(new File([e.data.bytes],'주기계획.xlsx'))
  parent.postMessage({type:'cycle-receipt',rows:rows.length,missing:rows.filter(r=>!(r.key&&r.start&&r.end&&r.cycle)).length},'*')
 }catch{parent.postMessage({type:'cycle-receipt',rows:0},'*')}
})
