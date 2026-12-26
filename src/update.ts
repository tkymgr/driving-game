// An installation is usable only after the new worker has cached the game.
export function watchUpdates(workers:ServiceWorkerContainer,registration:ServiceWorkerRegistration,
  ready:(available:boolean)=>void,reload:()=>void){
  const events=new AbortController();
  const options={signal:events.signal};
  let controller=workers.controller;
  let changed=false,applying=false;
  function refresh(){
    ready(changed||!!(registration.active&&registration.waiting));
  }
  function installing(){
    registration.installing?.addEventListener('statechange',refresh,options);
    refresh();
  }
  registration.addEventListener('updatefound',installing,options);
  workers.addEventListener('controllerchange',()=>{
    // The first installation also claims the page. It is not an upgrade.
    if(controller&&workers.controller&&controller!==workers.controller)changed=true;
    controller=workers.controller;
    if(applying&&changed)reload();
    else refresh();
  },options);
  installing();
  return {
    check(){
      if(!applying&&!registration.installing){
        void registration.update().catch(()=>{/* An offline game can still use its current cache. */});
      }
    },
    apply(){
      if(changed){reload();return true;}
      const worker=registration.waiting;
      if(!worker){refresh();return false;}
      applying=true;
      worker.postMessage({type:'APPLY_UPDATE'});
      return true;
    },
    cancel(){applying=false;refresh();},
    dispose(){events.abort();},
  };
}
