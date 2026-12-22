def revise(code):
 def sub(a,b):
  nonlocal code
  assert a in code,a
  code=code.replace(a,b)
 sub("S.selectedConditions=[]; S.reviewWarnings=[];", "S.caseId=crypto.randomUUID(); S.documents=[];S.selectedConditions=[]; S.reviewWarnings=[];")
 sub("S.selectedConditions=o.selectedConditions||[];", "S.caseId=o.caseId||crypto.randomUUID();S.documents=o.documents||[]; S.selectedConditions=o.selectedConditions||[];")
 sub("S.fileName = name; S.orig = o.orig", "S.fileName=o.source||name; S.orig = o.orig")
 sub("app: 'cycleplan',", "app: 'cycleplan',caseId:S.caseId,documents:S.documents||[],")
 sub("S.log = o.log || [];", """S.log = o.log || [];if(!o.caseId)for(const memo of S.selectedConditions)S.log.push({kind:'condition',memo,unit:'이전 기록',at:o.saved});""")
 sub("(S.selectedConditions??=[]).push([c.unit,'C-'+c.cyc,c.label,c.cur+' → '+c.nv].join(' · '));", """recordCell(c.sheet,c.a,c.cur,c.nv,c.label,c.unit,c.cyc,c.file||S.loadedNames);""")
 sub("    if (nv === null)", """    recordCell(S.sheet,a,raw(cur),t,'직접 입력',S.sheet,null,'입력 데이터');
    if (nv === null)""")
 sub('changes.push({ a: a,','changes.push({ sheet:pr[0],a: a,')
 sub('Object.keys(newSheets).forEach',"""changes.forEach(c=>recordCell(c.sheet,c.a,c.o,c.n,c.lab||'PI',c.sheet,null,file.name));
        remember(file.name,new Uint8Array(rd.result));
        Object.keys(newSheets).forEach""")
 sub("if (L.kind === 'rev') return '<tr", """if(L.kind==='condition')return '<tr><td>'+(i+1)+'</td><td colspan="9">'+h(L.at+' · '+L.memo)+'</td></tr>';
      if (L.kind === 'rev') return '<tr""")
 sub("if (L.kind === 'rev') return [i + 1", """if(L.kind==='condition')return [i+1,q(L.unit),q(L.cyc),'','','','','','','',q(L.at),q('주기 조건 · '+L.memo)].join(',');if (L.kind === 'rev') return [i + 1""")
 sub("var groups = {}, order = [], gye = [];", "var groups = {}, order = [], gye = [], conditions=[];")
 sub("if (L.cyc == null) { gye.push", "if(L.kind==='condition'){conditions.push(L);return;} if (L.cyc == null) { gye.push")
 sub('gye: gye, count: entries.length','gye: gye, conditions, count: entries.length')
 sub("if (!d.rows.length && !d.gye.length)", """if(d.conditions.length)s+='<h4>주기 조건 및 셀 변경 '+d.conditions.length+'건</h4><table><thead><tr><th>시각</th><th>출처 · 위치 · 변경 전후</th></tr></thead><tbody>'+d.conditions.map(l=>'<tr><td>'+h(l.at)+'</td><td>'+h(l.memo)+'</td></tr>').join('')+'</tbody></table>';
    if (!d.rows.length && !d.gye.length && !d.conditions.length)""")
 sub('if (d.gye.length) { aoa.push',"""if(d.conditions.length){aoa.push([],['주기 조건 및 셀 변경','위치','변경 전','변경 후','근거']);for(const c of d.conditions)aoa.push([c.unit,c.loc,c.before,c.after,c.memo]);}
    if (d.gye.length) { aoa.push""")
 sub("function loadSources(files) {", """async function loadSources(files) {
    S.loadedNames=Array.from(files,f=>f.name).join(', ')
    for(const f of files)remember(f.name,new Uint8Array(await f.arrayBuffer()))
 """)
 sub("a1: x.imp.a, b1: x.imp.b,", "a1: now?.a0??null, b1: now?.b0??null, requested:[x.imp.a,x.imp.b],loc:sheet+' · '+E.addr(1,col).replace(/1$/,'')+'열',")
 sub("if (!pv) return;", "if (!pv) return;")
 sub('function afterChange(markDirty) {','function afterChange(markDirty) { queueMicrotask(autosave);')
 sub('o.rev = newRev;', 'o.rev = newRev;queueMicrotask(autosave);')
 sub('function start(msg, cls) {','function start(msg, cls) { if(!window.CP_DEMO||S.fileName!==window.CP_DEMO.name||S.log.length)queueMicrotask(autosave);')
 sub('function download(name, data, type) {',"""function download(name, data, type) {if(backupMode){toParent({backup:data});return;}""")
 sub('download(nm, r.bytes,',"""if(!inspectOutput(S.orig.u8,r.bytes))return;download(nm, r.bytes,""")
 sub('서식·매크로·버튼·그래프 시트는 원본 그대로입니다.', '시트와 수식 구조를 확인했습니다. 서식·매크로는 Excel에서 검토하세요.')
 sub('S.verify=null; S.wb','S.verify=o.initialCheck||null; S.wb')
 sub('caseId:S.caseId,documents:', 'caseId:S.caseId,initialCheck:S.verify,documents:')
 sub("src: '계획 및 실적(' + x.src + ')'", "src: '계획 및 실적(' + x.src + ') '+x.page+'쪽'")
 sub("x.prio = 1; x.file = file.name;", "x.prio = 1; x.file = file.name+' '+x.page+'쪽';")
 sub('file: fname, len: c.len', "file: fname+' '+(c.refPages?.[d[0]]||'위치 확인')+'쪽', len: c.len")
 sub("move: move, adj: term - pv.term0", "move: now?now.a0-pv.a0:null, adj: now?now.term0-pv.term0:null")
 sub("memo: '자료 반영: '", "memo: '요청 '+E.fmtDate(x.imp.a)+' ~ '+E.fmtDate(x.imp.b)+' · 자료 반영: '")
 return code

def locate(im):
 start=im.index('I.parseOh =')
 end=im.index('I.parseLongXlsx =')
 t=im[start:end].replace('pages.forEach(function (pg) {','pages.forEach(function (pg,pageIndex) {')
 t=t.replace('rows.push(r);','rows.push({...r,page:pageIndex+1});').replace('long.push({ unit:','long.push({ page:pageIndex+1, unit:')
 t=t.replace('cycles[n][key] = +t;', '{cycles[n][key] = +t; (cycles[n].refPages??={})[key]=pageIndex+1;}')
 return im[:start]+t+im[end:].replace("src: '중장기(' + sn + ')'", "src: '중장기(' + sn + '!'+colName(pc)+r+':'+colName(pc+1)+r+')'",1)
