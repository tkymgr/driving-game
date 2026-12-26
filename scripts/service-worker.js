const scope=self.registration.scope;
const prefix='driving-game:'+scope+':';
const cacheName=prefix+revision;
const index=new URL('index.html',scope).href;
const urls=new Map(precache.map(({path,integrity})=>[new URL(path,scope).href,integrity]));
// Keep every possible start and its immediate surroundings available offline.
const initial=precache.filter(({path})=>{
  const tile=path.match(/^maps\/tiles\/(-?\d+)_(-?\d+)\.json$/);
  return !tile||tile.slice(1).every(value=>Number(value)>=-2&&Number(value)<2);
});

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    await cache.addAll(initial.map(({path,integrity})=>
      new Request(new URL(path,scope),{cache:'reload',integrity})));
  })());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith(prefix)&&key!==cacheName).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch',event=>{
  const {request}=event;
  if(request.method!=='GET'||request.headers.has('range'))return;
  const url=new URL(request.url);
  url.search='';
  url.hash='';
  const target=request.mode==='navigate'&&(url.href===scope||url.href===index)?index:url.href;
  if(!urls.has(target))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const cached=await cache.match(target);
    if(cached)return cached;
    const response=await fetch(target,{integrity:urls.get(target),cache:'no-cache'});
    if(response.ok)await cache.put(target,response.clone()).catch(()=>{});
    return response;
  })());
});

self.addEventListener('message',event=>{
  if(event.data?.type==='APPLY_UPDATE')event.waitUntil(self.skipWaiting());
});
