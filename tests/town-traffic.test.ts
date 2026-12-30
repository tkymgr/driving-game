import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {MinaminoMap} from '../src/game/minamino-map';
import {createFlagSites,nearStart} from '../src/game/challenge.ts';
import {createStartSites} from '../src/game/start-sites.ts';
import * as pc from 'playcanvas';
import {createTownTraffic,planTraffic,trafficSlots} from '../src/physics/town-traffic.ts';
import {TRAFFIC_OPTIONS} from '../src/game/traffic-settings.ts';

const map:MinaminoMap=JSON.parse(readFileSync(new URL('../public/maps/minamino.json',import.meta.url),'utf8'));
const slots=trafficSlots(map.roads);

test('all town circuits follow connected roads in the shipped map',()=>{
  assert.equal(new Set(slots.map(s=>s.lane)).size,16);
  assert.ok(slots.every(s=>Number.isFinite(s.x+s.z+s.yaw)));
});

test('each traffic level leaves space around the driver and between cars',()=>{
  for(const {count} of TRAFFIC_OPTIONS){
    const cars=planTraffic(slots,{x:0,z:0},count);
    assert.equal(cars.length,count);
    for(const [i,car] of cars.entries()){
      assert.ok(Math.hypot(car.x,car.z)>=36);
      assert.ok(cars.slice(0,i).every(p=>Math.hypot(p.x-car.x,p.z-car.z)>=18));
    }
  }
});

test('normal traffic places cars near every eligible starting point',()=>{
  const flags=createFlagSites(map);
  const sites=createStartSites(map,map.buildings.map(([x,z,w,d])=>({home:{x,z},radius:Math.hypot(w,d)/2})))
    .filter(start=>flags.some(site=>nearStart(site,start)));
  assert.ok(sites.length>0);
  for(const start of sites){
    const cars=planTraffic(slots,start,150);
    assert.equal(cars.length,150);
    assert.ok(cars.some(p=>Math.hypot(p.x-start.x,p.z-start.z)<=100),JSON.stringify(start));
  }
});

test('only offscreen cars can replenish a sparse area and the fleet size stays fixed',()=>{
  const resets:pc.Vec3[]=[];
  const fleet=createTownTraffic(map.roads,({x,z})=>{
    const home=new pc.Vec3(x,0,z);
    const entity={enabled:true,getPosition:()=>home,forward:pc.Vec3.FORWARD,up:pc.Vec3.UP,
      rigidbody:{linearVelocity:pc.Vec3.ZERO}} as pc.Entity;
    return {entity,home,drive(){},resume(){entity.enabled=true;},hide(){entity.enabled=false;},
      reset(x,z){entity.enabled=true;home.set(x,0,z);resets.push(home.clone());}};
  },{x:0,z:0},150);
  const player=new pc.Vec3(1500,0,530);
  fleet.update(1,player,()=>true);
  assert.equal(resets.length,0);
  fleet.update(1,player,p=>Math.hypot(p.x-player.x,p.z-player.z)<200);
  assert.equal(resets.length,0);
  fleet.update(1,player,()=>false);
  assert.equal(resets.length,1);
  assert.ok(resets[0].distance(player)>=85&&resets[0].distance(player)<=180);
  assert.equal(fleet.inspect().length,150);
  fleet.configure(player,50);
  assert.equal(fleet.inspect().length,50);
  fleet.configure(player,200);
  assert.equal(fleet.inspect().length,200);
});

test('distant traffic sleeps offscreen and resumes without a reset or resurrecting crashed cars',()=>{
  const cars:{entity:pc.Entity;drives:number;resumes:number;resets:number}[]=[];
  const fleet=createTownTraffic(map.roads,({x,z},i)=>{
    const home=new pc.Vec3(x,0,z);
    const entity={name:String(i),enabled:true,getPosition:()=>home,forward:pc.Vec3.FORWARD,
      up:pc.Vec3.UP,rigidbody:{linearVelocity:pc.Vec3.ZERO}} as pc.Entity;
    const stats={entity,drives:0,resumes:0,resets:0};
    cars.push(stats);
    return {entity,home,drive(){stats.drives++;},hide(){entity.enabled=false;},
      resume(){entity.enabled=true;stats.resumes++;},
      reset(x,z){entity.enabled=true;home.set(x,0,z);stats.resets++;}};
  },{x:0,z:0},150);
  const car=cars[0],origin=car.entity.getPosition().clone();
  const step=(distance:number,onScreen=false)=>{
    const player=origin.clone().add(new pc.Vec3(distance,0,0));
    // Keep nearby slots visible so replenishment cannot relocate the test car.
    fleet.update(1/60,player,p=>onScreen||Math.hypot(p.x-player.x,p.z-player.z)<200);
  };
  step(700,true);
  assert.equal(car.drives,1);
  step(700);
  step(600);
  assert.equal(car.entity.enabled,false);
  assert.equal(car.drives,1);
  assert.equal(fleet.inspect().length,150);
  assert.equal(fleet.inspect()[0].sleeping,true);
  step(540);
  step(600);
  assert.equal(car.resumes,1);
  assert.equal(car.drives,3);
  assert.equal(car.resets,0);
  assert.ok(car.entity.getPosition().equals(origin));
  step(700);
  step(700,true);
  assert.equal(car.resumes,2);
  car.entity.enabled=false;
  step(100);
  assert.equal(car.resumes,2);
  assert.equal(fleet.inspect().length,149);
  fleet.restoreVehicle(car.entity);
  assert.equal(car.resets,1);
  step(700);
  fleet.configure(origin,50);
  step(100,true);
  assert.equal(cars.filter(c=>c.entity.enabled).length,50);
  assert.equal(fleet.inspect().length,50);
});

test('stalled cars wait until both ends of the recovery are offscreen',()=>{
  const player=new pc.Vec3(0,0,0);
  const [first]=planTraffic(slots,player,200);
  const target=first.lane.pose(first.progress+14);
  const resets:pc.Vec3[]=[];
  const fleet=createTownTraffic(map.roads,({x,z},index)=>{
    const home=new pc.Vec3(x,0,z);
    const entity={enabled:true,getPosition:()=>home,forward:pc.Vec3.FORWARD,up:pc.Vec3.UP,
      rigidbody:{linearVelocity:index===0?pc.Vec3.ZERO:pc.Vec3.FORWARD}} as pc.Entity;
    return {entity,home,drive(){},resume(){entity.enabled=true;},hide(){entity.enabled=false;},
      reset(x,z){if(index===0)resets.push(new pc.Vec3(x,0,z));}};
  },player,200);
  const near=(point:{x:number;z:number})=>(p:{x:number;z:number})=>Math.hypot(p.x-point.x,p.z-point.z)<1;
  for(let i=0;i<370;i++)fleet.update(1/60,player,near(target));
  assert.equal(resets.length,0,'a car must not appear in view');
  fleet.update(1/60,player,near(first));
  assert.equal(resets.length,0,'a car must not disappear from view');
  fleet.update(1/60,player,()=>false);
  assert.equal(resets.length,1);
  assert.ok(near(target)(resets[0]));
});
