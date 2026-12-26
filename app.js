'use strict'
const $=id=>document.getElementById(id), html=(id,value)=>$(id).innerHTML=value
function setSize(size){
 const root=document.documentElement
 root.classList.toggle('xl',size==='xl')
 root.classList.toggle('compact',size==='small')
 document.querySelectorAll('[data-size]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.size===size)))
 try{localStorage.stockpathSize=size}catch{}
 if(rows.length){plot();historyMatch();drawRecent()}
}
const fontSize=()=>parseFloat(getComputedStyle(document.documentElement).fontSize)
const api='https://api.finmindtrade.com/api/v4/', colors=['var(--amber)','var(--purple)','var(--blue)'], periods=[5,10,20]
const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:2}):'—'
const signed=n=>(n>0?'+':'')+n.toFixed(2), pct=n=>signed(n*100)+'%', color=n=>n>0?'up':n<0?'down':''
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
const clean=x=>String(x).replace(/[<>&"']/g,'')
let names={'2330':'台積電','2317':'鴻海','2454':'聯發科','0050':'元大台灣50','2308':'台達電','6488':'環球晶'}
let watch=['2330','2317','2454','2308','0050']
try{const saved=JSON.parse(localStorage.stockpath);if(Array.isArray(saved))watch=saved.filter(valid).slice(0,10)}catch{}
function valid(id){return /^\d{4,6}[A-Z]?$/.test(id)}
let id='2330', rows=[],span=60,editing=false,seq=0
const cache=new Map()
let limitedUntil=0,batchPromise
const pending=new Map()
async function fetchData(path){
 if(pending.has(path))return pending.get(path)
 const task=requestData(path)
 pending.set(path,task)
 try{return await task}finally{pending.delete(path)}
}
async function requestData(path){
 if(Date.now()<limitedUntil)throw Error('免費額度暫停')

 const res=await fetch(api+path,{signal:AbortSignal.timeout(18000),redirect:'error'})
 const json=await res.json()
 if(json.status===402||res.status===402)limitedUntil=Date.now()+300000
 if(!res.ok||!Array.isArray(json.data))throw Error('無法取得資料')
 return json.data
}
async function catalog(){
 try{
 const list=await fetchData('data?dataset=TaiwanStockInfo')
 for(const x of list.sort((a,b)=>a.date.localeCompare(b.date)))if(valid(x.stock_id)&&['twse','tpex'].includes(x.type))names[x.stock_id]=clean(x.stock_name)
 renderWatch();if(rows.length)quote();suggest()
 }catch{}
}
function suggest(){
 const q=$('query').value.trim().toUpperCase().replaceAll('臺','台')
 const found=Object.keys(names).filter(k=>k.startsWith(q)||names[k].replaceAll('臺','台').toUpperCase().includes(q)).slice(0,8)
 html('results',q?found.map(k=>'<button type="button" data-id="'+k+'">'+k+'　'+names[k]+'</button>').join(''):'')
}
$('query').oninput=suggest
$('search').onsubmit=e=>{e.preventDefault();const q=$('query').value.trim().toUpperCase();const k=valid(q)?q:$('results').firstElementChild?.dataset.id;if(k)clinic(k);else html('results','<p>請輸入有效的股票代號或名稱。</p>')}
document.onclick=e=>{
 const k=e.target.closest('[data-id]')?.dataset.id
 if(k){const r=e.target.closest('[data-rule]');if(r){$('strategy').value=r.dataset.rule;$('stopRate').value='5';select(k);location.hash='test';$('test').scrollIntoView();return}if(editing&&$('watch').contains(e.target))toggle(k);else clinic(k)}
 if(!$('search').contains(e.target))html('results','')
}
async function daily(k,force=false){
 if(!force&&cache.has(k)&&Date.now()-cache.get(k).loaded<300000)return cache.get(k)
 let raw=await fetchData('data?dataset=TaiwanStockPrice&data_id='+k+'&start_date=2020-11-01').catch(()=>null)
 const fallback=!raw?.length
 if(fallback){
  await batchPromise
  const q=latestScreen?.twse?.quotes?.[k]
  if(k==='TAIEX')raw=(latestScreen?.twse?.index||[]).map(([date,open,max,min,close])=>({date,open,max,min,close,stock_id:k}))
  else raw=q?[{date:q[1],open:q[2],max:q[3],min:q[4],close:q[5],spread:q[6],Trading_Volume:q[7],stock_id:k}]:[]
  const prior=cache.get(k)
  if(prior?.length&&(!raw.length||prior.at(-1).date>=raw.at(-1).date)){prior.retained=!prior.fallback;return prior}
 }
 const data=raw.filter(x=>x.stock_id===k&&x.close>0&&x.open>0&&/^\d{4}-\d\d-\d\d$/.test(x.date)).sort((a,b)=>a.date.localeCompare(b.date))
 if(!data.length)throw Error()
 data.forEach((x,i)=>{
 x.ma=periods.map(n=>i+1>=n?mean(data.slice(i+1-n,i+1).map(d=>d.close)):null)
 x.roc=i>=10?x.close/data[i-10].close-1:null
 x.ret=i?x.close/data[i-1].close-1:null
 })
 data.fallback=fallback;data.loaded=Date.now();cache.set(k,data);return data
}
async function select(k,force=false){
 if(!valid(k))return
 const s=++seq; $('tested').textContent='查詢 '+k+' 中…'
 $('query').value='';suggest()
 $('status').textContent='查詢 '+k+' 中…'
 try{
 const data=await daily(k,force)
 if(s!==seq)return
 id=k;rows=data;$('labCode').replaceChildren(new Option(k,k));$('tested').textContent=k+' '+(names[k]||'')+' 回測'
 $('status').textContent='日線截至 '+rows.at(-1).date+(data.fallback?'（證交所備援，僅單日）':'（非即時）')
 $('recentPrice').hidden=rows.length<2;quote();drawRecent();plot();historyMatch();backtest();renderWatch();diagnosis();renderBook()
 }catch(e){if(s===seq)$('tested').textContent=k+' 讀取失敗，以下保留 '+id+' 的結果';if(s===seq)$('status').textContent=k+' 查詢失敗，請確認代號或稍後重試。'+(rows.length?'保留原資料。':'')}
}
$('refresh').onclick=()=>{benchmark=null;select(id,true);loadWatch(id);refreshBook(true)}
function metrics(pairs){return pairs.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')}
function change(d){
 const diff=Number.isFinite(d.spread)?d.spread:d.ret==null?0:d.close-d.close/(1+d.ret)
 return [diff,diff/(d.close-diff)]
}
function quote(){
 const d=rows.at(-1),[diff,r]=change(d)
 html('quote','<div class="row"><h2>'+(names[id]||'台股')+'</h2><span class="tag">'+id+'</span><button id="star">'+(watch.includes(id)?'★ 已自選':'☆ 加入自選')+'</button></div><div class="priceRow '+color(diff)+'"><small>收盤</small><span class="price">'+fmt(d.close)+'</span><strong>'+(diff>0?'▲ 漲 ':diff<0?'▼ 跌 ':'平盤 ')+fmt(Math.abs(diff))+'（'+pct(r)+'）</strong></div>')
 $('star').onclick=()=>toggle(id)
 html('stats',metrics([['開盤',fmt(d.open)],['最高',fmt(d.max)],['最低',fmt(d.min)],['成交量（股）',fmt(d.Trading_Volume)]]))
}
function toggle(k){
 if(watch.includes(k))watch=watch.filter(x=>x!==k)
 else if(watch.length<10)watch.push(k)
 else return alert('自選股最多 10 檔，請先移除一檔。')
 try{localStorage.stockpath=JSON.stringify(watch)}catch{}
 if(rows.length)quote();renderWatch()
}
$('edit').onclick=()=>{editing=!editing;$('edit').textContent=editing?'完成':'編輯';renderWatch()}
async function loadWatch(skip){
 for(const k of watch)if(k!==skip){try{await daily(k,true)}catch{cache.delete(k)}renderWatch()}
}
const svg=(w,h,body)=>'<svg width="100%" height="'+h+'" viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none">'+body+'</svg>'
const line=(a,x,y,c,w=2)=>'<path fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linejoin="round" d="'+a.map((v,i)=>v==null?'':(i&&a[i-1]!=null?'L':'M')+x(i).toFixed(2)+' '+y(v).toFixed(2)).join('')+'"/>'
function renderWatch(){
 const body=watch.map(k=>{
 const d=cache.get(k)?.at(-1),r=d?change(d)[1]:0
 const movement=r>0?'▲':r<0?'▼':''
 return '<button class="stock '+(id===k?'selected':'')+'" data-id="'+k+'" aria-pressed="'+(id===k)+'" title="'+(d?.date||'點選查詢')+'"><span>'+(names[k]||k)+'<small>'+k+(d?' · '+d.date.slice(5):'')+'</small></span><span>'+fmt(d?.close)+'</span><span class="'+color(r)+'">'+(editing?'移除':d?movement+Math.abs(r*100).toFixed(2)+'%':'查詢')+'</span></button>'
 }).join('')
 html('watch',body?'<div class="columns"><span>股名</span><span>收盤</span><span>'+(editing?'操作':'漲跌幅')+'</span></div>'+body:'<p>尚無自選股。</p>')
}
const ranges={20:'1 月',60:'3 月',120:'半年',240:'1 年',720:'3 年'}
$('ranges').onclick=e=>{if(e.target.value){span=+e.target.value;plot()}}
$('mode').onchange=$('ma').onchange=plot
function plot(){
 if(!rows.length||!$('plot').clientWidth)return
 if(rows.fallback){html('ranges','');html('legend','歷史資料暫不可用');html('chart','<p>目前僅有上市股票最近一日收盤，暫不繪製歷史圖表。</p>');$('tip').hidden=true;$('plot').onpointermove=null;$('plot').onpointerleave=null;return}
 html('ranges',Object.entries(ranges).map(([n,l])=>'<button value="'+n+'" class="'+(n==span?'active':'')+'">'+l+'</button>').join(''))
 const a=rows.slice(-span),n=a.length,w=$('plot').clientWidth,h=$('plot').clientHeight,fs=Math.round(fontSize()*.91),b=h-5*fs,right=w-4.85*fs
 const ma=$('ma').checked,candle=$('mode').selectedIndex,teal='var(--teal)'
 const vals=a.flatMap(d=>[d.max,d.min,...(ma?d.ma:[])]).filter(Number.isFinite)
 vals.push(...adjustedRange(a))
 const lo=Math.min(...vals),hi=Math.max(...vals),vol=Math.max(1,...a.map(d=>d.Trading_Volume))
 const X=i=>6+i*(right-6)/Math.max(1,n-1),Y=v=>fs+(hi-v)*(b-fs)/(hi-lo||1)
 let s='<defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#34bcae" stop-opacity=".25"/><stop offset="1" stop-color="#34bcae" stop-opacity=".01"/></linearGradient></defs>'
 for(let j=0;j<=4;j++){
 const v=lo+(hi-lo)*j/4,y=Y(v)
 s+='<path stroke="var(--line)" stroke-dasharray="4 4" d="M0 '+y+'H'+right+'"/><text x="'+(right+6)+'" y="'+(y+4)+'">'+fmt(v)+'</text>'
 }
 a.forEach((d,i)=>{
 const x=X(i),c=d.close>=d.open?'var(--red)':'var(--green)',bw=Math.max(.65,Math.min(12,right/n*.64))
 s+='<path stroke="'+c+'" opacity=".78" stroke-width="'+bw+'" d="M'+x+' '+(h-1.7*fs)+'v-'+(d.Trading_Volume/vol*2.6*fs)+'"/>'
 if(candle)s+='<path stroke="'+c+'" d="M'+x+' '+Y(d.max)+'V'+Y(d.min)+'"/><rect fill="'+c+'" x="'+(x-bw/2)+'" width="'+bw+'" y="'+Math.min(Y(d.open),Y(d.close))+'" height="'+Math.max(1,Math.abs(Y(d.open)-Y(d.close)))+'"/>'
 })
 if(!candle){
 const path=line(a.map(d=>d.close),X,Y,teal,2.4)
 s+=path.replace('fill="none"','fill="url(#fill)"').replace('stroke-width="2.4"','stroke-width="0"').replace('"/>','L'+X(n-1)+' '+b+'L6 '+b+'Z"/>')+path+'<circle cx="'+X(n-1)+'" cy="'+Y(a.at(-1).close)+'" r="4" fill="'+teal+'"/>'
 }
 s+=overlay(a,X,Y)
 if(ma)colors.forEach((c,j)=>s+=line(a.map(d=>d.ma[j]),X,Y,c,2))
 const count=Math.min(n,Math.max(2,Math.min(7,Math.floor(right/(fs*3.65))+1)))
 for(let j=0;j<count;j++){
 const i=Math.round((n-1)*j/Math.max(1,count-1))
 s+='<text x="'+Math.max(0,X(i)-fs*1.3)+'" y="'+(h-6)+'">'+(span>240?a[i].date.slice(2,7):a[i].date.slice(5))+'</text>'
 }
 html('legend',ma?colors.map((c,i)=>'<strong style="color:'+c+'">━ MA'+periods[i]+'　'+fmt(a.at(-1).ma[i])+'</strong>').join(''):'下方長條為每日成交量')
 html('chart',svg(w,h,'<g fill="var(--muted)" font-size="'+fs+'">'+s+'<text x="'+(right+6)+'" y="'+(h-2.3*fs)+'">成交量</text><path id="cross" stroke="#8ba0ae" stroke-dasharray="3 4"/></g>'))
 const tip=$('tip');tip.hidden=true
 $('plot').onpointermove=e=>{
 const i=Math.min(n-1,Math.max(0,Math.round((e.clientX-$('plot').getBoundingClientRect().left-6)*(n-1)/(right-6)))),d=a[i]
 $('cross').setAttribute('d','M'+X(i)+' 0V'+(h-25))
 tip.hidden=false;tip.style.left=(X(i)>w/2?8:Math.max(0,w-10*fontSize()))+'px'
 tip.innerHTML=d.date+'<br>開 '+fmt(d.open)+'　收 '+fmt(d.close)+'<br>高 '+fmt(d.max)+'　低 '+fmt(d.min)+'<br>量 '+fmt(d.Trading_Volume)+' 股'
 }
 $('plot').onpointerleave=()=>{tip.hidden=true;$('cross').removeAttribute('d')}
}
new ResizeObserver(()=>{plot();historyMatch()}).observe($('plot'))

let rank=0,comparison=null
function historyMatch(){
 $('alertLink').textContent=''
 if(!rows.length)return
 const year=Number($('year').value)
 if(comparison?.data!==rows||comparison.year!==year){
  rank=0
  const saved=rows.fallback&&latestScreen?.date===rows.at(-1).date&&latestScreen.patterns?.[id]?.[year]
  comparison={data:rows,year,...(saved||findCurves(rows,year))}
 }
 const {recent,current,picks,count}=comparison
 if(!picks.length)return html('match','<p>所選期間缺少可比較的走勢。請改選其他年份，或確認有足夠的收盤價變化。</p>')
 const best=picks[0]
 if(best.score>=.9)$('alertLink').textContent=id+' 歷史相似走勢提醒 · 曲線相關係數 '+best.score.toFixed(3)+'　查看比對 ↓'
 const {segment,past,score,gap,tail,until}=picks[rank]
 const period=a=>'<time>'+a[0]+'</time> 至 <time>'+a.at(-1)+'</time>'
 const w=$('match').clientWidth||480,fs=fontSize()*.9,h=fs*12
 const horizon=Number($('follow').value),path=tail.slice(0,horizon+1)
 const bound=Math.max(.1,...current.concat(past,path).map(Math.abs))
 const left=fs*(bound>=100?4:3.3),right=w-10,base=h*.44
 const x=k=>left+k*(right-left)/(20+horizon),y=v=>base-v/bound*(base-fs)
 let body=''
 for(const v of [bound,0,-bound]){
  body+='<path d="M'+left+' '+y(v)+'H'+right+'" stroke="'+(v?'var(--line)':'var(--edge)')+'" stroke-dasharray="5 5"/><text x="0" y="'+(y(v)+fs*.32)+'">'+(v?v.toFixed(bound<10?1:0):0)+'%</text>'
 }
 body+='<rect x="'+x(20)+'" y="0" width="'+(right-x(20))+'" height="'+(h-fs*1.5)+'" fill="var(--teal)" opacity=".07"/><path d="M'+x(20)+' 0V'+(h-1.5*fs)+'" stroke="var(--muted)" stroke-dasharray="4 4"/>'
 for(const k of (w<520&&horizon===5?[0,20+horizon]:[0,20,20+horizon])){
  body+='<text x="'+x(k)+'" y="'+(h-4)+'" text-anchor="'+(k===0?'start':k===20&&horizon>=20?'middle':'end')+'">'+(k===0?'起點':k===20?'比對終點':'+'+horizon+' 日')+'</text>'

 }
 body+=line(past,x,y,'var(--purple)',3.5).replace('<path','<path stroke-dasharray="9 5"')+line(current,x,y,'var(--teal)',3)
 if(path.length>1)body+=line(path,k=>x(20+k),y,'var(--tail)',3.5)+'<circle cx="'+x(19+path.length)+'" cy="'+y(path.at(-1))+'" r="4" fill="var(--tail)"/>'
 const graph=svg(w,h,'<g fill="var(--muted)" font-size="'+fs+'">'+body+'</g>')
 const after=tail.length>horizon?pct((100+tail[horizon])/(100+tail[0])-1):'資料不足'
 const legend=path.length>1?'━ 歷史後續 '+(path.length-1)+' 日，至 '+until[path.length-1]:'無不重疊的後續資料'
 const buttons=picks.map((_,j)=>'<button data-rank="'+j+'" aria-pressed="'+(rank===j)+'">第 '+(j+1)+' 名</button>').join('')
 const open=$('match').querySelector?.('details')?.open
 html('match','<p>近 20 個交易日共比對 '+count.toLocaleString('en-US')+' 段歷史走勢。</p>'+
 '<div class="row ranks">'+buttons+'</div><div role="status">'+
 '<h3>'+(score>=.9?'高度相似':score>=.7?'走勢相近':'相似度有限')+'　<span>曲線相關係數 '+score.toFixed(3)+'</span></h3>'+
 '<p class="recent">━━ 近期　'+period(recent)+'</p><p class="past">┄┄ 歷史　'+period(segment)+'</p></div>'+
 '<p class="tailKey">'+legend+'</p>'+graph+'<p>以 0% 為起點，兩條曲線平均相差 '+gap.toFixed(2)+' 個百分點。</p>'+
 '<div class="metrics">'+metrics([['該歷史區間漲跌幅',pct(past.at(-1)/100)],['其後 '+horizon+' 個交易日漲跌幅',after]])+'</div>'+
 '<small>陰影區僅繪製歷史實際收盤走勢，排除與近期重疊的日期。未還原價格可能受除權息或分割影響，並非預測。</small>'+
 '<details '+(open?'open':'')+'><summary>比對方法與提醒條件</summary><p>以 21 筆收盤價計算 20 個交易日的累積漲跌幅，使用皮爾森相關係數衡量曲線形狀。係數越接近 1，走勢方向越一致，漲跌幅度仍可能不同。</p><p>從 2020 年 11 月起的可用資料中，按區間結束年份篩選，排除與近期重疊的日期，最多列出三段彼此不重疊的走勢。最高係數達 0.90 時顯示提醒。大量比對可能找到偶然相似的走勢。</p></details>')
}
$('match').onclick=e=>{
 const button=e.target.closest('[data-rank]')
 if(!button)return
 rank=Number(button.dataset.rank)
 historyMatch()
 $('match').querySelector('[aria-pressed="true"]').focus({preventScroll:true})
}
$('follow').onchange=historyMatch
$('year').onchange=historyMatch
for(let y=new Date().getFullYear();y>=2020;y--)$('year').add(new Option(y+' 年',y))


let textSize='large'
try{if(['xl','small'].includes(localStorage.stockpathSize))textSize=localStorage.stockpathSize}catch{}
setSize(textSize)
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-size]')
 if(b)setSize(b.dataset.size)
})
const todayKey=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
const since=days=>new Date(Date.now()-days*86400000).toISOString().slice(0,10)

