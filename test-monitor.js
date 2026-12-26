'use strict'
const assert=require('node:assert/strict')
const M=require('./monitor.js'),Model=require('./engine.js'),find=require('./patterns.js'),advance=require('./ledger.js')
const today='2026-01-02'
assert.equal(M.state(today,today,false,today),'最新')
assert.equal(M.state(null,today,false,today),'缺漏')
assert.equal(M.state('2026-01-01',today,false,today),'延遲')
assert.equal(M.state(today,today,true,today),'備援')
assert.equal(M.state(today,today,true,'2026-01-09'),'備援 · 延遲')
const p={id:'2330',date:today,qty:10,open:100,stop:90,target:0,reason:'買入'}
const parsed=x=>M.parseBackup(JSON.stringify(x),today)
const file={format:'gudong-1',watch:['0050'],book:[p],capital:1000}
assert.equal(parsed(file).book[0].target,null)
for(const row of [{stop:101},{date:'2025-02-30'},{id:'aaa'},{exit:-1},{exitDay:today},{qty:1.2},{reason:''}]){
 assert.throws(()=>parsed({...file,book:[{...p,...row}]}))
}
assert.throws(()=>parsed({...file,watch:['0050','0050']}))
const storage={stockpath:'original',getItem(k){return this[k]},setItem(k,v){if(k==='gudongCapital')throw Error();this[k]=v},removeItem(k){delete this[k]}}
assert.throws(()=>M.restore(storage,file))
assert.equal(storage.stockpath,'original')
assert.equal(storage.gudongBook,undefined)
assert.equal(M.events([{date:today,close:90}],.05,2,[p]).length,3)
assert.equal(M.events([{date:today,close:91}],-.051,1,[p]).length,1)
assert.equal(M.events([],null,null,[p]).length,0)
const values=Array.from({length:160},(_,i)=>({date:new Date(Date.UTC(2026,0,2+i)).toISOString().slice(0,10),open:100,close:100+5*Math.sin(i/7)}))
for(const x of find(values,0).picks){
 assert(x.tail.length<=61)
 assert(x.until.at(-1)<values.at(-21).date)
 assert.equal(x.tail[0],x.past.at(-1))
}
assert.equal(find(values.slice(0,42),0).picks[0].tail.length,1)
const t={next:'進場',count:14,expect:.05,ret:.9,bench:.5}
const report={date:today,items:[{id:'2330',rule:1,eligible:true,trio:t,five:t}],radar:[{id:'2330',delta:0,bias:0}]}
const stocks=n=>({'0050':values.slice(0,n),'2330':values.slice(0,n)})
const start=advance([],report,stocks(1),today+'T10:00:00Z')
assert.equal(start[0].entries.length,1)
const changed={...report,items:[]}
const five=advance(start,changed,stocks(6),today+'T11:00:00Z')
assert.equal(five.length,1)
assert.deepEqual(Object.keys(five[0].entries[0].outcomes),['5'])
assert.equal(five[0].entries[0].outcomes[5].ret,Model.net(100,values[5].close,'2330'))
assert.deepEqual(start[0].entries[0].outcomes,{})
values[5].close=103
const end=advance(five,{...changed,date:values[60].date},stocks(61),values[60].date+'T11:00:00Z')
assert.deepEqual(Object.keys(end[0].entries[0].outcomes),['5','20','60'])
assert.deepEqual(end[0].entries[0].outcomes[5],five[0].entries[0].outcomes[5])
assert.equal(end[1].entries.length,0)
const later=advance([],report,stocks(6),values[1].date+'T05:30:00Z')
assert.deepEqual(later[0].entries[0].outcomes,{})
console.log('PASS: status, alerts, backups, curves and forward tracking')
