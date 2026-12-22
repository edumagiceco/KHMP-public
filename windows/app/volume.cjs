const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
module.exports=dir=>{
 const temp=fs.mkdtempSync(path.join(dir,'capacity-')),archive=path.join(temp,'sample.foarchive'),file=path.join(temp,'sample.sqlite')
 let db
 try{
  db=new DatabaseSync(file)
  const vault=require('./vault.cjs')(db),b=Buffer.alloc(10*1024*1024,32),docs=[]
  for(let n=0;n<100;n++){
   b.write('synthetic document '+String(n).padStart(3,'0'))
   const id=crypto.createHash('sha256').update(b).digest('hex')
   vault.put(id,b);docs.push({id,name:'sample-'+n+'.txt'})
  }
  vault.dump(archive,{docs});db.close();db=null
  fs.unlinkSync(file)
  db=new DatabaseSync(file)
  const fresh=require('./vault.cjs')(db)
  let ok=false
  fresh.load(archive,text=>{ok=JSON.parse(text).docs.length===100})
  return ok&&Number(db.prepare('SELECT SUM(length(bytes)) AS n FROM sources').get().n)===1000*1024*1024&&docs.every(({id})=>fresh.get(id).length===b.length)
 }finally{db?.close();fs.rmSync(temp,{recursive:true,force:true})}
}