let market=[],weather='',opinion='',marketSeq=0
function theme(dark){
 document.documentElement.classList.toggle('dark',dark)
 $('tea').setAttribute('aria-pressed',String(dark))
 $('tea').textContent=dark?'淺色':'深色'
 document.querySelector('meta[name="theme-color"]').content='#0d1522'
 try{localStorage.gudongTheme=dark?'tea':'paper'}catch{}
}
$('tea').onclick=()=>theme(!document.documentElement.classList.contains('dark'))
try{theme(localStorage.gudongTheme==='tea')}catch{theme(false)}
function expand(open){
 $('analysis').hidden=!open
 $('abacus').setAttribute('aria-expanded',String(open))
 $('abacus').textContent=open?'收起技術分析':'展開技術分析'
 if(open&&rows.length){plot();historyMatch()}
}
$('abacus').onclick=()=>expand($('analysis').hidden)
function navigate(){
 const hash=location.hash.slice(1),deep=['history','test','lab','savings'].includes(hash)
 const page=['basket','journal','watchlist','savings'].includes(hash)?'basket':['lab','test','picks'].includes(hash)?'picks':['history','clinic','market'].includes(hash)?'clinic':'today'
 document.querySelectorAll('.page').forEach(el=>el.hidden=el.id!==page)
 document.querySelectorAll('nav a').forEach(el=>el.setAttribute('aria-current',el.hash==='#'+page?'page':'false'))
 if(page==='clinic')panelSelect($('clinic'),expert?'analysis':'summaryQuote')
 if(page==='basket')panelSelect($('basket'),hash==='watchlist'||hash==='savings'?'watchlist':'bookColumn')
 if(page==='picks')panelSelect($('picks'),hash==='test'?'test':expert?'research':'signals')
 if(hash==='history')expand(true)
 if(page==='clinic'&&hash!=='history')expand(expert)
 if(hash==='journal'&&!$('alarm').textContent)$('entry').open=true
 if(hash==='test'||hash==='watchlist'||hash==='journal')$(hash).scrollTop=0
 if(page==='clinic'&&rows.length){plot();historyMatch()}
 if(page==='today')indexChart()
 if(page!=='basket'&&editing)$('edit').click()
 requestAnimationFrame(()=>{if(deep||hash==='journal'||hash==='watchlist')$(hash).scrollIntoView();else window.scrollTo(0,0)})
}
window.addEventListener('hashchange',navigate)
document.addEventListener('click',e=>{
 const link=e.target.closest('a[href^="#"]')
 if(link&&link.hash===location.hash){e.preventDefault();navigate()}
})
function clinic(k){
 if(location.hash!=='#clinic')location.hash='clinic'
 else window.scrollTo(0,0)
 $('query').blur()
 select(k)
}
function describe(data){
 const d=data.at(-1),avg=d.ma[2]
 if(!avg)return '未滿 20 個交易日，暫無均線。'
 const gap=d.close/avg-1
 return '收盤'+(gap>=0?'高於':'低於')+' 20 日均線 '+Math.abs(gap*100).toFixed(1)+'%'
}
function flows(list,date,target,unit){
 const lines=list.filter(x=>x.date===date)
 if(!lines.length)return html(target,'<p>本交易日暫無法人資料。</p>')
 const totals=[['外資','Foreign_Investor'],['投信','Investment_Trust'],['自營商','Dealer_self','Dealer_Hedging']].map(([title,...types])=>{
  const entries=lines.filter(x=>types.includes(x.name))
  return [title,entries.length?entries.reduce((sum,x)=>sum+x.buy-x.sell,0)/unit:null]
 })
 const max=Math.max(1,...totals.map(x=>Math.abs(x[1])))
 const suffix=unit===1?' 股':' 億元'
 html(target,'<small>'+date+' · '+(unit===1?'個股':'上市市場')+'</small>'+totals.map(([label,v])=>'<div class="flow"><div class="row"><strong>'+label+'</strong><span class="'+color(v)+'">'+(v===null?'暫無資料':(v>0?'買超 ':v<0?'賣超 ':'持平 ')+fmt(Math.abs(v))+suffix)+'</span></div><div><i class="'+color(v)+'" style="width:'+100*Math.abs(v)/max+'%"></i></div></div>').join('')+'')
 return totals[0][1]
}
async function loadMarket(force=false){
 const request=++marketSeq
 $('asof').textContent='載入收盤資料…'
 try{
 const a=await daily('TAIEX',force)
 if(request!==marketSeq)return
 market=a;marketSummary()
 const d=a.at(-1),[diff,r]=change(d)
 weather=describe(a);if(a.fallback&&!d.ma[2])weather='未滿 20 個交易日，暫無月線。'
 $('asof').textContent=d.date+' 收盤 · 非即時'
 html('lead','<h2>臺灣加權指數</h2><div class="priceRow '+color(diff)+'"><span class="price">'+fmt(d.close)+'</span><strong>'+ (a.length===1?'前收暫缺':(diff>0?'▲ ':diff<0?'▼ ':'')+signed(diff)+'（'+pct(r)+'）')+'</strong></div><p>'+weather+'</p>')
 html('sessionStats',metrics([['開盤',fmt(d.open)],['最高',fmt(d.max)],['最低',fmt(d.min)]]))
 const amount=d.Trading_money/1e8,avg=mean(a.slice(-20).map(x=>x.Trading_money/1e8))
 $('climate').textContent='近 60 個交易日 · 成交金額 '+fmt(amount)+' 億元，較 20 日平均'+(amount>=avg?'增加 ':'減少 ')+Math.abs((amount/avg-1)*100).toFixed(1)+'%。'
 if(a.fallback){
  $('asof').textContent=d.date+' 收盤 · 證交所備援（非即時）'
  $('climate').textContent='本月 '+a.length+' 個交易日，成交金額暫缺。'
 }
 indexChart()
 html('major','<p>正在查詢…</p>')
 const list=await fetchData('data?dataset=TaiwanStockTotalInstitutionalInvestors&start_date='+d.date).catch(()=>[])
 if(request===marketSeq){flows(list,d.date,'major',1e8);macroDate='';marketLight(d,list);renderBook()}
 }catch{if(request===marketSeq&&!market.length){$('tape').textContent='目前沒有大盤資料，請稍後更新。';$('macro').textContent='資金雷達等待行情。'}if(request===marketSeq)$('asof').textContent='大盤更新失敗，請稍後重試。'+(market.length?'保留 '+market.at(-1).date+' 資料。':'')}
}
$('reload').onclick=()=>{batchPromise=dailyScreen();loadMarket(true);refreshBook(true)}
function indexChart(){
 const w=$('indexChart').clientWidth,h=$('indexChart').clientHeight
 if(!market.length||!w||!h)return
 if(market.length<2){$('indexChart').textContent='本月資料尚不足。';return}
 const days=market.slice(-60),p=days.map(x=>x.close),lo=Math.min(...p),hi=Math.max(...p),fs=fontSize()*.9
 const X=i=>6+(w-12)*i/(p.length-1),Y=v=>h-2.7*fs-(v-lo)/(hi-lo||1)*(h-4.4*fs)
 let body=''
 for(const v of [lo,hi])body+='<path stroke="var(--line)" stroke-dasharray="4 4" d="M0 '+Y(v)+'H'+w+'"/><text x="0" y="'+(v===lo?Y(v)+fs+3:Y(v)-9)+'">'+fmt(v)+'</text>'
 body+=line(p,X,Y,'var(--teal)',3)+'<circle cx="'+(w-6)+'" cy="'+Y(p.at(-1))+'" r="5" fill="var(--teal)"/>'
 html('indexChart',svg(w,h,'<g font-size="'+fs+'" fill="var(--muted)">'+body+'<text y="'+(h-4)+'">'+days[0].date.slice(5)+'</text><text x="'+w+'" y="'+(h-4)+'" text-anchor="end">'+days.at(-1).date.slice(5)+'</text></g>'))
}
new ResizeObserver(indexChart).observe($('indexChart'))
async function diagnosis(){
 const data=rows,d=data.at(-1),k=id;html('radar','正在評估融資及營收…')
 opinion=describe(data)
 $('words').textContent=opinion
 const vol=mean(data.slice(-5).map(x=>x.Trading_Volume))
 const cards=[['近 20 日均價',fmt(d.ma[2])],['成交量對比 5 日均量',data.length>=5&&vol?fmt(d.Trading_Volume/vol)+' 倍':'—'],['外資動向','查詢中'],['最近月營收','查詢中']]
 html('health',metrics(cards));html('funds','查詢中')
 const get=(ds,start)=>fetchData('data?dataset='+ds+'&data_id='+k+'&start_date='+start).catch(()=>[])
 const [list,revs]=await Promise.all([get('TaiwanStockInstitutionalInvestorsBuySell','2020-11-01'),get('TaiwanStockMonthRevenue',since(150))])
 if(data!==rows)return
 if(!data.fallback)study(data,k,list);checkStock(data,k,list,revs)
 const net=flows(list,d.date,'funds',1),rev=revs.filter(t=>t.create_time<=d.date).at(-1)
 cards[2][1]=!Number.isFinite(net)?'暫無資料':(net>0?'買超 ':net<0?'賣超 ':'持平 ')+fmt(Math.abs(net))+' 股'
 cards[3]=rev&&Number.isFinite(rev.revenue)?[Number(rev.revenue_year)+' 年 '+Number(rev.revenue_month)+' 月營收',fmt(rev.revenue/1e8)+' 億元']:['月營收','暫無資料']
 html('health',metrics(cards))
}
function calculate(){
 const m=+$('monthly').value,y=+$('term').value,r=+$('yield').value/1200
 $('money').textContent=fmt(m);$('years').textContent=y;$('rate').textContent=fmt(r*1200)
 const total=r?m*((1+r)**(12*y)-1)/r:m*12*y
 html('saving',metrics([['期末估值',fmt(Math.round(total))+' 元'],['月均股息',fmt(Math.round(total*r))+' 元']]))
}
for(const k of ['monthly','term','yield'])$(k).oninput=calculate
$('basketRefresh').onclick=async e=>{const btn=e.currentTarget;btn.disabled=true;btn.textContent='更新中…';try{await loadWatch()}finally{btn.disabled=false;btn.textContent='更新自選'}}
calculate()
const portrait=new Image()
portrait.src='gudong.png'
async function postcard(page,share){
 const stock=page==='clinic',a=stock?rows:market,msg=$(page+'Note')
 msg.textContent=''
 if(!a.length||a.length<2){msg.textContent='目前缺少可繪圖的歷史資料。';return}
 const d=a.at(-1),[changeValue,r]=change(d),name=stock?(names[id]||'台股')+' '+id:'臺灣加權指數'
 const title='股董 ｜ '+(stock?'個股分析':'市場總覽')
 const canvas=document.createElement('canvas')
 canvas.width=1080;canvas.height=900
 const c=canvas.getContext('2d')
 function write(s,x,y,size,color='#17283e'){
  c.fillStyle=color;c.font='bold '+size+'px "Microsoft JhengHei", sans-serif';c.fillText(s,x,y,960)
 }
 c.fillStyle='#f6f8fb';c.fillRect(0,0,1080,900)
 c.strokeStyle='#b18a3a';c.lineWidth=3;c.strokeRect(22,22,1036,856)
 await portrait.decode().catch(()=>{})
 if(portrait.naturalWidth)c.drawImage(portrait,775,67,255,255)
 write(title,65,105,42,'#17395b')
 write(d.date+' 收盤',65,172,38)
 write(name,65,267,58)
 write(fmt(d.close)+'  '+pct(r),65,367,72,changeValue>=0?'#ab3024':'#176044')
 const p=a.slice(-20).map(v=>v.close),lo=Math.min(...p),hi=Math.max(...p)
 c.beginPath();p.forEach((v,i)=>c.lineTo(70+i*935/Math.max(1,p.length-1),540-(v-lo)/(hi-lo||1)*118))
 c.strokeStyle='#165781';c.lineWidth=8;c.stroke()
 write('近 '+p.length+' 個交易日走勢',65,600,30)
 const words=stock?opinion:weather
 write(words.slice(0,22),65,673,40);write(words.slice(22),65,734,40)
 write('股董  ·  '+(a.fallback?'證交所':'FinMind')+' 日線  ·  僅供研究參考，非投資建議',65,831,32)
 const blob=await new Promise(resolve=>canvas.toBlob(resolve))
 if(!blob){msg.textContent='無法產生圖片。';return}
 const file=new File([blob],(stock?id:'TAIEX')+'-'+d.date+'.png',{type:'image/png'})
 if(share&&navigator.canShare?.({files:[file]})){
  try{await navigator.share({title,files:[file]});return}catch(e){if(e.name==='AbortError')return}
 }
 const link=document.createElement('a')
 link.href=URL.createObjectURL(blob);link.download=file.name;link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),60000)
 msg.textContent=share?'已改為下載圖片，可在 LINE 選取圖片分享。':'已產生 PNG 圖片。'
}
document.querySelectorAll('[data-export],[data-share]').forEach(button=>button.onclick=()=>postcard(button.dataset.export||button.dataset.share,!!button.dataset.share))
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&market.length&&market.loaded<Date.now()-1800000){loadMarket(true);refreshBook(true);dailyScreen()}
})
'use strict'
const notes=['MA5 > MA10 > MA20 進場，反向排列出場。','10 日報酬轉正時進場，負值時出場。','9 日 KD 的 K 值上穿 D 值進場，下穿時出場。','外資連續 3 個交易日買超進場，單日賣超出場。']
let expert=false,quant=null,benchmark=null,latestScreen=null,macroDate=''
const dollars=n=>Number.isFinite(n)?fmt(n)+' 元':'—'
const percent=n=>Number.isFinite(n)?pct(n):'—'
const winRate=r=>r.win==null?'—':(r.win*100).toFixed(1)+'%'
const ruleIndex=()=>Number($('strategy').value)
const stopRate=()=>Number($('stopRate').value)/100
const fetchSet=(name,k,start)=>fetchData('data?dataset='+name+(k?'&data_id='+k:'')+'&start_date='+start).catch(()=>null)
let modeAnimation=null
const viewNames={
 today:['市場總覽','市場資金動向'],
 clinic:['個股分析','個股技術與籌碼'],
 picks:['今日選股','量化選股與回測'],
 basket:['持倉管理','持倉與風控管理']
}
function modeTitles(pro){
 for(const [page,names] of Object.entries(viewNames)){
  const title=$(page).querySelector('h1')
  title.textContent=names[+pro]

 }
}
function marketSummary(){
 const a=market,d=a.at(-1)
 if(!d)return
 const [diff,rate]=change(d)
 const hi=Math.max(...a.slice(-20).map(t=>t.max)),lo=Math.min(...a.slice(-20).map(t=>t.min))
 const mark=a.length>1?'<strong class="'+color(diff)+'">'+signed(diff)+'　'+pct(rate)+'</strong>':''
 html('tape','<div class="indexPrice"><small>加權指數 · 收盤</small><b>'+fmt(d.close)+'</b>'+mark+'</div><div class="tapeValues">'+metrics([['開盤',fmt(d.open)],['最高',fmt(d.max)],['最低',fmt(d.min)],['近 '+Math.min(20,a.length)+' 日區間',fmt(lo)+' – '+fmt(hi)]])+'</div>')
}
function changeView(pro,animate=false){
 if(animate&&expert===pro)return
 expert=pro
 const root=document.documentElement
 root.classList.toggle('pro',pro)
 $('simple').setAttribute('aria-pressed',String(!pro))
 $('expert').setAttribute('aria-pressed',String(pro))
 try{localStorage.gudongView=pro?'pro':'simple'}catch{}
 modeTitles(pro)
 panelSelect($('clinic'),pro?'analysis':'summaryQuote')
 panelSelect($('picks'),location.hash==='#test'?'test':pro?'research':'signals')
 if(pro){
  $('proRadar').append($('radar'))
 }else{
  $('health').after($('radar'))
 }
 $('mode').selectedIndex=pro?1:0
 expand(pro)
 if(pro&&market.length){marketSummary();macro()}
 if(rows.length){plot();backtest()}
 renderBook()
 if(!animate)return
 const page=document.querySelector('.page:not([hidden])')
 $('modeStatus').textContent='已切換至'+(pro?'專業模式':'簡易模式')
 modeAnimation?.cancel()
 window.scrollTo({top:0,behavior:'instant'})
 if(page?.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  modeAnimation=page.animate([
   {opacity:.22,transform:'translateY(12px)'},
   {opacity:1,transform:'translateY(0)'}
  ],{duration:310,easing:'cubic-bezier(.2,.72,.22,1)'})
 }
}

