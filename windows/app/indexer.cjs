module.exports=db=>{
 db.exec('CREATE TABLE IF NOT EXISTS doc_pages(id TEXT,page INT,txt TEXT,PRIMARY KEY(id,page))')
 let fts=true
 try{db.exec("CREATE VIRTUAL TABLE IF NOT EXISTS page_search USING fts5(id UNINDEXED,page UNINDEXED,txt,tokenize='trigram')")}catch{fts=false}
 let last=''
 function sync(docs){
  const key=docs.map(x=>x.id+require('node:crypto').createHash('sha256').update(JSON.stringify(x.lines)).digest('hex')).join('|')
  if(last===key&&key)return
  const live=new Set(docs.map(x=>x.id))
  const before=new Set(db.prepare('SELECT DISTINCT id FROM doc_pages').all().map(x=>x.id))
  for(const id of before)if(!live.has(id)){
   db.prepare('DELETE FROM doc_pages WHERE id=?').run(id)
   if(fts)db.prepare('DELETE FROM page_search WHERE id=?').run(id)
  }
  for(const doc of docs){
   if(before.has(doc.id)){
    const old=db.prepare('SELECT txt FROM doc_pages WHERE id=? ORDER BY page').all(doc.id)
    if(old.length===doc.lines.length&&old.every((x,i)=>x.txt===doc.lines[i]))continue
    db.prepare('DELETE FROM doc_pages WHERE id=?').run(doc.id)
    if(fts)db.prepare('DELETE FROM page_search WHERE id=?').run(doc.id)
   }
   doc.lines.forEach((text,i)=>{
    db.prepare('INSERT INTO doc_pages VALUES(?,?,?)').run(doc.id,i+1,text)
    if(fts)db.prepare('INSERT INTO page_search VALUES(?,?,?)').run(doc.id,i+1,text)
   })
  }
  return key
 }
 function search(term){
  const q=String(term).trim()
  if(!q)return []
  if(fts&&q.length>=3)return db.prepare("SELECT id,page FROM page_search WHERE page_search MATCH ? ORDER BY id,page").all('"'+q.replaceAll('"','""')+'"')
  return db.prepare('SELECT id,page FROM doc_pages WHERE instr(lower(txt),lower(?))>0 ORDER BY id,page').all(q)
 }
 function usage(){
  return {...db.prepare('SELECT COUNT(*) AS originals,coalesce(sum(length(bytes)),0) AS bytes FROM sources').get(),pages:db.prepare('SELECT COUNT(*) AS n FROM doc_pages').get().n,fts}
 }
 return {sync,search,usage,mark:key=>{if(key!==undefined)last=key}}
}
