// Read text geometry in memory. Only the confirmed table fields and digest leave the browser.
export async function scanTables(file){
 const pdf=await import('./vendor/pdf/pdf.min.js');
 pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf/pdf.worker.min.js',import.meta.url).href;
 const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),enableXfa:false,isEvalSupported:false,maxImageSize:14000000,useSystemFonts:false,
   standardFontDataUrl:new URL('./vendor/pdf/standard_fonts/',import.meta.url).href});
 const candidates=[];
 try{
   const doc=await task.promise;
   for(let i=1;i<=Math.min(12,doc.numPages);i++){
      const page=await doc.getPage(i),viewport=page.getViewport({scale:1}),text=await page.getTextContent();
      const cells=text.items.filter(it=>it.str?.trim()).map(it=>{
        const [x,y]=viewport.convertToViewportPoint(it.transform[4],it.transform[5]);
        return {x,y,t:it.str.trim(),w:it.width,h:it.height};
      }).sort((a,b)=>a.y-b.y||a.x-b.x);
      const rows=[];
      for(const c of cells){
        if(!rows.length||Math.abs(rows.at(-1)[0].y-c.y)>3)rows.push([]);
        rows.at(-1).push(c);
      }
      const lines=rows.map(r=>r.sort((a,b)=>a.x-b.x).map(c=>c.t).join(' ')),all=lines.join(' ');
      const date=all.match(/Issued\s*(20\d\d-\d\d-\d\d)/i)?.[1];
      for(const [index,line] of lines.entries()){
         const title=line.match(/Table\s+(\d+)\.?\s+(European|Global)\s+(Conversion|Concentrate|Enrichment)\s*\/\s*(Long-term|Spot)/i);
         if(!date||!title)continue;
         const block=lines.slice(index,index+6).join(' ').split(/(?=Table\s+\d+)/i)[0];
         if(!/\(Index\)/i.test(block))continue;
         const heads=rows.findIndex((r,n)=>n>index&&n<=index+3&&r.some(c=>c.t==='Scenario'));
         if(heads<0)continue;
         const row=rows[heads+1];if(!row||row[0].t!=='Base')continue;
         for(const year of rows[heads].filter(c=>/^20\d\d$/.test(c.t))){
           const matching=row.filter(c=>Math.abs(c.x+c.w/2-year.x-year.w/2)<30&&/^\d{1,6}\.\d{2}$/.test(c.t));
           if(matching.length!==1)continue;
           const c=matching[0],pc=(x,y)=>Math.max(0,Math.min(100,100*x/y));
           candidates.push({market:{conversion:'cmo',concentrate:'umo',enrichment:'emo'}[title[3].toLowerCase()],
            region:title[2].toLowerCase()==='global'?'글로벌':'유럽',date,year:year.t,page:String(i),table:title[1],term:title[4].toLowerCase()==='spot'?'현물':'장기',
            scenario:'기본',unit:'지수',value:c.t,box:[pc(c.x-5,viewport.width),pc(c.y-c.h-3,viewport.height),pc(c.w+10,viewport.width),pc(c.h+9,viewport.height)]});
         }
      }
   }
   return candidates;
 } finally {await task.destroy()}
}
export async function showCandidates({box,form,file,side,k,candidates,fp,render,dirty}){
 const field=name=>form.elements[side+'.'+name];
 const choices=candidates.filter(c=>c.market===k);
 if(!choices.length)return;
 const picker=document.createElement('select'),apply=document.createElement('button'),info=document.createElement('p'),wrap=document.createElement('div');
 picker.setAttribute('aria-label','PDF 지표 후보');apply.type='button';apply.textContent='강조한 셀 반영';apply.className='primary';
 for(const c of choices)picker.add(new Option(c.page+'쪽 표 '+c.table+' · '+c.year+'년 '+c.term+' '+c.value,c.table+'-'+c.year));
 const m=choices.findIndex(c=>c.year===field('year').value&&c.term==='장기');
 if(m>=0)picker.selectedIndex=m;
 wrap.className='fl-pdf';box.replaceChildren(picker,apply,info,wrap);
 let serial=0;
 const display=async()=>{
    const ver=++serial,c=choices[picker.selectedIndex];apply.disabled=true;
    const img=document.createElement('img');
    img.src=await render(file,Number(c.page));if(ver!==serial)return;
    img.alt='원문에서 강조된 '+picker.selectedOptions[0].text;
    const mark=document.createElement('i');
    for(const [i,key] of ['left','top','width','height'].entries())mark.style[key]=c.box[i]+'%';
    wrap.replaceChildren(img,mark);
    info.textContent=c.date+' · '+c.region+' · 기본 시나리오 · '+fp.slice(0,10)+'… · 원문 확인 후 반영하세요.';
    apply.disabled=false;
 };
 picker.onchange=()=>display().catch(()=>{info.textContent='쪽을 다시 확인하세요.'});
 apply.onclick=()=>{
    const c=choices[picker.selectedIndex];
    for(const [name,v] of Object.entries(c))if(name!=='box')field(name).value=v;
    if(field('seen').value<c.date)field('seen').value=c.date;
    form.querySelector('[data-pagefor="'+side+'"]').value=c.page;
    field('hash').value=fp;dirty();info.textContent='후보를 입력했습니다. 발행호와 열람일을 확인한 뒤 저장하세요.';
 };
 await display();
}

