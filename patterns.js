'use strict'
const findCurves=(()=>{
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
function corr(a,b){
 const x=mean(a),y=mean(b)
 let num=0,u=0,v=0
 a.forEach((n,i)=>{num+=(n-x)*(b[i]-y);u+=(n-x)**2;v+=(b[i]-y)**2})
 return u*v?Math.max(-1,Math.min(1,num/Math.sqrt(u*v))):NaN
}
const curve=a=>a.map(d=>100*(d.close/a[0].close-1))
function findCurves(data,year){
 const period=a=>[a[0].date,a.at(-1).date]
 const round=v=>Number(v.toFixed(5))
 const recent=data.slice(-21),current=curve(recent),matches=[]
 for(let i=20;i<data.length-21;i++){
  if(year&&Number(data[i].date.slice(0,4))!==year)continue
  const segment=data.slice(i-20,i+1),past=curve(segment)
  const score=corr(current,past)
  if(!Number.isFinite(score))continue
  const gap=mean(past.slice(1).map((v,j)=>Math.abs(v-current[j+1])))
  matches.push({i,segment,past,score,gap})
 }
 matches.sort((a,b)=>b.score-a.score||a.gap-b.gap)
 const picks=[]
 for(const item of matches){
  if(picks.every(p=>Math.abs(p.i-item.i)>20)){
   const {i,segment,past,score,gap}=item
   const tail=data.slice(i,Math.min(i+61,data.length-21))
   picks.push({i,segment:period(segment),past:past.map(round),score,gap,tail:tail.map(d=>round(100*(d.close/segment[0].close-1))),until:tail.map(d=>d.date)})
  }
  if(picks.length===3)break
 }
 return {recent:recent.length?period(recent):[],current:current.map(round),picks,count:matches.length}
}
return findCurves
})()
if(typeof module!=='undefined')module.exports=findCurves
