'use strict'
const Model=(()=>{
 const fee=.001425,tax=id=>id.startsWith('00')?.001:.003
 const avg=a=>a.reduce((s,x)=>s+x,0)/a.length
 const net=(open,price,id)=>price*(1-fee-tax(id))/(open*(1+fee))-1
 const rules=['均線排列','10 日動能','KD 交叉','外資連買']
 function prepare(id,prices,events,splits,flows){
  if(!prices?.length||!events||!splits)throw Error('缺少行情或公司行動資料')
  const byDay=new Map()
  for(const f of flows||[]){
   if(!byDay.has(f.date))byDay.set(f.date,{})
   byDay.get(f.date)[f.name]=f.buy-f.sell
  }
  const factors=new Map()
  for(const e of events.concat(splits)){
   if(!(e.after_price>0&&e.before_price>0))throw Error('公司行動價格不完整')
   factors.set(e.date,(factors.get(e.date)||1)*e.after_price/e.before_price)
  }
  let factor=1
  const data=prices.filter(x=>x.open>0&&x.close>0&&x.max>0&&x.min>0).slice().sort((a,b)=>a.date.localeCompare(b.date))
  for(let i=data.length-1;i>=0;i--){
   const d=data[i],f=byDay.get(d.date)||{}
   data[i]={date:d.date,open:d.open*factor,close:d.close*factor,high:d.max*factor,low:d.min*factor,raw:d,foreign:f.Foreign_Investor,trust:f.Investment_Trust}
   factor*=factors.get(d.date)||1
  }
  let k=50,d=50
  data.forEach((x,i)=>{
   const portion=n=>data.slice(i-n+1,i+1)
   const ma=n=>avg(portion(n).map(t=>t.close))
   x.s=[0,0,0,0]
   if(i>=19){
    const [a,b,c]=[5,10,20].map(ma)
    x.s[0]=a>b&&b>c?1:a<b&&b<c?-1:0
   }
   if(i>=10)x.s[1]=Math.sign(x.close-data[i-10].close)
   if(i>=8){
    const nine=portion(9),hi=Math.max(...nine.map(t=>t.high)),lo=Math.min(...nine.map(t=>t.low)),prev=k-d
    k=(2*k+(hi>lo?100*(x.close-lo)/(hi-lo):50))/3
    d=(2*d+k)/3
    x.s[2]=prev<=0&&k>d?1:prev>=0&&k<d?-1:0
   }
   if(i>=2)x.s[3]=portion(3).every(t=>t.foreign>0)?1:x.foreign<0?-1:0
   for(const key of ['foreign','trust']){
    const block=data.slice(Math.max(0,i-19),i+1)
    if(block.length!==20||block.some(t=>!Number.isFinite(t[key])))continue
    const buy=block.filter(t=>t[key]>0)
    if(buy.length)x[key+'Line']=buy.reduce((s,t)=>s+t.close*t[key],0)/buy.reduce((s,t)=>s+t[key],0)
   }
  })
  return data
 }
 function simulate(id,series,base,rule,years,stop,startIndex){
  const last=series.at(-1),end=last?.date
  if(!end||!base?.length)return {error:'資料尚未齊備'}
  const from=(Number(end.slice(0,4))-years)+end.slice(4)
  const idx=startIndex??series.findIndex(d=>d.date>=from)
  if(idx<20||base[0].date>from)return {error:'未滿 '+years+' 年或暖身期不足'}
  const sample=series.slice(idx),start=sample[0].date
  const a=base.find(t=>t.date===start),b=base.find(t=>t.date===end)
  if(!a||!b)return {error:'0050 起訖日未對齊'}
  if(rule===3&&series.slice(idx-3).some(t=>!Number.isFinite(t.foreign)))return {error:'外資歷史資料不完整'}
  if([sample,base.filter(t=>t.date>=start&&t.date<=end)].some(arr=>arr.some((x,i)=>i&&Math.abs(x.close/arr[i-1].close-1)>.22)))return {error:'價格跳動異常，請核對公司行動'}
  let equity=1,cash=1,peak=1,dd=0,entry=null
  const log=[]
  for(let i=idx;i<series.length;i++){
   const prev=series[i-1],x=series[i],signal=prev.s[rule]
   if(entry&&(signal<0||prev.close<=entry.open*(1-stop))){
    const ret=net(entry.open,x.open,id)
    cash*=1+ret
    log.push({buy:entry.date,sell:x.date,ret,stop:prev.close<=entry.open*(1-stop)})
    entry=null
   }else if(!entry&&signal>0)entry=x
   equity=entry?cash*(1+net(entry.open,x.close,id)):cash
   peak=Math.max(peak,equity);dd=Math.min(dd,equity/peak-1)
  }
  const count=log.length
  return {start,end,ret:equity-1,bench:net(a.open,b.close,'0050'),dd,count,win:count?log.filter(x=>x.ret>0).length/count:null,expect:count?avg(log.map(x=>x.ret)):null,entry:entry?.date,stop:entry?entry.open*(1-stop):null,log,signal:last.s[rule],next:entry?(last.s[rule]<0||last.close<=entry.open*(1-stop)?'出場':'持有'):last.s[rule]>0?'進場':'等待'}
 }
 function evaluate(id,data,base,rule,stop=.05){
  const trio=simulate(id,data,base,rule,3,stop),five=simulate(id,data,base,rule,5,stop)
  const why=trio.error||five.error||([trio,five].some(r=>r.count<10)?'任一期平倉不足 10 筆':[trio,five].some(r=>r.ret<=r.bench)?'未同時勝過 0050':[trio,five].some(r=>r.ret<=0||r.expect<=0)?'報酬或期望值未達正值':'')
  return {trio,five,why,eligible:!why&&five.next==='進場'&&trio.next==='進場'}
 }
 function radar(data,margin,flows,revs){
  const d=data.at(-1)
  const m=margin?.find(t=>t.date===d.date)
  const delta=m?.MarginPurchaseYesterdayBalance>0?m.MarginPurchaseTodayBalance/m.MarginPurchaseYesterdayBalance-1:null
  const buyers=flows?.filter(t=>t.date===d.date&&['Foreign_Investor','Investment_Trust','Dealer_self','Dealer_Hedging'].includes(t.name))||[]
  const net=buyers.length===4?buyers.reduce((s,t)=>s+t.buy-t.sell,0):null
  const pair=revs?.filter(t=>t.create_time<=d.date&&t.revenue>0).sort((a,b)=>a.date.localeCompare(b.date)).slice(-2)||[]
  const growth=pair.length===2&&Date.parse(pair[1].date)-Date.parse(pair[0].date)<35*86400000&&Date.parse(d.date)-Date.parse(pair[1].date)<75*86400000?pair[1].revenue/pair[0].revenue-1:null
  const typical=avg(data.slice(-21,-1).map(t=>t.Trading_Volume))
  const volume=data.length>20&&typical>0?d.Trading_Volume/typical:null
  const high=data.length>=20&&d.close>=Math.max(...data.slice(-20).map(t=>t.close))*.97
  const hot=delta>=.05&&high&&volume>=1.5
  const low=delta<=-.05&&growth!=null&&growth>=-.05&&net>0
  const short=Number.isFinite(m?.ShortSaleTodayBalance)?m.ShortSaleTodayBalance:null
  const shortDelta=short!==null&&m.ShortSaleYesterdayBalance>0?short/m.ShortSaleYesterdayBalance-1:null
  const bias=data.length>=20?d.close/avg(data.slice(-20).map(t=>t.close))-1:null
  return {delta,growth,net,volume,hot,low,short,shortDelta,bias}
 }
 return {prepare,evaluate,simulate,net,tax,rules,radar}
})()
if(typeof module!=='undefined')module.exports=Model
