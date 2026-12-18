"""Read-only DB reconciliation and cached evolution-material SQL export.
Run: .venv/bin/python tools/data_collection/form_materials.py
"""
import concurrent.futures, html, json, os, re, subprocess, time, unicodedata
from pathlib import Path
import pymysql
from dotenv import load_dotenv
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'output/form-materials'
CACHE = OUT / 'cache'
def norm(s):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', html.unescape(s)))
def fetch(path):
    target = CACHE / path.replace('/', '_')
    if not target.exists():
        time.sleep(.25)
        r = subprocess.run(['curl','-fsSL','--retry','2','--max-time','45','https://battlecats-db.com/'+path], capture_output=True, check=True)
        target.write_bytes(r.stdout)
    return target.read_text()
def parse(raw):
    parts = re.split(r'<section\b[^>]*\bdata-unit-form="(\d+)"[^>]*>', raw)
    result = []
    for n, body in zip(parts[1::2], parts[2::2]):
        name = re.search(r'<h2 class="enemy-heading-name">(.*?)</h2>', body, re.S)
        if not name: raise ValueError('Missing form name')
        materials = []
        for tag in re.findall(r'<span\b[^>]*\bdata-unit-evolution-material\s[^>]*>', body):
            title = re.search(r'title="([^"]+)"', tag)
            match = re.fullmatch(r'(.+?)\s+(\d+)個', html.unescape(title[1]) if title else '')
            if not match: raise ValueError('Unknown material markup: '+tag)
            materials.append((match[1], int(match[2])))
        result.append({'number':int(n),'name':html.unescape(re.sub('<[^>]+>', '',name[1])), 'materials':materials})
    if not result: raise ValueError('No form sections')
    return result

def main():
    CACHE.mkdir(parents=True,exist_ok=True)
    load_dotenv(ROOT/'backend/.env')
    c=pymysql.connect(host=os.environ['DB_HOST'],port=int(os.environ['DB_PORT']),user=os.environ['DB_USER'],password=os.environ['DB_PASSWORD'],database=os.environ['DB_NAME'],cursorclass=pymysql.cursors.DictCursor)
    db={}
    with c.cursor() as q:
        q.execute('START TRANSACTION READ ONLY')
        for table in ('forms','materials','form_materials'):
            q.execute('SELECT * FROM '+table); db[table]=q.fetchall()
    c.rollback(); c.close()
    (OUT/'db-snapshot.json').write_text(json.dumps(db,ensure_ascii=False,default=str,indent=2))
    paths=list(dict.fromkeys(re.findall(r'href="(/unit/\d{4}\.html)#form1"',fetch('unit/list/all.html'))))
    assert paths, 'Empty catalog'
    forms={}
    for f in db['forms']:
        if f['is_deleted']=='0' and f['is_active']=='1': forms.setdefault((norm(f['form_name']),f['form_number']),[]).append(f)
    mats={norm(m['material_name']):m['material_id'] for m in db['materials'] if m['is_deleted']=='0'}
    existing={(r['form_id'],r['material_id']):r['required_quantity'] for r in db['form_materials'] if r['is_deleted']=='0' and r['is_active']=='1'}
    report={'pages':len(paths),'source':[],'issues':[],'existing':0,'rows':[]}
    def get(p):
        try: return p,parse(fetch(p.lstrip('/'))),None
        except Exception as e: return p,[],str(e)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        for i,(path, entries, error) in enumerate(pool.map(get,paths),1):
            if error: report['issues'].append({'url':path,'error':error})
            for entry in entries:
                if entry['number'] not in (3,4): continue
                report['source'].append({'url':path,**entry})
                if not entry['materials']: continue
                matches=forms.get((norm(entry['name']),entry['number']),[])
                if len(matches)!=1:
                    report['issues'].append({'url':path,'form':entry['name'],'error':'DB form missing or ambiguous'}); continue
                fid=matches[0]['form_id']
                for name, qty in entry['materials']:
                    mid=mats.get(norm(name))
                    if mid is None:
                        report['issues'].append({'url':path,'form':entry['name'],'material':name,'error':'DB material missing'}); continue
                    if (fid,mid) in existing:
                        report['existing']+=1
                        if existing[fid,mid]!=qty: report['issues'].append({'form_id':fid,'material_id':mid,'error':'quantity conflict','source':qty,'db':existing[fid,mid]})
                        continue
                    report['rows'].append({'form_id':fid,'material_id':mid,'quantity':qty,'form':entry['name'],'material':name,'url':path})
            if i%50==0: print(f'{i}/{len(paths)}',flush=True)
    pairs=[(r['form_id'],r['material_id']) for r in report['rows']]
    assert len(pairs)==len(set(pairs)), 'Duplicate output pairs'
    sql=['-- Source: https://battlecats-db.com/unit/list/all.html','-- Generated without DB writes. Review report.json for unresolved entries.','START TRANSACTION;']
    for r in report['rows']:
        fid,mid,qty=r['form_id'],r['material_id'],r['quantity']
        sql += [f"-- {r['form']} / {r['material']} / {r['url']}",f"INSERT INTO form_materials (form_id, material_id, required_quantity, is_active, is_deleted, created_at, created_by, updated_at, updated_by) SELECT {fid}, {mid}, {qty}, '1', '0', NOW(), 'batch', NOW(), 'batch' WHERE NOT EXISTS (SELECT 1 FROM form_materials WHERE form_id={fid} AND material_id={mid} AND is_active='1' AND is_deleted='0');"]
    sql.append('COMMIT;')
    (OUT/'insert.sql').write_text('\n'.join(sql)+'\n')
    (OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps({k:len(v) if isinstance(v,list) else v for k,v in report.items()},ensure_ascii=False))
if __name__=='__main__': main()
