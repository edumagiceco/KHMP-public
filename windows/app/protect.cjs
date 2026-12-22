const crypto=require('node:crypto')
module.exports=function protect(mode,{password,text}){
 if(typeof password!=='string'||password.length<12||password.length>256)throw Error('암호는 12~256자입니다.')
 const lock=mode==='protect'
 const b=Buffer.from(text,lock?'utf8':'base64')
 if(!lock&&b.length<44)throw Error('보호 파일 형식 오류')
 if(lock&&b.length>134*1024**2)throw Error('보호 파일 용량 초과 · 자료를 나누세요.')
 const salt=lock?crypto.randomBytes(16):b.subarray(0,16)
 const iv=lock?crypto.randomBytes(12):b.subarray(16,28)
 const key=crypto.scryptSync(password,salt,32,{N:131072,maxmem:192*1024*1024})
 try{
  if(lock){
   const c=crypto.createCipheriv('aes-256-gcm',key,iv)
   return Buffer.concat([salt,iv,c.update(b),c.final(),c.getAuthTag()]).toString('base64')
  }
  const c=crypto.createDecipheriv('aes-256-gcm',key,iv)
  c.setAuthTag(b.subarray(-16))
  return Buffer.concat([c.update(b.subarray(28,-16)),c.final()]).toString()
 }catch{throw Error('암호 또는 보호 파일을 확인하세요.')}finally{key.fill(0)}
}
