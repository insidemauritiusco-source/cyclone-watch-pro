(function(){'use strict';
const $=id=>document.getElementById(id),ns='http://www.w3.org/2000/svg',B=[43,83,-29,-4],W=1800,H=1140,src='https://wwmiws.wmo.int/index.php/metareas/bulletinset/8S/html';
const xy=p=>[(p.lon-B[0])/(B[1]-B[0])*W,(B[3]-p.lat)/(B[3]-B[2])*H];
const valid=p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)&&p.lat>=-45&&p.lat<0&&p.lon>=30&&p.lon<=90;
const inMap=p=>valid(p)&&p.lon>=43&&p.lon<=83&&p.lat>=-29&&p.lat<=-4;
const id=s=>String(s||'').match(/\bB0*(\d{1,2})\b/i)?.[1];
const fresh=(s,ms,n=Date.now())=>Number.isFinite(Date.parse(s))&&Date.parse(s)<=n+300000&&n-Date.parse(s)<=ms;
const current=(d,n=Date.now())=>d?.source_status==='ok'&&fresh(d.checked_at,2700000,n);
const warningVerified=(d,n=Date.now())=>fresh(d?.checked_at,2700000,n)&&d?.warning_status==='retrieved'&&/^(No warning reported|Class (I|II|III|IV))$/.test(d?.warning||'');
function stormState(d,n=Date.now()){
 if(!d||!Number.isFinite(Date.parse(d.checked_at)))return 'unavailable';
 if(!fresh(d.checked_at,2700000,n))return 'stale';
 if(current(d,n)&&valid(d.storm)&&d.storm.name)return 'reported';
 if(d.storm_status==='explicit_none'&&d.storm===null)return 'explicit_none';
 if(d.storm_status==='empty_page')return 'empty_page';
 return 'unverified';
}
function stormLabel(d,n=Date.now()){
 const state=stormState(d,n);
 return state==='reported'?d.storm.name:state==='explicit_none'?'No system explicitly reported by MMS':state==='empty_page'?'MMS storm bulletin empty':state==='stale'?'Storm information stale':state==='unavailable'?'Storm feed unavailable':'Storm information not verified';
}
const regionalClasses=new Set(["VERY INTENSE TROPICAL CYCLONE","INTENSE TROPICAL CYCLONE","TROPICAL CYCLONE","SEVERE TROPICAL STORM","MODERATE TROPICAL STORM","TROPICAL DEPRESSION","TROPICAL DISTURBANCE","SUBTROPICAL DEPRESSION","POST-TROPICAL DEPRESSION","REMNANT LOW","EXTRATROPICAL DEPRESSION","TROPICAL LOW"]);
function regionalFallback(d,r,n=Date.now()){
 const state=stormState(d,n);
 if(state==='reported'||state==='explicit_none'||r?.schema!==1||r.source!==src||r.status!=='ok'||!fresh(r.checked_at,2700000,n)||!Array.isArray(r.observations))return [];
 return r.observations.filter(p=>p&&valid(p)&&p.source===src&&regionalClasses.has(p.classification)&&((p.issuer==='MMS via WMO'&&p.classification==='TROPICAL LOW'&&p.system_number===null)||(p.issuer==='Meteo-France RSMC via WMO'&&Number.isInteger(p.system_number)&&p.system_number>=1&&p.system_number<=99))&&Number.isInteger(p.pressure)&&p.pressure>=800&&p.pressure<=1100&&fresh(p.observed_at,64800000,n)&&fresh(p.issued_at,64800000,n)&&Date.parse(p.observed_at)<=Date.parse(p.issued_at)).slice(0,20);
}
// The displayed observation is independent of the local warning and forecast gates.
const observationKey=p=>p.issuer+'|'+(p.system_number===null?p.lat+','+p.lon:p.system_number);
function activeObservation(d,r,preferred='',n=Date.now()){
 if(stormState(d,n)==='reported')return {kind:'primary',key:'MMS|'+d.storm.name,point:d.storm,name:d.storm.name,issuer:'MMS current-storm bulletin'};
 const choices=regionalFallback(d,r,n).sort((a,b)=>Date.parse(b.observed_at)-Date.parse(a.observed_at)||Date.parse(b.issued_at)-Date.parse(a.issued_at)||observationKey(a).localeCompare(observationKey(b)));
 const p=choices.find(x=>observationKey(x)===preferred)||choices[0];
 if(!p)return null;
 return {kind:'regional',key:observationKey(p),point:p,name:p.classification+(p.system_number===null?'':' · system '+p.system_number),issuer:p.issuer};
}
// Age is measured from the observation itself, never the retrieval or issue time.
function observationAge(a,n=Date.now()){
 const raw=a?.kind==='regional'?a.point?.observed_at:a?.point?.observed;
 if(typeof raw!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(raw))return {text:'Unavailable',state:'unknown'};
 const t=Date.parse(raw);
 if(!Number.isFinite(t)||!Number.isFinite(n)||t>n)return {text:'Unavailable',state:'unknown'};
 const minutes=Math.floor((n-t)/60000),hours=Math.floor(minutes/60),days=Math.floor(hours/24);
 const text=days?days+'d '+hours%24+'h ago':hours?hours+'h '+minutes%60+'m ago':minutes?minutes+'m ago':'<1m ago';
 return {text,state:minutes>=360?'delayed':'dated'};
}
// Transport status and meteorological validity are deliberately separate.
function sourceDiagnostics(d,f,r,m,transport={},n=Date.now()){
 const get=(key,label,state)=>({key,label,state:transport[key]&&transport[key]!=='ok'?transport[key]:state});
 const state=stormState(d,n);
 const regionalState=!r?'unavailable':r.schema!==1||r.source!==src?'invalid source':!fresh(r.checked_at,2700000,n)?'stale check':r.status==='no_verified_observation'?'no verified observation':r.status!=='ok'?'unavailable':regionalFallback(null,r,n).length?'verified dated observation':'expired or invalid observation';
 const forecastState=!f?'unavailable':f.schema!==1||f.source!==src||f.issuer!=='Meteo-France RSMC La Reunion'?'invalid source':!fresh(f.checked_at,2700000,n)?'stale check':f.status==='no_verified_forecast'?'no verified forecast':f.status!=='ok'?'unavailable':select(d,f,n)?'matched official forecast':'no matched valid forecast';
 return [
 get('mms','MMS storm',({reported:'verified observation',explicit_none:'explicit no-system report',empty_page:'empty bulletin — not an all-clear',stale:'stale check',unavailable:'unavailable',unverified:'unverified'})[state]),
 get('mms','MMS warning',warningVerified(d,n)?'verified dated warning status':'not verified'),
 get('regional','MMS / Météo-France via WMO',regionalState),
 get('forecast','Official forecast',forecastState),
 get('satellite','EUMETSAT manifest',frames(m,n).length?'dated frames available':m?.status==='ok'?'expired or invalid frames':'unavailable')
 ];
}
function satelliteAge(capture,n=Date.now()){
 const age=observationAge({kind:'regional',point:{observed_at:capture}},n);
 if(age.state==='unknown')return age;
 return {text:age.text,state:n-Date.parse(capture)>86400000?'expired':'delayed'};
}
function regionalMovement(p){
 return p?.issuer==='Meteo-France RSMC via WMO'&&Number.isInteger(p.speed_kt)&&p.speed_kt>0&&p.speed_kt<=80&&bearing(p.direction)!==null?{direction:p.direction,speed:Math.round(p.speed_kt*1.852*10)/10}:null;
}
function select(d,f,n=Date.now()){if(!current(d,n)||!valid(d.storm)||!id(d.storm.name)||f?.schema!==1||f.issuer!=='Meteo-France RSMC La Reunion'||f.source!==src||f.status!=='ok'||!fresh(f.checked_at,2700000,n)||!Array.isArray(f.bulletins))return null;return f.bulletins.filter(b=>b.system_number===+id(d.storm.name)&&Number.isInteger(b.bulletin_number)&&fresh(b.issued_at,86400000,n)&&valid(b.anchor)&&Array.isArray(b.points)&&b.points.length&&b.points.every((p,i)=>valid(p)&&Number.isInteger(p.hours)&&p.hours>(i?b.points[i-1].hours:0)&&p.hours<=120&&Date.parse(p.valid_at)===Date.parse(b.issued_at)+p.hours*3600000)&&b.points.some(p=>Date.parse(p.valid_at)>n)).sort((a,b)=>Date.parse(b.issued_at)-Date.parse(a.issued_at)||b.bulletin_number-a.bulletin_number)[0]||null}
function frames(m,n=Date.now()){if(m?.status!=='ok'||m.source!=='https://view.eumetsat.int/geoserver/wms'||m.crs!=='EPSG:4326'||JSON.stringify(m.bounds)!==JSON.stringify(B)||!Array.isArray(m.frames))return [];return m.frames.filter(f=>fresh(f.captured_at,86400000,n)&&Date.parse(f.captured_at)<=n-3600000&&/^[a-f0-9]{64}$/.test(f.sha256||'')&&/^tracker-media\/[a-f0-9]{64}-raw\.jpg$/.test(f.raw||'')&&(!f.enhanced||/^tracker-media\/[a-f0-9]{64}-ir\.jpg$/.test(f.enhanced))).sort((a,b)=>Date.parse(a.captured_at)-Date.parse(b.captured_at)).filter((f,i,a)=>!i||Date.parse(f.captured_at)>Date.parse(a[i-1].captured_at))}
const rasterPath=(f,ir)=>ir&&f.enhanced?f.enhanced:f.raw;
function displayedEligible(list,display,n=Date.now()){
 return !!display&&fresh(display.capture,86400000,n)&&Date.parse(display.capture)<=n-3600000&&list.some(f=>f.captured_at===display.capture&&(f.raw===display.path||f.enhanced===display.path));
}
function bearing(value){
 const names=['north','northnortheast','northeast','eastnortheast','east','eastsoutheast','southeast','southsoutheast','south','southsouthwest','southwest','westsouthwest','west','westnorthwest','northwest','northnorthwest'];
 const short=['n','nne','ne','ene','e','ese','se','sse','s','ssw','sw','wsw','w','wnw','nw','nnw'];
 if(typeof value!=='string')return null;const key=value.toLowerCase().replace(/[\s-]+/g,'');const i=names.includes(key)?names.indexOf(key):short.indexOf(key);return i<0?null:i*22.5;
}
function extent(zoom,ratio,center){
 const q=Number.isFinite(ratio)&&ratio>0?ratio:W/H,z=Math.max(1,Math.min(8,zoom));
 // Fit the full region at 1x, preserving the raster's coordinate transform.
 const w=Math.max(W,H*q)/z,h=w/q;
 const clamp=(v,total,span)=>span>=total?total/2:Math.max(span/2,Math.min(total-span/2,v));
 const x=clamp(center[0],W,w),y=clamp(center[1],H,h);
 return {box:[x-w/2,y-h/2,w,h],center:[x,y]};
}
const islands=[['Mauritius',-20.2,57.5],['Rodrigues',-19.71,63.42],['Réunion',-21.12,55.53],['Agalega',-10.4,56.6],['St Brandon',-16.6,59.6],['Madagascar',-19,46.7]];
function distance(a,b){if(!valid(a)||!valid(b))return null;const r=Math.PI/180,h=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2;return Math.round(12742*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h)))))}
function smartZoom(p,ratio){if(!inMap(p))return 1;const q=Number.isFinite(ratio)&&ratio>0?ratio:W/H;return Math.min(4,Math.max(2,Math.max(W,H*q)/800))}
function fillZoom(ratio){const q=Number.isFinite(ratio)&&ratio>0?ratio:W/H;return Math.max(W,H*q)/Math.min(W,H*q)}
if(typeof module==='object'){module.exports={xy,select,frames,bearing,extent,distance,smartZoom,fillZoom,warningVerified,stormState,stormLabel,regionalFallback,activeObservation,regionalMovement,observationAge,sourceDiagnostics,satelliteAge,displayedEligible};return}
let transport={},lastBrowserCheck=null,refreshing=false,offline=false,diagnosticKey='',preferredObservation='',followKey='',data=null,feed=null,regional=null,meta=null,images=[],i=0,timer=null,seq=0,enhanced=true,zoom=1,center=[900,570],forecastOn=true,gridOn=true,renderSeq=0,following=false,forecastTimer=null,forecastIndex=0,forecastKey='',monitor=false,lastCapture=null,refreshTimer=null,tv=false,tvWasPanel=false,tvFill=true,tvSaved=null,hideTimer=null,studioFrameKey='',studioVoice=null;
const active=()=>activeObservation(data,regional,preferredObservation);
const rasterCache=new Map();let displayed=null,pendingFrame=false,cancelStage=null,failedFrames=0;
const fmt=(s,z='Indian/Mauritius')=>Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:z}).format(new Date(s)):'—';
const val=(v,u='')=>typeof v==='number'&&Number.isFinite(v)?v+u:'—';
function el(tag,attrs,parent){const e=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));parent.append(e);return e}
function label(g,x,y,s,cls='',size=27){const e=el('text',{x,y,'font-size':size,class:cls},g);e.textContent=s;return e}
function base(){const g=$('grid'),p=$('places');for(let l=45;l<=80;l+=5){let [x]=xy({lat:-4,lon:l});el('line',{x1:x,y1:0,x2:x,y2:H,class:'gridline'},g);label(g,x+7,27,l+'°E','',20)}for(let l=-25;l<=-5;l+=5){let [,y]=xy({lat:l,lon:43});el('line',{x1:0,y1:y,x2:W,y2:y,class:'gridline'},g);label(g,8,y-6,-l+'°S','',20)}for(const [n,lat,lon] of [['Madagascar',-19,46.7],['Mauritius',-20.2,57.5],['Réunion',-21.12,55.53],['Rodrigues',-19.71,63.42],['Agalega',-10.4,56.6],['Diego Garcia',-7.32,72.42]]){let [x,y]=xy({lat,lon});el('circle',{cx:x,cy:y,r:4,fill:'white'},p);const t=label(p,x+10,y-10,n,'islandLabel');t.dataset.name=n;t.dataset.x=x;t.dataset.y=y}}
const map=$('map');
function placeLabels(){const labels=[...$('places').querySelectorAll('.islandLabel')],occupied=[...$('tracks').querySelectorAll('text')].filter(t=>getComputedStyle(t).visibility!=='hidden').map(t=>t.getBBox());for(const t of labels){const x=Number(t.dataset.x),y=Number(t.dataset.y);t.style.visibility='';t.setAttribute('text-anchor','start');const size=parseFloat(getComputedStyle(t).fontSize)||27;const offsets=[[.45,-.45],[-.45,-.45],[.45,1.15],[-.45,1.15],[.45,-1.5]];let found=false;for(const [dx,dy] of offsets){t.setAttribute('x',x+dx*size);t.setAttribute('y',y+dy*size);t.setAttribute('text-anchor',dx<0?'end':'start');const b=t.getBBox();if(b.x<0||b.y<0||b.x+b.width>W||b.y+b.height>H||occupied.some(a=>b.x<a.x+a.width+size*.2&&b.x+b.width+size*.2>a.x&&b.y<a.y+a.height+size*.2&&b.y+b.height+size*.2>a.y))continue;occupied.push(b);found=true;break}if(!found)t.style.visibility='hidden'}}
function updateInset(){const inset=$('regionalInset');inset.hidden=!(tv&&$('studioInset').checked);for(const [a,b] of [['sat','insetSat'],['coast','insetCoast']]){const href=$(a).getAttribute('href');if(href)$(b).setAttribute('href',href);else $(b).removeAttribute('href')}const v=map.viewBox.baseVal;for(const [k,val] of Object.entries({x:Math.max(0,v.x),y:Math.max(0,v.y),width:Math.max(0,Math.min(W,v.x+v.width)-Math.max(0,v.x)),height:Math.max(0,Math.min(H,v.y+v.height)-Math.max(0,v.y))}))$('insetViewport').setAttribute(k,val);$('insetTime').textContent=lastCapture?fmt(lastCapture)+' MUT':'No verified capture';const g=$('insetTrack');g.replaceChildren();for(const p of [{lat:-20.2,lon:57.5,name:'Mauritius'},...(inMap(active()?.point)?[{...active().point,name:active().kind==='regional'?'Regional observation':'Observed storm'}]:[])]){const [x,y]=xy(p);el('circle',{cx:x,cy:y,r:24,fill:p.name==='Mauritius'?'white':'#42d9ee',stroke:'#081525','stroke-width':8},g);const t=label(g,x>1450?x-35:x+35,y-30,p.name,'insetLabel',55);t.setAttribute('text-anchor',x>1450?'end':'start')}}
function view(){const r=map.getBoundingClientRect(),ratio=r.width/r.height,min=tv&&tvFill?Math.min(8,fillZoom(ratio)):1,e=extent(Math.max(min,zoom),ratio,center);center=e.center;zoom=Math.max(min,zoom);map.setAttribute('viewBox',e.box.join(' '));$('zoomIn').disabled=zoom>=8;$('zoomOut').disabled=zoom<=min;map.style.setProperty('--map-label-size',Math.max(10,Math.min(90,(tv?Math.min(18,Math.max(10,r.height/32)):r.width<500?10.5:13)*e.box[2]/Math.max(1,r.width)))+'px');placeLabels();updateInset()}
function mapPoint(x,y){const matrix=map.getScreenCTM();if(!matrix)return null;const p=new DOMPoint(x,y).matrixTransform(matrix.inverse());return [p.x,p.y]}
function zoomAt(next,x,y){const old=mapPoint(x,y);zoom=Math.max(1,Math.min(8,next));view();const after=mapPoint(x,y);if(old&&after){center=[center[0]+old[0]-after[0],center[1]+old[1]-after[1]];view()}}
const pointers=new Map();
function gesture(){const p=[...pointers.values()];if(p.length<2)return null;return {x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)}}
map.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;if(pointers.size>=2)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});map.setPointerCapture(e.pointerId);map.classList.add('dragging')});
map.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId),before=gesture();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const after=gesture();if(before&&after&&before.d>4&&after.d>4){const a=mapPoint(before.x,before.y),b=mapPoint(after.x,after.y);if(a&&b){center=[center[0]+a[0]-b[0],center[1]+a[1]-b[1]];view()}zoomAt(zoom*after.d/before.d,after.x,after.y)}else{const a=mapPoint(old.x,old.y),b=mapPoint(e.clientX,e.clientY);if(a&&b){center=[center[0]+a[0]-b[0],center[1]+a[1]-b[1]];view()}}});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])map.addEventListener(ev,e=>{pointers.delete(e.pointerId);if(!pointers.size)map.classList.remove('dragging')});
map.addEventListener('wheel',e=>{e.preventDefault();zoomAt(zoom*Math.exp(-Math.max(-300,Math.min(300,e.deltaY))*.002),e.clientX,e.clientY)},{passive:false});
map.addEventListener('keydown',e=>{const d=75/zoom,delta={ArrowLeft:[-d,0],ArrowRight:[d,0],ArrowUp:[0,-d],ArrowDown:[0,d]}[e.key];if(e.key==='Home'){e.preventDefault();$('reset').click()}else if(delta){e.preventDefault();center=[center[0]+delta[0],center[1]+delta[1]];view()}else if(['+','=','-'].includes(e.key)){e.preventDefault();zoom=Math.max(1,Math.min(8,zoom*(e.key==='-'?1/1.4:1.4)));view()}});
function panel(open){$('stormPanel').hidden=!open;document.body.classList.toggle('panel-closed',!open);$('panelToggle').setAttribute('aria-expanded',String(open));view()}
$('panelToggle').onclick=()=>{const open=$('stormPanel').hidden;panel(open);if(open&&matchMedia('(max-width:850px)').matches)$('panelClose').focus()};$('panelClose').onclick=()=>{panel(false);$('panelToggle').focus()};document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('stormPanel').hidden&&$('stormPanel').contains(document.activeElement))$('panelClose').click()});panel(!matchMedia('(max-width:850px)').matches);
if(typeof ResizeObserver!=='undefined')new ResizeObserver(view).observe(map);else window.addEventListener('resize',view);
function centerOn(p,smart=false){if(!inMap(p))return;center=xy(p);const r=map.getBoundingClientRect();zoom=smart?smartZoom(p,r.width/r.height):2.4;view()}
function dot(g,p,color,r=10){let [x,y]=xy(p);el('circle',{cx:x,cy:y,r,fill:color,stroke:'#091525','stroke-width':4},g);return [x,y]}
function line(g,ps,cls){for(let j=1;j<ps.length;j++)if(inMap(ps[j-1])&&inMap(ps[j])){const a=xy(ps[j-1]),b=xy(ps[j]);el('path',{d:'M'+a.join(',')+' L'+b.join(','),stroke:'#081525','stroke-width':9,fill:'none'},g);el('path',{d:'M'+a.join(',')+' L'+b.join(','),class:cls},g)}}
function stopForecast(){clearInterval(forecastTimer);forecastTimer=null;$('forecastPlay').textContent='Play forecast'}
function syncFollow(){for(const key of ['followStorm','quickFollow'])$(key).setAttribute('aria-pressed',String(following));$('quickFollow').textContent=following?'Following':'Follow system'}
function disableFollow(){following=false;followKey='';syncFollow()}
function forecastStep(b){const points=b&&forecastOn?b.points:[];const p=points[forecastIndex],g=$('v27Highlight');g.replaceChildren();$('forecastSeek').max=Math.max(0,points.length-1);$('forecastSeek').value=forecastIndex;$('forecastSeek').disabled=points.length<2;$('forecastPlay').disabled=points.length<2;$('forecastPrev').disabled=!p||forecastIndex===0;$('forecastNext').disabled=!p||forecastIndex>=points.length-1;if(!p){$('forecastDetail').textContent='No visible matched official forecast.';$('forecastSeek').removeAttribute('aria-valuetext');return}const text='+'+p.hours+'h · '+fmt(p.valid_at)+' MUT · '+Math.abs(p.lat)+'°S '+p.lon+'°E'+(!inMap(p)?' · outside map region':'');$('forecastDetail').textContent=text;$('forecastSeek').setAttribute('aria-valuetext',text);if(inMap(p)){const [x,y]=xy(p);el('circle',{cx:x,cy:y,r:23,fill:'none',stroke:'#ffda72','stroke-width':3,'vector-effect':'non-scaling-stroke'},g)}}
function statusKey(){return stormState(data)+'|'+warningVerified(data)+'|'+JSON.stringify(regionalFallback(data,regional))}
let lastStatusKey='';
function updateDiagnostics(){const rows=sourceDiagnostics(data,feed,regional,meta,transport);const text=rows.map(x=>x.label+': '+x.state).join('\n');const context=window.self===window.top?'Direct tracker':'Embedded tracker';const check=lastBrowserCheck?fmt(lastBrowserCheck)+' MUT':'not completed';const state=offline?'Offline':refreshing?'Checking published feeds': 'Browser check: '+check;const summary=state+' · '+context;const key=summary+'|'+text;if(key!==diagnosticKey){$('monitorSummary').textContent=summary;$('sourceDiagnostics').textContent=text;diagnosticKey=key}return text;}
function updateSatelliteAge(){const a=satelliteAge(lastCapture),el=$('satelliteAge');const text='Frame age: '+a.text;if(el.textContent!==text)el.textContent=text;el.dataset.ageState=a.state;return a;}
function updateObservationAge(){const age=observationAge(active()),node=$('observationAge');if(node.textContent!==age.text)node.textContent=age.text;node.dataset.ageState=age.state;node.title=age.state==='delayed'?'Dated observation at least six hours old':age.state==='unknown'?'No eligible observation with explicit timezone':'Dated observation under six hours old; not live';return age;}
function updateTV(){const a=active(),s=a?.point,b=select(data,feed);$('tvStorm').textContent=a?(a.name+(a.kind==='regional'?' · regional fallback':'')):stormLabel(data);$('tvWarning').textContent=warningVerified(data)?'MMS: '+data.warning:'MMS warning status not verified';$('tvObservation').textContent=(a?.kind==='regional'?a.issuer+' · observed '+fmt(s.observed_at)+' MUT':s?.observed?'Observed: '+s.observed:'Observation unavailable')+(a?' · age: '+observationAge(a).text:'');$('tvForecast').textContent=b?'Official forecast issued '+fmt(b.issued_at)+' MUT':'No matched official forecast';}
function draw(){lastStatusKey=statusKey();updateObservationAge();updateDiagnostics();updateTV();const g=$('tracks');g.replaceChildren();$('points').replaceChildren();const s=data?.storm,ok=current(data),b=select(data,feed);
const state=stormState(data),checked=Number.isFinite(Date.parse(data?.checked_at))?' · Last source check '+fmt(data.checked_at)+' MUT':'';
$('sourceStatus').textContent=state==='reported'||state==='explicit_none'?'MMS storm status checked'+checked:state==='empty_page'?'MMS returned an empty storm bulletin — not an all-clear'+checked:state==='stale'?'Official data stale — consult MMS'+checked:'Official storm status unavailable — consult MMS'+checked;
const fallback=regionalFallback(data,regional),panel=$('regionalFallback'),a=active(),p0=a?.point,isRegional=a?.kind==='regional';panel.replaceChildren();
const choice=$('regionalChoice'),choices=fallback.map(p=>({key:observationKey(p),label:p.classification+' · '+p.issuer+' · '+Math.abs(p.lat)+'°S '+p.lon+'°E'}));
const sig=JSON.stringify(choices);
if(choice.dataset.options!==sig){choice.replaceChildren();for(const p of choices){const option=document.createElement('option');option.value=p.key;option.textContent=p.label;choice.append(option)}choice.dataset.options=sig}
$('regionalChoiceLabel').hidden=choices.length<2;choice.disabled=choices.length<2;
if(isRegional)choice.value=a.key;
for(const p of fallback){
 const item=document.createElement('p');item.textContent=p.classification+' · '+p.pressure+' hPa · '+Math.abs(p.lat)+'°S '+p.lon+'°E · '+p.issuer+' · observed '+fmt(p.observed_at)+' MUT · issued '+fmt(p.issued_at)+' MUT'+(p.issuer==='Meteo-France RSMC via WMO'&&Number.isInteger(p.speed_kt)&&p.speed_kt>0&&p.speed_kt<=80&&bearing(p.direction)!==null?' · reported movement '+p.direction+' '+p.speed_kt+' kt':'');panel.append(item);
 if(!inMap(p))continue;
 const [x,y]=xy(p),isCyclone=p.classification.endsWith('TROPICAL CYCLONE'),color=isCyclone?'#ffab70':'#a6f1cf';
 const marker=el('g',{class:'regionalFallbackMarker',transform:'translate('+x+' '+y+')'},g);
 if(isCyclone){el('path',{d:'M0 -22 L22 0 L0 22 L-22 0 Z',stroke:color,'stroke-width':5,fill:'#081525'},marker)}
 else {el('circle',{r:21,stroke:color,'stroke-width':4,'stroke-dasharray':'6 4',fill:'#081525'},marker);const l=label(marker,0,8,'L','',24);l.setAttribute('text-anchor','middle');l.setAttribute('fill',color)}
 const tag=label(g,x>W-500?x-28:x+28,y-30,p.classification+' · '+p.issuer,'',23);tag.setAttribute('text-anchor',x>W-500?'end':'start');tag.setAttribute('fill',color);
 const title=el('title',{},marker);title.textContent=item.textContent;
 if(p.issuer==='Meteo-France RSMC via WMO'&&Number.isInteger(p.speed_kt)&&p.speed_kt>0&&p.speed_kt<=80&&bearing(p.direction)!==null){const rad=bearing(p.direction)*Math.PI/180,dx=Math.sin(rad)*W/40/Math.cos(p.lat*Math.PI/180),dy=-Math.cos(rad)*H/25,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len,ex=ux*68,ey=uy*68;el('path',{d:'M'+ux*25+' '+uy*25+' L'+ex+' '+ey+' M'+(ex-ux*13-uy*8)+' '+(ey-uy*13+ux*8)+' L'+ex+' '+ey+' L'+(ex-ux*13+uy*8)+' '+(ey-uy*13-ux*8),fill:'none',stroke:color,'stroke-width':4},marker)}
}
if(!fallback.length)panel.textContent='No eligible regional fallback observation. This is not an all-clear.';
$('storm').textContent=a?.name||stormLabel(data);
$('observationSource').textContent=a?'Observation source: '+a.issuer+(isRegional?' · regional fallback':' · primary'):'Observation source unavailable';
$('observationLink').hidden=!a;$('observationLink').href=isRegional?src:'https://metservice.intnet.mu/current-cyclone.php';
$('obs').textContent=isRegional?'Observed: '+fmt(p0.observed_at)+' MUT · issued: '+fmt(p0.issued_at)+' MUT':p0?.observed?'Observed: '+p0.observed+' (bulletin time)':'Observation unavailable';
const move=isRegional?regionalMovement(p0):null;
$('pressure').textContent=val(p0?.pressure,' hPa');$('speed').textContent=val(isRegional?move?.speed:p0?.speed,' km/h');$('wind').textContent=isRegional?'—':val(p0?.wind,' km/h');$('direction').textContent=(isRegional?move?.direction:p0?.direction)||'—';$('coords').textContent=valid(p0)?Math.abs(p0.lat)+'°S · '+p0.lon+'°E':'—';$('warning').textContent=warningVerified(data)?data.warning:'Warning status not verified';
$('muDistance').textContent=valid(p0)?distance(p0,{lat:-20.2,lon:57.5}).toLocaleString('en-GB')+' km':'—';
$('centerStorm').disabled=!inMap(p0);$('followStorm').disabled=!inMap(p0);$('quickFollow').disabled=$('followStorm').disabled;
if(!inMap(p0)||(following&&a.key!==followKey))disableFollow();
const distances=$('islandDistances');distances.replaceChildren();if(valid(p0)){for(const [name,lat,lon] of islands){const row=document.createElement('div');row.textContent=name+' · '+distance(p0,{lat,lon}).toLocaleString('en-GB')+' km';distances.append(row)}}else distances.textContent='Current observation unavailable.';
const key=b&&forecastOn?JSON.stringify([b.system_number,b.bulletin_number,b.issued_at,b.points]):'';if(key!==forecastKey){stopForecast();forecastIndex=0;forecastKey=key;}forecastStep(b);
if(ok&&inMap(s)){const hist=(Array.isArray(data.history)?data.history:[]).filter(p=>id(p.name)===id(s.name)&&valid(p));line(g,hist,'observedLine');hist.filter(inMap).forEach(p=>dot(g,p,'#42d9ee',6));let [x,y]=xy(s);
const symbol=el('g',{transform:'translate('+x+' '+y+')',id:'trackerStormSymbol'},g);
el('circle',{cx:0,cy:0,r:27,fill:'none',stroke:'#071525','stroke-width':9},symbol);
el('circle',{cx:0,cy:0,r:27,fill:'none',stroke:'#42d9ee','stroke-width':4,class:'storm-ring'},symbol);
const spiral=el('g',{class:'storm-spin'},symbol);
el('path',{d:'M-23 -5 C-23 -31 26 -25 18 -4 Q12 9 0 0 M23 5 C23 31 -26 25 -18 4 Q-12 -9 0 0',fill:'none',stroke:'#071525','stroke-width':9,'stroke-linecap':'round'},spiral);
el('path',{d:'M-23 -5 C-23 -31 26 -25 18 -4 Q12 9 0 0 M23 5 C23 31 -26 25 -18 4 Q-12 -9 0 0',fill:'none',stroke:'#42d9ee','stroke-width':5,'stroke-linecap':'round'},spiral);
el('circle',{r:6,fill:'#42d9ee',stroke:'#071525','stroke-width':2},symbol);
const deg=bearing(s.direction);
if(deg!==null&&Number.isFinite(s.speed)&&s.speed>0){const rad=deg*Math.PI/180,dx=Math.sin(rad)*W/40/Math.cos(s.lat*Math.PI/180),dy=-Math.cos(rad)*H/25,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len,ex=ux*70,ey=uy*70;
const arrow=el('g',{id:'trackerMovementArrow','data-bearing':deg},symbol);const title=el('title',{},arrow);title.textContent='Reported MMS movement: '+s.direction+'; not a forecast';
const path='M'+(ux*30)+' '+(uy*30)+' L'+ex+' '+ey+' M'+(ex-ux*14-uy*9)+' '+(ey-uy*14+ux*9)+' L'+ex+' '+ey+' L'+(ex-ux*14+uy*9)+' '+(ey-uy*14-ux*9);
el('path',{d:path,fill:'none',stroke:'#071525','stroke-width':10,'stroke-linejoin':'round'},arrow);el('path',{d:path,fill:'none',stroke:'#42d9ee','stroke-width':5,'stroke-linejoin':'round'},arrow)}
label(g,x>W-300?x-35:x+35,y-35,'MMS observation','',25).setAttribute('text-anchor',x>W-300?'end':'start')}
$('forecastStatus').textContent=b?'Issued '+fmt(b.issued_at)+' MUT · published positions only':'No current matched official forecast available';
if(b){if(forecastOn){line(g,[b.anchor,...b.points],'forecastLine');if(inMap(b.anchor))dot(g,b.anchor,'#ffda72',7);b.points.forEach((p,j)=>{if(inMap(p)){let [x,y]=dot(g,p,'#ffda72');const side=x>W-250||j%2===0?-1:1,tx=Math.max(80,Math.min(W-80,x+side*78)),ty=Math.max(34,Math.min(H-34,y+(j%2?44:-42)));el('line',{x1:x,y1:y,x2:tx,y2:ty,stroke:'#ffda72','stroke-width':2},g);const text=label(g,tx,ty,'+'+p.hours+'h','forecastLabel',26);text.setAttribute('text-anchor',side<0?'end':'start');const tip=el('title',{},text);tip.textContent=fmt(p.valid_at)+' MUT · official forecast'}})}b.points.forEach(p=>{let e=document.createElement('button');e.className='point';let span=document.createElement('span');span.textContent='+'+p.hours+'h';e.append(span,document.createTextNode(fmt(p.valid_at)+' MUT · '+Math.abs(p.lat)+'°S '+p.lon+'°E'+(Number.isFinite(p.max_wind_kt)?' · '+p.max_wind_kt+' kt':'')));e.disabled=!inMap(p);e.onclick=()=>{disableFollow();stopForecast();forecastIndex=b.points.indexOf(p);forecastStep(b);centerOn(p)};$('points').append(e)})}placeLabels();updateInset();updateStudio()}
// Two raster slots: the visible one is never cleared merely to load another frame.
function stop(){clearInterval(timer);timer=null;$('play').textContent='▶ Play'}
function trimRasterCache(keep=[]){
 const protectedPaths=new Set([displayed?.path,...keep]);
 for(const [path,entry] of rasterCache){
  if(rasterCache.size<=3)break;
  if(protectedPaths.has(path))continue;
  rasterCache.delete(path);entry.controller.abort();if(entry.url)URL.revokeObjectURL(entry.url);
 }
}
function rasterResource(path){
 const existing=rasterCache.get(path);if(existing){rasterCache.delete(path);rasterCache.set(path,existing);return existing.promise}
 const controller=new AbortController(),entry={controller,url:null,promise:null};
 entry.promise=(async()=>{const timeout=setTimeout(()=>controller.abort(),10000);
  try{const response=await fetch(path,{signal:controller.signal});if(!response.ok)throw Error('frame HTTP failure');
   const blob=await response.blob();if(!blob.size||blob.size>12*1024*1024)throw Error('frame size');
   if(controller.signal.aborted||rasterCache.get(path)!==entry)throw Error('cancelled');
   entry.url=URL.createObjectURL(blob);return entry.url;
  }catch(e){if(rasterCache.get(path)===entry)rasterCache.delete(path);if(entry.url)URL.revokeObjectURL(entry.url);throw e}finally{clearTimeout(timeout)}
 })();
 rasterCache.set(path,entry);trimRasterCache([path]);return entry.promise;
}
function resetStage(){if(cancelStage){cancelStage();cancelStage=null}$('satStage').removeAttribute('href');}
function cancelPending(){renderSeq++;pendingFrame=false;resetStage();}
function stageRaster(url){
 return new Promise((resolve,reject)=>{
  const node=$('satStage');let done=false;
  const finish=(error)=>{if(done)return;done=true;clearTimeout(timeout);node.removeEventListener('load',loaded);node.removeEventListener('error',failed);cancelStage=null;error?reject(error):resolve()};
  const loaded=()=>finish(),failed=()=>finish(Error('frame decode failed'));
  const timeout=setTimeout(()=>finish(Error('frame decode timeout')),10000);
  cancelStage=()=>finish(Error('cancelled'));node.addEventListener('load',loaded);node.addEventListener('error',failed);node.setAttribute('href',url);
 });
}
function clearDisplayed(message){
 displayed=null;lastCapture=null;$('sat').removeAttribute('href');$('sat').removeAttribute('data-capture');$('sat').removeAttribute('data-path');$('sat').removeAttribute('data-width');$('sat').removeAttribute('data-height');
 $('frameTime').textContent='—';$('imageStatus').textContent=message;$('seek').removeAttribute('aria-valuetext');
 updateSatelliteAge();updateMonitor();updateInset();updateStudio();
}
function syncDisplayed(){
 if(!displayed)return;const index=images.findIndex(f=>f.captured_at===displayed.capture&&(f.raw===displayed.path||f.enhanced===displayed.path));
 if(index<0)return;
 $('seek').value=index;
 $('frameTime').textContent=fmt(displayed.capture,'UTC')+' UTC / '+fmt(displayed.capture)+' MUT · '+(index+1)+'/'+images.length;
 $('seek').setAttribute('aria-valuetext',$('frameTime').textContent);
}
function preloadNext(index){
 if(images.length<2||document.hidden||offline)return;
 const next=images[(index+1)%images.length],path=rasterPath(next,enhanced);
 rasterResource(path).catch(()=>{});trimRasterCache([path]);
}
async function frame(){
 cancelPending();const k=renderSeq;
 if(!displayedEligible(images,displayed))clearDisplayed(images.length?'Loading selected dated frame…':'Satellite imagery unavailable');
 if(!images.length){stop();return}
 const index=i,f=images[index];if(!f)return;
 const path=rasterPath(f,enhanced),isEnhanced=enhanced&&!!f.enhanced;
 if(displayed?.path===path&&displayed.capture===f.captured_at){syncDisplayed();$('imageStatus').textContent=(isEnhanced?'Enhanced IR':'Original IR')+' · delayed observation';preloadNext(index);return}
 pendingFrame=true;syncDisplayed();$('imageStatus').textContent=displayed?'Loading next frame · showing previous dated capture':'Loading selected dated frame…';
 try{
  const url=await rasterResource(path);if(k!==renderSeq)return;
  // Decode dimensions before staging; the visible slot remains untouched.
  const im=new Image();im.src=url;
  await Promise.race([im.decode(),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('image decode timeout')),10000);im.addEventListener('load',()=>clearTimeout(t),{once:true});im.addEventListener('error',()=>clearTimeout(t),{once:true})})]);
  if(k!==renderSeq)return;
  await stageRaster(url);if(k!==renderSeq)return;
  if(!displayedEligible(images,{path,capture:f.captured_at}))throw Error('frame no longer eligible');
  const previous=$('sat'),incoming=$('satStage'),opacity=previous.style.opacity;
  previous.id='satPrevious';incoming.id='sat';previous.id='satStage';
  incoming.style.opacity=opacity;incoming.removeAttribute('visibility');previous.setAttribute('visibility','hidden');
  previous.removeAttribute('href');previous.removeAttribute('data-capture');previous.removeAttribute('data-path');
  incoming.dataset.capture=f.captured_at;incoming.dataset.path=path;
  displayed={path,capture:f.captured_at};lastCapture=f.captured_at;failedFrames=0;
  $('imageStatus').textContent=(isEnhanced?'Enhanced IR':'Original IR')+' · delayed observation';
  syncDisplayed();updateSatelliteAge();updateMonitor(im.naturalWidth,im.naturalHeight);updateInset();updateStudio();
  preloadNext(index);
 }catch(e){
  if(k!==renderSeq)return;
  resetStage();const entry=rasterCache.get(path);
  if(entry&&displayed?.path!==path){rasterCache.delete(path);entry.controller.abort();if(entry.url)URL.revokeObjectURL(entry.url)}
  failedFrames++;
  if(displayedEligible(images,displayed)){$('imageStatus').textContent='Frame unavailable · showing previous dated capture';syncDisplayed();}
  else clearDisplayed('Satellite frame unavailable');
  if(failedFrames>=images.length)stop();
 }finally{if(k===renderSeq){pendingFrame=false;trimRasterCache();}}
}
function play(){if(timer){stop();return}if(images.length<2)return;failedFrames=0;$('play').textContent='❚❚ Pause';timer=setInterval(()=>{if(pendingFrame)return;if(i===images.length-1&&!$('loop').checked){stop();return}i=(i+1)%images.length;frame()},1200/Number($('rate').value))}
async function get(p){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(p+'?t='+Date.now(),{cache:'no-store',signal:controller.signal});
 if(!r.ok)return {value:null,status:'HTTP '+r.status};
 try{const value=await r.json();return value&&typeof value==='object'&&!Array.isArray(value)?{value,status:'ok'}:{value:null,status:'invalid response'}}catch{return {value:null,status:controller.signal.aborted?'timeout':'invalid JSON'}}
 }catch{return {value:null,status:controller.signal.aborted?'timeout':'network failure'}}finally{clearTimeout(timeout)}
}
async function refresh(){const k=++seq;refreshing=true;offline=false;$('refreshStatus').textContent='Checking published feeds…';updateDiagnostics();const [dd,ff,mm,rr]=await Promise.all([get('data.json'),get('official-forecast.json'),get('tracker-media/manifest.json'),get('regional-observations.json')]);if(k!==seq)return;refreshing=false;lastBrowserCheck=new Date().toISOString();transport={mms:dd.status,forecast:ff.status,satellite:mm.status,regional:rr.status};const d=dd.value,f=ff.value,m=mm.value,r=rr.value;data=d;feed=f;regional=r;meta=m;const next=frames(m);if(JSON.stringify(next)!==JSON.stringify(images)){const nextKey=next.map(f=>f.sha256+f.captured_at).join('|'),shouldPlay=$('studioAutoPlay').checked&&nextKey!==studioFrameKey&&next.length>1&&!document.hidden;studioFrameKey=nextKey;stop();cancelPending();images=next;failedFrames=0;i=Math.max(0,images.length-1);$('seek').max=i;$('seek').disabled=images.length<2;$('play').disabled=images.length<2;frame();if(shouldPlay){i=0;frame();play()}}else if(!pendingFrame&&(!displayed||failedFrames)){failedFrames=0;frame()}$('latestFrame').disabled=!images.length;$('refreshStatus').textContent=(m?.status==='ok'&&images.length?(m.generation_state==='partial'?'Partial satellite recovery · dated frames available':'Published imagery available'):'Imagery unavailable')+' · browser checked '+fmt(new Date().toISOString())+' MUT';if(m?.coast==='tracker-media/coast.png')$('coast').setAttribute('href',m.coast);else $('coast').removeAttribute('href');$('credit').textContent='EUMETSAT Meteosat · '+(m?.coast?'Natural Earth coastlines · ':'coastlines unavailable · ')+'Delayed observed imagery';draw();if(following&&active()?.key===followKey&&inMap(active()?.point))centerOn(active().point,true)}
function updateMonitor(w,h){if(w&&h){$('sat').dataset.width=w;$('sat').dataset.height=h}const sw=$('sat').dataset.width,sh=$('sat').dataset.height;$('tvRaster').textContent=$('sat').hasAttribute('href')&&sw?'Source raster '+sw+' × '+sh:'Source raster unavailable';$('monitorStatus').textContent='Display '+innerWidth+' × '+innerHeight+' CSS px · source raster '+($('sat').hasAttribute('href')&&sw?sw+' × '+sh:'unavailable')+' · not native 4K unless source supports it';}
async function toggleMonitor(){if(monitor){monitor=false;document.body.classList.remove('v27Monitor');$('monitor').setAttribute('aria-pressed','false');$('monitor').textContent='4K monitor';$('monitorStatus').hidden=true;if(document.fullscreenElement&&document.exitFullscreen)try{await document.exitFullscreen()}catch{}view();return}monitor=true;document.body.classList.add('v27Monitor');$('monitor').setAttribute('aria-pressed','true');$('monitor').textContent='Exit monitor';$('monitorStatus').hidden=false;updateMonitor();try{if(!document.fullscreenElement&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch{}view()}
function setForecastIndex(n){const b=select(data,feed);if(!b||!forecastOn){stopForecast();forecastStep(null);return}forecastIndex=Math.max(0,Math.min(b.points.length-1,n));forecastStep(b)}
function expireImagery(){const eligible=images.filter(f=>fresh(f.captured_at,86400000));if(eligible.length===images.length&&(!displayed||displayedEligible(eligible,displayed)))return;stop();cancelPending();images=eligible;i=Math.max(0,images.length-1);$('seek').max=i;$('seek').disabled=images.length<2;$('play').disabled=images.length<2;$('latestFrame').disabled=!images.length;frame();}
function setAutoRefresh(){clearInterval(refreshTimer);refreshTimer=$('autoRefresh').checked?setInterval(()=>{if(!document.hidden)refresh()},300000):null}
$('regionalChoice').onchange=()=>{disableFollow();preferredObservation=$('regionalChoice').value;draw()};
$('followStorm').onclick=()=>{if(following){disableFollow();return}const a=active();if(inMap(a?.point)){following=true;followKey=a.key;syncFollow();centerOn(a.point,true)}};
$('quickFollow').onclick=()=>$('followStorm').click();$('quickForecast').onclick=()=>{panel(true);$('forecastPanel').focus({preventScroll:true});$('forecastPanel').scrollIntoView({block:'start',behavior:'instant'})};
function armTVHide(){clearTimeout(hideTimer);if(tv&&!document.body.classList.contains('v29Quiet'))hideTimer=setTimeout(()=>{if($('stormPanel').hidden&&!$('studioDialog').open&&!document.querySelector('.layerMenu[open]')&&!document.activeElement?.matches('input,select,#tvControls'))setControls(false);else armTVHide()},8000)}
function setControls(show){clearTimeout(hideTimer);document.body.classList.toggle('v29Quiet',tv&&!show);$('tvControls').setAttribute('aria-pressed',String(show));$('tvControls').textContent=show?'Hide controls':'Show controls';if(show)armTVHide()}
function setTVFill(on){tvFill=on;$('tvFill').setAttribute('aria-pressed',String(on));$('reset').setAttribute('aria-pressed',String(!on));$('tvViewNote').textContent=on?'Fill view may crop region edges':'Fit view shows full region';zoom=1;center=[900,570];disableFollow();view()}
function setProfile(){document.body.dataset.tvProfile=$('tvProfile').value;view();updateMonitor()}
$('tvFill').onclick=()=>setTVFill(true);$('tvProfile').onchange=setProfile;$('tvControls').onclick=()=>setControls(document.body.classList.contains('v29Quiet'));
document.addEventListener('pointerdown',e=>{if(!tv)return;if(e.target.closest('#tvControls'))clearTimeout(hideTimer);else setControls(true)},true);
document.addEventListener('change',()=>{if(tv)armTVHide()},true);
$('tvControls').addEventListener('focusout',armTVHide);
document.addEventListener('keydown',e=>{if(tv&&!e.target.closest?.('#tvControls'))setControls(true)},true);
async function toggleTV(){if(tv){tv=false;document.body.classList.remove('v32Dashboard');$('tvDashboard')?.setAttribute('aria-pressed','false');if($('tvDashboard'))$('tvDashboard').textContent='TV dashboard';setControls(true);document.body.classList.remove('v28TV','v29TV');$('tvSummary').hidden=true;for(const k of ['tvControls','tvProfileLabel','tvFill'])$(k).hidden=true;$('reset').removeAttribute('aria-pressed');$('tvMode').setAttribute('aria-pressed','false');$('tvMode').textContent='TV mode';if(tvSaved){zoom=tvSaved.zoom;center=tvSaved.center;tvSaved=null}panel(tvWasPanel);if(document.fullscreenElement&&document.exitFullscreen)try{await document.exitFullscreen()}catch{}view();return}if(monitor)await toggleMonitor();tvWasPanel=!$('stormPanel').hidden;tvSaved={zoom,center:[...center]};tv=true;document.body.classList.add('v28TV','v29TV');$('tvSummary').hidden=false;for(const k of ['tvControls','tvProfileLabel','tvFill'])$(k).hidden=false;$('tvMode').setAttribute('aria-pressed','true');$('tvMode').textContent='Exit TV';panel(false);setTVFill(true);setProfile();setControls(true);updateTV();updateMonitor();try{if(!document.fullscreenElement&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()}catch{}view()}
$('tvMode').onclick=toggleTV;if($('tvDashboard'))$('tvDashboard').onclick=async()=>{if(document.body.classList.contains('v32Dashboard')){await toggleTV();return}if(!tv)await toggleTV();if(!tv)return;document.body.classList.add('v32Dashboard');$('tvDashboard').setAttribute('aria-pressed','true');$('tvDashboard').textContent='Exit TV dashboard';setControls(true);setTVFill(false);panel(!matchMedia('(max-width:1200px) and (orientation:portrait)').matches);$('stormPanel').scrollTop=0;view()};document.addEventListener('fullscreenchange',()=>{if(tv&&!document.fullscreenElement)toggleTV()});
for(const ev of ['pointerdown','wheel','keydown'])map.addEventListener(ev,disableFollow);
for(const key of ['zoomIn','zoomOut','reset','centerStorm','centerMU'])$(key).addEventListener('click',disableFollow);
$('monitor').onclick=async()=>{if(tv)await toggleTV();await toggleMonitor()};document.addEventListener('fullscreenchange',()=>{if(monitor&&!document.fullscreenElement)toggleMonitor();else updateMonitor()});window.addEventListener('resize',()=>updateMonitor());
$('satOpacity').oninput=()=>{const n=Math.max(0,Math.min(100,Number($('satOpacity').value)));$('sat').style.opacity=n/100;$('satStage').style.opacity=n/100;$('opacityValue').textContent=n+'%'};
$('themeToggle').onclick=()=>{const on=document.body.classList.toggle('v27Day');$('themeToggle').setAttribute('aria-pressed',String(on));$('themeToggle').textContent=on?'Night map theme':'Day map theme'};
$('latestFrame').onclick=()=>{stop();if(images.length){i=images.length-1;frame()}};
$('refreshMap').onclick=refresh;$('autoRefresh').onchange=setAutoRefresh;setAutoRefresh();
$('forecastSeek').oninput=()=>{stopForecast();setForecastIndex(Number($('forecastSeek').value))};
$('forecastPrev').onclick=()=>{stopForecast();setForecastIndex(forecastIndex-1)};$('forecastNext').onclick=()=>{stopForecast();setForecastIndex(forecastIndex+1)};
$('forecastPlay').onclick=()=>{if(forecastTimer){stopForecast();return}const b=select(data,feed);if(!b||!forecastOn||b.points.length<2)return;if(forecastIndex===b.points.length-1)setForecastIndex(0);$('forecastPlay').textContent='Pause forecast';forecastTimer=setInterval(()=>{const active=select(data,feed);if(!active||!forecastOn||forecastIndex>=active.points.length-1){stopForecast();return}setForecastIndex(forecastIndex+1)},1200)};
function updateStudio(){const ok=current(data),s=data?.storm,b=select(data,feed),fr=$('studioLanguage').value==='fr',capture=lastCapture?fmt(lastCapture)+' MUT':null;const a=active();const lines=fr?['APERÇU — NON APPROUVÉ','Source MMS : '+(ok?fmt(data.checked_at)+' MUT':'non vérifiée'),ok&&s?.name?'Système observé : '+s.name:'Aucun système actuellement vérifié.',ok&&valid(s)?'Position observée : '+Math.abs(s.lat)+'° S, '+s.lon+'° E.':'Position non vérifiée.',ok&&s?.observed?'Observation : '+s.observed:'Heure d’observation non vérifiée.',capture?'Image satellite différée : '+capture:'Image satellite non vérifiée.',b?'Prévision officielle disponible ; consulter le bulletin.':'Aucune prévision officielle correspondante disponible.','Consultez les bulletins officiels du MMS pour les avertissements.']:['PREVIEW — NOT APPROVED','MMS source: '+(ok?fmt(data.checked_at)+' MUT':'not verified'),ok&&s?.name?'Observed system: '+s.name:'No verified current system.',ok&&valid(s)?'Observed position: '+Math.abs(s.lat)+'° S, '+s.lon+'° E.':'Position not verified.',ok&&s?.observed?'Observation: '+s.observed:'Observation time not verified.',capture?'Delayed satellite capture: '+capture:'Satellite imagery not verified.',b?'Matched official forecast available; consult bulletin.':'No matched official forecast available.','Consult official MMS bulletins for warnings.'];if(a?.kind==='regional')lines.splice(1,0,(fr?'Observation régionale distincte — ':'Separate regional observation — ')+a.name+' · '+a.issuer+' · '+fmt(a.point.observed_at)+' MUT · '+Math.abs(a.point.lat)+'°S '+a.point.lon+'°E · '+a.point.pressure+' hPa');$('studioScript').textContent=lines.join('\n');$('studioDiagnostics').textContent=['MMS source: '+(ok?'current check':'unverified or stale'),'Official forecast: '+(b?'matched':'unavailable or unmatched'),'Validated manifest frames: '+images.length,'Displayed capture: '+(capture||'unavailable'),'Satellite age: '+satelliteAge(lastCapture).text,updateDiagnostics(),'Publication: existing manual review required'].join('\n');$('studioSpeak').disabled=!ok||!('speechSynthesis'in window)||!('SpeechSynthesisUtterance'in window)}
function stopVoice(){if(studioVoice&&'speechSynthesis'in window)window.speechSynthesis.cancel();studioVoice=null}
$('studioV30').onclick=()=>{updateStudio();$('studioDialog').showModal()};$('studioClose').onclick=()=>$('studioDialog').close();$('studioDialog').addEventListener('close',()=>{stopVoice();armTVHide()});$('studioLanguage').onchange=()=>{stopVoice();updateStudio()};$('studioInset').onchange=updateInset;$('studioRefresh').onclick=refresh;$('studioForecast').onclick=()=>{$('studioDialog').close();if(!forecastOn)$('forecastToggle').click();$('quickForecast').click()};$('studioBroadcast').onclick=async()=>{$('studioDialog').close();if(!tv)await toggleTV();setControls(false)};$('studioStop').onclick=stopVoice;$('studioSpeak').onclick=()=>{updateStudio();if($('studioSpeak').disabled)return;stopVoice();const lang=$('studioLanguage').value==='fr'?'fr-FR':'en-GB',v=window.speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith(lang.slice(0,2)));if(!v){$('studioVoiceStatus').textContent='No matching device voice available. Read the draft or use the existing audio studio.';return}const u=new SpeechSynthesisUtterance($('studioScript').textContent);u.lang=lang;u.voice=v;studioVoice=u;u.onerror=()=>{$('studioVoiceStatus').textContent='Voice preview unavailable on this device.'};window.speechSynthesis.speak(u);$('studioVoiceStatus').textContent='Device-generated preview only; listening review required.'};
base();view();document.documentElement.dataset.trackerRuntime='30';$('play').onclick=play;$('seek').oninput=()=>{i=+$('seek').value;frame()};$('rate').onchange=()=>{if(timer){stop();play()}};$('infra').onclick=()=>{enhanced=true;$('infra').setAttribute('aria-pressed','true');$('raw').setAttribute('aria-pressed','false');frame()};$('raw').onclick=()=>{enhanced=false;$('raw').setAttribute('aria-pressed','true');$('infra').setAttribute('aria-pressed','false');frame()};$('forecastToggle').onclick=()=>{forecastOn=!forecastOn;$('forecastToggle').setAttribute('aria-pressed',forecastOn);draw()};$('gridToggle').onclick=()=>{gridOn=!gridOn;$('gridToggle').setAttribute('aria-pressed',gridOn);$('grid').style.display=gridOn?'':'none'};$('zoomIn').onclick=()=>{const r=map.getBoundingClientRect();zoom=Math.min(8,Math.max(zoom,tv&&tvFill?fillZoom(r.width/r.height):1)*1.4);view()};$('zoomOut').onclick=()=>{zoom=Math.max(1,zoom/1.4);view()};$('reset').onclick=()=>{if(tv)setTVFill(false);else{zoom=1;center=[900,570];view()}};$('centerStorm').onclick=()=>centerOn(active()?.point);$('centerMU').onclick=()=>centerOn({lat:-20.2,lon:57.5});$('refresh').onclick=refresh;$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else throw Error('unsupported')}catch{$('imageStatus').textContent='Full screen unavailable in this browser; map remains interactive'}};document.addEventListener('fullscreenchange',()=>{$('full').textContent=document.fullscreenElement?'Exit full screen':'Full screen';view()});function clock(){$('clock').textContent=fmt(new Date().toISOString())+' MUT';expireImagery();updateSatelliteAge();updateObservationAge();updateDiagnostics();if(tv)updateTV();if((forecastKey&&!select(data,feed))||lastStatusKey!==statusKey())draw()}clock();setInterval(clock,1000);window.addEventListener('offline',()=>{seq++;offline=true;refreshing=false;stop();cancelPending();if(displayedEligible(images,displayed)){$('imageStatus').textContent='Offline · showing previous dated capture';syncDisplayed()}else clearDisplayed('Offline · satellite imagery unavailable');transport={mms:'offline',forecast:'offline',regional:'offline',satellite:'offline'};data=null;feed=null;regional=null;draw();$('sourceStatus').textContent='Offline — official status cannot be verified';$('refreshStatus').textContent='Offline — showing previously loaded imagery if available'});window.addEventListener('online',()=>{offline=false;if($('autoRefresh').checked)refresh();else updateDiagnostics()});document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();cancelPending();if(displayedEligible(images,displayed)){$('imageStatus').textContent='Paused · showing dated capture';syncDisplayed()}stopForecast();stopVoice()}else if($('autoRefresh').checked)refresh()});refresh();
})();