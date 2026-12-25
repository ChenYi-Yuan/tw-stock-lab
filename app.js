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
const api='https://api.finmindtrade.com/api/v4/', colors=['#995600','#6742bc','#205bbb'], periods=[5,10,20]
const fmt=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:2}):'—'
const signed=n=>(n>0?'+':'')+n.toFixed(2), pct=n=>signed(n*100)+'%', color=n=>n>0?'up':n<0?'down':''
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
const clean=x=>String(x).replace(/[<>&"']/g,'')
let names={'2330':'台積電','2317':'鴻海','2454':'聯發科','0050':'元大台灣50','2308':'台達電','6488':'環球晶'}
let watch=['2330','2317','2454','2308','0050']
try{const saved=JSON.parse(localStorage.stockpath);if(Array.isArray(saved))watch=saved.filter(valid).slice(0,10)}catch{}
function valid(id){return /^\d{4,6}[A-Z]?$/.test(id)}
let id='2330', rows=[],span=60,editing=false,seq=0,token='',tickId=0
const cache=new Map()
async function fetchData(path,headers={}){
 const res=await fetch(api+path,{headers,signal:AbortSignal.timeout(18000),redirect:'error'})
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
 quote();plot();guide();historyMatch();backtest();renderWatch();snapshot()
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
 const ma=$('ma').checked,candle=$('mode').selectedIndex,teal='#008d85'
 const vals=a.flatMap(d=>[d.max,d.min,...(ma?d.ma:[])]).filter(Number.isFinite)
 const lo=Math.min(...vals),hi=Math.max(...vals),vol=Math.max(1,...a.map(d=>d.Trading_Volume))
 const X=i=>6+i*(right-6)/Math.max(1,n-1),Y=v=>fs+(hi-v)*(b-fs)/(hi-lo||1)
 let s='<defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#21b9a5" stop-opacity=".25"/><stop offset="1" stop-color="#21b9a5" stop-opacity=".01"/></linearGradient></defs>'
 for(let j=0;j<=4;j++){
 const v=lo+(hi-lo)*j/4,y=Y(v)
 s+='<path stroke="#dfe6ed" stroke-dasharray="4 4" d="M0 '+y+'H'+right+'"/><text x="'+(right+6)+'" y="'+(y+4)+'">'+fmt(v)+'</text>'
 }
 a.forEach((d,i)=>{
 const x=X(i),c=d.close>=d.open?'#e24b60':'#009575',bw=Math.max(.65,Math.min(12,right/n*.64))
 s+='<path stroke="'+c+'" opacity=".48" stroke-width="'+bw+'" d="M'+x+' '+(h-1.7*fs)+'v-'+(d.Trading_Volume/vol*2.6*fs)+'"/>'
 if(candle)s+='<path stroke="'+c+'" d="M'+x+' '+Y(d.max)+'V'+Y(d.min)+'"/><rect fill="'+c+'" x="'+(x-bw/2)+'" width="'+bw+'" y="'+Math.min(Y(d.open),Y(d.close))+'" height="'+Math.max(1,Math.abs(Y(d.open)-Y(d.close)))+'"/>'
 })
 if(!candle){
 const path=line(a.map(d=>d.close),X,Y,teal,2.4)
 s+=path.replace('fill="none"','fill="url(#fill)"').replace('stroke-width="2.4"','stroke-width="0"').replace('"/>','L'+X(n-1)+' '+b+'L6 '+b+'Z"/>')+path+'<circle cx="'+X(n-1)+'" cy="'+Y(a.at(-1).close)+'" r="4" fill="'+teal+'"/>'
 }
 if(ma)colors.forEach((c,j)=>s+=line(a.map(d=>d.ma[j]),X,Y,c,1.5))
 const count=Math.min(n,Math.max(2,Math.min(7,Math.floor(right/(fs*3.65))+1)))
 for(let j=0;j<count;j++){
 const i=Math.round((n-1)*j/Math.max(1,count-1))
 s+='<text x="'+Math.max(0,X(i)-fs*1.3)+'" y="'+(h-6)+'">'+(span>240?a[i].date.slice(2,7):a[i].date.slice(5))+'</text>'
 }
 html('legend',ma?colors.map((c,i)=>'<strong style="color:'+c+'">━ MA'+periods[i]+'　'+fmt(a.at(-1).ma[i])+'</strong>').join(''):'下方長條為每日成交量')
 html('chart',svg(w,h,'<g fill="#374e67" font-size="'+fs+'">'+s+'<text x="'+(right+6)+'" y="'+(h-2.3*fs)+'">成交量</text><path id="cross" stroke="#8ba0ae" stroke-dasharray="3 4"/></g>'))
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
 const label=roc?'ROC 10 日 '+(d.roc==null?'—':pct(d.roc)):sig>0?'均線多頭排列':sig<0?'均線空頭排列':'均線尚未形成排列'
 html('guide','<div class="row"><h2>操作指南</h2><a href="#test">查看回測 ↓</a></div><h3>'+label+'</h3><p>'+(rows.length<(roc?11:20)?'交易天數不足，暫不判讀。':sig>0?'空手可模擬於次日開盤進場。若以收盤價 '+fmt(d.close)+' 元試算，跌 5% 為 '+fmt(d.close*.95)+' 元。實際停損依成交價重算。':sig<0?'空手先觀察，持有者可模擬次日開盤出場。等訊號轉強再評估進場。':'空手等待訊號，持有者留意收盤是否較買價跌 5%。跳空可能讓損失更大。')+'</p><small>依 '+d.date+' 收盤資料模擬</small>')
}
function backtest(){
 if(!rows.length)return
 guide()
 if(rows.length<22)return html('report','<p>日線資料不足，暫不回測。</p>')
 const {balance,dd,log,entry,sample}=strategy().run(rows)
 const desc=$('strategy').selectedIndex?'10 日變動率大於零買進，小於零賣出。':'MA5 ＞ MA10 ＞ MA20 買進，反向排列賣出。'
 html('report','<p>'+sample[1].date+' 至 '+sample.at(-1).date+'</p><div class="metrics">'+metrics([['策略淨報酬',pct(balance-1)],['最大回落',pct(dd)],['買進持有',pct(sample.at(-1).close*.996/(sample[1].open*1.001)-1)],['平倉勝率',log.length?pct(log.filter(x=>x[2]>0).length/log.length):'—']])+'</div><details><summary>交易紀錄（'+log.length+' 筆平倉）</summary>'+(entry?'<p>'+entry.date+' 買入 '+fmt(entry.open)+'，尚未平倉</p>':'')+log.map(([a,b,r])=>'<p>'+a.date+' 買 '+fmt(a.open)+'<br>'+b.date+' 賣 '+fmt(b.open)+'　'+pct(r)+'</p>').join('')+'</details><p>'+desc+'收盤跌至買價 95% 以下或等於該價時停損。全部訊號於次日開盤執行。</p><details><summary>成本與計算假設</summary><p>最多 240 個交易日，每次全額投入，可買小數股。假設買入成本 0.1%、賣出 0.4%，含模擬稅費，不計滑價與股息。每日按收盤扣除預估賣出成本估值，期末未平倉計入淨報酬，勝率只計平倉。最大回落為淨值自高點的最大跌幅。</p></details>')
}
$('strategy').onchange=backtest
function corr(a,b){
 const x=mean(a),y=mean(b)
 let num=0,u=0,v=0
 a.forEach((n,i)=>{num+=(n-x)*(b[i]-y);u+=(n-x)**2;v+=(b[i]-y)**2})
 return u*v?num/Math.sqrt(u*v):NaN
}
function historyMatch(){
 $('alertLink').textContent=''
 if(!rows.length)return
 const yr=+$('year').value,latest=rows.slice(-21),start=latest[0].date
 const r=latest.slice(1).map(d=>d.ret),target=yr+latest.at(-1).date.slice(4)
 let best,near,count=0
 for(let i=20;i<rows.length&&rows[i].date<start;i++){
 const d=rows[i]
 if(+d.date.slice(0,4)!==yr)continue
 const segment=rows.slice(i-20,i+1),score=corr(r,segment.slice(1).map(x=>x.ret))
 if(!Number.isFinite(score))continue
 const item={score,segment,i}
 count++
 if(!best||score>best.score)best=item
 if(d.date<=target)near=item
 }
 const intro='<p>2021 與 2027 都是元旦在星期五的平年。交易日會因休市而不同，星期排列不代表行情會重演。</p>'
 if(!best||latest.length<21)return html('match',intro+'<p>沒有足夠且不重疊的資料可比對。</p>')
 const {score,segment,i}=best
 if(score>=.7)$('alertLink').textContent='🔔 '+id+' 與 '+yr+' 年出現相似走勢 · 相關係數 '+score.toFixed(3)+'　查看比對 ↓'
 const paths=[latest,segment].map(a=>a.map(d=>(d.close/a[0].close-1)*100))
 const low=Math.min(...paths.flat()),high=Math.max(...paths.flat()),Y=v=>130-116*(v-low)/(high-low||1)
 const graph=svg(Math.max(280,$('match').clientWidth),149,'<path d="M40 '+Y(0)+'H'+Math.max(280,$('match').clientWidth)+'" stroke="#aabbcc" stroke-dasharray="5 4"/><text x="1" y="'+Math.min(143,Math.max(fontSize(),Y(0)+4))+'" fill="#74829a" font-size="'+fontSize()+'">0%</text>'+paths.map((p,j)=>line(p,k=>40+k*(Math.max(280,$('match').clientWidth)-46)/20,Y,j?'#603db4':'#006d65',2.8)).join(''))
 const after=rows[i+5]?.date<start?pct(rows[i+5].close/rows[i].close-1):'無獨立資料'
 html('match','<h3 role="status">'+(score>=.7?'🔔 相似走勢提醒':'未達提醒門檻')+' · 最高相關係數 '+score.toFixed(3)+'</h3><p style="color:#006d65">━━ 近期　'+start+' ～ '+latest.at(-1).date+'<br><span style="color:#603db4">━━ 歷史　'+segment[0].date+' ～ '+segment.at(-1).date+'</span></p>'+graph+'<small>兩段皆從 0% 起算累積漲跌幅</small><p>歷史片段結束後 5 個交易日漲跌 '+after+'。<br>同期比對'+(near&&Date.parse(target)-Date.parse(rows[near.i].date)<7*864e5?'截至 '+rows[near.i].date+'，相關係數 '+near.score.toFixed(3):'資料不足')+'。</p>'+intro+'<details><summary>如何觸發提醒？</summary><p>比較最近 20 筆日報酬與結束於選定年份的 '+count+' 個歷史區間，排除與近期重疊的片段。皮爾森相關係數最高值達 0.70 時顯示站內提醒。同期採同月日或之前一週內最近交易日。大量搜尋可能找到巧合，相關係數不能當成上漲機率。</p></details>')
}
$('year').onchange=historyMatch
for(let y=2021;y<=Math.max(2021,new Date().getFullYear()-1);y++)$('year').add(new Option(y+' 年',y))
$('setup').onclick=()=>$('settings').showModal()
$('settings').onclose=()=>$('key').value=''
$('stop').onclick=()=>{token='';tickId++;html('tick','');$('settings').close()}
$('start').onclick=()=>{if($('key').value.trim()){token=$('key').value.trim();$('settings').close();snapshot()}}
async function snapshot(){
 if(!token)return
 const s=++tickId
 $('tick').textContent=id+' 報價查詢中…'
 try{
 const data=await fetchData('taiwan_stock_tick_snapshot?data_id='+id,{Authorization:'Bearer '+token})
 if(s!==tickId)return
 const d=data.find(x=>x.stock_id===id)
 if(!d||!d.date||!Number.isFinite(d.close))throw Error()
 $('tick').textContent=id+' 行情快照　'+fmt(d.close)+' 元　來源時間 '+d.date+'（可能為試撮或前次成交，請核對時間）'
 }catch{if(s===tickId){token='';$('tick').textContent='報價已停用，請檢查網路、權杖與 Sponsor 權限。'}}
}
setInterval(()=>{if(!document.hidden)snapshot()},15000)
$('large').onclick=()=>setSize(false)
$('extra').onclick=()=>setSize(true)
let preferXL=false
try{preferXL=localStorage.stockpathSize==='xl'}catch{}
setSize(preferXL)
renderWatch();catalog();select(id);loadWatch(id)
