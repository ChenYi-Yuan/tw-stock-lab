"""Scheduled public research set. No user positions or raw data are published."""
import datetime as dt
import json
from pathlib import Path
import subprocess
import time
import urllib.request
import urllib.parse

ROOT = Path(__file__).resolve().parent
def read(dataset, code):
    url = 'https://api.finmindtrade.com/api/v4/data?' + urllib.parse.urlencode(
        dict(dataset=dataset, data_id=code, start_date='2020-11-01'))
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
    return data

def main():
    codes=['0050','2330','2317','2454','2308']
    bundle={code:load(code) for code in codes}
    js="""
const m=require('./engine.js'),raw=JSON.parse(require('fs').readFileSync(0,'utf8'))
const series=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,m.prepare(k,...v)]))
const base=series['0050'],date=base.at(-1).date,items=[]
for(const [id,data] of Object.entries(series)){
 if(id==='0050')continue
 if(data.at(-1).date!==date||data.at(-1).foreign==null)throw Error('Incomplete close '+id)
 for(let rule=0;rule<m.rules.length;rule++){
  const result=m.evaluate(id,data,base,rule)
  for(const r of [result.trio,result.five])delete r.log
  items.push({id,rule,...result})
 }
}
process.stdout.write(JSON.stringify({date,items}))
"""
    report=json.loads(subprocess.check_output(['node','-e',js],input=json.dumps(bundle).encode(),cwd=ROOT))
    path=ROOT/'daily.json'
    if path.exists() and json.loads(path.read_text(encoding='utf8'))['date']>report['date']:
        raise ValueError('Older data refused')
    path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    print(report['date'],len(report['items']),'tests')
if __name__=='__main__':main()
