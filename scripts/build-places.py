"""Builds data/places.tsv: every city, town, village, hamlet and city area in Andhra Pradesh and
Telangana, with its mandal, district and state. Run by hand, only to refresh the list:

  mkdir geo && cd geo          # any empty folder
  curl -o IN.zip https://download.geonames.org/export/dump/IN.zip
  curl -H 'User-Agent: place-list-builder/1.0' -o osm.json --data-urlencode 'data=[out:json][timeout:160][maxsize:800000000];node["place"~"^(city|town|village|hamlet|suburb|neighbourhood|quarter|locality)$"]["name"](12.6,76.7,19.95,84.85);out qt;' https://overpass-api.de/api/interpreter
  curl -H 'User-Agent: place-list-builder/1.0' -o adm.json --data-urlencode 'data=[out:json][timeout:160][maxsize:800000000];area["ISO3166-2"~"^IN-(AP|TG|TS)$"]->.s;rel(area.s)["boundary"="administrative"]["admin_level"~"^(4|5|6)$"];out geom qt;' https://overpass-api.de/api/interpreter
  python3 build-places.py      # about 4 minutes; writes places.tsv here

Data: (c) OpenStreetMap contributors, ODbL 1.0; GeoNames, CC BY 4.0.
"""
import json,collections,zipfile,unicodedata,re,math
adm=json.load(open('adm.json'))['elements']
lv=collections.Counter((e['tags'].get('admin_level')) for e in adm); print('borders',lv)
def rings(e):
    segs=[[(p['lon'],p['lat']) for p in m['geometry']] for m in e.get('members',[]) if m['type']=='way' and m.get('role') in('outer','') and m.get('geometry')]
    out=[]
    while segs:
        r=segs.pop()
        while r[0]!=r[-1]:
            for i,s in enumerate(segs):
                if s[0]==r[-1]: r=r+s[1:];break
                if s[-1]==r[-1]: r=r+s[::-1][1:];break
            else: break
            segs.pop(i)
        out.append(r)
    return out
A={4:[],5:[],6:[]}
for e in adm:
    rs=rings(e); t=e['tags']
    if not rs: continue
    xs=[p[0] for r in rs for p in r]; ys=[p[1] for r in rs for p in r]
    A[int(t['admin_level'])].append((min(xs),min(ys),max(xs),max(ys),rs,t))
print('states',[a[5].get('name') for a in A[4]]); print('districts',len(A[5]),sorted(a[5].get('name:en') or a[5]['name'] for a in A[5]))
print('mandals',len(A[6]),[a[5]['name'] for a in A[6][:8]])
def inside(rs,x,y):
    c=False
    for r in rs:
        j=len(r)-1
        for i in range(len(r)):
            xi,yi=r[i];xj,yj=r[j]
            if (yi>y)!=(yj>y) and x<(xj-xi)*(y-yi)/(yj-yi)+xi: c=not c
            j=i
    return c
G={}
for l in A:
    g=collections.defaultdict(list)
    for a in A[l]:
        for i in range(int(a[0]*10),int(a[2]*10)+1):
            for j in range(int(a[1]*10),int(a[3]*10)+1): g[i,j].append(a)
    G[l]=g
def find(l,x,y):
    for a in sorted(G[l].get((int(x*10),int(y*10)),[]),key=lambda a:(a[2]-a[0])*(a[3]-a[1])):
        if a[0]<=x<=a[2] and a[1]<=y<=a[3] and inside(a[4],x,y): return a[5]
def en(t): return t.get('name:en') or t.get('name')
def ascii_(s): return re.sub(r'\s+',' ',''.join(c for c in unicodedata.normalize('NFKD',s) if not unicodedata.combining(c))).strip()
P=[];skip=collections.Counter()
def add(name,te,kind,lat,lon,alts,src):
    st=find(4,lon,lat)
    if not st: skip['outside '+src]+=1;return
    name=ascii_(name)
    if not re.search('[A-Za-z]',name): skip['no english '+src]+=1;return
    m=find(6,lon,lat);d=find(5,lon,lat)
    P.append(dict(n=name,te=te,k=kind,lat=round(lat,4),lon=round(lon,4),m=en(m) if m else '',d=en(d) if d else '',s='TG' if 'Telangana' in en(st) else 'AP',alts=alts,src=src))
