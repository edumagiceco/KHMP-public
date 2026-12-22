"""Build offline assets from an explicit allowlist in the Resolution distribution."""
from pathlib import Path
import os,zipfile,shutil,subprocess,gzip,json,re,hashlib
w=Path(__file__).resolve().parent
root=w.parent
target=Path(os.environ['DEST'])
app=target/'resources/app'
assert target.is_dir() and not app.exists()
shutil.copytree(w/'app',app,ignore=shutil.ignore_patterns('.*','__pycache__','*.pyc','*.sqlite*','*.log'))
ui=app/'ui';a=ui/'assets';a.mkdir(exist_ok=True)
z=zipfile.ZipFile(root/'delivery/web.zip')
def read(n):return z.read('html/ai4pm/'+n)
def text(n):return read(n).decode()
def put(n,data):
 f=ui/n;f.parent.mkdir(exist_ok=True,parents=True);f.write_bytes(data.encode() if isinstance(data,str) else data)
from templates import assets
assets(root,put)
for n in z.namelist():
 if n.startswith('html/ai4pm/assets/vendor/'):put(n[11:],z.read(n))
for n in 'app.css ux.css uxplus.css quarterdesk.css team1.css team3.css desk.css report.css actual.css connect.css control.js changes.js reader.js operations.js eia.json samples/B.png samples/B.pdf samples/five.xlsx office/briefing.hwpx office/table.xlsx team3-notice.txt'.split():
 put('assets/'+n,read('assets/'+n))
control=text('assets/control.js').replace('return {ok:value===v','return {field:i,value,ok:value===v').replace('/수량'+chr(92)+'s*','/(?<![가-힣A-Za-z])수량'+chr(92)+'s*')
for term in [r'(?:제출\s*)?마감', '통화', '인도일']:
 control=control.replace('/'+term+r'\s*','/(?<![가-힣A-Za-z])'+term+r'\s*') if term!='(?:제출\\s*)?마감' else control.replace('/'+term+'일?', '/(?<![가-힣A-Za-z])'+term+'일?')
control=control.replace('[·;|]',r'[·;|。]|[.,](?=\\s|$)|[A-Z]{1,3}\\d+\\s')
put('assets/control.js',control)
put('assets/icons.js',text('assets/experience.js').split('const tasks =')[0])
five=text('assets/five.js').split(' const [data,t3,stats]')[0]+'}\n'
five=re.sub("import .*?from './(?:client|relay).js.*?\n",'',five)
five=five[:five.index('const get=')]+"""const get=async()=>({rows:[]})
"""+five[five.index('const num='):]
five=five[:five.index('export async function checkLink')]+"""const checkLink=async()=>true
"""+five[five.index("const fields="):]
five=five.replace('합성 실습 · 현재 작업은 브라우저 보관','내 PC에 저장').replace('서버에 판본 저장','업무 인계').replace('#common','#home')
five=five.replace('href="#changes">기존 변경 대조','href="#relay">변경 영향·인계').replace('#handover','#relay')
five=five.replace("a.plan.value=a.plan.dataset.before||'';", "if(a.plan.dataset.before!=null)a.plan.value=a.plan.dataset.before;")
five=five.replace("const changed=x=>staleLedger(x,allPass,top('buy'),ok&&fresh())","const changed=x=>{const j=s.jobs.find(t=>t.kind==='대장'&&t.key===x.key+' V'+x.rev);if(j?.parent)return s.jobs.some(p=>p.id===j.parent&&p.target!==j.parentBasis);return !!x.link&&!s.buy.some(b=>b.id===x.link)}")
put('assets/five.js',five)
put('assets/reader.js',text('assets/reader.js').replace('async function ocr(','export async function ocr('))
db=json.loads(gzip.decompress(read('lib/team1.json.gz')))
put('assets/analysis.json',json.dumps({k:db[k] for k in ['models','pred','validation','months','rules','news','archive','lags','texts','topics','trade','annual']},ensure_ascii=False))
t=text('team3.php')
bridge='<?php '+t[t.index('$html=gzdecode'):].replace("__DIR__.'/lib/", "'"+str(root/'dothome/lib')+"/")
for n in ['team3','team3samples','t3replies']:assert read('lib/'+n+'.gz')==(root/f'dothome/lib/{n}.gz').read_bytes()
put('team3.html',subprocess.check_output(['php'],input=bridge.encode()).replace(b'await collectEdition(0);return',b'await collectEdition([0,1,2].includes(e.data.editionIndex)?e.data.editionIndex:0);return'))
for path in (w/'team5/public').iterdir():
 if path.name in ['team5.html','qaOriginal.html','HWR_LICENSE','notices.txt','manual.txt']:put(path.name if path.suffix=='.html' else 'team5/'+path.name,path.read_bytes())
assert (ui/'team5.html').is_file()
put('cycle140.js',(root/'dothome/assets/cycle140.js').read_bytes())
put('cycleReader.html',gzip.decompress(read('lib/team3.gz')).replace(b'</body>',b'<script>'+(root/'dothome/lib/cycleReader.js').read_bytes()+b'</script></body>'))
page=text('index.php').split('\n',1)[1]
page='\n'.join(l for l in page.splitlines() if '.css' not in l or (ui/l.split('href="')[1].split('"')[0].split('?')[0]).exists())
page=page[:page.index('<footer>')]+'''<footer>연료실 업무지원 시스템<br>개인 PC · 오프라인</footer></aside>
<main><header></header><article></article></main><div id="toast" role="status"></div>
<script type="module" src="desk.js"></script></body></html>'''
put('index.html',page.replace('AI4PM','FuelOffice').replace('</head>','<link rel="stylesheet" href="desktop.css"></head>'))
for p in ui.rglob('*'):
 if p.is_file() and p.suffix in ('.js','.html','.json') and 'vendor' not in p.parts:
  assert not re.search(rb'api\.openai|api\.php|sk-proj-|[a-z0-9-]+\.dothome|/Users/[^/]+/|DOTHOME_PW',p.read_bytes()),p
print('allowlisted offline files',sum(p.is_file() for p in app.rglob('*')))
