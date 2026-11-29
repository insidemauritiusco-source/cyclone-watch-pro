"""Checkpoint only verified, dated EUMETSAT frames; recover safely after interruption."""
import datetime as dt
import hashlib, json, pathlib, re, sys, time
from PIL import Image, ImageStat
from geo_satellite import BASE,LAYER,SIZE,request,capabilities,advertised_times,covers,bbox_params,decode
from premium_graphics import enhance,coast_layers

B=(43,83,-29,-4)
UTC=dt.timezone.utc
HEX=re.compile(r'[a-f0-9]{64}')
MAX_BYTES=12*1024*1024

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def eligible_time(value,now):
    try:
        t=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
        return t.astimezone(UTC) if t.tzinfo is not None and dt.timedelta(hours=1)<=now-t<=dt.timedelta(hours=24) else None
    except (ValueError,TypeError,AttributeError):
        return None

def atomic_image(im,path,fmt,**kw):
    temp=path.with_name(path.name+'.tmp')
    im.save(temp,format=fmt,**kw)
    temp.replace(path)
    return sha(path)

def valid_asset(out,name,digest,coast=False):
    if not isinstance(digest,str) or not HEX.fullmatch(digest):
        return False
    try:
        path=out/name
        if path.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=MAX_BYTES or sha(path)!=digest:
            return False
        with Image.open(path) as im:
            if im.size!=SIZE or im.format!=('PNG' if coast else 'JPEG'):
                return False
            im.load()
            if coast:
                return 'A' in im.getbands() and im.getchannel('A').getextrema()==(0,255)
            return max(ImageStat.Stat(im.convert('RGB')).stddev)>=4
    except (OSError,ValueError,Image.DecompressionBombError):
        return False

def empty():
    return dict(schema=2,status='unavailable',source=BASE,layer=LAYER,crs='EPSG:4326',bounds=list(B),frames=[],coast=None,coast_sha256=None,generation_state='partial')

def checkpoint(out,result):
    # Newest six distinct, dated captures. Never change original capture timestamps.
    result['frames']=sorted(result['frames'],key=lambda f:f['captured_at'])[-6:]
    result['status']='ok' if result['frames'] else 'unavailable'
    tmp=out/'manifest.json.tmp'
    tmp.write_text(json.dumps(result,indent=2))
    tmp.replace(out/'manifest.json')

def recover(out,now):
    out=pathlib.Path(out);out.mkdir(parents=True,exist_ok=True)
    result=empty()
    try:
        old=json.loads((out/'manifest.json').read_text())
        if old.get('schema')!=2 or old.get('source')!=BASE or old.get('layer')!=LAYER or old.get('crs')!='EPSG:4326' or old.get('bounds')!=list(B):
            raise ValueError('Unrecognized checkpoint')
        seen=set();times=set()
        for item in sorted(old.get('frames',[]),key=lambda x:x.get('captured_at',''),reverse=True)[:12]:
            digest=item.get('sha256')
            stamp=eligible_time(item.get('captured_at'),now)
            if not stamp or not isinstance(digest,str) or not HEX.fullmatch(digest) or digest in seen or stamp in times:
                continue
            raw=digest+'-raw.jpg';color=digest+'-ir.jpg'
            if item.get('raw')!='tracker-media/'+raw or not valid_asset(out,raw,item.get('raw_sha256')):
                continue
            f=dict(captured_at=stamp.isoformat(),sha256=digest,raw='tracker-media/'+raw,raw_sha256=item['raw_sha256'],enhanced=None)
            if item.get('enhanced')=='tracker-media/'+color and valid_asset(out,color,item.get('enhanced_sha256')):
                f.update(enhanced='tracker-media/'+color,enhanced_sha256=item['enhanced_sha256'])
            result['frames'].append(f);seen.add(digest);times.add(stamp)
        if old.get('coast')=='tracker-media/coast.png' and valid_asset(out,'coast.png',old.get('coast_sha256'),True):
            result.update(coast='tracker-media/coast.png',coast_sha256=old['coast_sha256'])
        result['generation_state']=old.get('generation_state') if old.get('generation_state') in ('partial','complete') else 'partial'
    except (OSError,ValueError,TypeError,AttributeError):
        pass
    checkpoint(out,result)
    return result

