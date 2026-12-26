'use strict'
function meterBar(value,left,right){
 if(!Number.isFinite(value))return '<small>資料不足，暫不評估</small>'
 return '<div class="scale"><i style="left:'+Math.max(1,Math.min(99,value*100))+'%"></i></div><div class="ends"><small>'+left+'</small><small>'+right+'</small></div>'
}
function gradeCards(gap,growth,net,p){
 const items=[['股價趨勢',gap,gap>=0,'站上月線','低於月線'],['月營收',growth,growth>=0,'持平或增加','低於上月'],['法人籌碼',net,net>0,'合計買超','未見買超'],['相對估值',p,p<.8,'未達高檔','本益比偏高']]
 return '<div class="gradeGrid">'+items.map(([k,v,good,yes,no])=>'<div><small>'+k+'</small><b>'+(Number.isFinite(v)?(good?'✓ '+yes:'△ '+no):'資料不足')+'</b></div>').join('')+'</div>'+meterBar(p,'相對便宜','本益比偏高')
}
function moneyTemp(ratio,margin,bias){
 const change=margin?.YesBalance>0?margin.TodayBalance/margin.YesBalance-1:null
 if(![ratio,change,bias].every(Number.isFinite))return {label:'<p>散戶溫度計資料不足</p>',detail:''}
 const balance=(x,limit)=>Math.min(1,Math.max(-1,x/limit))
 const value=Math.round(50+50*(balance(ratio,.3)+balance(change,.02)+balance(bias,.1))/3)
 return {label:'<h3>散戶溫度計　'+value+' / 100　'+(value>=75?'偏熱':value<=25?'偏冷':'中性')+'</h3>',detail:meterBar(value/100,'偏冷','偏熱')+'<small>自訂觀察值。小台非三大法人淨部位占比、融資日變動及 20 日乖離率，分別以 ±30%、±2%、±10% 為上下限，換算為 0 至 100 後等權平均。非投資勝率。</small>'}
}
function gates(t){
 return !t.why&&[t.trio,t.five].every(r=>!r.error&&r.count>=10&&r.expect>0&&r.ret>0&&r.ret>r.bench)
}
function dailyChoices(data,ok){
 if(!ok)return []
 const picks=[]
 for(const r of data.radar){
  const group=data.items.filter(t=>t.id===r.id&&gates(t))
  if(!group.length)continue
  const exit=group.find(t=>t.five.next==='出場'&&t.trio.next==='出場')
  const entry=group.find(t=>t.eligible&&t.five.next==='進場'&&t.trio.next==='進場')
  if(exit)picks.push({item:exit,text:'趨勢轉弱 · 檢查停損價',order:0})
  else if(entry&&!r.hot&&Number.isFinite(r.bias)&&Math.abs(r.bias)<=.03&&r.delta!=null)
   picks.push({item:entry,text:'接近月線 · 觀察回檔後的進場條件',order:1})
 }
 return picks.sort((a,b)=>a.order-b.order||b.item.five.expect-a.item.five.expect).slice(0,5)
}
function filteredTable(){
 if(!latestScreen)return
 const rule=$('ruleFilter').value,kind=$('passFilter').value,wr=+$('minWin').value,dd=+$('maxLoss').value,ex=+$('minMean').value
 const all=latestScreen.items.filter(t=>{
  const f=t.five
  return (rule==='all'||t.rule===+rule)&&(kind==='all'||gates(t))&&
  (f.error?kind==='all'&&!wr&&dd===100&&!ex:f.win*100>=wr&&-100*f.dd<=dd&&($('minMean').value===''||f.expect!=null&&f.expect*100>=ex))
 }).sort((a,b)=>(b.five.expect??-100)-(a.five.expect??-100))
 $('found').textContent=all.length+' / '+latestScreen.items.length+' 組 · 依 5 年每筆期望值排序'
 let body=''
 for(const t of all){
  const f=t.five
  const fields=[Model.rules[t.rule],winRate(f),percent(f.expect),percent(f.dd),percent(f.ret),percent(f.bench),f.count??'—',t.why||f.next]
  body+='<tr><th scope="row"><button data-id="'+t.id+'" data-rule="'+t.rule+'">'+t.id+' '+(names[t.id]||'')+'</button></th>'+fields.map(v=>'<td>'+v+'</td>').join('')+'</tr>'
 }
 html('resultsTable',body||'<tr><td colspan="9">沒有符合這組條件的策略。</td></tr>')
}
function renderScreen(){
 if(!latestScreen)return
 const {date,items,radar}=latestScreen,ok=market.at(-1)?.date===date
 const picks=dailyChoices(latestScreen,ok)
 $('batchDate').textContent=date+' 收盤 · '+radar.length+' 檔樣本'
 html('screen','<h2>策略訊號</h2><div class="metrics signalCounts">'+metrics([['通過績效檢核',items.filter(gates).length+' / '+items.length+' 組'],['今日訊號',ok?picks.length+' 檔':'—']])+'</div>'+(picks.length?picks.map(({item,text})=>'<div class="screenRow"><b>'+text+'</b>'+screenRow(item)+'</div>').join(''):'<p>'+(ok?'今日無符合完整條件的股票。':'批次資料與大盤日期未對齊，暫停列出訊號。')+'</p>')+
 '<details><summary>名單怎麼選？</summary><p>固定停損 5%。3 年與 5 年各平倉至少 10 筆，兩期每筆期望值與淨報酬皆為正，且各自勝過同期 0050。兩段回測重疊，無法證明未來能獲利。</p><p>兩期都出現新進場訊號、距 20 日均價不超過 3%、有融資資料且未過熱，才列為回檔觀察。兩期都觸發出場時列為轉弱。每檔限一筆，先列轉弱，再依 5 年每筆期望值排序，最多 5 檔。篩選器只影響研究表，無法放寬入選門檻。</p></details>')
 html('batchRadar',ok?radar.map(r=>'<div class="screenRow"><button data-id="'+r.id+'">'+r.id+' '+(names[r.id]||'')+'</button><span>'+(r.hot?'融資升溫、股價高檔爆量':r.low?'融資減少、法人買超':[r.delta,r.net,r.volume,r.growth].some(x=>x==null)?'部分資料不足':'未觸發')+'</span><small>融資日變動 '+percent(r.delta)+' · 融券餘額 '+fmt(r.short)+' 張 · 融券日變動 '+percent(r.shortDelta)+' · 成交量 '+fmt(r.volume)+' 倍 · 營收月增 '+percent(r.growth)+'</small></div>').join(''):'<p>等待同日資料。</p>')
 filteredTable()
}
function principal(){return Number($('capital').value)}
function plan(){
 const capital=principal(),open=+$('tradePrice').value,qty=+$('tradeQty').value
 const percentLoss=+$('loss').value,ratio=+$('reward').value
 if(!open||!capital||!qty||!percentLoss||!ratio)return html('plan','請先填寫資金、買進價與股數。')
 const stop=open*(1-percentLoss/100),target=open+(open-stop)*ratio
 const cost=open*qty*1.001425
 html('plan',metrics([['投入占本金',pct(cost/capital)],['參考停損',dollars(stop)],['參考停利',dollars(target)],['停損估計淨損失',dollars(-cost*Model.net(open,stop,$('tradeCode').value.trim()))]]))
}
function portfolioData(positions,source,capital){
 if(!positions.length||!(capital>0))return null
 const days=new Set(),tracks=[]
 for(const p of positions){
  const bars=source.get(p.id)
  if(!bars?.some(x=>x.date===p.date)||p.exit&&!bars.some(x=>x.date===p.exitDay))return null
  const prices=new Map()
  for(const x of bars){
   if(x.date<p.date||p.exit&&x.date>p.exitDay)continue
   days.add(x.date);prices.set(x.date,x.close)
  }
  tracks.push({p,prices,last:null})
 }
 let maxOutlay=0
 const points=[...days].sort().map(date=>{
  let pnl=0,invested=0
  for(const row of tracks){
   const p=row.p
   if(p.date>date)continue
   const exited=p.exit&&date>=p.exitDay
   row.last=exited?p.exit:row.prices.get(date)??row.last
   const cost=p.open*p.qty*1.001425
   pnl+=cost*Model.net(p.open,row.last,p.id)
   if(!exited)invested+=cost
  }
  maxOutlay=Math.max(maxOutlay,invested)
  return {date,pnl,invested,ret:pnl/capital}
 })
 return {points,maxOutlay}
}
function drawPortfolio(){
 const capital=principal(),result=portfolioData(book,cache,capital)
 if(!result)return html('wealth','<p>'+(book.length?'請確認本金或更新收盤資料，資料未齊時暫不計算。':'還沒有交易紀錄。可從個股分析帶入買進資料。')+'</p>')
 const {points,maxOutlay}=result,end=points.at(-1),p=points.map(x=>x.ret)
 const high=Math.max(0,...p),low=Math.min(0,...p),Y=v=>16+128*(high-v)/(high-low||1)
 const path=line(p,i=>8+i*584/Math.max(1,p.length-1),Y,'var(--teal)',3)
 const graph=svg(600,165,'<path d="M0 '+Y(0)+'H600" stroke="var(--edge)" stroke-dasharray="6 4"/>'+path+'<circle cx="'+(p.length===1?8:592)+'" cy="'+Y(end.ret)+'" r="5" fill="var(--teal)"/>')
 html('wealth','<h3 class="'+color(end.pnl)+'">'+(end.pnl>0?'▲ 獲利':end.pnl<0?'▼ 虧損':'持平')+'　'+dollars(end.pnl)+'　'+pct(end.ret)+'</h3><p>'+(end.pnl<0?'請檢查停損條件。':'請核對停損與停利設定。')+'</p><div class="forPro"><div class="metrics">'+metrics([['未平倉成本占本金',pct(end.invested/capital)],['模擬淨值',dollars(capital+end.pnl)],['最高累計報酬',pct(high)],['最低累計報酬',pct(low)]])+'</div><h3>總報酬曲線</h3>'+graph+'<small>'+points[0].date+' 至 '+end.date+'　虛線為 0%。以累計已實現及每日未實現淨損益除以設定本金，含預估交易成本，缺交易日沿用前收。不含配息及分割調整。</small></div>'+(maxOutlay>capital?'<p class="up">過去投入金額曾超過設定本金，請核對資金及報酬率。</p>':''))
}
function initFour(){
 const bar=document.createElement('div')
 bar.id='mobilebar'
 bar.innerHTML='<a class="logo" href="#today">'+document.querySelector('.logo').innerHTML+'</a><button id="mobileTea"></button><div id="mobileSizes" role="group" aria-label="文字大小">'+$('sizes').innerHTML+'</div>'
 $('mast').before(bar)
 function labels(){
  $('mobileTea').textContent=$('tea').textContent
 }
 $('mobileTea').onclick=()=>{$('tea').click();labels()}
 labels()
 new MutationObserver(labels).observe(document.documentElement,{attributeFilter:['class']})
 new ResizeObserver(()=>document.documentElement.style.setProperty('--mast',Math.ceil($('mast').getBoundingClientRect().height)+'px')).observe($('mast'))
 $('filters').oninput=filteredTable
 $('filters').onsubmit=e=>e.preventDefault()
 $('filters').onreset=()=>requestAnimationFrame(filteredTable)
 try{$('capital').value=Number(localStorage.gudongCapital)||1000000}catch{}
 $('capital').onchange=()=>{if(principal()>0){try{localStorage.gudongCapital=principal()}catch{}renderBook();plan()}}
 $('journalForm').addEventListener('input',plan)
 $('applyPlan').onclick=()=>{
  const price=+$('tradePrice').value,loss=+$('loss').value/100
  if(!price||!loss)return
  $('tradeStop').value=(price*(1-loss)).toFixed(2)
  $('target').value=(price*(1+loss*Number($('reward').value))).toFixed(2)
 }
 plan()
}

if(typeof module!=='undefined')module.exports={dailyChoices}
