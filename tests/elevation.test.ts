import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeElevation,EXTENT,SAMPLES} from '../src/game/elevation.ts';

const bytes=readFileSync(new URL('../public/maps/elevation.bin',import.meta.url));
const {heightAt,heights,min,max}=decodeElevation(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));

test('GSI grid spans the full map from south-east to north-west',()=>{
  assert.equal(heights.length,1001*1001);
  assert.equal(heightAt(-EXTENT,-EXTENT),heights[0]);
  assert.equal(heightAt(EXTENT,EXTENT),heights.at(-1));
  assert(Math.abs(heightAt(0,0)-134.88)<.01);
  assert(min>30&&max<180&&max-min>140);
  assert(heightAt(385,-290)>heightAt(275,-336)+15);
  assert.throws(()=>decodeElevation(new ArrayBuffer(2)));
});

test('terrain interpolation follows both Ammo triangles and joins at 500 m boundaries',()=>{
  const k=500*SAMPLES+500;
  assert.equal(heightAt(2.5,2.5),heights[k]*.5+(heights[k+1]+heights[k+SAMPLES])*.25);
  assert.equal(heightAt(7.5,7.5),heights[k+SAMPLES+1]*.5+(heights[k+1]+heights[k+SAMPLES])*.25);
  for(let x=-4500;x<=4500;x+=500)for(let z=-4500;z<=4500;z+=500){
    assert(Math.abs(heightAt(x-.001,z)-heightAt(x+.001,z))<.003);
    assert(Math.abs(heightAt(x,z-.001)-heightAt(x,z+.001))<.003);
  }
});
