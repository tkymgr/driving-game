const revision="376a5dd9ac852c27";
const precache=[{"path":"assets/index-Bs4GCb6G.js","integrity":"sha256-ByslSpoZlcnmF6lzw9jtQhxZjDFGOnTN4IedYwfI2a8="},{"path":"assets/index-_dBXmh1c.css","integrity":"sha256-6zKybtaSFgeux75dOiyBerj/8Iti5FlO4bmQ7Wsh9ik="},{"path":"icons/car-192.png","integrity":"sha256-mnbqKKsd/OQrVjIIxWzUeYHQpIgtaM4rG0TBlVd0AXc="},{"path":"icons/car-512.png","integrity":"sha256-TVrvd1PVZtRgKNgHpfc+a7ZDcZIHyndR3FJTlL+b7ro="},{"path":"icons/car.svg","integrity":"sha256-BHqLA4rhuQd7JL6d60e31C0mwBjeZNkMTE1vWi9uVEI="},{"path":"index.html","integrity":"sha256-C1NIaKAnx3/mpUxYlRMfiD6YqYcsIl/uasGveaesNIk="},{"path":"manifest.webmanifest","integrity":"sha256-2rZWoZ73ySTXV8SzsApAjlu4GGmuBTVTOVA6uw7Fltk="},{"path":"maps/minamino.json","integrity":"sha256-sMuATCYoNDw0LHbVgvYBYHO+hWoveL8AZfx8mWcyyps="},{"path":"models/family-van.glb","integrity":"sha256-lb2oeRZMj8GPaTwPtnpBLP2za/5ct3ezhBY5yniJdyU="},{"path":"models/kenney/NOTICE.txt","integrity":"sha256-eQuqearcX3v8DBmUOhSY9NoXKG4ThVi2RdSBn8LJlD4="},{"path":"models/kenney/car/LICENSE.txt","integrity":"sha256-wzt/ZFPRNN6uexuEk3F9nM+nVMJauX9t6JuI+P2hmwA="},{"path":"models/kenney/car/Textures/colormap.png","integrity":"sha256-82IqA6IMZpYGXK6cvjkTUb6HNQivGQwuvR1CDAVXh6U="},{"path":"models/kenney/car/ambulance.glb","integrity":"sha256-nkKeK2ICwNeNDDiyrbqua3dxa7Kg9vuygRVW4fsx7bo="},{"path":"models/kenney/car/delivery.glb","integrity":"sha256-Qmo+OiwkLAXIibFEW6Au+Vssi3zW9ZfhJ173NqgmAUs="},{"path":"models/kenney/car/firetruck.glb","integrity":"sha256-wMCiKAkxZTZGjafpx/V7jsGo44fsOhzeAyl2xtimx6Q="},{"path":"models/kenney/car/police.glb","integrity":"sha256-phe4gFlPViObesTPb9TXTr2uO6bF2ELnfHalkG7/NSo="},{"path":"models/kenney/car/sedan.glb","integrity":"sha256-tTLqfSxZ9/ayKxOM8ZVSGKLBiY8c6pMq9NP9Vjw5Wbc="},{"path":"models/kenney/roads/light-curved.glb","integrity":"sha256-bYckjO+JA4G++LaesH5DoYYk8zgHcj8HjNjzSd3gp7s="},{"path":"models/kenney/roads/road-sign-stop.glb","integrity":"sha256-80xAmG9bhI4u/DLqAGHjoFjq9XQSi2mjnRmQIO7k8tI="},{"path":"models/kenney/roads/traffic-light.glb","integrity":"sha256-1byqq7OYP/QWLAulLYeIWbFCXTgZm9KR9UcUybxWD+8="},{"path":"models/kenney/suburban/LICENSE.txt","integrity":"sha256-13j6dpqJp9nxZ7wzf9+PwhROR9mrsMNetq2JfA7iTQo="},{"path":"models/kenney/suburban/Textures/colormap.png","integrity":"sha256-m13oYHjCXvAjUagNNf88l4aToQRFZbc+7dmum1uAZl0="},{"path":"models/kenney/suburban/building-type-a.glb","integrity":"sha256-SfMuILnc0kscj21kiIB7jIy2hMu1lb+wuzatkD5HD6o="},{"path":"models/kenney/suburban/building-type-h.glb","integrity":"sha256-uLjrelD4X6ILSGJyPhMxV/VT1poNqtObhQ3b0gmeu4Q="},{"path":"models/kenney/suburban/building-type-k.glb","integrity":"sha256-wbgZpSa7z5ZjvEDJjiIzfN7X//fFDBRnkTLV2Y119YM="}];
const scope=self.registration.scope;
const prefix='driving-game:'+scope+':';
const cacheName=prefix+revision;
const index=new URL('index.html',scope).href;
const urls=new Set(precache.map(({path})=>new URL(path,scope).href));

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    await cache.addAll(precache.map(({path,integrity})=>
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
    return (await cache.match(target))??fetch(request);
  })());
});
