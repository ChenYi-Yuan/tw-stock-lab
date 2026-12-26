'use strict'
const Monitor=(()=>{
 const horizons=[5,20,60]
 const stamp=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
 function state(date,latest,backup,now){
  if(!stamp(date))return '缺漏'
  const late=date<latest||Date.parse(now)-Date.parse(date)>3*86400000
  return backup?'備援'+(late?' · 延遲':''):late?'延遲':'最新'
 }
 function events(a,delta,volume,active){
  const d=a?.at(-1),out=[]
  if(!d)return out
  for(const p of active)if(d.date>=p.date&&d.close<=p.stop)out.push('觸及停損 · 收盤 '+d.close+' ≤ '+p.stop)
  if(Number.isFinite(volume)&&volume>=2)out.push('異常成交量 · 前 20 日均量的 '+volume.toFixed(2)+' 倍')
  if(Number.isFinite(delta)&&Math.abs(delta)>=.05)out.push('融資餘額'+(delta>0?'增加':'減少')+' '+Math.abs(delta*100).toFixed(2)+'%')
  return out
 }
 function parseBackup(raw,today){
  const x=JSON.parse(raw)
  const fail=msg=>{throw Error(msg)}
  const code=k=>typeof k==='string'&&/^\d{4,6}[A-Z]?$/.test(k)
  const num=n=>Number.isFinite(n)&&n>0&&n<=1e15
  const reason=s=>typeof s==='string'&&s.trim().length&&s.length<=180
  if(x?.format!=='gudong-1'||!Array.isArray(x.watch)||!Array.isArray(x.book)||!num(x.capital))fail('格式或本金錯誤')
  if(x.watch.length>10||new Set(x.watch).size!==x.watch.length||!x.watch.every(code))fail('自選股代號錯誤、重複或超過十檔')
  const book=x.book.map((p,i)=>{
   const bad=()=>fail('第 '+(i+1)+' 筆持倉欄位錯誤')
   if(!p||!code(p.id)||!stamp(p.date)||p.date>today||!num(p.open)||!Number.isSafeInteger(p.qty)||p.qty<1||!num(p.stop)||p.stop>=p.open||!reason(p.reason))bad()
   const {id,date,open,qty,stop,reason:why}=p
   const row={id,date,open,qty,stop,reason:why,target:null}
   if(p.target!=null&&p.target!==0){if(!num(p.target)||p.target<=open)bad();row.target=p.target}
   if(p.exit!=null||p.exitDay!=null||p.exitReason!=null){
    if(!num(p.exit)||!stamp(p.exitDay)||p.exitDay<date||p.exitDay>today||p.exitReason!=null&&!reason(p.exitReason))bad()
    Object.assign(row,{exit:p.exit,exitDay:p.exitDay,exitReason:p.exitReason||'舊紀錄未填'})
   }
   return row
  })
  return {format:x.format,capital:x.capital,watch:x.watch,book}
 }
 function restore(storage,x){
  const values={stockpath:JSON.stringify(x.watch),gudongBook:JSON.stringify(x.book),gudongCapital:String(x.capital)}
  const old=[]
  try{
   for(const [k,v] of Object.entries(values)){
    const before=storage.getItem(k)
    storage.setItem(k,v)
    old.push([k,before])
   }
  }catch(e){
   for(const [k,v] of old.reverse())v===null?storage.removeItem(k):storage.setItem(k,v)
   throw e
  }
 }
 return {state,events,parseBackup,restore,horizons}
})()
if(typeof module!=='undefined')module.exports=Monitor
