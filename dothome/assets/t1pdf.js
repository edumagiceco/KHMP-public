// Render Korean using the browser's fonts so shared hosting needs no font installation.
export async function reportPdf(lines,publicData=false){
 await document.fonts.ready;
 const c=document.createElement('canvas');c.width=1350;c.height=1910;
 const ctx=c.getContext('2d'),pages=[];
 let y=0,texts=[],layer=[];
 function put(s,x,y){
   ctx.fillText(s,x,y);
   if(!s)return;
   const hex=s.split('').map(ch=>ch.charCodeAt(0).toString(16).padStart(4,'0')).join('');
   const width=ctx.measureText(s).width*595/1350;
   layer.push(`BT /F0 12 Tf 3 Tr ${(width*100/(s.length*12)).toFixed(2)} Tz 1 0 0 1 ${(x*595/1350).toFixed(2)} ${(842-y*842/1910).toFixed(2)} Tm <${hex}> Tj ET`);
 }
 function start(){
   ctx.fillStyle='white';ctx.fillRect(0,0,1350,1910);
   ctx.fillStyle='#007263';ctx.font='bold 26px sans-serif';ctx.fillText(publicData==='quarter'?'AI4PM    /    분기 검토    /    공개 관측 · 교육용 판단':publicData?'AI4PM     /     연료실     /     미국 EIA 공개 통계':'AI4PM     /     1조 시장정보     /     교육용 합성 자료',90,108);
   ctx.fillStyle='#123449';ctx.font='bold 50px sans-serif';put(publicData==='quarter'?'분기 시장분석과 가격전망':publicData?'미국 원전 사업자 구매 실적 검토':'시장정보 통합 분석 검토본',90,202);
   ctx.fillRect(90,244,1170,4);
   ctx.font='27px sans-serif';ctx.fillText(publicData==='quarter'?'한수원 실제 계약·구매 지시 아님':publicData?'미국 공개 통계   /   한수원 실적 아님':'합성 자료   ·   실제 구매 판단에 사용하지 마세요.',90,1830);ctx.fillText(String(pages.length+1),1200,1830);
   y=320;
 }
 function end(){texts.push(layer.join('\n'));layer=[];pages.push(Uint8Array.from(atob(c.toDataURL('image/jpeg',.94).split(',')[1]),ch=>ch.charCodeAt(0)))}
 start();
 for(const line of lines){
  if(line.startsWith('검증 부록')&&y>700){end();start()}
  const point=line.match(/^(\d{4}-\d\d)\s+([.\d]+)\s+(\d+)건\s+(■+)$/);
  if(point){
   if(y>1730){end();start()}
   put(point[1]+'      '+point[2]+'     '+point[3]+'건',90,y);
   ctx.fillStyle='#128479';ctx.fillRect(565,y-22,point[4].length*38,22);ctx.fillStyle='#123449';y+=49;continue;
  }
  let buf='';
  for(const ch of line){
   if(ctx.measureText(buf+ch).width>1150){
    if(y>1740){end();start()}put(buf,90,y);y+=43;buf='';
   }
   buf+=ch;
  }
  if(y>1740){end();start()}put(buf,90,y);y+=64;
 }
 end();
 const parts=[],offset=[0];let size=0;
 function write(s){const b=typeof s==='string'?new TextEncoder().encode(s):s;parts.push(b);size+=b.length}
 function obj(i,s){offset[i]=size;write(i+' 0 obj\n'+s+'\nendobj\n')}
 write('%PDF-1.4\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(i*3+3)+' 0 R').join(' ')+'] >>');
 const fontId=pages.length*3+3;
 pages.forEach((p,i)=>{
   const n=i*3+3,stream='q 595 0 0 842 0 0 cm /Img Do Q\n'+texts[i];
   obj(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F0 '+fontId+' 0 R >> /XObject << /Img '+(n+2)+' 0 R >> >> /Contents '+(n+1)+' 0 R >>');
   obj(n+1,'<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream');
   offset[n+2]=size;write((n+2)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width 1350 /Height 1910 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+p.length+' >>\nstream\n');write(p);write('\nendstream\nendobj\n');
 });
 const cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /DemoUCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n1 beginbfrange\n<0000> <FFFF> <0000>\nendbfrange\nendcmap\nCMapName currentdict /CMap defineresource pop\nend end';
 obj(fontId,`<< /Type /Font /Subtype /Type0 /BaseFont /HYSMyeongJo-Medium /Encoding /UniKS-UCS2-H /DescendantFonts [${fontId+1} 0 R] /ToUnicode ${fontId+2} 0 R >>`);
 obj(fontId+1,'<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYSMyeongJo-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 2 >> /DW 1000 >>');
 obj(fontId+2,'<< /Length '+cmap.length+' >>\nstream\n'+cmap+'\nendstream');
 const startxref=size;write('xref\n0 '+offset.length+'\n0000000000 65535 f \n');
 for(const n of offset.slice(1))write(String(n).padStart(10,'0')+' 00000 n \n');
 write('trailer\n<< /Size '+offset.length+' /Root 1 0 R >>\nstartxref\n'+startxref+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
