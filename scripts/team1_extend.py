"""Extract additional synthetic series. Instrument a temporary copy of Team 1's expanding-window script."""
import csv, re, json, subprocess,sys
from pathlib import Path

def extend(db,src,rows,sheet,keys,ts):
    source=src/'scripts/08_lt_news_signals.py'
    text=source.read_text()
    assert text.count('P = pd.DataFrame(preds)')==1
    hook="""P = pd.DataFrame(preds)
        for rec in preds:
            # Use the actual observation month, including gaps in the price series.
            end = d.index[d.index.get_loc(rec['t'])+h]
            with open('maturity.csv','a',encoding='utf8') as trace:
                print(tname,h,end,rec['y'],rec['base'],rec['full'],sep=',',file=trace)"""
    tmp=source.with_name('capture_oos.py')
    log=src/'maturity.csv'
    log.unlink(missing_ok=True)
    tmp.write_text(text.replace('P = pd.DataFrame(preds)',hook))
    try:subprocess.run([sys.executable,'-W','ignore',str(tmp.resolve())],cwd=src,check=True)
    finally:tmp.unlink()
    db['pred']={}
    for k,h,date,y,b,f in csv.reader(log.open()):
        db['pred'].setdefault(k,{}).setdefault(h,[]).append([date,float(y),float(b),float(f)])
    for k,by in db['models'].items():
        for h,m in by.items():
            a=db['pred'][k][h]
            assert len(a)==m['n_oos'] and abs((sum((r[1]-r[3])**2 for r in a)/len(a))**.5-m['rmse_full'])<1e-8
    source_ids={};bykey={};members={};raw=[]
    for r in rows('news_scored'):
        aid=keys[r['link']]
        bykey[r['pub_date'],r['title'],r['source']]=aid
        raw.append(aid)
        source_ids.setdefault(r['source'],'매체 '+chr(65+len(source_ids)))
        db['news'][aid].extend(['E'+aid[1:],source_ids[r['source']],r['week_end']])
    def neutral(s):
        for term in ['US','Russian','Tenex','Sprott','DOE','Russia','U.S.','Russia’s']:
            s=re.sub(r'\b'+re.escape(term)+r'\b','[가상 주체]',s)
        return re.sub(r'\{(\w+)\}',lambda m:{'yr':'[계획연도]','co':'[가상 기업]','country':'[가상국]'}.get(m[1],'[가상 시설]'),s)
    db['texts']=[[neutral(t[2]),neutral(t[3])] for t in ts]
    db['weeks']=[[str(x['week_end'])[:10],x['spot'],x['n_articles'],x['score_sum'],x['score_mean_z']] for x in sheet('outputs/analysis_results','weekly_with_z')]
    db['rules']={r['rule_id']:[re.sub(r' \(.*','',r['description']).replace('니제르','가상국').replace('러시아','가상국'),r['category'],r['direction'],r['weight']] for r in sheet('data/keyword_dictionary','rules')}
    db['lags']=[[r['feature'],r['lag'],r['rho'],r['p'],r['n']] for r in sheet('outputs/analysis_results','cross_corr') if 'spot' in r['target']]
    assert db['lags'] and len(db['rules'])==38
    drivers={}
    for x in sheet('outputs/annual_drivers','선별 기사 상세'):
        aid=bykey.get((str(x['pub_date'])[:10],x['title'],x['source']))
        if aid:drivers.setdefault((x['단계'],str(x['year'])),[]).append(aid)
    db['annual']={k:[[str(r['연도']),r['연말 대비 변화%'],r['방향'],drivers.get((k,str(r['연도'])[:4]),[])] for r in sheet('outputs/annual_drivers',k)] for k in ['정광','변환','농축']}
    linked=sum(len(row[3]) for group in db['annual'].values() for row in group)
    total=len(sheet('outputs/annual_drivers','선별 기사 상세'))
    assert linked==total==120
    db['quality']={'annual':[total,linked],'duplicates':len(rows('uxc_headline_news_2002_2026'))-len(db['news'])}
    print('annual candidates',linked)
    db['companies']={};db['projects']={}
    co={r['cid']:f'C{i:03}' for i,r in enumerate(rows('companies'),1)}
    for cid in co.values():db['companies'][cid]=[]
    for r in rows('company_articles'):
        db['companies'][co[r['cid']]].append([keys[r['link']],r['etype']])
    for prefix,folder,master,field in [('F','공급망_아카이브','facilities_master','fid'),('N','원전건설_아카이브','entities','eid')]:
        ids={r[field]:prefix+str(i).zfill(3) for i,r in enumerate(rows(master),1)}
        base=folder+'/03_이력이벤트/'
        aidmap={r['evid']:r['aids'] for r in rows('_event_aids')}
        for j,r in enumerate(sheet(base+'events','events')):
            aids=str(r['aids'] if prefix=='F' else aidmap[r['evid']]).split('|')
            for a in aids:db['news'][raw[int(a)]][7]=prefix+'E'+str(j+1).zfill(4)
        for r in sheet(base+'plan_changes',0):
            db['projects'].setdefault(ids[r[field]],[]).append([keys[r['link']],r['milestone'],str(r['target_year']),r['change']])
    # Entirely fictional bilateral declarations, with deliberate discrepancies.
    db['trade']=[[year,a,(a+1+year%3)%5,v,v+(0 if (year+a)%3 else 12)] for year in range(2020,2026) for a in range(5) for v in [100+(year*17+a*31)%95]]
    print('weeks, lags, companies, projects',*[len(db[k]) for k in ('weeks','lags','companies','projects')])


    # Export approved numeric tables only, preserving Team 1's workbook order.
    db['analysis']={}
    for book,tabs in [('analysis_results',['cross_corr','granger','regression','subperiod','quintile']),
                      ('monthly_analysis',['A_price_corr','A_u3o8_lead','B_news_xcorr','A_granger','B_granger','C_russia']),
                      ('lt_news_signals',['2_turning_points','2_paths','3_phases','1_regression','monthly_signals'])]:
        for tab in tabs:
            values=sheet('outputs/'+book,tab)
            db['analysis'][tab]=[list(values[0])]+[list(r.values()) for r in values]
    assert len(db['analysis']['cross_corr'])==109
    # These are generated examples of editorial QA, never actual articles.
    db['cases']=[
      ['발표','다음 해 착공을 검토한다','착공을 완료했다','예정과 완료 혼동'],
      ['정정','기존 발표를 철회했다','기존 일정을 유지한다','철회 누락'],
      ['부정','확정되지 않았다','확정됐다','부정 반전'],
      ['단위','파운드당 단가','킬로그램당 같은 단가','단위 혼동'],
      ['기간','회계연도 기준','달력연도 기준','기간 불일치'],
      ['중복','동일 보도자료의 전재','각각 독립 취재했다','출처 중복'],
      ['오역','not expected to start','시작할 전망이다','번역 반전'],
      ['범위','개별 회사의 발표','시장 전체가 그렇다','범위 확대'],
      ['일치','일정 연기를 발표했다','발표에 따르면 일정이 늦춰졌다','근거 일치'],
      ['일치','잠정 자료다','확정 이전의 수치다','근거 일치']]

    series=sheet('outputs/monthly_analysis','monthly_data')
    db['rates']=[[r['month']]+[r[k] for k in db['analysis']['A_price_corr'][0][1:]] for r in series]
    db['official']={}
    for i,(aid,row) in enumerate(db['news'].items()):
        # Official notices are fictional training counterparts. No actual source is claimed.
        if i%4==0 and aid not in ('A08907','A08901'):continue
        mismatch=i%7==0 or aid=='A08901'
        db['official'][aid]=['불일치' if mismatch else '일치',
            '모의 공지 B'+aid[1:]+' · '+db['topics'][row[1]]+(' 관련 확인 보류·정정 요청' if mismatch else ' 관련 발표 접수')]
    db['tradeHistory']=[[y,a,(a+2)%5,x,x+(a+1)*4 if (y+a)%4==0 else x,None if (y+a)%7==0 else x*.92] for y in range(2010,2026) for a in range(5) for x in [100+(y*13+a*7)%91]]
    print('tables',[(k,len(v)-1) for k,v in db['analysis'].items()])
