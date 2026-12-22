const {split,full}=require('./passages.cjs')
const {app,BrowserWindow,protocol,session,ipcMain,dialog,Menu,shell}=require('electron')
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const loaded=new Set()
const root=path.join(__dirname,'ui'),origin='fuel://office/'
protocol.registerSchemesAsPrivileged([{scheme:'fuel',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true,allowServiceWorkers:false}}])
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-sync')
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND')
app.disableHardwareAcceleration()
const check=process.argv.includes('--self-test')
const data=check?fs.mkdtempSync(path.join(app.getPath('temp'),'FuelQA-')):path.join(process.env.LOCALAPPDATA||app.getPath('appData'),'FuelOffice')
fs.mkdirSync(data,{recursive:true})
app.setPath('userData',data)
if(!app.requestSingleInstanceLock())app.quit()
else start()
let indexer,vault,win,db,blocked=0
const written=new Set()
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const envelope=(type,obj)=>{const body=JSON.stringify(obj);return JSON.stringify({type,version:1,hash:hash(body),body})}
function unpack(text,type){
 const v=JSON.parse(text)
 if(v.type!==type||v.version!==1||hash(v.body)!==v.hash)throw Error('파일 형식·버전 또는 무결성 오류')
 return JSON.parse(v.body)
}
function store(str,restore=false,nested=false){
 if(Buffer.byteLength(str)>384*1024*1024)throw Error('원문 포함 한도 384MB · 자료를 정리하세요.')
 const s=JSON.parse(str)
 if(s.schema!==1||!Array.isArray(s.jobs)||!Array.isArray(s.docs)||!Array.isArray(s.buy)||!Array.isArray(s.ledger4))throw Error('호환되지 않는 업무자료입니다.')
 const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
 const list=(k,keys)=>Array.isArray(s[k])&&s[k].every(x=>record(x)&&keys.every(t=>Object.hasOwn(x,t)))
 if(!record(s.draft)||!list('reports',['id','title','lines'])||!list('people',['id','name','met'])||!list('scan5',['row','rev'])||
    !list('docs',['id','name','lines'])||!list('buy',['id','table','lines','sections'])||!list('ledger4',['code','key','rev'])||
    !list('jobs',['id','stage','owner','history','events','votes','reviewers','data'])||
    s.jobs.some(j=>!Array.isArray(j.events)||!j.events.length||!j.events.every(record)||!Array.isArray(j.history)||!Array.isArray(j.votes)||!Array.isArray(j.reviewers))||
    [...s.docs,...s.reports,...s.buy].some(x=>!Array.isArray(x.lines))||typeof s.device!=='string')throw Error('저장 형식이 맞지 않습니다. 백업 파일을 확인하세요.')
 for(const doc of s.docs){
   if(doc.raw&&restore){vault.put(doc.id,Buffer.from(doc.raw,'base64'));delete doc.raw}
   if(!doc.raw&&!vault.exists(doc.id))throw Error('원본 파일이 누락되었습니다.')
 }
 if(restore)str=JSON.stringify(s)
 const old=db.prepare('SELECT body FROM desk WHERE id=1').get()
 const day=new Date().toISOString().slice(0,10)
 if(!nested)db.exec('BEGIN IMMEDIATE')
 try{
  if(restore&&old)db.prepare('INSERT OR REPLACE INTO backups VALUES(?,?)').run(new Date().toISOString(),old.body)
  if(old)db.prepare('INSERT OR IGNORE INTO backups VALUES(?,?)').run(day,old.body)
  const indexed=indexer.sync(s.docs)
  str=split(db,s)
  if(Buffer.byteLength(str)>128*1024**2)throw Error('업무 상태 128MB 초과')
  db.prepare('INSERT OR REPLACE INTO desk VALUES(1,?)').run(str)
  db.exec('DELETE FROM backups WHERE day NOT IN (SELECT day FROM backups ORDER BY day DESC LIMIT 7)');if(!nested){db.exec('COMMIT');indexer.mark(indexed)}else indexer.mark('')
 }catch(e){if(!nested)db.exec('ROLLBACK');throw e}
}
const read=()=>full(db,db.prepare('SELECT body FROM desk WHERE id=1').get()?.body||'null')
async function start(){
 await app.whenReady()
 try{
 db=new DatabaseSync(path.join(data,'office.sqlite'))
 db.exec('PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS passages(id TEXT PRIMARY KEY,body TEXT NOT NULL);CREATE TABLE IF NOT EXISTS desk(id INTEGER PRIMARY KEY,body TEXT NOT NULL);CREATE TABLE IF NOT EXISTS backups(day TEXT PRIMARY KEY,body TEXT NOT NULL)')
 if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('저장소 검사 실패')
 vault=require('./vault.cjs')(db)
 indexer=require('./indexer.cjs')(db)
 const prior=JSON.parse(read())
 if(prior){db.exec('BEGIN IMMEDIATE');const key=indexer.sync(prior.docs);db.exec('COMMIT');indexer.mark(key)}
 const ses=session.defaultSession
 ses.setPermissionRequestHandler((_wc,_p,cb)=>cb(false))
 ses.setPermissionCheckHandler(()=>false)
 ses.webRequest.onBeforeRequest((d,cb)=>{
  const cancel=!d.url.startsWith(origin)&&!d.url.startsWith('blob:fuel://office/')&&!/^(data:|about:blank)/.test(d.url)
  if(cancel)blocked++
  cb({cancel})
 })
 protocol.handle('fuel',r=>{
  const file=decodeURIComponent(new URL(r.url).pathname).slice(1)
  if(!/^[\w.\-/]+$/.test(file)||file.includes('..')||!r.url.startsWith(origin))return new Response('',{status:403})
  if(file==='qaOriginal.html'&&!check)return new Response('',{status:403})
  const mime={js:'text/javascript',css:'text/css',html:'text/html; charset=UTF-8',json:'application/json',pdf:'application/pdf',png:'image/png',gz:'application/octet-stream',txt:'text/plain'}
  const csp="default-src 'none'; connect-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data: blob:; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; form-action 'none'; base-uri 'none'; script-src 'self' 'wasm-unsafe-eval'"+(['team3.html','team5.html','qaOriginal.html','cycleReader.html'].includes(file)?" 'unsafe-inline' blob:":'')
  try{const contents=fs.readFileSync(path.join(root,file));loaded.add(file);return new Response(contents,{headers:{'Content-Type':mime[path.extname(file).slice(1)]||'application/octet-stream','Content-Security-Policy':csp,'Cache-Control':'no-store'}})}catch{return new Response('',{status:404})}
 })
 const permit=ev=>ev.senderFrame===win.webContents.mainFrame&&ev.senderFrame.url.startsWith(origin+'index.html')
 ipcMain.on('desk',(ev,op,value)=>{
  try{
   if(!permit(ev))throw Error('화면 확인 필요')
   let result=true
   if(check&&op==='captured'&&['home','review','market','complete','admin','team5'].includes(value))result=fs.existsSync(path.join(data,value+'.png'))
   else if(check&&op==='capture'&&['home','review','market','complete','admin','team5'].includes(value)){
    win.webContents.capturePage().then(img=>{if(!img.isEmpty())fs.writeFileSync(path.join(data,value+'.png'),img.toPNG())})
   }else if(check&&op==='ready')result=written.has(value)
   else if(check&&op==='capacity')result=require('./volume.cjs')(data)
   else if(check&&op==='resize'){
    const width=Number(value)
    if(width>=950&&width<=1600)win.setContentSize(width,710)
    result=win.getContentSize()
   }
   else if(op==='protect'||op==='unlock')result=require('./protect.cjs')(op,value)
   else if(check&&op==='compact')result={count:db.prepare('SELECT count(*) AS n FROM passages').get().n,refs:JSON.parse(db.prepare('SELECT body FROM desk WHERE id=1').get().body).docs.map(d=>({key:d.textKey,inline:Array.isArray(d.lines)}))}
   else if(op==='read')result=read()
   else if(op==='write')store(value)
   else if(op==='search')result=indexer.search(value)
   else if(op==='usage')result=indexer.usage()
   else if(op==='purge'){
    const keep=new Set(),texts=new Set()
    for(const {body} of db.prepare('SELECT body FROM desk UNION ALL SELECT body FROM backups').all()){
     const data=JSON.parse(body);for(const doc of data?.docs||[]){keep.add(doc.id);texts.add(doc.textKey)}
    }
    for(const {id} of db.prepare("SELECT id FROM passages").all())if(!texts.has(id))db.prepare("DELETE FROM passages WHERE id=?").run(id)
    result=0
    for(const {id} of db.prepare('SELECT id FROM sources').all())if(!keep.has(id)){db.prepare('DELETE FROM sources WHERE id=?').run(id);result++}
   }
   else if(op==='ingest')vault.put(value.id,Buffer.from(value.raw,'base64'))
   else if(op==='original')result=vault.get(value).toString('base64')
   else if(op==='archive'){
    const file=check?path.join(data,'test.foarchive'):dialog.showSaveDialogSync(win,{defaultPath:'연료실-'+Date.now()+'.foarchive',filters:[{name:'전체 자료',extensions:['foarchive']}]})
    if(file)vault.dump(file,JSON.parse(read()))
    result=!!file
   }else if(op==='unarchive'){
    const file=check?path.join(data,'test.foarchive'):dialog.showOpenDialogSync(win,{filters:[{name:'전체 자료',extensions:['foarchive']}],properties:['openFile']})?.[0]
    if(file)vault.load(file,store)
    result=!!file
   }else if(op==='backup'){
    const s=JSON.parse(read())
    if(!s)throw Error('프로필 등록 후 사용하세요.')
    let size=Buffer.byteLength(JSON.stringify(s))
    for(const doc of s.docs)if(!doc.raw){doc.raw=vault.get(doc.id).toString('base64');size+=doc.raw.length;if(size>110*1024*1024)throw Error('대용량 전체 백업을 사용하세요.')}
    result=envelope('backup',s)
   }
   else if(op==='package')result=envelope('work',value)
   else if(op==='open')result=unpack(value,'work')
   else if(op==='restore'||op==='undo'){
    const next=op==='undo'?db.prepare('SELECT body FROM backups WHERE day=?').get(value)?.body:JSON.stringify(unpack(value,'backup'))
    if(!next)throw Error('복원할 자료 없음')
    store(op==='undo'?full(db,next):next,true)
   }else if(op==='info')result={data,local:check?[...loaded]:[],dates:db.prepare('SELECT day FROM backups ORDER BY day DESC').all(),blocked}
   else if(op==='folder')shell.openPath(data)
   else throw Error('알 수 없는 요청')
   ev.returnValue={result}
  }catch(err){ev.returnValue={error:err.message}}
 })
 Menu.setApplicationMenu(null)
 win=new BrowserWindow({width:1440,height:950,minWidth:950,minHeight:680,title:'연료실 업무지원 시스템',backgroundColor:'#f4f7fa',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,spellcheck:false,webSecurity:true}})
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',ev=>ev.preventDefault())
 ses.on('will-download',(ev,item)=>{
   const name=path.basename(item.getFilename())
   if(!/\.(foenc|xlsm|xlsx|hwpx|pptx|pdf|zip|ai4pm|fuelbackup|txt|csv|json|png|jpe?g|docx)$/i.test(name))return ev.preventDefault()
   if(check){
    item.setSavePath(path.join(data,name))
    item.once('done',(_,status)=>{if(status==='completed')written.add(name)})
   }
   else item.setSaveDialogOptions({title:'업무 파일 저장',defaultPath:path.join(app.getPath('documents'),name)})
 })
 await win.loadURL(origin+'index.html')
 if(check){
  const log={os:process.platform,arch:process.arch,version:process.getSystemVersion(),runtime:process.versions.electron}
  try{const run=await win.webContents.executeJavaScript("import('./selftest.js').then(t=>t.run())");log.cycle=run.cycle;log.extra=run.extra;log.cases=run.cases;log.tests=run.results;log.digests={...run.digests,...run.more}}catch(e){log.error=e.stack?.slice(0,320)||e.message}
  try{
   const before=read()
   db.close()
   db=new DatabaseSync(path.join(data,'office.sqlite'))
   if(before==='null'||read()!==before||db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('SQLite reopen')
   log.reopened=true
   for(const filename of ['qa.hwpx','qa.xlsx','qa.zip','qa.jpg','market.hwpx','brief.pptx']){
    const part=fs.readFileSync(path.join(data,filename))
    if(hash(part)!==log.digests?.[filename]||part.length<500||(filename==='qa.jpg'?part.readUInt16BE()!==0xffd8:part.readUInt32LE()!==0x04034b50))throw Error('missing output '+filename)
   }
   const counts=[15,30,40,45,30,40,40,35,40,45,30,30,35,15,20,10,22,31,20,20,25,20,15,15,10,10,12]
   if(!log.cases||log.cases.length!==700||!log.cases.every(x=>x.pass)||counts.some((n,i)=>log.cases.filter(x=>x.group===i+1).length!==n))throw Error('700개 분류별 시험 미충족')
   if(!log.cycle||Object.keys(log.cycle).length<15)throw Error('5조 통합 확인 누락')
   if(blocked)throw Error('network request blocked')
  }catch(err){log.error=log.error||err.message}
  log.index=require('./indexer.cjs')(db).usage();log.session=path.basename(data)
  log.localCount=loaded.size;log.blocked=blocked;log.files=fs.readdirSync(data).filter(x=>/\.(xlsx|hwpx|zip|jpg|pptx)$/.test(x))
  const file='FuelOffice-test.json'
  try{fs.writeFileSync(path.join(path.dirname(app.getPath('exe')),file),JSON.stringify(log,null,2))}
  catch{const alt=path.join(data,file);fs.writeFileSync(alt,JSON.stringify(log,null,2));dialog.showErrorBox('저장 위치 변경','프로그램 폴더에 쓸 수 없어 임시 폴더에 시험 결과를 저장했습니다. '+alt)}
  app.quit()
 }
 }catch(e){dialog.showErrorBox('실행 오류',e.message);app.quit()}
}
app.on('second-instance',()=>{if(win){win.restore();win.focus()}})
app.on('window-all-closed',()=>app.quit())
app.on('will-quit',()=>db?.close())
