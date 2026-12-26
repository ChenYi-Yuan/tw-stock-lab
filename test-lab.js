'use strict'
const assert=require('node:assert/strict'),Lab=require('./lab.js'),Model=require('./engine.js')
const prices=Array.from({length:1500},(_,i)=>{
 const close=100+10*Math.sin(i/9)+i/40
 return {date:new Date(Date.UTC(2018,0,1+i)).toISOString().slice(0,10),open:close,close,max:close+1,min:close-1}
})
const prep=p=>Model.prepare('2330',p,[],[],[])
const a=prep(prices),r=Lab.run('2330',a,a)
assert.equal(r.rounds.length,3)
assert.equal(r.rounds[0].start,a[780].date)
assert.equal(r.rounds[2].end,a.at(-1).date)
assert(r.rounds.some(t=>t.choice>=0))
assert(r.horizons.every(t=>t.n<=Math.floor((a.length-21)/(21+t.h))))
assert(Lab.run('2330',a.slice(0,500),a).error)
for(const [i,t] of r.rounds.entries()){
 const alt=prep(prices.map((x,j)=>j<780+240*i?x:{...x,open:125,close:125,max:126,min:124}))
 const check=Lab.run('2330',alt,a).rounds[i]
 assert.deepEqual(check.train,t.train)
 assert.equal(check.choice,t.choice)
 assert(t.until<t.start)
 assert(t.test[3].error)
}
const flat=prep(prices.map(x=>({...x,open:100,close:100,max:100,min:100})))
const z=Lab.run('2330',flat,flat)
assert.equal(z.ret,0)
assert(z.rounds.every(t=>t.choice===-1))
assert(z.horizons.every(t=>t.n===0))
assert(Math.abs(z.bench-((1+Model.net(100,100,'0050'))**3-1))<1e-10)
console.log('Walk-forward tests passed')
