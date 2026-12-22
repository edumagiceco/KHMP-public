// Keep revisions of extracted text independently of source bytes (OCR can change).
const digest=b=>require('node:crypto').createHash('sha256').update(b).digest('hex')
function split(db,s){
 const ins=db.prepare('INSERT OR IGNORE INTO passages VALUES(?,?)')
 for(const doc of s.docs){
  const body=JSON.stringify(doc.lines),key=digest(body)
  ins.run(key,body)
  delete doc.lines;doc.textKey=key
 }
 return JSON.stringify(s)
}
function full(db,str){
 if(!str||!str.includes('"textKey"'))return str
 const s=JSON.parse(str),get=db.prepare('SELECT body FROM passages WHERE id=?')
 for(const doc of s.docs){
  if(!doc.textKey)continue
  const body=get.get(doc.textKey)?.body
  if(!body||digest(body)!==doc.textKey)throw Error('추출문 복원 검사 실패')
  doc.lines=JSON.parse(body);delete doc.textKey
 }
 return JSON.stringify(s)
}
module.exports={split,full}
