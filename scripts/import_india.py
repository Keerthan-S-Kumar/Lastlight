"""Build compressed timetable patterns and separate place search data.
Inputs in the specified working folder: ll-feeds.json (India_GTFS/feeds.json),
ll-gtfs/<slug>.zip (the corresponding -india-metro feed), ll-admin.txt
(GeoNames admin1CodesASCII.txt) and ll-india-cities.zip (cities500.zip).
"""
import csv, json, hashlib, io, sys
from pathlib import Path
from collections import defaultdict
from zipfile import ZipFile

base=Path(sys.argv[1])
out=Path('world/india')
out.mkdir(exist_ok=True)
def save(key,obj):
    (out/(key+'.json')).write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')))
admin={row[0][3:]:row[1] for row in csv.reader((base/'ll-admin.txt').open(),delimiter='\t') if row[0].startswith('IN.')}
admin['01']='Andaman and Nicobar Islands'
cities=[]
for line in ZipFile(base/'ll-india-cities.zip').read('cities500.txt').decode().splitlines():
    r=line.split('\t')
    if r[8]=='IN':
        cities.append((int(r[14]),[r[0],r[2],r[10],float(r[4]),float(r[5])]))
assert len(set(c[1][2] for c in cities))==36
save('places',dict(regions=admin,places=[p for _,p in sorted(cities,reverse=True)]))

def seconds(time):
    h,m,s=map(int,time.split(':'))
    return h*3600+m*60+s

index={}
for feed in json.loads((base/'ll-feeds.json').read_text())['feeds']:
    if not feed['id'].endswith('-india-metro'):continue
    city=feed['id'].split('-')[0]
    if city=='bengaluru':continue
    path=base/'ll-gtfs'/(city+'.zip')
    assert hashlib.sha256(path.read_bytes()).hexdigest()==feed['sha256'],city
    z=ZipFile(path)
    def table(name):
        file=name+'.txt'
        return csv.DictReader(io.TextIOWrapper(z.open(file),encoding='utf-8-sig')) if file in z.namelist() else []
    services={r['service_id']:[r['start_date'],r['end_date'],''.join(r[d] for d in 'sunday monday tuesday wednesday thursday friday saturday'.split()),{}] for r in table('calendar')}
    for r in table('calendar_dates'):
        services.setdefault(r['service_id'],['','', '0000000',{}])[3][r['date']]=int(r['exception_type'])
    stops={r['stop_id']:[r['stop_name'],float(r['stop_lat']),float(r['stop_lon'])] for r in table('stops')}
    routes={r['route_id']:r for r in table('routes')}
    freqs=defaultdict(list)
    for r in table('frequencies'):
        freqs[r['trip_id']].extend(range(seconds(r['start_time']),seconds(r['end_time']),int(r['headway_secs'])))
    times=defaultdict(list)
    for r in table('stop_times'):
        times[r['trip_id']].append((int(r['stop_sequence']),r['stop_id'],seconds(r['arrival_time']),seconds(r['departure_time'])))
    groups=defaultdict(set)
    used=set()
    for r in table('trips'):
        key=r['trip_id']
        run=sorted(times[key])
        first=run[0][3]
        seq=tuple((i,a-first,d-first) for _,i,a,d in run)
        used.update(i for i,_,_ in seq)
        route=routes[r['route_id']]
        mode='Rail' if route['route_type']=='2' else 'Metro'
        groups[mode,route['route_long_name'] or route['route_short_name'],r['service_id'],seq].update(freqs[key] or [first])
    patterns=[[*k,sorted(v)] for k,v in groups.items()]
    stops={i:v for i,v in stops.items() if i in used}
    assert used==set(stops) and all(k[2] in services for k in groups)
    name='Delhi NCR' if city=='delhi' else city.title()
    credits='India Metro · reclaim.city · © OpenStreetMap contributors · ODbL 1.0'
    save(city,dict(stops=stops,patterns=patterns,services=services,city=name,slug=city,attribution=credits,source=feed['download'],sha256=feed['sha256']))
    index[city]=dict(name=name,stops=list(stops.values()),routes=len(routes))
    print(city,len(stops),len(groups))
save('stations',index)