def build(out,now,fetch=request,coast=True,budget=115):
    out=pathlib.Path(out)
    result=recover(out,now)
    result['generation_state']='partial'
    checkpoint(out,result)
    deadline=time.monotonic()+budget
    def coast_once():
        if not coast or result['coast'] or time.monotonic()+40>deadline:return
        try:
            im=coast_layers({'wide':B},SIZE)['wide']
            digest=atomic_image(im,out/'coast.png','PNG')
            if not valid_asset(out,'coast.png',digest,True):raise ValueError('Invalid coast raster')
            result.update(coast='tracker-media/coast.png',coast_sha256=digest)
            checkpoint(out,result)
        except Exception as exc:print('Tracker coastlines unavailable:',str(exc),flush=True)
    try:
        _,spec,extent=capabilities(fetch(dict(service='WMS',version='1.3.0',request='GetCapabilities',namespace='msg_iodc'),8_000_000),LAYER)
        times=advertised_times(spec,now)
        if not covers(B,extent) or not times:raise ValueError('No verified regional imagery')
        times=[t for t in times if t>=now-dt.timedelta(hours=6)] or times[-1:]
        count=min(6,len(times))
        chosen=[times[round(i*(len(times)-1)/(count-1))] for i in range(count)] if count>1 else times[-1:]
        seen={f['sha256'] for f in result['frames']}
        known={f['captured_at'] for f in result['frames']}
        complete=True
        for index,stamp in enumerate(reversed(chosen)):
            if time.monotonic()+15>deadline:complete=False;break
            try:
                if stamp.isoformat() not in known:
                    im=decode(fetch(bbox_params(B,LAYER,stamp),12_000_000))
                    digest=hashlib.sha256(im.tobytes()).hexdigest()
                    if digest not in seen:
                        raw=digest+'-raw.jpg'
                        raw_sha=atomic_image(im.convert('RGB'),out/raw,'JPEG',quality=91)
                        frame=dict(captured_at=stamp.isoformat(),sha256=digest,raw='tracker-media/'+raw,raw_sha256=raw_sha,enhanced=None)
                        result['frames'].append(frame);seen.add(digest);known.add(stamp.isoformat())
                        checkpoint(out,result)
                        print('Tracker checkpoint:',stamp.isoformat(),len(result['frames']),'frames',flush=True)
                        colored,changed=enhance(im)
                        if changed:
                            name=digest+'-ir.jpg'
                            frame.update(enhanced='tracker-media/'+name,enhanced_sha256=atomic_image(colored.convert('RGB'),out/name,'JPEG',quality=91))
                            checkpoint(out,result)
            except Exception as exc:
                complete=False;print('Tracker frame unavailable:',str(exc),flush=True)
            if index==0:coast_once()
        result['generation_state']='complete' if complete else 'partial'
    except Exception as exc:
        print('Tracker imagery unavailable:',str(exc),flush=True)
    coast_once()
    checkpoint(out,result)
    print('Tracker:',result['status'],len(result['frames']),'real frames',flush=True)
    return result

def finalize(out,now):
    """After a timeout, revalidate the last atomic manifest and prune orphan files."""
    out=pathlib.Path(out)
    result=recover(out,now)
    keep={'manifest.json'}
    for item in result['frames']:
        keep.add(pathlib.Path(item['raw']).name)
        if item.get('enhanced'):keep.add(pathlib.Path(item['enhanced']).name)
    if result['coast']:keep.add('coast.png')
    for p in out.iterdir():
        if p.name not in keep and (re.fullmatch(r'[a-f0-9]{64}-(raw|ir)\.jpg(?:\.tmp)?',p.name) or p.name in ('coast.png','coast.png.tmp','manifest.json.tmp')):
            p.unlink(missing_ok=True)
    print('Tracker finalized:',result['status'],len(result['frames']),'validated dated frames;',result['generation_state'],flush=True)
    return result

if __name__=='__main__':
    now=dt.datetime.now(UTC)
    if len(sys.argv)>2 and sys.argv[2]=='--recover':finalize(sys.argv[1],now)
    else:build(sys.argv[1],now)
