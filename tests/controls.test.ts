import {SPEED_OPTIONS,targetSpeed} from '../src/game/speed-settings.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindJoyPad,clampStick} from '../src/ui/joypad.ts';
import {Controls} from '../src/game/controls.ts';
import {driveFromSlide,smoothSteering,steeringFromSlide} from '../src/game/steering.ts';
test('two fingers can steer and accelerate, and releasing one preserves the other',()=>{
  const c=new Controls();c.press('pointer:1','left');c.press('pointer:2','accelerate');
  assert.deepEqual(c.read(),{steer:1,throttle:1,brake:false});c.release('pointer:1');
  assert.deepEqual(c.read(),{steer:0,throttle:1,brake:false});
});
test('keyboard and touch can coexist; opposite pedals cancel; interruption clears all inputs',()=>{
  const c=new Controls();c.press('key:W','accelerate');c.press('pointer:1','accelerate');c.release('pointer:1');
  assert.equal(c.read().throttle,1);c.press('key:S','reverse');assert.equal(c.read().throttle,0);
  c.press('pointer:2','brake');c.clear();assert.deepEqual(c.read(),{steer:0,throttle:0,brake:false});
});
test('drive pad supports variable forward and reverse, and keyboard override',()=>{
  const c=new Controls();
  c.setAnalogSteering(.35);c.setAnalogDrive(.5);
  assert.deepEqual(c.read(),{steer:.35,throttle:.5,brake:false});
  c.press('key:ArrowDown','reverse');
  assert.equal(c.read().throttle,-1);
  c.press('key:ArrowUp','accelerate');
  assert.equal(c.read().throttle,0);
  c.release('key:ArrowUp');c.release('key:ArrowDown');
  assert.equal(c.read().throttle,.5);
  c.setAnalogDrive(-.7);
  assert.equal(c.read().throttle,-.7);
  c.setAnalogDrive(0);
  assert.deepEqual(c.read(),{steer:.35,throttle:0,brake:false,autoBrake:true});
});
test('steering release preserves drive, interruption clears both sticks',()=>{
  const c=new Controls();
  c.setAnalogSteering(.35);c.setAnalogDrive(1);
  c.press('key:ArrowRight','right');
  assert.equal(c.read().steer,-1);
  c.release('key:ArrowRight');
  assert.equal(c.read().steer,.35);
  c.setAnalogSteering(0);
  assert.deepEqual(c.read(),{steer:0,throttle:1,brake:false});
  c.clear();
  assert.deepEqual(c.read(),{steer:0,throttle:0,brake:false});
});
test('partial tilt trims speed without changing the chosen maximum',()=>{
  for(const {limit} of SPEED_OPTIONS){
    assert.equal(targetSpeed(limit,1),limit);
    assert.equal(targetSpeed(limit,.5),limit*.8);
    assert.equal(targetSpeed(limit,-1),17);
    assert(targetSpeed(limit,-.3)<17);
  }
});
test('steering absorbs small thumb movements and preserves full lock on both sides',()=>{
  for(const radius of [24,32,35]){
    assert.equal(steeringFromSlide(6,radius),0);
    assert.equal(steeringFromSlide(-6,radius),0);
    assert(Math.abs(steeringFromSlide(10,radius))<.12);
    assert.equal(steeringFromSlide(radius,radius),-1);
    assert.equal(steeringFromSlide(-radius,radius),1);
    for(let x=1;x<=radius;x++){
      assert(steeringFromSlide(x,radius)<=steeringFromSlide(x-1,radius));
      assert.equal(steeringFromSlide(-x,radius),Math.abs(steeringFromSlide(x,radius)));
    }
  }
});
test('drive pad retains the linear response and original dead zone',()=>{
  assert.equal(driveFromSlide(4,24),0);
  assert.equal(driveFromSlide(-14,24),.5);
  assert.equal(driveFromSlide(14,24),-.5);
  assert.equal(driveFromSlide(-32,32),1);
});
test('steering builds gradually and unwinds faster regardless of frame rate',()=>{
  assert(smoothSteering(0,1,.1)<.4);
  assert(smoothSteering(1,0,.3)<.04);
  let turn=0;
  for(let i=0;i<60;i++)turn=smoothSteering(turn,1,1/60);
  assert(Math.abs(turn-smoothSteering(0,1,1))<1e-10);
});

