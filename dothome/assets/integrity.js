// Count closed reviews and completed XML comparisons, including blocked mismatches.
export function statistics(rows) {
 const reports=rows.filter(x=>x.stats);
 if(!reports.length)return '';
 const sum=k=>reports.reduce((n,r)=>n+(r.stats[k]||0),0);
 const ratio=(n,d)=>sum(d)?`${(100*sum(n)/sum(d)).toFixed(1)}% (${sum(n)}/${sum(d)})`:'집계 전';
 return `<div class="ig-rates">${reports.length}판본 · AI 대조 ${ratio('autoResolved','autoTotal')} · 자동 보완 ${sum('autoChanged')}문장 · 추가 호출 ${sum('reviewCalls')}회<br>검토 완료 중 오탐 표시 ${ratio('false','reviewed')}　|　생성 문장 수정 ${ratio('changed','total')}　|　파일 대조 문장 불일치 ${ratio('lost','checked')} · 검사 미완료 ${sum('total')-sum('checked')}문장</div>`;
}
export function collection(j,e,canPick,added){
 const rows=Object.entries(j.candidates||{}), articles=j.sources.filter(s=>s.kind==='web');
 const body=articles.filter(s=>s.basis&&s.basis!=='발표 제목');
 if(!rows.length)return '';
 return `<details id="igCollection" class="ig-box" ${canPick?'open':''}><summary>기사 선별 · 후보 ${rows.length}건 중 현재 ${articles.length}건 ${j.stage>1?'· 본문 발췌 '+body.length+'건 · 제목만 '+(articles.length-body.length)+'건':'· 선별 이유와 제외 목록'}</summary>
 <p>${e(j.collectedAt)} · 지정 목록에서 기간 내 최대 32개 후보를 비교합니다. ${canPick?'미선정 기사를 추가하려면 아래 자료 탭에서 기존 기사를 제외해 총 6건 이내로 맞추세요.':''}</p>
 <div class="ig-scroll">${rows.map(([id,s])=>{
 const picked=articles.find(a=>a.url===s.url);
 return `<div class="ig-item"><strong>${e(id)} · ${e(s.org)} · ${e(s.date)}</strong> ${e(s.reason)} ${picked?e(' / '+picked.id+' '+(picked.retrieval||'선택')):s.selected?' / 직접 제외':''}
 <br><a href="${e(s.url)}" rel="noopener noreferrer" target="_blank">${e(s.title)} ↗</a>
 ${canPick&&!s.selected?`<label><input type="checkbox" data-include="${e(id)}" ${added.has(id)?'checked':''}> 이 기사 추가</label>`:''}
 ${Object.entries(picked?.linked||{}).map(([url,org])=>`<a href="${e(url)}" target="_blank" rel="noopener noreferrer">관련 원문 · ${e(org)} ↗</a>`).join('')}</div>`
 }).join('')}</div></details>`
}
export function integrityView(j,e,btn,role,editing,panel){
 const a=j.proof,ready=j.state==='ready'&&!editing,write=ready&&role!=='검토자',review=ready&&role!=='작성자';
 const warnings=j.checks.filter(v=>v.state==='warn'),todo=j.unresolved||[];
 const menu=(values,selected)=>values.map(x=>`<option ${x===selected?'selected':''}>${e(String(x))}</option>`).join('');
 const stages=[['출처별 대조',j.cross?.length,'사건'],['세부 주장',Object.values(j.units||{}).flat().length,'항목'],['편집',a?.body,'쪽'],['파일 재검사',a?.claims,'문장']];
 const pipeline=`<div class="ig-track">${stages.map(([label,n,u],i)=>`<span class="${n?'ig-on':''}">0${i+1}　${label} · ${n?n+u:a?.error?'보류':'대기'}</span>`).join('')}</div>`;
 if(!a)return pipeline;
 const original=j.originalClaims||j.claims;
 const decisions=warnings.map(v=>{
 const record=j.decisions?.[v.id];
 return `<article class="ig-item" id="ig-${e(v.id)}"><b>${e(v.id+' · '+v.level+' · '+v.label)}</b>　${e([v.claim,...v.refs].filter(Boolean).join(' '))}　<strong>${e(record?.state||(todo.includes(v.id)?'미결':'참고'))}</strong>
 <p>${e(v.detail)}</p>
 ${record?`<p>${e(record.note+' · '+record.at)}</p>`:''}
 ${review?`<div class="ig-edit"><select aria-label="${e(v.id)} 조치">${menu(['추가 조사','확인 완료','오탐 확인'],record?.state)}</select>
 <input type="text" aria-label="${e(v.id)} 검토 근거" maxlength="180" placeholder="확인한 원문과 근거를 4자 이상 기록">
 ${btn('decision','조치 저장',v.id)}</div>`:''}</article>`
 }).join('');
 const proof=a.error?`<div class="alert" id="igBlocked">출력 보류 · ${e(a.error)}</div>`:
 `<div class="spread"><h2>한글 파일 대조 결과</h2><b>문장 누락 ${a.missing.length}건</b></div>
 <p>목표 ${a.target}쪽 → 본문 ${a.body}쪽 + 부록 ${a.appendix}쪽 · 총 ${a.pages}쪽 ${a.expanded?' / 내용 보존을 위해 본문 '+a.expanded+'쪽 추가':''}</p>
 <p>문장 ${a.claims}/${j.claims.length} · 사건 ${a.events}/${j.events.length} · 주의 ${a.warnings}건 · 출처 ${a.sources}건 · 원문 주소 ${a.urls}건</p>
 ${j.markers?.length?`<div class="ig-markers"><b>원문에서 보존한 수량·시점 단서</b>${j.markers.map(k=>`<p>${e(k.id+' · '+k.text+' ['+k.refs.join(', ')+']')}　${k.covered?'인용 문장에 수치 있음':'별도 보존 · 확인 필요'}</p>`).join('')}</div>`:''}
 <small>생성 문장과 파일을 대조했습니다. 조사 범위 밖의 정보와 사실 여부는 원문에서 확인하세요. 쪽수는 문서의 지정 구분 기준입니다.</small>`;
 return `<section id="igProof" class="ig-box">${pipeline}${a.warningCopy?'<div class="alert" id="igHeld">검증 보류 · 미승인 검토본만 제공됩니다. 원문을 대조하고 수정하기 전에는 승인할 수 없습니다.</div>':''}${proof}
 <details id="igWarnings" ${panel==='decision'?'open':''}><summary>승인 전 확인 · 미결 ${todo.length}건　${e(todo.join(' · '))}　/ 주의 ${warnings.length}건</summary>
 <p>담당자 필수와 추가 조사는 근거를 기록해야 승인이 가능합니다. 문장을 수정하면 새 판본에서 다시 검토합니다.</p>
 ${decisions||'추가 주의 없음'}
 <details><summary>조치 이력 ${j.reviewTrail?.length||0}건</summary>${(j.reviewTrail||[]).map(x=>`<p>${e([x.at,x.role,x.id,x.state,x.note].join(' · '))}</p>`).join('')}</details></details>
 <details id="igLayout" ${panel==='layout'?'open':''}><summary>본문 고정과 생성본 비교 · ${j.pins?.length||0}건 고정 · ${Object.keys(a.digest||{}).length}건 축약</summary>
 <p>P0·P1은 본문에 유지합니다. 1쪽 목표에서는 반복 표현만 줄이고 전문은 부록에 남깁니다. 개별 문장을 삭제하지 않습니다.</p>
 ${j.claims.map(c=>{
 const before=original.find(x=>x.id===c.id),page=a.index?.[c.id],old=j.initialIndex?.[c.id],short=a.digest?.[c.id];
 return `<div class="ig-item"><b>${e(c.id)} · ${a.ranks?'P'+a.ranks[c.id]:'배치 대기'} ${Number.isInteger(c.priority)?'(AI P'+c.priority+')':''} · ${!before?'추가':before.text===c.text?'원문 유지':'수정'} ${old&&page!==old&&page?' / '+old+'쪽에서 이동':''} ${page?' / '+(page>a.body?'부록':'본문')+' '+page+'쪽':''}</b>
 <label><input type="checkbox" data-pin="${e(c.id)}" ${j.pins?.includes(c.id)?'checked':''} ${write?'':'disabled'}> 본문 고정</label>
 ${before&&before.text!==c.text?`<p>생성 당시 · <del>${e(before.text)}</del></p>`:''}<p>${e(c.text)}　${e(c.refs.join(' '))}</p>
 ${short?`<p>본문 축약 · ${e(short)}</p>`:''}</div>`
 }).join('')}
 ${write?`<div class="ig-edit"><select id="igAudience" aria-label="보고 대상">${menu(['경영진','부서장','실무자'],j.audience)}</select>
 <label>본문 목표 <select id="igPages">${menu([1,2,5],j.pages)}</select> 쪽</label>${btn('layout','고정과 분량 적용 · 무료','','primary')}</div>`:''}</details>
 <details id="igCompare"><summary>사건별 출처와 세부 주장 대조</summary>
 <p>공통 수치와 용어는 확인 단서입니다. 대상·시점과 이행 여부를 원문에서 비교하세요.</p>
 ${(j.cross||[]).map(x=>`<div class="ig-item"><b>${e(x.event+' · '+x.title)}</b>　${e(x.label)}
 ${x.docs.map(d=>`<p>${e([d.ref,'발행 '+d.date,'사건 '+(d.eventDate||'미상'),d.phase,...d.values].join(' · '))}</p>`).join('')}</div>`).join('')}
 ${j.analysis.map((x,i)=>`<div class="ig-item"><b>${j.mode==='api'?'AI':'예시'} 분석 ${i+1} · ${e(x.refs.join(' '))}</b><p>${e(x.text)}</p></div>`).join('')}
 <h3>보고 문장별 근거</h3>
 ${Object.entries(j.units||{}).map(([id,units])=>units.map(u=>`<div class="ig-item"><b>${e([id,...(u.subjects||[]),...(u.dates||[]),...u.values,...(u.conditions||[]),u.phase,u.match,...u.refs].join(' · '))}</b><p>${e(u.text)}</p></div>`).join('')).join('')}
 </details>${statistics([j])}</section>`
}
