'use strict'
const $=id=>document.getElementById(id), html=(id,value)=>$(id).innerHTML=value
function setSize(xl){
 document.documentElement.classList.toggle('xl',xl)
 $('large').setAttribute('aria-pressed',String(!xl))
 $('extra').setAttribute('aria-pressed',String(xl))
 try{localStorage.stockpathSize=xl?'xl':'large'}catch{}
 if(rows.length){plot();historyMatch()}
}
const fontSize=()=>parseFloat(getComputedStyle(document.documentElement).fontSize)
const api='https://api.finmindtrade.com/api/v4/', colors=['#ffc857','#d5a0ff','#77baff'], periods=[5,10,20]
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
async function fetchData(path){
 const res=await fetch(api+path,{signal:AbortSignal.timeout(18000),redirect:'error'})
 const json=await res.json()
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
$('search').onsubmit=e=>{e.preventDefault();const q=$('query').value.trim().toUpperCase();const k=valid(q)?q:$('results').firstElementChild?.dataset.id;if(k)select(k);else $('status').textContent='找不到名稱，請輸入股票代號'}
document.onclick=e=>{
 const k=e.target.closest('[data-id]')?.dataset.id
 if(k){if(editing&&$('watch').contains(e.target))toggle(k);else select(k)}
 if(!$('search').contains(e.target))html('results','')
}
async function daily(k,force=false){
 if(!force&&cache.has(k)&&Date.now()-cache.get(k).loaded<300000)return cache.get(k)
 const data=(await fetchData('data?dataset=TaiwanStockPrice&data_id='+k+'&start_date=2020-11-01')).filter(x=>x.stock_id===k&&x.close>0&&x.open>0&&/^\d{4}-\d\d-\d\d$/.test(x.date)).sort((a,b)=>a.date.localeCompare(b.date))
 if(!data.length)throw Error()
 data.forEach((x,i)=>{
 x.ma=periods.map(n=>i+1>=n?mean(data.slice(i+1-n,i+1).map(d=>d.close)):null)
 x.roc=i>=10?x.close/data[i-10].close-1:null
 x.ret=i?x.close/data[i-1].close-1:null
 })
 data.loaded=Date.now();cache.set(k,data);return data
}
async function select(k,force=false){
 if(!valid(k))return
 const s=++seq
 $('query').value='';suggest()
 $('status').textContent='查詢 '+k+' 中…'
 try{
 const data=await daily(k,force)
 if(s!==seq)return
 id=k;rows=data
 $('status').textContent='日線截至 '+rows.at(-1).date+'（非即時）'
 quote();plot();guide();historyMatch();backtest();renderWatch()
 }catch(e){if(s===seq)$('status').textContent=k+' 查詢失敗，請確認代號或稍後重試。'+(rows.length?'保留原資料。':'')}
}
$('refresh').onclick=()=>{select(id,true);loadWatch(id)}
function metrics(pairs){return pairs.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')}
function change(d){
 const diff=Number.isFinite(d.spread)?d.spread:d.ret==null?0:d.close-d.close/(1+d.ret)
 return [diff,diff/(d.close-diff)]
}
function quote(){
 const d=rows.at(-1),[diff,r]=change(d)
 html('quote','<div class="row"><h2>'+(names[id]||'台股')+'</h2><span class="tag">'+id+'</span><button id="star">'+(watch.includes(id)?'★ 已自選':'☆ 加自選')+'</button></div><div class="priceRow '+color(diff)+'"><small>收盤</small><span class="price">'+fmt(d.close)+'</span><strong>'+(diff>0?'▲ 漲 ':diff<0?'▼ 跌 ':'平盤 ')+fmt(Math.abs(diff))+'（'+pct(r)+'）</strong></div>')
 $('star').onclick=()=>toggle(id)
 html('stats',metrics([['開盤',fmt(d.open)],['最高',fmt(d.max)],['最低',fmt(d.min)],['成交量（股）',fmt(d.Trading_Volume)]]))
}
function toggle(k){
 if(watch.includes(k))watch=watch.filter(x=>x!==k)
 else if(watch.length<10)watch.push(k)
 else return alert('自選最多 10 檔，請先移除一檔。')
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
 return '<button class="stock '+(id===k?'selected':'')+'" data-id="'+k+'" aria-pressed="'+(id===k)+'" title="'+(d?.date||'點選查詢')+'"><span>'+(names[k]||k)+'<small>'+k+'</small></span><span>'+fmt(d?.close)+'</span><span class="'+color(r)+'">'+(editing?'移除':d?movement+Math.abs(r*100).toFixed(2)+'%':'查詢')+'</span></button>'
 }).join('')
 html('watch',body?'<div class="columns"><span>股名</span><span>收盤</span><span>'+(editing?'操作':'漲跌幅')+'</span></div>'+body:'<p>搜尋個股後按「加自選」。</p>')
}
const ranges={20:'1 月',60:'3 月',120:'半年',240:'1 年',720:'3 年'}
$('ranges').onclick=e=>{if(e.target.value){span=+e.target.value;plot()}}
$('mode').onchange=$('ma').onchange=plot
function plot(){
 if(!rows.length)return
 html('ranges',Object.entries(ranges).map(([n,l])=>'<button value="'+n+'" class="'+(n==span?'active':'')+'">'+l+'</button>').join(''))
 const a=rows.slice(-span),n=a.length,w=$('plot').clientWidth,h=$('plot').clientHeight,fs=Math.round(fontSize()*.91),b=h-5*fs,right=w-4.85*fs
 const ma=$('ma').checked,candle=$('mode').selectedIndex,teal='#59edd8'
 const vals=a.flatMap(d=>[d.max,d.min,...(ma?d.ma:[])]).filter(Number.isFinite)
 const lo=Math.min(...vals),hi=Math.max(...vals),vol=Math.max(1,...a.map(d=>d.Trading_Volume))
 const X=i=>6+i*(right-6)/Math.max(1,n-1),Y=v=>fs+(hi-v)*(b-fs)/(hi-lo||1)
 let s='<defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#34bcae" stop-opacity=".25"/><stop offset="1" stop-color="#34bcae" stop-opacity=".01"/></linearGradient></defs>'
 for(let j=0;j<=4;j++){
 const v=lo+(hi-lo)*j/4,y=Y(v)
 s+='<path stroke="#3a4351" stroke-dasharray="4 4" d="M0 '+y+'H'+right+'"/><text x="'+(right+6)+'" y="'+(y+4)+'">'+fmt(v)+'</text>'
 }
 a.forEach((d,i)=>{
 const x=X(i),c=d.close>=d.open?'#ff6975':'#41e299',bw=Math.max(.65,Math.min(12,right/n*.64))
 s+='<path stroke="'+c+'" opacity=".78" stroke-width="'+bw+'" d="M'+x+' '+(h-1.7*fs)+'v-'+(d.Trading_Volume/vol*2.6*fs)+'"/>'
 if(candle)s+='<path stroke="'+c+'" d="M'+x+' '+Y(d.max)+'V'+Y(d.min)+'"/><rect fill="'+c+'" x="'+(x-bw/2)+'" width="'+bw+'" y="'+Math.min(Y(d.open),Y(d.close))+'" height="'+Math.max(1,Math.abs(Y(d.open)-Y(d.close)))+'"/>'
 })
 if(!candle){
 const path=line(a.map(d=>d.close),X,Y,teal,2.4)
 s+=path.replace('fill="none"','fill="url(#fill)"').replace('stroke-width="2.4"','stroke-width="0"').replace('"/>','L'+X(n-1)+' '+b+'L6 '+b+'Z"/>')+path+'<circle cx="'+X(n-1)+'" cy="'+Y(a.at(-1).close)+'" r="4" fill="'+teal+'"/>'
 }
 if(ma)colors.forEach((c,j)=>s+=line(a.map(d=>d.ma[j]),X,Y,c,2))
 const count=Math.min(n,Math.max(2,Math.min(7,Math.floor(right/(fs*3.65))+1)))
 for(let j=0;j<count;j++){
 const i=Math.round((n-1)*j/Math.max(1,count-1))
 s+='<text x="'+Math.max(0,X(i)-fs*1.3)+'" y="'+(h-6)+'">'+(span>240?a[i].date.slice(2,7):a[i].date.slice(5))+'</text>'
 }
 html('legend',ma?colors.map((c,i)=>'<strong style="color:'+c+'">━ MA'+periods[i]+'　'+fmt(a.at(-1).ma[i])+'</strong>').join(''):'下方長條為每日成交量')
 html('chart',svg(w,h,'<g fill="#d3dbe6" font-size="'+fs+'">'+s+'<text x="'+(right+6)+'" y="'+(h-2.3*fs)+'">成交量</text><path id="cross" stroke="#8ba0ae" stroke-dasharray="3 4"/></g>'))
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

class Strategy{
 run(data){
 let balance=1,entry=null,peak=1,dd=0,log=[]
 const sample=data.slice(-241)
 for(let i=1;i<sample.length;i++){
 const prev=sample[i-1],d=sample[i],signal=this.signal(prev)
 if(entry&&(signal<0||prev.close<=entry.open*.95)){
 const ret=d.open*.996/(entry.open*1.001)-1
 balance*=1+ret;log.push([entry,d,ret]);entry=null
 }else if(!entry&&signal>0)entry=d
 const equity=entry?balance*d.close*.996/(entry.open*1.001):balance
 peak=Math.max(peak,equity);dd=Math.min(dd,equity/peak-1)
 if(i===sample.length-1)balance=equity
 }
 return {balance,dd,log,entry,sample}
 }
}
class MovingAverage extends Strategy{
 signal(d){const [a,b,c]=d.ma;return !c?0:a>b&&b>c?1:a<b&&b<c?-1:0}
}
class Momentum extends Strategy{
 signal(d){return Math.sign(d.roc||0)}
}
const strategy=()=>$('strategy').selectedIndex?new Momentum():new MovingAverage()
function guide(){
 const d=rows.at(-1),sig=strategy().signal(d),roc=$('strategy').selectedIndex
 const label=roc?'ROC 10 日 '+(d.roc==null?'—':pct(d.roc)):sig>0?'均線多頭排列':sig<0?'均線空頭排列':'均線趨勢未明'
 html('guide','<div class="row"><h2>策略訊號</h2><a href="#test">查看回測 ↓</a></div><h3>'+label+'</h3><p>'+(rows.length<(roc?11:20)?'交易天數不足，暫不判讀。':sig>0?'策略符合進場條件。若尚未持有，模擬於次一交易日開盤買進。若以收盤價 '+fmt(d.close)+' 元試算，跌 5% 為 '+fmt(d.close*.95)+' 元。實際停損依成交價重算。':sig<0?'策略符合出場條件。若持有部位，模擬於次一交易日開盤賣出。':'目前未觸發進出場訊號。持有部位若收盤價較成本價下跌 5% 以上，將觸發停損。跳空可能擴大實際損失。')+'</p><small>依 '+d.date+' 收盤資料模擬</small>')
}
function backtest(){
 if(!rows.length)return
 guide()
 if(rows.length<22)return html('report','<p>日線資料不足，暫不回測。</p>')
 const {balance,dd,log,entry,sample}=strategy().run(rows)
 const desc=$('strategy').selectedIndex?'10 日變動率（ROC）為正時買進，為負時賣出。':'5 日、10 日及 20 日均線由高至低排列時買進，由低至高排列時賣出。'
 html('report','<p>'+sample[1].date+' 至 '+sample.at(-1).date+'</p><div class="metrics">'+metrics([['策略淨報酬率',pct(balance-1)],['最大回撤',pct(dd)],['買進持有報酬率',pct(sample.at(-1).close*.996/(sample[1].open*1.001)-1)],['已平倉勝率',log.length?(100*log.filter(x=>x[2]>0).length/log.length).toFixed(2)+'%':'—']])+'</div><details><summary>模擬交易明細（已平倉 '+log.length+' 筆）</summary>'+(entry?'<p>'+entry.date+' 買入 '+fmt(entry.open)+'，尚未平倉</p>':'')+log.map(([a,b,r])=>'<p>'+a.date+' 買進 '+fmt(a.open)+'<br>'+b.date+' 賣出 '+fmt(b.open)+'<br>淨報酬率 '+pct(r)+'</p>').join('')+'</details><p>'+desc+'</p><p>收盤價較買進價下跌 5% 或以上時觸發停損。所有訊號均於次一交易日開盤模擬成交。</p><details><summary>回測假設與交易成本</summary><p>回測期間最長為 240 個交易日。每次以全部可用資金進場，允許以小數股數模擬交易。</p><p>買進與賣出成本分別假設為成交金額的 0.1% 與 0.4%，包含模擬稅費，未計入滑價與股息。</p><p>每日依收盤價估值並扣除預估賣出成本。策略淨報酬率包含期末未實現損益。勝率僅計入已平倉交易。最大回撤為資產淨值自歷史高點的最大跌幅。</p></details>')
}
$('strategy').onchange=backtest
function corr(a,b){
 const x=mean(a),y=mean(b)
 let num=0,u=0,v=0
 a.forEach((n,i)=>{num+=(n-x)*(b[i]-y);u+=(n-x)**2;v+=(b[i]-y)**2})
 return u*v?Math.max(-1,Math.min(1,num/Math.sqrt(u*v))):NaN
}
const curve=a=>a.map(d=>100*(d.close/a[0].close-1))
function findCurves(data,year){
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
  if(picks.every(p=>Math.abs(p.i-item.i)>20))picks.push(item)
  if(picks.length===3)break
 }
 return {recent,current,picks,count:matches.length}
}
let rank=0,comparison=null
function historyMatch(){
 $('alertLink').textContent=''
 if(!rows.length)return
 const year=Number($('year').value)
 if(comparison?.data!==rows||comparison.year!==year){
  rank=0
  comparison={data:rows,year,...findCurves(rows,year)}
 }
 const {recent,current,picks,count}=comparison
 if(!picks.length)return html('match','<p>所選期間缺少可比較的走勢。請改選其他年份，或確認有足夠的收盤價變化。</p>')
 const best=picks[0]
 if(best.score>=.9)$('alertLink').textContent=id+' 歷史相似走勢提醒 · 曲線相關係數 '+best.score.toFixed(3)+'　查看比對 ↓'
 const {i,segment,past,score,gap}=picks[rank]
 const period=a=>'<time>'+a[0].date+'</time> 至 <time>'+a.at(-1).date+'</time>'
 const w=$('match').clientWidth||480,fs=fontSize()*.9,h=fs*12
 const bound=Math.max(.1,...current.concat(past).map(Math.abs))
 const left=fs*(bound>=100?4:3.3),right=w-10,base=h*.44
 const x=k=>left+k*(right-left)/20,y=v=>base-v/bound*(base-fs)
 let body=''
 for(const v of [bound,0,-bound]){
  body+='<path d="M'+left+' '+y(v)+'H'+right+'" stroke="'+(v?'#414b5a':'#8796a7')+'" stroke-dasharray="5 5"/><text x="0" y="'+(y(v)+fs*.32)+'">'+(v?v.toFixed(bound<10?1:0):0)+'%</text>'
 }
 for(const k of (w<500?[0,10,20]:[0,5,10,15,20])){
  body+='<text x="'+x(k)+'" y="'+(h-4)+'" text-anchor="'+(k===0?'start':k===20?'end':'middle')+'">'+(k?(w<500?k+'日':'第 '+k+' 日'):'起點')+'</text>'
 }
 body+=line(past,x,y,'#d5a0ff',3.5).replace('<path','<path stroke-dasharray="9 5"')+line(current,x,y,'#59edd8',3)
 const graph=svg(w,h,'<g fill="#d3dbe6" font-size="'+fs+'">'+body+'</g>')
 const after=i+5<rows.length-21?pct(rows[i+5].close/rows[i].close-1):'後續資料不足'
 const buttons=picks.map((_,j)=>'<button data-rank="'+j+'" aria-pressed="'+(rank===j)+'">第 '+(j+1)+' 名</button>').join('')
 const open=$('match').querySelector?.('details')?.open
 html('match','<p>近 20 個交易日共比對 '+count.toLocaleString('en-US')+' 段歷史走勢。</p>'+
 '<div class="row ranks">'+buttons+'</div><div role="status">'+
 '<h3>'+(score>=.9?'高度相似':score>=.7?'走勢相近':'相似度有限')+'　<span>曲線相關係數 '+score.toFixed(3)+'</span></h3>'+
 '<p class="recent">━━ 近期　'+period(recent)+'</p><p class="past">┄┄ 歷史　'+period(segment)+'</p></div>'+
 graph+'<p>以 0% 為起點，兩條曲線平均相差 '+gap.toFixed(2)+' 個百分點。</p>'+
 '<div class="metrics">'+metrics([['該歷史區間漲跌幅',pct(past.at(-1)/100)],['其後 5 個交易日漲跌幅',after]])+'</div>'+
 '<small>後續漲跌僅代表該次歷史結果，無法預測本次行情。</small>'+
 '<details '+(open?'open':'')+'><summary>比對方法與提醒條件</summary><p>以 21 筆收盤價計算 20 個交易日的累積漲跌幅，使用皮爾森相關係數衡量曲線形狀。係數越接近 1，走勢方向越一致，漲跌幅度仍可能不同。</p><p>從 2020 年 11 月起的可用資料中，按區間結束年份篩選，排除與近期重疊的日期，最多列出三段彼此不重疊的走勢。最高係數達 0.90 時顯示提醒。大量比對可能找到偶然相似的走勢。</p></details>')
}
$('match').onclick=e=>{
 const button=e.target.closest('[data-rank]')
 if(!button)return
 rank=Number(button.dataset.rank)
 historyMatch()
 $('match').querySelector('[aria-pressed="true"]').focus({preventScroll:true})
}
$('year').onchange=historyMatch
for(let y=new Date().getFullYear();y>=2020;y--)$('year').add(new Option(y+' 年',y))


$('large').onclick=()=>setSize(false)
$('extra').onclick=()=>setSize(true)
let preferXL=false
try{preferXL=localStorage.stockpathSize==='xl'}catch{}
setSize(preferXL)
renderWatch();catalog();select(id);loadWatch(id)
