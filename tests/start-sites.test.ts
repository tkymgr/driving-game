import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStartSites,chooseStart} from '../src/game/start-sites.ts';
import {newChallenge} from '../src/game/challenge.ts';
import type {MinaminoMap} from '../src/game/minamino-map';

const map:MinaminoMap={tileSize:500,bounds:[-900,-900,900,900],buildings:[],roads:[
  {name:'南北',width:8,points:[[0,0],[0,100]]},
  {name:'東西',width:10,points:[[300,0],[400,0]]},
  {name:'細道',width:4,points:[[100,0],[200,0]]},
]};

test('starts follow the left lane and avoid obstacles, narrow roads and the previous start',()=>{
  const sites=createStartSites(map,[{home:{x:0,z:25},radius:4}]);
  assert(sites.length>1);
  for(const {x,z,yaw} of sites){
    assert(Math.hypot(x,z-25)>6);
    if(Math.abs(x)<2)assert.equal(x,yaw===0?1.9:-1.9);
    else {assert(x>300);assert.equal(z,yaw===90?-1.9:1.9);}
  }
  const first=chooseStart(sites,undefined,()=>0);
  const next=chooseStart(sites,first,()=>0);
  assert(Math.hypot(first.x-next.x,first.z-next.z)>100);
});

test('flags avoid the car and the first flag is near the actual starting point',()=>{
  const {flags}=newChallenge([[0,0],[650,0],[720,0]],{x:650,z:0},()=>0);
  assert.equal(flags[0].x,720);
  assert(flags.every(f=>Math.hypot(f.x-650,f.z)>35));
});
