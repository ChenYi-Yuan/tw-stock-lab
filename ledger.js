'use strict'
const Model=require('./engine.js'),{dailyChoices}=require('./views.js'),{horizons}=require('./monitor.js')
function buildLedger(previous,report,series,now){
 const days=structuredClone(previous||[])
 if(days.at(-1)?.date>report.date)throw Error('Tracking date regression')
 const base=series['0050']
 const taipei=new Date(Date.parse(now)+28800000).toISOString()
 const cutoff=taipei.slice(0,10)
 if(report.date>cutoff)throw Error('Future batch')
 if(days.at(-1)?.date!==report.date){
  const entries=dailyChoices(report,true).map(({item,order})=>({
   id:item.id,rule:item.rule,side:order?'entry':'exit',outcomes:{}
  }))
  days.push({date:report.date,recorded:now,entries})
 }
 for(const day of days){
  const at=new Date(Date.parse(day.recorded)+28800000).toISOString()
  const start=base.findIndex(b=>b.date>day.date&&b.date+'T09:00:00.000Z'>at)
  if(start<0)continue
  for(const e of day.entries){
   const prices=series[e.id]
   if(!prices)continue
   const idx=prices.findIndex(d=>d.date===base[start].date)
   if(idx<0)continue
   for(const h of horizons){
    if(e.outcomes[h]||!base[start+h-1])continue
    const stock=prices.slice(idx,idx+h),ref=base.slice(start,start+h)
    if(stock.length!==h||stock.some((x,j)=>x.date!==ref[j].date))continue
    if([stock,ref].some(a=>a.some((x,i)=>i&&Math.abs(x.close/a[i-1].close-1)>.22)))continue
    const ret=Model.net(stock[0].open,stock.at(-1).close,e.id)
    const bench=Model.net(ref[0].open,ref.at(-1).close,'0050')
    e.outcomes[h]={start:ref[0].date,end:ref.at(-1).date,ret,bench}
   }
  }
 }
 return days
}
module.exports=buildLedger