function daysOf(k,ds){return fetchSet('TaiwanStock'+ds,k,'2020-11-01')}
async function historyData(k,data,flow){
 const [div,split]=await Promise.all([daysOf(k,'DividendResult'),daysOf(k,'SplitPrice')])
 if(k==='0050'&&(!split?.some(e=>e.date==='2025-06-18')||!div?.length))throw Error('0050 分割或配息資料不完整')
 return Model.prepare(k,data,div,split,flow)
}
async function getBench(){
 if(!benchmark)benchmark=daily('0050').then(a=>historyData('0050',a,[])).catch(e=>{benchmark=null;throw e})
 return benchmark
}
async function study(data,k,flow){
 try{
  const [series,base]=await Promise.all([historyData(k,data,flow),getBench()])
  if(data!==rows)return
  quant={data,series,base}
  backtest();plot()
 }catch{
  if(data===rows){renderLab();$('report').textContent='還原股價或 0050 資料不足，暫停回測。請更新日線重試。';$('guide').textContent='策略資料尚未齊備。'}
 }
}

function backtest(){
 renderLab()
 if(!rows.length)return
 if(rows.fallback){
  const item=latestScreen?.items.find(r=>r.id===id&&r.rule===ruleIndex())
  const r=$('horizon').value==='5'?item?.five:item?.trio
  $('stopText').textContent=fmt(stopRate()*100)+'%'
  $('guide').textContent='證交所備援模式，僅顯示已排程的回測。'
  html('report',!r||r.error||stopRate()!==.05?'<p>即時查詢額度不足，備援僅提供研究樣本固定 5% 停損的批次結果。</p>':'<p>'+r.start+' 至 '+r.end+' · 批次模擬，固定停損 5%</p><div class="metrics">'+metrics([['淨報酬',pct(r.ret)],['同期 0050',pct(r.bench)],['勝率',winRate(r)],['最大回撤',percent(r.dd)],['每筆期望值',percent(r.expect)],['平倉筆數',r.count]])+'</div>')
  return
 }
 if(quant?.data!==rows){
  $('report').textContent='正在核對公司行動及 0050 基準…'
  $('guide').textContent='正在核對策略資料…'
  return
 }
 const rule=ruleIndex(),stop=stopRate()
 $('stopText').textContent=fmt(stop*100)+'%'
 const {trio,five,why,eligible}=Model.evaluate(id,quant.series,quant.base,rule,stop)
 const result=$('horizon').value==='5'?five:trio
 const hint=why|| (eligible?'符合雙期間篩選條件':'通過績效門檻，目前無一致的新進場訊號')
 const info=r=>r.error||('策略 '+pct(r.ret)+' ／ 0050 '+pct(r.bench)+' ／ 勝率 '+winRate(r))
 html('guide','<p>'+notes[rule]+'</p><p>3 年　'+info(trio)+'</p><p>5 年　'+info(five)+'</p><b>'+hint+'</b>')
 if(result.error)return html('report','<p>'+result.error+'，無法提供本期績效。</p>')
 const r=result
 const table=metrics([['策略淨報酬',pct(r.ret)],['同期 0050',pct(r.bench)],['最大回撤',pct(r.dd)],['已平倉勝率',winRate(r)],['每筆平均淨報酬',percent(r.expect)],['已平倉筆數',r.count]])
 html('report','<p>'+r.start+' 至 '+r.end+'</p><div class="metrics">'+table+'</div><p>次日模擬訊號　'+r.next+'<br>'+(r.entry?'模擬進場日 '+r.entry+'，目前停損參考 '+dollars(r.stop):'未持倉。以本次收盤試算，停損參考 '+dollars(rows.at(-1).close*(1-stop)))+'</p><details><summary>模擬交易明細（'+r.count+' 筆）</summary>'+r.log.slice().reverse().map(t=>'<p>'+t.buy+' → '+t.sell+'<br>'+ (t.stop?'停損':'策略出場')+'　'+pct(t.ret)+'</p>').join('')+'</details><details><summary>成交與成本假設</summary><p>收盤判讀，次日開盤全額模擬成交。若收盤跌幅達停損比例，次日開盤退出，跳空可能擴大損失。可買小數股。每邊手續費 0.1425%，賣出稅按股票 0.3%、00 開頭以股票型 ETF 0.1% 估算，不適用特殊稅率商品。未計最低手續費、滑價與成交限制。</p><p>利用除權息與分割參考價向前調整，比照再投入估算。基準為同期首日開盤買入 0050，末日收盤扣成本估值。未平倉損益納入淨值與回撤，勝率和每筆期望值只計已平倉交易。回測並非實際成交。</p></details>')
}
function overlay(a,X,Y){
 if(!expert||!$('costLines').checked||quant?.data!==rows)return ''
 const map=new Map(quant.series.slice(-a.length).map(x=>[x.date,x]))
 return ['foreignLine','trustLine'].map((key,j)=>line(a.map(d=>{
  const t=map.get(d.date)
  return t?.[key]?t[key]*d.close/t.close:null
 }),X,Y,j?'#d68b1d':'var(--purple)',3).replace('<path','<path stroke-dasharray="6 4"')).join('')
}
function adjustedRange(a){
 if(!expert||!$('costLines').checked||quant?.data!==rows)return []
 return quant.series.slice(-a.length).flatMap(t=>[t.foreignLine,t.trustLine].map(v=>v*t.raw.close/t.close)).filter(Number.isFinite)
}
async function checkStock(data,k,flows,revs){
 const d=data.at(-1)
 const [margin,pe]=await Promise.all([fetchSet('TaiwanStockMarginPurchaseShortSale',k,since(90)),fetchSet('TaiwanStockPER',k,since(420))])
 if(data!==rows)return
 const {delta,net,growth,hot,low,volume,short,shortDelta}=(data.fallback&&latestScreen?.date===d.date&&latestScreen.radar.find(t=>t.id===k))||Model.radar(data,margin,flows,revs)
 const values=pe?.filter(t=>t.date<=d.date&&t.PER>0)||[],now=values.find(t=>t.date===d.date)
 const p=now&&values.length>=120?values.filter(t=>t.PER<now.PER).length/values.length:null
 const gap=d.ma[2]?d.close/d.ma[2]-1:null
 const grade=[gap,growth,net,p].every(Number.isFinite)?['C','C','B','A','S'][Number(gap>=0)+Number(growth>=0)+Number(net>0)+Number(p<.8)]:'資料不足'
 const valuation=p===null?'無足夠本益比資料':(p<.2?'相對便宜':p>=.8?'相對偏貴':'中間區間')+' · 第 '+Math.floor(100*p)+' 百分位'
 const warning=hot?'融資激增、股價在高檔且爆量，留意追價風險。':low?'融資降溫、營收月減未逾 5%，法人買超，可列入研究。':delta==null?'缺少融資資料，無法判讀。':gap>=.1||p>=.8?'價格或估值偏高，先留意追價風險。':net===null||growth===null?'營收或法人資料不足，僅供部分判讀。':'未觸發融資異常組合。'
 html('radar','<div class="row"><h2>個股體檢　'+grade+'</h2><b>'+valuation+'</b></div>'+gradeCards(gap,growth,net,p)+'<p>'+warning+'</p><div class="metrics forPro">'+metrics([['融資餘額日變化',percent(delta)],['融券餘額',short==null?'—':fmt(short)+' 張'],['融券日變動',percent(shortDelta)],['相對前 20 日均量',Number.isFinite(volume)?fmt(volume)+' 倍':'—'],['已公告月營收月增率',percent(growth)],['法人合計買賣超',net==null?'—':fmt(net)+' 股'],['20 日乖離率',percent(gap)],['本益比',now?fmt(now.PER)+' 倍':'—']])+'</div><details><summary>評分與散戶反指標雷達</summary><p>收盤不低於 20 日均價、月營收未減、法人買超、近 420 天正本益比分位低於 80%，各得一分。4 分 S、3 分 A、2 分 B、其餘 C。分位低於 20% 視為相對便宜。此為簡化觀察分數，未經獲利驗證。</p><p>過熱門檻為融資餘額日增至少 5%、距 20 日最高收盤不到 3%、量達前 20 日均量 1.5 倍。降溫條件為融資日減至少 5%、月營收變動不低於 −5%、法人合計買超。融資減少無法證明斷頭，單月營收也無法完整反映體質。</p></details>')
}
async function macro(){
 const d=market.at(-1),date=d.date
 if(date===macroDate)return
 macroDate=date
 const get=(name,k='')=>fetchSet(name,k,since(70))
 const [margin,fx,mtx,oi,tx]=await Promise.all([get('TaiwanStockTotalMarginPurchaseShortSale'),get('TaiwanExchangeRate','USD'),get('TaiwanFuturesInstitutionalInvestors','MTX'),get('TaiwanFuturesDaily','MTX'),get('TaiwanFuturesInstitutionalInvestors','TX')])
 if(date!==macroDate)return
 const m=margin?.find(t=>t.date===date&&t.name==='MarginPurchaseMoney')
 const retail=mtx?.filter(t=>t.date===date)||[]
 const total=oi?.filter(t=>t.date===date&&t.trading_session==='position'&&!t.contract_date.includes('/')).reduce((a,b)=>a+b.open_interest,0)
 const ratio=retail.length===3&&total?retail.reduce((v,t)=>v+t.short_open_interest_balance_volume-t.long_open_interest_balance_volume,0)/total:null
 const foreign=tx?.find(x=>x.date===date&&x.institutional_investors==='外資')
 const position=foreign?foreign.long_open_interest_balance_volume-foreign.short_open_interest_balance_volume:null
 if(!m&&!retail.length&&!position&&!fx?.length&&!$('major').querySelector('.flow span')){
  const changeOver=n=>market.length>n?pct(d.close/market.at(-1-n).close-1):'—'
  html('macro','<h2>指數動能</h2><div class="metrics">'+metrics([
   ['5 日漲跌幅',changeOver(5)],['10 日漲跌幅',changeOver(10)],
   ['5 日均線',fmt(d.ma[0])],['10 日均線',fmt(d.ma[1])]
  ])+'</div><small>法人、融資及匯率資料暫缺，僅顯示可由指數日線計算的數值。</small>')
  return
 }
 const matched=market.flatMap(x=>{
  const rate=fx?.find(t=>t.date===x.date&&t.spot_buy>0&&t.spot_sell>0)
  return rate?[{date:x.date,index:x.close,usd:(rate.spot_buy+rate.spot_sell)/2}]:[]
 }).slice(-20)
 let chart='<p>匯率資料不足。</p>'
 if(matched.length>=10){
  const paths=['index','usd'].map(k=>matched.map(x=>100*(x[k]/matched[0][k]-1)))
  const range=Math.max(.1,...paths.flat().map(Math.abs))
  chart='<p><strong style="color:var(--teal)">━━ 加權指數</strong>　<strong style="color:var(--purple)">┄┄ 美元兌台幣</strong></p>'+svg(560,170,'<path stroke="var(--edge)" d="M0 85H560"/>'+paths.map((p,j)=>line(p,i=>4+552*i/(p.length-1),v=>85-v/range*78,j?'var(--purple)':'var(--teal)',3).replace('<path',j?'<path stroke-dasharray="7 4"':'<path')).join(''))+'<small>'+matched[0].date+' 至 '+matched.at(-1).date+' 共同交易日累計變動　指數 '+pct(paths[0].at(-1)/100)+' ／ 匯率 '+pct(paths[1].at(-1)/100)+'</small>'
 }
 const temperature=moneyTemp(ratio,m,d.ma[2]?d.close/d.ma[2]-1:null)
 html('macro','<h2>市場資金雷達</h2>'+temperature.label+'<div class="metrics">'+metrics([['20 日乖離率',d.ma[2]?pct(d.close/d.ma[2]-1):'—'],['外資臺指期淨未平倉',position==null?'—':fmt(position)+' 口'],['外資現貨買賣超',$('major').querySelector('.flow span')?.textContent||'—'],['融資餘額',m?fmt(m.TodayBalance/1e8)+' 億元':'—'],['小台非三大法人淨部位占比（估）',percent(ratio)],['美元即期買賣中價',matched.length?fmt(matched.at(-1).usd)+' 元 · '+matched.at(-1).date:'—']])+'</div><details><summary>匯率比較與計算說明</summary>'+temperature.detail+chart+'<p>小台估值為三大法人未平倉空單減多單，除以小台日盤未平倉總口數。其他交易人也包含非散戶。融資餘額僅呈現借款規模，無法據此判斷融資維持率。免費來源缺少完整分點、大戶與實際法人持倉成本。</p></details>')
}
function marketLight(d,list){
 const f=list.find(t=>t.date===d.date&&t.name==='Foreign_Investor')
 const risk=Number(d.close<d.ma[2])+Number(f?.buy<f?.sell)
 const text=!f||!d.ma[2]?'':risk===2?'外資賣超，指數低於月線':risk?'指數與外資動向分歧':'指數站上月線，外資未賣超'
 $('traffic').textContent=text
 if(expert)macro()
 renderScreen()
}
function screenRow(item){
 const x=item.five
 return '<div class="screenRow"><button data-id="'+item.id+'" data-rule="'+item.rule+'">'+item.id+' '+(names[item.id]||'')+' · '+Model.rules[item.rule]+'</button><span>'+(item.why|| (item.eligible?'模擬進場條件成立':'等待新訊號'))+'</span><small>'+[item.trio,x].map((r,i)=>(i?'5':'3')+' 年 '+(r.error||('淨報酬 '+percent(r.ret)+' ／ 0050 '+percent(r.bench)+' ／ 勝率 '+winRate(r)+' ／ '+r.count+' 筆'))).join('<br>')+'</small></div>'
}
async function dailyScreen(){
 for(const url of ['https://raw.githubusercontent.com/ChenYi-Yuan/tw-stock-lab/main/daily.json','daily.json']){
  try{
   const j=await (await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8000)})).json()
   if(!/^\d{4}-\d\d-\d\d$/.test(j.date)||!j.items.length||j.items.length!==j.radar?.length*4||!j.items.every(x=>valid(x.id)&&Number.isInteger(x.rule)))continue
   if(!j.radar||!j.twse?.quotes||!Array.isArray(j.ledger)||!j.patterns)continue
   latestScreen=JSON.parse(JSON.stringify(j),(k,v)=>typeof v==='string'?clean(v):v)
   for(const [code,q] of Object.entries(latestScreen.twse.quotes))if(valid(code)&&!names[code])names[code]=clean(q[0])
   renderScreen();renderLab();if(rows.fallback){comparison=null;historyMatch()}return
  }catch{}
 }
 if(latestScreen)latestScreen.retained=true
 renderLab();$('screen').textContent='暫時無法載入每日篩選。'
}
let book=[]
try{book=JSON.parse(localStorage.gudongBook||'[]').filter(p=>valid(p.id)&&p.open>0&&p.stop>0&&p.qty>0)}catch{}
const bookDay=()=>todayKey()
function saveBook(next){
 try{localStorage.gudongBook=JSON.stringify(next)}
 catch{$('journalMsg').textContent='無法儲存，請確認瀏覽器允許本站使用本機儲存空間。';return false}
 book=next;renderBook(true);return true
}
function renderBook(force=false){
 if(!$('holdings'))return
 const alerts=[]
 drawPortfolio()
 const cards=book.map((p,i)=>{
  const d=cache.get(p.id)?.at(-1)
  const ready=d&&d.date>=p.date
  const active=!p.exit,breach=active&&ready&&d.close<=p.stop
  const end=p.exit||(ready?d.close:null),targetHit=active&&ready&&p.target&&d.close>=p.target
  const text=p.id+' '+(names[p.id]||'')
  if(breach)alerts.push(text+'　'+d.date+' 收盤 '+fmt(d.close)+' ≤ 停損 '+fmt(p.stop))
  return '<article class="holding '+(breach?'hit':'')+'"><button data-id="'+p.id+'">'+text+'</button>　'+(active?breach?'已觸及停損':targetHit?'已達停利價':!ready?'等待報價':d.date<market.at(-1)?.date?'報價落後大盤':'追蹤中':'已平倉')+
  '<p>'+clean(p.date)+'　買進 '+fmt(p.open)+' 元 × '+fmt(p.qty)+' 股　停損 '+fmt(p.stop)+' 元'+(p.target?'　停利 '+fmt(p.target)+' 元':'')+'</p><small>進場成本占本金 '+(principal()>0?pct(p.open*p.qty*1.001425/principal()):'—')+'</small><p>買進理由　'+clean(p.reason)+(p.exit?'<br>出場理由　'+clean(p.exitReason||'舊紀錄未填'):'')+'</p><p>'+
  (end?(p.exit?clean(p.exitDay)+' 賣出 ':d.date+' 收盤 ')+fmt(end)+' 元 · 估計淨損益 '+dollars(p.qty*p.open*(1+.001425)*Model.net(p.open,end,p.id)):'尚無買進日以後的收盤資料')+'</p>'+
  (active?'<details><summary>記錄賣出</summary><form class="closeTrade row" data-index="'+i+'"><label>日期<input type="date" name="when" required min="'+clean(p.date)+'" max="'+bookDay()+'" value="'+bookDay()+'"></label><label>賣價<input type="number" name="sale" min=".01" step=".01" required></label><label>出場理由<input name="exitReason" maxlength="180" required></label><button>全數平倉</button></form></details>':'')+
  '<button data-remove="'+i+'">刪除紀錄</button></article>'
 }).join('')
 if(force||!$('holdings').querySelector('details[open]'))html('holdings',cards||'<p>尚未建立模擬持倉。</p>')
 const activePositions=book.filter(p=>!p.exit)
 const cost=activePositions.reduce((v,p)=>v+p.open*p.qty*1.001425,0)
 const loss=activePositions.reduce((v,p)=>v-p.open*p.qty*1.001425*Model.net(p.open,p.stop,p.id),0)
 html('positionsTop','<h2>部位風險總覽</h2><div class="metrics">'+metrics([['持倉筆數',activePositions.length],['成本占本金',principal()>0?pct(cost/principal()):'—'],['依停損價估計損失',dollars(loss)],['觸及停損',alerts.length+' 筆']])+'</div><small>以各筆停損價成交並計入估計費用。跳空可能擴大損失。</small>')
 document.body.classList.toggle('alarm',!!alerts.length&&!expert)
 html('alarm',alerts.length?'<a href="#journal">停損警報 · '+alerts.length+' 筆待檢查<br>'+alerts.join('<br>')+'<br>請核對最新報價與交易計畫，網站不會自行賣出。</a>':'')
}
async function refreshBook(force=false){
 await Promise.all([...new Set(book.map(x=>x.id))].map(k=>daily(k,force).catch(()=>null)))
 renderBook()
}
let labCache
function renderLab(){
 const pool=latestScreen?.lab||{}
 const codes=[...new Set([id,...Object.keys(pool)])].filter(valid)
 const picker=$('labCode')
 const keep=picker.value||id
 picker.replaceChildren(...codes.map(k=>new Option(k+' '+(names[k]||''),k)))
 picker.value=codes.includes(keep)?keep:id
 const k=picker.value,live=k===id&&quant?.data===rows&&rows.length>=1220
 let r=pool[k]
 if(live){
  if(labCache?.q!==quant||labCache.stop!==stopRate()){
   labCache={q:quant,stop:stopRate(),r:Lab.run(id,quant.series,quant.base,stopRate())}
  }
  r=labCache.r
 }
 if(!r||r.error)return $('labResult').textContent=r?.error||'尚無完整研究資料。可改選台積電等排程樣本。'
 const table=(heads,body)=>'<div class="matrix" tabindex="0" aria-label="'+heads[0]+'比較表，可水平捲動"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const diff=x=>(x>0?'+':'')+(100*x).toFixed(2)+' 個百分點'
 const h=r.horizons[2]
 const base=r.fixed[0],combo=r.fixed[4]
 const outcome=r.horizons.map(t=>[t.h+' 日',t.n+' 段',t.n?fmt(t.up*100)+'%':'—',percent(t.avg),percent(t.normal),percent(t.worst)])
 const choice=t=>Lab.names[t.choice]||'保留現金'
 const fixed=Lab.names.map((name,i)=>[name,...r.rounds.map(t=>percent(t.test[i].ret)),percent(r.fixed[i])])
 const rowsByRound=r.rounds.map((t,i)=>'<details><summary>第 '+(i+1)+' 輪 · '+choice(t)+'　'+pct(t.ret)+'</summary><p>選策略　'+t.from+' 至 '+t.until+'<br>驗證期　'+t.start+' 至 '+t.end+'</p>'+table(['候選策略','訓練淨報酬','訓練平倉','驗證淨報酬','驗證回撤','驗證勝率','驗證每筆平均','驗證平倉'],Lab.names.map((name,j)=>{
  const a=t.train[j],b=t.test[j]
  return [name,a.error||percent(a.ret),a.count??'—',b.error||percent(b.ret),percent(b.dd),winRate(b),percent(b.expect),b.count??'—']
 }))+'</details>').join('')
 const summary=(name,key)=>[name,...r.rounds.map(t=>pct(t[key])),pct(r[key])]
 html('labResult','<small>'+r.date+' 收盤 · '+(live?'依個股回測設定':'排程樣本，固定參數')+' · 停損 '+fmt(r.stop*100)+'%</small>'+
 '<h3>過去出現類似走勢後，股價怎麼走？</h3><p>'+(h.n?'找到 '+h.n+' 段相似走勢，其後 20 日平均漲跌 '+pct(h.avg)+'，同期所有可比區間平均 '+pct(h.normal)+'。':'沒有符合條件的 20 日案例。')+(h.n<5?' 樣本不足 5 段，無法通過型態篩選。':'')+'</p>'+
 table(['後續期間','樣本','上漲占比','平均漲跌','一般平均','最差表現'],outcome)+
 '<small>以還原價比對全部年份，與個股頁的原始價格前三名分開計算。各期間分別去除重疊案例，歷史占比不代表預測機率。</small>'+
 '<h3>先選策略，再看接下來的表現</h3><p>'+r.rounds[0].start+' 至 '+r.date+' · 三輪驗證，共 720 個交易日</p>'+
 '<div class="metrics">'+metrics([['動態選擇淨報酬',pct(r.ret)],['同期 0050',pct(r.bench)],['相差',diff(r.ret-r.bench)]])+'</div>'+
 '<p>同樣用均線交易，加上相似型態篩選後，三輪累計淨報酬由 '+pct(base)+' 變為 '+pct(combo)+'（'+diff(combo-base)+'）。</p>'+
 table(['策略','第一輪','第二輪','第三輪','累計淨報酬'],[summary('動態選擇','ret'),summary('0050','bench'),...fixed])+
 '<h3>每輪怎麼選？</h3>'+rowsByRound+'<p>這是歷史模擬。反覆調整參數查看同一段結果，會降低驗證的可信度。</p>')
}
$('labCode').onchange=renderLab

