"""Rebuild world search: python3 scripts/import_world.py /tmp
Inputs from download.geonames.org/export/dump/ under CC BY 4.0:
cities500.zip (ll-india-cities.zip), admin1CodesASCII.txt (ll-admin.txt),
AQ.zip (ll-aq.zip), countryInfo.txt (ll-country.txt). OurAirports public
domain airports.csv (ll-airports.csv). See README for provenance.
"""
import csv, json, sys, unicodedata, re
from collections import Counter,defaultdict
from pathlib import Path
from zipfile import ZipFile
base=Path(sys.argv[1])
dest=Path('world/gazetteer')
dest.mkdir(exist_ok=True)
def save(file,data):
    (dest/(file+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
def read(name):
    return csv.reader((base/('ll-'+name+'.txt')).open(),delimiter='\t',quoting=csv.QUOTE_NONE)
def norm(s):
    return re.sub(r'[^a-z0-9]','',unicodedata.normalize('NFD',s.lower()))
def load(file,body):
    return [r.split('\t') for r in ZipFile(base/('ll-'+file+'.zip')).read(body+'.txt').decode().splitlines()]
cities=load('india-cities','cities500')
polar=[r for r in load('aq','AQ') if r[7]=='STNB']
regions={r[0]:r[1] for r in read('admin')}
countries={r[0]:r[4] for r in read('country') if r and not r[0].startswith('#')}
meta={}
zones={}
shards=defaultdict(list)
aliases=defaultdict(list)
def universal(s):
    return ''.join(c for c in unicodedata.normalize('NFD',s.lower()) if unicodedata.category(c)[0] in 'LMN' and not 0x300<=ord(c)<=0x36f)
def bucket(key):
    return sum(ord(c) for c in key)%48
totals=Counter()
major=[]
for r in sorted(cities+polar,key=lambda x:-int(x[14])):
    country=r[8]
    key=norm(r[2]) or norm(r[1])
    shard=key[:1] or 'x'
    reg=regions.get(country+'.'+r[10],'')
    region=meta.setdefault((country,reg),len(meta))
    zone=zones.setdefault(r[17],len(zones))
    row=[int(r[0]),r[1],round(float(r[4]),5),round(float(r[5]),5),region,zone]
    if key!=norm(r[1]) or not r[1].isascii():row.append(key)
    shards[shard].append(row)
    primary=universal(r[1])
    seen={key,primary}
    candidates=[]
    if not primary.startswith(shard):candidates.append(primary)
    for variant in r[3].split(','):
        if not variant or len(variant)>50:continue
        q=universal(variant)
        if len(q)<2 or q in seen or q.isdigit() or (len(q)<=3 and q.isascii()):continue
        seen.add(q)
        candidates.append(q)
    limit=50 if int(r[14])>=150000 or r[7]=='PPLC' else 3
    # Retain both name variants and non-Latin scripts in geographically diverse regions.
    ranked=[q for q in candidates if not q.isascii()][:limit//2]+candidates
    for q in list(dict.fromkeys(ranked))[:limit]:
        aliases[bucket(q)].append([q,shard+'-'+r[0],country])
    if int(r[14])>=150000 or totals[country]<12 or r[7]=='PPLC' or r[7]=='STNB':major.append([shard,*row])
    totals[country]+=1
for key,rows in shards.items():save('cities-'+key,rows)
for n in range(48):save('aliases-'+str(n),aliases[n])
print('Aliases:',sum(map(len,aliases.values())))
save('world',dict(aliasCount=sum(map(len,aliases.values())),major=major,regions=list(meta),zones=list(zones),countries={k:countries[k] for k in sorted(totals)},counts=totals,shards=list(shards),polar=len(polar),cities=len(cities)))
airports=[]
for a in csv.DictReader((base/'ll-airports.csv').open()):
    code=a['iata_code']
    if a['scheduled_service']!='yes' or not re.fullmatch('[A-Z]{3}',code):continue
    airports.append([code,a['name'],a['municipality'],a['iso_country'],round(float(a['latitude_deg']),5),round(float(a['longitude_deg']),5),a['type']])
assert len({a[0] for a in airports})==len(airports)
save('airports',airports)
print('Places, polar stations, countries, featured places, airports:',len(cities),len(polar),len(totals),len(major),len(airports))
