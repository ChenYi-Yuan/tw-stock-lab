'use strict'
const Lab=((Model)=>{
 const names=[...Model.rules,'均線＋相似型態']
 const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
 function shape(a,i){
  const v=a.slice(i-20,i+1).map(x=>x.close),m=mean(v)
  const scale=Math.sqrt(v.reduce((s,x)=>s+(x-m)**2,0))
  return scale?v.map(x=>(x-m)/scale):null
 }
 // A past episode must finish, including its outcome, before the current curve begins.
 function outcomes(a,v,i,h){
  const returns=[],all=[]
  if(!v[i])return {n:0}
  let next=20
  for(let j=20;j+h<i-20;j++){
   const r=a[j+h].close/a[j].close-1
   all.push(r)
   if(j<next||!v[j])continue
   let c=0
   for(let k=0;k<=20;k++)c+=v[i][k]*v[j][k]
   if(c<.80)continue
   returns.push(r)
   next=j+h+21
  }
  const n=returns.length
  return n?{n,up:returns.filter(x=>x>0).length/n,avg:mean(returns),worst:Math.min(...returns),normal:mean(all)}:{n}
 }
 function run(id,a,base,stop=.05){
  if(a.length<1220||!base?.length)return {error:'需要至少 1,220 筆有效日線及同期 0050 資料。'}
  const v=a.map((_,i)=>i>=20?shape(a,i):null)
  const horizons=[5,10,20,60].map(h=>({h,...outcomes(a,v,a.length-1,h)}))
  const series=a.map((x,i)=>{
   let s=x.s[0]
   if(s>0){
    const r=outcomes(a,v,i,20)
    if(!(r.n>=5&&r.avg>0&&r.avg>r.normal))s=0
   }
   return {...x,s:[...x.s,s]}
  })
  const rounds=[]
  function block(start,end,rule){
   const sample=series.slice(0,end)
   const r=Model.simulate(id,sample,base,rule,0,stop,start)
   if(r.error)return {error:r.error}
   const {ret,bench,dd,win,count,expect}=r
   return {ret,bench,dd,win,count,expect}
  }
  for(let start=a.length-720;start<a.length;start+=240){
   const train=names.map((_,k)=>block(start-480,start,k))
   const eligible=train.map((r,k)=>({...r,k})).filter(r=>r.count>=5&&r.expect>0&&r.ret>0)
   eligible.sort((x,y)=>y.ret-x.ret||x.k-y.k)
   const choice=eligible[0]?.k??-1
   const test=names.map((_,k)=>block(start,start+240,k))
   if(train[0].error||test[0].error)return {error:train[0].error||test[0].error}
   const selected=choice<0?{ret:0}:test[choice]
   if(selected.error)return {error:selected.error}
   rounds.push({from:a[start-480].date,until:a[start-1].date,start:a[start].date,end:a[start+239].date,choice,train,test,ret:selected.ret,bench:test[0].bench})
  }
  const compound=f=>rounds.reduce((s,r)=>s*(1+f(r)),1)-1
  const fixed=names.map((_,k)=>rounds.some(r=>r.test[k].error)?null:compound(r=>r.test[k].ret))
  return {date:a.at(-1).date,stop,horizons,rounds,fixed,ret:compound(r=>r.ret),bench:compound(r=>r.bench)}
 }
 return {run,names}
 })(typeof module!=='undefined'?require('./engine.js'):Model)
if(typeof module!=='undefined')module.exports=Lab
