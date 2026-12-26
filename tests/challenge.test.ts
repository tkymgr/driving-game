import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectFlags,countRollover,newChallenge} from '../src/game/challenge.ts';

test('three different flags can be collected in any order',()=>{
  const challenge=newChallenge([[12,30],[270,170],[-420,300]],{x:0,z:0},()=>0);
  assert.equal(challenge.flags.length,3);
  assert.equal(new Set(challenge.flags.map(({x,z})=>x+','+z)).size,3);
  const [first,second,third]=challenge.flags;
  assert(collectFlags(challenge,third.x,third.z));
  assert(!collectFlags(challenge,third.x,third.z));
  assert(collectFlags(challenge,first.x,first.z));
  assert.equal(challenge.result,'playing');
  assert(collectFlags(challenge,second.x,second.z));
  assert.equal(challenge.result,'clear');
  assert(!countRollover(challenge));
});

test('one rollover is counted per recovery, and the third ends the round',()=>{
  const challenge=newChallenge([],{x:0,z:0},()=>0);
  for(let i=0;i<2;i++){
    assert(countRollover(challenge));
    assert(challenge.recovering);
    assert(!countRollover(challenge));
    assert(!collectFlags(challenge,challenge.flags[0].x,challenge.flags[0].z));
    challenge.recovering=false;
  }
  assert(countRollover(challenge));
  assert.equal(challenge.rollovers,3);
  assert.equal(challenge.result,'over');
  assert(!countRollover(challenge));
});
