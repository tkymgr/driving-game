import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchUpdates} from '../src/update.ts';

function setup(firstInstall=false,alreadyWaiting=false){
  let available=false,reloads=0;
  const messages:unknown[]=[];
  const active=firstInstall?null:new EventTarget();
  const next=Object.assign(new EventTarget(),{postMessage:(data:unknown)=>messages.push(data)});
  const workers=Object.assign(new EventTarget(),{controller:active});
  const registration=Object.assign(new EventTarget(),{active,installing:null as EventTarget|null,waiting:alreadyWaiting?next:null});
  const updates=watchUpdates(workers as ServiceWorkerContainer,registration as unknown as ServiceWorkerRegistration,
    value=>{available=value;},()=>reloads++);
  function activate(){
    registration.active=next;registration.waiting=null;workers.controller=next;
    workers.dispatchEvent(new Event('controllerchange'));
  }
  return {updates,registration,next,activate,messages,available:()=>available,reloads:()=>reloads};
}

test('first install and initial claim do not request an upgrade',()=>{
  const app=setup(true);
  app.activate();
  assert.equal(app.available(),false);
  assert.equal(app.reloads(),0);
});

test('offers the update only after installation, then waits for the controller before reloading',()=>{
  const app=setup();
  app.registration.installing=app.next;
  app.registration.dispatchEvent(new Event('updatefound'));
  assert.equal(app.available(),false);
  app.registration.waiting=app.next;
  app.next.dispatchEvent(new Event('statechange'));
  assert.equal(app.available(),true);
  assert.deepEqual(app.messages,[]);
  app.updates.apply();
  assert.deepEqual(app.messages,[{type:'APPLY_UPDATE'}]);
  assert.equal(app.reloads(),0);
  app.activate();
  assert.equal(app.reloads(),1);
});

test('a waiting update is shown on startup and another tab cannot force a reload',()=>{
  const app=setup(false,true);
  assert.equal(app.available(),true);
  app.activate();
  assert.equal(app.reloads(),0);
  assert.equal(app.available(),true);
  app.updates.apply();
  assert.equal(app.reloads(),1);
});

test('a late activation after timeout does not interrupt a resumed game',()=>{
  const app=setup(false,true);
  app.updates.apply();
  app.updates.cancel();
  app.activate();
  assert.equal(app.reloads(),0);
  assert.equal(app.available(),true);
});
