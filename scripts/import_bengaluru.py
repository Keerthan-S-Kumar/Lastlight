"""Compile the two Vonter GTFS snapshots: python3 scripts/import_bengaluru.py metro.zip bus.zip"""
import csv, io, json, sys, zipfile, hashlib
from collections import defaultdict
from pathlib import Path
BUS=set(['12','201','365','G-3','G-4','KIA-5','KIA-8','KIA-9','V-500D','104','13','25','G-2','KIA-4','KIA-7','KIA-6'])
stops,services,patterns,feeds,route_names={}, {}, [], [], set()
for name,filepath in zip(['Metro','Bus'],sys.argv[1:],strict=True):
 z=zipfile.ZipFile(filepath)
 def rows(table):
  return csv.DictReader(io.TextIOWrapper(z.open(table+'.txt'),encoding='utf-8-sig'))
 def seconds(s):
  h,m,s=map(int,s.split(':'));return h*3600+m*60+s
 source=next(rows('feed_info'));feeds.append([name,source['feed_version'],hashlib.sha256(Path(filepath).read_bytes()).hexdigest()])
 all_stops={r['stop_id']:r for r in rows('stops')}
 routes={r['route_id']:r['route_short_name'] for r in rows('routes') if name=='Metro' or r['route_short_name'] in BUS}
 for r in rows('calendar'):
  services[name+r['service_id']]=[r['start_date'],r['end_date'],''.join(r[d] for d in ['sunday','monday','tuesday','wednesday','thursday','friday','saturday']),{}]
 if 'calendar_dates.txt' in z.namelist():
  for r in rows('calendar_dates'):
   key=name+r['service_id']
   services.setdefault(key,['00000000','99999999','0000000',{}])[3][r['date']]=int(r['exception_type'])
 trips={r['trip_id']:(routes[r['route_id']],name+r['service_id']) for r in rows('trips') if r['route_id'] in routes}
 by_trip=defaultdict(list)
 for r in rows('stop_times'):
  if r['trip_id'] not in trips or not r['arrival_time'] or not r['departure_time']:continue
  st=all_stops[r['stop_id']]; st=all_stops.get(st.get('parent_station'),st); sid=name+st['stop_id']
  stops[sid]=[st['stop_name'],round(float(st['stop_lat']),5),round(float(st['stop_lon']),5)]
  by_trip[r['trip_id']].append((int(r['stop_sequence']),sid,seconds(r['arrival_time']),seconds(r['departure_time'])))
 groups=defaultdict(list)
 for tid,entries in by_trip.items():
  entries.sort(); t0=entries[0][3];line,svc=trips[tid];route_names.add((name,line))
  key=(line,svc,tuple((sid,a-t0,d-t0) for _,sid,a,d in entries))
  groups[key].append(t0)
 for (line,svc,seq),tt in groups.items():
  patterns.append([name,line,svc,seq,sorted(set(tt))])
out={'licence':'ODbL 1.0','attribution':'Vonter; underlying BMRCL and BMTC data; © OpenStreetMap contributors','sources':feeds,'stops':stops,'services':services,'patterns':patterns,'lines':sorted(route_names)}
Path('world/bengaluru/timetable.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
print(len(stops),'stops;',len(patterns),'patterns;',sorted(route_names))
