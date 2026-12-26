"""Scheduled public research set. No user positions or raw data are published."""
import datetime as dt
import json
from pathlib import Path
import subprocess
import time
import urllib.request
import urllib.parse

ROOT = Path(__file__).resolve().parent
def read(dataset, code, start='2020-11-01'):
    url = 'https://api.finmindtrade.com/api/v4/data?' + urllib.parse.urlencode(
        dict(dataset=dataset, data_id=code, start_date=start))
    for i in range(3):
        try:
            with urllib.request.urlopen(url, timeout=35) as response:
                result=json.load(response)
            assert result['status']==200 and isinstance(result['data'],list)
            return result['data']
        except Exception:
            if i==2: raise
            time.sleep(3*(i+1))

def load(code):
    print('Reading',code,flush=True)
    data=[read('TaiwanStock'+kind,code) for kind in ('Price','DividendResult','SplitPrice')]
    assert len(data[0])>1200 and data[1]
    if code=='0050':
        assert any(r['date']=='2025-06-18' for r in data[2])
    data.append(read('TaiwanStockInstitutionalInvestorsBuySell',code) if code!='0050' else [])
    if code!='0050':
        start=(dt.date.fromisoformat(data[0][-1]['date'])-dt.timedelta(days=160)).isoformat()
        for dataset in ['TaiwanStockMarginPurchaseShortSale','TaiwanStockMonthRevenue']:
            try:
                data.append(read(dataset,code,start))
            except Exception:
                data.append([])
    return data

def open_data():
    """Official TWSE open datasets 11549 and 11755, retained for quota fallback."""
    def get(key):
        url='https://openapi.twse.com.tw/v1/exchangeReport/'+key
        with urllib.request.urlopen(url,timeout=25) as response:
            return json.load(response)
    def iso(day):
        return dt.date(int(day[:-4])+1911,int(day[-4:-2]),int(day[-2:])).isoformat()
    index=[]
    for row in get('MI_5MINS_HIST'):
        index.append([iso(row['Date'])]+[float(row[k+'Index']) for k in ('Opening','Highest','Lowest','Closing')])
    quotes={}
    for row in get('STOCK_DAY_ALL'):
        try:
            quotes[row['Code']]=[row['Name'],iso(row['Date'])]+[float(row[k]) for k in ('OpeningPrice','HighestPrice','LowestPrice','ClosingPrice','Change','TradeVolume')]
        except (KeyError,ValueError,TypeError):
            continue
    if not index or '2330' not in quotes:
        raise ValueError('TWSE snapshot incomplete')
    return {'index':sorted(index),'quotes':quotes}

def main():
    codes=['0050','2330','2317','2454','2308','2303','2881','2882','2412','1301','3711']
    bundle={code:load(code) for code in codes}
    js="""
const m=require('./engine.js'),raw=JSON.parse(require('fs').readFileSync(0,'utf8'))
const series=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,m.prepare(k,...v)]))
const base=series['0050'],date=base.at(-1).date,items=[],lab={},Lab=require('./lab.js')
for(const [id,data] of Object.entries(series)){
 if(id==='0050')continue
 if(data.at(-1).date!==date||data.at(-1).foreign==null)throw Error('Incomplete close '+id)
 lab[id]=Lab.run(id,data,base)
 for(let rule=0;rule<m.rules.length;rule++){
  const result=m.evaluate(id,data,base,rule)
  for(const r of [result.trio,result.five])delete r.log
  items.push({id,rule,...result})
 }
}
const radar=Object.entries(raw).filter(([k])=>k!=='0050').map(([id,a])=>({id,...m.radar(a[0],a[4],a[3],a[5])}))
const prev=JSON.parse(require('fs').readFileSync('daily.json','utf8'))
const find=require('./patterns.js'),patterns={}
for(const {id} of radar){
 const data=series[id].map(t=>t.raw)
 const years=[0,...new Set(data.map(d=>Number(d.date.slice(0,4))))]
 patterns[id]=Object.fromEntries(years.map(y=>[y,find(data,y)]))
}
const generated=new Date().toISOString()
const ledger=require('./ledger.js')(prev.ledger,{date,items,radar},series,generated)
process.stdout.write(JSON.stringify({date,items,radar,lab,generated,ledger,patterns}))
"""
    report=json.loads(subprocess.check_output(['node','-e',js],input=json.dumps(bundle).encode(),cwd=ROOT))
    path=ROOT/'daily.json'
    try:
        report['twse']=open_data()
    except Exception as exc:
        print('Keeping dated TWSE fallback',exc)
        if path.exists():
            report['twse']=json.loads(path.read_text(encoding='utf8')).get('twse')
    if path.exists() and json.loads(path.read_text(encoding='utf8'))['date']>report['date']:
        raise ValueError('Older data refused')
    text=json.dumps(report,ensure_ascii=False,indent=2,allow_nan=False)
    path.write_text(text+'\n',encoding='utf8')
    print(report['date'],len(report['items']),'tests')
if __name__=='__main__':main()