function initLab(){
 $('holdings').addEventListener('toggle',e=>{
  if(!e.target.open&&e.target.isConnected)renderBook()
 },true)
 $('simple').onclick=()=>changeView(false,true)
 $('expert').onclick=()=>changeView(true,true)
 $('strategy').onchange=backtest
 $('stopRate').oninput=backtest
 $('horizon').onchange=backtest
 $('costLines').onchange=plot
 $('tradeDay').max=$('tradeDay').value=bookDay()
 $('journalForm').onsubmit=async e=>{
  e.preventDefault()
  const form=e.currentTarget,fd=new FormData(form),k=fd.get('code').trim().toUpperCase(),p={id:k,date:fd.get('day'),open:+fd.get('price'),qty:+fd.get('qty'),stop:+fd.get('stop'),target:+fd.get('target')||null,reason:fd.get('reason').trim()}
  const msg=$('journalMsg')
  if(p.target&&p.target<=p.open){msg.textContent='停利價應高於買進價。';return}
  if(!valid(k)||!p.reason||p.stop>=p.open){msg.textContent='請確認代號、買進理由，且停損價需低於買價。';return}
  $('saveTrade').disabled=true
  try{
   const bars=await daily(k)
   if(!bars.some(t=>t.date===p.date)){msg.textContent='買進日缺少交易資料，請選擇已公布收盤價的交易日。';return}
   if(saveBook([p,...book])){$('entry').open=false;form.reset();$('tradeDay').value=bookDay();plan();msg.textContent='已儲存至本機。'}
  }catch{msg.textContent='無法確認股票代號，請稍後重試。'}
  finally{$('saveTrade').disabled=false}
 }
 $('holdings').onclick=e=>{
  if(e.target.dataset.remove!=null&&confirm('確定刪除此筆本機交易紀錄？'))saveBook(book.filter((_,i)=>i!==Number(e.target.dataset.remove)))
 }
 $('holdings').onsubmit=async e=>{
  e.preventDefault()
  const form=e.target,fd=new FormData(form),p=book[+form.dataset.index]
  if(!p||p.exit)return
  if(!fd.get('exitReason').trim())return alert('請填寫出場理由。')
  const data=await daily(p.id).catch(()=>[])
  if(!data.some(t=>t.date===fd.get('when')))return alert('請選擇已有收盤資料的交易日。')
  saveBook(book.map(t=>t===p?{...t,exit:+fd.get('sale'),exitDay:fd.get('when'),exitReason:fd.get('exitReason').trim()}:t))
 }
 $('checkBook').onclick=()=>refreshBook(true)
 $('newPosition').onclick=()=>{
  panelSelect($('basket'),'bookColumn')
  $('entry').open=true
  $('tradeCode').focus()
  $('entry').scrollIntoView({block:'nearest'})
 }
 document.querySelectorAll('.showAll').forEach(btn=>btn.onclick=()=>{
  const page=btn.closest('.page')
  const full=page.classList.toggle('unfolded')
  btn.textContent=full?'還原版面':'展開全頁'
  btn.setAttribute('aria-pressed',String(full))
  page.querySelectorAll('.desk *').forEach(node=>{if(node.scrollTop)node.scrollTop=0})
 })
 $('logHere').onclick=()=>{
  const d=rows.at(-1)
  if(!d)return
  $('tradeCode').value=id;$('tradeDay').value=d.date;$('tradePrice').value=d.close
  $('tradeStop').value='';$('reason').value='';$('target').value='';plan()
  $('entry').open=true;location.hash='journal'
 }
 let pro=false
 try{pro=localStorage.gudongView==='pro'}catch{}
 changeView(pro)
 batchPromise=dailyScreen();refreshBook()
}

