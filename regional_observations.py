"""Official regional observation fallback, never a local warning or inferred forecast."""
import datetime as dt
import json, re, pathlib, urllib.request
from official_forecast import PageText, URL, UTC

CLASSES = ('VERY INTENSE TROPICAL CYCLONE','INTENSE TROPICAL CYCLONE','TROPICAL CYCLONE','SEVERE TROPICAL STORM','MODERATE TROPICAL STORM','TROPICAL DEPRESSION','TROPICAL DISTURBANCE','SUBTROPICAL DEPRESSION','POST-TROPICAL DEPRESSION','REMNANT LOW','EXTRATROPICAL DEPRESSION','TROPICAL LOW')
MAX_AGE = dt.timedelta(hours=18)

def valid_time(t, now):
    return dt.timedelta(minutes=-5) <= now-t <= MAX_AGE

def stamp(day, clock, fmt):
    try:
        return dt.datetime.strptime(day+' '+clock,fmt+' %H%M').replace(tzinfo=UTC)
    except ValueError:
        return None

def entry(issuer, cls, lat, lon, pressure, observed, issued, now, number=None):
    y,x=-float(lat),float(lon)
    p=int(pressure)
    if not (-45<=y<0 and 30<=x<=90 and 800<=p<=1100):
        return None
    if not observed or not issued or not valid_time(observed,now) or not valid_time(issued,now) or observed>issued:
        return None
    return dict(issuer=issuer,source=URL,classification=cls,lat=y,lon=x,pressure=p,observed_at=observed.isoformat(),issued_at=issued.isoformat(),system_number=number)

def parse(text, now):
    text=re.sub(r'\s+',' ',text.upper()).strip()
    result=[]
    for block in re.split(r'(?=\b[A-Z]{4}\d{2}\s+[A-Z]{4}\s+\d{6}\b)',text):
        if re.match(r'FQIO25\s+FIMP\s+\d{6}\b',block):
            issue=re.search(r'SHIPPING BULLETIN FOR MET AREA VIII\s*\(S\)\s+MAURITIUS METEOROLOGICAL SERVICES ISSUED ON \w+ (\d{1,2} [A-Z]+ \d{4}) AT (\d{4}) UTC',block)
            obs=re.search(r'PART 2:\s*GENERAL SYNOPSIS OBSERVED ON \w+ (\d{1,2} [A-Z]+ \d{4}) AT (\d{4}) UTC',block)
            if not issue or not obs: continue
            issued=stamp(issue[1],issue[2],'%d %B %Y')
            observed=stamp(obs[1],obs[2],'%d %B %Y')
            synopsis=block[obs.end():].split('PART 3:',1)
            if len(synopsis)!=2: continue
            for m in re.finditer(r'\bTROPICAL LOW\s+(\d{3,4})\s+HPA\s+NEAR\s+(\d{1,2}(?:\.\d+)?)\s*S\s*[,/]?\s*(\d{1,3}(?:\.\d+)?)\s*E\b',synopsis[0]):
                p=entry('MMS via WMO','TROPICAL LOW',m[2],m[3],m[1],observed,issued,now)
                if p: result.append(p)
        elif re.match(r'WTIO2[0-9]\s+FMEE\s+\d{6}\b',block):
            section=block.split('FORECAST POSITION AND INTENSITY:',1)[0].split('THREAT AREAS:',1)[0]
            issue=re.search(r'ISSUED BY METEO[- ]FRANCE\s*/\s*TROPICAL CYCLONE CENTER\s*/\s*LA REUNION\s+(\d{2}/\d{2}/\d{4})\s+AT\s+(\d{4})\s+UTC',section)
            validity=re.search(r'BEGINNING OF VALIDITY:\s*\w+\s+(\d{2}/\d{2}/\d{4})\s+AT\s+(\d{4})\s+UTC',section)
            num=re.search(r'WARNING NUMBER:\s*\d+\s*/\s*(\d{1,2})\b',section)
            phenomenon=re.search(r'PHENOMENON:\s*('+'|'.join(CLASSES)+r')\s+(\d{1,2})(?:\s+\([A-Z0-9 -]+\))?\s+(\d{3,4})\s+HPA\b',section)
            pos=re.search(r'POSITION:\s*WITHIN\s+\d+\s+NM\s+RADIUS OF POINT\s+(\d{1,2}(?:\.\d+)?)\s*S\s*/\s*(\d{1,3}(?:\.\d+)?)\s*E\b(?:\s*\([^)]*\))?\s+AT\s+(\d{4})\s+UTC',section)
            if not all((issue,validity,num,phenomenon,pos)): continue
            if not 1<=int(num[1])<=99 or int(num[1])!=int(phenomenon[2]) or pos[3]!=validity[2]: continue
            issued=stamp(issue[1],issue[2],'%d/%m/%Y')
            observed=stamp(validity[1],validity[2],'%d/%m/%Y')
            p=entry('Meteo-France RSMC via WMO',phenomenon[1],pos[1],pos[2],phenomenon[3],observed,issued,now,int(num[1]))
            if p:
                movement=re.search(r'\bMOVEMENT:\s*((?:NORTH|SOUTH|EAST|WEST)(?:[- ](?:NORTH|SOUTH|EAST|WEST)){0,2})\s+(\d{1,2})\s+KT\b',section)
                if movement and 0<int(movement[2])<=80:
                    p['direction']=movement[1].replace('-',' ').title()
                    p['speed_kt']=int(movement[2])
                result.append(p)
    # Pick latest bulletin for each identified system. No cross-issuer identity inference.
    unique={}
    for p in sorted(result,key=lambda p:(p['observed_at'],p['issued_at']),reverse=True):
        key=(p['issuer'],p['system_number']) if p['system_number'] is not None else (p['issuer'],p['lat'],p['lon'])
        unique.setdefault(key,p)
    return list(unique.values())[:20]

def main():
    now=dt.datetime.now(UTC)
    out=dict(schema=1,source=URL,checked_at=now.isoformat(),status='unavailable',observations=[])
    try:
        req=urllib.request.Request(URL,headers={'User-Agent':'InsideMauritiusCycloneWatch/1.0','Accept':'text/html','Cache-Control':'no-cache'})
        with urllib.request.urlopen(req,timeout=15) as r:
            if r.geturl()!=URL or r.status!=200: raise ValueError('Unexpected response')
            body=r.read(2_000_001)
            if len(body)>2_000_000: raise ValueError('Oversize')
        parser=PageText(); parser.feed(body.decode('utf-8','replace'))
        out['observations']=parse(' '.join(parser.parts),now)
        out['status']='ok' if out['observations'] else 'no_verified_observation'
    except Exception as exc:
        print('Regional observations unavailable:',type(exc).__name__)
    target=pathlib.Path('regional-observations.json')
    temp=target.with_suffix('.tmp')
    temp.write_text(json.dumps(out,indent=2)); temp.replace(target)
    print('Regional observations:',out['status'],len(out['observations']))

if __name__=='__main__':main()
