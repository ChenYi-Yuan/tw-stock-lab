const assert=require('node:assert/strict'),m=require('./engine.js')
assert(Math.abs(m.net(100,100,'2330')-((1-.001425-.003)/1.001425-1))<1e-12)
assert(m.net(100,100,'0050')>m.net(100,100,'2330'))
const pair=[200,50].map((price,i)=>({date:'2025-06-1'+(7+i),open:price,close:price,max:price,min:price}))
const split=m.prepare('0050',pair,[],[{date:'2025-06-18',before_price:200,after_price:50}],[])
assert.equal(split[0].close,split[1].close)
const data=Array.from({length:2000},(_,i)=>({date:new Date(Date.UTC(2021,0,i+1)).toISOString().slice(0,10),open:100,close:100,s:[0,0,0,0]}))
data.at(-4).s[0]=1
data.at(-3).close=94
data.at(-2).open=93
let r=m.simulate('2330',data,data,0,5,.05)
assert.equal(r.count,1)
assert.equal(r.log[0].sell,data.at(-2).date)
assert.equal(r.log[0].buy,data.at(-3).date)
assert.equal(r.expect,m.net(100,93,'2330'))
assert.equal(r.win,0)
assert(!m.evaluate('2330',data,data,0).eligible)
assert(m.simulate('2330',data,data,3,3,.05).error)
assert(m.simulate('2330',data.slice(-120),data,0,5,.05).error)
const date='2026-12-24'
const activity=Array.from({length:21},(_,i)=>({date,close:100,Trading_Volume:i===20?200:100}))
const margin=balance=>[{date,MarginPurchaseYesterdayBalance:100,MarginPurchaseTodayBalance:balance}]
assert(m.radar(activity,margin(106),[],[]).hot)
assert(!m.radar(activity,margin(90),[],[]).low)
const flows=['Foreign_Investor','Investment_Trust','Dealer_self','Dealer_Hedging'].map(name=>({date,name,buy:1,sell:0}))
const revs=['2026-11-01','2026-12-01'].map(date=>({date,create_time:date,revenue:100}))
assert(m.radar(activity,margin(90),flows,revs).low)
assert(!m.radar(activity,margin(90),flows,revs.slice(0,1)).low)
console.log('PASS')
