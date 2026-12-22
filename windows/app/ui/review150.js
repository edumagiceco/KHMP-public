export function obligations(j){
 const d=j.data||{},r=d.review,m=[]
 if(d.category!=='cycle')return m
 if(!r)return ['기존 판본 · 1.5에서 다시 등록']
 if(!Number.isInteger(r.expected)||r.expected<1||r.expected!==r.received||r.missing!==0)m.push('연계 행 또는 필수 열 확인')
 if(!r.sourceCount||!d.refs||d.refs.length<r.sourceCount)m.push('필수 자료 목록 부족')
 for(const k of r.pending)if(!Object.hasOwn(r.answers,k)||String(r.answers[k]).trim().length<4)m.push('처리 근거 필요 · '+k)
 return m
}
export const evidenceList=j=>[...j.data?.refs||[],...j.data?.forecastRefs||[],...j.dependencies||[],...j.mustAttach?[j.mustAttach]:[]]
export function absent(s,j){
 return evidenceList(j).filter(t=>{
 const doc=s.docs?.find(d=>d.id===t.id)
 return !doc||t.quote&&!(t.start==null?doc.lines?.[t.unit-1]?.includes(t.quote):doc.lines?.[t.unit-1]?.slice(t.start,t.end)===t.quote)
 })
}
export function superseded(s,j){
 const d=j.data
 return d?.category==='cycle'&&s.reports?.some(t=>t.category==='cycle'&&t.series===d.series&&t.rev>d.rev)
}
export function disposition(j,i,note){
 const r=j.data.review,k=r?.pending?.[i]
 if(!k||j.stage!=='검토 요청'||j.votes.length||j.processing==='결과 제출'||note.trim().length<4)throw Error('검토 전 항목을 선택하고 처리 근거를 4자 이상 입력하세요.')
 r.answers[k]=note.trim()
}
