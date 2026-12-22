"""Produce a full offline edition and an authenticated sample-only web edition from submitted HTML."""
from pathlib import Path
import base64,gzip,json,re,sys,hashlib,zipfile
here=Path(__file__).resolve().parent
root=here.parents[1]
src=Path(sys.argv[1])
out=here/'public'
out.mkdir(exist_ok=True)
with zipfile.ZipFile(src) as z:
 def take(name):return z.read(next(k for k in z.namelist() if k.endswith('/'+name)))
 original=take('dist/주기계획_데모.html').decode()
 app=take('src/app.js').decode()
 assert app in original and all(take('src/'+k+'.js').decode() in original for k in ('engine','imp'))
 samples=[[n,base64.b64encode(take('sample/'+n)).decode()] for n in ['sample_oh_plan.pdf','sample_followup_plan.pdf','sample_longterm_oh.xlsx']]
 for name,path in [('THIRD_PARTY_NOTICES.md','notices.txt'),('assets/HWR_LICENSE','HWR_LICENSE'),('docs/사용설명서.md','manual.txt')]:
  (out/path).write_bytes(take(name))
 fixture=dict(samples)
 fixture['sample_cycle_plan.xlsx']=base64.b64encode(take('sample/sample_cycle_plan.xlsx')).decode()
 qa=(here/'qaOriginal.js').read_text().replace('__ORIGINAL_SAMPLES__',json.dumps(fixture))
 (out/'qaOriginal.html').write_text(original.replace('  window.__CPAPP = S;',qa+'\n  window.__CPAPP = S;'))
 for web in [False,True]:
  code=app.replace("function download(name, data, type) {","function download(name, data, type) { if(captureLink){captureReview(name,data);return;}")
  code=code.replace("S.wb = wb; S.opts","S.reviewWarnings=[]; S.wb = wb; S.opts").replace("S.wb = deserWb(o.wb);","S.reviewWarnings=o.reviewWarnings||[]; S.wb = deserWb(o.wb);").replace("app: 'cycleplan',","app: 'cycleplan',reviewWarnings:S.reviewWarnings,")
  code=code.replace("    status('자료를 반영했습니다:", """    S.reviewWarnings=[...new Set([...(S.reviewWarnings||[]),...miss,...gyeFull])];
    if(S.reviewWarnings.length){$('cycleNote').textContent='재확인 필요 · '+S.reviewWarnings.join(', ')+' · 요청과 반영 결과를 원문에서 확인하세요.';}
    status('자료를 반영했습니다:""")
  code=code.replace('<button id="impApply"', '<label><input type="checkbox" id="cycleChecked">원문·변경값 대조 완료</label><button id="impApply"').replace("$('impApply').onclick = applyImport;", """$('impApply').onclick = function(){if(!$('cycleChecked').checked){$('cycleChecked').parentElement.style.color='#b42318';$('cycleChecked').focus();return;}applyImport();};""")
  code=code.replace("nlog: S.log.length", "reviewWarnings:S.reviewWarnings,nlog: S.log.length").replace("S.wb = deserWb(u.wb);","S.reviewWarnings=u.reviewWarnings||[]; S.wb = deserWb(u.wb);")
  code=code.replace("function afterChange(markDirty) {","function afterChange(markDirty) { toParent({change:true}); $('cycleNote').textContent=S.reviewWarnings?.length?'재확인 필요 · '+S.reviewWarnings.join(', '):'변경된 내용을 다시 검사하세요.';")
  code=code.replace("function start(msg, cls) {","function start(msg, cls) { if(S.log.length)toParent({restored:true}); toParent({change:true});").replace("o.rev = newRev;","toParent({change:true}); o.rev = newRev;")
  code=code.replace("S.wb = deserWb(o.wb);","S.verify=null; S.wb = deserWb(o.wb);")
  code=code.replace("S.reviewWarnings=[]; S.wb", "S.selectedConditions=[]; S.reviewWarnings=[]; S.wb").replace("S.reviewWarnings=o.","S.selectedConditions=o.selectedConditions||[]; S.reviewWarnings=o.").replace("reviewWarnings:S.reviewWarnings","selectedConditions:S.selectedConditions,reviewWarnings:S.reviewWarnings").replace("S.reviewWarnings=u.","S.selectedConditions=u.selectedConditions||[]; S.reviewWarnings=u.")
  code=code.replace("cell.v = c.nv; });","""(S.selectedConditions??=[]).push([c.unit,'C-'+c.cyc,c.label,c.cur+' → '+c.nv].join(' · '));cell.v = c.nv; });""")
  code=code.replace("download(nm, r.bytes,", """if(ext==='xlsm'&&!confirm('매크로 포함 사본입니다. 실제 Excel 호환성은 미검증입니다. 승인된 원본의 복사본만 저장하세요. 저장할까요?'))return;download(nm, r.bytes,""")
  from revision import revise,locate
  code=revise(code)
  addon=(here/'helpers.js').read_text()+'\n'+(here/'frame.js').read_text().replace('__SAMPLES__',json.dumps(samples)).replace('__HOSTED__',str(web).lower())
  code=code.replace('  window.__CPAPP = S;',addon+'\n  window.__CPAPP = S;')
  im=take('src/imp.js').decode()
  body=original.replace(app,code).replace(im,locate(im))
  if web:
   a=body.index('</script>',body.index(locate(im)))+9
   b=body.rindex('<script>',0,body.index('window.CP_DEMO='))
   assert b-a>30000000
   body=body[:a]+body[b:]
   body=body.rsplit('</body>',1)[0]+('<details><summary>구성요소 고지</summary><pre>'+__import__('html').escape((out/'notices.txt').read_text())+'</pre></details></body></html>')
   (root/'dothome/lib/team5demo.gz').write_bytes(gzip.compress(body.encode(),mtime=0))
  else:(out/'team5.html').write_text(body)
  print('web' if web else 'offline',len(body),hashlib.sha256(body.encode()).hexdigest())
print('source',hashlib.sha256(src.read_bytes()).hexdigest())
