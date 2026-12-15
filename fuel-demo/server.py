"""Single-user synthetic workshop. Files are processed in memory, never stored."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from urllib.request import Request, urlopen
import base64, json, mimetypes, os, subprocess, re
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from reportlab.pdfgen.canvas import Canvas
from PIL import Image
from hwpx import build_hwpx

REPORTS = os.getenv('REPORT_ENABLED') == '1'
if REPORTS:
    from market_report import service as reports

MODEL=None if REPORTS else os.getenv("MODEL_NAME")
URL=None if REPORTS else os.getenv("MODEL_URL")
WEB=Path("web")
FIELDS=['UNIT','PERIOD','COUNT','DAYS']
PURCHASE=['DOCUMENT','VOLUME','DEADLINE']
TITLES=['구매계약 추진안','입찰안내서','신구조문대비표','결재 요약본']
def workbook(rows, total=False):
    w=Workbook()
    s=w.active
    s.title="검토표"
    for i,row in enumerate(rows,1):
        for j,v in enumerate(row,1):
            c=s.cell(i,j,v)
            if isinstance(v,str): c.data_type='s'
            c.fill=PatternFill("solid",fgColor="16435A" if i==1 else ("E0F4EF" if i%2==0 else "F3F6FA"))
            c.font=Font(name="맑은 고딕",size=11,bold=i==1,color="FFFFFF" if i==1 else "133246")
            k=get_column_letter(j)
            s.column_dimensions[k].width=min(82,max(18,s.column_dimensions[k].width,len(str(v))*2+3))
        s.row_dimensions[i].height=24
    if total:
        s.append(['합계','2026Q3','=SUM(C2:C5)'])
    s.freeze_panes="A2"
    b=BytesIO();w.save(b);return b.getvalue()

def pdf():
    b=BytesIO(); c=Canvas(b,pagesize=(460,310))
    c.setFillColorRGB(.06,.21,.29);c.rect(0,243,460,67,fill=1,stroke=0)
    c.setFillColorRGB(1,1,1);c.setFont("Helvetica-Bold",17)
    c.drawString(30,270,'Quarterly activity      /      SAMPLE  B')
    c.setFillColorRGB(.08,.22,.3);c.setFont("Courier-Bold",22)
    for i,(k,v) in enumerate(zip(FIELDS,['B','2026Q3',30,18])):
        c.drawString(32,195-45*i,k+'    '+str(v))
    c.save();return b.getvalue()

def sample():
    b=BytesIO()
    with ZipFile(b,'w',ZIP_DEFLATED) as z:
        for unit,n in [('A',20),('C',25),('D',25),('B2',32)]:
            z.writestr(unit+'.xlsx',workbook([FIELDS,[unit[0],'2026Q3',n,18]]))
        z.writestr('B.pdf',pdf())
        z.writestr('market.xlsx',workbook([['MONTH','TABLE','TYPE','YEAR','INDEX'],[5,31,'LONG',2029,31.2],[12,31,'SPOT',2029,28.5],[12,33,'LONG',2029,33.1]]))
        z.writestr('purchase.xlsx',workbook([PURCHASE,['PLAN',100,'2026-12-18'],['SHEET',110,'2026-12-18'],['NOTICE',100,'2026-12-20']]))
    return b.getvalue()

def run(cmd,data):
    return subprocess.run(cmd,input=data,timeout=12,check=True,capture_output=True).stdout

def ingest(data):
    if data.startswith(b'PK'):
        with ZipFile(BytesIO(data)) as z:
            if sum(t.file_size for t in z.infolist())>8000000:raise ValueError()
        w=load_workbook(BytesIO(data),read_only=True,data_only=True,keep_links=False)
        rows=list(w.active.iter_rows(max_row=5,max_col=5,values_only=True))
        cols=[str(v).strip().upper() for v in rows[0]]
        if set(cols)=={'MONTH','TABLE','TYPE','YEAR','INDEX'}:
            quotes={}
            for r in rows[1:]:
                if not any(v is not None for v in r):continue
                m,t,k,y,v=[r[cols.index(a)] for a in ['MONTH','TABLE','TYPE','YEAR','INDEX']]
                if (m,t,k,y) not in [(5,31,'LONG',2029),(12,31,'SPOT',2029),(12,33,'LONG',2029)] or not isinstance(v,(int,float)) or not 0<v<=99999 or round(v,2)!=v or str(m)+str(t) in quotes:raise ValueError()
                quotes[str(m)+str(t)]=v
            if len(quotes)!=3:raise ValueError()
            return dict(market=[quotes[k] for k in ['531','1231','1233']])
        keys=PURCHASE if 'DOCUMENT' in cols else FIELDS
        if any(cols.count(x)!=1 for x in keys):raise ValueError()
        values=[[r[cols.index(k)] for k in keys] for r in rows[1:] if any(x is not None for x in r)]
        if keys==PURCHASE:
            if len(values)!=3 or {r[0] for r in values}!={'PLAN','SHEET','NOTICE'}:raise ValueError()
            return dict(purchase={r[0]:[str(r[1]),str(r[2])] for r in values})
        if len(values)!=1:raise ValueError()
        return dict(row=[str(v) if v is not None else "" for v in values[0]],mode="Excel")
    pic=None
    if data.startswith(b'%PDF'):
        text=run(['pdftotext','-f','1','-l','1','-layout','-','-'],data).decode()
        pic=run(['pdftoppm','-scale-to','950','-singlefile','-png','-'],data)
    elif data.startswith((b'\x89PNG',b'\xff\xd8')):
        text='';pic=data
    else:raise ValueError()
    mode='PDF'
    if not text.strip():
        text=run(['tesseract','stdin','stdout','-l','eng','--psm','6'],pic).decode()
        mode='OCR'
    def value(k):
        m=re.findall(r'(?im)^\s*'+k+r'[ :\t]+([^\s]+)\s*$',text)
        if len(m)!=1:raise ValueError()
        return m[0]
    im=Image.open(BytesIO(pic))
    if im.width*im.height>14000000:raise ValueError()
    im.thumbnail((1100,1100))
    thumb=BytesIO();im.convert('RGB').save(thumb,format='JPEG',quality=80)
    pic=thumb.getvalue()
    mime='jpeg'
    return dict(row=[value(k) for k in FIELDS],mode=mode,preview='data:image/'+mime+';base64,'+base64.b64encode(pic).decode())

def doc(title,lines):
    return build_hwpx(dict(title=title,synthetic=True,sections=[dict(key='field',heading='합성 실습',sentences=[dict(text=str(line)) for line in lines])]),'submit')

def export(d):
    rows=d['rows']
    if d.get('kind')=='bundle':
        b=BytesIO()
        with ZipFile(b,'w',ZIP_DEFLATED) as z:
            for title,lines in zip(TITLES,d['docs'],strict=True):
                z.writestr(title+'.hwpx',doc(title,lines))
            z.writestr('조건대조표.xlsx',workbook(rows))
        return b.getvalue()
    if d.get('kind')=='hwpx':return doc(d['title'],rows)
    return workbook(rows,d.get('kind')=='quarter')

def assist(d):
    if not (MODEL and URL):raise ValueError()
    # No file content or edited user text is sent to a model.
    issues=json.loads((WEB/'demo.json').read_text())['issues']
    source=next(s for s in issues if s['id']==d['id'])
    prompt='합성 면담 연습이다. 확인한 사실과 미확정 내용을 구분하고, 확인 질문 한 개를 한국어와 영어로 작성하라. 4문장 이내. '+source['detail']+' '+source.get('unknown','')
    raw=json.dumps(dict(model=MODEL,messages=[dict(role='user',content=prompt)],temperature=0,max_tokens=350)).encode()
    with urlopen(Request(URL,data=raw,headers={'Content-Type':'application/json'}),timeout=40) as res:
        return dict(text=json.load(res)['choices'][0]['message']['content'][:2000])

class App(BaseHTTPRequestHandler):
    def send(self,b,mime='application/octet-stream',status=200):
        self.send_response(status)
        if getattr(self, 'market_cookie', None):
            self.send_header('Set-Cookie', self.market_cookie)
        self.send_header('Content-Type',mime)
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; object-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
        self.send_header('Content-Length',str(len(b)))
        self.send_header('Cache-Control','no-store')
        self.end_headers(); self.wfile.write(b)
    def obj(self,d,status=200):
        self.send(json.dumps(d,default=str).encode(),'application/json',status)
    def do_GET(self):
        name=self.path.split('?')[0][1:] or 'index.html'
        if name=='health':
            if REPORTS:
                reports.session(self)
            return self.obj(dict(ok=True,model=MODEL if URL else '',reportEnabled=REPORTS and reports.analysis.enabled(),
                                 reportModel=reports.analysis.config().model if REPORTS else ''))
        if REPORTS and name.startswith('report/'):
            return reports.handle(self)
        if name=='samples.zip':return self.send(sample(),'application/zip')
        if name=='B.pdf':return self.send(pdf(),'application/pdf')
        if not re.fullmatch('[a-z]+[.](html|css|js|json)',name) or not (WEB/name).is_file():return self.send_error(404)
        self.send((WEB/name).read_bytes(),mimetypes.guess_type(name)[0]+'; charset=utf-8')
    def do_POST(self):
        if REPORTS and self.path.startswith('/report/'):
            return reports.handle(self)
        try:
            n=int(self.headers['Content-Length'])
            if not 0<n<=3500000 or self.headers.get('X-Demo')!='1':raise ValueError()
            raw=self.rfile.read(n)
            if self.path=='/read':return self.obj(ingest(raw))
            if self.path=='/assist':return self.obj(assist(json.loads(raw)))
            if self.path=='/export':return self.send(export(json.loads(raw)))
            self.send_error(404)
        except Exception:
            self.obj(dict(error='모델 응답을 받지 못했습니다. 준비 예시를 이용하세요.' if self.path=='/assist' else '처리할 수 없습니다. 예제 양식과 파일 크기를 확인하세요.'),422)

if __name__=='__main__':
    host='127.0.0.1' if REPORTS else '0.0.0.0'
    ThreadingHTTPServer((host,int(os.getenv('DEMO_PORT','18812' if REPORTS else '8080'))),App).serve_forever()