for e in json.load(open('osm.json'))['elements']:
    t=e['tags']; n=t.get('name:en') or t['name']; te=t.get('name:te') or (t['name'] if re.search('[\u0c00-\u0c7f]',t['name']) else '')
    add(n,te,t['place'],e['lat'],e['lon'],[x for k in('alt_name','old_name','alt_name:en','int_name') if t.get(k) for x in t[k].split(';')],'osm')
no=len(P)
near=collections.defaultdict(list)
key=lambda s:re.sub(r'(.)\1+',r'\1',re.sub('[^a-z]','',s.lower()).replace('aa','a').replace('ee','i').replace('oo','u').replace('th','t').replace('dh','d').replace('v','w'))
for p in P: near[int(p['lat']*20),int(p['lon']*20)].append(p)
dup=0
with zipfile.ZipFile('IN.zip') as z, z.open('IN.txt') as f:
    for l in f:
        r=l.decode().rstrip('\n').split('\t')
        if r[6]!='P' or r[10] not in('02','40') or r[7] in('PPLQ','PPLH','PPLW'): continue
        la,lo=float(r[4]),float(r[5]); kk=key(ascii_(r[1])); hit=None
        for i in(-1,0,1):
            for j in(-1,0,1):
                for q in near.get((int(la*20)+i,int(lo*20)+j),[]):
                    if abs(q['lat']-la)<.035 and abs(q['lon']-lo)<.035 and key(q['n'])==kk: hit=q
        te=[x for x in r[3].split(',') if re.search('[\u0c00-\u0c7f]',x)]
        if hit:
            dup+=1
            if not hit['te'] and te: hit['te']=te[0]
            continue
        add(r[1],te[0] if te else '','city' if int(r[14] or 0)>100000 else 'village',la,lo,[],'gn')
print('osm',no,'geonames added',len(P)-no,'same',dup,dict(skip)); print('kinds',collections.Counter(p['k'] for p in P)); print('with telugu',sum(bool(p['te']) for p in P),'no mandal',sum(not p['m'] for p in P),'no district',sum(not p['d'] for p in P))
json.dump(P,open('places.json','w'),ensure_ascii=False)

# -- compact file --

K={'city':'c','town':'t','suburb':'s','neighbourhood':'n','quarter':'n','village':'v','hamlet':'h','locality':'l'}
fix=lambda s:re.sub(r'\s+',' ',re.sub(r' (mandal|district)$','',s.strip(),flags=re.I)).strip()
FD={'Sri Potti Sriramulu Nellore':'Nellore','Dr. B.R. Ambedkar Konaseema':'Konaseema','Anantapuramu':'Anantapur','Medchal–Malkajgiri':'Medchal-Malkajgiri','Alluri Sitharama Raju':'Alluri Sitarama Raju'}
clean=lambda s:re.sub(r'[\t|\r\n]',' ',s).strip()
seen=set();rows=[];areas={}
for p in P:
    d=FD.get(fix(p['d']),fix(p['d'])); m=fix(p['m']); a=areas.setdefault((m,d,p['s']),len(areas))
    n=clean(p['n'])
    if len(n)<2 or len(n)>40 or ' - ' in n: continue  # shop names filed as places
    k=(re.sub('[^a-z]','',n.lower()),a,round(p['lat'],2),round(p['lon'],2))
    if k in seen: continue
    seen.add(k)
    te=clean(p['te']); alts=[clean(x) for x in p['alts'] if clean(x) and clean(x).lower()!=n.lower()]
    rows.append([n,te,K[p['k']],'%.4f'%p['lat'],'%.4f'%p['lon'],str(a),'|'.join(alts[:3])])
rows.sort(key=lambda r:(r[0].lower(),r[3]))
with open('places.tsv','w') as f:
    f.write('# Places in Andhra Pradesh and Telangana. (c) OpenStreetMap contributors (ODbL 1.0); GeoNames (CC BY 4.0). Built by scripts/build-places.py\n')
    for (m,d,s) in areas: f.write(f'@{m}\t{d}\t{s}\n')
    for r in rows: f.write('\t'.join(r).rstrip('\t')+'\n')
print(len(rows),'places',len(areas),'areas'); print(collections.Counter(r[2] for r in rows))
