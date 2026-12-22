const fs=require('node:fs'),crypto=require('node:crypto')
const digest=b=>crypto.createHash('sha256').update(b).digest('hex')
module.exports=db=>{
 db.exec('CREATE TABLE IF NOT EXISTS sources(id TEXT PRIMARY KEY, bytes BLOB NOT NULL)')
 const put=(id,b)=>{
 if(b.length>33554432||digest(b)!==id)throw Error('원본 크기 또는 식별값 오류')
 db.prepare('INSERT OR IGNORE INTO sources VALUES(?,?)').run(id,b)
 }
 const get=id=>{
 const b=db.prepare('SELECT bytes FROM sources WHERE id=?').get(id)?.bytes
 if(!b||digest(b)!==id)throw Error('원본 누락 또는 손상')
 return Buffer.from(b)
 }
 function dump(file,s){
 const fd=fs.openSync(file,'wx')
 try{
 const hw=b=>{const h=Buffer.alloc(4);h.writeUInt32LE(b.length);fs.writeFileSync(fd,h);fs.writeFileSync(fd,b)}
 const meta=Buffer.from(JSON.stringify(s))
 hw(Buffer.from('FO11'+digest(meta)));hw(meta)
 for(const doc of s.docs)hw(doc.raw?Buffer.from(doc.raw,'base64'):get(doc.id))
 fs.fsyncSync(fd)
 }finally{fs.closeSync(fd)}
 }
 function load(file,store){
 const fd=fs.openSync(file,'r')
 const take=max=>{const h=Buffer.alloc(4);if(fs.readSync(fd,h)!==4||h.readUInt32LE()>max)throw Error('파일 크기 오류')
 const b=Buffer.alloc(h.readUInt32LE());if(fs.readSync(fd,b)!==b.length)throw Error('불완전한 파일');return b}
 try{
 const header=take(68).toString(),meta=take(384*1024*1024)
 if('FO11'+digest(meta)!==header)throw Error('백업 메타데이터 오류')
 const s=JSON.parse(meta)
 db.exec('BEGIN IMMEDIATE')
 try{
 for(const doc of s.docs){put(doc.id,take(33554432));delete doc.raw}
 if(fs.readSync(fd,Buffer.alloc(1)))throw Error('백업 형식 오류')
 store(JSON.stringify(s),true,true)
 db.exec('COMMIT')
 }catch(err){db.exec('ROLLBACK');throw err}
 }finally{fs.closeSync(fd)}
 }
 return {put,get,dump,load,exists:id=>!!db.prepare('SELECT 1 FROM sources WHERE id=?').get(id)}
}
