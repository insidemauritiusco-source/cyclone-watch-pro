const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const root=path.resolve('_site'),server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end()}res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'})[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(res)});await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;try{
browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});const now=Date.now(),iso=t=>new Date(t).toISOString(),stamp=iso(now-3600000),hash='a'.repeat(64);
const data={source_status:'ok',checked_at:iso(now),warning_status:'retrieved',storm_status:'reported',warning:'No warning reported',storm:{name:'Tropical Disturbance (B03)',observed:stamp,lat:-10,lon:77,pressure:1006,speed:10,direction:'South Southwest',wind:null}};
const f={schema:1,issuer:'Meteo-France RSMC La Reunion',source:'https://wwmiws.wmo.int/index.php/metareas/bulletinset/8S/html',status:'ok',checked_at:iso(now),bulletins:[{system_number:3,bulletin_number:1,issued_at:stamp,anchor:{lat:-10,lon:77},points:[{lat:-11,lon:76,hours:12,valid_at:iso(now+11*3600000)},{lat:-12,lon:75,hours:24,valid_at:iso(now+23*3600000)}]}]};
const m={status:'ok',source:'https://view.eumetsat.int/geoserver/wms',crs:'EPSG:4326',bounds:[43,83,-29,-4],frames:[2,3].reverse().map((h,i)=>({captured_at:iso(now-h*3600000),sha256:(i?'b':'a').repeat(64),raw:'tracker-media/'+(i?'b':'a').repeat(64)+'-raw.jpg'}))};
for(const size of [{width:1366,height:650},{width:390,height:620},{width:360,height:800},{width:800,height:360},{width:320,height:568},{width:768,height:1024},{width:1920,height:1080},{width:3840,height:2160}]){const mobile=size.width<=850,ctx=await browser.newContext({viewport:size,isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
let primaryData=data,regionalData={status:'unavailable'};await p.route('**/data.json?*',r=>r.fulfill({json:primaryData}));await p.route('**/regional-observations.json?*',r=>r.fulfill({json:regionalData}));await p.route('**/official-forecast.json?*',r=>r.fulfill({json:f}));await p.route('**/tracker-media/manifest.json?*',r=>r.fulfill({json:m}));await p.route('**/tracker-media/*-raw.jpg',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1140"><rect width="1800" height="1140" fill="navy"/></svg>'}));
await p.goto('http://127.0.0.1:'+server.address().port+'/tracker.html');await p.waitForFunction(()=>!!document.getElementById('trackerMovementArrow')&&!!document.getElementById('sat').getAttribute('href'));assert.match(await p.locator('#satelliteAge').textContent(),/Frame age: 2h/);assert.match(await p.locator('#sourceDiagnostics').textContent(),/MMS storm: verified observation/);
assert.equal(await p.locator('#trackerMovementArrow').getAttribute('data-bearing'),'202.5');assert.equal(await p.locator('#wind').textContent(),'—');
assert.equal(await p.locator('#stormPanel').isVisible(),!mobile);assert.equal(await p.locator('#zoomOut').isDisabled(),true);assert.ok((await p.locator('#seek').getAttribute('aria-valuetext')).includes('MUT'));
const visible=()=>p.evaluate(()=>{const f=document.querySelector('footer').getBoundingClientRect(),b=document.getElementById('play').getBoundingClientRect();return f.bottom<=innerHeight+1&&b.bottom<=innerHeight+1&&document.documentElement.scrollWidth<=innerWidth+1});assert.ok(await visible());
await p.locator('#panelToggle').click();assert.equal(await p.locator('#stormPanel').isVisible(),mobile);assert.ok(await visible());if(mobile&&size.height>size.width){const panel=await p.locator('#stormPanel').boundingBox(),area=await p.locator('main').boundingBox();assert.ok(panel.height<=area.height*.55+2)}if(mobile){await p.keyboard.press('Escape');assert.equal(await p.locator('#stormPanel').isVisible(),false);assert.equal(await p.locator('#panelToggle').evaluate(e=>e===document.activeElement),true)}
const fit=await p.locator('#map').getAttribute('viewBox');await p.locator('#zoomIn').click();assert.notEqual(await p.locator('#map').getAttribute('viewBox'),fit);
const r=await p.locator('#map').boundingBox(),before=await p.locator('#map').getAttribute('viewBox');await p.mouse.move(r.x+r.width*.5,r.y+r.height*.5);await p.mouse.down();await p.mouse.move(r.x+r.width*.5+35,r.y+r.height*.5+20,{steps:4});await p.mouse.up();assert.notEqual(await p.locator('#map').getAttribute('viewBox'),before);
await p.locator('.layerMenu:not(.v27Menu) > summary').click();await p.locator('#forecastToggle').click();assert.equal(await p.locator('.forecastLabel').count(),0);await p.locator('#forecastToggle').click();assert.equal(await p.locator('.forecastLabel').count(),2);await p.locator('#gridToggle').click();assert.equal(await p.locator('#grid').isVisible(),false);await p.locator('.layerMenu:not(.v27Menu) > summary').click();
await p.locator('.v27Menu > summary').click();
await p.locator('#satOpacity').evaluate(e=>{e.value=40;e.dispatchEvent(new Event('input'))});assert.equal(await p.locator('#sat').evaluate(e=>e.style.opacity),'0.4');
await p.locator('#themeToggle').click();assert.ok(await p.locator('body').evaluate(e=>e.classList.contains('v27Day')));
const preFollow=await p.locator('#map').getAttribute('viewBox');await p.locator('#followStorm').click();assert.equal(await p.locator('#followStorm').getAttribute('aria-pressed'),'true');assert.notEqual(await p.locator('#map').getAttribute('viewBox'),preFollow);
assert.equal(await p.locator('#autoRefresh').isChecked(),true);await p.locator('#autoRefresh').uncheck();const refreshed=p.waitForResponse(r=>r.url().includes('/tracker-media/manifest.json?')&&r.ok());await p.locator('#refreshMap').click();await refreshed;await p.waitForFunction(()=>document.getElementById('refreshStatus').textContent.includes('checked'));
await p.locator('#latestFrame').click();await p.waitForFunction(()=>document.getElementById('frameTime').textContent.includes('2/2'));
await p.locator('.v27Menu > summary').click();
await p.locator('#panelToggle').click();assert.match(await p.locator('#islandDistances').textContent(),/Mauritius.*km/);
await p.locator('#forecastNext').click();assert.match(await p.locator('#forecastDetail').textContent(),/\+24h/);assert.equal(await p.locator('#v27Highlight circle').getAttribute('cx'),'1440');
await p.locator('#forecastPlay').click();await p.waitForFunction(()=>document.getElementById('forecastDetail').textContent.includes('+24h'));await p.locator('#panelClose').click();
await p.locator('#monitor').click();await p.waitForFunction(()=>document.body.classList.contains('v27Monitor'));assert.match(await p.locator('#monitorStatus').textContent(),/source raster 1800 × 1140/);await p.locator('#monitor').click();await p.waitForFunction(()=>!document.body.classList.contains('v27Monitor'));
await p.locator('#quickForecast').click();assert.equal(await p.locator('#stormPanel').isVisible(),true);assert.equal(await p.locator('#forecastPanel').evaluate(e=>e===document.activeElement),true);await p.locator('#panelClose').click();
await p.locator('#quickFollow').click();if(await p.locator('#quickFollow').getAttribute('aria-pressed')!=='true')await p.locator('#quickFollow').click();assert.equal(await p.locator('#followStorm').getAttribute('aria-pressed'),'true');
await p.locator('#tvMode').click();await p.waitForFunction(()=>document.body.classList.contains('v28TV'));assert.ok(await p.locator('#tvSummary').isVisible());assert.match(await p.locator('#tvStorm').textContent(),/B03/);assert.match(await p.locator('#tvWarning').textContent(),/No warning reported/);assert.equal(await p.locator('#stormPanel').isVisible(),false);assert.ok(await visible());const fullBox=await p.locator('#map').evaluate(e=>{const b=e.viewBox.baseVal,m=e.getScreenCTM();return {x:b.x,y:b.y,w:b.width,h:b.height,sx:m.a,sy:m.d}});assert.ok(Math.abs(fullBox.sx-fullBox.sy)<1e-6);assert.ok(fullBox.w<=1800.01&&fullBox.h<=1140.01);
await p.locator('#tvProfile').selectOption('hd');assert.equal(await p.locator('body').getAttribute('data-tv-profile'),'hd');await p.locator('#tvProfile').selectOption('uhd');assert.equal(await p.locator('body').getAttribute('data-tv-profile'),'uhd');await p.locator('#tvProfile').selectOption('auto');
assert.equal(await p.locator('html').getAttribute('data-tracker-runtime'),'30');await p.locator('#reset').click();assert.match(await p.locator('#tvViewNote').textContent(),/full region/);const fitBox=await p.locator('#map').getAttribute('viewBox');await p.locator('#tvFill').click();assert.match(await p.locator('#tvViewNote').textContent(),/crop/);assert.notEqual(await p.locator('#map').getAttribute('viewBox'),fitBox);await p.locator('#tvFill').click();assert.equal(await p.locator('#tvFill').getAttribute('aria-pressed'),'true');
// V31.3: synchronize the TV controls with their actual visible state. At
// 320px Chrome can spend long enough on layout/fullscreen work for the
// eight-second auto-hide to run between two Playwright interactions.
const tvButton=p.locator('#tvControls');
const quiet=()=>p.evaluate(()=>document.body.classList.contains('v29Quiet'));
const setTVControls=async(show)=>{
  if((await quiet())===show)await tvButton.click();
  await p.waitForFunction(expected=>document.body.classList.contains('v29Quiet')===!expected,show);
  const visibleNow=await p.locator('.layers').isVisible();
  assert.equal(visibleNow,show,`TV controls: ${size.width}x${size.height}, show=${show}`);
};
await setTVControls(true);
await tvButton.focus();
await setTVControls(false);
assert.ok(await p.locator('#tvWarning').isVisible(),'TV warning stays visible when controls hidden');
assert.ok(await p.locator('#frameTime').isVisible(),'Satellite frame time stays visible when controls hidden');
await p.locator('#map').dispatchEvent('pointerdown',{pointerId:1,pointerType:'mouse',button:1});
await p.waitForFunction(()=>!document.body.classList.contains('v29Quiet'));
assert.ok(await p.locator('.layers').isVisible(),'Map interaction reveals TV controls');
await setTVControls(false);
await setTVControls(true);
console.log('PASS TV controls hide/show interaction at '+size.width+'x'+size.height);
assert.ok(await p.locator('#regionalInset').isVisible());assert.equal(await p.locator('#insetSat').getAttribute('href'),await p.locator('#sat').getAttribute('href'));assert.match(await p.locator('#insetTrack').textContent(),/Mauritius/);
await p.locator('#tvMode').click();await p.waitForFunction(()=>!document.body.classList.contains('v28TV'));
await p.locator('#studioV30').click();assert.ok(await p.locator('#studioDialog').isVisible());assert.match(await p.locator('#studioScript').textContent(),/PREVIEW — NOT APPROVED/);await p.locator('#studioLanguage').selectOption('fr');assert.match(await p.locator('#studioScript').textContent(),/NON APPROUVÉ/);assert.match(await p.locator('#studioDiagnostics').textContent(),/manual review required/);assert.equal(await p.locator('#studioVertical').getAttribute('href'),'index.html#videoStudio');assert.equal(await p.locator('#studioAutoPlay').isChecked(),false);await p.locator('#studioAutoPlay').check();await p.locator('#studioClose').click();
await p.locator('#map').focus();await p.keyboard.press('Home');assert.equal(await p.locator('#quickFollow').getAttribute('aria-pressed'),'false');
const labelsOK=await p.locator('#places').evaluate(g=>{const boxes=[...g.querySelectorAll('.islandLabel')].filter(t=>getComputedStyle(t).visibility!=='hidden').map(t=>t.getBBox());return boxes.length>=3&&boxes.every((b,i)=>boxes.slice(0,i).every(a=>!(b.x<a.x+a.width&&b.x+b.width>a.x&&b.y<a.y+a.height&&b.y+b.height>a.y)))});assert.ok(labelsOK);assert.equal(await p.locator('#zoomOut').isDisabled(),true);await p.locator('#play').click();await p.waitForFunction(()=>document.getElementById('frameTime').textContent.includes('1/2'));await p.locator('#play').click();assert.ok(await visible());await p.evaluate(()=>window.dispatchEvent(new Event('offline')));assert.equal(await p.locator('.forecastLabel').count(),0);assert.match(await p.locator('#sourceStatus').textContent(),/Offline/);assert.equal(await p.locator('#quickFollow').isDisabled(),true);assert.match(await p.locator('#tvWarning').textContent(),/not verified/);if(size.width===1366||size.width===390||size.width===1920||size.width===3840){
// Test the actual unified fallback display using a synthetic dated observation.
primaryData={...data,source_status:'incomplete',storm_status:'empty_page',storm:null};
const point={issuer:'MMS via WMO',source:f.source,classification:'TROPICAL LOW',lat:-13,lon:65,pressure:1010,observed_at:stamp,issued_at:stamp,system_number:null};
regionalData={schema:1,source:f.source,status:'ok',checked_at:iso(now),observations:[point]};
if(!await p.locator('#stormPanel').isVisible())await p.locator('#panelToggle').click();
await p.locator('#refresh').click();await p.waitForFunction(()=>document.getElementById('storm').textContent==='TROPICAL LOW');
assert.equal(await p.locator('#pressure').textContent(),'1010 hPa');assert.match(await p.locator('#coords').textContent(),/13°S · 65°E/);
assert.match(await p.locator('#obs').textContent(),/Observed:.*MUT.*issued:/);assert.match(await p.locator('#observationSource').textContent(),/MMS via WMO/);
assert.match(await p.locator('#sourceStatus').textContent(),/empty storm bulletin/);assert.equal(await p.locator('#warning').textContent(),'No warning reported');
assert.match(await p.locator('#muDistance').textContent(),/km/);assert.match(await p.locator('#observationAge').textContent(),/1h \d+m ago/);assert.equal(await p.locator('#wind').textContent(),'—');assert.equal(await p.locator('#speed').textContent(),'—');assert.equal(await p.locator('.forecastLabel').count(),0);assert.equal(await p.locator('.regionalFallbackMarker').count(),1);
if(!mobile){
 await p.locator('#tvDashboard').click();await p.waitForFunction(()=>document.body.classList.contains('v32Dashboard'));
 assert.equal(await p.locator('#stormPanel').isVisible(),true);
 assert.ok(await visible());
 const layout=await p.evaluate(()=>{const panel=document.getElementById('stormPanel'),r=panel.getBoundingClientRect();return {scrollTop:panel.scrollTop,height:r.height,missing:['storm','observationSource','obs','observationAge','pressure','coords','muDistance','wind','direction','speed','warning'].map(id=>({id,rect:document.getElementById(id).getBoundingClientRect()})).filter(({rect:x})=>x.top<r.top-1||x.bottom>r.bottom+1||x.left<r.left-1||x.right>r.right+1).map(({id,rect:x})=>({id,top:x.top-r.top,bottom:x.bottom-r.top}))}});
 assert.equal(layout.scrollTop,0,'TV dashboard starts at essential information');
 assert.deepEqual(layout.missing,[],'V32.4 essential observation fields fit without scrolling at '+size.width+'x'+size.height+' panel height '+layout.height);
 assert.match(await p.locator('#tvObservation').textContent(),/age: 1h/);
 await p.locator('#tvDashboard').click();await p.waitForFunction(()=>!document.body.classList.contains('v32Dashboard'));
 if(!await p.locator('#stormPanel').isVisible())await p.locator('#panelToggle').click();
 console.log('PASS V32.4 compact TV essential fields and age at '+size.width+'x'+size.height);
}
await p.locator('#centerStorm').click();const centred=await p.locator('#map').evaluate(e=>{const b=e.viewBox.baseVal;return b.x<=990&&b.x+b.width>=990&&b.y<=410.4&&b.y+b.height>=410.4});assert.ok(centred);
await p.locator('#panelClose').click();await p.locator('#quickFollow').click();assert.equal(await p.locator('#quickFollow').getAttribute('aria-pressed'),'true');await p.locator('#panelToggle').click();
regionalData={...regionalData,checked_at:iso(now-3600000)};await p.locator('#refresh').click();await p.waitForFunction(()=>document.getElementById('storm').textContent==='MMS storm bulletin empty');
assert.equal(await p.locator('#pressure').textContent(),'—');assert.equal(await p.locator('#muDistance').textContent(),'—');assert.equal(await p.locator('#observationAge').textContent(),'Unavailable');assert.equal(await p.locator('#quickFollow').isDisabled(),true);assert.equal(await p.locator('.regionalFallbackMarker').count(),0);
console.log('PASS V32.3 regional panel, source attribution, centre/follow, stale rejection at '+size.width+'x'+size.height);
}
assert.deepEqual(errors,[]);console.log('PASS V30 studio and prior tracker features at '+size.width+'x'+size.height);await ctx.close();}
// Cross-origin iframe harness mirrors the public wrapper's allowfullscreen and responsive embedding.
const embed=await browser.newContext({viewport:{width:1366,height:768},serviceWorkers:'block'}),ep=await embed.newPage(),embedErrors=[];
ep.on('pageerror',e=>embedErrors.push(e.message));
// Both fixture origins use HTTPS, as in production. Do not mix a public HTTPS
// parent with a loopback HTTP child (Chrome may block local-network navigation).
const child='https://tracker.test/tracker.html?v=32.7';
await ep.route('https://tracker.test/**',async r=>{
 const file=path.resolve(root,'.'+new URL(r.request().url()).pathname);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404,body:'Fixture asset unavailable'});
 const type=({'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream';
 return r.fulfill({path:file,contentType:type});
});
await ep.route('https://embed.test/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}iframe{width:100%;height:calc(100vh - 114px);border:0}</style><iframe allow="fullscreen" allowfullscreen src="'+child+'"></iframe>'}));
let fail=false;
await ep.route('**/data.json?*',r=>fail?r.fulfill({status:503,body:'Unavailable'}):r.fulfill({json:data}));
await ep.route('**/official-forecast.json?*',r=>r.fulfill({json:f}));
await ep.route('**/regional-observations.json?*',r=>r.fulfill({status:200,contentType:'application/json',body:'invalid'}));
await ep.route('**/tracker-media/manifest.json?*',r=>r.fulfill({json:m}));
await ep.route('**/tracker-media/*-raw.jpg',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1140"><rect width="1800" height="1140" fill="navy"/></svg>'}));
await ep.goto('https://embed.test/');const ef=ep.frameLocator('iframe');
await ef.locator('html[data-tracker-runtime="30"]').waitFor({state:'attached'});
assert.equal(await ef.locator('html').evaluate(()=>location.origin),'https://tracker.test');
assert.equal(await ep.evaluate(()=>location.origin),'https://embed.test');
await ef.locator('#trackerMovementArrow').waitFor({state:'attached'});
assert.match(await ef.locator('#monitorSummary').textContent(),/Embedded tracker/);
assert.match(await ef.locator('#sourceDiagnostics').textContent(),/WMO: invalid JSON/);
fail=true;await ef.locator('#refresh').click();await ef.locator('#storm').filter({hasText:'Storm feed unavailable'}).waitFor();
assert.match(await ef.locator('#sourceDiagnostics').textContent(),/MMS storm: HTTP 503/);
assert.equal(await ef.locator('#pressure').textContent(),'—');assert.equal(await ef.locator('#quickFollow').isDisabled(),true);
fail=false;await ef.locator('#refresh').click();await ef.locator('#trackerMovementArrow').waitFor({state:'attached'});
assert.match(await ef.locator('#sourceDiagnostics').textContent(),/MMS storm: verified observation/);
assert.deepEqual(embedErrors,[]);await embed.close();
console.log('PASS V32.5 cross-origin iframe, failure diagnostics, fail-closed and recovery');
// Deliberately slow or failing captures. The last committed raster and its
// timestamp must remain paired while a new capture is loading or fails.
for(const size of [{width:1366,height:650},{width:390,height:620},{width:980,height:1800}]){
 const ctx=await browser.newContext({viewport:size,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 let failOlder=true,releaseOlder,olderRequests=0;
 const blocked=new Promise(resolve=>{releaseOlder=resolve});
 const image='<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1140"><rect width="1800" height="1140" fill="navy"/></svg>';
 let manifest=m;
 await p.route('**/data.json?*',r=>r.fulfill({json:data}));
 await p.route('**/official-forecast.json?*',r=>r.fulfill({json:f}));
 await p.route('**/regional-observations.json?*',r=>r.fulfill({json:{status:'unavailable'}}));
 await p.route('**/tracker-media/manifest.json?*',r=>r.fulfill({json:manifest}));
 await p.route('**/tracker-media/*-raw.jpg',async r=>{if(r.request().url().endsWith(m.frames[0].raw)){olderRequests++;await blocked;if(failOlder)return r.fulfill({status:503,body:'fixture failure'})}return r.fulfill({contentType:'image/svg+xml',body:image})});
 await p.goto('http://127.0.0.1:'+server.address().port+'/tracker.html');
 await p.waitForFunction(()=>document.getElementById('sat').dataset.capture);
 const snap=()=>p.evaluate(()=>({href:document.getElementById('sat').getAttribute('href'),capture:document.getElementById('sat').dataset.capture,time:document.getElementById('frameTime').textContent,age:document.getElementById('satelliteAge').textContent,seek:document.getElementById('seek').value}));
 const first=await snap();assert.equal(first.capture,m.frames[1].captured_at);assert.equal(first.seek,'1');
 if(size.width===980){
  const map=await p.locator('.map').boundingBox(),panel=await p.locator('#stormPanel').boundingBox();
  assert.ok(map.width>=size.width*.95&&panel.width>=size.width*.95,'Portrait desktop-site map and panel use full width');
  assert.ok(panel.y>=map.y+map.height-2,'Portrait panel sits below map');
  assert.ok((await p.locator('footer').boundingBox()).y+(await p.locator('footer').boundingBox()).height<=size.height+1);
  await p.locator('#panelClose').click();assert.equal(await p.locator('#stormPanel').isVisible(),false);
  await p.locator('#panelToggle').click();assert.equal(await p.locator('#stormPanel').isVisible(),true);
  console.log('PASS V32.7 desktop-site portrait layout at 980x1800');
 }
 const seekOlder=()=>p.locator('#seek').evaluate(e=>{e.value=0;e.dispatchEvent(new Event('input'))});
 await seekOlder();await p.waitForFunction(()=>document.getElementById('imageStatus').textContent.includes('showing previous'));
 const during=await snap();assert.equal(during.href,first.href);assert.equal(during.capture,first.capture);assert.equal(during.time,first.time);assert.equal(during.seek,first.seek);assert.match(during.age,/Frame age: 2h/);
 releaseOlder();await p.waitForFunction(()=>document.getElementById('imageStatus').textContent.includes('Frame unavailable'));
 const failed=await snap();assert.equal(failed.href,first.href);assert.equal(failed.capture,first.capture);assert.equal(failed.time,first.time);
 failOlder=false;await seekOlder();await p.waitForFunction(c=>document.getElementById('sat').dataset.capture===c,m.frames[0].captured_at);
 const recovered=await snap();assert.notEqual(recovered.href,first.href);assert.equal(recovered.seek,'0');assert.match(recovered.age,/Frame age: 3h/);assert.match(recovered.time,/1\/2/);assert.ok(olderRequests>=2);
 // Invalid manifest must clear even a successfully displayed old raster.
 manifest={...m,status:'unavailable',frames:[]};await p.locator('#refresh').evaluate(e=>e.click());
 await p.waitForFunction(()=>!document.getElementById('sat').hasAttribute('href'));assert.equal((await snap()).time,'—');assert.match((await snap()).age,/Unavailable/);
 assert.deepEqual(errors,[]);await ctx.close();console.log('PASS V32.6 slow/failing frames, paired timestamp, recovery and invalid-manifest clearing at '+size.width+'x'+size.height);
}
console.log('PASS tracker desktop/mobile viewport, playback bar, panel, map drag/zoom, forecast and grid controls, reported arrow');
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exit(1)});
