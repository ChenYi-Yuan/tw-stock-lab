'use strict'
;(()=>{
 const hub=$('monitor'),riskData=new Map(),inflight=new Set()
 const namesUI=['資料狀態','風險提醒','策略成績','備份還原']
 const time=iso=>iso?new Date(iso).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'—'
 const label=k=>k+' '+(names[k]||'')
 const latest=()=>[market.at(-1)?.date,latestScreen?.date,latestScreen?.twse?.index?.at(-1)?.[0],rows.at(-1)?.date].filter(Boolean).sort().at(-1)
 const state=(date,backup)=>Monitor.state(date,latest(),backup,todayKey())
 const codes=()=>[...new Set([id,...watch,...book.filter(p=>!p.exit).map(p=>p.id)])]
 const tag=(date,backup)=>'<b class="quality">'+state(date,backup)+'</b>'
 function quality(){
  const feed=latestScreen
  const entries=[['加權指數',market],...codes().map(k=>[label(k),cache.get(k)])]
  const table=entries.map(([title,a])=>{
   const end=a?.at(-1)?.date
   return [title,tag(end,a?.fallback||a?.retained),end||'—',end?(a.retained?'保留前次報價':a.fallback?'證交所':'FinMind'):'—']
  })
  table.push(['策略樣本',tag(feed?.date,feed?.retained),feed?.date||'—','每日排程'])
  for(const [title,key] of [['大盤法人','major'],['個股法人','funds']]){
   const date=$(key).querySelector('small')?.textContent.slice(0,10)
   table.push([title,tag(date),date||'—','FinMind'])
  }
  html('qualityInfo','<h3>收盤資料 · 非即時</h3><p>最新已知交易日　'+(latest()||'—')+'<br>研究批次產生時間　'+time(feed?.generated)+'（台北）</p>'+matrix(['項目','狀態','資料日期','來源'],table)+'<small>「最新」表示對齊本站已知交易日。落後該日或距今超過 3 個日曆日標示延遲，長假亦可能觸發。備援採證交所快照或前次資料。缺漏表示未取得資料。</small>')
 }
 function matrix(head,body){
  return '<div class="matrix" tabindex="0" aria-label="'+head[0]+'明細，可左右捲動"><table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(s=>'<td>'+s+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 }
 function requestMargin(k,d){
  const prev=riskData.get(k)
  if(inflight.has(k)||prev?.date===d.date&&Date.now()-prev.at<600000||Date.now()<limitedUntil)return
  inflight.add(k)
  fetchSet('TaiwanStockMarginPurchaseShortSale',k,since(20)).then(list=>{
   const m=list?.find(t=>t.date===d.date)
   const delta=m?.MarginPurchaseYesterdayBalance>0?m.MarginPurchaseTodayBalance/m.MarginPurchaseYesterdayBalance-1:null
   riskData.set(k,{date:d.date,delta,at:Date.now()})
  }).finally(()=>{inflight.delete(k);refresh()})
 }
 function monitorEvents(){
  const reports=[],missing=[]
  for(const k of codes()){
   const a=cache.get(k),d=a?.at(-1)
   if(!d){missing.push(label(k)+' · 缺收盤資料');continue}
   const sample=latestScreen?.date===d.date?latestScreen.radar.find(r=>r.id===k):null
   const saved=riskData.get(k)
   const delta=sample?.delta??(saved?.date===d.date?saved.delta:null)
   if(!Number.isFinite(delta)&&a.length>1)requestMargin(k,d)
   const vols=a.slice(-21,-1).map(t=>t.Trading_Volume)
   const volume=vols.length===20&&mean(vols)>0?d.Trading_Volume/mean(vols):sample?.volume
   const active=book.filter(p=>p.id===k&&!p.exit)
   const gaps=[]
   if(!Number.isFinite(delta))gaps.push('融資')
   if(!Number.isFinite(volume))gaps.push('成交量')
   if(active.some(p=>p.date>d.date))gaps.push('買進後收盤')
   if(gaps.length)missing.push(label(k)+' · '+gaps.join('、')+(inflight.has(k)?' 查詢中':' 缺漏'))
   const events=Monitor.events(a,delta,volume,active)
   reports.push({k,d,events,volume,delta,backup:a.fallback||a.retained})
  }
  reports.sort((a,b)=>Number(b.events.length>0)-Number(a.events.length>0))
  const count=reports.reduce((n,x)=>n+x.events.length,0)
  $('riskCount').textContent=String(count)
  $('riskButton').classList.toggle('attention',count>0)
  $('riskButton').setAttribute('aria-label','風險提醒 '+count+' 件，開啟資料與管理工具')
  if(!hub.open||$('riskPanel').hidden)return
  const items=reports.flatMap(({k,d,events,backup})=>events.map(v=>'<p class="event"><b>'+label(k)+' · '+d.date+' '+state(d.date,backup)+'</b>'+v+'</p>'))
  html('events','<h3>收盤檢查 · '+count+' 件提醒</h3>'+(items.join('')||'<p>已取得的資料沒有觸發提醒。</p>')+
   (missing.length?'<p class="missing">'+missing.join('<br>')+'</p>':'')+
   matrix(['追蹤項目','收盤日','量比','融資日變動'],reports.map(({k,d,volume,delta})=>[label(k),d.date,Number.isFinite(volume)?fmt(volume)+' 倍':'—',percent(delta)]))+
   '<small>檢查目前個股、自選股與未平倉股票。收盤價低於或等於停損價、成交量達前 20 日均量的 2 倍、融資餘額單日增減達 5% 時提醒。僅在本站開啟時檢查，不會下單。缺漏項目不判定。</small>')
 }
 function refresh(){
  for(const [key,date,backup] of [['marketState',market.at(-1)?.date,market.fallback||market.retained],['stockState',rows.at(-1)?.date,rows.fallback||rows.retained],['batchState',latestScreen?.date,false]]){
   const b=$(key)
   b.textContent=key==='stockState'&&$('status').textContent.includes('查詢失敗')?'缺漏':state(date,backup||key==='batchState'&&latestScreen?.retained)
   b.dataset.kind=b.textContent==='最新'?'ok':'warn'
  }
  monitorEvents()
  if(hub.open&&!$('qualityPanel').hidden)quality()
 }
 function scores(){
  const days=latestScreen?.ledger||[],h=+$('scoreDays').value,side=$('scoreSide').value
  const all=days.flatMap(day=>day.entries.map(e=>({...e,date:day.date,recorded:day.recorded}))).reverse()
  const selected=all.filter(e=>e.side===side)
  const done=selected.filter(e=>e.outcomes[h])
  const stats=arr=>{
   const data=arr.map(e=>e.outcomes[h])
   if(!data.length)return ['0','—','—','—','—']
   return [data.length,fmt(100*data.filter(o=>o.ret>0).length/data.length)+'%',pct(mean(data.map(o=>o.ret))),pct(Math.min(...data.map(o=>o.ret))),signed(100*mean(data.map(o=>o.ret-o.bench)))+' 個百分點']
  }
  const byRule=Model.rules.map((name,i)=>[name,...stats(done.filter(e=>e.rule===i))])
  const last=days.at(-1)
  html('scoreSummary','<p>'+(last?'自 '+days[0].date+' 起記錄 '+days.length+' 個交易日 · '+last.date+' 共 '+last.entries.length+' 筆訊號':'等待首次排程')+'</p><h3>'+h+' 日追蹤 · '+done.length+' / '+selected.length+' 筆已結算</h3>'+
   (selected.length?matrix(['策略','已結算','上漲占比','平均淨報酬','最差單筆','較 0050'],[['合計',...stats(done)],...byRule]):'<p>尚無此類訊號。沒有訊號的日期也會保留。</p>')+
   (selected.length?matrix(['訊號日','個股','策略','5 日','20 日','60 日','同期 0050（'+h+' 日）','追蹤區間（'+h+' 日）','登錄時間'],selected.map(e=>{
    const o=e.outcomes[h]
    return [e.date,label(e.id),Model.rules[e.rule],...Monitor.horizons.map(n=>e.outcomes[n]?pct(e.outcomes[n].ret):'待結算'),percent(o?.bench),o?o.start+' 至 '+o.end:'—',time(e.recorded)]
   })): '')+
   '<details><summary>每日紀錄與計算方式</summary><p>每日保留首次產生的名單，未補登過去回測。從記錄後首個可用交易日開盤起算，至第 5、20、60 個交易日收盤，依還原價扣除估計稅費。與同期 0050 比較。未到期或缺少對齊資料時不列入統計。上漲占比依淨報酬大於零計算。</p><p>進場與轉弱均追蹤股票後續持有表現，轉弱後下跌不列為獲利。固定期間觀察不套用停損，沒有實際下單。</p>'+matrix(['交易日','訊號數','首次登錄（台北）'],days.slice().reverse().map(d=>[d.date,d.entries.length,time(d.recorded)]))+'</details>')
 }

 let staged=null,readId=0
 function resetImport(){
  ++readId;staged=null
  $('backupFile').value=''
  $('confirmImport').hidden=true
  $('backupMsg').textContent=''
 }
 function snapshot(){
  return Monitor.parseBackup(JSON.stringify({format:'gudong-1',watch,book,capital:principal()}),todayKey())
 }
 function counts(x){return '自選 '+x.watch.length+' 檔 · 交易 '+x.book.length+' 筆 · 本金 '+fmt(x.capital)+' 元'}
 function openPanel(index){
  hub.querySelectorAll('[data-pane]').forEach((el,j)=>el.hidden=j!==index)
  hub.querySelectorAll('[data-switch]').forEach((el,j)=>el.setAttribute('aria-pressed',String(j===index)))
  $('monitorTitle').textContent=namesUI[index]
  if(!hub.open)hub.showModal()
  if(index===2)scores()
  if(index===3)$('localSummary').textContent='本機　'+counts({watch,book,capital:principal()})
  refresh()
  hub.scrollTop=0
 }
 document.querySelectorAll('[data-switch]').forEach(el=>el.onclick=()=>openPanel(+el.dataset.switch))
 $('closeMonitor').onclick=()=>hub.close()
 hub.onclose=resetImport
 $('scoreDays').onchange=$('scoreSide').onchange=scores
 $('checkRisk').onclick=async()=>{
  const b=$('checkRisk')
  b.disabled=true;b.textContent='更新中…'
  try{
   riskData.clear()
   batchPromise=dailyScreen()
   await Promise.all([batchPromise,loadMarket(true),select(id,true),loadWatch(id),refreshBook(true)])
  }finally{b.disabled=false;b.textContent='重新檢查';refresh()}
 }
 $('saveBackup').onclick=()=>{
  try{
   const file=new Blob([JSON.stringify(snapshot(),null,2)],{type:'application/json'})
   const a=document.createElement('a')
   a.href=URL.createObjectURL(file);a.download='股董備份-'+todayKey()+'.json';a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   if(!staged)$('backupMsg').textContent='已產生本機備份。請妥善保管檔案。'
  }catch{$('backupMsg').textContent='請確認本金與交易欄位後再匯出。'}
 }
 $('backupFile').onchange=async e=>{
  const file=e.target.files[0],serial=++readId
  staged=null;$('confirmImport').hidden=true
  if(!file)return
  try{
   if(file.size>5*1024*1024)throw Error('檔案超過 5 MB')
   const raw=await file.text()
   if(serial!==readId)return
   staged=Monitor.parseBackup(raw,todayKey())
   $('backupMsg').textContent='備份　'+counts(staged)+'。確認後會取代本機資料，建議先匯出原有備份。'
   $('confirmImport').hidden=false
  }catch(err){$('backupMsg').textContent='未匯入。'+(err instanceof SyntaxError?'無法解析備份檔。':err.message)}
 }
 $('confirmImport').onclick=async()=>{
  if(!staged)return
  const before=staged
  try{Monitor.restore(localStorage,before)}catch{$('backupMsg').textContent='儲存失敗，請確認瀏覽器空間與權限。';return}
  watch=before.watch;book=before.book;$('capital').value=before.capital
  resetImport()
  $('localSummary').textContent='本機　'+counts(before)
  $('backupMsg').textContent='匯入完成，正在核對收盤資料。'
  renderWatch();renderBook(true);plan();if(rows.length)quote()
  await Promise.all([loadWatch(),refreshBook()])
  if(!staged)$('backupMsg').textContent='匯入完成。請至風險提醒查看資料狀態。'
 }
 // Render after each asynchronous quote, research or portfolio update.
 let frame
 window.updateMonitor=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(refresh)}
 const observer=new MutationObserver(window.updateMonitor)
 for(const key of ['watch','holdings','screen','asof','status','radar','major','funds'])observer.observe($(key),{childList:true})
 setInterval(window.updateMonitor,60000)
 refresh()
})()