test('JoyPad clamps diagonal motion and steers on the horizontal axis only',()=>{
  function joypadPosition(dx:number,dy:number,radius:number){
    const {x,y}=clampStick(dx,dy,radius);
    return {x,y,steer:steeringFromSlide(x,radius)};
  }
  assert.deepEqual(joypadPosition(0,100,25),{x:0,y:25,steer:0});
  assert.deepEqual(joypadPosition(30,-40,25),{x:15,y:-20,steer:steeringFromSlide(15,25)});
  assert.equal(joypadPosition(-100,0,25).steer,1);
  assert.equal(joypadPosition(3,0,25).steer,0);
  assert.deepEqual(joypadPosition(0,0,0),{x:0,y:0,steer:0});
});

test('independent JoyPads release on cancellation, reset and disposal', ()=>{
  const lifetime=new AbortController();
  function createPad(){
    const doc=new EventTarget();
    const target=Object.assign(new EventTarget(),{
      ownerDocument:doc,
      classList:{add(){},remove(){}},
      getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),
      setPointerCapture(){},hasPointerCapture:()=>true,releasePointerCapture(){},
    });
    const thumb={offsetWidth:30,style:{}};
    const values:number[]=[];
    const pad=bindJoyPad(target as unknown as HTMLElement,thumb as HTMLElement,
      ({x})=>values.push(x),()=>{},lifetime.signal);
    function send(type:string,pointerId:number){
      const receiver=type==='pointerup'||type==='pointercancel'?doc:target;
      receiver.dispatchEvent(Object.assign(new Event(type),{button:0,pointerId,clientX:90,clientY:50}));
    }
    return {pad,send,values};
  }
  const a=createPad(),b=createPad();
  a.send('pointerdown',1);b.send('pointerdown',2);
  a.send('pointerup',2);b.send('pointercancel',2);
  assert.deepEqual(a.values,[30]);
  assert.deepEqual(b.values,[30,0]);
  a.pad.reset();a.send('pointermove',1);
  assert.deepEqual(a.values,[30,0]);
  b.send('pointerdown',3);
  lifetime.abort();
  b.send('pointerdown',4);
  assert.deepEqual(b.values,[30,0,30,0]);
});

test('JoyPad recovers when the browser misses pointer release events',()=>{
  const lifetime=new AbortController();
  const doc=new EventTarget();
  let captured:number|null=null;
  const thumb={offsetWidth:30,style:{}};
  const base=Object.assign(new EventTarget(),{
    ownerDocument:doc,
    contains:(element:unknown)=>element===thumb,
    classList:{add(){},remove(){}},
    getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),
    setPointerCapture(id:number){captured=id},
    hasPointerCapture(id:number){return captured===id},
    releasePointerCapture(){captured=null},
  });
  const moves:number[]=[];
  bindJoyPad(base as unknown as HTMLElement,thumb as HTMLElement,
    ({y})=>moves.push(y),()=>{},lifetime.signal);
  function down(pointerId:number,clientY:number){
    base.dispatchEvent(Object.assign(new Event('pointerdown'),
      {pointerId,pointerType:'touch',button:0,clientX:50,clientY}));
  }
  down(1,10);
  down(2,90); // A second finger cannot steal a live pad.
  doc.dispatchEvent(Object.assign(new Event('touchend'),{touches:[{target:thumb}]}));
  assert.deepEqual(moves,[-30]);
  doc.dispatchEvent(Object.assign(new Event('touchend'),{touches:[{target:new EventTarget()}]}));
  assert.deepEqual(moves,[-30,0]);
  down(3,90);
  doc.dispatchEvent(Object.assign(new Event('touchcancel'),{touches:[]}));
  assert.deepEqual(moves,[-30,0,30,0]);

  down(4,10);
  captured=null; // No terminal event of either type reached the document.
  down(5,90);
  doc.dispatchEvent(Object.assign(new Event('pointerup'),{pointerId:4}));
  assert.deepEqual(moves.slice(-3),[-30,0,30]);
  doc.dispatchEvent(Object.assign(new Event('pointerup'),{pointerId:5}));
  assert.equal(moves.at(-1),0);
  lifetime.abort();
});