function drawRecent(){
 const box=$('recentPrice'),w=box.clientWidth,h=box.clientHeight
 if(!w||!h||rows.length<2)return
 const sample=rows.slice(-60),p=sample.map(d=>d.close),min=Math.min(...p),max=Math.max(...p)
 const fs=fontSize()*.87
 const x=i=>6+(w-12)*i/(p.length-1),y=v=>h-2*fs-(h-4*fs)*(v-min)/(max-min||1)
 html('recentPrice',svg(w,h,'<g fill="var(--muted)" font-size="'+fs+'"><text y="'+fs+'">近 '+p.length+' 日收盤走勢</text><text text-anchor="end" x="'+w+'" y="'+fs+'">'+fmt(min)+' – '+fmt(max)+'</text><text y="'+(h-4)+'">'+sample[0].date+'</text><text text-anchor="end" x="'+w+'" y="'+(h-4)+'">'+sample.at(-1).date+'</text></g>'+line(p,x,y,'var(--teal)',3)))
}
new ResizeObserver(drawRecent).observe($('recentPrice'))

function panelSelect(page,k){
 page.dataset.panel=k
 page.querySelector('.desk').scrollTop=0
 for(const b of page.querySelectorAll('[data-show]'))b.setAttribute('aria-pressed',String(b.dataset.show===k))
}
function initPanels(){
 const filters=$('filterToggle')
 filters.onclick=()=>{
  const open=filters.getAttribute('aria-expanded')!=='true'
  filters.setAttribute('aria-expanded',String(open))
  filters.textContent=open?'收起篩選條件':'調整篩選條件'
 }
 const options={
  clinic:[['summaryQuote','行情'],['snapshot','體檢'],['analysis','技術分析']],
  picks:[['signals','訊號'],['research','篩選'],['test','回測']],
  basket:[['bookColumn','持倉紀錄'],['watchlist','自選股']]
 }
 for(const [key,links] of Object.entries(options)){
  const page=$(key),bar=document.createElement('div')
  bar.className='panelNav'
  for(const [k,label] of links){
   const b=document.createElement('button')
   b.textContent=label;b.dataset.show=k
   b.setAttribute('aria-controls',k)
   b.onclick=()=>{
    if(k==='analysis')expand(true)
    else if(key==='clinic'&&!expert)expand(false)
    panelSelect(page,k)
   }
   bar.append(b)
  }
  page.querySelector('.desk').before(bar)
  panelSelect(page,links[0][0])
 }
 new ResizeObserver(()=>document.documentElement.style.setProperty('--mobilebar-height',$('mobilebar').offsetHeight+'px')).observe($('mobilebar'))
}

