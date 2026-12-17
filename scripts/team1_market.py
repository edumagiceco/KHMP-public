"""Run with the Team 1 synthetic submission's requirements in a clean venv."""
import ast,csv,gzip,json,re,hashlib,shutil,subprocess,sys,tempfile,unicodedata
from pathlib import Path
import openpyxl

root=Path(__file__).resolve().parents[1]
def build(src,dest=None):
 def rows(n):
  path,=src.rglob(n+'.csv')
  with path.open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
 def sheet(book,s):
  w=openpyxl.load_workbook(src/(book+'.xlsx'),read_only=True,data_only=True)
  vals=list((w.active if s==0 else w[s]).values);w.close()
  return [dict(zip(vals[0],v)) for v in vals[1:]]
 gen=(src/'synthetic/make_synthetic_data.py').read_text()
 ts=ast.literal_eval(gen.split('TEMPLATES = ')[1].split('\ndays =')[0].strip())
 titles='생산 목표 하향|침수에 따른 생산 중단|노동 쟁의|공급 부족 전망|수입 제한 논의|변환 서비스 일시 중단|신규 건설 계획|착공 발표|계통 연결|장기 공급계약|데이터센터 전력 수요|펀드 매입 계획|증산 목표 발표|생산 재개|공급 과잉 전망|비축분 매각|영구 정지 예정|단계적 폐지 정책|건설 일정 연기|사고 관련 공지|분기 실적 발표|탐사 결과|설비 확장 계획|변환 서비스 계약|운전 허가 연장|현물 지표 상승|계통 연결 예정|상업 생산 예정|재가동 지연'.split('|')
 assert len(ts)==len(titles)
 pats=[re.compile(re.sub(r'\{\w+\}',r'.+?',r[2])) for r in ts]
 db={'schema':'T1-S7','news':{},'archive':{},'months':{},'models':{},'topics':titles}
 import datetime,calendar,collections
 spec=(src/'scripts/06_monthly_analysis.py').read_text()
 seg=ast.literal_eval(spec.split('SEG = ')[1].split('RUSSIA =')[0].strip())
 counts=collections.Counter()
 keys={}
 for row in rows('news_scored'):
  assert re.fullmatch('https://example.com/synthetic-news/[0-9]{5}',row['link'])
  key='A'+row['link'][-5:];keys[row['link']]=key
  i,=[i for i,p in enumerate(pats) if p.fullmatch(row['title'])]
  text=(row['title']+' . '+row['summary']).lower()
  tags=[k for k,(pat,req,exc) in seg.items() if re.search(pat,text) and (not req or re.search(req,text)) and (not exc or not re.search(exc,text))]
  dt=datetime.date.fromisoformat(row['pub_date'])
  end=dt.replace(day=calendar.monthrange(dt.year,dt.month)[1])
  period=(end+datetime.timedelta(days=1) if dt>end-datetime.timedelta(days=end.weekday()) else end).isoformat()[:7]
  for tag in tags: counts[period,tag]+=1
  db['news'][key]=[row['pub_date'],i,float(row['score']),row['rules'],[],period,tags]
 for master,events,field,cat,prefix in [('facilities_master','facility_articles','fid','stage','F'),('entities','entity_articles','eid','group','N')]:
  ids={}
  for i,r in enumerate(rows(master),1):
   id=prefix+str(i).zfill(3);ids[r[field]]=id
   db['archive'][id]=[r[cat],[]]
  for r in rows(events):
   k=keys[r['link']];id=ids[r[field]]
   assert db['news'][k][0]==r['pub_date']
   db['news'][k][4].append(id)
   db['archive'][id][1].append([k,r['etype'],r['planned']=='True'])
 checks=sheet('data/monthly_prices','검증')
 db['validation']=[len(checks),sum(abs(r['diff'])>.011 for r in checks)]
 data=sheet('outputs/monthly_analysis','monthly_data')
 for label,target,col,kind in [('정광','정광 LT','U3O8 Long-Term ($/lb)','u3o8'),('정광','정광 5년 선도','U3O8 5-Yr Fwd ($/lb)','u3o8'),('변환','변환 LT','Conv Term NA ($/kgU)','conv'),('농축','농축 LT','SWU Long-Term ($/SWU)','swu')]:
  pp={r['date'].strftime('%Y-%m'):r[col] for r in sheet('data/monthly_prices',label)}
  assert all(counts[r['month'],kind]==(r[kind+'_n'] or 0) for r in data)
  db['months'][target]=[[r['month'],pp[r['month']],r[kind+'_n'] or 0,r[kind+'_pos'] or 0,r[kind+'_neg'] or 0] for r in data if pp.get(r['month']) is not None]
 for row in sheet('outputs/lt_news_signals','1_out_of_sample'):
  db['models'].setdefault(row['target'],{})[str(row['h'])]={k:row[k] for k in ('n_oos','n_moved','rmse_base','rmse_full','hit_base','hit_full','always_up_hit')}
 assert len(db['news'])==9000 and len(db['archive'])==209 and db['validation']==[292,0]
 assert all(len(x)==3 for x in db['models'].values()) and len(db['models'])==4
 from team1_extend import extend
 extend(db,src,rows,sheet,keys,ts)
 raw=json.dumps(db,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
 dest=dest or root/'dothome/lib/team1.json.gz'
 dest.write_bytes(gzip.compress(raw,mtime=0))
 print('synthetic',len(raw),len(db['news']),len(db['archive']),db['validation'],hashlib.sha256(raw).hexdigest())
def candidate(work):
 # Re-run upstream scripts under the alternate dictionary, always in a disposable copy.
 with tempfile.TemporaryDirectory() as tmp:
  alt=shutil.copytree(work,Path(tmp)/'variant')
  path=alt/'data/keyword_dictionary.xlsx'
  book=openpyxl.load_workbook(path);tab=book['rules']
  assert tab['A2'].value=='R01'
  tab['D2']=3;book.save(path)
  for script in ['02c_score_news','03_analysis','06_monthly_analysis','07_annual_drivers']:
   subprocess.run([sys.executable,'-W','ignore','scripts/'+script+'.py'],cwd=alt,check=True)
  build(alt,root/'dothome/lib/recomputed.json.gz')
if __name__=='__main__':
 source,=[d for d in (root/'data').glob('1*') if unicodedata.normalize('NFC',d.name)=='1조_우라늄_가격뉴스_공급망_분석']
 with tempfile.TemporaryDirectory() as tmp:
  work=shutil.copytree(source,Path(tmp)/'team')
  subprocess.run([sys.executable,'run_all.py','--synthetic'],cwd=work,check=True)
  build(work)
  candidate(work)
