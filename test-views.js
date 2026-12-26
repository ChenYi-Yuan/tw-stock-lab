const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const Model=require('./engine.js')
const ctx={Model}
vm.runInNewContext(fs.readFileSync('views.js','utf8'),ctx)
const r={count:10,expect:.05,ret:.6,bench:.4,next:'進場'}
const sample={id:'2330',trio:r,five:r,eligible:true}
const pack={items:[sample],radar:[{id:'2330',bias:.02,delta:.01,hot:false}]}
assert.equal(ctx.dailyChoices(pack,true).length,1)
assert.equal(ctx.dailyChoices(pack,false).length,0)
assert(!ctx.gates({...sample,five:{...r,expect:0}}))
assert(!ctx.gates({...sample,trio:{...r,count:9}}))
assert(!ctx.gates({...sample,trio:{...r,ret:.4}}))
pack.radar[0].hot=true
assert.equal(ctx.dailyChoices(pack,true).length,0)
const source=new Map([['2330',[{date:'2026-02-02',close:100},{date:'2026-02-03',close:102},{date:'2026-02-04',close:200}]]])
const p={id:'2330',date:'2026-02-02',qty:10,open:100,exit:103,exitDay:'2026-02-03'}
const first=ctx.portfolioData([p],source,10000)
assert.equal(first.points.length,2)
assert(Math.abs(first.points[1].pnl-(1030*.995575-1000*1.001425))<1e-6)
assert.equal(first.points[1].invested,0)
assert.equal(ctx.portfolioData([p],new Map(),10000),null)
console.log('Screen and journal tests passed')