initFour()
initPanels()
$('recheck').onclick=()=>{$('reload').click()}
initLab()
navigate()
loadMarket()
renderWatch();catalog();select(id);loadWatch(id)
let checkedDay=''
function afterClose(){
 const now=new Date(Date.now()+28800000)
 const key=todayKey()
 if(!document.hidden&&now.getUTCDay()%6&&now.getUTCHours()*60+now.getUTCMinutes()>=1200&&checkedDay!==key){
  checkedDay=key
  if(market.length&&market.loaded<Date.now()-600000){
   $('reload').click()
   benchmark=null;select(id,true);loadWatch(id)
  }
 }
}
setInterval(afterClose,60000)

function initIntro(){
 const guide=$('intro'),spot=$('spotlight'),next=$('nextIntro'),back=$('prevIntro')
 const steps=[
  ['#search','搜尋股票','輸入股名或代號，例如「2330」，再點選搜尋結果。'],
  ['#views','切換模式','點選「簡易模式」看重點，或選「專業模式」查看 K 線與籌碼。'],
  ['#mast a[href="#today"]:not(.logo)','市場總覽','點選「市場」查看加權指數與三大法人動向。行情為收盤資料。'],
  ['#mast a[href="#clinic"]','個股分析','點選「個股」查看股價走勢，也能比對歷史相似曲線。'],
  ['#mast a[href="#picks"]','選股回測','點選「選股」比較策略的歷史報酬與最大回撤。'],
  ['#mast a[href="#basket"]','持倉管理','點選「持倉」管理自選股、記錄模擬交易及檢查停損。']
 ]
 let i=0,target,returnFocus,frame
 const inactive=new Set()
 function enable(){
  for(const node of inactive)node.inert=false
  inactive.clear()
 }
 function position(){
  if(!guide.open)return
  const r=target.getBoundingClientRect(),results=$('results')
  const bottom=Math.max(r.bottom,i===0&&results.childElementCount?results.getBoundingClientRect().bottom:0)
  const width=document.documentElement.clientWidth,height=window.innerHeight
  Object.assign(spot.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:bottom-r.top+'px'})
  const x=Math.max(8,Math.min(width-guide.offsetWidth-8,r.left+(r.width-guide.offsetWidth)/2))
  const y=bottom+16
  Object.assign(guide.style,{left:x+'px',top:y+'px',maxHeight:Math.max(90,height-y-8)+'px'})
 }
 function schedule(){
  cancelAnimationFrame(frame)
  if(guide.open)frame=requestAnimationFrame(position)
 }
 function step(n){
  if(n===steps.length)return finish()
  i=n
  enable()
  const [selector,title,body]=steps[i]
  target=document.querySelector(selector)
  for(const node of document.querySelectorAll('main,footer,#mobilebar,#mast a,#mast button,#query')){
   if(!node.inert&&!target.contains(node)){node.inert=true;inactive.add(node)}
  }
  $('stepNumber').textContent='第 '+(i+1)+' / '+steps.length+' 步'
  $('introTitle').textContent=title
  $('introText').textContent=body
  $('stepBar').value=i+1
  back.disabled=i===0
  next.textContent=i===steps.length-1?'完成':'下一步'
  guide.scrollTop=0
  position()
  $('introTitle').focus({preventScroll:true})
  schedule()
 }
 function finish(){
  enable()
  spot.hidden=true
  guide.close()
  if(returnFocus?.getClientRects().length)returnFocus.focus({preventScroll:true})
  else if(target?.matches('a'))target.focus({preventScroll:true})
 }
 function show(){
  returnFocus=document.activeElement
  window.scrollTo({top:0,behavior:'instant'})
  guide.show()
  spot.hidden=false
  step(0)
  try{localStorage.setItem('gudongTourSeen','1')}catch{
   try{sessionStorage.setItem('gudongTourSeen','1')}catch{}
  }
 }
 $('openIntro').onclick=show
 $('skipIntro').onclick=finish
 next.onclick=()=>step(i+1)
 back.onclick=()=>step(i-1)
 document.addEventListener('keydown',e=>{
  if(!guide.open)return
  if(e.key==='Escape'){e.preventDefault();finish()}
  if(e.key==='Tab'){
   const controls=[...(target.matches('a')?[target]:target.querySelectorAll('input,button')),...guide.querySelectorAll('button:not(:disabled)')]
   const idx=controls.indexOf(document.activeElement)
   e.preventDefault()
   controls[idx<0?(e.shiftKey?controls.length-1:0):(idx+(e.shiftKey?-1:1)+controls.length)%controls.length].focus()
  }
 })
 document.addEventListener('click',e=>{
  if(!guide.open||!e.composedPath().includes(target))return
  if(i===0&&!e.target.closest('[data-id]'))return
  if(i===1&&!e.target.closest('button'))return
  step(i+1)
 })
 $('search').addEventListener('submit',()=>{
  if(guide.open&&i===0&&!$('results').querySelector('p'))step(1)
 })
 const observer=new ResizeObserver(schedule)
 for(const el of [$('mast'),$('results'),guide])observer.observe(el)
 window.addEventListener('resize',schedule)
 window.addEventListener('scroll',schedule,{passive:true})
 try{if(localStorage.getItem('gudongTourSeen'))return}
 catch{try{if(sessionStorage.getItem('gudongTourSeen'))return}catch{return}}
 show()
}
initIntro()
